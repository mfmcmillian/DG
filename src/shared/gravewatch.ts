// Frostwatch: the winter event, Dec 5 2026 to Jan 2 2027. It is Gravewatch (the
// Halloween event, 2.10.0) run again on a new clock and a fresh ledger, so the
// code keeps Gravewatch's names (GW_, gw…). Pure data shared by the headless
// server (src/gravewatchServer.ts, src/raid/risingServer.ts), which is the
// only clock and the only ledger, and the clients (src/gravewatch.ts,
// src/gravewatchUi.tsx), which draw countdowns from the server's `now`.
//
// The loop: daily Rounds in the Barrow Yard, dungeon clears, the Wheel of
// Bones and Knucklebones earn and gamble embers; Saturday night Risings
// against the Demon unlock the week's wearable for the whole server; the
// Reliquary turns embers into the three wearables through the Rewards API.

import { MYTHIC_TOME_ITEM, TOME_ITEM } from './gearBag'

/** The three wearables, in the order the Reliquary shows them. */
export type GwItem = 'w1' | 'w2' | 'w3'
export const GW_ITEMS: readonly GwItem[] = ['w1', 'w2', 'w3']

/** Ember prices: epic, legendary, mythic. Each tier is sold only to a hero who holds the one before it. */
export const GW_PRICES: Record<GwItem, number> = { w1: 300, w2: 3000, w3: 10000 }

/**
 * The Reliquary's Items page: goods bought for snowflakes any number of
 * times, by the id `gwRedeem` carries. Nothing is minted: the host tells the
 * hero's client as loot. A Mythic Tome (src/shared/gearBag.ts), and a pack of
 * GW_GEAR_PACK_PIECES armor pieces rolled as the wheel's gear prize is.
 */
export const GW_GEAR_PACK = 'gear-pack'
export type GwGood = typeof TOME_ITEM | typeof MYTHIC_TOME_ITEM | typeof GW_GEAR_PACK
export const GW_GOODS: readonly GwGood[] = [TOME_ITEM, MYTHIC_TOME_ITEM, GW_GEAR_PACK]
export const GW_GOOD_PRICES: Record<GwGood, number> = { [TOME_ITEM]: 1500, [MYTHIC_TOME_ITEM]: 10000, [GW_GEAR_PACK]: 500 }
export const GW_GEAR_PACK_PIECES = 3

/** The tier a hero must already hold before buying `item`; none for the first. */
export function previousItem(item: GwItem): GwItem | undefined {
  const i = GW_ITEMS.indexOf(item)
  return i > 0 ? GW_ITEMS[i - 1] : undefined
}

/**
 * What the cards say about each item. PLACEHOLDERS: the Frostwatch collection
 * does not exist yet, so each card has a stand-in name and the "?" picture.
 * Put the real names and pictures here, and set the campaign keys
 * (REWARDS_KEY_FW1..3, src/gravewatchServer.ts) for the cards to sell.
 */
const GW_ITEM_PLACEHOLDER = 'images/frostwatch/wearable-placeholder.png'
export const GW_ITEM_INFO: Record<GwItem, { name: string; rarity: string; picture: string }> = {
  w1: { name: 'Epic wearable', rarity: 'Epic', picture: GW_ITEM_PLACEHOLDER },
  w2: { name: 'Legendary wearable', rarity: 'Legendary', picture: GW_ITEM_PLACEHOLDER },
  w3: { name: 'Mythic wearable', rarity: 'Mythic', picture: GW_ITEM_PLACEHOLDER }
}

// --- embers: sources and caps, all per ET day -----------------------------------------

/** Barrow Yard clears: the first of the day, then the second and third; nothing after. */
export const GW_ROUNDS_EMBERS = [100, 20, 20] as const
/** Dungeon clears on the ladder: a few embers for each of the first three a day, the Crypt double. A nudge toward the dungeons, not an income. */
export const GW_CLEAR_EMBERS = [10, 10, 10] as const
export const GW_CRYPT_CLEAR_MULT = 2
/** The Rising: for being in the arena when it ends, and on top of that for a win. */
export const GW_RISING_FIGHT_EMBERS = 100
export const GW_RISING_WIN_EMBERS = 300
/** The Wheel: one free spin a day, more at this price. */
export const GW_SPIN_COST = 50
/** Gravewalk, the board: free rolls a day, the ember fee for two dice, what passing Start pays, and how high a tile levels. */
export const GW_BOARD_TOKENS = 10
export const GW_BOARD_DOUBLE_COST = 10
export const GW_BOARD_PASS_EMBERS = 20
export const GW_TILE_MAX_LEVEL = 5
/** Points per landing, and on the chest and gear tiles. */
export const GW_TILE_POINTS = 5
export const GW_TILE_POINTS_BIG = 10

/**
 * The twenty tiles clockwise from Start (top-left corner). Every landing pays
 * something; `amount` is the base, grown by the tile's level for that player.
 */
export type GwTileKind = 'start' | 'embers' | 'coins' | 'chest' | 'gear' | 'curse' | 'mystery'
export type GwTile = { kind: GwTileKind; amount: number; label: string }
export const GW_BOARD: readonly GwTile[] = [
  { kind: 'start', amount: GW_BOARD_PASS_EMBERS, label: 'Start' },
  { kind: 'embers', amount: 3, label: '3 snowflakes' },
  { kind: 'coins', amount: 100, label: '100 coins' },
  { kind: 'embers', amount: 5, label: '5 snowflakes' },
  { kind: 'chest', amount: 15, label: 'Chest' },
  { kind: 'embers', amount: 3, label: '3 snowflakes' },
  { kind: 'curse', amount: 1, label: 'Antlers' },
  { kind: 'embers', amount: 8, label: '8 snowflakes' },
  { kind: 'coins', amount: 150, label: '150 coins' },
  { kind: 'embers', amount: 3, label: '3 snowflakes' },
  { kind: 'gear', amount: 1, label: 'Gear' },
  { kind: 'embers', amount: 5, label: '5 snowflakes' },
  { kind: 'chest', amount: 15, label: 'Chest' },
  { kind: 'embers', amount: 3, label: '3 snowflakes' },
  { kind: 'coins', amount: 100, label: '100 coins' },
  { kind: 'embers', amount: 10, label: '10 snowflakes' },
  { kind: 'mystery', amount: 1, label: '?' },
  { kind: 'embers', amount: 3, label: '3 snowflakes' },
  { kind: 'coins', amount: 150, label: '150 coins' },
  { kind: 'embers', amount: 5, label: '5 snowflakes' }
]

/** A tile's pay at a level: a quarter more per level, so level 5 pays double. */
export function tilePay(base: number, level: number): number {
  return Math.round(base * (1 + 0.25 * (Math.max(1, Math.min(GW_TILE_MAX_LEVEL, level)) - 1)))
}

/** Season milestones on board points, paid once each as they are crossed. */
export type GwMilestone = { points: number; kind: 'embers' | 'gear'; amount: number; label: string }
// Ten rolls a day at five or ten points each is about 57 points a day, some 1,650 over the event's 29 days:
// the last chest is set for a hero who rolls on most of them.
export const GW_BOARD_MILESTONES: readonly GwMilestone[] = [
  { points: 100, kind: 'embers', amount: 50, label: '50 snowflakes' },
  { points: 300, kind: 'embers', amount: 100, label: '100 snowflakes' },
  { points: 600, kind: 'gear', amount: 1, label: 'A piece of gear' },
  { points: 1000, kind: 'embers', amount: 250, label: '250 snowflakes' },
  { points: 1400, kind: 'embers', amount: 500, label: '500 snowflakes' }
]
/** The daily meter: rolls made today, paid once each day as they are reached. */
export const GW_HAT_STEPS: readonly { rolls: number; embers: number }[] = [
  { rolls: 3, embers: 10 },
  { rolls: 6, embers: 15 },
  { rolls: 10, embers: 25 }
]
/** The ember multiplier (the wheel's wedge, the mystery grave, the Pumpkin Head): this much, for this long; another while one runs does nothing. */
export const GW_MULT = 1.5
export const GW_MULT_MS = 3600 * 1000
/** The Pumpkin Head: how long the wearer has it on, earning x1.5 embers the while. */
export const GW_CURSE_MS = 3600 * 1000
/** A crown its holder has no use for goes back for this many snowflakes. */
export const GW_CROWN_TRADE = 25
/** The Wheel's pity: this many spins without gear and the next one lands on it. */
export const GW_WHEEL_PITY = 10
/** Gravewatch's gear prizes (the wheel, the Gear grave, the season chest) fall epic, legendary this often. */
export const GW_GEAR_LEGENDARY = 0.25

/** The wheel's last wedge: this many snowflakes, one spin in two hundred. */
export const GW_WHEEL_JACKPOT = 1000
/**
 * The Yule Wheel, in segment order. The server picks by weight and tells
 * the client the index; the client spins to it. No wearables on the wheel.
 * A spin averages about 28 snowflakes (about 42 under the x1.5), which has
 * to stay under GW_SPIN_COST or paid spins print snowflakes; the rest of a
 * spin's worth is coins, gear, the x1.5 and the crown. The art has the
 * labels baked in: run scripts/build-frostwatch-wheel.py after a change.
 */
export type GwWheelKind = 'embers' | 'coins' | 'gear' | 'mult' | 'curse'
export type GwSegment = { kind: GwWheelKind; amount: number; weight: number; label: string }
export const GW_WHEEL: readonly GwSegment[] = [
  { kind: 'embers', amount: 20, weight: 52, label: '20 snowflakes' },
  { kind: 'coins', amount: 300, weight: 24, label: '300 coins' },
  { kind: 'embers', amount: 30, weight: 36, label: '30 snowflakes' },
  { kind: 'curse', amount: 1, weight: 12, label: 'Antler Crown' },
  { kind: 'embers', amount: 60, weight: 20, label: '60 snowflakes' },
  { kind: 'gear', amount: 1, weight: 20, label: 'A piece of gear' },
  { kind: 'embers', amount: 150, weight: 8, label: '150 snowflakes' },
  { kind: 'mult', amount: 1, weight: 12, label: 'Snowflakes x1.5 for an hour' },
  { kind: 'coins', amount: 1000, weight: 14, label: '1000 coins' },
  { kind: 'embers', amount: GW_WHEEL_JACKPOT, weight: 1, label: 'Jackpot: 1000 snowflakes' }
]

// --- the clock --------------------------------------------------------------------------

const HOUR = 3600 * 1000
/** Daylight time ends Nov 1, 2026 at 2 AM EDT (06:00 UTC): ET is UTC-4 before, UTC-5 after. */
const DST_ENDS = Date.UTC(2026, 10, 1, 6)

/** Milliseconds to add to a UTC instant to read it as Eastern Time. */
export function etOffset(now: number): number {
  return now < DST_ENDS ? -4 * HOUR : -5 * HOUR
}

/** The ET calendar day an instant falls on, as YYYY-MM-DD: days roll at midnight ET. */
export function etDayKey(now: number): string {
  return new Date(now + etOffset(now)).toISOString().slice(0, 10)
}

/**
 * The Risings: Saturdays 9:15 PM ET, Dec 5, 12, 19 and 26. All four are in
 * standard time (UTC-5), so each is 02:15 UTC on the Sunday.
 */
export const GW_RISINGS: readonly number[] = [
  Date.UTC(2026, 11, 6, 2, 15),
  Date.UTC(2026, 11, 13, 2, 15),
  Date.UTC(2026, 11, 20, 2, 15),
  Date.UTC(2026, 11, 27, 2, 15)
]
/** Sign-ups open this long before a Rising; the tab becomes the lobby this long before; the fight closes this long after the start (10 PM ET). */
export const GW_SIGNUP_MS = 24 * HOUR
export const GW_LOBBY_MS = 15 * 60 * 1000
export const GW_RISING_OPEN_MS = 45 * 60 * 1000

/** Which Rising unlocks which wearable when won: the Dec 12 fight the legendary, the Dec 26 fight the mythic. */
export const GW_RISING_UNLOCKS: Record<number, GwItem> = {
  [GW_RISINGS[1]]: 'w2',
  [GW_RISINGS[3]]: 'w3'
}
/** Backstops, in case nobody wins: W2 Tue Dec 15 9 PM ET, W3 Tue Dec 29 9 PM ET (each the Tuesday after its Rising). */
export const GW_BACKSTOPS: Record<GwItem, number> = { w1: 0, w2: Date.UTC(2026, 11, 16, 2), w3: Date.UTC(2026, 11, 30, 2) }
/** Earning and redeeming both stop here: Sat Jan 2 2027, 9 PM EST. */
export const GW_EVENT_END = Date.UTC(2027, 0, 3, 2)

export type GwRisingPhase = 'idle' | 'signup' | 'lobby' | 'fight' | 'closed'

/** The Rising whose window `now` is in or ahead of: its start, and where the clock stands against it. */
export function risingAt(now: number): { start: number; phase: GwRisingPhase } {
  for (const start of GW_RISINGS) {
    if (now >= start + GW_RISING_OPEN_MS) continue
    if (now >= start) return { start, phase: 'fight' }
    if (now >= start - GW_LOBBY_MS) return { start, phase: 'lobby' }
    if (now >= start - GW_SIGNUP_MS) return { start, phase: 'signup' }
    return { start, phase: 'idle' }
  }
  return { start: 0, phase: 'closed' }
}

/** The ET date a Rising belongs to, as the Storage key suffix (the Saturday, not the UTC Sunday). */
export function risingKey(start: number): string {
  return `gw:rising:${etDayKey(start)}`
}

/** The chapters so far: each Rising brings the next master out of the Crypt (src/dungeon/rosters.ts RISING_BOSSES). */
export const GW_RISING_CHAPTERS = 4
/** Which chapter a Rising is: 1 for the first Saturday, counting up; the latest chapter once the calendar runs past them. */
export function risingChapter(start: number): number {
  const i = GW_RISINGS.indexOf(start)
  return Math.min(GW_RISING_CHAPTERS, i < 0 ? GW_RISING_CHAPTERS : i + 1)
}
/** Roman numerals for the chapter card. */
export function chapterNumeral(chapter: number): string {
  return ['', 'I', 'II', 'III', 'IV', 'V'][chapter] ?? String(chapter)
}

/** The host's dials for the Rising (Settings › Developer), kept in Storage so a restart keeps them. */
export const GW_RISING_DIALS_KEY = 'gw:rising:dials'
export type GwRisingDials = { auto: boolean; embers: number }

/** A wearable is live in the Reliquary once its Rising was won or its backstop has passed (W1 from the start). */
export function itemLive(item: GwItem, won: readonly GwItem[], now: number): boolean {
  if (item === 'w1') return true
  return won.includes(item) || (GW_BACKSTOPS[item] > 0 && now >= GW_BACKSTOPS[item])
}

/** The master grows with the crowd: `n` heroes in the arena. Chapter II (the Gargoyle) is a shade tougher than opening night's 1600. */
export function risingBossHp(n: number): number {
  // Linear crowd scaling keeps time-to-kill from collapsing as more heroes
  // arrive. Four is the solo/small-party floor used by the rest of the raid.
  // Chapter III: the Lich takes 2200 a head (the Gargoyle took 1800).
  return Math.round(2200 * Math.max(4, n))
}
/**
 * More heroes make the arena busier through health and raised adds already.
 * Damage rises gently so a large public crowd does not turn ordinary blows
 * into unavoidable one-shots; telegraphed heavies remain the lethal attacks.
 * Chapter II starts 8% over opening night and caps a touch higher.
 */
export function risingDamageMult(n: number): number {
  return Math.min(1.5, 1.15 + 0.015 * Math.max(4, n))
}
export function risingAddsPerRaise(n: number): number {
  // Chapter III: the Lich raises bigger waves (Chapter II: 2 + n/4, cap 12).
  return Math.min(16, 4 + Math.floor(Math.max(4, n) / 3))
}
/** The Rising phase draws this many other heroes in full; the rest are name tags. */
export const GW_REMOTE_BODY_CAP = 12

// --- the Trial (src/shared/levels.ts TRIAL_LEVEL) ---------------------------------------------
/** The fight's length, counted from the hero's first step into the barrow; and how long they have to take that step. */
export const TRIAL_SECONDS = 90
export const TRIAL_IDLE_SECONDS = 120
/** Scored tries a day; the best of the week stands on the board. */
export const TRIAL_TOKENS = 3
/** More health than the clock can take off, so every run is the same length. */
export const TRIAL_BOSS_HEALTH = 1000000000
/** A board per champion, so no class is measured against another's numbers. */
export const TRIAL_CLASSES = ['vanguard', 'brute', 'scout', 'striker', 'gravecaller'] as const
/** The week's pay in snowflakes, per board: first place (who also takes a Mythic Tome), the rest of the top ten, anyone who posted a score. */
export const TRIAL_PRIZES = { first: 1000, top: 300, posted: 100 }
