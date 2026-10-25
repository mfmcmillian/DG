// The Drowned Coast: a smugglers' coast of sea stacks and tide-washed rock,
// drawn by hand in the gauntlet's terms (islets sealed until cleared, enemies
// in waves, wardens on the lighthouse rock and the dock, the Admiral on the
// deck of his broken flagship). Synty's Pirate Realm on the Skyhold's island
// plumbing: each islet is a block of rock faced with sea cliff (src/backdrop.ts
// COAST_LAYOUT hangs the cliffs and stands the stacks, the wreck and the
// lighthouse; src/sea.ts lays the water below), every edge is a railing the
// overhead camera sees over, and the islets are joined by wooden piers on
// pilings and by rope bridges slung over the gaps.
//
// The route (48 x 48 cells of 5 m, 240 m a side, in the middle of the plot's
// sea; north is -Z, the crawler camera looks north). The party lands far out
// in the south-east, wades the reef to the Teeth, crosses to the lighthouse
// rock (a pier off its west side leads to a foundered brig, and back), climbs
// north into the sea cave (a rope bridge off its east side leads to the
// smugglers' hoard and on to their graveyard of ships, and back), west to the
// smugglers' dock, north onto the tidal shelf, and east over the bow onto the
// wreck run aground there, the Admiral waiting on her deck. Each islet has its
// own ground: bare rock, the lighthouse's flagstones, the cave's black shingle,
// the dock's grey planks, the shelf's sand, the deck's ship planks.
//
//   rows y    what stands on them (cells x; p pier, ~ rope bridge)
//    2.. 5    K x18..28  the Wreck (boss), 55 x 20 m, the hull under it
//    2.. 8    N x32..38  the Boneyard (treasure), 35 x 35 m: the smugglers' graveyard of ships, off the Hoard
//    3.. 8    S x1..14   the Shelf (combat), 70 x 30 m;  y 5: p x15..17 over the bow onto the deck
//    9..12    p x5       the Shelf down to the Dock;  y 9..14: p x35 the Hoard up to the Boneyard
//   13..21    D x1..9    the Smugglers' Dock (warden), 45 x 45 m
//   15..21    C x15..29  the Sea Cave (combat), 75 x 35 m;  y 18: p x10..14 to the Dock, ~ x30..31 to the Hoard
//   15..21    H x32..38  the Hoard (treasure), 35 x 35 m
//   22..28    p x27      the Cave down to the Lighthouse Rock;  LB x21..25 y24..28 the rock's north shelf (open to L)
//   29..35    L x21..29  the Lighthouse Rock (warden), 45 x 35 m;  y 32: ~ x30..31;  T x32..43 y30..35 the Teeth (combat), 60 x 30 m
//   30..37    W x10..17  the Brig (treasure), 40 x 40 m, off the rock's west side;  y 32: p x18..20
//   36        p x34      the Reef up to the Teeth
//   37..42    R x30..39  the Reef (combat), 50 x 30 m, low: the camera for the Teeth looks over it
//   41..45    E x40..45  the Landing (entrance), 30 x 25 m, opening west onto the Reef
//
// The grid starts at (0, 0): cell (x, y) covers metres x*5..x*5+5. The plot
// (scene.json) runs 80 m past the grid on every side, all of it open water.

import { authoredDungeon, AuthoredRoom, Rect } from './authored'
import { Dungeon, Furniture } from './generator'
import { COAST_TEXTURES, KitId } from './kit'
import { Stage, StageGun } from './stages'

const SIZE = 48

const E: Rect = { x: 40, y: 41, w: 6, h: 5 }
const K: Rect = { x: 18, y: 2, w: 11, h: 4 }
const R: Rect = { x: 30, y: 37, w: 10, h: 6 }
const P1: Rect = { x: 34, y: 36, w: 1, h: 1 }
const T: Rect = { x: 32, y: 30, w: 12, h: 6 }
const B1: Rect = { x: 30, y: 32, w: 2, h: 1 }
const LA: Rect = { x: 21, y: 29, w: 9, h: 7 }
const LB: Rect = { x: 21, y: 24, w: 5, h: 5 }
const P8: Rect = { x: 18, y: 32, w: 3, h: 1 }
const W: Rect = { x: 10, y: 30, w: 8, h: 8 }
const P3: Rect = { x: 27, y: 22, w: 1, h: 7 }
const C: Rect = { x: 15, y: 15, w: 15, h: 7 }
const B2: Rect = { x: 30, y: 18, w: 2, h: 1 }
const H: Rect = { x: 32, y: 15, w: 7, h: 7 }
const P9: Rect = { x: 35, y: 9, w: 1, h: 6 }
const N: Rect = { x: 32, y: 2, w: 7, h: 7 }
const P5: Rect = { x: 10, y: 18, w: 5, h: 1 }
const D: Rect = { x: 1, y: 13, w: 9, h: 9 }
const P6: Rect = { x: 5, y: 9, w: 1, h: 4 }
const S: Rect = { x: 1, y: 3, w: 14, h: 6 }
const P7: Rect = { x: 15, y: 5, w: 3, h: 1 }

const ROCK = COAST_TEXTURES.rock_flat
const FLAGS = COAST_TEXTURES.tiles
const SHINGLE = COAST_TEXTURES.pebbles
const DOCK_PLANKS = COAST_TEXTURES.planks_grey
const DECK_PLANKS = COAST_TEXTURES.planks
const BRIDGE: KitId = 'coast_ropebridge'
/** The dock and the deck are planked, so their edges are a dock's rail, not the rock islets' fort railing. */
const DOCK_RAIL: KitId[] = ['coast_railing']

/** Rooms in the spec's order: the entrance first, the boss room second (authoredDungeon's rule), then the path. */
const ROOMS: AuthoredRoom[] = [
  { ...E, kind: 'entrance', floor: ROCK, floorMetres: 5 },
  // The deck: no rock under it, the hull is scenery (backdrop COAST_LAYOUT); ship planks run fore and aft.
  { ...K, kind: 'boss', floor: DECK_PLANKS, floorMetres: 5, walls: DOCK_RAIL, bare: true },
  { ...R, kind: 'combat' },                                             // 2  sand: a reef the tide bares
  { ...P1, kind: 'quiet' },                                             // 3
  { ...T, kind: 'combat', floor: ROCK, floorMetres: 5 },                // 4
  { ...B1, kind: 'quiet', bridge: BRIDGE },                             // 5
  { ...LA, kind: 'combat', floor: FLAGS, floorMetres: 2.5 },            // 6
  { ...LB, kind: 'quiet', floor: FLAGS, floorMetres: 2.5 },             // 7
  { ...P8, kind: 'quiet' },                                             // 8
  { ...W, kind: 'treasure', floor: ROCK, floorMetres: 5 },              // 9
  { ...P3, kind: 'quiet' },                                             // 10
  { ...C, kind: 'combat', floor: SHINGLE, floorMetres: 3 },             // 11
  { ...B2, kind: 'quiet', bridge: BRIDGE },                             // 12
  { ...H, kind: 'treasure', floor: SHINGLE, floorMetres: 3 },           // 13
  { ...P9, kind: 'quiet' },                                             // 14
  { ...N, kind: 'treasure', floor: SHINGLE, floorMetres: 3 },           // 15
  { ...P5, kind: 'quiet' },                                             // 16
  { ...D, kind: 'treasure', floor: DOCK_PLANKS, floorMetres: 5, walls: DOCK_RAIL }, // 17
  { ...P6, kind: 'quiet' },                                             // 18
  { ...S, kind: 'combat' },                                             // 19
  { ...P7, kind: 'quiet' }                                              // 20
]

/** Every islet and pier, in metres, for the backdrop's cliffs and the sea's foam. `bare`: no rock under it (the wreck). */
export const COAST_ROOM_BOXES = ROOMS.map((r) => ({
  x: r.x * 5, z: r.y * 5, w: r.w * 5, d: r.h * 5, pier: r.w === 1 || r.h === 1, bare: r.bare === true
}))

const DOORWAYS: Array<[[number, number], [number, number]]> = [
  [[40, 42], [39, 42]],                         // the Landing -> the Reef (rock to rock)
  [[34, 37], [34, 36]], [[34, 36], [34, 35]],   // the Reef -> pier -> the Teeth
  [[32, 32], [31, 32]], [[30, 32], [29, 32]],   // the Teeth -> rope bridge -> the Lighthouse Rock
  [[21, 32], [20, 32]], [[18, 32], [17, 32]],   // the Lighthouse Rock -> pier -> the Brig (and back)
  [[27, 29], [27, 28]], [[27, 22], [27, 21]],   // the Lighthouse Rock -> pier -> the Sea Cave
  [[29, 18], [30, 18]], [[31, 18], [32, 18]],   // the Sea Cave -> rope bridge -> the Hoard (and back)
  [[35, 15], [35, 14]], [[35, 9], [35, 8]],     // the Hoard -> pier -> the Boneyard (and back)
  [[15, 18], [14, 18]], [[10, 18], [9, 18]],    // the Sea Cave -> pier -> the Smugglers' Dock
  [[5, 13], [5, 12]], [[5, 9], [5, 8]],         // the Dock -> pier -> the Shelf
  [[14, 5], [15, 5]], [[17, 5], [18, 5]]        // the Shelf -> pier over the bow -> the Wreck
]

/** The lighthouse rock's north shelf is the same ground as the rock: nothing on the line between them. */
const OPEN: Array<[[number, number], [number, number]]> = [
  [[21, 29], [21, 28]], [[22, 29], [22, 28]], [[23, 29], [23, 28]], [[24, 29], [24, 28]], [[25, 29], [25, 28]]
]

const LINKS: Array<[number, number]> = [
  [0, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [6, 8], [8, 9], [6, 10], [10, 11], [11, 12], [12, 13], [13, 14], [14, 15],
  [11, 16], [16, 17], [17, 18], [18, 19], [19, 20], [20, 1]
]

const TILE = 5
/** World metres to a cell position (cells are TILE m; a cell's centre is x + 0.5). */
function m(wx: number, wz: number): { x: number; y: number } {
  return { x: wx / TILE - 0.5, y: wz / TILE - 0.5 }
}
/** World metres to a fractional cell pair, for a stage's `spots` and `bossAt`. */
function cell(wx: number, wz: number): [number, number] {
  return [wx / TILE - 0.5, wz / TILE - 0.5]
}

/**
 * The cave's battery: four guns on the north formations laid on the floor of
 * the cave, a gunner behind each (COAST_STAGES, the Sea Cave). The cannons
 * themselves stand in FURNITURE below at the same spots.
 */
/**
 * The Sea Cave's battery: four guns in an arc across the cave a gun-shot inside the west gate (the party comes in at
 * 75, 92.5), every one trained on it (yaw so the muzzle looks at the gate), their crews behind them and the gun captain
 * behind the middle of the line (CAVE_CREW).
 */
const CAVE_GUNS: StageGun[] = [
  { x: 99, z: 84, yaw: 110 }, { x: 101, z: 89.5, yaw: 97 }, { x: 101, z: 95.5, yaw: 83 }, { x: 99, z: 101, yaw: 70 }
]
/** The battery's crew for its intro and its first wave: the gun captain behind the middle gun, the powder runners behind each pair. */
const CAVE_CREW: Array<[number, number]> = [cell(106, 92.5), cell(105, 86.5), cell(105, 98.5)]
/** The second wave comes up the cave from the back, out of the dark past the shrine. */
const CAVE_RELIEF: Array<[number, number]> = [cell(130, 90), cell(130, 95), cell(134, 92.5), cell(127, 87), cell(127, 98)]
/** Where the Kraken's arms come up through the Teeth (x 160..220, z 150..180), spread round the islet, clear of its rocks: the first four nearest the middle, the rest out toward the teeth. */
const KRAKEN_SPOTS: Array<[number, number]> = [
  cell(185, 158), cell(200, 168), cell(178, 174), cell(195, 175), cell(170, 168), cell(190, 157), cell(204, 171), cell(184, 169), cell(210, 165), cell(165, 162)
]
/** The Boneyard's salvage guns, as they lie on the shingle (the Boneyard dressing below), the Quartermaster's men behind them. */
const BONEYARD_GUNS: StageGun[] = [{ x: 186, z: 15, yaw: 110 }, { x: 189.5, z: 19.5, yaw: 110 }, { x: 184, z: 21, yaw: 350 }]
/** Blackbeard's stern guns, laid down the length of his own deck: the two swivels and two cannon on the quarterdeck, all pointing at the bow. */
const WRECK_GUNS: StageGun[] = [
  { x: 142.75, z: 14, yaw: 90 }, { x: 142.75, z: 26, yaw: 90 }, { x: 139.5, z: 12.5, yaw: 90 }, { x: 139.5, z: 27.5, yaw: 90 }
]
/**
 * Where the Kraken's arms come over the flagship's sides: just outboard of her rails (the deck is z 10..30), between her
 * guns, amidships first and then fore and aft. The first pair take the first two, the second wave's the next, and a
 * diving arm comes up at whichever is nearest its mark.
 */
const WRECK_RAILS: Array<[number, number]> = [
  cell(114.5, 8.6), cell(121, 31.4), cell(103.5, 31.4), cell(128.5, 8.6), cell(103.5, 8.6), cell(114.5, 31.4), cell(128.5, 31.4), cell(96, 8.6), cell(96, 31.4)
]
/** Blackbeard's crew for his intro: drawn up on the quarterdeck behind him (he stands at 138.5, 20), between the helm, the throne and the swivels. */
const WRECK_CREW: Array<[number, number]> = [cell(140.4, 16.8), cell(140.4, 23.2), cell(142.3, 16.3), cell(142.4, 22.6)]
/** The Lighthouse Rock's last wave comes down off the north shelf (x 105..130, z 120..145), from the keeper's camp, clear of its pool and palms. */
const LAMP_RELIEF: Array<[number, number]> = [cell(115, 138), cell(120, 140.5), cell(111.5, 140.5), cell(118, 135.5), cell(126.5, 142), cell(122, 136.5), cell(113, 141.5)]

/**
 * The fights, in order (the Brig is off the path: loot, no fight; the Boneyard
 * is off the path too, but the Quartermaster holds it, an optional stage that
 * never holds the way on). Room indices are into ROOMS above; the pirates are the Coast roster
 * (src/dungeon/rosters.ts). Three of them are set pieces (src/dungeonEnemies.ts,
 * the Coast section):
 *   the Teeth     the Kraken: tentacles rise out of the rock round the party,
 *                 slam, dive and come up again nearer; two waves of them
 *   the Sea Cave  the battery: the guns spot the party (a shot of the camera
 *                 along the gun line) and open fire; the gunners must be
 *                 cut down at their guns to silence them, with the crew
 *                 who come to hold them off
 *   the Wreck     Blackbeard, beaten three times: with his crew; then from
 *                 the helm with his gunners firing the stern guns down the
 *                 deck; then with his two first mates. The Kraken is under
 *                 the ship the whole while, its arms bursting up through the deck.
 *
 * The map is drawn for a full party of eight, so the crews are written large
 * and every stage is `crewed`: the setting's and the party's extra men (Hard
 * +2, eight heroes +3) join every wave, the wardens' and Blackbeard's too, not
 * only the open fights'. The off-path islets are held as well (the Brig's
 * marooned crew, the Hoard's guard, the Quartermaster): loot behind a fight.
 */
export const COAST_STAGES: Stage[] = [
  { room: 2, rect: R, kind: 'combat', name: 'The Reef', entry: 'e', gate: [[34, 37], [34, 36]],
    waves: [['scout', 'scout', 'scout', 'striker', 'striker'], ['striker', 'striker', 'scout', 'scout', 'scout', 'guard']] },
  // The Kraken shows itself first (`intro: 'kraken'`: eight arms up through the rock, smashing what is lying about), then
  // fights with two arms for every hero, six at the least (`swarm`), up at KRAKEN_SPOTS in order.
  { room: 4, rect: T, kind: 'warden', name: 'The Kraken', entry: 's', gate: [[32, 32], [31, 32]], intro: 'kraken',
    swarm: { unit: 'tentacle', perHero: 2, min: 6 },
    waves: [['tentacle', 'tentacle', 'tentacle', 'tentacle', 'tentacle', 'tentacle']],
    spots: [KRAKEN_SPOTS] },
  // The way on seals; the Brig's pier stays open: it is loot behind the fight, not a way round it.
  // The keeper's crew hold the yard; the warden brings the second; the last comes down off the north shelf (LAMP_RELIEF) behind the party.
  { room: 6, rect: LA, kind: 'warden', name: 'The Lighthouse Rock', entry: 'e', gate: [[27, 29], [27, 28]], crewed: true,
    spots: [[], [], LAMP_RELIEF],
    waves: [['guard', 'scout', 'scout', 'scout', 'striker', 'striker'], ['warden', 'striker', 'striker', 'scout', 'scout', 'guard'], ['guard', 'striker', 'striker', 'scout', 'scout', 'scout']] },
  // Off the path, down the rock's west pier: the brig's crew stayed with their cargo. No seal: a dead end.
  { room: 9, rect: W, kind: 'combat', name: 'The Brig', entry: 'e', optional: true,
    waves: [['guard', 'scout', 'scout', 'scout', 'striker', 'striker'], ['guard', 'guard', 'striker', 'striker', 'scout', 'scout']] },
  // Both ways out of the cave seal: the hoard's bridge too, so nobody slips off to the chests mid-fight.
  // The guns are crewed as the party comes in by the west gate; the gun captain (the Bosun) behind them calls the fire
  // (`intro: 'cave'`), the rest of the crew back in the cave; the relief comes up the cave from the dark behind once the battery is taken.
  { room: 11, rect: C, kind: 'warden', name: 'The Battery', entry: 'w', gate: [[15, 18], [14, 18]], gates: [[[15, 18], [14, 18]], [[29, 18], [30, 18]]],
    guns: CAVE_GUNS, intro: 'cave', crewed: true,
    spots: [[undefined, undefined, undefined, undefined, ...CAVE_CREW], CAVE_RELIEF],
    waves: [['gunner', 'gunner', 'gunner', 'gunner', 'guard', 'scout', 'scout', 'striker', 'striker', 'scout'], ['striker', 'striker', 'guard', 'scout', 'scout', 'guard', 'striker', 'scout']] },
  // Off the path, over the rope bridge: the smugglers' hoard and the men set to guard it. No seal: a dead end.
  { room: 13, rect: H, kind: 'combat', name: 'The Hoard', entry: 'w', optional: true,
    waves: [['guard', 'guard', 'scout', 'scout', 'scout', 'striker', 'striker'], ['guard', 'striker', 'striker', 'striker', 'scout', 'scout', 'scout']] },
  // Off the path, up the Hoard's pier: the Quartermaster holds the graveyard of ships with the salvage guns and his crew. No seal: a dead end.
  { room: 15, rect: N, kind: 'warden', name: 'The Quartermaster', entry: 's', optional: true, guns: BONEYARD_GUNS, crewed: true,
    waves: [['gunner', 'gunner', 'gunner', 'scout', 'scout', 'scout', 'striker', 'striker'], ['warden', 'striker', 'striker', 'guard', 'guard', 'scout', 'scout']] },
  { room: 17, rect: D, kind: 'warden', name: "The Smugglers' Dock", entry: 'e', gate: [[5, 13], [5, 12]], crewed: true,
    waves: [['guard', 'guard', 'scout', 'scout', 'scout', 'striker', 'striker'], ['striker', 'striker', 'striker', 'scout', 'scout', 'scout', 'guard'], ['warden', 'guard', 'guard', 'striker', 'striker', 'scout', 'scout']] },
  { room: 19, rect: S, kind: 'combat', name: 'The Shelf', entry: 's', gate: [[14, 5], [15, 5]],
    waves: [['scout', 'scout', 'scout', 'scout', 'striker', 'striker', 'striker'], ['guard', 'guard', 'striker', 'striker', 'striker', 'scout', 'scout'], ['guard', 'guard', 'guard', 'striker', 'striker', 'striker', 'scout', 'scout']] },
  // Blackbeard waits at his helm; each wave past the first is called by his rally, not by the fall of the last.
  // His stern guns are crewed from the first; the Kraken's arms come over both rails (WRECK_RAILS, two a side from the first, each arm keeping to its
  // own side when it dives and comes up again), and the deck itself is not safe.
  // The first wave is his intro (`intro: 'deck'`): he steps up before the helm, his crew drawn up behind him on the quarterdeck (WRECK_CREW), the rest amidships before them, swords in the air.
  { room: 1, rect: K, kind: 'boss', name: "Blackbeard's Deck", entry: 'w', bossAt: cell(138.5, 20), lives: 3, guns: WRECK_GUNS, hazard: 'tentacles', rails: WRECK_RAILS, intro: 'deck', crewed: true,
    spots: [[undefined, undefined, undefined, undefined, undefined, undefined, undefined, ...WRECK_CREW]],
    waves: [['boss', 'gunner', 'gunner', 'tentacle', 'tentacle', 'tentacle', 'tentacle', 'striker', 'striker', 'scout', 'scout', 'guard', 'scout'], ['gunner', 'gunner', 'tentacle', 'tentacle', 'scout', 'scout', 'striker', 'striker', 'guard'], ['mate', 'mate', 'tentacle', 'tentacle', 'guard', 'striker', 'striker', 'scout']] }
]

/**
 * The Coast's obstacles, in world metres; src/coastTraps.ts runs them (the
 * host decides the blows, every client shows them). Each islet that is only
 * a fight gets one thing of its own to mind besides the pirates: the Reef's
 * breakers, the lighthouse's lamp and the signal guns that answer it, the
 * powder spilled in the Brig and stored on the Dock, the Hoard's roof, the
 * flagship's bow chaser laid on the Shelf and the wet sand there.
 */
export const COAST_TRAPS = {
  /** The Reef (x 150..200, z 185..215): a breaker comes in off the open sea to the south and runs north up a lane this wide. */
  reef: { x0: 150, x1: 200, z0: 185, z1: 215, lane: 16 },
  /**
   * The lighthouse (backdrop COAST_LAYOUT) and its lamp's height over the yard; the yard it sweeps (the Lighthouse
   * Rock, x 105..150, z 145..180); the signal guns along the yard's south rail (the FURNITURE cannons there) that fire
   * on whoever the light holds.
   */
  lamp: { x: 95, z: 138, height: 24, yard: { x0: 105, x1: 150, z0: 145, z1: 180 }, guns: [{ x: 116, z: 176.5 }, { x: 122, z: 176.5 }, { x: 128, z: 176.5 }] },
  /** Powder kegs: a hero who walks into one knocks it over and lights it. The Brig's spilled cargo (x 50..90, z 150..190), the Dock's stores (x 5..50, z 65..110). */
  kegs: [
    { x: 62, z: 174 }, { x: 71, z: 172 }, { x: 79, z: 176 }, { x: 66, z: 181 }, { x: 83, z: 169 },
    { x: 20, z: 92 }, { x: 36, z: 96 }, { x: 24, z: 102 }, { x: 40, z: 88 }, { x: 16, z: 86 }
  ],
  /** The Hoard (x 160..195, z 75..110) lies under the rock: its roof, this high, sheds its spikes on whoever is below. */
  hoard: { x0: 160, x1: 195, z0: 75, z1: 110, roof: 14 },
  /**
   * The Shelf (x 5..75, z 15..45): the flagship aground to the east has a bow chaser laid along it, covering the sand
   * within its reach (`covered`); and the wet sand (`sand`) that takes a foot, slowing whoever crosses it.
   */
  shelf: {
    chaser: { x: 89, z: 20, height: 2.6 }, covered: { x0: 42, x1: 75, z0: 15, z1: 45 },
    sand: [{ x: 22, z: 33 }, { x: 40, z: 38 }, { x: 52, z: 30 }, { x: 30, z: 22 }, { x: 63, z: 36 }], sandRadius: 3
  }
}

/** Set while the look is being judged: no enemies, no gates, every islet open. Turn off before shipping. */
export const COAST_OPEN_FOR_TESTING = false
/** Set while the fights are being judged: the enemies and their waves, but no doorway seals, so any islet can be reached. Turn off before shipping. */
export const COAST_UNGATED_FOR_TESTING = false

/** The wreck's deck lies half a metre under the room's floor (backdrop COAST_LAYOUT): what stands on the deck stands that much lower. */
const DECK = -0.5
/** The flagship's masts are scaled with her hull (backdrop COAST_LAYOUT scales the hull the same). */
export const SHIP_SCALE = 2

// --- dressing helpers: each lays one small scene round a point, in metres ---------------------------------
/** Deterministic jitter for the dressing: the same seed lays the same scene every build. */
function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function at(id: KitId, wx: number, wz: number, extra: Partial<Furniture> = {}): Furniture {
  return { id, ...m(wx, wz), ...extra }
}
/** (dx, dz) turned by `yaw` degrees, so a scene can face any way. */
function turn(dx: number, dz: number, yaw: number): [number, number] {
  const a = (yaw * Math.PI) / 180
  return [dx * Math.cos(a) + dz * Math.sin(a), -dx * Math.sin(a) + dz * Math.cos(a)]
}
/** A scene drawn at the origin, moved to (wx, wz) and turned: [id, dx, dz, yaw?, collide?]. */
function scene(wx: number, wz: number, yaw: number, parts: [KitId, number, number, number?, boolean?, number?][]): Furniture[] {
  return parts.map(([id, dx, dz, y = 0, collide, scale]) => {
    const [x, z] = turn(dx, dz, yaw)
    return at(id, wx + x, wz + z, { yaw: (y + yaw) % 360, ...(collide === false ? { collide: false } : {}), ...(scale ? { scale } : {}) })
  })
}
/** Cargo stacked where it was landed: crates, barrels and sacks packed within a couple of metres, one crate on another. */
function cargo(wx: number, wz: number, seed: number, n = 7): Furniture[] {
  const r = rng(seed)
  const ids: KitId[] = ['coast_crate', 'coast_barrel', 'coast_crate_b', 'coast_barrel_b', 'coast_sack', 'coast_crate', 'coast_barrel', 'coast_sack', 'coast_crate_b']
  const out: Furniture[] = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r() * 0.6
    const d = i === 0 ? 0 : 0.9 + r() * 0.9
    const id = ids[i % ids.length]
    out.push(at(id, wx + Math.cos(a) * d, wz + Math.sin(a) * d, { yaw: Math.floor(r() * 360), ...(id === 'coast_sack' ? { collide: false } : {}) }))
  }
  out.push(at('coast_crate', wx, wz, { yaw: Math.floor(r() * 90), lift: 0.68 }))
  return out
}
/** What the sea leaves on a rock: planks, splinters, a stove barrel, rope, in a loose ellipse. */
function wreckage(wx: number, wz: number, rx: number, rz: number, seed: number, n = 8): Furniture[] {
  const r = rng(seed)
  const ids: KitId[] = ['coast_plank', 'coast_barrel_broken', 'coast_plank', 'coast_crate_b', 'coast_ropes', 'coast_plank', 'coast_wood_shard', 'coast_barrel_broken']
  const out: Furniture[] = []
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2
    const d = Math.sqrt(r())
    out.push(at(ids[i % ids.length], wx + Math.cos(a) * d * rx, wz + Math.sin(a) * d * rz, { yaw: Math.floor(r() * 360), collide: false }))
  }
  return out
}
/** A knot of rock: one tall stone, two low, a spike, weed and barnacles on the lee side. */
function rocks(wx: number, wz: number, yaw: number): Furniture[] {
  return scene(wx, wz, yaw, [
    ['coast_basalt_b', 0, 0, 0], ['coast_basalt_a', 2.4, 0.8, 70], ['coast_basalt_a', -1.6, 1.9, 140], ['coast_cave_spike_c', 1.2, -1.8, 210],
    ['coast_barnacles', -0.4, 3.2, 0, false], ['coast_kelp_dead', 3.6, 2.4, 0, false, 0.45]
  ])
}
/** Who did not get off: a skeleton, what the gulls left, a skull rolled away. */
function bones(wx: number, wz: number, yaw: number): Furniture[] {
  return scene(wx, wz, yaw, [
    ['coast_skeleton_b', 0, 0, 0, false], ['coast_bone_pile', 1.4, 0.6, 90, false], ['coast_skull', -0.9, 1.1, 40, false], ['coast_skull', 2.1, -0.5, 200, false]
  ])
}
/** A rock pool: stepping stones round coral and weed. */
function tidepool(wx: number, wz: number, yaw: number): Furniture[] {
  return scene(wx, wz, yaw, [
    ['coast_coral_a', 0, 0, 0, false], ['coast_stepping_stone', 2, 0, 0, false], ['coast_stepping_stone', -1, 1.7, 120, false], ['coast_stepping_stone', -1, -1.7, 240, false],
    ['coast_barnacles', 1.5, 1.5, 0, false], ['coast_kelp_dead', -2.5, 1, 0, false, 0.45]
  ])
}
/** A hoard: big piles packed at the middle, smaller down the slope, chests pushed up against it, candles round. */
function heap(wx: number, wz: number): Furniture[] {
  const out: Furniture[] = []
  const ring = (n: number, radius: number, scale: number, start: number, id: KitId = 'coast_treasure') => {
    for (let i = 0; i < n; i++) {
      const a = start + (i / n) * Math.PI * 2
      out.push(at(id, wx + Math.cos(a) * radius, wz + Math.sin(a) * radius, { yaw: Math.floor(((a * 180) / Math.PI + 37 * i) % 360), ...(id === 'coast_treasure' ? { scale, collide: false } : {}) }))
    }
  }
  out.push(at('coast_treasure', wx, wz, { scale: 2.4, collide: false }))
  ring(5, 1.3, 2.0, 0.3)
  ring(8, 2.5, 1.5, 0.9)
  ring(10, 3.6, 1.0, 0.1)
  ring(6, 4.6, 0.8, 0.5)
  // chests on the slope, their lids to the mound
  for (const [dx, dz, yaw, id] of [[-3.2, 1.6, 60, 'coast_chest_b'], [3.4, -1.2, 250, 'coast_chest'], [1.2, 3.6, 345, 'coast_chest'], [-1.8, -3.3, 150, 'coast_chest_b'], [3.0, 2.8, 300, 'coast_chest']] as [number, number, number, KitId][])
    out.push(at(id, wx + dx, wz + dz, { yaw }))
  ring(7, 5.6, 1, 0.2, 'coast_candles')
  out.push(at('coast_skull', wx - 5.2, wz + 0.8, { yaw: 300, collide: false }), at('coast_skull', wx + 4.9, wz - 2.4, { yaw: 120, collide: false }))
  return out
}
/** A chest a hero can throw open (src/dungeonEnemies.ts tickChests), a spill of coin at its foot. */
function chest(wx: number, wz: number, yaw: number, b = false): Furniture[] {
  const [dx, dz] = turn(0.7, -0.6, yaw)
  return [at(b ? 'coast_chest_b' : 'coast_chest', wx, wz, { yaw }), at('coast_treasure', wx + dx, wz + dz, { yaw: (yaw + 77) % 360, scale: 0.8, collide: false })]
}
/** Flat litter over a fight floor: weed, shell, a plank, a skull; nothing that stops a foot or hides a blow. */
function litter(wx: number, wz: number, rx: number, rz: number, seed: number, n = 10): Furniture[] {
  const r = rng(seed)
  const ids: KitId[] = ['coast_ground_cover', 'coast_barnacles', 'coast_plank', 'coast_kelp_dead', 'coast_skull', 'coast_barnacles', 'coast_ground_cover', 'coast_plank']
  const out: Furniture[] = []
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2
    const d = Math.sqrt(r())
    const id = ids[i % ids.length]
    out.push(at(id, wx + Math.cos(a) * d * rx, wz + Math.sin(a) * d * rz, { yaw: Math.floor(r() * 360), collide: false, ...(id === 'coast_kelp_dead' ? { scale: 0.4 } : {}) }))
  }
  return out
}
/** A camp: the fire, seats round it, the keg, a lantern set down. */
function camp(wx: number, wz: number, yaw: number): Furniture[] {
  return scene(wx, wz, yaw, [
    ['coast_campfire', 0, 0, 0], ['coast_stool', -1.4, 0.9, 120], ['coast_stool', 1.5, 0.7, 240], ['coast_plank', 0.2, -1.5, 90, false],
    ['coast_barrel', 2.2, -0.8, 0], ['coast_sack', 2.6, 0.1, 60, false], ['coast_lantern', -1.9, -0.6, 0, false]
  ])
}

const FURNITURE: Furniture[] = [
  // Every islet is staged as a few scenes with open rock between them, not a
  // scatter: a hero piece, the clutter that belongs to it, and the rims dressed
  // with what the sea leaves. North is -z (the camera looks that way from the
  // south); doorways and gates keep 3 m clear; fight rooms keep their middles.

  // --- the Landing (x 200..230, z 205..230): they rowed in at first light; the boat drawn up, the gear just landed ---
  // the boat (south-east, nearest the camera): bow in, oars shipped, the anchor dropped beside her, the gear in one pile
  at('coast_rowboat', 219, 226, { yaw: 110 }),
  at('coast_anchor', 215.5, 225, { yaw: 20 }),
  at('coast_ropes', 217, 224.3, { collide: false }),
  at('coast_plank', 221.5, 224.5, { yaw: 100, collide: false }),
  at('coast_plank', 222.3, 225, { yaw: 95, collide: false }),
  ...cargo(217.5, 221.5, 11, 7),
  at('coast_lantern', 217.5, 221.5, { lift: 1.4, collide: false }),
  ...tidepool(227, 221, 30),
  // an older landing's camp (north-east): a dead fire, seats, who sat at it, and the board somebody left as a warning
  ...camp(224.5, 210.5, 20),
  ...bones(227.5, 213.5, 150),
  at('coast_sign', 228.5, 216, { yaw: 200 }),
  at('coast_lamp_b', 228.5, 207.5),
  at('coast_junk', 221, 207.5, { yaw: 220, collide: false }),
  at('coast_barrel_broken', 219.5, 209.5, { yaw: 40, collide: false }),
  // the rock itself (north-west and by the door), and the rims
  ...rocks(206.5, 225.5, 40),
  ...rocks(212, 207.5, 250),
  ...wreckage(214, 215, 3, 2.5, 14, 6),
  at('coast_barnacles', 221, 229, { collide: false }),
  at('coast_kelp_dead', 229, 219, { yaw: 82, scale: 0.45, collide: false }),
  at('coast_coral_a', 204, 229, { collide: false }),
  // palms on the north rim, where the rock holds soil
  at('coast_palm_a', 216, 207.5, { yaw: 20 }),
  at('coast_palm_c', 218.5, 208, { yaw: 200 }),
  at('coast_palm_b', 205.5, 206.5, { yaw: 120 }),
  at('coast_fern', 217.5, 209.5, { collide: false }),
  at('coast_shrub', 207, 207.5, { collide: false }),
  ...litter(215, 217, 6, 4, 15, 8),
  // the landing party's pay chest, off the boat with the rest of the gear
  ...chest(211, 228.5, 20),

  // --- the Reef (x 150..200, z 185..215): what the reef takes; the Teeth's camera looks north over it, so it all stays low ---
  // the broken boat (south-west): she struck, split, and her strongbox burst; one of her crew got as far as the coins
  at('coast_wreck_rowboat', 158, 206, { yaw: 60, collide: false }),
  ...wreckage(161, 206, 5, 4, 21, 12),
  at('coast_chest_b', 165, 209, { yaw: 160 }),
  at('coast_treasure', 165.6, 208.4, { yaw: 79, scale: 0.8, collide: false }),
  at('coast_treasure', 164.4, 209.6, { yaw: 36, scale: 0.8, collide: false }),
  at('coast_treasure', 166.2, 209.8, { yaw: 30, collide: false }),
  ...bones(166.5, 207, 250),
  at('coast_barrel_broken', 163.5, 211, { yaw: 130, collide: false }),
  // the reef heads (north-east, short of the Landing's door)
  ...rocks(185, 200, 30),
  at('coast_coral_b', 188, 205, { yaw: 90, collide: false }),
  at('coast_coral_a', 181.5, 197.5, { yaw: 180, collide: false }),
  ...tidepool(181, 203.5, 60),
  at('coast_barnacles', 189, 197.5, { collide: false }),
  at('coast_kelp_dead', 191.5, 203, { yaw: 318, scale: 0.45, collide: false }),
  // the pool at the west end, a buoy washed into it
  ...tidepool(155.5, 191.5, 200),
  at('coast_buoy', 152.5, 188, { collide: false }),
  at('coast_ground_cover', 158.5, 195, { yaw: 80, collide: false }),
  at('coast_kelp_dead', 152.5, 196, { yaw: 238, scale: 0.45, collide: false }),
  // the anchor nobody raised (south, west of the door), and who was left with it
  at('coast_anchor', 186, 211, { yaw: 300 }),
  ...bones(188.5, 212.5, 300),
  at('coast_sign', 183.5, 213, { yaw: 160 }),
  at('coast_kelp_dead', 190, 214, { yaw: 24, scale: 0.45, collide: false }),
  ...wreckage(185, 210, 3, 2, 23, 5),
  ...chest(190.5, 208.5, 220, true),
  // the north strip either side of the gate
  ...rocks(158, 188, 120),
  at('coast_coral_a', 190, 188, { collide: false }),
  at('coast_barnacles', 196, 190, { collide: false }),
  at('coast_kelp_dead', 197, 188, { yaw: 357, scale: 0.45, collide: false }),
  at('coast_basalt_a', 184, 187.5),
  // the fight floor: weed and shell between the scenes, nothing to trip on
  ...litter(173, 200, 8, 6, 25, 14),

  // --- the Teeth (x 160..220, z 150..180): black rock teeth; the brig's bow is still on them, her mast standing over it ---
  // the bow (north-east): driven up the rocks, broken off, her gun gone over the side
  at('coast_wreck_small_front', 207, 156, { yaw: 250, lift: -1.5 }),
  at('coast_wreck_mast_small', 193, 154, { collide: false }),
  ...rocks(198, 160, 200),
  ...wreckage(203, 162, 7, 3, 32, 10),
  ...bones(211, 163, 120),
  at('coast_ropes', 200, 158.5, { collide: false }),
  at('coast_ropes', 209.5, 160, { collide: false }),
  at('coast_cannon', 218, 162.5, { yaw: 300 }),
  at('coast_cannonballs', 217, 161, { collide: false }),
  // the teeth (north-west), clear of the gate
  at('coast_cave_spike_a', 166, 153),
  at('coast_cave_spike_c', 168.5, 155.5, { yaw: 40 }),
  at('coast_cave_spike_c', 163.5, 155, { yaw: 300 }),
  at('coast_cave_spike_b', 170, 152, { collide: false }),
  at('coast_cave_spike_a', 175, 152.5, { yaw: 120 }),
  at('coast_cave_spike_c', 177.5, 155, { yaw: 200 }),
  at('coast_basalt_a', 172.5, 155.5, { yaw: 120 }),
  ...bones(171, 158.5, 190),
  // the teeth (south-east), one of the crew lying between them
  at('coast_cave_spike_a', 211, 172, { yaw: 200 }),
  at('coast_cave_spike_c', 208.5, 175, { yaw: 300 }),
  at('coast_cave_spike_b', 213.5, 174.5, { yaw: 90, collide: false }),
  at('coast_cave_spike_a', 217, 176.5, { yaw: 20 }),
  ...rocks(214.5, 167.5, 30),
  ...bones(209, 170, 150),
  ...chest(204, 171, 120),
  at('coast_kelp_dead', 218, 178, { yaw: 304, scale: 0.45, collide: false }),
  at('coast_barnacles', 207, 177.5, { collide: false }),
  ...tidepool(205.5, 178, 0),
  // the longboat they tried to get off in (west)
  at('coast_wreck_rowboat', 178, 166, { yaw: 340, collide: false }),
  ...bones(180.5, 168.5, 300),
  at('coast_bone_pile', 175, 163.5, { yaw: 190, collide: false }),
  ...wreckage(179, 164, 4, 3, 34, 6),
  at('coast_stepping_stone', 183, 162, { yaw: 220, collide: false }),
  ...chest(179.5, 170.5, 340, true),
  // the pool in the south-west corner
  ...tidepool(164.5, 175, 40),
  at('coast_buoy', 162, 178.5, { collide: false }),
  at('coast_kelp_dead', 166.5, 179, { yaw: 209, scale: 0.45, collide: false }),
  // the crow's nest came down off the mast and rolled into the middle; the fight floor round it
  at('coast_crows_nest', 191, 165, { yaw: 40, lift: -0.3, collide: false }),
  at('coast_ropes', 192.5, 166.5, { collide: false }),
  ...litter(190, 165, 10, 6, 35, 14),

  // --- the Lighthouse Rock (x 105..150, z 145..180): the keeper's yard; the light itself stands off the north shelf's west side --
  // The shelf (z 120..145) joins along the open edge x 105..130 at z 145, which stays clear.
  // the battery along the south rail, run out to sea, its powder stacked behind
  at('coast_cannon', 116, 176.5, { yaw: 180 }),
  at('coast_cannon', 122, 176.5, { yaw: 180 }),
  at('coast_cannon', 128, 176.5, { yaw: 180 }),
  at('coast_cannonballs', 119, 177.5, { collide: false }),
  at('coast_cannonballs', 125, 177.5, { collide: false }),
  at('coast_ropes', 113.5, 177, { collide: false }),
  ...cargo(113.5, 173.5, 41, 5),
  ...chest(110, 173.5, 90, true),
  at('coast_sack', 130.8, 176, { yaw: 40, collide: false }),
  // the mess (north centre): the keeper's table in the open, his chart on it; the stores under the awning behind
  at('coast_table', 126, 155),
  at('coast_map', 126, 155, { yaw: 20, lift: 0.9, collide: false }),
  at('coast_lantern', 126.5, 155.4, { lift: 0.9, collide: false }),
  at('coast_bench', 126, 157.2),
  at('coast_bench', 126, 152.8, { yaw: 180 }),
  at('coast_stool', 123.6, 155.5, { yaw: 30 }),
  at('coast_stool', 128.6, 154.6, { yaw: 200 }),
  at('coast_awning', 121, 153.5),
  ...cargo(121, 153.5, 42, 6),
  at('coast_barrel', 131, 152.7),
  at('coast_barrel_b', 131.4, 154.1),
  ...chest(134, 157.5, 250),
  at('coast_junk', 118, 157, { yaw: 220, collide: false }),
  // the drying rack (north-west): the catch hung up, the nets on the rail and in a heap
  at('coast_fish_crane', 110, 154, { yaw: 90 }),
  at('coast_fish_hanging', 112, 154, { collide: false }),
  at('coast_net', 107.25, 154.5, { side: 'w', collide: false }),
  at('coast_barrel', 113.5, 152.5),
  at('coast_ropes', 111, 155.5, { collide: false }),
  at('coast_stool', 114, 154, { yaw: 200 }),
  at('coast_shrub', 116.5, 150.5, { collide: false }),
  at('coast_junk', 108, 156.5, { yaw: 40, collide: false }),
  // the steps up the rock and the colours (south-west corner)
  at('coast_stone_stairs', 110, 174),
  at('coast_flag', 108, 177.5),
  at('coast_lamp', 107, 170, { yaw: 45 }),
  at('coast_ground_cover', 114, 172, { yaw: 80, collide: false }),
  at('coast_crate', 113, 177, { yaw: 30 }),
  // the east rail, either side of the way in; the bell by the gate; rock in the south-east corner
  at('coast_bell', 144.5, 148),
  at('coast_lamp', 147, 147.75, { yaw: 315 }),
  at('coast_shrub', 148, 153, { collide: false }),
  at('coast_ground_cover', 146, 175, { yaw: 200, collide: false }),
  ...cargo(147, 172, 44, 4),
  at('coast_lamp', 147, 177.25, { yaw: 315 }),
  ...rocks(139, 176.5, 60),
  // the north shelf (x 105..130, z 120..145): where the keeper sleeps
  at('coast_awning', 117, 126),
  at('coast_hammock', 117, 126.3, { yaw: 90, lift: 0.8, collide: false }),
  at('coast_stool', 121, 128.5, { yaw: 200 }),
  at('coast_chest', 112.5, 124, { yaw: 110 }),
  at('coast_candles', 113.6, 124.6, { collide: false }),
  at('coast_lantern', 120.5, 124, { collide: false }),
  at('coast_sack', 118.5, 122.5, { yaw: 20, collide: false }),
  ...cargo(125.5, 124.5, 47, 5),
  at('coast_lamp_b', 127.5, 122.5),
  at('coast_fern', 107.5, 142, { collide: false }),
  at('coast_fern', 108.5, 123, { collide: false }),
  at('coast_junk', 126.5, 139, { yaw: 220, collide: false }),
  at('coast_plank', 123, 143, { yaw: 80, collide: false }),
  at('coast_shrub', 127, 134, { collide: false }),
  ...rocks(108, 134, 100),
  ...tidepool(124, 133, 0),
  at('coast_palm_a', 110, 128, { yaw: 60 }),
  at('coast_palm_c', 112.5, 130, { yaw: 240 }),
  at('coast_palm_b', 128, 128, { yaw: 300 }),
  at('coast_fern', 111.5, 131, { collide: false }),
  // the yard itself: the keeper's path from the mess to the guns, worn and littered
  ...litter(127, 165, 10, 6, 45, 12),

  // --- the Brig (x 50..90, z 150..190): a smugglers' brig driven onto the rock and broken; her cargo spilled, her crew stayed ---
  // the stern (north-west), and the cargo fanning out of the break towards the east; her gun went over with it
  at('coast_wreck_small_back', 62, 157, { yaw: 200, lift: -1.5 }),
  ...cargo(69.5, 164.5, 51, 8),
  at('coast_barrel_broken', 74, 166, { yaw: 130, collide: false }),
  at('coast_chest', 73, 161, { yaw: 200 }),
  at('coast_treasure', 73.7, 160.4, { yaw: 152, scale: 0.8, collide: false }),
  at('coast_treasure', 72.4, 161.7, { yaw: 106, scale: 0.8, collide: false }),
  at('coast_treasure', 74.6, 161.6, { yaw: 40, collide: false }),
  ...wreckage(74, 166, 5, 4, 52, 10),
  at('coast_cannon', 66.5, 170, { yaw: 300 }),
  at('coast_cannonballs', 68.5, 171.2, { collide: false }),
  at('coast_ropes', 76.5, 160.5, { collide: false }),
  at('coast_sack', 67, 166.3, { collide: false }),
  // the survivors' camp (south-east): they kept the fire going as long as they could, and the chest they were guarding
  ...camp(77, 182, 0),
  at('coast_skeleton', 76.2, 180.3, { yaw: 20, collide: false }),
  ...bones(80, 185, 240),
  at('coast_chest_b', 73.5, 185.5, { yaw: 120 }),
  at('coast_treasure', 74.3, 186.3, { yaw: 265, scale: 0.8, collide: false }),
  at('coast_lamp_b', 82, 187),
  ...wreckage(80, 179, 3, 2, 53, 4),
  // the prisoner nobody let out (south-west, past the stern)
  at('coast_prisoner_cage', 56, 183, { yaw: 90 }),
  at('coast_skeleton', 56, 183, { yaw: 150, collide: false }),
  at('coast_cage', 58.5, 185.5, { yaw: 90 }),
  at('coast_bone_pile', 54, 186, { yaw: 70, collide: false }),
  ...chest(52.5, 188, 60),
  at('coast_candles', 57.4, 181.4, { collide: false }),
  at('coast_anchor', 53, 178, { yaw: 60 }),
  at('coast_ropes', 58, 180, { collide: false }),
  ...rocks(53.5, 173, 200),
  ...tidepool(60, 170, 100),
  // the rims
  ...rocks(87, 152.5, 0),
  at('coast_coral_b', 51.5, 187, { yaw: 90, collide: false }),
  at('coast_buoy', 80, 151.5, { collide: false }),
  at('coast_lamp_b', 84, 171),
  at('coast_kelp_dead', 52, 153, { yaw: 7, scale: 0.45, collide: false }),
  at('coast_kelp_dead', 88, 188, { yaw: 284, scale: 0.45, collide: false }),
  at('coast_kelp_dead', 69, 189, { yaw: 312, scale: 0.45, collide: false }),
  at('coast_barnacles', 86, 172, { collide: false }),
  at('coast_barnacles', 52, 170, { collide: false }),
  at('coast_barnacles', 78, 188.5, { collide: false }),
  at('coast_palm_a', 54, 160, { yaw: 80 }),
  at('coast_palm_c', 57, 162, { yaw: 260 }),
  at('coast_palm_b', 80, 154, { yaw: 20 }),
  at('coast_fern', 55.5, 163, { collide: false }),
  // the fight floor between the stern and the camp
  ...litter(68, 176, 8, 5, 55, 14),

  // --- the Sea Cave (x 75..150, z 75..110): stone teeth and black shingle; the hoard's lure, and those who came for it ---
  // the north-west formation
  at('coast_cave_pillar', 86, 80),
  at('coast_cave_spike_a', 83, 83.5),
  at('coast_cave_spike_c', 89.5, 78, { yaw: 160 }),
  at('coast_cave_spike_b', 88.5, 83, { collide: false }),
  at('coast_cave_spike_c', 92.5, 84.5, { yaw: 60 }),
  ...rocks(80, 79, 90),
  at('coast_barnacles', 91, 82, { collide: false }),
  // the north-east formation
  at('coast_cave_pillar', 140, 80, { yaw: 120 }),
  at('coast_cave_spike_a', 144.5, 83, { yaw: 200 }),
  at('coast_cave_spike_c', 136.5, 78, { yaw: 40 }),
  at('coast_cave_spike_b', 143, 77.5, { yaw: 90, collide: false }),
  ...rocks(146, 79.5, 0),
  at('coast_basalt_a', 134, 83.5, { yaw: 250 }),
  at('coast_skull', 147, 85.5, { yaw: 20, collide: false }),
  // the shrine (north centre): a chest set out in the open with candles round it; the man who knelt to it is still kneeling
  at('coast_chest_b', 112.5, 80, { yaw: 180 }),
  at('coast_treasure', 113.3, 79.3, { yaw: 153, scale: 0.8, collide: false }),
  at('coast_treasure', 111.6, 79.4, { yaw: 20, collide: false }),
  at('coast_candles', 111, 81.6, { collide: false }),
  at('coast_candles', 114.2, 81.5, { collide: false }),
  at('coast_candles', 110.4, 78.6, { collide: false }),
  at('coast_candles', 114.8, 78.4, { collide: false }),
  at('coast_candles', 112.5, 83, { collide: false }),
  at('coast_candles', 109.5, 80.5, { collide: false }),
  at('coast_skull', 111.8, 82.4, { yaw: 60, collide: false }),
  at('coast_skull', 113.6, 77.6, { yaw: 200, collide: false }),
  at('coast_cave_spike_a', 108, 78.5, { yaw: 20 }),
  at('coast_cave_spike_a', 117.5, 79, { yaw: 80 }),
  at('coast_cave_spike_b', 110, 83.2, { collide: false }),
  at('coast_skeleton', 115.5, 82.5, { yaw: 40, collide: false }),
  at('coast_bone_pile', 117, 82, { yaw: 30, collide: false }),
  // the looters' graves (south-west): three coffins, a board, candles somebody keeps lit
  at('coast_coffin', 90, 105, { yaw: 30 }),
  at('coast_coffin', 94, 106.5, { yaw: 20 }),
  at('coast_coffin', 87, 107.5, { yaw: 40 }),
  at('coast_sign', 92, 102.5, { yaw: 180 }),
  at('coast_lantern', 95.5, 104, { collide: false }),
  at('coast_candles', 91.4, 103.4, { collide: false }),
  at('coast_candles', 93, 108.4, { collide: false }),
  at('coast_candles', 96.6, 105.2, { collide: false }),
  at('coast_skull', 92.5, 104, { yaw: 60, collide: false }),
  at('coast_skull', 95.8, 107.6, { yaw: 200, collide: false }),
  ...bones(97.5, 103.5, 320),
  at('coast_cave_spike_c', 86, 103, { yaw: 160 }),
  at('coast_cave_spike_c', 99.5, 108.5, { yaw: 220 }),
  at('coast_ropes', 89.3, 102.5, { collide: false }),
  ...chest(88.5, 99.5, 200, true),
  // the drowned (south-east, short of the way in): the boat that got in and never got out
  at('coast_wreck_rowboat', 124, 105, { yaw: 100, collide: false }),
  ...bones(121, 102.5, 150),
  ...wreckage(125, 103, 4, 3, 63, 7),
  at('coast_kelp_dead', 128, 108, { yaw: 164, scale: 0.45, collide: false }),
  at('coast_coral_a', 120, 108, { yaw: 60, collide: false }),
  at('coast_stepping_stone', 127.5, 100.5, { yaw: 60, collide: false }),
  at('coast_barnacles', 130, 104, { collide: false }),
  ...chest(131, 107.5, 150),
  at('coast_cave_spike_c', 118.5, 106, { yaw: 40 }),
  // the pool west, south of the gate
  ...tidepool(80.5, 104.5, 0),
  at('coast_kelp_dead', 78, 100, { yaw: 26, scale: 0.45, collide: false }),
  // the battery (COAST_STAGES CAVE_GUNS): four guns in an arc across the cave inside the west gate, every one laid on it;
  // shot racked beside each, the powder stacked behind the line, the match-tubs between the pairs
  at('coast_cannon', 99, 84, { yaw: 110 }),
  at('coast_cannonballs', 99.6, 82.2, { collide: false }),
  at('coast_cannon', 101, 89.5, { yaw: 97 }),
  at('coast_cannonballs', 102, 87.6, { collide: false }),
  at('coast_cannon', 101, 95.5, { yaw: 83 }),
  at('coast_cannonballs', 102, 97.4, { collide: false }),
  at('coast_cannon', 99, 101, { yaw: 70 }),
  at('coast_cannonballs', 99.6, 102.8, { collide: false }),
  at('coast_barrel', 107.5, 84.5, { yaw: 20 }),
  at('coast_barrel', 108.6, 85.4, { yaw: 140 }),
  at('coast_crate', 108, 100.5, { yaw: 35 }),
  at('coast_barrel_b', 109.2, 99.4, { yaw: 300 }),
  at('coast_sack', 107.2, 90.2, { yaw: 60, collide: false }),
  at('coast_sack', 107.6, 95, { yaw: 220, collide: false }),
  // the gunners' fires, lit behind the battery and down the cave: the only light in here (builder FLAMES joins them to the torch pool)
  at('coast_campfire', 96, 81.5, { collide: false }),
  at('coast_campfire', 113, 79.5, { collide: false }),
  at('coast_campfire', 130, 83.5, { collide: false }),
  at('coast_campfire', 110.5, 92.5, { collide: false }),
  at('coast_campfire', 134, 96, { collide: false }),
  at('coast_campfire', 116, 101, { collide: false }),
  at('coast_campfire', 84, 96, { collide: false }),
  at('coast_barrel_b', 97.2, 80.2, { yaw: 30 }),
  at('coast_stool', 94.8, 82.6, { yaw: 120 }),
  at('coast_stool', 131.4, 84.8, { yaw: 230 }),
  // the cave floor: the fight is fought on shell and bone between the formations
  ...litter(112, 94, 14, 6, 65, 18),
  at('coast_bone_pile', 104, 92, { yaw: 120, collide: false }),
  at('coast_bone_pile', 123, 90.5, { yaw: 300, collide: false }),
  at('coast_cave_spike_b', 112, 86, { collide: false }),
  at('coast_cave_spike_b', 126, 97, { collide: false }),

  // --- the Hoard (x 160..195, z 75..110): across the rope bridge, the smugglers' takings heaped under the rock -------
  // the heap (north-east, in full view from the door): a mound of it, the piles packed shoulder to shoulder,
  // the chests shoved up against the mound, candles round the whole
  ...heap(187, 83),
  // the guard (centre): a gun laid on the bridge door, its gunner long dead beside his cage
  at('coast_cannon', 175, 100, { yaw: 90 }),
  at('coast_cannonballs', 176.5, 101.5, { collide: false }),
  at('coast_cage', 171, 104, { yaw: 180 }),
  at('coast_skeleton_b', 171, 103, { yaw: 20, collide: false }),
  at('coast_candles', 169.5, 106.5, { collide: false }),
  at('coast_skull', 174, 106, { yaw: 300, collide: false }),
  at('coast_lamp_b', 168.5, 108.5),
  // the smuggler king's seat, set to look over his heap; what was left of him in it
  at('coast_throne', 178.5, 92, { yaw: 45 }),
  at('coast_skeleton', 178.9, 91.6, { yaw: 45, lift: 0.4, collide: false }),
  at('coast_candles', 177.2, 93.4, { collide: false }),
  at('coast_candles', 179.9, 90.7, { collide: false }),
  at('coast_cage', 176.5, 93, { yaw: 45 }),
  at('coast_treasure', 180.2, 90.4, { yaw: 50, collide: false }),
  at('coast_lamp', 180.5, 94.5, { yaw: 45 }),
  ...litter(172, 88, 6, 6, 75, 6),
  // the rock (south-east), a stray pile at its foot
  at('coast_cave_spike_c', 190, 102),
  at('coast_cave_spike_a', 187, 106, { yaw: 60 }),
  at('coast_cave_spike_b', 192.5, 99.5, { collide: false }),
  ...rocks(186, 100.5, 30),
  at('coast_barnacles', 192, 108, { collide: false }),
  at('coast_treasure', 189, 108.5, { yaw: 40, collide: false }),
  at('coast_treasure', 190.2, 109.3, { yaw: 44, scale: 0.8, collide: false }),
  at('coast_candles', 186.5, 104.5, { collide: false }),
  // the one who crawled for the door (north-west), and the coins he dropped on the way from the heap
  ...rocks(164, 79, 0),
  ...bones(166.5, 84, 20),
  at('coast_treasure', 169, 91.5, { yaw: 20, scale: 0.8, collide: false }),
  at('coast_treasure', 173, 90, { yaw: 140, scale: 0.8, collide: false }),
  at('coast_treasure', 177, 88.5, { yaw: 260, scale: 0.8, collide: false }),

  // --- the Boneyard (x 160..195, z 10..45): the smugglers' graveyard of ships on black shingle; what they stripped, whom they buried ---
  // the hull (north-west), and the salvage pulled off her and off the others, laid out to the east
  at('coast_wreck_chunk', 170, 18, { yaw: 70, lift: -1 }),
  at('coast_cannon', 186, 15, { yaw: 110, lift: -0.3 }),
  at('coast_cannon', 189.5, 19.5, { yaw: 110, lift: -0.3 }),
  at('coast_cannon', 184, 21, { yaw: 350, lift: -0.3 }),
  at('coast_cannonballs', 187.5, 17.5, { collide: false }),
  at('coast_cannonballs', 191.5, 22, { collide: false }),
  at('coast_swivel_gun', 192, 14, { yaw: 300 }),
  at('coast_anchor', 192.5, 25, { yaw: 240 }),
  at('coast_anchor', 183, 25.5, { yaw: 80 }),
  at('coast_helm', 187, 24, { yaw: 120 }),
  at('coast_capstan', 190, 11.5),
  at('coast_ropes', 185, 18.5, { collide: false }),
  at('coast_ropes', 191, 24.5, { collide: false }),
  ...wreckage(188, 20, 5, 6, 81, 8),
  // the graves (west): boards for markers, a skull on each; one they never got round to
  at('coast_sign', 163, 33, { yaw: 180 }),
  at('coast_sign', 166, 34, { yaw: 170 }),
  at('coast_sign', 169, 33.5, { yaw: 190 }),
  at('coast_sign', 164, 37.5, { yaw: 185 }),
  at('coast_flag_b', 167.5, 37, { yaw: 20 }),
  at('coast_banner', 167.5, 37, { yaw: 20, scale: 0.55, lift: 0.7, collide: false }),
  at('coast_skull', 163, 32.2, { collide: false }),
  at('coast_skull', 166, 33.2, { yaw: 20, collide: false }),
  at('coast_skull', 169, 32.7, { yaw: 340, collide: false }),
  at('coast_skull', 164, 36.7, { yaw: 10, collide: false }),
  at('coast_candles', 164.5, 31.5, { collide: false }),
  at('coast_candles', 167.5, 32.2, { collide: false }),
  at('coast_candles', 163.5, 36.2, { collide: false }),
  at('coast_bone_pile', 161.5, 36.5, { yaw: 300, collide: false }),
  at('coast_skeleton_b', 170.5, 30, { yaw: 240, collide: false }),
  at('coast_wood_shard', 165.5, 30, { yaw: 10, collide: false }),
  at('coast_wood_shard', 168, 36, { yaw: 250, collide: false }),
  ...chest(170.5, 40.5, 180, true),
  // the salvagers' own chest, behind the hull, and the salvager
  at('coast_chest', 178, 31, { yaw: 160 }),
  at('coast_treasure', 179.2, 30.2, { collide: false }),
  at('coast_treasure', 177, 30.4, { yaw: 177, scale: 0.8, collide: false }),
  at('coast_treasure', 179.8, 31.9, { yaw: 351, scale: 0.8, collide: false }),
  at('coast_skeleton', 176.5, 32.5, { yaw: 20, collide: false }),
  at('coast_lamp_b', 181, 29),
  at('coast_plank', 176, 28.5, { yaw: 35, collide: false }),
  // the rock (south-east corner) and the boat that fetched the salvage
  ...rocks(190.5, 31.5, 40),
  at('coast_wreck_rowboat', 186, 30, { yaw: 160, collide: false }),
  at('coast_kelp_dead', 193.5, 35, { yaw: 344, scale: 0.45, collide: false }),
  // by the way in, and the rims
  at('coast_cage', 191, 41.5, { yaw: 270 }),
  at('coast_skeleton_b', 190, 40.5, { yaw: 70, collide: false }),
  at('coast_candles', 192.5, 43, { collide: false }),
  at('coast_coral_b', 194, 44, { yaw: 90, collide: false }),
  ...tidepool(165, 42.5, 0),
  at('coast_buoy', 188, 11.5, { collide: false }),
  at('coast_kelp_dead', 193.5, 19, { yaw: 168, scale: 0.45, collide: false }),
  at('coast_barnacles', 161, 28, { collide: false }),
  ...litter(178, 24, 6, 5, 85, 10),
  at('coast_coral_a', 161.5, 11.5, { collide: false }),

  // --- the Smugglers' Dock (x 5..50, z 65..110): a working dock; the store, the captain's table, the catch, the cages ---
  // the store (north-west): the shed open to the south, and what would not fit in it
  at('coast_shed', 12, 71),
  ...cargo(16.5, 72.5, 91, 8),
  ...cargo(8.5, 76, 95, 4),
  at('coast_net', 7.25, 80, { side: 'w', collide: false }),
  at('coast_lamp_b', 7.25, 67.5),
  at('coast_shed', 20, 69.5, { yaw: 330 }),
  at('coast_plank', 22.5, 72, { yaw: 60, collide: false }),
  at('coast_junk', 23.5, 70, { yaw: 100, collide: false }),
  at('coast_palm_a', 8, 86, { yaw: 40 }),
  at('coast_palm_c', 10.5, 88.5, { yaw: 220 }),
  at('coast_palm_b', 36, 73, { yaw: 300 }),
  at('coast_fern', 9.5, 84.5, { collide: false }),
  at('coast_shrub', 37.5, 74.5, { collide: false }),
  // the boardwalk laid over the wet rock, from the store down to the catch
  at('coast_pier', 18, 80, { yaw: 60, collide: false }),
  at('coast_pier', 24.5, 83.5, { yaw: 60, collide: false }),
  at('coast_pier', 33, 92, { yaw: 40, collide: false }),
  at('coast_pier', 38.5, 97, { yaw: 40, collide: false }),
  at('coast_dock_damaged', 33.5, 86, { yaw: 50, collide: false }),
  at('coast_pier_short', 42, 100.5, { yaw: 30, collide: false }),
  ...litter(27, 98, 10, 6, 96, 12),
  at('coast_ropes', 14, 76, { collide: false }),
  // the captain's table (centre) in the open, his chart on it, the strongbox at his feet; the stores under the awning behind
  at('coast_table', 29, 88),
  at('coast_map', 29, 88, { yaw: 15, lift: 0.9, collide: false }),
  at('coast_lantern', 29.4, 88.4, { lift: 0.9, collide: false }),
  at('coast_stool', 27.3, 89.6, { yaw: 20 }),
  at('coast_stool', 30.7, 86.4, { yaw: 200 }),
  at('coast_bench', 29, 90.6),
  at('coast_chest', 25, 85.5, { yaw: 160 }),
  at('coast_treasure', 25.6, 85, { yaw: 281, scale: 0.8, collide: false }),
  at('coast_sack', 24.3, 86.7, { yaw: 60, collide: false }),
  at('coast_awning', 29, 82),
  ...cargo(29, 82, 92, 5),
  at('coast_barrel', 33.5, 90.5),
  at('coast_barrel_b', 34.6, 91.4),
  at('coast_junk', 36, 84, { yaw: 220, collide: false }),
  // the catch (south-east): the crane, the fish hung from it, the salt barrels, the nets
  at('coast_fish_crane', 46.25, 104, { yaw: 270 }),
  at('coast_fish_hanging', 44.25, 104, { collide: false }),
  ...cargo(45, 100.5, 93, 5),
  at('coast_net', 47.75, 108, { side: 'e', collide: false }),
  at('coast_junk', 42, 107, { yaw: 40, collide: false }),
  at('coast_bench', 41, 101.5),
  at('coast_buoy', 38, 106, { collide: false }),
  at('coast_ropes', 44, 102.5, { collide: false }),
  at('coast_ladder', 47.75, 99.5, { yaw: 270, side: 'e' }),
  // north of the way in: the bell, the colours, more cargo waiting
  at('coast_bell', 46, 70),
  at('coast_flag', 42, 68),
  ...cargo(44, 78, 94, 6),
  at('coast_plank', 40, 75, { yaw: 25, collide: false }),
  at('coast_barrel_broken', 46.5, 82, { yaw: 20, collide: false }),
  at('coast_lamp_b', 47.75, 84.5),
  // the cages (south-west): two for people, two for birds, the guard's stool between
  at('coast_prisoner_cage', 10, 103, { yaw: 90 }),
  at('coast_skeleton', 10, 103, { yaw: 150, collide: false }),
  at('coast_prisoner_cage', 10, 106.5, { yaw: 90 }),
  at('coast_cage', 13, 101, { yaw: 90 }),
  at('coast_cage', 13.2, 108.5, { yaw: 160 }),
  at('coast_stool', 14.5, 104.5, { yaw: 110 }),
  ...chest(17.5, 108.5, 0, true),
  at('coast_lantern', 15.2, 104.2, { collide: false }),
  at('coast_bone_pile', 7.5, 99.5, { yaw: 300, collide: false }),
  at('coast_skull', 12.2, 99.5, { yaw: 60, collide: false }),
  at('coast_barrel_b', 8, 109),
  at('coast_lamp_b', 7.25, 107.75),
  // the rails: lamps by the gate, the south rail
  at('coast_lamp_b', 20, 67.5),
  at('coast_lamp_b', 36, 67.5),
  at('coast_junk', 28, 106, { yaw: 130, collide: false }),
  at('coast_plank', 23, 104, { yaw: 25, collide: false }),
  at('coast_lamp_b', 32, 108.5),

  // --- the Shelf (x 5..75, z 15..45): a shoal of sand the tide half covers; the flagship's leavings in one long tide line ---
  // the tide line, south-west to north-east, and the one gun that came off her
  at('coast_plank', 14, 23, { yaw: 35, collide: false }),
  at('coast_barrel_broken', 16, 23.5, { yaw: 130, collide: false }),
  at('coast_kelp_dead', 19, 23.5, { yaw: 241, scale: 0.45, collide: false }),
  ...wreckage(24, 26, 6, 2, 101, 8),
  at('coast_crate_b', 24.5, 26, { yaw: 50 }),
  at('coast_barrel', 29.5, 28),
  at('coast_barrel_b', 30.6, 27.2),
  at('coast_kelp_dead', 32, 29, { yaw: 63, scale: 0.45, collide: false }),
  ...bones(33, 31.5, 300),
  at('coast_wreck_rowboat', 35, 30.5, { yaw: 70, collide: false }),
  at('coast_cannon', 37, 28, { yaw: 250 }),
  at('coast_cannonballs', 38.5, 26.5, { collide: false }),
  ...wreckage(47, 35.5, 6, 2, 102, 8),
  at('coast_sack', 49, 36.5, { yaw: 60, collide: false }),
  at('coast_kelp_dead', 54, 38.5, { yaw: 261, scale: 0.45, collide: false }),
  at('coast_crate', 56.5, 39.5, { yaw: 20 }),
  at('coast_barnacles', 61.5, 41.5, { collide: false }),
  at('coast_chest', 58, 42.5, { yaw: 250 }),
  at('coast_treasure', 58.8, 41.8, { yaw: 226, scale: 0.8, collide: false }),
  // the rocks at the west end
  ...rocks(10, 40, 30),
  at('coast_cave_spike_c', 14, 38.5),
  at('coast_basalt_a', 7.5, 35, { yaw: 120 }),
  at('coast_shrub', 8, 31, { collide: false }),
  at('coast_coral_a', 14.5, 43, { collide: false }),
  at('coast_buoy', 16, 38, { collide: false }),
  ...chest(10.5, 43.5, 30, true),
  ...chest(66.5, 42.5, 300),
  ...rocks(10, 18, 200),
  // the rocks at the east end, north of the gate
  ...rocks(67, 18.5, 120),
  at('coast_anchor', 63, 17.5, { yaw: 30 }),
  at('coast_coral_b', 60, 17, { yaw: 30, collide: false }),
  at('coast_shrub', 73, 43, { collide: false }),
  // the pools along the north edge
  ...tidepool(46, 19, 60),
  at('coast_barnacles', 42, 21, { collide: false }),
  at('coast_ground_cover', 52, 17.5, { yaw: 80, collide: false }),
  at('coast_buoy', 56, 43.5, { collide: false }),
  at('coast_palm_a', 30, 17.5, { yaw: 100 }),
  at('coast_palm_c', 32.5, 19, { yaw: 280 }),
  at('coast_palm_b', 56, 16.5, { yaw: 10 }),
  at('coast_fern', 31.5, 20, { collide: false }),
  // the sand between the tide line and the rocks: the fight floor
  ...litter(30, 36, 10, 5, 105, 12),
  ...litter(55, 25, 9, 5, 106, 10),
  // --- the Wreck (x 90..145, z 10..30): the flagship aground on the shelf, her deck the Admiral's last quarterdeck --
  // Masts fore and aft, scaled with the hull, their yards across the ship; nobody is blocked by a mast.
  // Tagged with the colours and the crow's nest so src/coastSet.ts can rock them with the hull.
  { id: 'coast_ship_m_mast', ...m(106.2, 20), yaw: 270, scale: SHIP_SCALE, lift: DECK, collide: false, tag: 'ship_sway_0' },
  { id: 'coast_ship_m_mast', ...m(128.8, 20), yaw: 270, scale: SHIP_SCALE, lift: DECK, collide: false, tag: 'ship_sway_1' },
  { id: 'coast_crows_nest', ...m(106.2, 20), yaw: 0, scale: 1.6, lift: DECK + 22.9 * SHIP_SCALE * 0.72, collide: false, tag: 'ship_sway_2' },
  // Her colours at the mastheads, waving (rigged banners, scripts/rig-flag.py): the Admiral's own on the main, the black on the mizzen.
  { id: 'coast_banner_b', ...m(106.2, 20), yaw: 0, scale: 1.6, lift: DECK + 22.9 * SHIP_SCALE - 5.0, collide: false, tag: 'ship_sway_5' },
  { id: 'coast_banner', ...m(128.8, 20), yaw: 0, scale: 1.3, lift: DECK + 22.9 * SHIP_SCALE - 4.2, collide: false, tag: 'ship_sway_6' },
  // Her stern guns, laid down her own deck (COAST_STAGES WRECK_GUNS): Blackbeard's answer to boarders.
  { id: 'coast_cannon', ...m(139.5, 12.5), yaw: 90 },
  { id: 'coast_cannon', ...m(139.5, 27.5), yaw: 90 },
  // Her guns along both rails, run out to sea.
  { id: 'coast_cannon', ...m(99, 12), yaw: 0 },
  { id: 'coast_cannon', ...m(108, 12), yaw: 0 },
  { id: 'coast_cannon', ...m(121, 12), yaw: 0 },
  { id: 'coast_cannon', ...m(136, 12), yaw: 0 },
  { id: 'coast_cannon', ...m(99, 28), yaw: 180 },
  { id: 'coast_cannon', ...m(108, 28), yaw: 180 },
  { id: 'coast_cannon', ...m(121, 28), yaw: 180 },
  { id: 'coast_cannon', ...m(136, 28), yaw: 180 },
  { id: 'coast_cannonballs', ...m(102, 11.5), collide: false },
  { id: 'coast_cannonballs', ...m(128, 28.5), collide: false },
  { id: 'coast_cannonballs', ...m(114.5, 28.5), collide: false },
  { id: 'coast_swivel_gun', ...m(142.75, 14), yaw: 90 },
  { id: 'coast_swivel_gun', ...m(142.75, 26), yaw: 90 },
  // The stern: the helm, the Admiral's chair, the colours, his takings.
  { id: 'coast_helm', ...m(141.5, 20), yaw: 90 },
  { id: 'coast_throne', ...m(143.1, 18.5), yaw: 270 },
  { id: 'coast_flag_b', ...m(142.75, 12), yaw: 0, tag: 'ship_sway_3' },
  { id: 'coast_flag_b', ...m(142.75, 28), yaw: 0, tag: 'ship_sway_4' },
  { id: 'coast_banner', ...m(142.75, 12), yaw: 0, scale: 0.55, lift: 0.7, collide: false, tag: 'ship_sway_7' },
  { id: 'coast_banner', ...m(142.75, 28), yaw: 0, scale: 0.55, lift: 0.7, collide: false, tag: 'ship_sway_8' },
  { id: 'coast_treasure', ...m(137.25, 15.25), yaw: 30, collide: false },
  { id: 'coast_coins', ...m(135.5, 24), collide: false },
  { id: 'coast_chest', ...m(134, 12), yaw: 150 },
  { id: 'coast_capstan', ...m(119.75, 20), yaw: 0 },
  // What the grounding did to her.
  { id: 'coast_barrel_broken', ...m(101, 24), yaw: 130, collide: false },
  { id: 'coast_barrel_broken', ...m(127.75, 15.25), yaw: 20, collide: false },
  { id: 'coast_barrel_b', ...m(116.75, 12), yaw: 0 },
  { id: 'coast_barrel_b', ...m(119, 12.75), yaw: 0 },
  { id: 'coast_barrel', ...m(104, 12.5), yaw: 0 },
  { id: 'coast_crate_b', ...m(126.25, 27.75), yaw: 50 },
  { id: 'coast_crate_b', ...m(100, 25), yaw: 70 },
  { id: 'coast_crate', ...m(93.25, 19.25), yaw: 20 },
  { id: 'coast_wood_shard', ...m(108.75, 16.75), yaw: 10, collide: false },
  { id: 'coast_wood_shard', ...m(123, 23.25), yaw: 120, collide: false },
  { id: 'coast_wood_shard', ...m(99.5, 14), yaw: 250, collide: false },
  { id: 'coast_wood_shard', ...m(132.5, 26), yaw: 70, collide: false },
  { id: 'coast_plank', ...m(113.5, 24.75), yaw: 35, collide: false },
  { id: 'coast_plank', ...m(127.75, 20.75), yaw: 160, collide: false },
  { id: 'coast_plank', ...m(94.75, 16), yaw: 100, collide: false },
  { id: 'coast_plank', ...m(107, 13.5), yaw: 20, collide: false },
  { id: 'coast_ropes', ...m(105.75, 26), yaw: 0, collide: false },
  { id: 'coast_ropes', ...m(134, 18), yaw: 0, collide: false },
  { id: 'coast_ropes', ...m(122, 27), yaw: 0, collide: false },
  { id: 'coast_skeleton', ...m(115.25, 16), yaw: 20, collide: false },
  { id: 'coast_skeleton_b', ...m(136, 25.5), yaw: 240, collide: false },
  { id: 'coast_bone_pile', ...m(129.25, 24), yaw: 300, collide: false },
  { id: 'coast_sack', ...m(121.5, 12.75), yaw: 90, collide: false },
  { id: 'coast_net', ...m(105.75, 28), yaw: 0, side: 's', collide: false },
  { id: 'coast_barnacles', ...m(99.5, 18), collide: false },
  { id: 'coast_kelp_dead', ...m(93.25, 26.75), yaw: 0, collide: false },
  { id: 'coast_lantern', ...m(119.75, 20), yaw: 0, lift: 1.2, collide: false }
]

export function coastDungeon(torchEvery = 1): Dungeon {
  return authoredDungeon({ size: SIZE, seed: 8088, rooms: ROOMS, doorways: DOORWAYS, open: OPEN, furniture: FURNITURE, links: LINKS, hung: new Set() }, torchEvery)
}

/** Kit ids the Coast's furniture and bridges use, for the preloader. */
export function coastFurnitureIds(): KitId[] {
  return [...new Set([...FURNITURE.map((f) => f.id as KitId), BRIDGE, ...DOCK_RAIL])]
}
