// The Drowned Coast's set pieces on Blackbeard's deck (src/dungeon/coast.ts,
// the Wreck): presentation only, the client's alone.
//
//   rocking   the flagship's hull (backdrop COAST_LAYOUT, tagged `hull`) and
//             what stands tall on her deck (the masts, the crow's nest, the
//             colours: furniture tagged `ship_sway_*`) roll and pitch together
//             on the sea's period. The deck itself is the room's floor and
//             stays put under the party's feet; the rail and the hull's
//             bulwarks moving against it is the ship working in the swell.
//   washes    every few seconds a wave comes over one rail and runs across the
//             deck to the other: a band of foam sweeping the planks, spray
//             thrown up where it comes aboard, and the deck left awash, a
//             sheet of water over the planks that drains away.
//   tentacles the Kraken under the ship (src/dungeonEnemies.ts, the Coast
//             section, `hazard: 'tentacles'`): the host marks a spot on the
//             deck and after the wind-up an arm bursts up through the planks
//             there, whips, and sinks back. The mark, the splinters and the
//             arm are drawn here from the host's message (presentDeckTentacle).
//   voices    the places' sounds (COAST_VOICES): gulls, the ship's timbers, the
//             cave's water, the bell buoys, each faded by the player's distance
//             through src/ambience.ts; and the Coast's hour on the sky.

import {
  engine, Entity, GltfContainer, Material, MaterialTransparencyMode, MeshRenderer, ParticleSystem, PBParticleSystem_BlendMode,
  PBParticleSystem_PlaybackState, PBParticleSystem_SimulationSpace, SkyboxTime, TextureWrapMode, Transform, VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { watchVoice } from './ambience'
import { backdropEntity } from './backdrop'
import { createDecal, Decal, destroyDecal, fxGlitter, fxMagicBurst, fxSlam, fxSound, fxWoodHit, updateDecal } from './combatFx'
import { getDungeonState, onDungeonLoaded } from './dungeon'
import { floorLift } from './dungeon/config'
import { kickCrawlerCamera } from './dungeon/crawlerCamera'
import { KIT } from './dungeon/kit'
import { isHeadless } from './multiplayer'
import { getPlayerCombatPose } from './playerCharacter'

const BLEND_ALPHA = 0 as PBParticleSystem_BlendMode
const PLAYING = 0 as PBParticleSystem_PlaybackState
const WORLD_SPACE = 1 as PBParticleSystem_SimulationSpace

const TEX_FOAM_EDGE = 'images/fx/foam_edge.png'
const TEX_SPLASH = 'images/fx/splash_burst.png'

/** The deck in metres (src/dungeon/coast.ts K): the washes run across it north to south and back. */
const DECK = { minX: 90, maxX: 145, minZ: 10, maxZ: 30 }
/** The ship's roll (about her length, world x) and pitch (world z) in degrees, and their periods in seconds. */
const ROLL = { degrees: 1.3, period: 7.2 }
const PITCH = { degrees: 0.45, period: 11.5 }
/** A wave comes aboard this often, crosses the deck in this long, and the deck drains in this long after. */
const WASH_EVERY = 7.5
const WASH_CROSS = 2.8
const WASH_DRAIN = 4.5
/** The foam band's depth across the deck and how far past the rails it starts and ends. */
const WASH_DEPTH = 6
const WASH_OVERRUN = 3

type Wash = { dir: 1 | -1; age: number; kicked: boolean }

/**
 * The places' voices (scripts/build-coast-sounds.py), each heard within `near`
 * metres of its spot and gone by `far` (src/ambience.ts watchVoice sets the
 * level from the player's distance; the surf itself is global, src/sea.ts).
 * Gulls over the landing, the reef, the shelf and the boneyard; the flagship's
 * timbers at her masts and the dock's pilings; water in the cave and the hoard;
 * the bell buoys riding in the channels (backdrop COAST_LAYOUT).
 */
const COAST_VOICES: Array<{ src: string; x: number; z: number; volume: number; near: number; far: number }> = [
  { src: 'sounds/coast_gulls.mp3', x: 215, z: 212, volume: 0.45, near: 14, far: 50 },
  { src: 'sounds/coast_gulls.mp3', x: 172, z: 198, volume: 0.35, near: 12, far: 45 },
  { src: 'sounds/coast_gulls.mp3', x: 40, z: 28, volume: 0.4, near: 16, far: 55 },
  { src: 'sounds/coast_gulls.mp3', x: 178, z: 26, volume: 0.35, near: 14, far: 50 },
  { src: 'sounds/coast_timbers.mp3', x: 106, z: 20, volume: 0.5, near: 10, far: 34 },
  { src: 'sounds/coast_timbers.mp3', x: 129, z: 20, volume: 0.5, near: 10, far: 34 },
  { src: 'sounds/coast_timbers.mp3', x: 27, z: 88, volume: 0.3, near: 10, far: 30 },
  { src: 'sounds/coast_cave.mp3', x: 112, z: 92, volume: 0.6, near: 18, far: 42 },
  { src: 'sounds/coast_cave.mp3', x: 177, z: 92, volume: 0.4, near: 12, far: 32 },
  { src: 'sounds/coast_buoy.mp3', x: 212, z: 196, volume: 0.35, near: 8, far: 48 },
  { src: 'sounds/coast_buoy.mp3', x: 42, z: 56, volume: 0.35, near: 8, far: 48 },
  { src: 'sounds/coast_buoy.mp3', x: 185, z: 142, volume: 0.3, near: 8, far: 44 }
]
/** Four in the afternoon, in the skybox's seconds (0 midnight, 36000 noon). */
const COAST_SKY_TIME = 57600
let skySet = false
const voices: Entity[] = []
/** The voices' files, for the Coast's preload (backdrop backdropAssets). */
export const COAST_VOICE_ASSETS = [...new Set(COAST_VOICES.map((v) => v.src))]

type Tentacle = {
  at: Vector3
  radius: number
  windup: number
  age: number
  decal: Decal
  arm?: Entity
  yaw: number
  whipTo: number
  burst: boolean
}

/** The arm's model is the kit's 27 m sea prop; this much of it comes up through the planks. */
const ARM_FIT = 0.14
const ARM_UP = 0.28
const ARM_WHIP = 0.6
const ARM_DOWN = 0.55

let root: Entity | undefined
let floorY = 0
let hull: Entity | undefined
let hullBase = Quaternion.Identity()
const swayers: Array<{ entity: Entity; base: Quaternion }> = []
let foam: Entity | undefined
let awash: Entity | undefined
let awashAlpha = -1
let sprayNorth: Entity | undefined
let spraySouth: Entity | undefined
let sprayOff = 0
let wash: Wash | undefined
let washIn = 3
let nextDir: 1 | -1 = 1
let drained = WASH_DRAIN
const tentacles: Tentacle[] = []
let elapsed = 0
let systemAdded = false

export function initializeCoastSet() {
  if (systemAdded || isHeadless()) return
  systemAdded = true
  engine.addSystem(update)
  onDungeonLoaded((state) => {
    clear()
    if (state.style.id === 'coast') build()
  })
}

function build() {
  const state = getDungeonState()
  floorY = floorLift(state.style)
  root = engine.addEntity()
  Transform.create(root, { position: Vector3.Zero() })
  // The hull and the deck's tall pieces: their rotations as placed are the base the sway is laid over.
  hull = backdropEntity('hull')
  if (hull !== undefined) hullBase = { ...Transform.get(hull).rotation }
  swayers.length = 0
  const tagged = state.instance?.tagged ?? {}
  for (const [tag, entity] of Object.entries(tagged)) {
    if (!tag.startsWith('ship_sway_')) continue
    const t = Transform.getOrNull(entity)
    if (t) swayers.push({ entity, base: { ...t.rotation } })
  }
  foam = foamBand()
  awash = deckWater()
  sprayNorth = spray(DECK.minZ)
  spraySouth = spray(DECK.maxZ)
  washIn = 3
  wash = undefined
  drained = WASH_DRAIN
  for (const v of COAST_VOICES) {
    const e = engine.addEntity()
    watchVoice(e, v.src, v.x, v.z, v.volume, v.near, v.far)
    voices.push(e)
  }
  // The Coast's hour: late afternoon, the light low over the water (the world's own clock comes back with the hall).
  SkyboxTime.createOrReplace(engine.RootEntity, { fixedTime: COAST_SKY_TIME })
  skySet = true
}

function clear() {
  for (const t of tentacles) {
    destroyDecal(t.decal)
    if (t.arm !== undefined) engine.removeEntity(t.arm)
  }
  tentacles.length = 0
  swayers.length = 0
  hull = undefined
  foam = awash = sprayNorth = spraySouth = undefined
  awashAlpha = -1
  wash = undefined
  for (const e of voices) engine.removeEntity(e)
  voices.length = 0
  if (skySet) {
    skySet = false
    if (SkyboxTime.has(engine.RootEntity) && SkyboxTime.get(engine.RootEntity).fixedTime === COAST_SKY_TIME) SkyboxTime.deleteFrom(engine.RootEntity)
  }
  if (root === undefined) return
  engine.removeEntityWithChildren(root)
  root = undefined
}

/** A flat plane lying on the deck, `w` along x by `d` along z, its texture repeated `u` times along it. */
function flat(y: number, w: number, d: number, u: number): Entity {
  const e = engine.addEntity()
  Transform.create(e, {
    position: Vector3.create((DECK.minX + DECK.maxX) / 2, y, (DECK.minZ + DECK.maxZ) / 2),
    rotation: Quaternion.fromEulerDegrees(90, 0, 0),
    scale: Vector3.create(w, d, 1),
    parent: root
  })
  MeshRenderer.setPlane(e, [0, 0, u, 0, u, 1, 0, 1, 0, 0, u, 0, u, 1, 0, 1])
  VisibilityComponent.create(e, { visible: false })
  return e
}

/** The band of foam that sweeps the deck: the sea's shore foam, repeated along the ship. */
function foamBand(): Entity {
  const e = flat(floorY + 0.1, DECK.maxX - DECK.minX + 2, WASH_DEPTH, 9)
  const tex = Material.Texture.Common({ src: TEX_FOAM_EDGE, wrapMode: TextureWrapMode.TWM_REPEAT })
  Material.setPbrMaterial(e, {
    texture: tex, emissiveTexture: tex,
    albedoColor: Color4.create(0.92, 0.97, 1, 0.9), emissiveColor: Color3.create(0.5, 0.6, 0.65), emissiveIntensity: 0.6,
    metallic: 0, roughness: 0.4, transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false
  })
  return e
}

/** The deck awash: a sheet of sea over the planks, there after a wave and gone as it drains. */
function deckWater(): Entity {
  const e = flat(floorY + 0.045, DECK.maxX - DECK.minX, DECK.maxZ - DECK.minZ, 1)
  Material.setPbrMaterial(e, {
    albedoColor: Color4.create(0.22, 0.5, 0.56, 0), emissiveColor: Color3.create(0.1, 0.3, 0.34), emissiveIntensity: 0.4,
    metallic: 0.6, roughness: 0.08, specularIntensity: 1.4, transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false
  })
  return e
}

/** Spray along one rail: a burst of the sea's splash sheet thrown up over the deck as a wave comes aboard. */
function spray(z: number): Entity {
  const e = engine.addEntity()
  const inward = z < (DECK.minZ + DECK.maxZ) / 2 ? 1 : -1
  Transform.create(e, { position: Vector3.create((DECK.minX + DECK.maxX) / 2, floorY + 0.4, z), rotation: Quaternion.fromEulerDegrees(-90, 0, 0), parent: root })
  ParticleSystem.create(e, {
    active: false, loop: true, prewarm: false, playbackState: PLAYING,
    rate: 26, maxParticles: 40, lifetime: 1.1, gravity: 0,
    additionalForce: Vector3.create(0, 0, inward * 0.6),
    initialSize: { start: 3.2, end: 5 },
    sizeOverTime: { start: 0.9, end: 1.2 },
    initialColor: { start: Color4.create(1, 1, 1, 1), end: Color4.create(0.9, 0.97, 1, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 0.95), end: Color4.create(1, 1, 1, 0) },
    initialVelocitySpeed: { start: 0.4, end: 0.9 },
    texture: { src: TEX_SPLASH },
    spriteSheet: { tilesX: 3, tilesY: 3, framesPerSecond: 9 / 1.1 },
    blendMode: BLEND_ALPHA,
    billboard: true,
    shape: { $case: 'box', box: { size: Vector3.create(DECK.maxX - DECK.minX, 0.6, 0.3) } },
    simulationSpace: WORLD_SPACE
  })
  return e
}

function ease(x: number): number {
  const k = Math.max(0, Math.min(1, x))
  return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2
}

function onDeck(p: Vector3): boolean {
  return p.x >= DECK.minX && p.x <= DECK.maxX && p.z >= DECK.minZ && p.z <= DECK.maxZ && Math.abs(p.y - floorY) < 3
}

function update(deltaTime: number) {
  const dt = Number.isFinite(deltaTime) ? Math.min(0.1, Math.max(0, deltaTime)) : 0
  if (root === undefined) return
  elapsed += dt
  tickSway()
  tickWash(dt)
  tickTentacles(dt)
}

/** The ship working in the swell: one tilt for the hull and everything tall on her deck. */
function tickSway() {
  const roll = Math.sin((elapsed * Math.PI * 2) / ROLL.period) * ROLL.degrees
  const pitch = Math.sin((elapsed * Math.PI * 2) / PITCH.period + 1.3) * PITCH.degrees
  const tilt = Quaternion.fromEulerDegrees(roll, 0, pitch)
  if (hull !== undefined) {
    const t = Transform.getMutableOrNull(hull)
    if (t) t.rotation = Quaternion.multiply(tilt, hullBase)
  }
  for (const s of swayers) {
    const t = Transform.getMutableOrNull(s.entity)
    if (t) t.rotation = Quaternion.multiply(tilt, s.base)
  }
}

function tickWash(dt: number) {
  if (foam === undefined || awash === undefined) return
  if (!wash) {
    washIn -= dt
    if (washIn <= 0) {
      wash = { dir: nextDir, age: 0, kicked: false }
      nextDir = nextDir === 1 ? -1 : 1
      washIn = WASH_EVERY + Math.random() * 2
      drained = 0
      VisibilityComponent.getMutable(foam).visible = true
      const rail = wash.dir === 1 ? sprayNorth : spraySouth
      if (rail !== undefined) ParticleSystem.getMutable(rail).active = true
      sprayOff = 0.8
    }
  }
  if (sprayOff > 0) {
    sprayOff -= dt
    if (sprayOff <= 0) {
      for (const rail of [sprayNorth, spraySouth]) if (rail !== undefined) ParticleSystem.getMutable(rail).active = false
    }
  }
  if (wash) {
    wash.age += dt
    const k = Math.min(1, wash.age / WASH_CROSS)
    const span = DECK.maxZ - DECK.minZ + WASH_OVERRUN * 2
    const from = wash.dir === 1 ? DECK.minZ - WASH_OVERRUN : DECK.maxZ + WASH_OVERRUN
    const z = from + wash.dir * span * ease(k)
    const t = Transform.getMutable(foam)
    t.position = Vector3.create((DECK.minX + DECK.maxX) / 2, floorY + 0.1, z)
    // The band thins as it crosses; it is gone by the far rail.
    const alpha = Math.min(1, wash.age / 0.3) * (1 - k * k) * 0.9
    const m = Material.getMutable(foam)
    if (m.material?.$case === 'pbr') m.material.pbr.albedoColor = Color4.create(0.92, 0.97, 1, alpha)
    const local = getPlayerCombatPose()
    if (local && !wash.kicked && onDeck(local.position) && (wash.dir === 1 ? z >= local.position.z : z <= local.position.z)) {
      wash.kicked = true
      kickCrawlerCamera(Vector3.create(0, -0.14, wash.dir * 0.22))
      fxGlitter(Vector3.create(local.position.x, local.position.y + 0.3, local.position.z), Color4.create(0.85, 0.95, 1, 1))
    }
    if (k >= 1) {
      wash = undefined
      VisibilityComponent.getMutable(foam).visible = false
    }
  }
  // The deck is left awash behind the wave and drains.
  drained = Math.min(WASH_DRAIN, drained + dt)
  const crossing = wash ? Math.min(1, wash.age / WASH_CROSS) : 1
  const target = wash ? 0.42 * crossing : 0.42 * (1 - drained / WASH_DRAIN)
  if (Math.abs(target - awashAlpha) > 0.01) {
    awashAlpha = target
    VisibilityComponent.getMutable(awash).visible = target > 0.015
    const m = Material.getMutable(awash)
    if (m.material?.$case === 'pbr') m.material.pbr.albedoColor = Color4.create(0.22, 0.5, 0.56, target)
  }
}

// --- the Kraken's arms through the deck ---------------------------------------------------------

/**
 * The host has marked the deck (src/dungeonEnemies.ts, fx `burst`): a cracked
 * ring where the planks will give, then the arm. `windup` is the host's clock
 * to the blow, so the ring fills as it does.
 */
export function presentDeckTentacle(at: Vector3, radius: number, windup: number) {
  if (root === undefined) return
  const decal = createDecal('crack')
  tentacles.push({ at: Vector3.create(at.x, floorY, at.z), radius, windup, age: 0, decal, yaw: Math.random() * 360, whipTo: (Math.random() - 0.5) * 50, burst: false })
  fxSound('thunk_wood', 0.5)
}

function tickTentacles(dt: number) {
  for (let i = tentacles.length - 1; i >= 0; i--) {
    const t = tentacles[i]
    t.age += dt
    if (t.age < t.windup) {
      updateDecal(t.decal, true, t.at, t.radius, t.age / t.windup, Color3.create(0.25, 0.95, 0.8))
      continue
    }
    if (!t.burst) {
      t.burst = true
      updateDecal(t.decal, false)
      // The planks go: splinters, a slam of spray, and the arm up through the hole.
      for (let n = 0; n < 3; n++) {
        const a = Math.random() * Math.PI * 2
        fxWoodHit(Vector3.create(t.at.x + Math.sin(a) * 0.6, t.at.y + 0.3, t.at.z + Math.cos(a) * 0.6), true, false)
      }
      fxSlam(t.at, t.radius)
      fxMagicBurst(Vector3.create(t.at.x, t.at.y + 0.4, t.at.z), Color4.create(0.6, 0.95, 0.9, 1), 0.9)
      fxSound('slam', 0.8)
      fxSound('thunk_wood', 1)
      const arm = engine.addEntity()
      Transform.create(arm, {
        position: Vector3.create(t.at.x, floorY - KIT.coast_tentacle.size[1] * ARM_FIT, t.at.z),
        rotation: Quaternion.fromEulerDegrees(0, t.yaw, 0),
        scale: Vector3.create(ARM_FIT, ARM_FIT, ARM_FIT),
        parent: root
      })
      GltfContainer.create(arm, { src: KIT.coast_tentacle.src })
      t.arm = arm
      const local = getPlayerCombatPose()
      if (local) {
        const d = Vector3.distance(local.position, t.at)
        if (d < 12) kickCrawlerCamera(Vector3.create(0, -Math.max(0.12, 0.45 - d * 0.03), 0.15))
      }
    }
    const since = t.age - t.windup
    const height = KIT.coast_tentacle.size[1] * ARM_FIT
    if (t.arm === undefined) continue
    const tr = Transform.getMutable(t.arm)
    if (since < ARM_UP) {
      const k = ease(since / ARM_UP)
      tr.position = Vector3.create(t.at.x, floorY - height + (height - 0.2) * k, t.at.z)
      tr.rotation = Quaternion.fromEulerDegrees(0, t.yaw, 0)
    } else if (since < ARM_UP + ARM_WHIP) {
      // The whip: over and back, the slap landing halfway.
      const k = (since - ARM_UP) / ARM_WHIP
      const lean = Math.sin(k * Math.PI) * t.whipTo
      tr.rotation = Quaternion.multiply(Quaternion.fromEulerDegrees(0, t.yaw, 0), Quaternion.fromEulerDegrees(lean, 0, lean * 0.4))
    } else if (since < ARM_UP + ARM_WHIP + ARM_DOWN) {
      const k = ease((since - ARM_UP - ARM_WHIP) / ARM_DOWN)
      tr.position = Vector3.create(t.at.x, floorY - 0.2 - (height - 0.2) * k, t.at.z)
      tr.rotation = Quaternion.fromEulerDegrees(0, t.yaw, 0)
    } else {
      engine.removeEntity(t.arm)
      destroyDecal(t.decal)
      tentacles.splice(i, 1)
    }
  }
}
