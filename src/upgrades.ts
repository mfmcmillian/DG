// The upgrade pit's rules: a weapon or a piece of armor goes into the smithy's
// fire with a purse of coins and comes out one level stronger (same item and
// rarity, stronger existing attributes), up to MAX_LEVEL. The fire always
// takes; the price climbs with the level. The offering is a two-step affair so
// the cinematic (src/pitCinematic.ts) can play between them: `attemptUpgrade`
// spends, the result hovers over the fire, and `takeUpgrade` writes it to the
// hero. Leaving the hall without taking it applies it as well: nothing paid for
// is ever lost. An item is as rare as the drop that brought it (src/weapons.ts
// rollArmorRank / rollWeaponLoot), with one exception, and it is the pit's: a
// Legendary copy at MAX_LEVEL goes on rising, on tomes instead of coins, a
// level for each price in TOME_COSTS; at the top of those, Mythic Tomes make
// it Mythic (src/shared/gearBag.ts).

import { getEquipmentItemOrNull } from './equipmentCatalog'
import { FREE_COPY, getCommittedLoadout, isUsableByHero } from './inventory'
import { getLootState, spendCoins } from './loot'
import {
  addGear, bagRow, bagRows, bagRowsOf, holdTomes, isGearWorn, LEVEL_FLAT, LEVEL_STEP, MAX_LEVEL, MYTHIC_TOME_COST, setGearLevel, setGearMythic, spendTomes, TOME_COSTS,
  tomeCounts, TOP_LEVEL
} from './shared/gearBag'
import { Rarity, rarityOf, RARITIES } from './weapons'

/** What the step from level `i + 1` to `i + 2` costs. */
export const LEVEL_COSTS = [60, 120, 200, 300, 420, 560, 720, 900, 1100]
/** Coins a star asks beside its tomes (TOME_COSTS): ten times the coin levels' curve carried on. And what the Mythic step asks beside its Mythic Tomes. */
export const STAR_COIN_COSTS = [13200, 15600, 18200, 21000, 24000]
export const MYTHIC_COIN_COST = 50000
/** For the sheet's blurb: what one level adds, in percent, and the flat damage a weapon gains besides. */
export const LEVEL_PERCENT = Math.round(LEVEL_STEP * 100)
export const LEVEL_FLAT_DAMAGE = LEVEL_FLAT

export type UpgradeOffer = {
  /** The copy offered (src/shared/gearBag.ts), or a starter's free copy ('s:<item>'), which the fire makes real. */
  uid: string
  /** The catalog item, for the card and the FX. */
  id: string
  /** The copy's rarity steps. */
  rank: number
  /** The level the item has now. */
  from: number
  /** Undefined when there is nothing higher to reach. On the Mythic step it is the level the weapon keeps. */
  to: number | undefined
  /** What the step asks: coins up to MAX_LEVEL, tomes above it, Mythic Tomes for the last. The other two are 0. */
  coins: number
  tomes: number
  mythics: number
  /** This step makes the weapon Mythic instead of raising its level. */
  mythic: boolean
  /** Nothing is left to reach after this step. */
  last: boolean
  /** The item's rarity, for the card's colour. */
  rarity: Rarity
  /** The purse (or the tomes) cover it. */
  affordable: boolean
  /** The hero has it on right now: what the fire does to it shows in the next fight. */
  equipped: boolean
}

export type UpgradeResult = {
  uid: string
  id: string
  /** The fire always takes now; kept for the cinematic's beats. */
  success: boolean
  from: number
  /** The level the item has once taken. */
  to: number
  /** What the offering cost. */
  coins: number
  /** The rarity it comes out as: Mythic on the Mythic step. */
  rarity: Rarity
  /** The last step: the fire makes a show of it. */
  max: boolean
  /** It came out Mythic. */
  mythic: boolean
}

/** The result waiting over the fire, not yet written to the hero. */
let pending: UpgradeResult | undefined

/** What the pit would do with the copy `uid` for this hero right now; undefined when the hero has no such copy. */
export function upgradeOffer(uid: string): UpgradeOffer | undefined {
  const free = uid.startsWith(FREE_COPY)
  const row = free ? undefined : bagRow(uid)
  const id = free ? uid.slice(FREE_COPY.length) : row?.item
  if (!id || !getEquipmentItemOrNull(id)) return undefined
  const from = row?.level ?? 1
  const rank = row?.rank ?? 0
  const rarity = rarityOf(id, rank)
  // Only a Legendary copy, weapon or armor, goes past the coin levels.
  const climbs = rarity === 'legendary'
  let to: number | undefined
  let coins = 0
  let tomes = 0
  let mythics = 0
  if (from < MAX_LEVEL) {
    to = from + 1
    coins = LEVEL_COSTS[Math.min(LEVEL_COSTS.length - 1, from - 1)]
  } else if (climbs && from < TOP_LEVEL) {
    to = from + 1
    tomes = TOME_COSTS[from - MAX_LEVEL]
    coins = STAR_COIN_COSTS[from - MAX_LEVEL]
  } else if (climbs) {
    to = from
    mythics = MYTHIC_TOME_COST
    coins = MYTHIC_COIN_COST
  }
  const have = tomeCounts()
  const slot = getEquipmentItemOrNull(id)?.slot
  const equipped = slot !== undefined && getCommittedLoadout()[slot] === id && (row ? isGearWorn(row) : !bagRowsOf(id).length)
  return {
    uid, id, rank, from, to, coins, tomes, mythics, mythic: mythics > 0, last: mythics > 0 || (to === MAX_LEVEL && !climbs), rarity,
    affordable: !!to && getLootState().coins >= coins && have.plain >= tomes && have.mythic >= mythics, equipped
  }
}

/**
 * Everything this hero could offer: every copy in the bag its class can use,
 * and the free copy of a starter it owns no copy of. The ones that can still
 * rise first, what the hero wears before the rest, then the furthest along.
 */
export function upgradeOffers(): UpgradeOffer[] {
  const offers: UpgradeOffer[] = []
  for (const row of bagRows()) {
    const item = getEquipmentItemOrNull(row.item)
    if (!item || item.slot === 'weapon' && !item.weapon || !item.weapon && !item.set || !isUsableByHero(row.item)) continue
    const offer = upgradeOffer(row.uid)
    if (offer) offers.push(offer)
  }
  const worn = getCommittedLoadout()
  for (const slot of ['weapon', 'head', 'chest', 'shoulders', 'hands', 'legs', 'boots'] as const) {
    const id = worn[slot]
    const item = getEquipmentItemOrNull(id)
    if (!item || (slot === 'weapon' ? !item.weapon : !item.set) || bagRowsOf(id).length) continue
    const offer = upgradeOffer(FREE_COPY + id)
    if (offer) offers.push(offer)
  }
  return offers.sort((a, b) =>
    Number(!!b.to) - Number(!!a.to) || Number(b.equipped) - Number(a.equipped) || b.from - a.from
    || RARITIES[b.rarity].rank - RARITIES[a.rarity].rank || a.id.localeCompare(b.id) || a.uid.localeCompare(b.uid))
}

/** Whether the hero holds a copy on the tome steps (Legendary, level 10 or above, short of Mythic): the hall keeps an arrow over the pit for it (src/hallGuide.ts). */
export function tomeStepWaiting(): boolean {
  return upgradeOffers().some((o) => o.to !== undefined && (o.tomes > 0 || o.mythics > 0))
}

/**
 * Spend the coins or the tomes. Undefined when the item cannot rise, the hero
 * cannot pay, or another result is still waiting to be taken.
 */
export function attemptUpgrade(uid: string): UpgradeResult | undefined {
  if (pending) return undefined
  const offer = upgradeOffer(uid)
  // Checked whole before anything is taken: a star asks tomes and coins together.
  if (!offer?.to || !offer.affordable) return undefined
  if (!spendCoins(offer.coins) || !spendTomes(offer.tomes) || !spendTomes(offer.mythics, true)) return undefined
  // The save goes out a second after any change: until the step is taken it still counts these as the hero's.
  holdTomes(offer.tomes, offer.mythics)
  pending = {
    uid, id: offer.id, success: true, from: offer.from, to: offer.to, coins: offer.coins, rarity: offer.mythic ? 'mythic' : offer.rarity,
    max: offer.last, mythic: offer.mythic
  }
  return pending
}

export function pendingUpgrade(): UpgradeResult | undefined {
  return pending
}

/**
 * Write the waiting result to the hero (the next level) and clear it. A
 * starter's free copy, forged, becomes a real copy in the bag (never refused:
 * it was already on the hero). Undefined when nothing waited.
 */
export function takeUpgrade(): UpgradeResult | undefined {
  const result = pending
  if (!result) return undefined
  pending = undefined
  holdTomes(0, 0)
  if (!result.success) return result
  if (result.uid.startsWith(FREE_COPY)) {
    const row = addGear(result.id, 0, result.to, undefined, true)
    if (row) result.uid = row.uid
  } else {
    const row = bagRow(result.uid)
    if (row && result.mythic) setGearMythic(result.uid)
    else if (row) setGearLevel(result.uid, Math.max(row.level, result.to))
  }
  return result
}
