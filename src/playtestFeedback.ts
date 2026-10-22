// Where the Scene Feedback module (src/scene-feedback, Decentraland's playtest
// survey) meets the game. Importing it is its whole setup, client and server:
// questions and the Intro come from scene-feedback/questions.ts, answers are
// written by the headless server to scene Storage as scene-feedback-N.csv.
// This file decides when a question is worth asking, asks it a beat after the
// moment it is about so the panel never lands over the hall banner or the
// chest's own note, and keeps the hero's standing (which counted sections are
// answered, whether the wearable went out) as the server reports it. The server
// side (playtestFeedbackServer.ts) rewards the counted sections answered in
// full, so the sections live here for both to read.

import { engine, InputModifier, PlayerIdentityData, PointerLock } from '@dcl/sdk/ecs'
import { onNet, sendNet } from './net'
import { feedback } from './scene-feedback'
import { feedback as panel } from './scene-feedback/lib/client/state'
import type { QUESTIONS } from './scene-feedback/questions'

type QuestionId = keyof typeof QUESTIONS

/**
 * The sections a player can answer. A section is complete when every one of its
 * questions was answered (not skipped) at one of its triggers. The three that
 * count are the loop itself; a hero who completes all of them earns a wearable
 * (playtestFeedbackServer.ts). The rest are extras. `step` is the line the hall's
 * notice and the progress notes show for a counted section.
 */
export const FEEDBACK_SECTIONS = {
  /** Finish a dungeon: back in the hall from a fortress run, won or lost. */
  run: { questions: ['runFit', 'runClear'], triggers: ['run-won', 'run-lost'], counts: true, step: 'Finish a fortress run' },
  /** Change gear: the Inventory closed after an equip or unequip. */
  gear: { questions: ['gearEquip', 'gearEffect'], triggers: ['gear-changed'], counts: true, step: 'Change your gear in the Inventory' },
  /** Upgrade gear: an item offered to the pit's fire and the result taken. */
  upgrade: { questions: ['upgradeClear', 'upgradePrice'], triggers: ['upgrade-taken'], counts: true, step: "Offer an item to the pit's fire" },
  /** A mystery chest opened by this player. */
  chest: { questions: ['chestClear'], triggers: ['chest-opened'], counts: false, step: '' },
  /** The Settings sheet's Leave feedback button. */
  form: { questions: ['worthIt', 'anythingWrong'], triggers: ['settings'], counts: false, step: '' }
} as const satisfies Record<string, { questions: readonly QuestionId[]; triggers: readonly string[]; counts: boolean; step: string }>

export type FeedbackSection = keyof typeof FEEDBACK_SECTIONS

/** The sections that earn the wearable together, in the order the notice lists them. */
export const COUNTED_SECTIONS = (Object.keys(FEEDBACK_SECTIONS) as FeedbackSection[]).filter((s) => FEEDBACK_SECTIONS[s].counts)

/** Seconds between the moment and the question. */
const AFTER_RUN_DELAY = 3
const AFTER_CHEST_DELAY = 5
const AFTER_GEAR_DELAY = 1
const AFTER_UPGRADE_DELAY = 3
/** The hall's notice waits this long after the hero's standing arrives, clear of the welcome line. */
const NOTICE_DELAY = 6
const STATUS_RETRY = 5

export type FeedbackStatus = { known: boolean; done: FeedbackSection[]; rewarded: boolean; hidden: boolean }
const status: FeedbackStatus = { known: false, done: [], rewarded: false, hidden: false }
let statusAskedFor = 0
let noticeAt = -1
let noticeDue = false
let noticeOpen = false
let noticeShown = false

export function getFeedbackStatus(): Readonly<FeedbackStatus> {
  return status
}

/** True while every counted section is answered. */
export function feedbackComplete(): boolean {
  return COUNTED_SECTIONS.every((s) => status.done.includes(s))
}

let pending: Array<{ left: number; fire: () => void }> = []

/**
 * A counted section is asked every time its moment comes until it is answered
 * in full (a skipped or closed panel does not count), and never once it is.
 * Extras are asked once per trigger per visit, the module's own rule.
 */
function askSection(section: FeedbackSection, trigger: string) {
  const def = FEEDBACK_SECTIONS[section]
  if (def.counts && status.done.includes(section)) return
  void feedback.intro(trigger)
  void feedback.ask(def.questions, trigger, def.counts ? { repeat: true } : undefined)
}

/** Back in the hall from a fortress: how it fit and whether the goal was clear. Won and lost are asked apart. */
export function askAfterRun(won: boolean) {
  later(AFTER_RUN_DELAY, () => askSection('run', won ? 'run-won' : 'run-lost'))
}

/** The Inventory closed with different gear on the hero than it opened with. */
export function askAfterGearChange() {
  later(AFTER_GEAR_DELAY, () => askSection('gear', 'gear-changed'))
}

/** The hero took an item back from the pit's fire, risen or not. */
export function askAfterUpgrade() {
  later(AFTER_UPGRADE_DELAY, () => askSection('upgrade', 'upgrade-taken'))
}

/** A mystery chest opened by this player: was it clear what came out of it. */
export function askAfterChest() {
  later(AFTER_CHEST_DELAY, () => askSection('chest', 'chest-opened'))
}

/** The Settings sheet's Leave feedback button: the verdict and anything that went wrong, whenever the player chooses. */
export function openFeedbackForm() {
  void feedback.leaveFeedback(FEEDBACK_SECTIONS.form.questions, 'settings')
}

// --- the hall's notice -------------------------------------------------------------

/**
 * The notice is up: the HUD draws it. Called from the hall HUD only, so a notice
 * that fell due behind the title or the tutorial opens once the hall is on screen.
 */
export function feedbackNoticeOpen(): boolean {
  if (noticeDue && panel.phase === 'idle') {
    noticeDue = false
    noticeOpen = true
    noticeShown = true
  }
  return noticeOpen
}

/** Got it: away for this visit. */
export function dismissFeedbackNotice() {
  noticeOpen = false
}

/** Don't show this again: away for good, kept with the hero. */
export function hideFeedbackNotice() {
  noticeOpen = false
  status.hidden = true
  sendNet('feedbackAct', { action: 'hideNotice' })
}

/** Open the notice now (Settings: see the steps again). */
export function showFeedbackNotice() {
  noticeOpen = true
  noticeShown = true
}

function later(seconds: number, fire: () => void) {
  pending.push({ left: seconds, fire })
}

onNet('feedbackStatus', (msg) => {
  status.known = true
  status.done = msg.done.filter((s): s is FeedbackSection => s in FEEDBACK_SECTIONS)
  status.rewarded = msg.rewarded
  status.hidden = msg.hidden
  if (noticeAt < 0 && !noticeShown) noticeAt = NOTICE_DELAY
})

engine.addSystem((dt) => {
  // The hero's standing, asked for once we have an address, until the server answers.
  if (!status.known) {
    statusAskedFor -= dt
    if (statusAskedFor <= 0 && PlayerIdentityData.getOrNull(engine.PlayerEntity)?.address) {
      statusAskedFor = STATUS_RETRY
      sendNet('feedbackAct', { action: 'status' })
    }
  }
  // The notice falls due once per visit for a hero who has not opted out and has not
  // finished; the hall HUD opens it when the hall is on screen (feedbackNoticeOpen).
  if (noticeAt >= 0) {
    noticeAt -= dt
    if (noticeAt < 0) {
      noticeAt = -1
      if (!status.hidden && !status.rewarded && !feedbackComplete() && !noticeShown) noticeDue = true
    }
  }
  if (pending.length === 0) return
  const due = pending.filter((p) => (p.left -= dt) <= 0)
  if (due.length === 0) return
  pending = pending.filter((p) => p.left > 0)
  for (const p of due) p.fire()
})

// The module draws its panel but leaves the cursor to the explorer. Our sheets
// (Settings, Lobby) free the cursor and still the hero while they are up, so the
// panel and the hall's notice do the same: on open, if no sheet already holds
// the hero, hold it; on close, let go of what we held and nothing else.
let holding = false
let wasOpen = false
engine.addSystem(() => {
  const open = panel.phase !== 'idle' || noticeOpen
  if (open === wasOpen) return
  wasOpen = open
  if (open) {
    if (InputModifier.getOrNull(engine.PlayerEntity)) return
    holding = true
    InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableAll: true }) })
    PointerLock.createOrReplace(engine.CameraEntity, { isPointerLocked: false })
  } else if (holding) {
    holding = false
    InputModifier.deleteFrom(engine.PlayerEntity)
  }
})
