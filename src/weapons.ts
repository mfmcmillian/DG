// Weapons as loot: classes, rarities and drop tables. Pure data and pure
// functions, used by the host (drop rolls, hit resolution), the client
// (damage numbers, pickups, inventory) and the UI (colors, labels).
//
// The look of a weapon is its GLB; how it fights is its class; how rare it is
// decides its flat damage bonus and how often the dungeon hands one over.

import { Color4 } from '@dcl/sdk/math'
import { ArmorRealm, EQUIPMENT_ITEMS, EQUIPMENT_SLOTS, EquipmentItem, EquipmentLoadout, getEquipmentItemOrNull } from './equipmentCatalog'
import { t } from './i18n'
import { affixOf } from './shared/affixes'
import { LEVELS } from './shared/levels'
import { levelFlatBonus, levelMultiplier, upgradeAffixOf, upgradeLevelOf, upgradeRankOf } from './shared/upgradeRanks'
import { MYTHIC_RANK } from './shared/gearBag'

export type WeaponClass = 'sword' | 'dagger' | 'axe' | 'mace' | 'hammer' | 'club' | 'great' | 'bow' | 'gun' | 'staff' | 'sceptre' | 'scythe'
export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic'

export type WeaponStats = {
  /** Multiplier on a blow's base damage. */
  damage: number
  /** Multiplier on how long the target reels. */
  stagger: number
  /** Multiplier on how far the target is shoved. */
  knockback: number
  /** Flat damage added before guard reduction (from rarity). */
  bonus: number
}

export const WEAPON_CLASSES: Record<WeaponClass, { label: string; blurb: string } & Omit<WeaponStats, 'bonus'>> = {
  sword: { label: 'Sword', blurb: 'Balanced. The blade every clip was made for.', damage: 1, stagger: 1, knockback: 1 },
  dagger: { label: 'Dagger', blurb: 'Light and quick. Less weight behind every cut.', damage: 0.82, stagger: 0.7, knockback: 0.6 },
  axe: { label: 'Axe', blurb: 'Heavy edge. Hits harder, shoves less.', damage: 1.2, stagger: 1, knockback: 0.9 },
  mace: { label: 'Mace', blurb: 'Blunt weight. Reels the target and breaks stances.', damage: 1.05, stagger: 1.4, knockback: 1.3 },
  hammer: { label: 'Hammer', blurb: 'Slow iron. Long stagger, long shove.', damage: 1.1, stagger: 1.5, knockback: 1.5 },
  club: { label: 'Club', blurb: 'Crude and heavy. More shove than cut.', damage: 0.9, stagger: 1.2, knockback: 1.3 },
  great: { label: 'Greatweapon', blurb: 'Two hands\' worth of steel swung with one. Everything hits harder.', damage: 1.35, stagger: 1.25, knockback: 1.35 },
  // Class weapons: the archer's and the spellblade's. Their reach is in the motion, not the class.
  bow: { label: 'Bow', blurb: 'Arrows from range. Light shafts reel less; a volley makes up for it.', damage: 1, stagger: 0.8, knockback: 0.7 },
  gun: { label: 'Flintlock', blurb: 'Shot from range. Slower to bring up than a bow, and heavier when it lands.', damage: 1.15, stagger: 1.1, knockback: 1 },
  staff: { label: 'Staff', blurb: 'Bolts and bursts. Hits stagger more than they shove.', damage: 1, stagger: 1.2, knockback: 0.8 },
  sceptre: { label: 'Sceptre', blurb: 'A short casting focus. Sharper bolts, less weight behind the stagger.', damage: 1.1, stagger: 0.9, knockback: 0.7 },
  scythe: { label: 'Scythe', blurb: 'A reaper\'s reach in close, with a soul cast held in reserve.', damage: 1.08, stagger: 1.1, knockback: 0.9 }
}

export type WeaponTemper = NonNullable<NonNullable<EquipmentItem['weapon']>['temper']>

/**
 * How one weapon leans within its class: small, fixed, and the same for every
 * copy, so a Freebooter's Cutlass is not a Corsair's Cutlass. Multiplied onto
 * the class's numbers. A weapon the manifest gives no temper takes one from its
 * id, so the spread across a class is even and never changes between builds.
 */
export const WEAPON_TEMPERS: Record<WeaponTemper, { label: string; blurb: string } & Omit<WeaponStats, 'bonus'>> = {
  balanced: { label: 'Balanced', blurb: 'True to its class.', damage: 1, stagger: 1, knockback: 1 },
  keen: { label: 'Keen', blurb: 'Bites deeper, shoves less.', damage: 1.06, stagger: 0.92, knockback: 0.9 },
  weighted: { label: 'Weighted', blurb: 'Slower to bite, longer to reel.', damage: 0.95, stagger: 1.2, knockback: 1.1 },
  brutal: { label: 'Brutal', blurb: 'Throws them back.', damage: 0.97, stagger: 0.95, knockback: 1.35 },
  fine: { label: 'Fine', blurb: 'A little better at everything but the shove.', damage: 1.03, stagger: 1.06, knockback: 0.85 }
}
const TEMPER_ORDER: WeaponTemper[] = ['balanced', 'keen', 'weighted', 'brutal', 'fine']

/** The temper of a weapon id: the manifest's, or a stable draw from the id. */
export function weaponTemper(id: string): WeaponTemper {
  const info = weaponInfo(id)
  if (info?.temper) return info.temper
  let h = 5381
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 33) ^ id.charCodeAt(i)) >>> 0
  return TEMPER_ORDER[h % TEMPER_ORDER.length]
}

/**
 * The tiers. `damage` multiplies a blow like the class and temper do, `bonus`
 * is added flat after. Each tier's multiplier is at least 12% over the one
 * below, which is more than the whole temper spread (keen 1.06 over weighted
 * 0.95), so within a weapon class any copy of a higher tier out-hits any copy
 * of a lower one at the same forge level: rarity is a step up, never flavour.
 * Common is 1 so the starters and the early dungeons stand where they were.
 */
export const RARITIES: Record<Rarity, { label: string; rank: number; damage: number; bonus: number; color: Color4; coins: number }> = {
  common: { label: 'Common', rank: 0, damage: 1, bonus: 0, color: Color4.create(0.82, 0.82, 0.8, 1), coins: 3 },
  uncommon: { label: 'Uncommon', rank: 1, damage: 1.12, bonus: 2, color: Color4.create(0.45, 0.9, 0.45, 1), coins: 6 },
  rare: { label: 'Rare', rank: 2, damage: 1.25, bonus: 4, color: Color4.create(0.4, 0.7, 1, 1), coins: 12 },
  epic: { label: 'Epic', rank: 3, damage: 1.4, bonus: 6, color: Color4.create(0.78, 0.5, 1, 1), coins: 25 },
  legendary: { label: 'Legendary', rank: 4, damage: 1.57, bonus: 9, color: Color4.create(1, 0.72, 0.25, 1), coins: 50 },
  // No drop falls Mythic: the pit makes a Legendary copy one, on tomes (src/upgrades.ts).
  mythic: { label: 'Mythic', rank: 5, damage: 2.2, bonus: 17, color: Color4.create(1, 0.27, 0.3, 1), coins: 100 }
}

/** The rarities a drop can fall at, lowest first. Mythic is not among them. */
export const RARITY_ORDER: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary']

export type DropSource = 'grunt' | 'elite' | 'boss'

const SWORD_STATS: WeaponStats = { damage: 1, stagger: 1, knockback: 1, bonus: 0 }

/**
 * Pride weapons sit above legendary: legendary's flat bonus and more, and a
 * multiplier on top of the class's. They never roll in the common loot; the
 * Colossus leaves one now and then, and a Hard fortress boss rarely.
 */
export const PRIDE = { damage: 1.15, bonus: 5, raidChance: 0.12, bossChance: 0.04 }

export function weaponInfo(id: string): EquipmentItem['weapon'] | undefined {
  return getEquipmentItemOrNull(id)?.weapon
}

/**
 * How this weapon id fights. Unknown or missing weapons fight like a plain sword.
 * The rarity bonus counts the steps the drop fell with and the damage the pit's
 * level: this hero's by default, or `rank` and `level` when the host scores a
 * blow with what the striker's HeroBody declares. The weapon's own temper and
 * the copy's affix (`affix`, likewise this hero's by default) sit on top.
 */
export function weaponStats(id: string | undefined, withBonus = true, rank?: number, level?: number, affix?: number): WeaponStats {
  const info = id ? weaponInfo(id) : undefined
  if (!info) return SWORD_STATS
  const cls = WEAPON_CLASSES[info.class]
  const temper = WEAPON_TEMPERS[weaponTemper(id!)]
  const mark = affixOf(affix ?? upgradeAffixOf(id))
  const rarity = rarityOf(id!, rank ?? upgradeRankOf(id))
  const pride = info.pride ? PRIDE.damage : 1
  const at = level ?? upgradeLevelOf(id)
  const forged = levelMultiplier(at)
  return {
    damage: cls.damage * temper.damage * RARITIES[rarity].damage * (mark?.damage ?? 1) * pride * forged,
    stagger: cls.stagger * temper.stagger * (mark?.stagger ?? 1),
    knockback: cls.knockback * temper.knockback * (mark?.knockback ?? 1),
    bonus: withBonus ? RARITIES[rarity].bonus + (info.pride ? PRIDE.bonus : 0) + levelFlatBonus(at) + (mark?.bonus ?? 0) : 0
  }
}

/** `steps` rarity tiers above `rarity`, capped at legendary. */
export function raiseRarity(rarity: Rarity, steps: number): Rarity {
  const at = Math.min(RARITY_ORDER.length - 1, RARITIES[rarity].rank + Math.max(0, Math.floor(steps)))
  return RARITY_ORDER[at]
}

/** The tier above `rarity`, or undefined at legendary. */
export function nextRarity(rarity: Rarity): Rarity | undefined {
  return RARITY_ORDER[RARITIES[rarity].rank + 1]
}

/**
 * How rare an item is on the page. Every weapon and every piece of armor is
 * common there: a copy is as rare as the drop that brought it (rollArmorRank,
 * rollWeaponLoot), kept as rarity steps in the bag (src/shared/gearBag.ts).
 * Only a Pride weapon is printed above common and never falls lower.
 */
export function baseRarityOf(id: string): Rarity {
  const item = getEquipmentItemOrNull(id)
  return item?.weapon?.pride ? item.weapon.rarity : 'common'
}

/** How rare this hero's copy of an item is: the page raised by the steps its drop fell with, or Mythic once the pit has made it so. */
export function rarityOf(id: string, rank: number = upgradeRankOf(id)): Rarity {
  return rank >= MYTHIC_RANK ? 'mythic' : raiseRarity(baseRarityOf(id), rank)
}

/** The rank a weapon's printed rarity stands for, for converting saves from before every weapon fell at every rarity. */
export function printedRankOf(id: string): number {
  const item = getEquipmentItemOrNull(id)
  return item?.weapon && !item.weapon.pride ? RARITIES[item.weapon.rarity].rank : 0
}

/**
 * What of a loadout is legendary, by the ranks `rankOf` gives each copy (this
 * hero's own by default; a remote hero's as their synced look declares): the
 * weapon, and how many armor pieces. Drives the aura (src/legendaryAura.ts).
 */
export function legendaryPieces(loadout: EquipmentLoadout, rankOf: (id: string) => number = upgradeRankOf): { weapon: boolean; pieces: number } {
  let pieces = 0
  for (const slot of EQUIPMENT_SLOTS) {
    if (slot.id !== 'weapon' && RARITIES[rarityOf(loadout[slot.id], rankOf(loadout[slot.id]))].rank >= RARITIES.legendary.rank) pieces++
  }
  // A Mythic copy was Legendary first, and keeps the aura.
  return { weapon: RARITIES[rarityOf(loadout.weapon, rankOf(loadout.weapon))].rank >= RARITIES.legendary.rank, pieces }
}

/** Armor pieces of every set found in `realms`. Any class wears any set. */
export function armorDropsFor(realms: readonly ArmorRealm[]): EquipmentItem[] {
  return EQUIPMENT_ITEMS.filter((item) => !item.weapon && !!item.realm && realms.includes(item.realm))
}

/** How often a slain enemy leaves a piece of armor when it left no weapon. The boss always does. */
const ARMOR_CHANCE: Record<DropSource, number> = { grunt: 0.04, elite: 0.14, boss: 1 }

/**
 * Roll an armor drop for a slain enemy: a piece of one of the sets the map
 * drops (ARMOR_DROP_REALMS), or '' for nothing.
 */
export function rollArmorDrop(
  source: DropSource, realms: readonly ArmorRealm[], rng: () => number = Math.random, wearable?: (item: EquipmentItem) => boolean
): string {
  if (!realms.length || rng() >= ARMOR_CHANCE[source]) return ''
  let pieces = armorDropsFor(realms)
  // Cut for the hero it falls for, when the realm has anything for them.
  if (wearable) {
    const fitted = pieces.filter(wearable)
    if (fitted.length) pieces = fitted
  }
  if (!pieces.length) return ''
  return pieces[Math.min(pieces.length - 1, Math.floor(rng() * pieces.length))].id
}

/**
 * How rare a piece of armor falls, by the run's difficulty and who dropped it,
 * as percent weights common..legendary. Two steps per difficulty; an elite is
 * half a difficulty ahead of the grunts, the boss a whole one. Easy grunts
 * never leave better than rare; legendary starts on Hard, and from Nightmare on
 * nothing worse than rare falls at all.
 */
const ARMOR_RANK_WEIGHTS: number[][] = [
  [60, 30, 10, 0, 0],
  [40, 35, 20, 5, 0],
  [15, 40, 35, 10, 0],
  [8, 28, 38, 20, 6],
  [0, 15, 40, 30, 15],
  [0, 8, 32, 38, 22],
  [0, 0, 25, 45, 30],
  [0, 0, 15, 45, 40],
  [0, 0, 5, 45, 50],
  [0, 0, 0, 40, 60],
  [0, 0, 0, 30, 70]
]

/** The rarity steps (0 common .. 4 legendary) a fresh armor drop carries. `diff` is the run's difficulty index. */
export function rollArmorRank(source: DropSource, diff: number, rng: () => number = Math.random): number {
  const step = Math.max(0, Math.min(ARMOR_RANK_WEIGHTS.length - 1, diff * 2 + (source === 'boss' ? 2 : source === 'elite' ? 1 : 0)))
  const weights = ARMOR_RANK_WEIGHTS[step]
  let pick = rng() * weights.reduce((a, b) => a + b, 0)
  for (let i = 0; i < weights.length; i++) {
    pick -= weights[i]
    if (pick < 0) return i
  }
  return weights.length - 1
}

export function rarityColor(id: string): Color4 {
  return RARITIES[rarityOf(id)].color
}

/** "Keen Broadsword": the copy's affix before the name, when it has one. */
export function gearDisplayName(item: EquipmentItem, affix: number = upgradeAffixOf(item.id)): string {
  const mark = affixOf(affix)
  return mark ? `${t(mark.name)} ${item.name}` : item.name
}

/** "Epic · Level 4 · Weighted · Sword · Dark Fortress", for this hero's copy in use or the copy given by `rank` and `level`; the affix is in the name. */
export function weaponSubtitle(item: EquipmentItem, rank: number = upgradeRankOf(item.id), level: number = upgradeLevelOf(item.id)): string {
  if (!item.weapon) return ''
  const rarity = t(RARITIES[rarityOf(item.id, rank)].label)
  const forged = level > 1 ? ` · ${t('Level {n}', { n: level })}` : ''
  const pride = item.weapon.pride ? `${t('Pride')} · ` : ''
  const temper = weaponTemper(item.id)
  const lean = temper === 'balanced' ? '' : ` · ${t(WEAPON_TEMPERS[temper].label)}`
  return `${pride}${rarity}${forged}${lean} · ${t(WEAPON_CLASSES[item.weapon.class].label)} · ${item.weapon.pack}`
}

/** "+20% damage · +40% stagger · +4 flat damage · Level 6: +25% damage, +5 flat" for the inventory. */
export function weaponStatLine(item: EquipmentItem, rank: number = upgradeRankOf(item.id), level: number = upgradeLevelOf(item.id), affix: number = upgradeAffixOf(item.id)): string {
  if (!item.weapon) return ''
  const s = weaponStats(item.id, true, rank, level, affix)
  const parts: string[] = []
  const pct = (v: number) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`
  if (Math.round(s.damage * 100) !== 100) parts.push(t('{pct} damage', { pct: pct(s.damage - 1) }))
  if (Math.round(s.stagger * 100) !== 100) parts.push(t('{pct} stagger', { pct: pct(s.stagger - 1) }))
  if (Math.round(s.knockback * 100) !== 100) parts.push(t('{pct} knockback', { pct: pct(s.knockback - 1) }))
  if (s.bonus) parts.push(t('+{n} flat damage', { n: s.bonus }))
  if (level > 1) parts.push(t('Level {n}: {pct} damage, +{flat} flat', { n: level, pct: pct(levelMultiplier(level) - 1), flat: levelFlatBonus(level) }))
  return parts.length ? parts.join(' · ') : t('Balanced')
}

// --- drop tables (host) --------------------------------------------------------------


/** Chance that a slain enemy of this kind drops a weapon at all. */
const DROP_CHANCE: Record<DropSource, number> = { grunt: 0.05, elite: 0.3, boss: 1 }

/**
 * Rarity weights at the first fortress on Normal. Each step of level or
 * difficulty moves weight up the ladder; the boss rolls two steps ahead of
 * the room he is in, and never below rare.
 */
const BASE_WEIGHTS: Record<Rarity, number> = { common: 58, uncommon: 30, rare: 10, epic: 2, legendary: 0, mythic: 0 }

function rarityWeights(steps: number): Record<Rarity, number> {
  const w = { ...BASE_WEIGHTS }
  for (let i = 0; i < steps; i++) {
    // Shift a slice of every tier one rung up.
    const shift = { common: w.common * 0.3, uncommon: w.uncommon * 0.25, rare: w.rare * 0.25, epic: w.epic * 0.3 }
    w.common -= shift.common
    w.uncommon += shift.common - shift.uncommon
    w.rare += shift.uncommon - shift.rare
    w.epic += shift.rare - shift.epic
    w.legendary += shift.epic
  }
  return w
}

export function allWeapons(): EquipmentItem[] {
  return EQUIPMENT_ITEMS.filter((item) => !!item.weapon)
}

/** The weapons ordinary drops draw from: everything but the Pride tier and the enemies' own. */
function lootWeapons(): EquipmentItem[] {
  return allWeapons().filter((item) => !item.weapon!.pride && !item.weapon!.npc)
}

/** A Pride weapon somebody in `pool` can wield, or '' when the pack has none for them. */
export function rollPrideDrop(pool: WeaponClass[] | undefined, rng: () => number = Math.random): string {
  const candidates = allWeapons().filter((item) => item.weapon!.pride && (!pool || pool.includes(item.weapon!.class)))
  if (!candidates.length) return ''
  return candidates[Math.min(candidates.length - 1, Math.floor(rng() * candidates.length))].id
}

/**
 * Roll a weapon drop for a slain enemy: the item id, or '' for nothing.
 * `level` and `diff` are the run's indices (0-based); `rng` is 0..1. `pool`
 * restricts the draw to weapon classes somebody in the party can use
 * (src/heroClasses.ts weaponPoolFor); undefined means every class.
 */
/** The Colossus's reward: now and then a Pride weapon, else a weapon the hero's class can wield, fallen Legendary. */
export function rollRaidDrop(pool: WeaponClass[], rng: () => number = Math.random): { id: string; up: number } {
  if (rng() < PRIDE.raidChance) {
    const pride = rollPrideDrop(pool, rng)
    if (pride) return { id: pride, up: 0 }
  }
  // The raid is no realm's: steel tied to one stays there.
  const usable = lootWeapons().filter((item) => pool.includes(item.weapon!.class) && !item.weapon!.realm)
  if (!usable.length) return { id: '', up: 0 }
  return { id: usable[Math.min(usable.length - 1, Math.floor(rng() * usable.length))].id, up: RARITIES.legendary.rank }
}

/**
 * Tomes a fortress boss leaves each hero, by the run's difficulty (Easy ..
 * Impossible): the chance of any, the most that fall, and the chance of a
 * Mythic Tome beside them. Nothing below Nightmare, and Mythic Tomes only on
 * Impossible. Set against the costs in src/shared/gearBag.ts, one weapon is
 * about 500 Impossible runs for its five stars (0.3 a run of 150) and about
 * 500 more for Mythic (0.02 a run of 10).
 */
const TOME_DROPS: readonly { chance: number; most: number; mythic: number }[] = [
  { chance: 0, most: 0, mythic: 0 },
  { chance: 0, most: 0, mythic: 0 },
  { chance: 0, most: 0, mythic: 0 },
  { chance: 0.1, most: 1, mythic: 0 },
  { chance: 0.3, most: 1, mythic: 0.02 }
]

/** Whether a boss at this difficulty can leave Tomes, and Mythic Tomes: what the lobby's rows say. */
export function tomeDropsAt(diff: number): { tomes: boolean; mythic: boolean } {
  const drop = TOME_DROPS[Math.max(0, Math.min(TOME_DROPS.length - 1, Math.floor(diff)))]
  return { tomes: drop.chance > 0, mythic: drop.mythic > 0 }
}

export function rollTomes(diff: number, rng: () => number = Math.random): { tomes: number; mythic: number } {
  const drop = TOME_DROPS[Math.max(0, Math.min(TOME_DROPS.length - 1, Math.floor(diff)))]
  const tomes = rng() < drop.chance ? 1 + Math.min(drop.most - 1, Math.floor(rng() * drop.most)) : 0
  return { tomes, mythic: rng() < drop.mythic ? 1 : 0 }
}

/** A rarity drawn from the weights for `steps` up the ladder; the boss never leaves worse than rare. */
export function rollRarity(source: DropSource, steps: number, rng: () => number = Math.random): Rarity {
  const weights = rarityWeights(steps)
  if (source === 'boss') {
    weights.common = 0
    weights.uncommon = 0
    weights.rare = Math.max(weights.rare, 1)
  }
  let total = 0
  for (const r of RARITY_ORDER) total += weights[r]
  let pick = rng() * total
  for (const r of RARITY_ORDER) {
    pick -= weights[r]
    if (pick <= 0) return r
  }
  return 'common'
}

/**
 * Roll a weapon drop with the rarity it falls as: `up` is the rarity's rank
 * (0 common .. 4 legendary). Any weapon can fall at any rarity, so the same
 * sword is Common one day and Legendary another; which one falls is an even
 * draw from what `pool` can wield. The rarity climbs with the level and the
 * difficulty, and the boss rolls two steps ahead of his room. Pride weapons
 * are apart: a Hard boss rarely leaves one, always as printed.
 */
export function rollWeaponLoot(
  source: DropSource, level: number, diff: number, rng: () => number = Math.random, pool?: WeaponClass[]
): { id: string; up: number } {
  if (rng() >= DROP_CHANCE[source]) return { id: '', up: 0 }
  // A Hard fortress boss, rarely, leaves a Pride weapon.
  if (source === 'boss' && diff >= 2 && rng() < PRIDE.bossChance) {
    const pride = rollPrideDrop(pool, rng)
    if (pride) return { id: pride, up: 0 }
  }
  const rarity = rollRarity(source, level + diff + (source === 'boss' ? 2 : source === 'elite' ? 1 : 0), rng)
  // Gravecaller weapon copies begin in the Crypt (level 3); the free starter remains available as soon as the class unlocks.
  // Steel tied to a realm (the Coast's pirate weapons) falls only on that realm's maps.
  const realm = LEVELS[level]?.realm
  const available = lootWeapons().filter((item) => (item.weapon!.class !== 'scythe' || level >= 3) && (!item.weapon!.realm || item.weapon!.realm === realm))
  const usable = pool ? available.filter((item) => pool.includes(item.weapon!.class)) : available
  if (!usable.length) return { id: '', up: 0 }
  return { id: usable[Math.min(usable.length - 1, Math.floor(rng() * usable.length))].id, up: RARITIES[rarity].rank }
}
