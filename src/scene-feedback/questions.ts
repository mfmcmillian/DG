import { QUESTION_BANK } from './lib/bank'
import { IntroSpec, QuestionSpec } from './lib/shared/series'

// Dungeons of Antrom playtest feedback, for players who already know the game.
// Asked from src/playtestFeedback.ts at three moments that make up the loop:
// back in the hall after a fortress run, after changing gear in the Inventory,
// and after offering an item to the pit's fire. Answering all three sections in
// full earns a wearable (src/playtestFeedbackServer.ts). The Settings sheet's
// Leave feedback form and the mystery-chest question are extras that do not
// count. Answers land in scene Storage as scene-feedback-N.csv
// (Creator Hub → Manage → View Storage).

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
  text: 'Three short check-ins while you play: after a run, after changing gear, and after the fire. Answer all three and a wearable is yours.'
}

// Once live, never change a question's text under its id: new wording, new id.
export const QUESTIONS = {
  // --- Finish a dungeon: back in the hall, won or lost ---
  runFit: {
    text: 'How well did the fortress difficulty fit you?',
    scale: 'FIT',
    commentPrompt: 'What made it too easy, too hard, or about right? (optional)'
  },
  runClear: {
    text: 'How clear was what you needed to do to clear the fortress?',
    scale: 'CLEAR',
    commentPrompt: 'What helped or confused you in the fortress? (optional)'
  },

  // --- Change gear: the Inventory closed after an equip ---
  gearEquip: {
    text: 'How easy or difficult was it to change your gear?',
    scale: 'EASE',
    commentPrompt: 'What made changing gear easy or hard? (optional)'
  },
  gearEffect: {
    text: 'How clear was what the new gear would change in a fight?',
    scale: 'CLEAR',
    commentPrompt: 'What did you look at to decide? (optional)'
  },

  // --- Upgrade gear: an item offered to the pit's fire ---
  upgradeClear: {
    text: "How clear was what the fire would do to your item?",
    scale: 'CLEAR',
    commentPrompt: 'What was clear or unclear about the offer? (optional)'
  },
  upgradePrice: {
    text: 'How fair did the coin price of the upgrade feel?',
    scale: 'FAIR',
    commentPrompt: 'What would make the price feel right? (optional)'
  },

  // --- Extras, not counted toward the wearable ---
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
