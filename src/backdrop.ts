import {
  ColliderLayer,
  EasingFunction,
  engine,
  Entity,
  GltfContainer,
  Material,
  MaterialTransparencyMode,
  MeshRenderer,
  TextureWrapMode,
  Transform,
  Tween,
  TweenLoop,
  TweenSequence
} from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import alpine from './backdrop/alpine.json'
import { onDungeonLoaded } from './dungeon'
import { YARD_ROOM_BOXES } from './dungeon/barrowYard'
import { ISLE_ROOM_BOXES } from './dungeon/isle'
import { COAST_ROOM_BOXES, SHIP_SCALE } from './dungeon/coast'
import { floorLift, PLOT, SCENE_SIZE } from './dungeon/config'
import { BOG_TEXTURES, CRYPT_TEXTURES, FLOOR_TEXTURE, KIT, KitId } from './dungeon/kit'
import { CRITTER_ASSETS } from './coastCritters'
import { COAST_VOICE_ASSETS } from './coastSet'
import { buildSea, clearSea, SEA_ASSETS, SeaRock } from './sea'

/**
 * The world outside the hall: Synty's Alpine Mountain biome (scripts/export-alpine.py)
 * laid out in the unused band of the plot around the 60 m hall grid, which sits at
 * 18..78 on both axes. Sheer cliffs press against the short west and south margins,
 * pines and rock spill along the walls, and the wide north and east bands run out
 * through forest to snow peaks at the plot's edge. Nothing here has a collider:
 * the hall walls keep heroes in, and the backdrop is only ever seen over them.
 *
 * It only exists while the hall is loaded; dungeons stay in their black void,
 * except the Frozen Pass (src/dungeon/pass.ts), which is cut through these same
 * mountains: PASS_LAYOUT fills the plot's room-free pockets around its gorge, and
 * Bogmaw (src/dungeon/bogmaw.ts), whose swamp is drawn from its own kit
 * (BOG_LAYOUT: mud cliffs, marsh trees and low hills from the Goblin War Camp),
 * and the Crypt (src/dungeon/crypt.ts), whose hill is drawn from the Dark
 * Fantasy kit (CRYPT_LAYOUT: cliffs, barrows, dead trees, the old mausoleums).
 */

type PieceId = keyof typeof alpine.pieces

interface Piece {
  src: string
  size: number[]
  tris: number
}

interface Put<Id extends string = PieceId> {
  id: Id
  x: number
  z: number
  /** Degrees about Y. */
  yaw?: number
  /** Uniform, or [x, y, z]: the mountains are low and wide as authored and want stretching up. */
  s: number | [number, number, number]
  /** Metres to bury the base (hides a mountain's skirt in the ground). */
  sink?: number
  /** A handle other modules look the piece up by (backdropEntity): the Coast's hull, which src/coastSet.ts rocks. */
  tag?: string
  /** Afloat: rolls `roll` degrees either way and pitches `pitch` over `seconds` and back, an engine tween the scene never touches again (the Coast's buoys and the boats adrift). */
  sway?: { roll: number; pitch: number; seconds: number }
}

const tagged = new Map<string, Entity>()

/** A placed backdrop piece by its tag, while the backdrop stands. */
export function backdropEntity(tag: string): Entity | undefined {
  return tagged.get(tag)
}

/**
 * A continuous, collider-free row on all four parcel edges. The repeated
 * pieces overlap slightly so native and cinematic cameras cannot find a slit
 * through to neighbouring LAND. Models remain wholly inside the 160 m scene.
 */
function perimeterRow<Id extends string>(
  ids: readonly Id[],
  options: {
    inset: number
    margin: number
    spacing: number
    scale: number | [number, number, number]
    sink?: number
    stagger?: number
  }
): Put<Id>[] {
  const usable = SCENE_SIZE - options.margin * 2
  const segments = Math.max(1, Math.ceil(usable / options.spacing))
  const step = usable / segments
  const out: Put<Id>[] = []
  for (let i = 0; i <= segments; i++) {
    const along = options.margin + step * i
    const id = ids[i % ids.length]
    const stagger = i % 2 ? options.stagger ?? 0 : 0
    out.push(
      { id, x: along, z: options.inset + stagger, yaw: 0, s: options.scale, sink: options.sink },
      { id, x: along, z: SCENE_SIZE - options.inset - stagger, yaw: 180, s: options.scale, sink: options.sink },
      { id, x: options.inset + stagger, z: along, yaw: 90, s: options.scale, sink: options.sink },
      { id, x: SCENE_SIZE - options.inset - stagger, z: along, yaw: 270, s: options.scale, sink: options.sink }
    )
  }
  return out
}

/** Dark forest first, broken crags behind it: the Dark Fortress's scenery box. */
const FORTRESS_BORDER: Put[] = [
  ...perimeterRow(['trees_01', 'trees_02'] as const, {
    inset: 2.6, margin: 14, spacing: 23, scale: [1.05, 1.1, 0.3], stagger: 0.2
  }),
  ...perimeterRow(['cliff_07', 'cliff_02', 'cliff_05'] as const, {
    inset: 3, margin: 18, spacing: 37, scale: [1.05, 1.55, 0.24], sink: 1.5, stagger: 0.3
  })
]

/** The Pass already has vistas; these overlapping rows close their gaps. */
const PASS_BORDER: Put[] = [
  ...perimeterRow(['trees_01', 'trees_02'] as const, {
    inset: 4.5, margin: 14, spacing: 23, scale: [1.05, 1.15, 0.65], stagger: 1
  }),
  ...perimeterRow(['cliff_01', 'cliff_07', 'cliff_02'] as const, {
    inset: 10, margin: 18, spacing: 34, scale: [1.0, 1.8, 0.68], sink: 1.5, stagger: 1
  })
]

/** Broad swamp hills make the outer mass; trees break up its silhouette. */
const BOG_BORDER: Put<KitId>[] = [
  ...perimeterRow(['bog_mountain', 'bog_hill'] as const, {
    inset: 7, margin: 18, spacing: 29, scale: [0.9, 3.1, 0.32], sink: 0.8, stagger: 1.2
  }),
  ...perimeterRow(['bog_tree', 'bog_tree_b', 'bog_tree_c', 'bog_tree_d'] as const, {
    inset: 12, margin: 12, spacing: 13, scale: 1.25, stagger: 2
  })
]

/** Crypt cliffs are narrow enough to form a convincing high, broken escarpment. */
const CRYPT_BORDER: Put<KitId>[] = [
  ...perimeterRow(['crypt_cliff'] as const, {
    inset: 5, margin: 10, spacing: 17, scale: [1.95, 1.12, 0.72], sink: 1.2, stagger: 0.8
  }),
  ...perimeterRow(['crypt_tree_b', 'crypt_tree_c', 'crypt_tree_a'] as const, {
    inset: 11, margin: 9, spacing: 12, scale: 1.3, stagger: 2
  })
]

/** The Rising's 3x Demon needs a taller arena bowl than the normal Crypt. */
const RISING_BORDER: Put<KitId>[] = [
  ...perimeterRow(['crypt_cliff'] as const, {
    inset: 5, margin: 10, spacing: 17, scale: [1.95, 1.48, 0.72], sink: 1.2, stagger: 0.8
  }),
  ...perimeterRow(['crypt_tree_c', 'crypt_tree_b'] as const, {
    inset: 11, margin: 9, spacing: 11, scale: 1.55, stagger: 2.5
  }),
  { id: 'crypt_mausoleum_a', x: 22, z: 22, yaw: 45, s: 1.35 },
  { id: 'crypt_mausoleum_b', x: 138, z: 22, yaw: 315, s: 1.35 },
  { id: 'crypt_mausoleum_b', x: 22, z: 138, yaw: 135, s: 1.35 },
  { id: 'crypt_mausoleum_a', x: 138, z: 138, yaw: 225, s: 1.35 }
]

const SNOW_TEXTURE = 'models/backdrop/alpine/alpine_snow.png'
const SNOW_METRES_PER_TILE = 6
const MARSH_METRES_PER_TILE = 5
const GRAVE_METRES_PER_TILE = 4

/** Pieces must stay this far inside the plot or the Explorer culls them. */
const INNER = 1

const HALL_LAYOUT: Put[] = [
  // --- far peaks, north ------------------------------------------------------
  { id: 'mountain_01', x: 44, z: 132, s: [3.4, 8.5, 2.0], sink: 1.5 },
  { id: 'mountain_02', x: 118, z: 134, s: [3.9, 9.5, 2.1], sink: 1.5 },
  { id: 'mountain_03', x: 82, z: 116, s: [2.8, 6.5, 1.6], sink: 1 },
  { id: 'mountain_04', x: 14, z: 110, s: [3.2, 6, 2.6], sink: 1 },
  // --- far peaks, east -------------------------------------------------------
  { id: 'mountain_01', x: 134, z: 46, yaw: 180, s: [2.0, 8, 3.4], sink: 1.5 },
  { id: 'mountain_03', x: 112, z: 20, yaw: 180, s: [1.7, 5.5, 2.2], sink: 1 },
  { id: 'mountain_04', x: 100, z: 96, s: [2.6, 5, 2.6], sink: 1 },
  { id: 'mountain_03', x: 140, z: 100, yaw: 90, s: [1.9, 5, 1.9], sink: 1 },
  // --- west ridge: cliffs turned long-side north-south in the 17 m strip -----
  { id: 'cliff_01', x: 8.5, z: 30, yaw: 90, s: [1.6, 2.8, 1.4] },
  { id: 'cliff_02', x: 8.5, z: 62, yaw: 270, s: [1.4, 2.6, 1.05] },
  { id: 'cliff_07', x: 9, z: 92, yaw: 90, s: [1.2, 2.4, 1.0] },
  { id: 'cliff_05', x: 8.5, z: 8.5, s: [0.9, 2.2, 1.2] },
  // --- south ridge -----------------------------------------------------------
  { id: 'cliff_07', x: 32, z: 8.5, s: [1.5, 2.6, 1.0] },
  { id: 'cliff_05', x: 64, z: 8.5, yaw: 180, s: [1.7, 2.8, 1.3] },
  { id: 'cliff_02', x: 92, z: 9, s: [1.3, 2.5, 1.2] },
  // --- mid-ground crags past the north and east walls ------------------------
  { id: 'cliff_05', x: 30, z: 90, s: [2.0, 2.0, 1.6] },
  { id: 'cliff_01', x: 60, z: 88, yaw: 180, s: [1.6, 1.8, 1.4] },
  { id: 'cliff_02', x: 92, z: 60, yaw: 90, s: [1.4, 1.8, 1.6] },
  { id: 'cliff_07', x: 94, z: 28, yaw: 270, s: [1.1, 2.0, 1.2] },
  // --- forest mass (tree cards) in front of the peaks ------------------------
  { id: 'trees_01', x: 24, z: 104, s: 1.6 },
  { id: 'trees_02', x: 60, z: 103, s: 1.7 },
  { id: 'trees_01', x: 100, z: 105, s: 1.6 },
  { id: 'trees_02', x: 140, z: 106, s: 1.7 },
  { id: 'trees_01', x: 108, z: 70, yaw: 90, s: 1.6 },
  { id: 'trees_02', x: 110, z: 36, yaw: 90, s: 1.7 },
  { id: 'trees_02', x: 112, z: 16, yaw: 90, s: 1.5 },
  // --- pines along the walls ---------------------------------------------------
  { id: 'pine_01', x: 20, z: 84, yaw: 20, s: 1.4 },
  { id: 'pine_02', x: 26, z: 86, yaw: 140, s: 1.1 },
  { id: 'pine_01', x: 40, z: 83, yaw: 200, s: 1.3 },
  { id: 'pine_02', x: 47, z: 85, yaw: 70, s: 1.2 },
  { id: 'pine_01', x: 52, z: 82, yaw: 310, s: 1.5 },
  { id: 'pine_01', x: 70, z: 84, yaw: 95, s: 1.2 },
  { id: 'pine_02', x: 76, z: 86, yaw: 250, s: 1.3 },
  { id: 'pine_01', x: 84, z: 84, yaw: 160, s: 1.4 },
  { id: 'pine_dead', x: 36, z: 96, yaw: 40, s: 1.2 },
  { id: 'pine_01', x: 66, z: 95, yaw: 280, s: 1.6 },
  { id: 'pine_01', x: 12, z: 88, yaw: 10, s: 1.3 },
  { id: 'pine_01', x: 82, z: 20, yaw: 120, s: 1.3 },
  { id: 'pine_02', x: 84, z: 30, yaw: 330, s: 1.2 },
  { id: 'pine_01', x: 83, z: 44, yaw: 60, s: 1.5 },
  { id: 'pine_dead', x: 85, z: 52, yaw: 190, s: 1.3 },
  { id: 'pine_01', x: 82, z: 66, yaw: 240, s: 1.2 },
  { id: 'pine_01', x: 86, z: 74, yaw: 15, s: 1.4 },
  { id: 'pine_02', x: 96, z: 80, yaw: 100, s: 1.3 },
  { id: 'pine_01', x: 104, z: 86, yaw: 220, s: 1.5 },
  { id: 'pine_01', x: 100, z: 50, yaw: 80, s: 1.6 },
  { id: 'pine_01', x: 6, z: 20, yaw: 35, s: 1.2 },
  { id: 'pine_02', x: 12, z: 50, yaw: 170, s: 1.3 },
  { id: 'pine_01', x: 7, z: 72, yaw: 290, s: 1.1 },
  { id: 'pine_dead', x: 12, z: 12, yaw: 5, s: 1.1 },
  { id: 'pine_02', x: 24, z: 12, yaw: 130, s: 1.2 },
  { id: 'pine_01', x: 44, z: 6, yaw: 45, s: 1.2 },
  { id: 'pine_01', x: 58, z: 13, yaw: 260, s: 1.1 },
  { id: 'pine_dead', x: 78, z: 6, yaw: 90, s: 1.2 },
  // --- boulders and drifts at the foot of the walls ---------------------------
  { id: 'rock_rough_01', x: 84, z: 84, yaw: 30, s: 2 },
  { id: 'rock_01', x: 22, z: 82, yaw: 0, s: 1.8 },
  { id: 'rock_05', x: 60, z: 81, yaw: 60, s: 2.2 },
  { id: 'rock_rough_02', x: 82, z: 10, yaw: 0, s: 2 },
  { id: 'rock_01', x: 10, z: 60, yaw: 90, s: 1.5 },
  { id: 'rock_rough_01', x: 96, z: 100, yaw: 0, s: 2.5 },
  { id: 'rock_05', x: 4.5, z: 44, yaw: 0, s: 1.4 },
  { id: 'rock_rough_02', x: 30, z: 6.5, yaw: 90, s: 1.6 },
  { id: 'mound_01', x: 30, z: 82, s: 3 },
  { id: 'mound_03', x: 84, z: 60, s: 3.5 },
  { id: 'mound_01', x: 70, z: 82, s: 2.5 },
  { id: 'mound_03', x: 12, z: 30, s: 3 },
  { id: 'mound_01', x: 90, z: 16, s: 3 }
]

/**
 * Around the Frozen Pass. The gorge uses cells 1..14 of a 16 x 16 grid of 10 m
 * (see the plan in src/dungeon/pass.ts); what is free is the 10 m north strip
 * widening to 30 m east of x = 50, the 10 m west strip, the 20 m east strip, the
 * two 70 x 40 m blocks either side of the entrance in the south, and a
 * 50 x 30 m pocket in the middle (x 70..120, z 70..100) the path bends around.
 */
const PASS_LAYOUT: Put[] = [
  // --- far peaks: north band, the two southern blocks -------------------------
  { id: 'mountain_02', x: 110, z: 14.5, s: [3.6, 8, 1.15], sink: 1.5 },
  { id: 'mountain_03', x: 67, z: 15, s: [2.2, 6, 1.4], sink: 1 },
  { id: 'mountain_01', x: 34, z: 140, s: [2.4, 7.5, 1.5], sink: 1.5 },
  { id: 'mountain_01', x: 124, z: 140, yaw: 180, s: [2.6, 8, 1.5], sink: 1.5 },
  { id: 'mountain_04', x: 152, z: 40, s: [1.2, 5, 2.2], sink: 1 },
  // --- ridges in the strips: north-west, west, east ----------------------------
  { id: 'cliff_07', x: 26, z: 5.2, s: [1.6, 2.4, 0.6] },
  { id: 'cliff_05', x: 5, z: 24, yaw: 90, s: [1.6, 2.6, 0.75] },
  { id: 'cliff_05', x: 5, z: 50, yaw: 90, s: [1.6, 2.6, 0.75] },
  { id: 'cliff_02', x: 5.2, z: 84, yaw: 90, s: [1.3, 2.4, 0.6] },
  { id: 'cliff_01', x: 26, z: 110, s: [1.6, 2.6, 1.2] },
  { id: 'cliff_01', x: 151, z: 62, yaw: 90, s: [1.5, 2.8, 1.5] },
  { id: 'cliff_07', x: 150.5, z: 104, yaw: 270, s: [1.2, 2.6, 1.1] },
  // --- the crag in the middle pocket, forest before it --------------------------
  { id: 'cliff_05', x: 96, z: 85, s: [1.8, 2.2, 1.4] },
  { id: 'trees_02', x: 84, z: 75, s: 1.5 },
  { id: 'trees_01', x: 100, z: 94, s: 1.4 },
  { id: 'trees_02', x: 110, z: 26.5, s: 1.6 },
  { id: 'trees_02', x: 66, z: 27, s: 1.4 },
  // --- pines ---------------------------------------------------------------------
  { id: 'pine_01', x: 74, z: 78, yaw: 20, s: 1.3 },
  { id: 'pine_02', x: 78, z: 96, yaw: 140, s: 1.2 },
  { id: 'pine_01', x: 114, z: 74, yaw: 200, s: 1.4 },
  { id: 'pine_dead', x: 116, z: 96, yaw: 70, s: 1.2 },
  { id: 'pine_01', x: 86, z: 62, yaw: 310, s: 1.3 },
  { id: 'pine_02', x: 75, z: 66, yaw: 95, s: 1.1 },
  { id: 'pine_01', x: 14, z: 74, yaw: 250, s: 1.3 },
  { id: 'pine_dead', x: 15, z: 96, yaw: 160, s: 1.2 },
  { id: 'pine_01', x: 54, z: 12, yaw: 40, s: 1.3 },
  { id: 'pine_01', x: 88, z: 27, yaw: 280, s: 1.2 },
  { id: 'pine_02', x: 130, z: 12, yaw: 10, s: 1.3 },
  { id: 'pine_01', x: 146, z: 28, yaw: 120, s: 1.2 },
  { id: 'pine_01', x: 10, z: 104, yaw: 330, s: 1.3 },
  { id: 'pine_02', x: 40, z: 117, yaw: 60, s: 1.2 },
  { id: 'pine_01', x: 64, z: 126, yaw: 190, s: 1.4 },
  { id: 'pine_dead', x: 8, z: 150, yaw: 240, s: 1.1 },
  { id: 'pine_01', x: 96, z: 126, yaw: 15, s: 1.3 },
  { id: 'pine_02', x: 140, z: 124, yaw: 100, s: 1.2 },
  { id: 'pine_01', x: 154, z: 126, yaw: 220, s: 1.2 },
  { id: 'pine_01', x: 144, z: 82, yaw: 80, s: 1.3 },
  { id: 'pine_02', x: 146, z: 132, yaw: 35, s: 1.1 },
  // --- boulders and drifts -------------------------------------------------------
  { id: 'rock_rough_01', x: 14, z: 86, yaw: 30, s: 1.6 },
  { id: 'rock_01', x: 150, z: 92, yaw: 0, s: 1.8 },
  { id: 'rock_05', x: 60, z: 124, yaw: 60, s: 2.2 },
  { id: 'rock_rough_02', x: 100, z: 124, yaw: 0, s: 2 },
  { id: 'rock_01', x: 82, z: 70.5, yaw: 90, s: 1.2 },
  { id: 'mound_01', x: 76, z: 74, s: 3 },
  { id: 'mound_03', x: 112, z: 98, s: 3.5 },
  { id: 'mound_01', x: 14, z: 78, s: 2.5 },
  { id: 'mound_03', x: 146, z: 90, s: 3 }
]

/**
 * Around Bogmaw. The camp uses cells 2..14 of the 16 x 16 grid (see the plan in
 * src/dungeon/bogmaw.ts); what is free is the 20 m west strip, the 10 m north
 * and south strips, the 60 x 90 m north-west block, the 40 x 70 m block east
 * of the King's Camp, the 10 m band across the plot at z 110..120 and the
 * pockets the path bends around (x 80..100 at z 100..120, x 0..30 at z 90..120,
 * x 140..160 at z 100..130). Mud cliffs close the horizon, marsh trees stand in
 * the pockets, hills and a low mountain sit behind them.
 */
const BOG_LAYOUT: Put<KitId>[] = [
  // --- the horizon: hills and the low mountain, stretched up -----------------------
  { id: 'bog_mountain', x: 30, z: 30, s: [1.6, 3.2, 1.5], sink: 1 },
  { id: 'bog_mountain', x: 140, z: 22, yaw: 120, s: [1.1, 2.8, 1.2], sink: 1 },
  { id: 'bog_hill', x: 20, z: 70, yaw: 20, s: [1.6, 1.6, 1.2], sink: 0.5 },
  { id: 'bog_hill', x: 145, z: 50, yaw: 100, s: [1.0, 1.4, 1.2], sink: 0.5 },
  { id: 'bog_hill', x: 150, z: 115, yaw: 60, s: [0.9, 1.3, 0.9], sink: 0.5 },
  { id: 'bog_hill', x: 12, z: 105, yaw: 200, s: [1.0, 1.4, 1.1], sink: 0.5 },
  // --- mud cliffs pressed against the outer walls -----------------------------------
  { id: 'bog_cliff_a', x: 52, z: 8, yaw: 180, s: [1.4, 1.1, 0.9] },
  { id: 'bog_cliff_b', x: 76, z: 5.5, yaw: 180, s: [1.2, 1.0, 0.6] },
  { id: 'bog_cliff_a', x: 104, z: 7.5, yaw: 180, s: [1.3, 1.0, 0.8] },
  { id: 'bog_cliff_c', x: 124, z: 12, yaw: 200, s: [1.2, 1.1, 1.0] },
  { id: 'bog_cliff_b', x: 55, z: 30, yaw: 90, s: [1.0, 1.0, 0.6] },
  { id: 'bog_cliff_a', x: 55, z: 50, yaw: 90, s: [1.0, 0.9, 0.7] },
  { id: 'bog_cliff_c', x: 125, z: 36, yaw: 270, s: [1.1, 1.0, 1.0] },
  { id: 'bog_cliff_b', x: 126, z: 56, yaw: 270, s: [1.0, 0.9, 0.7] },
  { id: 'bog_cliff_a', x: 145, z: 84, yaw: 270, s: [1.0, 0.9, 0.8] },
  { id: 'bog_cliff_c', x: 10, z: 130, yaw: 90, s: [1.2, 1.0, 1.0] },
  { id: 'bog_cliff_b', x: 10, z: 145, yaw: 90, s: [1.0, 0.9, 0.7] },
  { id: 'bog_cliff_a', x: 40, z: 155, yaw: 0, s: [1.2, 0.8, 0.6] },
  { id: 'bog_cliff_c', x: 105, z: 155, yaw: 0, s: [1.2, 0.8, 0.9] },
  { id: 'bog_cliff_b', x: 155, z: 140, yaw: 270, s: [1.0, 0.9, 0.6] },
  // --- the marsh in the pockets: trees, stumps, reeds ----------------------------------
  { id: 'bog_tree', x: 20, z: 96, yaw: 30, s: 1.3 },
  { id: 'bog_tree_b', x: 8, z: 118, yaw: 200, s: 1.2 },
  { id: 'bog_tree', x: 90, z: 110, yaw: 120, s: 1.2 },
  { id: 'bog_tree_b', x: 84, z: 116, yaw: 300, s: 1.1 },
  { id: 'bog_tree_d', x: 96, z: 104, yaw: 60, s: 1.4 },
  { id: 'bog_tree', x: 150, z: 104, yaw: 250, s: 1.2 },
  { id: 'bog_tree_c', x: 154, z: 126, yaw: 80, s: 1.5 },
  { id: 'bog_tree_b', x: 130, z: 114, yaw: 160, s: 1.2 },
  { id: 'bog_tree', x: 20, z: 115, yaw: 90, s: 1.1 },
  { id: 'bog_tree_d', x: 66, z: 115, yaw: 20, s: 1.3 },
  { id: 'bog_tree_b', x: 30, z: 80, yaw: 140, s: 1.3 },
  { id: 'bog_tree', x: 44, z: 76, yaw: 10, s: 1.4 },
  { id: 'bog_tree_c', x: 12, z: 84, yaw: 270, s: 1.4 },
  { id: 'bog_tree', x: 136, z: 64, yaw: 330, s: 1.3 },
  { id: 'bog_tree_b', x: 150, z: 70, yaw: 40, s: 1.2 },
  { id: 'bog_tree_d', x: 132, z: 8, yaw: 180, s: 1.2 },
  { id: 'bog_tree', x: 148, z: 8, yaw: 220, s: 1.1 },
  { id: 'bog_tree_c', x: 40, z: 60, yaw: 50, s: 1.6 },
  { id: 'bog_tree_b', x: 12, z: 40, yaw: 310, s: 1.3 },
  { id: 'bog_tree', x: 16, z: 14, yaw: 70, s: 1.2 },
  { id: 'bog_tree_d', x: 30, z: 6, yaw: 0, s: 1.3 },
  { id: 'bog_tree_c', x: 6, z: 152, yaw: 120, s: 1.4 },
  { id: 'bog_tree_b', x: 70, z: 155, yaw: 200, s: 1.1 },
  { id: 'bog_tree_d', x: 125, z: 155, yaw: 40, s: 1.2 },
  { id: 'bog_stump', x: 88, z: 105, yaw: 0, s: 1.4 },
  { id: 'bog_stump', x: 26, z: 108, yaw: 90, s: 1.2 },
  { id: 'bog_stump', x: 140, z: 108, yaw: 45, s: 1.5 },
  { id: 'bog_mushroom_big', x: 94, z: 114, yaw: 0, s: 1.4 },
  { id: 'bog_mushroom_big', x: 16, z: 92, yaw: 90, s: 1.8 },
  { id: 'bog_mushroom_big', x: 136, z: 72, yaw: 30, s: 1.5 },
  { id: 'bog_rock', x: 36, z: 68, yaw: 20, s: 1.4 },
  { id: 'bog_rock', x: 130, z: 106, yaw: 100, s: 1.2 },
  { id: 'bog_rock', x: 60, z: 114, yaw: 60, s: 1.0 },
  { id: 'bog_reeds', x: 84, z: 108, s: 2.2 },
  { id: 'bog_reeds', x: 98, z: 118, s: 2.0 },
  { id: 'bog_reeds', x: 22, z: 100, s: 2.4 },
  { id: 'bog_reeds', x: 146, z: 112, s: 2.2 },
  { id: 'bog_reeds', x: 8, z: 124, s: 2.0 },
  { id: 'bog_reeds', x: 132, z: 120, s: 2.0 },
  { id: 'bog_grass', x: 92, z: 118, s: 2.0 },
  { id: 'bog_grass', x: 26, z: 118, s: 2.2 },
  { id: 'bog_grass', x: 150, z: 96, s: 2.0 },
  { id: 'bog_grass', x: 64, z: 118, s: 1.8 },
  { id: 'bog_bush', x: 28, z: 92, s: 1.6 },
  { id: 'bog_bush', x: 86, z: 102, s: 1.4 },
  { id: 'bog_bush', x: 142, z: 76, s: 1.6 }
]

/**
 * Around the Crypt. Its rooms (see the plan in src/dungeon/crypt.ts) leave a
 * 50 x 70 m block in the south-west, a 50 x 50 m block in the south-east, the
 * 10 m strips along every edge, the 20 m west strip, and the pockets the path
 * bends around (x 40..100 at z 90..120, x 20..100 at z 50..70, x 110..160 at
 * z 100..130). Above the graveyard the hill rises in cliffs and barrows; dead
 * trees, spires and the older mausoleums of the hill stand in the pockets,
 * fenced yards run along the edges, and the dark stone closes the horizon.
 */
const CRYPT_LAYOUT: Put<KitId>[] = [
  // --- the hill: barrows and cliffs on the horizon, stretched up ----------------------
  { id: 'crypt_hill', x: 22, z: 30, yaw: 0, s: [1.4, 2.4, 1.2], sink: 1 },
  { id: 'crypt_hill', x: 30, z: 56, yaw: 180, s: [1.1, 1.6, 0.8], sink: 0.8 },
  { id: 'crypt_hill', x: 136, z: 24, yaw: 110, s: [1.2, 2.2, 1.1], sink: 1 },
  { id: 'crypt_hill', x: 144, z: 116, yaw: 60, s: [0.9, 1.4, 0.9], sink: 0.8 },
  { id: 'crypt_hill', x: 12, z: 100, yaw: 180, s: [0.7, 1.3, 0.8], sink: 0.8 },
  { id: 'crypt_cliff', x: 9.5, z: 12, yaw: 45, s: [1.3, 1.6, 1.0] },
  { id: 'crypt_cliff', x: 6.5, z: 60, yaw: 90, s: [1.1, 1.4, 0.9] },
  { id: 'crypt_cliff', x: 8.5, z: 140, yaw: 90, s: [1.2, 1.3, 1.0] },
  { id: 'crypt_cliff', x: 30, z: 5.5, yaw: 180, s: [1.4, 1.5, 0.9] },
  { id: 'crypt_cliff', x: 80, z: 5.5, yaw: 180, s: [1.5, 1.3, 0.9] },
  { id: 'crypt_cliff', x: 124, z: 5.5, yaw: 180, s: [1.3, 1.5, 0.9] },
  { id: 'crypt_cliff', x: 153.5, z: 40, yaw: 270, s: [1.2, 1.6, 0.9] },
  { id: 'crypt_cliff', x: 153.5, z: 80, yaw: 270, s: [1.1, 1.4, 0.9] },
  { id: 'crypt_cliff', x: 153.5, z: 150, yaw: 270, s: [1.0, 1.2, 0.9] },
  { id: 'crypt_cliff', x: 60, z: 154.5, yaw: 0, s: [1.3, 1.2, 0.9] },
  { id: 'crypt_cliff', x: 100, z: 154.5, yaw: 0, s: [1.2, 1.3, 0.9] },
  { id: 'crypt_cliff', x: 24, z: 154.5, yaw: 0, s: [1.1, 1.1, 0.9] },
  // --- the old mausoleums of the hill, with their spires ------------------------------
  { id: 'crypt_mausoleum_a', x: 36, z: 28, yaw: 160, s: 1.2 },
  { id: 'crypt_mausoleum_b', x: 24, z: 44, yaw: 110, s: 1.1 },
  { id: 'crypt_mausoleum_a', x: 128, z: 42, yaw: 250, s: 1.1 },
  { id: 'crypt_mausoleum_b', x: 70, z: 100, yaw: 20, s: 1.0 },
  { id: 'crypt_spire', x: 42, z: 20, s: 1.4 },
  { id: 'crypt_spire', x: 16, z: 52, s: 1.2 },
  { id: 'crypt_spire', x: 134, z: 50, s: 1.3 },
  { id: 'crypt_spire', x: 62, z: 106, s: 1.1 },
  { id: 'crypt_spire', x: 146, z: 108, s: 1.2 },
  { id: 'crypt_wall_round', x: 46, z: 8, s: [1.2, 1.3, 1.2] },
  { id: 'crypt_wall_round', x: 116, z: 14, s: [1.1, 1.2, 1.1] },
  { id: 'crypt_wall_round', x: 148, z: 130, s: [1.0, 1.1, 1.0] },
  // --- fenced yards in the strips and the pockets ---------------------------------------
  { id: 'crypt_fence', x: 70, z: 92, s: 1 },
  { id: 'crypt_fence', x: 80, z: 92, s: 1 },
  { id: 'crypt_fence', x: 90, z: 92, s: 1 },
  { id: 'crypt_yard_gate', x: 60, z: 92, s: 1 },
  { id: 'crypt_fence', x: 46, z: 92, s: 1 },
  { id: 'crypt_fence_short', x: 62, z: 60, yaw: 180, s: 1 },
  { id: 'crypt_fence_short', x: 98, z: 60, yaw: 180, s: 1 },
  { id: 'crypt_fence', x: 125, z: 104, s: 1 },
  { id: 'crypt_fence', x: 135, z: 104, s: 1 },
  { id: 'crypt_fence_post', x: 140.3, z: 104, s: 1 },
  { id: 'crypt_fence', x: 125, z: 152, yaw: 180, s: 1 },
  { id: 'crypt_fence', x: 135, z: 152, yaw: 180, s: 1 },
  { id: 'crypt_fence_post', x: 145.3, z: 152, s: 1 },
  { id: 'crypt_gallows', x: 94, z: 113, yaw: 210, s: 1.1 },
  { id: 'crypt_well', x: 50, z: 100, yaw: 30, s: 1 },
  { id: 'crypt_wagon', x: 118, z: 124, yaw: 300, s: 1 },
  // --- graves in the yards: two patches of Synty's own graveyard (scripts/realms/crypt-clusters.json)
  { id: 'crypt_graves_b', x: 82, z: 104, yaw: 0, s: 1 },
  { id: 'crypt_graves_a', x: 132, z: 112, yaw: 90, s: 1 },
  { id: 'crypt_lamp_post', x: 74, z: 96, yaw: 180, s: 1 },
  { id: 'crypt_stone_a', x: 120, z: 156, yaw: 15, s: 1 },
  { id: 'crypt_stone_a', x: 124, z: 155, yaw: 350, s: 1.1 },
  { id: 'crypt_tomb_a', x: 130, z: 156, yaw: 0, s: 1 },
  { id: 'crypt_stone_a', x: 136, z: 155, yaw: 5, s: 1 },
  { id: 'crypt_statue', x: 66, z: 64, yaw: 180, s: 1.2 },
  { id: 'crypt_statue', x: 94, z: 64, yaw: 180, s: 1.2 },
  // --- the dead wood in the pockets -------------------------------------------------------
  { id: 'crypt_tree_c', x: 46, z: 108, yaw: 30, s: 1.3 },
  { id: 'crypt_tree_b', x: 96, z: 100, yaw: 120, s: 1.3 },
  { id: 'crypt_tree_a', x: 66, z: 114, yaw: 300, s: 1.4 },
  { id: 'crypt_tree_b', x: 64, z: 134, yaw: 60, s: 1.2 },
  { id: 'crypt_tree_a', x: 64, z: 146, yaw: 250, s: 1.3 },
  { id: 'crypt_tree_c', x: 115, z: 110, yaw: 80, s: 1.2 },
  { id: 'crypt_tree_b', x: 148, z: 100, yaw: 160, s: 1.3 },
  { id: 'crypt_tree_c', x: 150, z: 60, yaw: 90, s: 1.4 },
  { id: 'crypt_tree_b', x: 146, z: 142, yaw: 10, s: 1.4 },
  { id: 'crypt_tree_a', x: 110, z: 154, yaw: 140, s: 1.2 },
  { id: 'crypt_tree_c', x: 84, z: 152.5, yaw: 200, s: 1.3 },
  { id: 'crypt_tree_b', x: 40, z: 150, yaw: 320, s: 1.3 },
  { id: 'crypt_tree_c', x: 14, z: 124, yaw: 40, s: 1.4 },
  { id: 'crypt_tree_b', x: 12, z: 80, yaw: 270, s: 1.3 },
  { id: 'crypt_tree_c', x: 44, z: 60, yaw: 50, s: 1.5 },
  { id: 'crypt_tree_b', x: 34, z: 66, yaw: 310, s: 1.2 },
  { id: 'crypt_tree_a', x: 76, z: 66, yaw: 70, s: 1.3 },
  { id: 'crypt_tree_c', x: 40, z: 40, yaw: 230, s: 1.4 },
  { id: 'crypt_tree_b', x: 12, z: 20, yaw: 100, s: 1.3 },
  { id: 'crypt_tree_c', x: 120, z: 30, yaw: 180, s: 1.5 },
  { id: 'crypt_tree_b', x: 146, z: 12, yaw: 220, s: 1.3 },
  { id: 'crypt_tree_a', x: 136, z: 8, yaw: 0, s: 1.2 },
  { id: 'crypt_tree_b', x: 60, z: 6, yaw: 40, s: 1.2 },
  { id: 'crypt_tree_a', x: 104, z: 6, yaw: 130, s: 1.1 },
  { id: 'crypt_rock', x: 54, z: 96, yaw: 20, s: 1.6 },
  { id: 'crypt_rock', x: 142, z: 108, yaw: 100, s: 1.4 },
  { id: 'crypt_rock', x: 24, z: 66, yaw: 60, s: 1.8 },
  { id: 'crypt_rock', x: 114, z: 44, yaw: 200, s: 1.6 },
  { id: 'crypt_rocks', x: 64, z: 112, s: 1.8 },
  { id: 'crypt_rocks', x: 130, z: 120, s: 1.6 },
  { id: 'crypt_rocks', x: 86, z: 56, s: 1.8 },
  { id: 'crypt_dirt', x: 80, z: 100, s: 1.4 },
  { id: 'crypt_dirt', x: 128, z: 112, s: 1.2 },
  { id: 'crypt_dirt', x: 128, z: 155, s: 0.7 },
  { id: 'crypt_grass', x: 50, z: 104, s: 2.0 },
  { id: 'crypt_grass', x: 92, z: 104, s: 1.8 },
  { id: 'crypt_grass', x: 120, z: 116, s: 2.0 },
  { id: 'crypt_grass', x: 64, z: 142, s: 1.8 },
  { id: 'crypt_grass', x: 70, z: 56, s: 2.0 },
  { id: 'crypt_fern', x: 58, z: 104, s: 1.8 },
  { id: 'crypt_fern', x: 138, z: 116, s: 1.6 },
  { id: 'crypt_fern', x: 98, z: 108, s: 1.8 }
]

/**
 * Around and under the Skyhold (src/dungeon/isle.ts). There is no ground: the
 * platforms are rock blocks in the sky, so the backdrop hangs Synty's cliffs
 * under every outer edge (isleCliffs, from the room boxes), rings the void
 * below with their cloud ring and mountain range, and stands the demo scene's
 * gatehouse and towers behind the Keep Gate, its ruined spires and giant bones
 * on far rocks. Everything sits inside the plot; y is free below 0.
 */
const ISLE_LAYOUT: Put<KitId>[] = [
  // --- below: nothing but sky (landscapeTerrain is off in scene.json) -------------------------
  // --- behind the Keep Gate: the gatehouse on its rock, a tower at either end ---------------
  { id: 'isle_cliff_flat', x: 94, z: 33, s: [0.9, 0.8, 0.7], sink: 0.5 },
  { id: 'isle_cliff_flat', x: 116, z: 33, yaw: 180, s: [0.9, 0.8, 0.7], sink: 0.5 },
  { id: 'isle_cliff_b', x: 105, z: 31, yaw: 90, s: 0.6, sink: 8 },
  { id: 'isle_gatehouse', x: 105, z: 33, yaw: 90, s: 1 },
  { id: 'isle_cliff_a', x: 75, z: 33, s: 0.5, sink: 0.5 },
  { id: 'isle_tower', x: 75, z: 33, s: 1 },
  { id: 'isle_cliff_a', x: 135, z: 33, yaw: 180, s: 0.5, sink: 0.5 },
  { id: 'isle_tower', x: 135, z: 33, s: 1 },
  // --- far rocks with ruins on them -------------------------------------------------------------
  // Each at its own height below the keep, so the eye reads depth between them.
  { id: 'isle_cliff_c', x: 22, z: 26, s: 0.55, sink: 14.5 },
  { id: 'isle_ruin_a', x: 22, z: 26, yaw: 30, s: 0.35, sink: 14 },
  { id: 'isle_cliff_c', x: 138, z: 140, yaw: 90, s: 0.6, sink: 9.5 },
  { id: 'isle_ruin_b', x: 138, z: 140, yaw: 200, s: 0.8, sink: 9 },
  { id: 'isle_cliff_a', x: 30, z: 138, yaw: 270, s: 0.5, sink: 20.5 },
  { id: 'isle_tower_ruin', x: 30, z: 138, yaw: 40, s: 1, sink: 20 },
  { id: 'isle_cliff_a', x: 150, z: 95, yaw: 90, s: 0.4, sink: 26.5 },
  { id: 'isle_spire', x: 150, z: 95, s: 1, sink: 26 },
  { id: 'isle_cliff_a', x: 14, z: 72, s: 0.4, sink: 12.5 },
  { id: 'isle_spire', x: 14, z: 72, yaw: 120, s: 1, sink: 12 },
  // --- towers on the platforms' outer corners, the island's own skyline -------------------------
  { id: 'isle_cliff_a', x: 81, z: 129, s: 0.5, sink: 0.5 },
  { id: 'isle_tower', x: 81, z: 129, yaw: 90, s: 0.9, sink: 0.5 },
  { id: 'isle_cliff_a', x: 129, z: 129, yaw: 90, s: 0.5, sink: 0.5 },
  { id: 'isle_tower', x: 129, z: 129, yaw: 180, s: 0.9, sink: 0.5 },
  { id: 'isle_cliff_a', x: 36, z: 129, yaw: 270, s: 0.5, sink: 0.5 },
  { id: 'isle_tower_ruin', x: 36, z: 129, yaw: 90, s: 0.8, sink: 0.5 },
  { id: 'isle_cliff_a', x: 26, z: 36, s: 0.45, sink: 0.5 },
  { id: 'isle_spire', x: 26, z: 36, yaw: 45, s: 1.1, sink: 0.5 },
  { id: 'isle_cliff_a', x: 119, z: 153, yaw: 180, s: 0.45, sink: 0.5 },
  { id: 'isle_spire', x: 119, z: 153, yaw: 200, s: 0.9, sink: 0.5 },
  // --- the rock mass under the big platforms, tapering down into the sky -----------------------
  { id: 'isle_cliff_b', x: 105, z: 112, s: 0.55, sink: 4 },
  { id: 'isle_cliff_b', x: 55, z: 110, yaw: 90, s: 0.5, sink: 4 },
  { id: 'isle_cliff_b', x: 50, z: 52, yaw: 180, s: 0.5, sink: 4 },
  { id: 'isle_cliff_b', x: 105, z: 52, yaw: 270, s: 0.55, sink: 4 },
  { id: 'isle_cliff_c', x: 107, z: 142, yaw: 45, s: 0.45, sink: 3 },
  { id: 'isle_cliff_c', x: 50, z: 80, yaw: 135, s: 0.4, sink: 3 },
  // --- boulders adrift around the island -----------------------------------------------------------
  { id: 'isle_rock_b', x: 20, z: 120, yaw: 30, s: 4, sink: 6 },
  { id: 'isle_rock_a', x: 148, z: 72, yaw: 100, s: 5, sink: 10 },
  { id: 'isle_rock_b', x: 62, z: 150, yaw: 200, s: 3.5, sink: 14 },
  { id: 'isle_rock_a', x: 10, z: 50, yaw: 60, s: 4.5, sink: 18 },
  { id: 'isle_rock_b', x: 140, z: 20, yaw: 300, s: 3, sink: 8 },
  { id: 'isle_rock_a', x: 75, z: 85, yaw: 0, s: 3, sink: 12 },
  { id: 'isle_waterfall', x: 39.5, z: 100, yaw: 270, s: [0.3, 0.3, 0.3], sink: 35 },
  // --- the giant's bones on a rock in the east ------------------------------------------------
  { id: 'isle_cliff_flat', x: 140, z: 108, yaw: 45, s: 0.6, sink: 0.5 },
  { id: 'isle_skull', x: 136, z: 104, yaw: 300, s: 6 },
  { id: 'isle_ribs', x: 144, z: 112, yaw: 20, s: 5 },
  // --- a fall of water off the Lower Ward's east edge -------------------------------------------
  { id: 'isle_waterfall', x: 126.5, z: 112, yaw: 90, s: [0.3, 0.3, 0.3], sink: 35 }
]

/** Cliffs hung under every outer edge of the platforms and bridges, one per 10 m, variant by position. */
function isleCliffs(): Put<KitId>[] {
  return cliffsUnder(ISLE_ROOM_BOXES, ['isle_cliff_a', 'isle_cliff_c', 'isle_cliff_flat'])
}

/**
 * Cliffs under the outer edges of `boxes` (metres), one per 7 m of edge, the
 * variant and size by position. `topAt`: hang each so its top sits that far
 * below the floor (the Coast's sea cliffs are tall and would stand over the
 * sand otherwise); unset, the Skyhold's fixed 2..5 m sink.
 */
function cliffsUnder(boxes: Array<{ x: number; z: number; w: number; d: number; pier?: boolean; bare?: boolean }>, variants: KitId[], topAt?: number): Put<KitId>[] {
  const inside = (x: number, z: number) => boxes.some((b) => x > b.x && x < b.x + b.w && z > b.z && z < b.z + b.d)
  const out: Put<KitId>[] = []
  for (const b of boxes) {
    // A pier is a deck on pilings over the mist, a bare room's rock is scenery of its own: nothing hangs under either (the probe above still knows they are there).
    if (b.pier || b.bare) continue
    const sides: Array<{ along: 'x' | 'z'; at: number; out: number; len: number; from: number }> = [
      { along: 'x', at: b.z, out: -1, len: b.w, from: b.x },          // north edge
      { along: 'x', at: b.z + b.d, out: 1, len: b.w, from: b.x },     // south
      { along: 'z', at: b.x, out: -1, len: b.d, from: b.z },          // west
      { along: 'z', at: b.x + b.w, out: 1, len: b.d, from: b.z }      // east
    ]
    for (const s of sides) {
      for (let t = 3.5; t < s.len + 3.5; t += 7) {
        const u = s.from + Math.min(t, s.len - 2.5)
        const x = s.along === 'x' ? u : s.at
        const z = s.along === 'x' ? s.at : u
        const probe = s.along === 'x' ? { x, z: z + s.out * 2 } : { x: x + s.out * 2, z }
        if (inside(probe.x, probe.z)) continue
        const h = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1
        const id = variants[Math.floor(h * variants.length)]
        const scale = 0.55 + h * 0.3
        const push = KIT[id].size[2] * scale * 0.25
        const sink = topAt === undefined ? 2 + h * 3 : KIT[id].size[1] * scale + topAt + h * 0.6
        out.push({ id, x: x + (s.along === 'z' ? s.out * push : 0), z: z + (s.along === 'x' ? s.out * push : 0), yaw: Math.floor(h * 4) * 90 + (s.along === 'x' ? 0 : 90), s: scale, sink })
      }
    }
  }
  return out
}

/**
 * Around and under the Drowned Coast (src/dungeon/coast.ts). No ground: the
 * islets are blocks of rock standing in the sea (src/sea.ts, 5 m under the
 * decks), so the backdrop hangs the Pirate Realm's sea cliffs under their edges
 * (coastCliffs), stands sea stacks, a skull-mouthed cave and the lighthouse on
 * its rock in the mist around them, closes the Sea Cave's far sides with cave
 * walls, and lays the Admiral's flagship aground under the Wreck: her hull is
 * the boss islet (the room is `bare`, its slab invisible, her deck half a
 * metre under the planks), her broken-off stern castle stands canted in the
 * sea off her stern and her bow, torn away, rears out of the water beyond.
 * The islets fill a 240 m square and the plot runs 80 m past it on every side
 * (config PLOT), all water, with a few far rocks out there so the sea has a
 * horizon. Nothing tall stands within 25 m south of an islet: the crawler
 * camera looks north from there. Sinks are from the Coast's floor, which
 * stands 8 m over the origin (config floorY): the Explorer discards anything
 * under y = 0, so the water (src/sea.ts) and whatever stands in it stay above that.
 */
const COAST_LAYOUT: Put<KitId>[] = [
  // --- the flagship, aground under the Wreck (x 90..145, z 10..30): hull scaled with her masts, bow west onto the shelf --
  // Her deck (7.5 m up the hull, scaled) rides 0.5 m under the room's floor; the bulwark tops show round it.
  // Her bow reaches to within a few metres of the Shelf's east cliff; the pier from the Shelf crosses it onto her deck.
  { id: 'coast_ship_l_hull', x: 117.5, z: 20, yaw: 270, s: SHIP_SCALE, sink: 7.5 * SHIP_SCALE + 0.5, tag: 'hull' },
  // Her stern castle, sheared off and standing in the sea off her stern; her bow's twin rearing beyond, torn away.
  { id: 'coast_ship_l_back', x: 216, z: 26, yaw: 300, s: 1.8, sink: 6.6 },
  { id: 'coast_wreck_front', x: 232, z: 70, yaw: 150, s: 1.3, sink: 10 },
  { id: 'coast_wreck_chunk', x: 160, z: 58, yaw: 250, s: 1, sink: 6.5 },
  // --- a brig foundered in the south-west shallows, her bits adrift ----------------------------------------
  { id: 'coast_wreck_small_back', x: 70, z: 199, yaw: 20, s: 1, sink: 7 },
  { id: 'coast_wreck_chunk', x: 45, z: 222, yaw: 250, s: 0.9, sink: 6 },
  { id: 'coast_wreck_rowboat', x: 40, z: 196, yaw: 300, s: 1, sink: 5.3 },
  { id: 'coast_wreck_mast', x: 12, z: 225, yaw: 40, s: 0.8, sink: 18 },
  // --- the Sea Cave's far walls (x 75..150, z 75..110): the mouth is to the south, the hoard's bridge east -----
  { id: 'coast_cave_wall_big', x: 84.4, z: 72.5, s: [1, 0.8, 1] },
  { id: 'coast_cave_wall_big', x: 103.1, z: 72.5, s: [1, 0.9, 1] },
  { id: 'coast_cave_wall_big', x: 121.8, z: 72.5, s: [1, 0.8, 1] },
  { id: 'coast_cave_wall_big', x: 140.5, z: 72.5, s: [1, 0.9, 1] },
  { id: 'coast_cave_corner', x: 155, z: 69, yaw: 315, s: 1 },
  { id: 'coast_cave_wall', x: 71, z: 80, yaw: 90, s: 1 },
  { id: 'coast_cave_wall', x: 71, z: 104, yaw: 90, s: [1, 0.9, 1] },
  { id: 'coast_cave_wall', x: 154, z: 80, yaw: 270, s: [1, 0.9, 1] },
  { id: 'coast_cave_wall', x: 154, z: 104, yaw: 270, s: 1 },
  // the Hoard's own overhang (x 160..195, z 75..110)
  { id: 'coast_cave_wall', x: 166, z: 71, yaw: 0, s: [1, 0.9, 1] },
  { id: 'coast_cave_wall', x: 189, z: 71, yaw: 0, s: 1 },
  { id: 'coast_cave_wall', x: 199, z: 92.5, yaw: 270, s: 1 },
  // --- the lighthouse on its rock, off the north shelf's west side (the Brig's pier takes the rock's own west side) -------------------------------------
  { id: 'coast_searock_b', x: 95, z: 138, yaw: 0, s: 0.8, sink: 6 },
  { id: 'coast_lighthouse', x: 95, z: 138, yaw: 160, s: 1, sink: -2 },
  // --- sea stacks and far rocks in the mist, each at its own height so the eye reads depth -----------------
  { id: 'coast_searock_a', x: 238, z: 162, yaw: 30, s: 0.8, sink: 8 },
  { id: 'coast_searock_a', x: 27, z: 168, yaw: 210, s: 0.8, sink: 8 },
  { id: 'coast_searock_c', x: 82, z: 220, yaw: 200, s: 0.8, sink: 9 },
  { id: 'coast_searock_d', x: 242, z: 8, yaw: 300, s: 0.7, sink: 14 },
  { id: 'coast_stack', x: 27, z: 210, yaw: 60, s: 0.8, sink: 7 },
  { id: 'coast_rock_curve_a', x: 245, z: 200, yaw: 240, s: 0.8, sink: 16 },
  { id: 'coast_skull_cave', x: 240, z: 128, yaw: 225, s: 0.8, sink: 10 },
  { id: 'coast_basalt_b', x: 128, z: 228, yaw: 0, s: 3.5, sink: 6 },
  { id: 'coast_basalt_a', x: 112, z: 230, yaw: 80, s: 4, sink: 6 },
  { id: 'coast_basalt_a', x: 10, z: 144, yaw: 20, s: 3, sink: 6 },
  // --- out in the plot's open water, past the islets: the horizon's rocks ---------------------------------
  { id: 'coast_searock_a', x: -30, z: 40, yaw: 120, s: 0.9, sink: 9 },
  { id: 'coast_searock_c', x: -35, z: 130, yaw: 20, s: 0.9, sink: 10 },
  { id: 'coast_stack', x: 60, z: -30, yaw: 150, s: 1, sink: 8 },
  { id: 'coast_searock_d', x: 200, z: -30, yaw: 60, s: 0.8, sink: 15 },
  { id: 'coast_rock_curve_a', x: 255, z: 60, yaw: 330, s: 0.9, sink: 16 },
  // --- tentacles: off the Shelf's north edge, beside the Dock, east of the Teeth, and one far out past the wreck --
  { id: 'coast_tentacle', x: 37, z: 7, yaw: 20, s: 1, sink: 14 },
  { id: 'coast_tentacle', x: 68, z: 7, yaw: 200, s: 0.8, sink: 16 },
  { id: 'coast_tentacle', x: -4, z: 93, yaw: 110, s: 0.9, sink: 15 },
  { id: 'coast_tentacle', x: 226, z: 170, yaw: 300, s: 1, sink: 14 },
  { id: 'coast_tentacle', x: 120, z: -20, yaw: 250, s: 1.1, sink: 13 },
  // --- afloat in the channels the camera looks across (north of each islet): buoys riding the swell, boats adrift ---
  // The water's top sheet rides near y 4.1 (src/sea.ts): a buoy floats with its lower third under, a boat on her keel.
  { id: 'coast_buoy', x: 212, z: 196, yaw: 30, s: 0.9, sink: -2.4, sway: { roll: 7, pitch: 4, seconds: 3.6 } },
  { id: 'coast_buoy', x: 185, z: 142, yaw: 300, s: 0.9, sink: -2.4, sway: { roll: 6, pitch: 5, seconds: 4.1 } },
  { id: 'coast_buoy', x: 145, z: 128, yaw: 120, s: 0.85, sink: -2.4, sway: { roll: 8, pitch: 3, seconds: 3.3 } },
  { id: 'coast_buoy', x: 42, z: 56, yaw: 200, s: 0.9, sink: -2.4, sway: { roll: 6, pitch: 4, seconds: 3.9 } },
  { id: 'coast_rowboat', x: 12, z: 55, yaw: 250, s: 1, sink: -3.75, sway: { roll: 5, pitch: 2.5, seconds: 4.6 } },
  { id: 'coast_rowboat', x: 152, z: 36, yaw: 20, s: 1, sink: -3.75, sway: { roll: 4, pitch: 3, seconds: 5.1 } },
  // --- palms and a conifer on the islets' north corners, over the rails -------------------------------------
  { id: 'coast_palm_b', x: 201.5, z: 206, yaw: 20, s: 0.8, sink: 1 },
  { id: 'coast_conifer', x: 229, z: 206, yaw: 0, s: 1.1, sink: 0.5 },
  { id: 'coast_palm_a', x: 219, z: 151, yaw: 200, s: 0.8, sink: 1 },
  { id: 'coast_palm_a', x: 149, z: 146, yaw: 300, s: 0.7, sink: 1 },
  { id: 'coast_palm_b', x: 6, z: 66, yaw: 100, s: 0.85, sink: 1 },
  { id: 'coast_palm_c', x: 49, z: 66, yaw: 0, s: 1, sink: 0.5 },
  { id: 'coast_palm_c', x: 194, z: 76, yaw: 40, s: 0.9, sink: 0.5 }
]

/** Sea cliffs under the islets' edges (not the piers: those are decks on pilings over the water). */
function coastCliffs(): Put<KitId>[] {
  return cliffsUnder(COAST_ROOM_BOXES, ['coast_cliff_a', 'coast_cliff_b', 'coast_cliff_c', 'coast_cliff_d', 'coast_cliff_e'], -0.3)
}

/** The layout's pieces that stand in the sea, for its foam and breakers (not the flagship's hull: the Wreck's own shore foams round it). */
const SEA_ROCKS = new Set<KitId>([
  'coast_searock_a', 'coast_searock_b', 'coast_searock_c', 'coast_searock_d', 'coast_stack', 'coast_rock_curve_a', 'coast_skull_cave',
  'coast_basalt_a', 'coast_basalt_b', 'coast_tentacle', 'coast_wreck_small_back', 'coast_wreck_chunk', 'coast_wreck_rowboat', 'coast_wreck_front', 'coast_ship_l_back'
])

/** Centre and waterline radius of every rock, wreck and tentacle in the layout (a third of the piece's wider side: the meshes taper). */
function coastRocks(): SeaRock[] {
  return COAST_LAYOUT.filter((p) => SEA_ROCKS.has(p.id)).map((p) => {
    const [sx, , sz] = typeof p.s === 'number' ? [p.s, p.s, p.s] : p.s
    const size = KIT[p.id].size
    return { x: p.x, z: p.z, r: Math.max(size[0] * sx, size[2] * sz) * 0.33 }
  })
}

const CLOUD_TEXTURE = 'models/kits/isle/cloud.png'
const clouds: Array<{ e: Entity; speed: number }> = []

/** Static scenery requested with each realm so its horizon is present before the run appears. */
export function backdropAssets(style: string): string[] {
  let layout: Put<string>[] = []
  let pieces: Record<string, Piece> = alpine.pieces as Record<string, Piece>
  let texture: string | null = null
  switch (style) {
    case 'hall': layout = HALL_LAYOUT; texture = SNOW_TEXTURE; break
    case 'gauntlet': layout = FORTRESS_BORDER; texture = FLOOR_TEXTURE; break
    case 'pass': layout = [...PASS_LAYOUT, ...PASS_BORDER]; texture = SNOW_TEXTURE; break
    case 'frost': layout = PASS_BORDER; texture = SNOW_TEXTURE; break
    case 'bog': layout = [...BOG_LAYOUT, ...BOG_BORDER]; pieces = KIT; texture = BOG_TEXTURES.grass; break
    case 'crypt': layout = [...CRYPT_LAYOUT, ...CRYPT_BORDER]; pieces = KIT; texture = CRYPT_TEXTURES.dirt; break
    case 'yard': layout = [...CRYPT_LAYOUT.filter((p) => !insideYard(p.x, p.z)), ...RISING_BORDER]; pieces = KIT; texture = CRYPT_TEXTURES.dirt; break
    case 'isle': layout = [...isleCliffs(), ...ISLE_LAYOUT]; pieces = KIT; break
    case 'coast': layout = [...coastCliffs(), ...COAST_LAYOUT]; pieces = KIT; break
    default: return []
  }
  const air = style === 'isle' ? [CLOUD_TEXTURE] : style === 'coast' ? [...SEA_ASSETS, ...COAST_VOICE_ASSETS, ...CRITTER_ASSETS] : []
  return [...new Set([...layout.map((put) => pieces[put.id]?.src).filter((src): src is string => !!src), ...(texture ? [texture] : []), ...air])]
}

/**
 * Cloud banks under and around the island: soft alpha planes at several depths
 * and sizes, drifting east slowly and wrapping, so the drop below the platforms
 * has layers to it and the island reads as adrift rather than cut out.
 */
function isleClouds(parent: Entity) {
  let seed = 11
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  for (let i = 0; i < 26; i++) {
    const e = engine.addEntity()
    const size = 35 + rnd() * 60
    const depth = 10 + rnd() * 45
    Transform.create(e, {
      position: Vector3.create(rnd() * SCENE_SIZE, -depth, rnd() * SCENE_SIZE),
      rotation: Quaternion.fromEulerDegrees(90, rnd() * 360, 0),
      scale: Vector3.create(size, size * (0.6 + rnd() * 0.4), 1),
      parent
    })
    MeshRenderer.setPlane(e)
    Material.setPbrMaterial(e, {
      texture: Material.Texture.Common({ src: CLOUD_TEXTURE }),
      alphaTexture: Material.Texture.Common({ src: CLOUD_TEXTURE }),
      transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
      albedoColor: Color4.create(1, 1, 1, 0.55 + (depth / 55) * 0.35),
      emissiveColor: Color4.create(0.6, 0.6, 0.68, 1),
      emissiveIntensity: 0.6,
      roughness: 1, metallic: 0, specularIntensity: 0, castShadows: false
    })
    clouds.push({ e, speed: 0.4 + rnd() * 0.6 })
  }
}

function driftClouds(dt: number) {
  for (const c of clouds) {
    const t = Transform.getMutableOrNull(c.e)
    if (!t) continue
    t.position.x += c.speed * dt
    if (t.position.x > SCENE_SIZE + 40) t.position.x = -40
  }
}

let root: Entity | undefined

export function initializeBackdrop() {
  engine.addSystem(driftClouds)
  onDungeonLoaded((state) => {
    clear()
    if (state.style.id === 'hall') build(HALL_LAYOUT, 'hall')
    else if (state.style.id === 'isle') {
      build([...isleCliffs(), ...ISLE_LAYOUT], 'isle', KIT, null)
      if (root !== undefined) isleClouds(root)
    }
    else if (state.style.id === 'coast') {
      build([...coastCliffs(), ...COAST_LAYOUT], 'coast', KIT, null, SNOW_METRES_PER_TILE, floorLift(state.style))
      buildSea(floorLift(state.style), COAST_ROOM_BOXES, coastRocks())
    }
    else if (state.style.id === 'gauntlet') build(FORTRESS_BORDER, 'fortress', alpine.pieces, FLOOR_TEXTURE, 5)
    else if (state.style.id === 'pass') build([...PASS_LAYOUT, ...PASS_BORDER], 'pass')
    // A generated gorge could run anywhere inside the plot: only the rim of trees and cliffs, and snow underfoot.
    else if (state.style.id === 'frost') build(PASS_BORDER, 'frost')
    else if (state.style.id === 'bog') build([...BOG_LAYOUT, ...BOG_BORDER], 'bog', KIT, BOG_TEXTURES.grass, MARSH_METRES_PER_TILE)
    else if (state.style.id === 'crypt') build([...CRYPT_LAYOUT, ...CRYPT_BORDER], 'crypt', KIT, CRYPT_TEXTURES.dirt, GRAVE_METRES_PER_TILE)
    // The Rising has its own taller scenery box; keep the Crypt scatter out of its authored rooms.
    else if (state.style.id === 'yard') build([
      ...CRYPT_LAYOUT.filter((p) => !insideYard(p.x, p.z)),
      ...RISING_BORDER
    ], 'yard', KIT, CRYPT_TEXTURES.dirt, GRAVE_METRES_PER_TILE)
  })
}

const YARD_MARGIN = 6
function insideYard(x: number, z: number): boolean {
  return YARD_ROOM_BOXES.some((b) => x > b.x - YARD_MARGIN && x < b.x + b.w + YARD_MARGIN && z > b.z - YARD_MARGIN && z < b.z + b.d + YARD_MARGIN)
}

function build<Id extends string>(
  layout: Put<Id>[],
  label: string,
  pieces: Record<Id, Piece> = alpine.pieces as Record<Id, Piece>,
  texture: string | null = SNOW_TEXTURE,
  metresPerTile = SNOW_METRES_PER_TILE,
  lift = 0
) {
  if (root !== undefined) return
  root = engine.addEntity()
  // The scenery rides at the realm's floor height (src/dungeon/config.ts floorY):
  // sinks are measured from the floor, so a lifted floor lifts the backdrop with it.
  Transform.create(root, { position: Vector3.create(0, lift, 0) })
  // Snow (or marsh grass) over the whole plot, a hair above the dungeon's black
  // slab and just under the room floors (0.005): everything that is not a floored
  // room, the gaps between the hall's buildings included, reads as open ground.
  // The Skyhold has no ground at all (texture null): sky between the platforms.
  if (texture !== null) ground(SCENE_SIZE / 2, SCENE_SIZE / 2, SCENE_SIZE, SCENE_SIZE, texture, metresPerTile)
  let tris = 0
  for (const put of layout) tris += place(put, pieces[put.id])
  console.log(`[backdrop] ${label}: ${layout.length + 1} entities, ${tris} tris`)
}

function clear() {
  clouds.length = 0
  tagged.clear()
  clearSea()
  if (root === undefined) return
  for (const [e] of engine.getEntitiesWith(Transform)) {
    if (Transform.get(e).parent === root) engine.removeEntity(e)
  }
  engine.removeEntity(root)
  root = undefined
}

function ground(x: number, z: number, w: number, d: number, texture: string, metresPerTile: number) {
  const e = engine.addEntity()
  Transform.create(e, {
    position: Vector3.create(x, 0.001, z),
    rotation: Quaternion.fromEulerDegrees(90, 0, 0),
    scale: Vector3.create(w, d, 1),
    parent: root
  })
  const u = w / metresPerTile
  const v = d / metresPerTile
  // Both faces of the plane, so the tile repeats per metresPerTile instead of stretching.
  MeshRenderer.setPlane(e, [0, 0, u, 0, u, v, 0, v, 0, 0, u, 0, u, v, 0, v])
  Material.setPbrMaterial(e, {
    texture: Material.Texture.Common({ src: texture, wrapMode: TextureWrapMode.TWM_REPEAT }),
    roughness: 1,
    metallic: 0,
    specularIntensity: 0
  })
}

function place(put: Put<string>, piece: Piece): number {
  const [sx, sy, sz] = typeof put.s === 'number' ? [put.s, put.s, put.s] : put.s
  const yaw = put.yaw ?? 0
  const y = -(put.sink ?? 0)
  // Footprint check: a quarter turn swaps the axes; anything else takes the bounding circle.
  const w = piece.size[0] * sx
  const d = piece.size[2] * sz
  const quarter = Math.abs(((yaw % 180) + 180) % 180 - 90) < 0.01
  const flat = yaw % 90 === 0
  const halfX = flat ? (quarter ? d : w) / 2 : Math.hypot(w, d) / 2
  const halfZ = flat ? (quarter ? w : d) / 2 : Math.hypot(w, d) / 2
  if (put.x - halfX < PLOT.minX + INNER || put.x + halfX > PLOT.maxX - INNER || put.z - halfZ < PLOT.minZ + INNER || put.z + halfZ > PLOT.maxZ - INNER) {
    console.log(`[backdrop] ${put.id} at ${put.x},${put.z} leaves the plot (${(put.x - halfX).toFixed(1)}..${(put.x + halfX).toFixed(1)} x ${(put.z - halfZ).toFixed(1)}..${(put.z + halfZ).toFixed(1)})`)
  }
  const e = engine.addEntity()
  Transform.create(e, {
    position: Vector3.create(put.x, y, put.z),
    rotation: Quaternion.fromEulerDegrees(0, yaw, 0),
    scale: Vector3.create(sx, sy, sz),
    parent: root
  })
  GltfContainer.create(e, {
    src: piece.src,
    visibleMeshesCollisionMask: ColliderLayer.CL_NONE,
    invisibleMeshesCollisionMask: ColliderLayer.CL_NONE
  })
  if (put.tag) tagged.set(put.tag, e)
  if (put.sway) {
    // Rolled one way and pitched down at the start, the other way and up at the end, and back, for ever; each at its
    // own period a little off the next so no two keep time.
    const { roll, pitch } = put.sway
    const seconds = put.sway.seconds * (0.9 + Math.random() * 0.2)
    Tween.create(e, {
      duration: seconds * 1000, easingFunction: EasingFunction.EF_EASESINE,
      mode: Tween.Mode.Rotate({ start: Quaternion.fromEulerDegrees(-pitch, yaw, -roll), end: Quaternion.fromEulerDegrees(pitch, yaw, roll) })
    })
    TweenSequence.create(e, { sequence: [], loop: TweenLoop.TL_YOYO })
  }
  return piece.tris
}
