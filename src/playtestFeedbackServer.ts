// The thank-you for playtest feedback. The Scene Feedback server tells us every
// answer it accepts; when a hero has answered every question of a counted
// section (playtestFeedback.ts: the run, changing gear, the pit's fire) the
// section is written to their save and they hear how many remain and what to
// do next. With all of them in, we ask the REWARDS_KEY_FEEDBACK dispenser for a
// wearable, once per hero. The dispenser has the last word on whether anything
// mints. Clients ask for their standing on arrival and can put the hall's
// notice away for good; both live in the same per-hero ledger.

import { Storage } from '@dcl/sdk/server'
import { env, requestReward } from './giftDropServer'
import { onNet, sendNet } from './net'
import { COUNTED_SECTIONS, FEEDBACK_SECTIONS, FeedbackSection } from './playtestFeedback'
import { AcceptedAnswer, onAnswer } from './scene-feedback/lib/server/server'

const KEY_NAME = 'REWARDS_KEY_FEEDBACK'
/** Per-hero save: the counted sections completed, REWARDED once the dispenser has answered, NOTICE_HIDDEN once opted out. */
const LEDGER_KEY = 'feedbackRewards'
const REWARDED = 'rewarded'
const NOTICE_HIDDEN = 'notice-hidden'

/** The progress line after a section, by the section still to do. */
const NEXT_LINE: Record<FeedbackSection, string> = {
  run: 'Thank you for the feedback! {n} of {total} done. Next: finish a fortress run.',
  gear: 'Thank you for the feedback! {n} of {total} done. Next: change your gear in the Inventory.',
  upgrade: "Thank you for the feedback! {n} of {total} done. Next: offer an item to the pit's fire.",
  chest: '',
  form: ''
}

/** address|trigger → the questions answered there, this boot. A group's rows arrive together on submit. */
const answered = new Map<string, Set<string>>()
/** address → the work in flight, so one hero's ledger is touched by one task at a time. */
const settled = new Map<string, Promise<void>>()

export function initializePlayerFeedbackServer() {
  onAnswer((answer) => {
    void onAccepted(answer)
  })
  onNet('feedbackAct', (msg, context) => {
    if (!context) return
    const id = context.from.toLowerCase()
    if (msg.action === 'status') queue(id, () => sendStatus(id))
    else if (msg.action === 'hideNotice') queue(id, () => hideNotice(id))
  })
}

function queue(id: string, task: () => Promise<void>) {
  const prior = settled.get(id) ?? Promise.resolve()
  settled.set(id, prior.then(task).catch((error) => console.log(`[Feedback] task failed for ${id}`, error)))
}

function sectionOf(trigger: string): FeedbackSection | undefined {
  for (const [name, section] of Object.entries(FEEDBACK_SECTIONS)) {
    if ((section.triggers as readonly string[]).includes(trigger)) return name as FeedbackSection
  }
  return undefined
}

async function onAccepted(answer: AcceptedAnswer) {
  const section = sectionOf(answer.trigger)
  if (!section || !FEEDBACK_SECTIONS[section].counts || !answer.answered) return
  const id = answer.address.toLowerCase()
  const slot = `${id}|${answer.trigger}`
  const have = answered.get(slot) ?? new Set<string>()
  have.add(answer.questionId)
  answered.set(slot, have)
  const wanted = FEEDBACK_SECTIONS[section].questions as readonly string[]
  if (!wanted.every((q) => have.has(q))) return
  answered.delete(slot)
  queue(id, () => complete(id, section))
}

async function complete(id: string, section: FeedbackSection) {
  const ledger = await readLedger(id)
  if (!ledger) return
  if (!ledger.includes(section)) {
    ledger.push(section)
    if (!(await saveLedger(id, ledger))) return
  }
  const done = COUNTED_SECTIONS.filter((s) => ledger.includes(s))
  console.log(`[Feedback] ${id} completed ${section} (${done.length}/${COUNTED_SECTIONS.length})`)
  if (done.length < COUNTED_SECTIONS.length) {
    const next = COUNTED_SECTIONS.find((s) => !ledger.includes(s))!
    note(id, NEXT_LINE[next], { n: done.length, total: COUNTED_SECTIONS.length })
    sendStatusFrom(id, ledger)
    return
  }
  if (ledger.includes(REWARDED)) {
    note(id, 'Thank you for the feedback!')
    sendStatusFrom(id, ledger)
    return
  }
  const key = await env(KEY_NAME)
  if (!key) {
    console.log(`[Feedback] ${id} completed every section; ${KEY_NAME} is not set, nothing to hand out`)
    note(id, 'Thank you for the feedback!')
    sendStatusFrom(id, ledger)
    return
  }
  const grant = await requestReward(id, KEY_NAME, key)
  console.log(`[Feedback] ${id} completed every section: ${grant}`)
  // A network fault leaves the wearable for next time; an answer from the service settles it.
  if (grant !== 'failed') {
    ledger.push(REWARDED)
    await saveLedger(id, ledger)
  }
  if (grant === 'granted') note(id, 'Thank you for the feedback! A wearable is on its way to your backpack.')
  else note(id, 'Thank you for the feedback!')
  sendStatusFrom(id, ledger)
}

async function sendStatus(id: string) {
  const ledger = await readLedger(id)
  if (ledger) sendStatusFrom(id, ledger)
}

function sendStatusFrom(id: string, ledger: string[]) {
  sendNet('feedbackStatus', {
    done: COUNTED_SECTIONS.filter((s) => ledger.includes(s)),
    rewarded: ledger.includes(REWARDED),
    hidden: ledger.includes(NOTICE_HIDDEN)
  }, { to: [id] })
}

async function hideNotice(id: string) {
  const ledger = await readLedger(id)
  if (!ledger || ledger.includes(NOTICE_HIDDEN)) return
  ledger.push(NOTICE_HIDDEN)
  await saveLedger(id, ledger)
}

function note(id: string, text: string, args?: Record<string, string | number>) {
  sendNet('gwNote', { text, args: args ? JSON.stringify(args) : '' }, { to: [id] })
}

/** The hero's ledger, or undefined when it cannot be read: nothing is handed out on a guess. */
async function readLedger(id: string): Promise<string[] | undefined> {
  try {
    const saved = await Storage.player.get<string[]>(id, LEDGER_KEY)
    return Array.isArray(saved) ? saved.filter((s): s is string => typeof s === 'string') : []
  } catch (error) {
    console.log(`[Feedback] could not read the ledger of ${id}`, error)
    return undefined
  }
}

async function saveLedger(id: string, ledger: string[]): Promise<boolean> {
  try {
    return await Storage.player.set(id, LEDGER_KEY, ledger)
  } catch (error) {
    console.log(`[Feedback] could not save the ledger of ${id}`, error)
    return false
  }
}
