// The hero's saved preferences travel as one free-form JSON string (`prefs`
// in saveHero/savedHero), so new switches never touch the frozen wire schema.
// settings.ts writes it on the client; the host reads the bits it enforces.

export type Prefs = {
  camera?: unknown; camV?: unknown; dev?: unknown; nat?: unknown; open?: unknown; lang?: unknown; hints?: unknown; fresh?: unknown; lv?: unknown; gwIntro?: unknown; gcReveal?: unknown; mobileTap?: unknown
  /** Camera shake on impacts: absent or 1 is on, 0 is the player's choice to go without. */
  shake?: unknown
  /** Saved since the Blade class started on a plain sword (2.8.15); absent, the hero began with the Prism Saber and owns it. */
  ps?: unknown
  /** Saved since gear became copies in a bag (2.8.35); absent, `unlocks` and `ups` are converted into one. */
  bg?: unknown
  /** Bag expansions bought from the Quartermaster: [weapon, armor]. */
  bagx?: unknown
  /** Tomes the hero holds: [tomes, Mythic Tomes] (gearBag.ts). */
  tomes?: unknown
  /** The hall's one-time card about stars and Mythic gear has been dismissed. */
  starsIntro?: unknown
}

export function parsePrefs(json: string | undefined): Prefs {
  if (!json) return {}
  try {
    const value = JSON.parse(json) as unknown
    return value && typeof value === 'object' ? (value as Prefs) : {}
  } catch {
    return {}
  }
}

/** The developer "every dungeon open" switch: the lobby lists every level as open and the host skips the progress lock. */
export function prefsOpenAll(json: string | undefined): boolean {
  const open = parsePrefs(json).open
  return open === 1 || open === true
}

/** Developer panel on: every level is selectable. Does not write fake clears. */
export function prefsHaveDevTools(json: string | undefined): boolean {
  const dev = parsePrefs(json).dev
  return dev === 1 || dev === true
}
