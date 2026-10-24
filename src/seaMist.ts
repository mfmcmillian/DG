// Sea mist under the Drowned Coast (src/dungeon/coast.ts). There is no water:
// the islets and piers stand over a bank of mist the way the Skyhold stands
// over its clouds, after The Horseman's Night's fog (decentraland-scenes/
// horsemans_night, src/fx/fog.ts): two drifting mist sheets a few metres
// below the floor (one plane each over the whole plot, a tileable texture
// scrolled by a Tween), soft puffs rising in the gaps between the islets,
// never over their tops, and a slow roll of mist off every islet's edge.
// Presentation only; built with the backdrop and torn down with it.

import {
  engine, Entity, Material, MaterialTransparencyMode, MeshRenderer, ParticleSystem, PBParticleSystem_BlendMode,
  PBParticleSystem_PlaybackState, PBParticleSystem_SimulationSpace, TextureWrapMode, Transform, Tween
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector2, Vector3 } from '@dcl/sdk/math'
import { SCENE_SIZE } from './dungeon/config'

// The protocol enums are const enums in the SDK typings: no runtime export.
const BLEND_ALPHA = 0 as PBParticleSystem_BlendMode
const PLAYING = 0 as PBParticleSystem_PlaybackState
const WORLD_SPACE = 1 as PBParticleSystem_SimulationSpace

const TEX_MIST = 'images/fx/mist.png'
const TEX_PUFF = 'images/fx/fog_puff.png'
/** Sea mist: grey-green, a little colder than the sand. */
const MIST = Color3.create(0.7, 0.78, 0.8)
/** Metres per repeat of the mist texture. */
const SHEET_TILE = 32
const SHEETS = [
  { below: 3, alpha: 0.55, drift: Vector2.create(1, 0.35), speed: 0.012, tiling: 1 },
  { below: 7, alpha: 0.8, drift: Vector2.create(-0.6, 1), speed: 0.008, tiling: 0.7 }
]
/** Live puffs per square metre of gap. */
const PUFF_DENSITY = 1 / 55
const PUFF_LIFE = 16
/** Puffs keep this far off the islets' edges. */
const ISLAND_MARGIN = 1.5
/** Metres of islet edge per live edge puff. */
const EDGE_SPACING = 4
const EDGE_LIFE = 6
/** Metres beyond the islet's edge the roll starts (over the cliff top). */
const EDGE_OUT = 1.6

export type MistBox = { x: number; z: number; w: number; d: number; pier?: boolean }
type Rect = { minX: number; maxX: number; minZ: number; maxZ: number }

let root: Entity | undefined

/** Textures the mist draws, for the preloader. */
export const SEA_MIST_ASSETS = [TEX_MIST, TEX_PUFF]

/** `floorY`: the islets' top; `boxes`: islets and piers in metres (puffs stay out of them; only islets roll mist). */
export function buildSeaMist(floorY: number, boxes: MistBox[]) {
  if (root !== undefined) return
  root = engine.addEntity()
  Transform.create(root, { position: Vector3.Zero() })
  const rects = boxes.map((b) => ({ minX: b.x, maxX: b.x + b.w, minZ: b.z, maxZ: b.z + b.d }))
  for (const sheet of SHEETS) mistSheet(floorY - sheet.below, sheet)
  for (const gap of gaps(rects)) puffs(gap, floorY)
  boxes.forEach((b, i) => { if (!b.pier) edgeRoll(rects[i], floorY) })
}

export function clearSeaMist() {
  if (root === undefined) return
  engine.removeEntityWithChildren(root)
  root = undefined
}

function mistSheet(y: number, sheet: (typeof SHEETS)[number]) {
  const texture = Material.Texture.Common({
    src: TEX_MIST,
    wrapMode: TextureWrapMode.TWM_REPEAT,
    tiling: Vector2.create(sheet.tiling, sheet.tiling)
  })
  // One plane over the whole plot: a single texture drift, so no seams between
  // pieces (half a metre inside the edges: the Explorer hides meshes that cross them).
  const size = SCENE_SIZE - 1
  const e = engine.addEntity()
  Transform.create(e, {
    position: Vector3.create(SCENE_SIZE / 2, y, SCENE_SIZE / 2),
    rotation: Quaternion.fromEulerDegrees(90, 0, 0),
    scale: Vector3.create(size, size, 1),
    parent: root
  })
  const u = size / SHEET_TILE
  MeshRenderer.setPlane(e, [0, 0, 0, u, u, u, u, 0, 0, 0, 0, u, u, u, u, 0])
  Material.setPbrMaterial(e, {
    texture,
    albedoColor: Color4.create(MIST.r, MIST.g, MIST.b, sheet.alpha),
    emissiveTexture: texture,
    emissiveColor: MIST,
    emissiveIntensity: 0.5,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
    alphaTest: 0,
    metallic: 0,
    roughness: 1,
    castShadows: false
  })
  Tween.setTextureMoveContinuous(e, sheet.drift, sheet.speed)
}

/** Soft puffs drifting up through a gap between islets, below the floor. */
function puffs(area: Rect, floorY: number) {
  const sizeX = area.maxX - area.minX
  const sizeZ = area.maxZ - area.minZ
  if (sizeX < 3 || sizeZ < 3) return
  const live = Math.max(4, Math.round(sizeX * sizeZ * PUFF_DENSITY))
  const e = engine.addEntity()
  Transform.create(e, { position: Vector3.create(area.minX + sizeX / 2, floorY - 5, area.minZ + sizeZ / 2), parent: root })
  ParticleSystem.create(e, {
    active: true,
    loop: true,
    prewarm: true,
    playbackState: PLAYING,
    rate: live / PUFF_LIFE,
    maxParticles: live + 4,
    lifetime: PUFF_LIFE,
    gravity: 0,
    additionalForce: Vector3.create(0.02, 0, 0.01),
    limitVelocity: { speed: 0.35, dampen: 0.2 },
    initialSize: { start: 4, end: 8 },
    sizeOverTime: { start: 0.45, end: 1.3 },
    initialColor: { start: Color4.create(MIST.r, MIST.g, MIST.b, 1), end: Color4.create(MIST.r * 0.9, MIST.g * 0.92, MIST.b, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 0.42), end: Color4.create(1, 1, 1, 0) },
    initialVelocitySpeed: { start: 0.05, end: 0.25 },
    texture: { src: TEX_PUFF },
    blendMode: BLEND_ALPHA,
    billboard: true,
    shape: { $case: 'box', box: { size: Vector3.create(sizeX, 3, sizeZ) } },
    simulationSpace: WORLD_SPACE
  })
}

/**
 * Mist spilling over an islet's edges: along each side, just past the rail,
 * slow puffs that roll outward and down over the cliff.
 */
function edgeRoll(islet: Rect, floorY: number) {
  const cx = (islet.minX + islet.maxX) / 2
  const cz = (islet.minZ + islet.maxZ) / 2
  const w = islet.maxX - islet.minX
  const d = islet.maxZ - islet.minZ
  const sides = [
    { x: cx, z: islet.maxZ + EDGE_OUT, length: w, alongX: true, out: Vector3.create(0, 0, 1) },
    { x: cx, z: islet.minZ - EDGE_OUT, length: w, alongX: true, out: Vector3.create(0, 0, -1) },
    { x: islet.maxX + EDGE_OUT, z: cz, length: d, alongX: false, out: Vector3.create(1, 0, 0) },
    { x: islet.minX - EDGE_OUT, z: cz, length: d, alongX: false, out: Vector3.create(-1, 0, 0) }
  ]
  for (const side of sides) {
    const live = Math.max(3, Math.round(side.length / EDGE_SPACING))
    const e = engine.addEntity()
    Transform.create(e, { position: Vector3.create(side.x, floorY - 0.5, side.z), parent: root })
    ParticleSystem.create(e, {
      active: true,
      loop: true,
      prewarm: true,
      playbackState: PLAYING,
      rate: live / EDGE_LIFE,
      maxParticles: live + 3,
      lifetime: EDGE_LIFE,
      gravity: 0,
      additionalForce: Vector3.create(side.out.x * 0.12, -0.1, side.out.z * 0.12),
      limitVelocity: { speed: 0.5, dampen: 0.2 },
      initialSize: { start: 2.5, end: 4.5 },
      sizeOverTime: { start: 0.5, end: 1.5 },
      initialColor: { start: Color4.create(MIST.r, MIST.g, MIST.b, 1), end: Color4.create(0.92, 0.95, 0.96, 1) },
      colorOverTime: { start: Color4.create(1, 1, 1, 0.45), end: Color4.create(1, 1, 1, 0) },
      initialVelocitySpeed: { start: 0.02, end: 0.15 },
      texture: { src: TEX_PUFF },
      blendMode: BLEND_ALPHA,
      billboard: true,
      shape: { $case: 'box', box: { size: side.alongX ? Vector3.create(side.length, 0.6, 1.5) : Vector3.create(1.5, 0.6, side.length) } },
      simulationSpace: WORLD_SPACE
    })
  }
}

/**
 * The void as boxes: cut the plot into a grid at every islet edge (plus a
 * margin) and keep the cells no islet covers, merged along rows so there are
 * few emitters.
 */
function gaps(islands: Rect[]): Rect[] {
  const grown = islands.map((r) => ({
    minX: r.minX - ISLAND_MARGIN, maxX: r.maxX + ISLAND_MARGIN, minZ: r.minZ - ISLAND_MARGIN, maxZ: r.maxZ + ISLAND_MARGIN
  }))
  const xs = cuts(grown.flatMap((r) => [r.minX, r.maxX]))
  const zs = cuts(grown.flatMap((r) => [r.minZ, r.maxZ]))
  const result: Rect[] = []
  for (let j = 0; j < zs.length - 1; j++) {
    let run: Rect | null = null
    for (let i = 0; i < xs.length - 1; i++) {
      const cell = { minX: xs[i], maxX: xs[i + 1], minZ: zs[j], maxZ: zs[j + 1] }
      const cx = (cell.minX + cell.maxX) / 2
      const cz = (cell.minZ + cell.maxZ) / 2
      const covered = grown.some((r) => cx > r.minX && cx < r.maxX && cz > r.minZ && cz < r.maxZ)
      if (covered) {
        if (run) result.push(run)
        run = null
      } else if (run) {
        run.maxX = cell.maxX
      } else {
        run = cell
      }
    }
    if (run) result.push(run)
  }
  return result
}

function cuts(edges: number[]): number[] {
  const inside = edges.filter((e) => e > 0 && e < SCENE_SIZE)
  return [0, ...Array.from(new Set(inside)).sort((a, b) => a - b), SCENE_SIZE]
}
