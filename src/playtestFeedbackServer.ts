// The thank-you for playtest feedback. The Scene Feedback server tells us every
// answer it accepts; when a hero has answered every question of a section
// (playtestFeedback.ts: the run questions, the chest question, the Leave
// feedback form) we ask the REWARDS_KEY_FEEDBACK dispenser for a wearable, once
// per section per hero, and tell the player. The dispenser has the last word:
// its own per-wallet limit decides whether a second section mints anything.

import { Storage } from '@dcl/sdk/server'
import { env, requestReward } from './giftDropServer'
import { sendNet } from './net'
import { FEEDBACK_SECTIONS, FeedbackSection } from './playtestFeedback'
import { AcceptedAnswer, onAnswer } from './scene-feedback/lib/server/server'

const KEY_NAME = 'REWARDS_KEY_FEEDBACK'
/** Per-hero save: the sections already thanked. */
const LEDGER_KEY = 'feedbackRewards'

/** address|trigger → the questions answered there, this boot. A group's rows arrive together on submit. */
const answered = new Map<string, Set<string>>()
/** address → the sections handled, so one hero never rolls the dispenser twice for the same one. */
const settled = new Map<string, Promise<void>>()

export function initializePlayerFeedbackServer() {
  onAnswer((answer) => {
    void onAccepted(answer)
  })
}

function sectionOf(trigger: string): FeedbackSection | undefined {
  for (const [name, section] of Object.entries(FEEDBACK_SECTIONS)) {
    if ((section.triggers as readonly string[]).includes(trigger)) return name as FeedbackSection
  }
  return undefined
}

async function onAccepted(answer: AcceptedAnswer) {
  const section = sectionOf(answer.trigger)
  if (!section || !answer.answered) return
  const id = answer.address.toLowerCase()
  const slot = `${id}|${answer.trigger}`
  const have = answered.get(slot) ?? new Set<string>()
  have.add(answer.questionId)
  answered.set(slot, have)
  const wanted = FEEDBACK_SECTIONS[section].questions as readonly string[]
  if (!wanted.every((q) => have.has(q))) return
  answered.delete(slot)
  // One hero, one section, one request at a time: a second complete group waits for the first verdict.
  const prior = settled.get(id) ?? Promise.resolve()
  const next = prior.then(() => thank(id, section)).catch((error) => console.log(`[Feedback] could not thank ${id} for ${section}`, error))
  settled.set(id, next)
}

async function thank(id: string, section: FeedbackSection) {
  const ledger = await readLedger(id)
  if (ledger.includes(section)) return
  const key = await env(KEY_NAME)
  if (!key) {
    console.log(`[Feedback] ${id} completed ${section}; ${KEY_NAME} is not set, nothing to hand out`)
    return
  }
  const grant = await requestReward(id, KEY_NAME, key)
  console.log(`[Feedback] ${id} completed ${section}: ${grant}`)
  // A network fault leaves the section open for next time; an answer from the service settles it.
  if (grant === 'failed') return
  ledger.push(section)
  try {
    await Storage.player.set(id, LEDGER_KEY, ledger)
  } catch (error) {
    console.log(`[Feedback] could not save the ledger of ${id}`, error)
  }
  if (grant === 'granted') sendNet('gwNote', { text: 'Thank you for the feedback! A wearable is on its way to your backpack.', args: '' }, { to: [id] })
  else sendNet('gwNote', { text: 'Thank you for the feedback!', args: '' }, { to: [id] })
}

async function readLedger(id: string): Promise<string[]> {
  try {
    const saved = await Storage.player.get<string[]>(id, LEDGER_KEY)
    return Array.isArray(saved) ? saved.filter((s): s is string => typeof s === 'string') : []
  } catch (error) {
    console.log(`[Feedback] could not read the ledger of ${id}`, error)
    // Unreadable: treat as thanked, rather than risk a double hand-out.
    return Object.keys(FEEDBACK_SECTIONS)
  }
}
