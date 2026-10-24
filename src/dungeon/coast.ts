// The Drowned Coast: a smugglers' harbour of sea stacks in the mist, drawn by
// hand in the gauntlet's terms (islets sealed until cleared, enemies in waves,
// a warden on the dock, the Admiral at his quay). Synty's Pirate Realm on the
// Skyhold's island plumbing: each islet is a block of rock faced with sea
// cliff (src/backdrop.ts COAST_LAYOUT hangs the cliffs and the sea stacks,
// src/seaMist.ts lays the mist below), every edge is a dock railing, and the
// piers between the islets are wooden decks on pilings over nothing.
//
// Plan (32 x 32 cells of 5 m on the 160 m plot; north is -Z, the crawler
// camera looks north; the party lands at the bottom and goes north up the
// first pier onto the Wreck, west over the second to the Smugglers' Dock,
// north up the third into the Sea Cave, and east over the last to the
// Admiral's Quay, his flagship moored along its north side):
//
//        x  0  2  4  6  8 10 12 14 16 18 20 22 24 26 28 30
//   y  0..9                               ~ the flagship (backdrop) ~
//     10          C  C  C  C  C  C  C  C        A  A  A  A  A  A  A  A    C the Sea Cave (combat), 40 x 25 m; A the Admiral's Quay (boss), 40 x 25 m
//     12          C  C  C  C  C  C  C  C  p  p  p  A  A  A  A  A  A  A  A    p piers, 5 m wide
//     14          C  C  C  C  C  C  C  C        A  A  A  A  A  A  A  A
//     15                      p
//     17                      p
//     18                D  D  D  D  D  D                                    D the Smugglers' Dock (warden), 30 x 30 m
//     19                D  D  D  D  D  D        W  W  W  W  W  W  W  W     W the Wreck (combat), 40 x 25 m
//     21                D  D  D  D  D  D  p  p  p  W  W  W  W  W  W  W  W
//     23                D  D  D  D  D  D        W  W  W  W  W  W  W  W
//     24                                              p
//     26                                              p
//     27                                           E  E  E                 E the Landing (entrance), 15 x 15 m
//     29                                           E  E  E
//
// The grid starts at (0, 0): cell (x, y) covers metres x*5..x*5+5.

import { authoredDungeon, Rect } from './authored'
import { Dungeon, Furniture, Room } from './generator'
import { KitId } from './kit'
import { Stage } from './stages'

const SIZE = 32

const E: Rect = { x: 20, y: 27, w: 3, h: 3 }
const A: Rect = { x: 17, y: 10, w: 8, h: 5 }
const P1: Rect = { x: 21, y: 24, w: 1, h: 3 }
const W: Rect = { x: 17, y: 19, w: 8, h: 5 }
const P2: Rect = { x: 14, y: 21, w: 3, h: 1 }
const D: Rect = { x: 8, y: 18, w: 6, h: 6 }
const P3: Rect = { x: 10, y: 15, w: 1, h: 3 }
const C: Rect = { x: 6, y: 10, w: 8, h: 5 }
const P4: Rect = { x: 14, y: 12, w: 3, h: 1 }

/** Rooms in the spec's order: the entrance first, the boss room second (authoredDungeon's rule), then the path. */
const ROOMS: Array<Rect & { kind: Room['kind'] }> = [
  { ...E, kind: 'entrance' },
  { ...A, kind: 'boss' },
  { ...P1, kind: 'quiet' },
  { ...W, kind: 'combat' },
  { ...P2, kind: 'quiet' },
  { ...D, kind: 'treasure' },
  { ...P3, kind: 'quiet' },
  { ...C, kind: 'combat' },
  { ...P4, kind: 'quiet' }
]

/** Every islet and pier, in metres, for the backdrop's cliffs and the mist's gaps. */
export const COAST_ROOM_BOXES = ROOMS.map((r) => ({ x: r.x * 5, z: r.y * 5, w: r.w * 5, d: r.h * 5, pier: r.w === 1 || r.h === 1 }))

const DOORWAYS: Array<[[number, number], [number, number]]> = [
  [[21, 27], [21, 26]], [[21, 24], [21, 23]],   // the Landing -> first pier -> the Wreck
  [[17, 21], [16, 21]], [[14, 21], [13, 21]],   // the Wreck -> second pier -> the Smugglers' Dock
  [[10, 18], [10, 17]], [[10, 15], [10, 14]],   // the Dock -> third pier -> the Sea Cave
  [[13, 12], [14, 12]], [[16, 12], [17, 12]]    // the Sea Cave -> last pier -> the Admiral's Quay
]

const LINKS: Array<[number, number]> = [
  [0, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 1]
]

/**
 * The fights, in order. Room indices are into ROOMS above. The roster is the
 * Dark Fortress's until the pirates are exported (src/dungeon/rosters.ts).
 */
export const COAST_STAGES: Stage[] = [
  { room: 3, rect: W, kind: 'combat', name: 'The Wreck', entry: 's', gate: [[17, 21], [16, 21]],
    waves: [['scout', 'scout', 'striker'], ['striker', 'striker', 'scout'], ['guard', 'scout', 'scout', 'striker']] },
  { room: 5, rect: D, kind: 'warden', name: "The Smugglers' Dock", entry: 'e', gate: [[10, 18], [10, 17]],
    waves: [['guard', 'scout', 'scout'], ['warden', 'striker']] },
  { room: 7, rect: C, kind: 'combat', name: 'The Sea Cave', entry: 's', gate: [[13, 12], [14, 12]],
    waves: [['striker', 'striker', 'scout', 'scout'], ['guard', 'striker', 'scout'], ['guard', 'guard', 'striker', 'scout']] },
  { room: 1, rect: A, kind: 'boss', name: "The Admiral's Quay", entry: 'w',
    waves: [['boss'], ['guard', 'striker', 'scout', 'scout']] }
]

/** Set while the look is being judged: no enemies, no gates, every islet open. Turn off before shipping. */
export const COAST_OPEN_FOR_TESTING = true

const TILE = 5
/** World metres to a cell position (cells are TILE m; a cell's centre is x + 0.5). */
function m(wx: number, wz: number): { x: number; y: number } {
  return { x: wx / TILE - 0.5, y: wz / TILE - 0.5 }
}

const FURNITURE: Furniture[] = [
  // --- the Landing (x 100..115, z 135..150): a rowboat drawn up on the sand, a fire gone cold -----
  { id: 'coast_rowboat', ...m(103, 146), yaw: 25 },
  { id: 'coast_campfire', ...m(108, 142.5) },
  { id: 'coast_crate', ...m(112.5, 146.5), yaw: 15 },
  { id: 'coast_barrel', ...m(113.5, 145), yaw: 0 },
  { id: 'coast_sack', ...m(111.5, 147.5), yaw: 60, collide: false },
  { id: 'coast_anchor', ...m(101.5, 139), yaw: 110 },
  { id: 'coast_net', ...m(113.5, 137.5), yaw: 0, side: 'e', collide: false },
  { id: 'coast_sign', ...m(105.5, 136.5), yaw: 160 },
  { id: 'coast_palm_c', ...m(113, 139.5), yaw: 40 },
  { id: 'coast_shrub', ...m(101.5, 148.5), collide: false },
  { id: 'coast_ground_cover', ...m(110, 137), yaw: 80, collide: false },
  { id: 'coast_plank', ...m(107, 148), yaw: 70, collide: false },
  // --- the Wreck (x 85..125, z 95..120): what the sea left of a brig, her guns still on the sand --
  { id: 'coast_wreck_mast_small', ...m(121, 99), yaw: 210, collide: false },
  { id: 'coast_capstan', ...m(105, 107.5), yaw: 0 },
  { id: 'coast_cannon', ...m(89, 98.5), yaw: 20 },
  { id: 'coast_cannon', ...m(97, 117), yaw: 200 },
  { id: 'coast_cannonballs', ...m(91, 100.5), collide: false },
  { id: 'coast_barrel_broken', ...m(94, 114), yaw: 130, collide: false },
  { id: 'coast_barrel', ...m(88, 115.5), yaw: 0 },
  { id: 'coast_crate_b', ...m(89.5, 117.5), yaw: 30 },
  { id: 'coast_crate', ...m(120, 116), yaw: 45 },
  { id: 'coast_skeleton', ...m(100, 112), yaw: 300, collide: false },
  { id: 'coast_bone_pile', ...m(115, 104), yaw: 70, collide: false },
  { id: 'coast_ropes', ...m(110, 98), yaw: 0, collide: false },
  { id: 'coast_wood_shard', ...m(112, 108), yaw: 10, collide: false },
  { id: 'coast_wood_shard', ...m(98, 104), yaw: 120, collide: false },
  { id: 'coast_wood_shard', ...m(118, 112), yaw: 250, collide: false },
  { id: 'coast_plank', ...m(96, 109), yaw: 35, collide: false },
  { id: 'coast_plank', ...m(116, 99), yaw: 160, collide: false },
  { id: 'coast_sack', ...m(122, 118), yaw: 0, collide: false },
  { id: 'coast_barnacles', ...m(108, 118), collide: false },
  // --- the Smugglers' Dock (x 40..70, z 90..120): sheds, cages, the catch hung up to dry ----------
  { id: 'coast_shed', ...m(44.5, 94), yaw: 150 },
  { id: 'coast_awning', ...m(65, 115.5), yaw: 330 },
  { id: 'coast_table', ...m(55, 104), yaw: 0 },
  { id: 'coast_map', ...m(55, 104), yaw: 15, lift: 0.9, collide: false },
  { id: 'coast_stool', ...m(53.5, 105.5), yaw: 20 },
  { id: 'coast_stool', ...m(56.5, 102.5), yaw: 200 },
  { id: 'coast_crate', ...m(45, 115.5), yaw: 10 },
  { id: 'coast_crate_b', ...m(46.5, 116.5), yaw: 80 },
  { id: 'coast_crate', ...m(45.5, 117), yaw: 0, lift: 0.68 },
  { id: 'coast_barrel', ...m(66.5, 93), yaw: 0 },
  { id: 'coast_barrel_b', ...m(68, 94.5), yaw: 0 },
  { id: 'coast_sack', ...m(67.5, 92), yaw: 40, collide: false },
  { id: 'coast_cage', ...m(60, 95), yaw: 180 },
  { id: 'coast_prisoner_cage', ...m(42, 105), yaw: 90 },
  { id: 'coast_fish_crane', ...m(67.5, 109), yaw: 270 },
  { id: 'coast_fish_hanging', ...m(65.5, 109), yaw: 0, collide: false },
  { id: 'coast_net', ...m(41.5, 112), yaw: 0, side: 'w', collide: false },
  { id: 'coast_hammock', ...m(50, 118), yaw: 0, collide: false },
  { id: 'coast_junk', ...m(62, 100), yaw: 220, collide: false },
  { id: 'coast_bell', ...m(55, 92), yaw: 0 },
  { id: 'coast_chest', ...m(49, 97), yaw: 160 },
  { id: 'coast_lantern', ...m(55, 104), yaw: 0, lift: 0.9, collide: false },
  { id: 'coast_fern', ...m(41.5, 118.5), collide: false },
  { id: 'coast_ground_cover', ...m(60, 118), yaw: 300, collide: false },
  // --- the Sea Cave (x 30..70, z 50..75): stone teeth, the smugglers' hoard, those who came for it --
  { id: 'coast_cave_pillar', ...m(40, 62.5), yaw: 0 },
  { id: 'coast_cave_pillar', ...m(60, 62.5), yaw: 120 },
  { id: 'coast_cave_spike_a', ...m(34, 54), yaw: 0 },
  { id: 'coast_cave_spike_a', ...m(66, 71), yaw: 200 },
  { id: 'coast_cave_spike_c', ...m(50, 71.5), yaw: 40 },
  { id: 'coast_cave_spike_b', ...m(45, 55), yaw: 0, collide: false },
  { id: 'coast_cave_spike_b', ...m(57, 69), yaw: 90, collide: false },
  { id: 'coast_basalt_a', ...m(33, 72), yaw: 30 },
  { id: 'coast_basalt_b', ...m(67.5, 53), yaw: 0 },
  { id: 'coast_basalt_a', ...m(66, 60), yaw: 250 },
  { id: 'coast_stepping_stone', ...m(38, 70), collide: false },
  { id: 'coast_stepping_stone', ...m(62, 56), yaw: 60, collide: false },
  { id: 'coast_chest_b', ...m(50, 53), yaw: 180 },
  { id: 'coast_treasure', ...m(48, 54), yaw: 0, collide: false },
  { id: 'coast_treasure', ...m(52.5, 54.5), yaw: 110, collide: false },
  { id: 'coast_treasure', ...m(50, 56), yaw: 220, collide: false },
  { id: 'coast_coins', ...m(47, 56), collide: false },
  { id: 'coast_coins', ...m(53, 56.5), collide: false },
  { id: 'coast_coins', ...m(49, 58), collide: false },
  { id: 'coast_coffin', ...m(36, 57), yaw: 30 },
  { id: 'coast_skeleton_b', ...m(44, 60), yaw: 320, collide: false },
  { id: 'coast_skeleton_b', ...m(55, 66), yaw: 150, collide: false },
  { id: 'coast_skull', ...m(47, 60), yaw: 60, collide: false },
  { id: 'coast_skull', ...m(58, 54), yaw: 200, collide: false },
  { id: 'coast_candles', ...m(48.5, 52.5), collide: false },
  { id: 'coast_candles', ...m(51.5, 52.5), collide: false },
  { id: 'coast_candles', ...m(39, 60), collide: false },
  { id: 'coast_candles', ...m(61, 65), collide: false },
  { id: 'coast_kelp_dead', ...m(33, 68), yaw: 0, collide: false },
  { id: 'coast_coral_a', ...m(64, 73), yaw: 0, collide: false },
  { id: 'coast_coral_b', ...m(35, 51.5), yaw: 90, collide: false },
  { id: 'coast_barnacles', ...m(42, 73), collide: false },
  { id: 'coast_barnacles', ...m(68, 66), collide: false },
  // --- the Admiral's Quay (x 85..125, z 50..75): his chair at the head, his guns along the water ----
  { id: 'coast_throne', ...m(105, 52.5), yaw: 180 },
  { id: 'coast_flag_b', ...m(101, 52), yaw: 0 },
  { id: 'coast_flag_b', ...m(109, 52), yaw: 0 },
  { id: 'coast_cannon', ...m(88, 53), yaw: 0 },
  { id: 'coast_cannon', ...m(96, 53), yaw: 0 },
  { id: 'coast_cannon', ...m(114, 53), yaw: 0 },
  { id: 'coast_cannon', ...m(122, 53), yaw: 0 },
  { id: 'coast_cannonballs', ...m(92, 52), collide: false },
  { id: 'coast_cannonballs', ...m(118, 52), collide: false },
  { id: 'coast_treasure', ...m(102.5, 54.5), yaw: 30, collide: false },
  { id: 'coast_treasure', ...m(107.5, 54.5), yaw: 210, collide: false },
  { id: 'coast_coins', ...m(104, 55), collide: false },
  { id: 'coast_coins', ...m(106.5, 55.5), collide: false },
  { id: 'coast_chest', ...m(89, 72.5), yaw: 150 },
  { id: 'coast_chest', ...m(121, 72.5), yaw: 210 },
  { id: 'coast_table', ...m(105, 61), yaw: 90 },
  { id: 'coast_map', ...m(105, 61), yaw: 100, lift: 0.9, collide: false },
  { id: 'coast_lantern', ...m(105, 61.9), yaw: 0, lift: 0.9, collide: false },
  { id: 'coast_helm', ...m(105, 70), yaw: 180 },
  { id: 'coast_capstan', ...m(94, 65), yaw: 0 },
  { id: 'coast_anchor', ...m(123.5, 60), yaw: 270 },
  { id: 'coast_barrel_b', ...m(87, 66), yaw: 0 },
  { id: 'coast_barrel_b', ...m(88.5, 67), yaw: 0 },
  { id: 'coast_crate_b', ...m(116, 66), yaw: 50 },
  { id: 'coast_cage', ...m(87.5, 72), yaw: 90 },
  { id: 'coast_cage', ...m(122.5, 72), yaw: 270 },
  { id: 'coast_swivel_gun', ...m(96, 73.5), yaw: 180 },
  { id: 'coast_swivel_gun', ...m(114, 73.5), yaw: 180 },
  { id: 'coast_skeleton', ...m(112, 68), yaw: 20, collide: false },
  { id: 'coast_ropes', ...m(99, 70), yaw: 0, collide: false },
  { id: 'coast_sack', ...m(117.5, 65), yaw: 90, collide: false }
]

export function coastDungeon(torchEvery = 1): Dungeon {
  return authoredDungeon({ size: SIZE, seed: 8088, rooms: ROOMS, doorways: DOORWAYS, furniture: FURNITURE, links: LINKS, hung: new Set() }, torchEvery)
}

/** Kit ids the Coast's furniture uses, for the preloader. */
export function coastFurnitureIds(): KitId[] {
  return [...new Set(FURNITURE.map((f) => f.id as KitId))]
}
