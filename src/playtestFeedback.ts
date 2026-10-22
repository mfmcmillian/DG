// Where the Scene Feedback module (src/scene-feedback, Decentraland's playtest
// survey) meets the game. Importing it is its whole setup, client and server:
// questions and the Intro come from scene-feedback/questions.ts, answers are
// written by the headless server to scene Storage as scene-feedback-N.csv.
// This file only decides when a question is worth asking, and asks it a beat
// after the moment it is about so the panel never lands over the hall banner
// or the chest's own note.

import { engine, InputModifier, PointerLock } from '@dcl/sdk/ecs'
import { feedback } from './scene-feedback'
import { feedback as panel } from './scene-feedback/lib/client/state'

/** Seconds between the moment and the question. */
const AFTER_RUN_DELAY = 3
const AFTER_CHEST_DELAY = 5

let pending: Array<{ left: number; fire: () => void }> = []

/** Back in the hall from a fortress: how it fit, whether the goal was clear, and the mood to go on. Won and lost are asked apart, once each per visit. */
export function askAfterRun(won: boolean) {
  const trigger = won ? 'run-won' : 'run-lost'
  later(AFTER_RUN_DELAY, () => {
    void feedback.intro(trigger)
    void feedback.ask(['runFit', 'runClear', 'playMore'], trigger)
  })
}

/** A mystery chest opened by this player: was it clear what came out of it. */
export function askAfterChest() {
  later(AFTER_CHEST_DELAY, () => {
    void feedback.intro('chest-opened')
    void feedback.ask('chestClear', 'chest-opened')
  })
}

/** The Settings sheet's Leave feedback button: the verdict and anything that went wrong, whenever the player chooses. */
export function openFeedbackForm() {
  void feedback.leaveFeedback(['worthIt', 'anythingWrong'], 'settings')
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
