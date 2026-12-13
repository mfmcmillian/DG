import { PVP_MAP_SEED } from './pvpMap'
// The dungeons and the difficulty table (this branch: hand-drawn maps in the
// Dungeon Quest shape, see src/dungeon/gauntlet.ts and src/dungeon/pass.ts). Pure data shared by
// the server (which simulates each party's run) and the clients (which build
// the layout and show the lobby), so a level is the same fortress everywhere.
//
// A realm is one Synty kit (a DungeonStyle) and a ladder of levels through
// it. Every level is a seed for the generator plus a tier that scales the
// enemies even on Normal; the difficulty multiplies on top. Level ids are
// flat integers across all realms: the `party` message, the saved progress
// array and every clear on record are indexed by them, so new levels are only
// ever appended to LEVELS and a realm's ladder is the order they appear in.
// The hub between runs is its own layout (HUB_LEVEL), not part of any realm.

import { StyleId } from '../dungeon/config'

export type RealmId = 'fortress' | 'pass' | 'castle' | 'forge' | 'bog' | 'thornwood' | 'crypt' | 'jade' | 'coast'

export type RealmDefinition = {
  id: RealmId
  name: string
  blurb: string
  /** The kit the realm's dungeons are built from. */
  style: StyleId
  /**
   * Which Sidekick packs dress the realm: every armor set from these packs is
   * tagged with the realm and drops nowhere else (scripts/outfits/outfits.json).
   */
  packs: string
  /** No map yet: the war table shows the page as coming soon and its sets cannot drop. */
  comingSoon?: boolean
}

export const REALMS: RealmDefinition[] = [
  {
    id: 'fortress', name: 'The Dark Fortress', style: 'open', packs: 'Fantasy Villagers, Starter',
    blurb: 'The Warlord\'s keep. Black stone, cages and braziers.'
  },
  {
    id: 'pass', name: 'The Frozen Pass', style: 'pass', packs: 'Viking Warriors',
    blurb: 'A gorge through the high peaks, held by the Jarl\'s Vikings. Snow, ice and axes.'
  },
  {
    id: 'bog', name: 'Bogmaw', style: 'bog', packs: 'Goblin Fighters',
    blurb: 'A goblin war camp in the swamp. Palisades, ballistas, bombs and the gong of the Goblin King.'
  },
  {
    id: 'castle', name: 'The Fallen Crown', style: 'castle', packs: 'Fantasy Knights', comingSoon: true,
    blurb: 'A king\'s castle, its garrison turned. Banners still hang in the halls.'
  },
  {
    id: 'thornwood', name: 'The Thornwood', style: 'open', packs: 'Elven Warriors', comingSoon: true,
    blurb: 'An elven wood gone wild. Living briar, old stone and archers who never miss.'
  },
  {
    id: 'crypt', name: 'The Crypt', style: 'crypt', packs: 'Fantasy Sorcerers, Fantasy Skeletons',
    blurb: 'Barrows under the hill. The sorcerers went down to study the dead, and stayed.'
  },
  {
    id: 'jade', name: 'The Jade Gate', style: 'open', packs: 'Samurai Warriors', comingSoon: true,
    blurb: 'A shrine fortress beyond the eastern sea. Lacquered plate and very sharp steel.'
  },
  {
    id: 'coast', name: 'The Drowned Coast', style: 'open', packs: 'Pirate Captains',
    blurb: 'A smugglers\' harbour of wrecks and sea caves. Cutlasses, powder and the Admiral\'s flag.'
  },
  {
    // The raid's ground only (RAID_LEVEL): no pack dresses it and no ladder level is set in it.
    id: 'forge', name: 'The Dwarven Forge', style: 'forge', packs: '',
    blurb: 'Lava ducts and saw traps. The Forge Lord still works the anvil.'
  }
]

/** The realms with no map yet, in the order the war table pages them after the last dungeon. */
export const COMING_SOON: RealmDefinition[] = REALMS.filter((r) => r.comingSoon)

export type LevelDefinition = {
  id: number
  realm: RealmId
  name: string
  blurb: string
  seed: number
  style: StyleId
  /** Base enemy scaling for this level before difficulty. */
  health: number
  damage: number
  /** Coins per kill are multiplied by this and the difficulty's factor. */
  coins: number
  /** The run fails when this many seconds pass without the boss falling (0: no limit). */
  seconds: number
  /**
   * Still being built: the war table skips its page (developer tools show it)
   * and the ladder steps over it, so a clear below never lands a party here.
   */
  hidden?: boolean
  /**
   * Put away: shown to nobody, not in a preview nor with developer tools, not
   * preloaded, never picked (set `hidden` as well so the ladder steps over it).
   * It keeps its id so saved progress arrays stay aligned.
   */
  shelved?: boolean
}

export const LEVELS: LevelDefinition[] = [
  {
    id: 0, realm: 'fortress', name: 'The Dark Fortress', seed: 1337, style: 'gauntlet',
    blurb: 'Two rooms, one Warden, then the Warlord. Ten minutes.',
    health: 1, damage: 1, coins: 1.5, seconds: 600
  },
  {
    id: 1, realm: 'pass', name: 'The Frozen Pass', seed: 2026, style: 'pass',
    blurb: 'Up the gorge: a frozen lake, two huskarls, the Jarl in his camp. Twelve minutes.',
    health: 1.35, damage: 1.25, coins: 2, seconds: 720
  },
  {
    id: 2, realm: 'bog', name: 'Bogmaw', seed: 4041, style: 'bog',
    blurb: 'Through the marsh: the palisade and its ballistas, the bone yard, the shaman totems, the Goblin King. Fourteen minutes.',
    health: 1.7, damage: 1.5, coins: 2.6, seconds: 840
  },
  {
    id: 3, realm: 'crypt', name: 'The Crypt', seed: 6066, style: 'crypt',
    blurb: 'Under the hill: the graveyard, the ossuary and its Bone Warden, the witches\' catacombs, the Gargoyle\'s chapel, and Morvane the Lich, who raises what you kill. Fifteen minutes.',
    health: 2.0, damage: 1.7, coins: 3.0, seconds: 900
  },
  {
    id: 4, realm: 'fortress', name: 'The Skyhold', seed: 7077, style: 'isle',
    blurb: 'The Warlord\'s eyrie: courts and ramparts on a rock above the clouds, bridges between them, the keep gate at the top. Twelve minutes.',
    health: 2.0, damage: 1.7, coins: 3, seconds: 720, hidden: true, shelved: true
  },
  {
    id: 5, realm: 'coast', name: 'The Drowned Coast', seed: 8088, style: 'coast',
    // Drawn for a party of eight: ten fights, every one growing with the setting and the party (src/dungeon/coast.ts).
    blurb: 'Sea stacks in the mist: the wreck, the smugglers\' dock, the sea cave and its hoard, the Admiral at his quay with the flagship alongside. For a full party. Twenty minutes.',
    health: 2.2, damage: 1.8, coins: 3.2, seconds: 1200
  }
]

export type DifficultyDefinition = {
  id: number
  name: string
  health: number
  damage: number
  /** Extra enemies added to every wave. */
  extra: number
  coins: number
  /** The hero level it asks for; the server refuses a party below it. */
  level: number
}

/**
 * Easy to Impossible. Each step adds enemies, health and damage and pays more coin, experience
 * (src/shared/progression.ts diffXp) and rarer armor (src/weapons.ts ARMOR_RANK_WEIGHTS: two
 * rarity steps per difficulty). Nightmare and Impossible are for heroes who have outgrown Hard.
 */
export const DIFFICULTIES: DifficultyDefinition[] = [
  { id: 0, name: 'Easy', health: 1, damage: 1, extra: 0, coins: 1, level: 1 },
  { id: 1, name: 'Medium', health: 1.6, damage: 1.4, extra: 1, coins: 2, level: 5 },
  { id: 2, name: 'Hard', health: 2.4, damage: 1.9, extra: 2, coins: 3, level: 10 },
  { id: 3, name: 'Nightmare', health: 3.4, damage: 2.5, extra: 3, coins: 4, level: 20 },
  { id: 4, name: 'Impossible', health: 5, damage: 3.4, extra: 4, coins: 6, level: 30 }
]

/** The hardest difficulty a hero of this level may pick (0 when none: Easy is always open). */
export function difficultyAllowed(heroLevel: number): number {
  let best = 0
  for (const d of DIFFICULTIES) if (heroLevel >= d.level) best = d.id
  return best
}

/** The Pit of Chains is closed on this branch: one map, one boss. */
export const RAID_OPEN = false

/**
 * The hub between runs: its own small keep (the `hall` style) so coming back
 * from a fortress never looks like the same fortress emptied out. Not in
 * LEVELS, never has enemies; the scene.json spawn point sits on its entrance.
 */
export const HUB_LEVEL: LevelDefinition = {
  id: -1, realm: 'fortress', name: 'The Hall of Antrom', seed: 1, style: 'hall',
  blurb: 'Where champions gather between fortresses.',
  health: 1, damage: 1, coins: 1, seconds: 0
}

/**
 * The Pit of Chains: the realm's one raid, a ring of ruined dwarven stone over
 * lava where the Chained Colossus stands (src/raid/). Like the hub it is an
 * authored layout outside LEVELS, reached from the hall's summoning circle
 * rather than the lobby. One shared arena per realm: the raid party
 * (RAID_PARTY) never disbands and anyone may drop in while the fight is up.
 */
export const RAID_LEVEL: LevelDefinition = {
  id: -2, realm: 'forge', name: 'The Pit of Chains', seed: 2, style: 'pit',
  blurb: 'The Chained Colossus. Bring everyone.',
  health: 1, damage: 2.4, coins: 4, seconds: 0
}

export const RAID_PARTY = 'raid'
export const MAX_RAID = 8

/** The Pit layout without its raid boss: a sealed, readable floor for the opt-in 2v2 arena. */
export const PVP_LEVEL: LevelDefinition = {
  id: -4, realm: 'forge', name: 'The Antrom Arena', seed: PVP_MAP_SEED, style: 'pit',
  blurb: '4v4. Farm, raid and defend. Five minutes; highest score wins.',
  health: 1, damage: 1, coins: 1, seconds: 0
}

/**
 * The Barrow Yard: Gravewatch's graveyard (src/dungeon/barrowYard.ts), drawn
 * with the Crypt's kit on its own `yard` style. Outside the ladder and open to
 * everyone: a four-minute two-stage run for the daily Rounds (any party may
 * pick it), and on Saturday nights the Rising's arena, where the whole server
 * fights the Demon in one party (RISING_PARTY, src/raid/risingServer.ts).
 */
export const BARROW_YARD: LevelDefinition = {
  id: -3, realm: 'crypt', name: 'The Barrow Yard', seed: 3131, style: 'yard',
  blurb: 'The graveyard under the hill. Two stages, five minutes: the dead claw out of the graves at the Lychgate, and the Barrow Warden holds the barrow with two witches raising.',
  health: 1.6, damage: 1.5, coins: 2.2, seconds: 300
}

/** Event-only entry: same Crypt map, separate party, encounters and rewards. */
export const RISING_CRYPT: LevelDefinition = {
  id: -5, realm: 'crypt', name: 'The Rising: The Last Seal', seed: 6066, style: 'crypt',
  blurb: 'Fight through the Crypt. Four masters. One final seal.',
  health: 1.6, damage: 1.5, coins: 2.2, seconds: 0
}
export const RISING_PARTY = 'rising'

/**
 * The Trial (src/gravewatchServer.ts): the Barrow Yard with Krampus alone in
 * his circle. One hero, a fixed clock from the first step into the barrow
 * (src/shared/gravewatch.ts TRIAL_SECONDS), and a master who cannot be killed:
 * the damage dealt is the score. Its own clock, so `seconds` is 0.
 */
export const TRIAL_LEVEL: LevelDefinition = {
  id: -6, realm: 'crypt', name: 'The Krampus Trial', seed: 3131, style: 'yard',
  blurb: 'Alone against Krampus. Ninety seconds. Every point of damage counts.',
  health: 1, damage: 1, coins: 0, seconds: 0
}

/**
 * The Frozen Depths: the Frozen Pass's kit and its Vikings on a map the
 * generator cuts (src/dungeon/generator.ts), a different one for each run:
 * the party's `chapter` is added to the seed (runSeed). Outside the ladder,
 * on the war table while Yuletide Slayer runs, and where the Long Night's
 * fights are (src/shared/longNight.ts): a leader on one of its steps walks that step's map.
 */
export const FROST_LEVEL: LevelDefinition = {
  id: -7, realm: 'pass', name: 'The Long Night', seed: 1225, style: 'frost',
  blurb: 'Yuletide Slayer: Krampus has the hall\'s Yule hoard. Follow his trail under the pass, a chapter at a time.',
  health: 1.35, damage: 1.25, coins: 2, seconds: 900
}

/** Frozen Depths maps numbered below this are the Long Night's own (src/shared/longNight.ts); the host hands out the rest in turn. */
export const FROST_QUEST_MAPS = 1000

/** The seed a run's map is cut from: the level's own, but for the Frozen Depths, where `variant` (the party's `chapter`) picks the map. */
export function runSeed(level: LevelDefinition, variant = 0): number {
  return level.id === FROST_LEVEL.id ? level.seed + Math.max(0, Math.floor(variant) || 0) : level.seed
}

export function realmById(id: RealmId): RealmDefinition {
  return REALMS.find((r) => r.id === id) ?? REALMS[0]
}

/** A realm's ladder, in play order. */
export function realmLevels(realm: RealmId): LevelDefinition[] {
  return LEVELS.filter((l) => l.realm === realm)
}

/** The realm a level belongs to (the first realm for the hub and unknown ids). */
export function realmOfLevel(level: number): RealmDefinition {
  return realmById(LEVELS[level]?.realm ?? REALMS[0].id)
}

/**
 * Whose armor sets a realm's dungeons drop: its own, since every Sidekick pack
 * dresses one realm (src/outfitCatalog.json). A realm with no map yet lends to
 * nobody; its sets wait, marked coming soon, until the map ships. Rarity is not
 * the realm's: a piece is as rare as the difficulty it fell on (src/weapons.ts rollArmorRank).
 */
export const ARMOR_DROP_REALMS: Record<RealmId, readonly RealmId[]> = {
  fortress: ['fortress'], pass: ['pass'], bog: ['bog'], castle: ['castle'], forge: ['forge'], thornwood: ['thornwood'], crypt: ['crypt'], jade: ['jade'], coast: ['coast']
}

/** The maps whose enemies drop a realm's armor sets, by name. */
export function armorDropLevels(realm: RealmId): LevelDefinition[] {
  return LEVELS.filter((l) => ARMOR_DROP_REALMS[l.realm].includes(realm))
}

/** The level that follows a cleared one on the linear ladder (hidden ones skipped), or undefined after the last. */
export function nextLevel(level: number): LevelDefinition | undefined {
  if (level < 0) return undefined
  return LEVELS.find((l) => l.id > level && !l.hidden)
}

/** The level before this one on the linear ladder (hidden ones skipped, as nextLevel skips them), or undefined for the first. */
export function previousLevel(level: number): LevelDefinition | undefined {
  for (let i = Math.min(level, LEVELS.length) - 1; i >= 0; i--) if (!LEVELS[i].hidden) return LEVELS[i]
  return undefined
}

export const MAX_PARTY = 8

/**
 * How a fortress grows with the party that walks in: a hero alone or a pair meet
 * the map as drawn; every two more heroes add a grunt to each combat wave, and
 * every hero past the first thickens every enemy a little and sharpens them less.
 * Both sides of the run (the host's sim and each client's) size from the same count.
 */
export function partyScaling(size: number): { extra: number; health: number; damage: number } {
  const n = Math.max(1, Math.min(MAX_PARTY, Math.floor(size) || 1))
  return { extra: Math.floor((n - 1) / 2), health: 1 + 0.06 * (n - 1), damage: 1 + 0.03 * (n - 1) }
}

/** A level by id, the hub and the raid included (they carry their own ids below zero). */
export function levelById(id: number): LevelDefinition {
  if (id === RAID_LEVEL.id) return RAID_LEVEL
  if (id === PVP_LEVEL.id) return PVP_LEVEL
  if (id === HUB_LEVEL.id) return HUB_LEVEL
  if (id === BARROW_YARD.id) return BARROW_YARD
  if (id === RISING_CRYPT.id) return RISING_CRYPT
  if (id === TRIAL_LEVEL.id) return TRIAL_LEVEL
  if (id === FROST_LEVEL.id) return FROST_LEVEL
  return LEVELS[Math.max(0, Math.min(LEVELS.length - 1, Math.floor(id)))]
}

/** The level's name for the roster and prompts, whatever the id. */
export function levelNameOf(id: number): string {
  return levelById(id).name
}

export function difficultyById(id: number): DifficultyDefinition {
  return DIFFICULTIES[Math.max(0, Math.min(DIFFICULTIES.length - 1, Math.floor(id)))]
}

/**
 * Progress is one number per level id: 0 = never cleared, n = cleared up to
 * difficulty n-1. One linear ladder: each later level opens once the one
 * before it has been cleared; a hidden level (a map still being built) is not
 * a rung, so the one after it opens on the clear below it (the Coast on the
 * Crypt's, while the Skyhold is hidden). Developer tools skip this gate without writing clears.
 */
export function levelUnlocked(progress: readonly number[], level: number): boolean {
  if (level <= 0) return true
  const before = previousLevel(level)
  return !before || (progress[before.id] ?? 0) > 0
}
