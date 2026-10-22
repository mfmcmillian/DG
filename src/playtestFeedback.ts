// Where the Scene Feedback module (src/scene-feedback, Decentraland's playtest
// survey) meets the game. Importing it is its whole setup, client and server:
// questions and the Intro come from scene-feedback/questions.ts, answers are
// written by the headless server to scene Storage as scene-feedback-N.csv.
// This file only decides when a question is worth asking, and asks it a beat
// after the moment it is about so the panel never lands over the hall banner
// or the chest's own note. The server side (playtestFeedbackServer.ts) rewards
// a section answered in full, so the sections live here for both to read.

import { engine, InputModifier, PointerLock } from '@dcl/sdk/ecs'
import { feedback } from './scene-feedback'
import { feedback as panel } from './scene-feedback/lib/client/state'
import type { QUESTIONS } from './scene-feedback/questions'

type QuestionId = keyof typeof QUESTIONS

/**
 * The sections a player can answer. A section is complete when every one of its
 * questions was answered (not skipped) at one of its triggers. The three that
 * count are the loop itself; a hero who completes all of them earns a wearable
 * (playtestFeedbackServer.ts). The rest are extras.
 */
export const FEEDBACK_SECTIONS = {
  /** Finish a dungeon: back in the hall from a fortress run, won or lost. */
  run: { questions: ['runFit', 'runClear'], triggers: ['run-won', 'run-lost'], counts: true },
  /** Change gear: the Inventory closed after an equip or unequip. */
  gear: { questions: ['gearEquip', 'gearEffect'], triggers: ['gear-changed'], counts: true },
  /** Upgrade gear: an item offered to the pit's fire and the result taken. */
  upgrade: { questions: ['upgradeClear', 'upgradePrice'], triggers: ['upgrade-taken'], counts: true },
  /** A mystery chest opened by this player. */
  chest: { questions: ['chestClear'], triggers: ['chest-opened'], counts: false },
  /** The Settings sheet's Leave feedback button. */
  form: { questions: ['worthIt', 'anythingWrong'], triggers: ['settings'], counts: false }
} as const satisfies Record<string, { questions: readonly QuestionId[]; triggers: readonly string[]; counts: boolean }>

export type FeedbackSection = keyof typeof FEEDBACK_SECTIONS

/** The sections that earn the wearable together. */
export const COUNTED_SECTIONS = (Object.keys(FEEDBACK_SECTIONS) as FeedbackSection[]).filter((s) => FEEDBACK_SECTIONS[s].counts)

/** Seconds between the moment and the question. */
const AFTER_RUN_DELAY = 3
const AFTER_CHEST_DELAY = 5
const AFTER_GEAR_DELAY = 1
const AFTER_UPGRADE_DELAY = 3

let pending: Array<{ left: number; fire: () => void }> = []

/** Back in the hall from a fortress: how it fit, whether the goal was clear, and the mood to go on. Won and lost are asked apart, once each per visit. */
export function askAfterRun(won: boolean) {
  const trigger = won ? 'run-won' : 'run-lost'
  later(AFTER_RUN_DELAY, () => {
    void feedback.intro(trigger)
    void feedback.ask(FEEDBACK_SECTIONS.run.questions, trigger)
  })
}

/** The Inventory closed with different gear on the hero than it opened with. */
export function askAfterGearChange() {
  later(AFTER_GEAR_DELAY, () => {
    void feedback.intro('gear-changed')
    void feedback.ask(FEEDBACK_SECTIONS.gear.questions, 'gear-changed')
  })
}

/** The hero took an item back from the pit's fire, risen or not. */
export function askAfterUpgrade() {
  later(AFTER_UPGRADE_DELAY, () => {
    void feedback.intro('upgrade-taken')
    void feedback.ask(FEEDBACK_SECTIONS.upgrade.questions, 'upgrade-taken')
  })
}

/** A mystery chest opened by this player: was it clear what came out of it. */
export function askAfterChest() {
  later(AFTER_CHEST_DELAY, () => {
    void feedback.intro('chest-opened')
    void feedback.ask(FEEDBACK_SECTIONS.chest.questions, 'chest-opened')
  })
}

/** The Settings sheet's Leave feedback button: the verdict and anything that went wrong, whenever the player chooses. */
export function openFeedbackForm() {
  void feedback.leaveFeedback(FEEDBACK_SECTIONS.form.questions, 'settings')
}

function later(seconds: number, fire: () => void) {
  pending.push({ left: seconds, fire })
}

engine.addSystem((dt) => {
  if (pending.length === 0) return
  const due = pending.filter((p) => (p.left -= dt) <= 0)
  if (due.length === 0) return
  pending = pending.filter((p) => p.left > 0)
  for (const p of due) p.fire()
})

// The module draws its panel but leaves the cursor to the explorer. Our sheets
// (Settings, Lobby) free the cursor and still the hero while they are up, so the
// panel does the same: on open, if no sheet already holds the hero, hold it; on
// close, let go of what we held and nothing else.
let holding = false
let wasOpen = false
engine.addSystem(() => {
  const open = panel.phase !== 'idle'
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
