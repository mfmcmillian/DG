// What a forged copy's stars unlock beyond bigger numbers (the pit,
// src/upgrades.ts): four specials for a weapon and four for an armor piece,
// earned at 1, 3 and 5 stars and at Mythic. The host applies them
// (src/dungeonEnemies.ts for the weapon's and Bloodthirst, src/heroVitals.ts
// for the rest of the armor's); the cards and the pit only name them.

import { MYTHIC_RANK, starsOf } from './gearBag'

export type SpecialId = 'executioner' | 'giantslayer' | 'echo' | 'wrath' | 'warden' | 'bloodthirst' | 'evasion' | 'undying'

/** The step the Mythic special sits at: one past the last star. */
export const MYTHIC_STEP = 6
/** The step each special unlocks at, in the order of the two lists below. */
export const SPECIAL_STEPS: readonly number[] = [1, 3, 5, MYTHIC_STEP]
export const WEAPON_SPECIALS: readonly SpecialId[] = ['executioner', 'giantslayer', 'echo', 'wrath']
export const ARMOR_SPECIALS: readonly SpecialId[] = ['warden', 'bloodthirst', 'evasion', 'undying']

/** Executioner: the multiplier on a blow to a body under this share of its health. */
export const EXECUTIONER = { below: 0.3, might: 1.25 }
/** Giantslayer: the multiplier on a blow to an elite or a boss. */
export const GIANTSLAYER = 1.2
/** Echo: every so many blows one strikes twice, the second for this share. */
export const ECHO = { every: 5, share: 0.5 }
/** Wrath: how far the killing blow carries, in metres. */
export const WRATH_RADIUS = 4
/** The armor's four, each per piece that has earned it. */
export const WARDEN = 0.03
export const BLOODTHIRST = 0.01
export const EVASION = 0.04
export const UNDYING = 0.1

/** English name and what it does (the UI translates both). The figures repeat the constants above: change them together. */
export const SPECIAL_INFO: Record<SpecialId, { name: string; about: string }> = {
  executioner: { name: 'Executioner', about: '+25% damage to enemies below 30% health' },
  giantslayer: { name: 'Giantslayer', about: '+20% damage to elites and bosses' },
  echo: { name: 'Echo', about: 'every fifth hit strikes twice, the second for half damage' },
  wrath: { name: 'Wrath', about: 'a kill carries the killing blow to every enemy within 4 m' },
  warden: { name: 'Warden', about: '3% less damage from elites and bosses, per piece' },
  bloodthirst: { name: 'Bloodthirst', about: 'heal 1% of max health on a kill, per piece' },
  evasion: { name: 'Evasion', about: '4% chance to shrug off a hit, per piece' },
  undying: { name: 'Undying', about: 'survive one killing blow per run, at 10% health per piece' }
}

/** How far a copy has climbed: its stars, or MYTHIC_STEP once it is Mythic. */
export function specialStep(rank: number, level: number): number {
  return rank >= MYTHIC_RANK ? MYTHIC_STEP : starsOf(level)
}

/** The specials a copy at `step` has, in the order it earned them. */
export function specialsAt(weapon: boolean, step: number): SpecialId[] {
  return (weapon ? WEAPON_SPECIALS : ARMOR_SPECIALS).filter((_, i) => step >= SPECIAL_STEPS[i])
}

/** The next special a copy at `step` would earn, and the step it comes at; undefined once it has all four. */
export function nextSpecial(weapon: boolean, step: number): { id: SpecialId; at: number } | undefined {
  const i = SPECIAL_STEPS.findIndex((at) => at > step)
  return i < 0 ? undefined : { id: (weapon ? WEAPON_SPECIALS : ARMOR_SPECIALS)[i], at: SPECIAL_STEPS[i] }
}
