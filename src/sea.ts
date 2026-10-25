// The sea under the Drowned Coast (src/dungeon/coast.ts). The islets and
// piers stand FLOOR_Y metres over open water; this draws the water and what
// it does against the rock. Everything is authored in scripts/build-sea-textures.py
// and scripts/build-coast-sounds.py; nothing is borrowed.
//
//   surface   an opaque plane over the whole plot: deep-water albedo with a
//             normal map for the light, drifting one way
//   layers    five translucent, mirror-like sheets over it (metallic, no
//             roughness, a baked ripple normal map) each turned, drifting and
//             bobbing its own way: the Foundation's water (creator-hub
//             packages/asset-packs smart_items/water_plane, after Genesis
//             Plaza's pond), which is how the light shimmers and slides
//   crests    foam streaks adrift on top, two layers, two drifts
//   foam      a band of standing foam along every cliff foot and a collar
//             round every rock and piling that stands in the water
//   breakers  flat flipbook bursts (8 x 8, a wave breaking seen from above)
//             going off along every cliff and round every rock, with spray
//             thrown up over each one and droplets falling back
//   glints    the light catching the chop, a thin scatter of sparks
//   haze      one faint sheet of sea mist a little over the water
//   surf      the sound of it, a seamless loop
//
// Presentation only; built with the backdrop and torn down with it. The
// Explorer draws nothing under y = 0, so the water sits at FLOOR_Y - SEA_BELOW
// and the Coast's floorY (src/dungeon/config.ts) keeps that positive.

import {
  AudioSource, EasingFunction, engine, Entity, Material, MaterialTransparencyMode, MeshRenderer, ParticleSystem,
  PBParticleSystem_BlendMode, PBParticleSystem_PlaybackState, PBParticleSystem_SimulationSpace, TextureMovementType,
  TextureWrapMode, Transform, Tween, TweenLoop, TweenSequence
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector2, Vector3 } from '@dcl/sdk/math'
import { watchEmitter } from './ambience'
import { PLOT } from './dungeon/config'

// The protocol enums are const enums in the SDK typings: no runtime export.
const BLEND_ALPHA = 0 as PBParticleSystem_BlendMode
const BLEND_ADD = 1 as PBParticleSystem_BlendMode
const PLAYING = 0 as PBParticleSystem_PlaybackState
const WORLD_SPACE = 1 as PBParticleSystem_SimulationSpace

const TEX_BASE = 'images/fx/sea_base.png'
const TEX_NORMAL = 'images/fx/sea_normal.png'
const TEX_CRESTS = 'images/fx/sea_crests.png'
const TEX_FOAM_RING = 'images/fx/foam_ring.png'
const TEX_FOAM_EDGE = 'images/fx/foam_edge.png'
const TEX_WAVE_SHEET = 'images/fx/wave_sheet.png'
/** 3 x 3 sheet of a splash going up (the Foundation's water_plane smart item, after Genesis Plaza's pond). */
const TEX_SPLASH = 'images/fx/splash_burst.png'
const TEX_SPARK = 'images/fx/sparkle.png'
const TEX_MIST = 'images/fx/mist.png'
const SURF_LOOP = 'sounds/coast_surf.wav'

/** The water's surface, this far under the decks. Every cliff and piling reaches below it. */
export const SEA_BELOW = 5
/**
 * The water covers every parcel (config PLOT), half a metre inside the edges:
 * the plot runs 80 m past the islets on every side, so the sheets end where
 * the Explorer would clip them anyway, out past what the camera can see, and
 * the sea reads as open water, not a pool with a rim of sky.
 */
const SEA_SIZE = Math.min(PLOT.maxX - PLOT.minX, PLOT.maxZ - PLOT.minZ) - 1
const SEA_CENTRE = { x: (PLOT.minX + PLOT.maxX) / 2, z: (PLOT.minZ + PLOT.maxZ) / 2 }
/** Metres per repeat of the water texture. */
const SEA_TILE = 48
/**
 * The reflective layers: metres per repeat of their ripples. Big tiles, none a
 * multiple of another, alternating the two fields: a repeat the eye can find
 * reads as panels, and three unrelated repeats hide each other's.
 */
//
// This is the Foundation's water_plane smart item (creator-hub asset-packs,
// after Genesis Plaza's pond and the fishing-islands scene) laid over our
// base: their baked pool normal map, their teal at their alpha, 38 repeats per
// 512 m, five sheets a metre deep in all, alternating turns so no two share a
// grid, each drifting its own way and bobbing on its own period. Stylised,
// like the Synty rock it laps against; a noisy "real" ocean fought the kit.
const TEX_POOL = 'images/fx/pool_normal.png'
const POOL_TILE = 512 / 38
const LAYERS = [
  { above: 0.02, ripple: 38 / 38, yaw: 0, drift: Vector2.create(1, 0.35), bobSeconds: 5, fromTop: false },
  { above: 0.46, ripple: 38 / 36, yaw: 90, drift: Vector2.create(-0.55, 1), bobSeconds: 5.6, fromTop: true },
  { above: 0.71, ripple: 38 / 40, yaw: 180, drift: Vector2.create(0.8, -0.6), bobSeconds: 6.2, fromTop: false },
  { above: 0.87, ripple: 38 / 37, yaw: 270, drift: Vector2.create(-1, -0.3), bobSeconds: 5.3, fromTop: true },
  { above: 1.02, ripple: 38 / 39, yaw: 45, drift: Vector2.create(0.25, -1), bobSeconds: 6.8, fromTop: false }
]
const LAYER_COLOR = Color4.create(0.1765, 0.4667, 0.4431, 0.5333)
/** Each layer rises and falls this far, on its own period, so the five never breathe in step. */
const BOB = 0.05
/** The water's own light, so it reads at night without going grey. */
const WATER_GLOW = Color3.create(0.3, 0.5, 0.55)
const FOAM = Color3.create(0.93, 0.98, 1)
/** Flipbook: 8 x 8 frames of a breaking wave, played once over a burst's life. */
const SHEET_TILES = 8
const BURST_LIFE = 2.4
/** Where the cliff foot stands out from an islet's edge (the cliffs hang pushed outward). */
const FOOT_OUT = 5
/** Width of the standing-foam band along a cliff foot, centred on it. */
const FOOT_FOAM_WIDTH = 7
/** Metres of cliff foot per breaker a second (a 35 m side breaks about once a second). */
const BREAK_METRES = 35
/** The pier pilings: where the two poles stand across each 5 m deck module, and how thick. */
const PILING_SPREAD = 2.45
const PILING_RADIUS = 0.6

export type SeaBox = { x: number; z: number; w: number; d: number; pier?: boolean }
/** A rock standing in the water: centre and the radius of its foot at the surface. */
export type SeaRock = { x: number; z: number; r: number }
type Rect = { minX: number; maxX: number; minZ: number; maxZ: number }

let root: Entity | undefined

/** Everything the sea draws or plays, for the preloader. */
export const SEA_ASSETS = [TEX_BASE, TEX_NORMAL, TEX_POOL, TEX_CRESTS, TEX_FOAM_RING, TEX_FOAM_EDGE, TEX_WAVE_SHEET, TEX_SPLASH, TEX_SPARK, TEX_MIST, SURF_LOOP]

/** `floorY`: the decks' height; `boxes`: islets and piers in metres; `rocks`: the backdrop's sea stacks and wrecks. */
export function buildSea(floorY: number, boxes: SeaBox[], rocks: SeaRock[]) {
  if (root !== undefined) return
  root = engine.addEntity()
  Transform.create(root, { position: Vector3.Zero() })
  const base = floorY - SEA_BELOW
  surface(base)
  for (const layer of LAYERS) reflective(base + layer.above, layer)
  // Everything that floats sits on the top sheet at the top of its bob.
  const y = base + LAYERS[LAYERS.length - 1].above + BOB
  crests(y + 0.05, 36, 0.8, Vector2.create(0.8, 0.6), 0.02)
  crests(y + 0.1, 52, 0.45, Vector2.create(-0.3, 1), 0.013)
  // The sparks only where the islets are (and a little round them): the open sea beyond is out of sight.
  const reach = 20
  glints(y + 0.3, {
    minX: Math.min(...boxes.map((b) => b.x)) - reach, maxX: Math.max(...boxes.map((b) => b.x + b.w)) + reach,
    minZ: Math.min(...boxes.map((b) => b.z)) - reach, maxZ: Math.max(...boxes.map((b) => b.z + b.d)) + reach
  })
  haze(y + 2)
  surf()
  for (const b of boxes) {
    const rect = { minX: b.x, maxX: b.x + b.w, minZ: b.z, maxZ: b.z + b.d }
    if (b.pier) pilings(rect, y)
    else shore(rect, y, boxes)
  }
  for (const rock of rocks) {
    foamRing(rock.x, rock.z, rock.r, y)
    if (rock.r >= 2) rockBreakers(rock, y)
  }
}

export function clearSea() {
  if (root === undefined) return
  engine.removeEntityWithChildren(root)
  root = undefined
}

// --- the water -----------------------------------------------------------------

/** A plane over the whole plot, half a metre inside the edges, flat at `y`. */
function sheet(y: number, uvRepeat: number): Entity {
  const size = SEA_SIZE
  const e = engine.addEntity()
  Transform.create(e, {
    position: Vector3.create(SEA_CENTRE.x, y, SEA_CENTRE.z),
    rotation: Quaternion.fromEulerDegrees(90, 0, 0),
    scale: Vector3.create(size, size, 1),
    parent: root
  })
  const u = uvRepeat
  MeshRenderer.setPlane(e, [0, 0, u, 0, u, u, 0, u, 0, 0, u, 0, u, u, 0, u])
  return e
}

function surface(y: number) {
  const e = sheet(y, SEA_SIZE / SEA_TILE)
  const base = Material.Texture.Common({ src: TEX_BASE, wrapMode: TextureWrapMode.TWM_REPEAT })
  Material.setPbrMaterial(e, {
    texture: base,
    bumpTexture: Material.Texture.Common({ src: TEX_NORMAL, wrapMode: TextureWrapMode.TWM_REPEAT }),
    emissiveTexture: base,
    emissiveColor: WATER_GLOW,
    emissiveIntensity: 0.55,
    metallic: 0.05,
    roughness: 0.22,
    specularIntensity: 1.3,
    castShadows: false
  })
  Tween.setTextureMoveContinuous(e, Vector2.create(0.7, 1), 0.009)
}

/**
 * A mirror-like sheet of water: no albedo texture, a translucent teal, all
 * metal and no roughness, so what it shows is the sky and the sun bent by its
 * normal map; the map drifts one way and the whole sheet bobs. Five of these
 * over the dark base, each turned, drifting and bobbing on its own, is the shimmer.
 */
function reflective(y: number, layer: (typeof LAYERS)[number]) {
  // The bob is a Move tween and the drift a TextureMove tween, and an entity has one Tween:
  // the sheet drifts, its parent bobs.
  // The parent also carries the layer's turn, so the sheet's own rotation stays the plain lie-flat.
  const size = SEA_SIZE
  const level = engine.addEntity()
  Transform.create(level, {
    position: Vector3.create(SEA_CENTRE.x, y, SEA_CENTRE.z),
    rotation: Quaternion.fromEulerDegrees(0, layer.yaw, 0),
    parent: root
  })
  const e = engine.addEntity()
  Transform.create(e, { rotation: Quaternion.fromEulerDegrees(90, 0, 0), scale: Vector3.create(size, size, 1), parent: level })
  MeshRenderer.setPlane(e)
  const repeat = size / (POOL_TILE * layer.ripple)
  Material.setPbrMaterial(e, {
    bumpTexture: Material.Texture.Common({ src: TEX_POOL, wrapMode: TextureWrapMode.TWM_REPEAT, tiling: Vector2.create(repeat, repeat) }),
    albedoColor: LAYER_COLOR,
    metallic: 0.8,
    roughness: 0.0001,
    specularIntensity: 1,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
    alphaTest: 0,
    castShadows: false
  })
  const len = Math.hypot(layer.drift.x, layer.drift.y)
  Tween.setTextureMoveContinuous(e, Vector2.create(layer.drift.x / len, layer.drift.y / len), 0.008, TextureMovementType.TMT_OFFSET)
  bob(level, layer.bobSeconds, layer.fromTop)
}

/** Rise and fall for ever: half the period up, half down, from the top or the bottom. */
function bob(e: Entity, seconds: number, fromTop: boolean) {
  const at = Vector3.Zero()
  const up = Vector3.create(0, BOB, 0)
  const half = seconds * 500
  const rise = { duration: half, easingFunction: EasingFunction.EF_EASESINE, mode: Tween.Mode.Move({ start: at, end: up }) }
  const fall = { duration: half, easingFunction: EasingFunction.EF_EASESINE, mode: Tween.Mode.Move({ start: up, end: at }) }
  Tween.create(e, fromTop ? fall : rise)
  TweenSequence.create(e, { sequence: [fromTop ? rise : fall], loop: TweenLoop.TL_RESTART })
}

function crests(y: number, tile: number, alpha: number, drift: Vector2, speed: number) {
  const e = sheet(y, SEA_SIZE / tile)
  const tex = Material.Texture.Common({ src: TEX_CRESTS, wrapMode: TextureWrapMode.TWM_REPEAT })
  Material.setPbrMaterial(e, {
    texture: tex,
    albedoColor: Color4.create(FOAM.r, FOAM.g, FOAM.b, alpha),
    emissiveTexture: tex,
    emissiveColor: FOAM,
    emissiveIntensity: 0.35,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
    alphaTest: 0,
    metallic: 0,
    roughness: 1,
    specularIntensity: 0,
    castShadows: false
  })
  Tween.setTextureMoveContinuous(e, drift, speed)
}

function haze(y: number) {
  const e = sheet(y, SEA_SIZE / 40)
  const tex = Material.Texture.Common({ src: TEX_MIST, wrapMode: TextureWrapMode.TWM_REPEAT })
  Material.setPbrMaterial(e, {
    texture: tex,
    albedoColor: Color4.create(0.8, 0.88, 0.9, 0.16),
    emissiveTexture: tex,
    emissiveColor: Color3.create(0.8, 0.88, 0.9),
    emissiveIntensity: 0.3,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
    alphaTest: 0,
    metallic: 0,
    roughness: 1,
    castShadows: false
  })
  Tween.setTextureMoveContinuous(e, Vector2.create(1, 0.3), 0.006)
}

/** The light catching the chop: a thin scatter of sparks over the water `over`. */
function glints(y: number, over: Rect) {
  const e = engine.addEntity()
  Transform.create(e, { position: Vector3.create((over.minX + over.maxX) / 2, y, (over.minZ + over.maxZ) / 2), parent: root })
  ParticleSystem.create(e, {
    active: true, loop: true, prewarm: true, playbackState: PLAYING,
    rate: 45, maxParticles: 70, lifetime: 1.3, gravity: 0,
    initialSize: { start: 0.25, end: 0.6 },
    sizeOverTime: { start: 0.2, end: 1 },
    initialColor: { start: Color4.create(0.9, 1, 1, 1), end: Color4.create(0.7, 0.95, 1, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 0.9), end: Color4.create(1, 1, 1, 0) },
    initialVelocitySpeed: { start: 0, end: 0 },
    texture: { src: TEX_SPARK },
    blendMode: BLEND_ADD,
    billboard: true,
    shape: { $case: 'box', box: { size: Vector3.create(over.maxX - over.minX, 0.1, over.maxZ - over.minZ) } },
    simulationSpace: WORLD_SPACE
  })
}

function surf() {
  const e = engine.addEntity()
  Transform.create(e, { position: Vector3.create(SEA_CENTRE.x, 0, SEA_CENTRE.z), parent: root })
  AudioSource.create(e, { audioClipUrl: SURF_LOOP, playing: true, loop: true, volume: 0.4, global: true })
}

// --- where the water meets the rock --------------------------------------------

/** A flat textured quad at `y`, `length` along its local x (turned by `yaw`), `width` across. */
function foamQuad(x: number, z: number, y: number, length: number, width: number, yaw: number, src: string, uRepeat: number, alpha: number): Entity {
  const e = engine.addEntity()
  Transform.create(e, {
    position: Vector3.create(x, y, z),
    rotation: Quaternion.fromEulerDegrees(90, yaw, 0),
    scale: Vector3.create(length, width, 1),
    parent: root
  })
  // Vertices run bottom-left, top-left, top-right, bottom-right: u along the length, v across.
  const u = uRepeat
  MeshRenderer.setPlane(e, [0, 0, 0, 1, u, 1, u, 0, 0, 0, 0, 1, u, 1, u, 0])
  const tex = Material.Texture.Common({ src, wrapMode: TextureWrapMode.TWM_REPEAT })
  Material.setPbrMaterial(e, {
    texture: tex,
    albedoColor: Color4.create(FOAM.r, FOAM.g, FOAM.b, alpha),
    emissiveTexture: tex,
    emissiveColor: FOAM,
    emissiveIntensity: 0.4,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
    alphaTest: 0,
    metallic: 0,
    roughness: 1,
    specularIntensity: 0,
    castShadows: false
  })
  return e
}

/** Standing foam and breakers along the four cliff feet of an islet (none where another islet or a pier abuts). */
function shore(islet: Rect, y: number, boxes: SeaBox[]) {
  const inside = (x: number, z: number) => boxes.some((b) => x > b.x && x < b.x + b.w && z > b.z && z < b.z + b.d)
  const cx = (islet.minX + islet.maxX) / 2
  const cz = (islet.minZ + islet.maxZ) / 2
  const w = islet.maxX - islet.minX
  const d = islet.maxZ - islet.minZ
  const sides = [
    { x: cx, z: islet.maxZ + FOOT_OUT, length: w, yaw: 0, out: Vector3.create(0, 0, 1) },
    { x: cx, z: islet.minZ - FOOT_OUT, length: w, yaw: 0, out: Vector3.create(0, 0, -1) },
    { x: islet.maxX + FOOT_OUT, z: cz, length: d, yaw: 90, out: Vector3.create(1, 0, 0) },
    { x: islet.minX - FOOT_OUT, z: cz, length: d, yaw: 90, out: Vector3.create(-1, 0, 0) }
  ]
  for (const side of sides) {
    // Walk the side in 5 m steps; where a pier or another islet runs into it
    // there is deck or rock, not open water, so the foam runs between those.
    const along = side.yaw === 0 ? Vector3.create(1, 0, 0) : Vector3.create(0, 0, 1)
    const steps = Math.round(side.length / 5)
    let run: { from: number; to: number } | null = null
    const flush = () => {
      if (!run) return
      const mid = (run.from + run.to) / 2 - side.length / 2
      const length = run.to - run.from + FOOT_OUT
      const x = side.x + along.x * mid
      const z = side.z + along.z * mid
      const quad = foamQuad(x, z, y + 0.16, length, FOOT_FOAM_WIDTH, side.yaw, TEX_FOAM_EDGE, length / 24, 0.75)
      Tween.setTextureMoveContinuous(quad, Vector2.create(1, 0), 0.004)
      breakers(x, z, y, side.yaw, length - 4, 5, side.out, true)
      run = null
    }
    for (let i = 0; i < steps; i++) {
      const at = (i + 0.5) * 5 - side.length / 2
      const px = side.x + along.x * at
      const pz = side.z + along.z * at
      const open = !inside(px + side.out.x * 3, pz + side.out.z * 3) && !inside(px - side.out.x * (FOOT_OUT - 1), pz - side.out.z * (FOOT_OUT - 1))
      if (!open) { flush(); continue }
      if (run) run.to = (i + 1) * 5
      else run = { from: i * 5, to: (i + 1) * 5 }
    }
    flush()
  }
}

/** The collar of foam round a rock or piling standing in the water. */
function foamRing(x: number, z: number, r: number, y: number) {
  // The ring texture's foot sits at a fifth of the quad's width.
  const size = r / 0.2
  foamQuad(x, z, y + 0.14, size, size, 0, TEX_FOAM_RING, 1, 0.85)
}

/** Foam collars round the two poles under every module of a pier. */
function pilings(pier: Rect, y: number) {
  const alongZ = pier.maxX - pier.minX <= 5
  const length = alongZ ? pier.maxZ - pier.minZ : pier.maxX - pier.minX
  const across = alongZ ? (pier.minX + pier.maxX) / 2 : (pier.minZ + pier.maxZ) / 2
  for (let i = 0; i < length / 5; i++) {
    const along = (alongZ ? pier.minZ : pier.minX) + 2.5 + i * 5
    for (const side of [-1, 1]) {
      const x = alongZ ? across + side * PILING_SPREAD : along
      const z = alongZ ? along : across + side * PILING_SPREAD
      foamRing(x, z, PILING_RADIUS, y)
    }
  }
}

/** Breakers all round a rock: bursts across its foot, spray over it. */
function rockBreakers(rock: SeaRock, y: number) {
  breakers(rock.x, rock.z, y, 0, rock.r * 1.6, rock.r * 1.6, undefined, false)
}

/**
 * Waves breaking along a stretch of rock: flat flipbook bursts on the water
 * (a wave breaking seen from above), a puff of spray thrown up over each, and
 * droplets that fall back. `length` runs along local x turned by `yaw`;
 * `depth` across it. `out`: the open-water side, which the spray leans toward.
 * `drops`: droplets too (the islets' shores, nearest the camera; not every far rock).
 */
function breakers(x: number, z: number, y: number, yaw: number, length: number, depth: number, out: Vector3 | undefined, drops: boolean) {
  const rate = Math.max(0.25, length / BREAK_METRES)
  const live = Math.ceil(rate * BURST_LIFE) + 2
  // The bursts: flat quads, playing the sheet once each, slightly over the water so they draw on top of it.
  const burst = engine.addEntity()
  Transform.create(burst, { position: Vector3.create(x, y + 0.22, z), rotation: Quaternion.fromEulerDegrees(0, yaw, 0), parent: root })
  watchEmitter(burst, x, z)
  ParticleSystem.create(burst, {
    active: true, loop: true, prewarm: true, playbackState: PLAYING,
    rate, maxParticles: live, lifetime: BURST_LIFE, gravity: 0,
    initialSize: { start: 5.5, end: 8.5 },
    sizeOverTime: { start: 0.85, end: 1.25 },
    initialRotation: Quaternion.fromEulerDegrees(90, yaw, 0),
    initialColor: { start: Color4.create(1, 1, 1, 1), end: Color4.create(FOAM.r, FOAM.g, FOAM.b, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 0.95), end: Color4.create(1, 1, 1, 0) },
    initialVelocitySpeed: { start: 0, end: 0 },
    texture: { src: TEX_WAVE_SHEET },
    spriteSheet: { tilesX: SHEET_TILES, tilesY: SHEET_TILES, framesPerSecond: (SHEET_TILES * SHEET_TILES) / BURST_LIFE },
    blendMode: BLEND_ALPHA,
    billboard: false,
    shape: { $case: 'box', box: { size: Vector3.create(length, 0.1, depth) } },
    simulationSpace: WORLD_SPACE
  })
  // Spray: the box lies flat and throws its particles up its local z, so the
  // emitter is tipped to point that at the sky; the open-water side leans it.
  const lean = out ? Vector3.scale(out, 0.9) : Vector3.Zero()
  const spray = engine.addEntity()
  Transform.create(spray, { position: Vector3.create(x, y + 0.3, z), rotation: Quaternion.fromEulerDegrees(-90, yaw, 0), parent: root })
  watchEmitter(spray, x, z)
  ParticleSystem.create(spray, {
    active: true, loop: true, prewarm: true, playbackState: PLAYING,
    rate: rate * 1.5, maxParticles: Math.ceil(rate * 1.5 * 1.2) + 2, lifetime: 1.1, gravity: 0,
    additionalForce: Vector3.create(lean.x * 0.3, 0, lean.z * 0.3),
    initialSize: { start: 3.5, end: 5.5 },
    sizeOverTime: { start: 0.9, end: 1.15 },
    initialColor: { start: Color4.create(1, 1, 1, 1), end: Color4.create(FOAM.r, FOAM.g, FOAM.b, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 0.95), end: Color4.create(1, 1, 1, 0.6) },
    initialVelocitySpeed: { start: 0.2, end: 0.5 },
    texture: { src: TEX_SPLASH },
    spriteSheet: { tilesX: 3, tilesY: 3, framesPerSecond: 9 / 1.1 },
    blendMode: BLEND_ALPHA,
    billboard: true,
    shape: { $case: 'box', box: { size: Vector3.create(length, depth, 0.2) } },
    simulationSpace: WORLD_SPACE
  })
  if (!drops) return
  const droplets = engine.addEntity()
  Transform.create(droplets, { position: Vector3.create(x, y + 0.3, z), rotation: Quaternion.fromEulerDegrees(-90, yaw, 0), parent: root })
  watchEmitter(droplets, x, z)
  ParticleSystem.create(droplets, {
    active: true, loop: true, prewarm: true, playbackState: PLAYING,
    rate: rate * 10, maxParticles: Math.ceil(rate * 10 * 1.2) + 4, lifetime: 1.2, gravity: 1.1,
    additionalForce: Vector3.create(lean.x * 0.5, 0, lean.z * 0.5),
    initialSize: { start: 0.12, end: 0.3 },
    sizeOverTime: { start: 1, end: 0.5 },
    initialColor: { start: Color4.create(1, 1, 1, 1), end: Color4.create(0.8, 0.95, 1, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 0.9), end: Color4.create(1, 1, 1, 0) },
    initialVelocitySpeed: { start: 4, end: 6.5 },
    texture: { src: TEX_SPARK },
    blendMode: BLEND_ADD,
    billboard: true,
    shape: { $case: 'box', box: { size: Vector3.create(length, depth, 0.2) } },
    simulationSpace: WORLD_SPACE
  })
}

