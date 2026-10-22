import { QUESTION_BANK } from './lib/bank'
import { IntroSpec, QuestionSpec } from './lib/shared/series'

// Dungeons of Antrom playtest feedback. Asked from src/playtestFeedback.ts: after a
// fortress run, after a mystery chest, and from the Settings sheet's Leave feedback button.
// Answers land in scene Storage as scene-feedback-N.csv (Creator Hub → Manage → View Storage).

// "Ask <id>" buttons top-left for the World's owner and deployers only, never players.
// Off: they would sit over the hall HUD while testing in the live world.
export const DEBUG = false

// Local preview only: the phone layout on desktop. Ignored once deployed.
export const PREVIEW_MOBILE = false

// Game-triggered questions go only to players who accepted the Intro.
export const ASK_PARTICIPANTS_ONLY = true

// Shown once per visit before the first question. Accept: participant. Skip / ×: no
// game questions this visit (Leave feedback in Settings still works).
export const INTRO: IntroSpec | null = {
  title: "Hi, we're the Dungeons of Antrom team!",
  text: "We're testing the fortresses and the Chest Party and would love to hear what you think. A few quick questions now and then; your answers help us tune the game."
}

// Once live, never change a question's text under its id: new wording, new id.
export const QUESTIONS = {
  // After a run, won or lost: does the fortress land where it should for this player.
  runFit: {
    text: 'How well did the fortress difficulty fit you?',
    scale: 'FIT',
    commentPrompt: 'What made it too easy, too hard, or about right? (optional)'
  },
  // After a run: is the goal taught, or guessed (bank H02 adapted).
  runClear: {
    text: 'How clear was what you needed to do to clear the fortress?',
    scale: 'CLEAR',
    commentPrompt: 'What helped or confused you in the fortress? (optional)'
  },
  // After a run: do sessions end here, or carry on.
  playMore: QUESTION_BANK.motivation.playMore,

  // After opening a mystery chest: did the player understand what they got (wearable or embers).
  chestClear: {
    text: 'How clear was what you received from the mystery chest?',
    scale: 'CLEAR',
    commentPrompt: 'What did you get, and what did you expect? (optional)'
  },

  // Leave feedback form: the overall verdict, comparable across builds.
  worthIt: QUESTION_BANK.motivation.worthIt,
  // Leave feedback form: bugs and oddities in the player's words.
  anythingWrong: {
    text: 'Was there anything annoying, unusual, or wrong during your visit?',
    commentOnly: true,
    commentPrompt: 'What happened, and what were you trying to do?'
  }
} satisfies Record<string, QuestionSpec>
