// What a hand-drawn dungeon's fights look like to the enemy sim: rooms in
// order, each sealed until it is cleared, enemies arriving in waves. The
// Dark Fortress (./gauntlet.ts) and the Frozen Pass (./pass.ts) are both
// written in these terms; src/dungeonEnemies.ts runs whichever the style names
// (see stagesFor in ./layouts.ts).

import { Rect } from './authored'
import { Side } from './generator'

/**
 * Roster keys a wave is written in; `warden` is the mini-boss, the roster's guard
 * grown. `archer`, `bomber` and `shaman` are the goblins' specialists (Bogmaw),
 * `totem` the shaman's standing idol that must be smashed; a roster without
 * them fields its scout / striker instead (a totem is simply skipped). `beast`
 * is a roster's own big body for a warden room (the Crypt's Gargoyle); a roster
 * without one fields the grown guard like `warden`. The Drowned Coast's:
 * `gunner` mans the stage's next gun (`guns`) and fires it while he lives,
 * `tentacle` is the Kraken's arm (rises where `spots` puts it, slams, dives
 * and comes up elsewhere), `mate` a boss's lieutenant (Blackbeard's first mates).
 */
export type WaveUnit = 'striker' | 'scout' | 'guard' | 'warden' | 'boss' | 'archer' | 'bomber' | 'shaman' | 'totem' | 'beast' | 'gunner' | 'tentacle' | 'mate'

/** A cannon of a stage, in metres, pointing `yaw` degrees about Y (0 = north, -Z); its gunner stands behind the breech. */
export type StageGun = { x: number; z: number; yaw: number }

export type Stage = {
  /** Index into the dungeon's rooms. */
  room: number
  /** The room's cells on the grid. */
  rect: Rect
  kind: 'combat' | 'warden' | 'boss'
  /** What the HUD calls it. */
  name: string
  /** Enemies arrive wave by wave; the next comes when the last is down. */
  waves: WaveUnit[][]
  /** The side of the room the party comes in by. */
  entry: Side
  /** The doorway out, sealed until the stage is cleared: the cell in this room and the cell beyond. The boss room has none. */
  gate?: [[number, number], [number, number]]
  /** Public encounters may seal both the entrance and exit while a stage is active. */
  gates?: Array<[[number, number], [number, number]]>
  /** Where the boss stands instead of the wave line (fractional cell): the Rising's Demon on the yard's circle. */
  bossAt?: [number, number]
  /** Rising finale: the master and crowd-health share for this stage. */
  risingChapter?: number
  risingHealthShare?: number
  /** Where a wave's units stand instead of the wave line (fractional cells, by wave then unit): the Kraken's arms round the Teeth. */
  spots?: Array<Array<[number, number] | undefined>>
  /** The stage's cannons: a wave's `gunner`s take them in order and fire them at the party while they live. */
  guns?: StageGun[]
  /**
   * A shot plays as the first wave arrives (src/cinematics.ts): the cave's guns spotting the party, or the deck's
   * captain stepping up with his crew behind him, swords in the air (the host holds them cheering for its length).
   */
  intro?: 'cave' | 'deck' | 'kraken'
  /**
   * The stage's one wave is sized to the party instead of written out: `perHero` of `unit` for each hero that walked in,
   * never fewer than `min` (the Kraken's arms). `waves` then only says what the stage is made of.
   */
  swarm?: { unit: WaveUnit; perHero: number; min: number }
  /** A boss beaten this many times before he stays down: each fall short of the last rallies him and calls his next wave. */
  lives?: number
  /** The room's own hazard while its boss stands: tentacles bursting up through the deck. */
  hazard?: 'tentacles'
  /**
   * Coast: cells just outside the room's edge (over the ship's sides) where the Kraken's arms come up. The stage's
   * tentacles rise there, in order across the waves, and when they dive they come up again at the rail nearest their mark.
   */
  rails?: Array<[number, number]>
  /** Off the path (a dead-end islet): wakes when the party walks in, never holds the next stage back, seals nothing. */
  optional?: boolean
  /**
   * The setting's and the party's extra men (DIFFICULTIES `extra`, partyScaling) join every wave of this stage, the
   * warden's and the boss's included; without it only a `combat` stage grows, and a warden or a boss fights with the
   * crew written for him. The Coast is drawn for a full party of eight, so all of it grows.
   */
  crewed?: boolean
}

/** Seconds between a wave falling and the next arriving. */
export const WAVE_GAP_SECONDS = 1.6

/** A small deterministic hash so the props fall the same on every client. */
export function stageHash(a: number, b: number, salt: number): number {
  let h = (a * 374761393 + b * 668265263 + salt * 2246822519) >>> 0
  h = (h ^ (h >>> 13)) * 1274126177 >>> 0
  return (h >>> 8) / 0x00ffffff
}

/** Wall props for a room: on edge cells that are not a doorway, up to `count`. */
export function propsFor(room: Rect, count: number, doorways: Array<[[number, number], [number, number]]>): Array<[number, number, Side]> {
  const doorCells = new Set(doorways.flatMap(([a, b]) => [`${a[0]},${a[1]}`, `${b[0]},${b[1]}`]))
  const candidates: Array<[number, number, Side]> = []
  for (let x = room.x; x < room.x + room.w; x++) {
    candidates.push([x, room.y, 'n'], [x, room.y + room.h - 1, 's'])
  }
  for (let y = room.y; y < room.y + room.h; y++) {
    candidates.push([room.x, y, 'w'], [room.x + room.w - 1, y, 'e'])
  }
  const open = candidates.filter(([x, y]) => !doorCells.has(`${x},${y}`))
  // Shuffle by hash, then take the first few distinct cells.
  open.sort((a, b) => stageHash(a[0], a[1], 3) - stageHash(b[0], b[1], 3))
  const used = new Set<string>()
  const out: Array<[number, number, Side]> = []
  for (const c of open) {
    const key = `${c[0]},${c[1]}`
    if (used.has(key)) continue
    used.add(key)
    out.push(c)
    if (out.length >= count) break
  }
  return out
}

/** Which stage, if any, a cell belongs to: the stage index, or -1. */
export function stageAtCell(stages: readonly Stage[], cx: number, cy: number): number {
  for (let i = 0; i < stages.length; i++) {
    const r = stages[i].rect
    if (cx >= r.x && cx < r.x + r.w && cy >= r.y && cy < r.y + r.h) return i
  }
  return -1
}

/** A small deterministic noise in [0, 1) from a few integers, so a wave's knots fall the same way on the host and every member. */
function jitter(...seeds: number[]): number {
  let h = 2166136261
  for (const s of seeds) {
    h ^= Math.floor(s * 1000) & 0xffff
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 10007) / 10007
}

/**
 * Where a wave stands when it arrives: not a parade line but knots of two to
 * four, scattered over the far half of the room from the door the party comes
 * in by, each knot gathered round its own spot (a fire, a game, a watch), a
 * long stride between men. The knots and their men fall the same way every
 * run (jitter is seeded from the room, not the clock), so the host and every
 * member agree. In cell units (fractional), for cellCenter.
 */
export function wavePlaces(stage: Stage, count: number): Array<[number, number]> {
  const r = stage.rect
  const cx = r.x + (r.w - 1) / 2
  const cy = r.y + (r.h - 1) / 2
  // Inward from the entry side: the way into the room.
  const inward = stage.entry === 's' ? [0, -1] : stage.entry === 'n' ? [0, 1] : stage.entry === 'w' ? [1, 0] : [-1, 0]
  const across = [inward[1], inward[0]]
  const deep = stage.entry === 's' || stage.entry === 'n' ? r.h : r.w
  const wide = stage.entry === 's' || stage.entry === 'n' ? r.w : r.h
  const depth = stage.kind === 'combat' ? 0.55 : 0.3
  const halfSpan = Math.max(0.4, wide / 2 - 1.0)
  // Knots of three, a fourth on the biggest, a pair at the tail; a lone man joins the last knot.
  const knots = Math.max(1, Math.round(count / 3))
  const sizes: number[] = Array.from({ length: knots }, (_, k) => Math.floor(count / knots) + (k < count % knots ? 1 : 0))
  const out: Array<[number, number]> = []
  let i = 0
  sizes.forEach((size, k) => {
    // Each knot on its own stretch of the room's width, pushed deeper or shallower by turns so the knots stagger, not line up.
    const t = knots === 1 ? 0 : (k / (knots - 1)) * 2 - 1
    const stagger = (k % 2 === 0 ? 1 : -1) * 0.22 * Math.min(deep, 6) / 2
    const along = Math.min(deep / 2 - 0.9, depth * (deep / 2) + stagger + (jitter(r.x, r.y, count, k) - 0.5) * 0.4)
    const kx = cx + inward[0] * along + across[0] * t * halfSpan * (0.75 + 0.25 * jitter(r.y, r.x, k, count))
    const ky = cy + inward[1] * along + across[1] * t * halfSpan * (0.75 + 0.25 * jitter(r.y, r.x, k, count))
    // The knot's men round its spot, a long stride (about 1.6 m) out, the ring turned so no two knots match.
    const turn = jitter(r.x + k, r.y, count) * Math.PI * 2
    for (let m = 0; m < size; m++, i++) {
      if (size === 1) {
        out.push([kx, ky])
        continue
      }
      const a = turn + (m / size) * Math.PI * 2
      const rad = 0.32 + 0.06 * jitter(k, m, r.x)
      out.push([kx + Math.sin(a) * rad, ky + Math.cos(a) * rad])
    }
  })
  return out
}
