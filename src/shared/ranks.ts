// A run's rank and a hero's clear records, shared by the server (which judges
// and saves them, src/partyServer.ts) and the clients (the results screen and
// the war table's difficulty ladder, src/worldHudUi.tsx, src/lobbyUi.tsx).
//
// A run is ranked D, B, A, S, SS or SSS when it ends. A wipe or running out of
// time is a D whatever happened before; a clear starts at B (the boss is down)
// and climbs on how fast it was against the level's clock and how much of the
// dungeon fell with him. The best time and best rank per level and difficulty
// are a hero's records: one JSON object saved beside the progress array.

export const RANKS = ['D', 'B', 'A', 'S', 'SS', 'SSS'] as const
export type Rank = (typeof RANKS)[number]

/** A hero's best at one level and difficulty: fastest clear in seconds, highest rank (an index into RANKS). */
export type ClearRecord = { t: number; r: number }
/** Keyed by recordKey(level, diff). */
export type ClearRecords = Record<string, ClearRecord>

export function recordKey(level: number, diff: number): string {
  return `${level}:${diff}`
}

/**
 * Below this share of the level's clock a clear earns full marks for speed;
 * at the clock itself none. Between the two it is linear.
 */
const FAST_SHARE = 0.35

/**
 * The rank of a finished run, as an index into RANKS. `limit` is the level's
 * clock in seconds (0 for none: speed then earns full marks), `slain` of
 * `total` the enemies that fell.
 *   score = 0.5 (the boss) + 0.3 × speed + 0.2 × kills
 *   SSS ≥ 0.97   SS ≥ 0.9   S ≥ 0.8   A ≥ 0.65   B otherwise   D for a loss
 * So SSS asks for roughly the dungeon cleared in under two fifths of its clock
 * with nearly everything in it dead; a B is any clear.
 */
export function rankRun(won: boolean, seconds: number, limit: number, slain: number, total: number): number {
  if (!won) return 0
  const speed = limit > 0 ? Math.max(0, Math.min(1, (1 - seconds / limit) / (1 - FAST_SHARE))) : 1
  const kills = total > 0 ? Math.max(0, Math.min(1, slain / total)) : 1
  const score = 0.5 + 0.3 * speed + 0.2 * kills
  if (score >= 0.97) return 5
  if (score >= 0.9) return 4
  if (score >= 0.8) return 3
  if (score >= 0.65) return 2
  return 1
}

export function rankName(index: number): Rank {
  return RANKS[Math.max(0, Math.min(RANKS.length - 1, Math.floor(index) || 0))]
}

/** A saved records object from its JSON (anything unreadable is no records). */
export function parseRecords(json: string | undefined): ClearRecords {
  if (!json) return {}
  try {
    const parsed = JSON.parse(json) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    const out: ClearRecords = {}
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      const rec = value as Partial<ClearRecord> | undefined
      if (rec && typeof rec.t === 'number' && typeof rec.r === 'number') out[key] = { t: rec.t, r: rec.r }
    }
    return out
  } catch {
    return {}
  }
}

/** Two sets of records as one: per level and difficulty the faster time and the higher rank. */
export function mergeRecords(a: ClearRecords, b: ClearRecords): ClearRecords {
  const out: ClearRecords = { ...a }
  for (const [key, rec] of Object.entries(b)) {
    const before = out[key]
    out[key] = before ? { t: Math.min(before.t, rec.t), r: Math.max(before.r, rec.r) } : rec
  }
  return out
}

/** The records with one more clear in them: the faster time and the higher rank kept. */
export function withClear(records: ClearRecords, level: number, diff: number, seconds: number, rank: number): ClearRecords {
  const key = recordKey(level, diff)
  const before = records[key]
  const t = Math.round(seconds)
  return { ...records, [key]: before ? { t: Math.min(before.t, t), r: Math.max(before.r, rank) } : { t, r: rank } }
}
