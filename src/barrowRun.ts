// The Sleigh Dash on the client (Frostwatch's dress of the Barrow Run): a
// three-lane snow road high above the hall, a reindeer drawing a sleigh with a
// puppet of the hero in it, on the spot, while the road, its snowmen and its
// snowflakes stream toward the camera, and A/D to swap lanes. The race itself
// is src/shared/barrowRun.ts, stepped here for the picture and on the host for
// the truth; the host's word on distance and the meter arrives twice a second
// and the picture leans to it. The real avatar waits boxed in an unseen cage so
// the keys still reach us while the camera is ours.

import {
  AudioSource, engine, Entity, GltfContainer, InputAction, inputSystem, LightSource, MainCamera, Material, MaterialTransparencyMode, MeshCollider, MeshRenderer, ParticleSystem,
  PBParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_PlaybackState, PBParticleSystem_SimulationSpace, PointerEventType, PointerLock, Transform,
  VirtualCamera
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'
import { onNet, sendNet } from './net'
import { localAddress } from './multiplayer'
import { playerDisplayName } from './heroNameTag'
import { fxSound } from './combatFx'
import { setPlayerCharacterSuspended } from './playerCharacter'
import { suspendDungeonCamera, resumeDungeonCamera } from './dungeon'
import { cameraKicksOn } from './dungeon/crawlerCamera'
import { courtyardSpawnCameraTarget, courtyardSpawnPosition } from './courtyard'
import { getEquippedCharacter } from './characterPicker'
import { getCommittedLoadout } from './equipmentState'
import { getCommittedAppearance } from './appearance'
import { destroyEquipmentAvatar, setEquipmentAvatar, setEquipmentMotion } from './equipmentAvatar'
import { KIT } from './dungeon/kit'
import {
  chunkItems, isObstacle, laneOffset, newRunState, RUN_CHUNK, RUN_LANES, RUN_STEP_SECONDS, RUN_STUMBLE_SECONDS,
  RunEvent, RunItem, RunState, runItemBounds, runTierEmbers, runSpeed, stepRun
} from './shared/barrowRun'

/** Where the road sits: well above the hall, inside the parcels, out of every window. */
const ORIGIN = Vector3.create(100, 72, 40)
/** The hero stands this far down the road from the origin; the road is drawn this far ahead. */
const HERO_Z = 8
const AHEAD = 70
const BEHIND = 8
const ROAD_WIDTH = RUN_LANES * 2.2 + 1.6
/** The scenery wraps over this much road: a little more than is ever in sight, and a whole number of every spacing used on it. */
const SPAN = 80
/** The cage the real avatar waits in, beside the road and out of shot. */
const CAGE = Vector3.create(ORIGIN.x + 28, ORIGIN.y, ORIGIN.z + HERO_Z)
/** A high view from above and behind the hero, tilted down the road so what is coming shows at the top of the screen. */
const CAMERA_AT = Vector3.create(ORIGIN.x, ORIGIN.y + 15, ORIGIN.z + HERO_Z - 8.5)
const CAMERA_LOOK = Vector3.create(ORIGIN.x, ORIGIN.y, ORIGIN.z + HERO_Z + 3.5)
/** The team: the reindeer leads at the hero's mark (it is what meets the road), the sleigh and its rider follow. */
const DEER_BACK = 0.3
const SLEIGH_BACK = 2.5
/** The sleigh's floor above the snow, where the rider's feet go. */
const SLEIGH_FLOOR = 0.37
/** How far the team turns into a lane change (degrees). */
const TURN = 10
/** The end card waits this long before the hall is offered. */
const END_HOLD = 1.2

type Phase = 'idle' | 'waiting' | 'running' | 'over'
export type RunView = {
  phase: Phase
  s: number
  stamina: number
  staminaMax: number
  embers: number
  hits: number
  lantern: number
  ward: number
  stumble: number
  /** The result once over: distance (m) and embers paid. */
  metres: number
  paid: number
  sinceOver: number
  tierEmbers: number
}

let phase: Phase = 'idle'
let seed = 0
let state: RunState | undefined
let result = { metres: 0, paid: 0 }
let sinceOver = 0
let initialized = false
/** Where we were at every step lately (run time, distance, stamina, and the corrections paid by then), four seconds of it, so the host's late word is judged against the very step it speaks of. */
type Step = { t: number; s: number; stamina: number; paidS: number; paidStamina: number }
const history: Step[] = []
/** Corrections owed to the host, paid out a little each step, and all that has been paid this run. */
let drift = 0
let staminaDrift = 0
let paidS = 0
let paidStamina = 0
/** The host's latest word, kept until our own clock has reached its moment: its future is not compared with our present. */
let heard: { t: number; s: number; stamina: number; hits: number; embers: number } | undefined
/** Unsimulated real time; consumed in the same fixed slices as the host. */
let simAccumulator = 0
/** How fast a correction is paid (metres a second, stamina a second). */
const DRIFT_RATE = 2.5
const STAMINA_DRIFT_RATE = 30

/** The step we stood at when the run clock read `t`. The host's numbers cross the wire rounded, so the nearest step is the one. */
function sampleAt(t: number): Step | undefined {
  for (let i = history.length - 1; i >= 0; i--) if (history[i].t <= t + RUN_STEP_SECONDS / 2) return history[i]
  return undefined
}

/**
 * The host's word against ours at the same step. What separated us then, less
 * what has been paid since, is the debt that is left: counted once, so a
 * correction already on its way is not asked for again (which set the distance
 * and the meter swinging either side of the host's).
 */
function reconcile(st: RunState, word: NonNullable<typeof heard>) {
  const then = sampleAt(word.t)
  if (then) {
    const gap = word.s - then.s - (paidS - then.paidS)
    drift = Math.abs(gap) > 0.15 ? gap : 0
    const staminaGap = word.stamina - then.stamina - (paidStamina - then.paidStamina)
    staminaDrift = Math.abs(staminaGap) > 0.5 ? staminaGap : 0
  }
  // A historical correction, not a collision here and now: the totals are kept, no hit is replayed on clear road.
  if (word.hits > st.hits) st.hits = word.hits
  st.embers = Math.max(st.embers, word.embers)
}

// --- the scene ---------------------------------------------------------------------------
let built = false
let rig: { camera: Entity; target: Entity } | undefined
let cage: Entity[] = []
let puppet: Entity | undefined
let puppetX = 0
/** The reindeer and sleigh under one root at the reindeer's mark. The sleigh is drawn after it (`sx` across from the reindeer, turned `swing` degrees); the rider is set in it each frame. */
let team: { root: Entity; deer: Entity; sleigh: Entity; traces: Entity[]; spray: Entity; yaw: number; sx: number; swing: number } | undefined
/**
 * Where the reindeer has been lately (metres along the road, offset across it).
 * The sleigh is drawn back along this, so it rounds each thing on the road where
 * the reindeer did instead of sliding through what the reindeer has just cleared.
 */
const track: { s: number; x: number }[] = []
/** The sleigh's turn is read between two points of the track this far either side of its middle, and held to this many degrees. */
const SLEIGH_HALF = 1.1
const SLEIGH_SWING = 30

function trackX(s: number, otherwise: number): number {
  for (let i = track.length - 1; i >= 0; i--) {
    const a = track[i]
    if (a.s > s) continue
    const b = track[i + 1]
    return b && b.s > a.s ? a.x + (b.x - a.x) * ((s - a.s) / (b.s - a.s)) : a.x
  }
  return track.length ? track[0].x : otherwise
}
/** The harness bells, at the camera, ringing while the dash is on. */
let bells: Entity | undefined
let puppetMotion = ''
/**
 * Everything beside the road rides one belt that slides back under the camera
 * and starts again every SPAN; a piece is touched only when it passes behind
 * and is carried to the far end (`far`). The things on the road ride a second
 * belt, laid again every chunk. Both stay inside the parcels.
 */
let belt: Entity | undefined
let beltAt = -1
const scenery: { entity: Entity; x: number; y: number; along: number; far: boolean }[] = []
let road: Entity | undefined
let roadFrom = 0
let roadAt = -1
/** `hit`: struck without a ward; it stays and rolls past. */
const itemEntities = new Map<string, { entity: Entity; bounds?: Entity; item: RunItem; bob: boolean; hit?: boolean }>()
/** Enable locally when tuning collision windows; never changes gameplay. */
const SHOW_ITEM_BOUNDS = false
/** Frostwatch's models (tools/generate-meshy.mjs, tools/fit-meshy.mjs, tools/build-snowflake.mjs). */
const MODEL = {
  sleigh: 'models/frostwatch/sleigh.glb',
  reindeer: 'models/frostwatch/reindeer.glb',
  snowman: 'models/frostwatch/snowman.glb',
  nutcracker: 'models/frostwatch/nutcracker.glb',
  gifts: 'models/frostwatch/gifts.glb',
  snowflake: 'models/frostwatch/snowflake.glb',
  pine: 'models/frostwatch/pine.glb',
  yuleTree: 'models/frostwatch/yule_tree.glb'
}
const ICE = Color4.create(0.6, 0.86, 1, 1)
/** How hard the camera shakes at a stumble (metres), and how long the end card waits for the fall to be seen. */
const SHAKE = 0.12
export const CARD_DELAY = 0.8

// The look: the pack's spark sprite and fire sheet for the particles.
const TEX_SPARK = 'images/fx/sparkle.png'
const TEX_SOFT = 'images/fx/soft_spot.png'
const TEX_FLAKE = 'images/frostwatch/flake.png'
const TEX_FIRE_SHEET = 'images/fx/fire_sheet.png'
const SHEET_TILES = 8
const SHOULDER = 1.4
const VERGE = 16
// The protocol enums are const enums in the SDK typings: no runtime export.
const BLEND_ALPHA = 0 as PBParticleSystem_BlendMode
const BLEND_ADD = 1 as PBParticleSystem_BlendMode
const PLAYING = 0 as PBParticleSystem_PlaybackState
const WORLD_SPACE = 1 as PBParticleSystem_SimulationSpace
/** Effects on the team: the lantern's spark trail and the ward's shell. */
let trail: Entity | undefined
let trailOn = false
let shell: Entity | undefined
let shellOn = false
/** The camera is only moved while a stumble shakes it. */
let shaking = false
/** Short-lived things at the reindeer's chest: a puff grows and rises until 0.45 s; anything with `until` just waits and goes. */
const effects: { entity: Entity; t: number; until?: number }[] = []

export function initializeBarrowRun() {
  if (initialized) return
  initialized = true
  onNet('gwRun', (msg) => {
    if (phase !== 'waiting' && phase !== 'idle') return
    seed = msg.seed
    state = newRunState(msg.staminaMax, msg.speedMult, msg.luck)
    result = { metres: 0, paid: 0 }
    sinceOver = 0
    history.length = 0
    drift = 0
    staminaDrift = 0
    paidS = 0
    paidStamina = 0
    heard = undefined
    simAccumulator = 0
    begin()
  })
  onNet('gwRunSync', (msg) => {
    if (!state || phase !== 'running') return
    if (msg.over) {
      state.s = msg.s
      state.embers = msg.embers
      state.stamina = 0
      state.over = true
      result = { metres: Math.floor(msg.s), paid: msg.paid }
      finish()
      return
    }
    // The host's word is deliberately behind, so it is compared with where we were at its time,
    // not where we are now: update() does that once our clock has passed it, and feeds the
    // difference in gently rather than jumping (a jump can visually skip an item).
    heard = { t: msg.t, s: msg.s, stamina: msg.stamina, hits: msg.hits, embers: msg.embers }
  })
  engine.addSystem(update)
}

/** Ask the host for a run; the sheet should be closed first. */
export function startBarrowRun() {
  if (phase !== 'idle') return
  phase = 'waiting'
  sendNet('gwRunStart', { v: 1, name: playerDisplayName(localAddress()) })
}

export function isBarrowRunOpen(): boolean {
  return phase === 'running' || phase === 'over' || (phase === 'waiting' && cage.length > 0)
}

/** The host would not start a run (no embers, a guest, the event over): back to where we were. */
export function barrowRunRefused() {
  if (phase !== 'waiting') return
  phase = cage.length ? 'over' : 'idle'
  sinceOver = END_HOLD
}

export function barrowRunView(): RunView {
  const st = state
  return {
    phase,
    s: st?.s ?? 0,
    stamina: st?.stamina ?? 0,
    staminaMax: st?.staminaMax ?? 1,
    embers: st?.embers ?? 0,
    hits: st?.hits ?? 0,
    lantern: st?.lantern ?? 0,
    ward: st?.ward ?? 0,
    stumble: st?.stumble ?? 0,
    metres: result.metres,
    paid: result.paid,
    sinceOver,
    tierEmbers: runTierEmbers(result.metres)
  }
}

export function canLeaveBarrowRun(): boolean {
  return phase === 'over' && sinceOver >= END_HOLD
}

/** Back to the hall: the camera given back, the avatar let out, the road left standing for next time. */
export function leaveBarrowRun() {
  if (phase === 'idle' || phase === 'waiting') {
    phase = 'idle'
    return
  }
  phase = 'idle'
  state = undefined
  dropAllItems()
  for (const fx of effects) engine.removeEntity(fx.entity)
  effects.length = 0
  if (puppet !== undefined) {
    destroyEquipmentAvatar(puppet)
    engine.removeEntityWithChildren(puppet)
    puppet = undefined
  }
  if (team) {
    engine.removeEntityWithChildren(team.root)
    team = undefined
    trail = undefined
    shell = undefined
  }
  if (bells !== undefined) {
    engine.removeEntity(bells)
    bells = undefined
  }
  const mainCamera = MainCamera.getMutableOrNull(engine.CameraEntity)
  if (mainCamera) mainCamera.virtualCameraEntity = undefined
  for (const wall of cage) engine.removeEntity(wall)
  cage = []
  setPlayerCharacterSuspended(false)
  resumeDungeonCamera()
  const spawn = courtyardSpawnPosition()
  const look = courtyardSpawnCameraTarget()
  movePlayerTo({ newRelativePosition: spawn, cameraTarget: look, avatarTarget: look }).catch(() => {})
}

// --- building ----------------------------------------------------------------------------

function begin() {
  build()
  track.length = 0
  // The camera first, so the hall is never seen from the sky.
  if (!rig) rig = { camera: engine.addEntity(), target: engine.addEntity() }
  Transform.createOrReplace(rig.target, { position: CAMERA_LOOK })
  Transform.createOrReplace(rig.camera, { position: CAMERA_AT, rotation: Quaternion.lookRotation(Vector3.subtract(CAMERA_LOOK, CAMERA_AT), Vector3.Up()) })
  VirtualCamera.createOrReplace(rig.camera, { lookAtEntity: rig.target, defaultTransition: { transitionMode: VirtualCamera.Transition.Time(0) } })
  suspendDungeonCamera()
  setPlayerCharacterSuspended(true)
  MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: rig.camera })
  PointerLock.createOrReplace(engine.CameraEntity, { isPointerLocked: false })
  // The avatar into its cage: six unseen walls, so the keys are ours and the body stays put.
  if (!cage.length) buildCage()
  // The team: a reindeer at the hero's mark, the sleigh behind it, the hero's double standing in the sleigh.
  if (puppet === undefined) {
    puppetX = ORIGIN.x
    const root = engine.addEntity()
    Transform.create(root, { position: Vector3.create(ORIGIN.x, ORIGIN.y, ORIGIN.z + HERO_Z) })
    const deer = model(MODEL.reindeer, root, Vector3.create(0, 0, -DEER_BACK))
    const sleigh = model(MODEL.sleigh, root, Vector3.create(0, 0, -SLEIGH_BACK))
    // The traces from the harness to the sleigh; update() keeps them stretched between the two.
    const traces: Entity[] = []
    for (const side of [-1, 1]) {
      const trace = engine.addEntity()
      Transform.create(trace, { parent: root, position: Vector3.create(side * 0.3, 0.86, -1.05), rotation: Quaternion.fromEulerDegrees(-8, 0, 0), scale: Vector3.create(0.035, 0.035, 1.1) })
      MeshRenderer.setBox(trace)
      Material.setPbrMaterial(trace, { albedoColor: Color4.create(0.5, 0.07, 0.07, 1), roughness: 1, metallic: 0 })
      traces.push(trace)
    }
    // Snow thrown up behind the runners: it goes where the sleigh goes.
    const spray = engine.addEntity()
    Transform.create(spray, { parent: sleigh, position: Vector3.create(0, 0.15, -1.1) })
    ParticleSystem.create(spray, { ...sprayConfig(), active: true, loop: true, playbackState: PLAYING })
    team = { root, deer, sleigh, traces, spray, yaw: 0, sx: 0, swing: 0 }
    puppet = engine.addEntity()
    Transform.create(puppet, { position: Vector3.create(ORIGIN.x, ORIGIN.y + SLEIGH_FLOOR, ORIGIN.z + HERO_Z - SLEIGH_BACK) })
    const hero = getEquippedCharacter()
    setEquipmentAvatar(puppet, hero.id, getCommittedLoadout(hero.id), false, { appearance: getCommittedAppearance(hero.id), presentation: 'gameplay' })
    puppetMotion = ''
    trail = engine.addEntity()
    Transform.create(trail, { parent: sleigh, position: Vector3.create(0, 0.6, -1.0) })
    ParticleSystem.create(trail, { ...sparksConfig(45, Color4.create(1, 0.6, 0.2, 1)), active: false, loop: true, playbackState: PLAYING })
    trailOn = false
    // The ward's shell wraps the whole team.
    shell = engine.addEntity()
    Transform.create(shell, { parent: root, position: Vector3.create(0, 0.9, -1.5), scale: Vector3.Zero() })
    shellOn = false
    MeshRenderer.setSphere(shell)
    Material.setPbrMaterial(shell, {
      albedoColor: Color4.create(0.6, 0.4, 1, 0.22), emissiveColor: Color4.create(0.6, 0.4, 1, 1), emissiveIntensity: 1.2,
      transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false
    })
  }
  if (bells === undefined) {
    bells = engine.addEntity()
    Transform.create(bells, { parent: engine.CameraEntity, position: Vector3.Zero() })
  }
  AudioSource.createOrReplace(bells, { audioClipUrl: 'sounds/sleigh_loop.wav', playing: true, loop: true, volume: 0.22 })
  motion('idle')
  phase = 'running'
  fxSound('sleigh_go', 0.6)
}

function buildCage() {
  const walls: [Vector3, Vector3][] = [
    [Vector3.create(CAGE.x + 1, CAGE.y + 1.5, CAGE.z), Vector3.create(0.2, 4, 2.2)],
    [Vector3.create(CAGE.x - 1, CAGE.y + 1.5, CAGE.z), Vector3.create(0.2, 4, 2.2)],
    [Vector3.create(CAGE.x, CAGE.y + 1.5, CAGE.z + 1), Vector3.create(2.2, 4, 0.2)],
    [Vector3.create(CAGE.x, CAGE.y + 1.5, CAGE.z - 1), Vector3.create(2.2, 4, 0.2)],
    [Vector3.create(CAGE.x, CAGE.y + 3.6, CAGE.z), Vector3.create(2.2, 0.2, 2.2)],
    [Vector3.create(CAGE.x, CAGE.y - 0.1, CAGE.z), Vector3.create(2.2, 0.2, 2.2)]
  ]
  for (const [position, scale] of walls) {
    const wall = engine.addEntity()
    Transform.create(wall, { position, scale })
    MeshCollider.setBox(wall)
    cage.push(wall)
  }
  movePlayerTo({ newRelativePosition: Vector3.create(CAGE.x, CAGE.y + 0.2, CAGE.z), cameraTarget: CAMERA_LOOK }).catch(() => {})
}

/** Another go without leaving the road: the items cleared, the host asked again. */
export function restartBarrowRun() {
  if (phase !== 'over') return
  dropAllItems()
  phase = 'waiting'
  motion('idle')
  sendNet('gwRunStart', { v: 1, name: playerDisplayName(localAddress()) })
}

function motion(name: 'hit' | 'idle' | 'stun') {
  if (puppet === undefined || puppetMotion === name) return
  puppetMotion = name
  setEquipmentMotion(puppet, name, true)
}

/** The road and its sides, laid once and kept; they scroll by moving, never by rebuilding. */
function build() {
  if (built) return
  built = true
  // Snow under a night sky fills the parcels, so nothing of the world below shows round the road.
  // It is kept dusk-blue rather than white, so the falling flakes show against it.
  const ground = engine.addEntity()
  Transform.create(ground, { position: Vector3.create(80, ORIGIN.y - 0.2, 80), scale: Vector3.create(160, 0.2, 160) })
  MeshRenderer.setBox(ground)
  Material.setPbrMaterial(ground, { albedoColor: Color4.create(0.2, 0.27, 0.4, 1), roughness: 1, metallic: 0 })
  // Everything beside the road scrolls and wraps over one span, on the belt; the things on the road have theirs.
  const span = SPAN
  belt = engine.addEntity()
  Transform.create(belt, { position: Vector3.create(ORIGIN.x, ORIGIN.y, ORIGIN.z + HERO_Z - BEHIND + span) })
  road = engine.addEntity()
  Transform.create(road, { position: Vector3.create(ORIGIN.x, ORIGIN.y, ORIGIN.z + HERO_Z) })
  const length = span + 2
  const roadZ = ORIGIN.z + HERO_Z - BEHIND + length / 2 - 1
  // The road itself: packed snow, pale banks at its edges and deeper snow beyond. Flat colour, no texture: a scrolling texture read as sideways drift.
  slab(0, -0.08, ROAD_WIDTH, length, Color4.create(0.46, 0.54, 0.7, 1), roadZ)
  for (const side of [-1, 1]) {
    slab(side * (ROAD_WIDTH / 2 + SHOULDER / 2), -0.02, SHOULDER, length, Color4.create(0.78, 0.85, 0.96, 1), roadZ)
    slab(side * (ROAD_WIDTH / 2 + SHOULDER + VERGE / 2), -0.1, VERGE, length, Color4.create(0.34, 0.42, 0.58, 1), roadZ)
  }
  // Lane marks as short candy stripes every few metres, red and green by turns; they roll with the road.
  for (const k of [-0.5, 0.5]) {
    for (let d = 0; d * 4 < span; d++) {
      const mark = engine.addEntity()
      Transform.create(mark, { parent: belt, position: Vector3.create(k * 2.2, 0.04, d * 4 - span), scale: Vector3.create(0.14, 0.07, 1.0) })
      MeshRenderer.setBox(mark)
      Material.setPbrMaterial(mark, { albedoColor: d % 2 === 0 ? Color4.create(0.8, 0.1, 0.13, 1) : Color4.create(0.08, 0.5, 0.24, 1), roughness: 1, metallic: 0 })
      scenery.push({ entity: mark, x: k * 2.2, y: 0.04, along: d * 4, far: false })
    }
  }
  // Fairy lights strung along both banks: red, green and gold by turns.
  const bulbs = [Color4.create(1, 0.16, 0.14, 1), Color4.create(0.2, 1, 0.38, 1), Color4.create(1, 0.78, 0.25, 1)]
  for (const side of [-1, 1]) {
    for (let d = 0; d * 2.5 < span; d++) {
      const colour = bulbs[(d + (side > 0 ? 1 : 0)) % bulbs.length]
      const bulb = engine.addEntity()
      const x = side * (ROAD_WIDTH / 2 + 0.45)
      Transform.create(bulb, { parent: belt, position: Vector3.create(x, 0.2, d * 2.5 - span), scale: Vector3.create(0.24, 0.24, 0.24) })
      MeshRenderer.setSphere(bulb)
      Material.setPbrMaterial(bulb, { albedoColor: colour, emissiveColor: colour, emissiveIntensity: 3, roughness: 1, metallic: 0, castShadows: false })
      scenery.push({ entity: bulb, x, y: 0.2, along: d * 2.5, far: false })
    }
  }
  // The air: snow falling over the road ahead, drifting back as the sleigh drives into it.
  // Turned over: the box throws its flakes down its own -y.
  emitter(Vector3.create(ORIGIN.x, ORIGIN.y + 12, ORIGIN.z + HERO_Z + 24), snowConfig(30, 50), Quaternion.fromEulerDegrees(180, 0, 0))
  // A cold moon over the team and the warm pools under the lamps light the road.
  const moon = engine.addEntity()
  Transform.create(moon, { position: Vector3.create(ORIGIN.x - 6, ORIGIN.y + 12, ORIGIN.z + HERO_Z + 10) })
  LightSource.create(moon, { type: LightSource.Type.Point({}), color: Color3.create(0.62, 0.7, 1), intensity: 4, range: 40, shadow: false, active: true })
  // The far end: the yule tree across the road and a wall of pines behind it, so the strip never shows its edge.
  const end = ORIGIN.z + HERO_Z - BEHIND + span
  still(MODEL.yuleTree, 0, end + 4, 0)
  for (const x of [-6, 6]) still(KIT.crypt_lamp_post.src, x, end + 1, 0)
  for (let i = -4; i <= 4; i++) still(MODEL.pine, i * 7 + (i % 2 === 0 ? 0 : 1.5), end + (i % 2 === 0 ? 7 : 10), (i * 53) % 360, 1.3)
  for (let i = -3; i <= 3; i++) still(MODEL.pine, i * 9 + 4, end + 14, (i * 71) % 360, 1.6)
  // Lamp posts every twenty metres, alternating sides.
  for (let k = 0; k * 20 < span; k++) {
    const side = k % 2 === 0 ? -1 : 1
    const post = piece(KIT.crypt_lamp_post.src, side * (ROAD_WIDTH / 2 + SHOULDER + 0.6), k * 20 + 4, 90)
    scenery.push(post)
    // The lamp's pool of light and its flame ride on the post.
    const lamp = engine.addEntity()
    Transform.create(lamp, { parent: post.entity, position: Vector3.create(0, 3.6, -side * 0.9) })
    LightSource.create(lamp, { type: LightSource.Type.Point({}), color: Color3.create(1, 0.66, 0.3), intensity: 6, range: 13, shadow: false, active: true })
    const flame = engine.addEntity()
    Transform.create(flame, { parent: post.entity, position: Vector3.create(0, 3.45, -side * 0.9) })
    ParticleSystem.create(flame, { ...flameConfig(0.3), active: true, loop: true, prewarm: true, playbackState: PLAYING })
  }
  // A snowflake under the ground, out of sight, so its model is loaded before the first one is on the road
  // (the snowmen, gifts and nutcrackers stand in the verges already).
  model(MODEL.snowflake, undefined, Vector3.create(ORIGIN.x + 40, ORIGIN.y - 12, ORIGIN.z))
  // Snowy pines down both verges, with snowmen, heaps of gifts and nutcracker sentries among them, turned to watch the road.
  const dressing = [
    MODEL.pine, MODEL.pine, MODEL.snowman, MODEL.pine, MODEL.gifts, MODEL.pine,
    MODEL.pine, MODEL.nutcracker, MODEL.pine, MODEL.gifts, MODEL.pine, MODEL.snowman
  ]
  for (let k = 0; k < 36; k++) {
    const side = k % 2 === 0 ? -1 : 1
    const src = dressing[k % dressing.length]
    const pine = src === MODEL.pine
    const x = side * (ROAD_WIDTH / 2 + SHOULDER + 1.6 + (pine ? (k * 7) % 12 : (k * 7) % 4))
    scenery.push(piece(src, x, (k * 11.3) % span, pine ? (k * 47) % 360 : 180 + side * 40, pine ? 0.7 + ((k * 37) % 10) * 0.07 : 1))
  }
  // Two dressed trees stand back from the road.
  scenery.push(piece(MODEL.yuleTree, -15, 18, 0, 0.7))
  scenery.push(piece(MODEL.yuleTree, 16, 58, 120, 0.7))
}

/** A flat coloured box lying on the road at x, the full length of the strip. */
function slab(x: number, y: number, width: number, length: number, colour: Color4, z: number) {
  const entity = engine.addEntity()
  Transform.create(entity, { position: Vector3.create(ORIGIN.x + x, ORIGIN.y + y, z), scale: Vector3.create(width, 0.2, length) })
  MeshRenderer.setBox(entity)
  Material.setPbrMaterial(entity, { albedoColor: colour, roughness: 1, metallic: 0, specularIntensity: 0 })
}

function emitter(position: Vector3, config: PBParticleSystem, rotation?: Quaternion): Entity {
  const e = engine.addEntity()
  Transform.create(e, { position, rotation })
  ParticleSystem.create(e, { ...config, active: true, loop: true, prewarm: true, playbackState: PLAYING })
  return e
}

// --- the particles ---------------------------------------------------------------------

/** Snow falling over a w by d patch: snowflakes, slow, blown back down the road. */
function snowConfig(w: number, d: number): PBParticleSystem {
  return {
    texture: { src: TEX_FLAKE }, blendMode: BLEND_ALPHA,
    rate: 150, maxParticles: 480, lifetime: 3, gravity: 0, additionalForce: Vector3.create(0.3, -0.6, -2.2),
    initialSize: { start: 0.18, end: 0.36 }, sizeOverTime: { start: 1, end: 1 },
    initialColor: { start: Color4.create(1, 1, 1, 0.95), end: Color4.create(0.88, 0.94, 1, 0.8) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 1, 1, 0.5) },
    initialVelocitySpeed: { start: 3, end: 4.5 },
    shape: ParticleSystem.Shape.Box({ size: Vector3.create(w, 0.5, d) }), simulationSpace: WORLD_SPACE
  }
}

/** Snow kicked up behind the sleigh's runners and swept away down the road. */
function sprayConfig(): PBParticleSystem {
  return {
    texture: { src: TEX_SOFT }, blendMode: BLEND_ALPHA,
    rate: 36, maxParticles: 50, lifetime: 0.9, gravity: 0, additionalForce: Vector3.create(0, -1.5, -9),
    initialSize: { start: 0.18, end: 0.4 }, sizeOverTime: { start: 0.6, end: 1.6 },
    initialColor: { start: Color4.create(1, 1, 1, 0.7), end: Color4.create(0.85, 0.93, 1, 0.5) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 1, 1, 0) },
    initialVelocitySpeed: { start: 1, end: 2.4 }, shape: ParticleSystem.Shape.Cone({ angle: 35, radius: 0.5 }), simulationSpace: WORLD_SPACE
  }
}

function flameConfig(size: number): PBParticleSystem {
  const lifetime = 0.9
  return {
    texture: { src: TEX_FIRE_SHEET }, spriteSheet: { tilesX: SHEET_TILES, tilesY: SHEET_TILES, framesPerSecond: (SHEET_TILES * SHEET_TILES) / lifetime },
    blendMode: BLEND_ADD, rate: 7 * size, maxParticles: 12, lifetime, gravity: 0, additionalForce: Vector3.create(0, 0.6, 0),
    initialSize: { start: 1.1 * size, end: 1.6 * size }, sizeOverTime: { start: 0.7, end: 1.1 },
    initialColor: { start: Color4.create(1, 0.95, 0.8, 1), end: Color4.create(1, 0.75, 0.45, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 0.5, 0.2, 0) },
    initialVelocitySpeed: { start: 0.2, end: 0.5 }, shape: ParticleSystem.Shape.Cone({ angle: 8, radius: 0.25 * size })
  }
}

/** Sparks off a snowflake or a ward on the road, or a steady trail off the sleigh while a lantern burns. */
function sparksConfig(rate: number, colour: Color4): PBParticleSystem {
  return {
    texture: { src: TEX_SPARK }, blendMode: BLEND_ADD,
    rate, maxParticles: 30, lifetime: 1.1, gravity: 0, additionalForce: Vector3.create(0, 1.2, 0),
    initialSize: { start: 0.08, end: 0.18 }, sizeOverTime: { start: 1, end: 0 },
    initialColor: { start: Color4.create(1, 1, 1, 1), end: colour },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 1, 1, 0) },
    initialVelocitySpeed: { start: 0.6, end: 1.6 }, shape: ParticleSystem.Shape.Cone({ angle: 30, radius: 0.25 }), simulationSpace: WORLD_SPACE
  }
}

/** A one-shot shower when something is picked up: a fast emitter the effects list removes a moment later. */
function shower(colour: Color4) {
  const e = engine.addEntity()
  Transform.create(e, { position: Vector3.create(puppetX, ORIGIN.y + 1.0, ORIGIN.z + HERO_Z + 0.3) })
  ParticleSystem.create(e, {
    ...sparksConfig(0, colour), lifetime: 0.7, initialVelocitySpeed: { start: 1.5, end: 3.5 }, shape: ParticleSystem.Shape.Sphere({ radius: 0.2 }),
    bursts: { values: [{ time: 0, count: 26, cycles: 1 }] }, active: true, loop: false, playbackState: PLAYING
  })
  effects.push({ entity: e, t: 0, until: 1.0 })
}

/** A model with nothing to bump into, under `parent` or loose in the scene. */
function model(src: string, parent: Entity | undefined, position: Vector3, yaw = 0, scale = 1): Entity {
  const entity = engine.addEntity()
  Transform.create(entity, { parent, position, rotation: Quaternion.fromEulerDegrees(0, yaw, 0), scale: Vector3.create(scale, scale, scale) })
  GltfContainer.create(entity, { src, invisibleMeshesCollisionMask: 0, visibleMeshesCollisionMask: 0 })
  return entity
}

/** A model that stands still: the horizon dressing past the end of the strip. */
function still(src: string, x: number, z: number, yaw: number, scale = 1) {
  model(src, undefined, Vector3.create(ORIGIN.x + x, ORIGIN.y, z), yaw, scale)
}

/** A model beside the road at `along` metres, on the belt: it scrolls with the road and wraps every SPAN. */
function piece(src: string, x: number, along: number, yaw: number, scale = 1) {
  const entity = model(src, belt, Vector3.create(x, 0, along - SPAN), yaw, scale)
  return { entity, x, y: 0, along, far: false }
}

/** What each thing on the road looks like. The kinds and their sizes are the Barrow Run's (src/shared/barrowRun.ts): a snowman for its stone, a row of gifts for its tomb, a nutcracker for its ghoul, a snowflake for its ember. `twin`: two of the model in a row, that far either side of the middle. */
type ItemLook = { src: string; y: number; yaw: number; glow?: Color4; twin?: number }
let itemLooks: Record<RunItem['kind'], ItemLook> | undefined

/** Made once, at the first run (not at load: the kit may not be read yet), and read every frame after. */
function itemModel(kind: RunItem['kind']): ItemLook {
  itemLooks ??= {
    stone: { src: MODEL.snowman, y: 0, yaw: 180 },
    tomb: { src: MODEL.gifts, y: 0, yaw: 0, twin: 0.62 },
    ghoul: { src: MODEL.nutcracker, y: 0, yaw: 180 },
    ember: { src: MODEL.snowflake, y: 1.0, yaw: 0, glow: ICE },
    lantern: { src: KIT.crypt_lantern.src, y: 1.1, yaw: 0 },
    ward: { src: 'models/loot/ward.glb', y: 1.0, yaw: 0, glow: Color4.create(0.6, 0.4, 1, 1) }
  }
  return itemLooks[kind]
}

function itemBounds(item: RunItem): Entity {
  const bounds = runItemBounds(item.kind)
  const y = isObstacle(item.kind) ? bounds.height / 2 : itemModel(item.kind).y + bounds.height / 2
  const entity = engine.addEntity()
  Transform.create(entity, {
    parent: road,
    position: Vector3.create(laneOffset(item.lane), y, item.at - roadFrom),
    scale: Vector3.create(bounds.width, bounds.height, bounds.depth)
  })
  MeshRenderer.setBox(entity)
  const obstacle = isObstacle(item.kind)
  const glow = obstacle ? Color3.create(1, 0.08, 0.03) : Color3.create(0.05, 0.8, 1)
  Material.setPbrMaterial(entity, {
    albedoColor: obstacle ? Color4.create(1, 0.04, 0.02, 0.14) : Color4.create(0.03, 0.7, 1, 0.14),
    emissiveColor: glow,
    emissiveIntensity: 0.8,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
    castShadows: false
  })
  return entity
}

// --- each frame ----------------------------------------------------------------------------

function positiveMod(a: number, n: number): number {
  return ((a % n) + n) % n
}

function update(dt: number) {
  if (phase !== 'running' && phase !== 'over') return
  const st = state
  if (!st) return
  // Keep visual motion bounded, but retain ordinary mobile/frame hitches for
  // the race simulation instead of silently throwing that elapsed time away.
  const elapsed = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.5) : 0
  const span = Math.min(elapsed, 0.1)
  if (phase === 'running') {
    // Lanes: one step per press, told to the host at our run clock.
    let lane = st.lane
    if (inputSystem.isTriggered(InputAction.IA_LEFT, PointerEventType.PET_DOWN)) lane--
    if (inputSystem.isTriggered(InputAction.IA_RIGHT, PointerEventType.PET_DOWN)) lane++
    lane = Math.max(0, Math.min(RUN_LANES - 1, lane))
    if (lane !== st.lane) {
      st.lane = lane
      sendNet('gwRunLane', { at: st.t, lane })
      fxSound('dodge', 0.1)
    }
    simAccumulator += elapsed
    while (!st.over && simAccumulator + 1e-9 >= RUN_STEP_SECONDS) {
      const correctionLimit = runSpeed(st) * RUN_STEP_SECONDS * 0.5
      const correction = Math.sign(drift) * Math.min(Math.abs(drift), correctionLimit,
        (DRIFT_RATE + Math.abs(drift) * 0.5) * RUN_STEP_SECONDS)
      const events = stepRun(st, RUN_STEP_SECONDS, seed, correction)
      drift -= correction
      paidS += correction
      if (staminaDrift !== 0) {
        const pay = Math.sign(staminaDrift) * Math.min(Math.abs(staminaDrift), STAMINA_DRIFT_RATE * RUN_STEP_SECONDS)
        const before = st.stamina
        st.stamina = Math.min(st.staminaMax, st.stamina + pay)
        staminaDrift -= pay
        paidStamina += st.stamina - before
      }
      for (const ev of events) onEvent(ev)
      simAccumulator -= RUN_STEP_SECONDS
      history.push({ t: st.t, s: st.s, stamina: st.stamina, paidS, paidStamina })
    }
    // Four seconds back: the host's word may be a slow round trip behind us, and still has to be compared with where we were then.
    while (history.length > 1 && history[0].t < st.t - 4) history.shift()
    if (heard && st.t >= heard.t - RUN_STEP_SECONDS / 2) {
      reconcile(st, heard)
      heard = undefined
    }
    if (st.over && phase === 'running') {
      // Our picture ran out first; the host's word (gwRunSync over) settles the result.
      motion('stun')
    }
  } else {
    sinceOver += span
  }
  // The team: slides to its lane, turning into the change; the reindeer bounds, and everything lurches at a hit.
  if (puppet !== undefined && team) {
    const targetX = ORIGIN.x + st.x
    const dx = targetX - puppetX
    puppetX = targetX
    const lean = dx > 0.05 ? TURN : dx < -0.05 ? -TURN : 0
    team.yaw += (lean - team.yaw) * Math.min(1, span * 14)
    // The sleigh follows the reindeer's track: its middle where the reindeer was that far back, turned along the road it took.
    const newest = track[track.length - 1]
    if (!newest || st.s > newest.s) track.push({ s: st.s, x: st.x })
    const back = st.s - SLEIGH_BACK
    while (track.length > 2 && track[1].s <= back - SLEIGH_HALF) track.shift()
    const sx = trackX(back, st.x) - st.x
    const bend = Math.atan2(trackX(back + SLEIGH_HALF, st.x) - trackX(back - SLEIGH_HALF, st.x), SLEIGH_HALF * 2)
    const swing = Math.max(-SLEIGH_SWING, Math.min(SLEIGH_SWING, (bend * 180) / Math.PI))
    if (dx !== 0 || sx !== team.sx || swing !== team.swing) {
      team.sx = sx
      team.swing = swing
      Transform.getMutable(team.root).position = Vector3.create(puppetX, ORIGIN.y, ORIGIN.z + HERO_Z)
      // The rider is not the team's child (the avatar is its own tree), so it is set in the sleigh by hand.
      const tr = Transform.getMutable(puppet)
      tr.position = Vector3.create(puppetX + sx, ORIGIN.y + SLEIGH_FLOOR, ORIGIN.z + HERO_Z - SLEIGH_BACK)
      tr.rotation = Quaternion.fromEulerDegrees(0, swing, 0)
      // The traces run from the harness (0.5 m behind the mark) to the sleigh's front rail (0.9 m ahead of its middle).
      const rad = (swing * Math.PI) / 180
      const cos = Math.cos(rad)
      const sin = Math.sin(rad)
      for (let i = 0; i < team.traces.length; i++) {
        const out = (i === 0 ? -1 : 1) * 0.3
        const fromX = sx + out * cos + 0.9 * sin
        const fromZ = -SLEIGH_BACK - out * sin + 0.9 * cos
        const reach = Vector3.create(out - fromX, 0.155, -0.5 - fromZ)
        const trace = Transform.getMutable(team.traces[i])
        trace.position = Vector3.create((out + fromX) / 2, 0.86, (-0.5 + fromZ) / 2)
        trace.rotation = Quaternion.lookRotation(reach)
        trace.scale = Vector3.create(0.035, 0.035, Vector3.length(reach))
      }
    }
    const going = phase === 'running' && !st.over
    const lurch = going ? Math.sin(st.t * 30) * (st.stumble / RUN_STUMBLE_SECONDS) : 0
    const stride = st.t * 10
    const deer = Transform.getMutable(team.deer)
    deer.position = Vector3.create(0, going ? Math.abs(Math.sin(stride)) * 0.22 : 0, -DEER_BACK)
    deer.rotation = Quaternion.fromEulerDegrees(going ? Math.sin(stride * 2) * 5 : 0, team.yaw, lurch * 10)
    const sleigh = Transform.getMutable(team.sleigh)
    sleigh.position = Vector3.create(sx, 0, -SLEIGH_BACK)
    sleigh.rotation = Quaternion.fromEulerDegrees(0, swing, going ? Math.sin(st.t * 4) * 1.2 + lurch * 7 : 0)
    const spray = ParticleSystem.getMutable(team.spray)
    if (spray.active !== going) spray.active = going
    if (phase === 'running') {
      if (st.stumble > 0) motion('hit')
      else motion('idle')
    }
  }
  // The road streams past: the belt slides back with everything on it, and a piece that has gone behind is carried to the far end.
  const rolled = positiveMod(st.s, SPAN)
  if (belt !== undefined && rolled !== beltAt) {
    beltAt = rolled
    Transform.getMutable(belt).position = Vector3.create(ORIGIN.x, ORIGIN.y, ORIGIN.z + HERO_Z - BEHIND + SPAN - rolled)
    for (const sc of scenery) {
      const far = sc.along < rolled
      if (far === sc.far) continue
      sc.far = far
      Transform.getMutable(sc.entity).position = Vector3.create(sc.x, sc.y, far ? sc.along : sc.along - SPAN)
    }
  }
  // The things on the road ride at their distance on their own belt, laid again every chunk; the taken ones go.
  const relaid = st.s < roadFrom || st.s - roadFrom >= RUN_CHUNK
  if (relaid) roadFrom = st.s
  if (road !== undefined && (relaid || st.s !== roadAt)) {
    roadAt = st.s
    Transform.getMutable(road).position = Vector3.create(ORIGIN.x, ORIGIN.y, ORIGIN.z + HERO_Z - (st.s - roadFrom))
  }
  // The lantern's spark trail behind the sleigh and the ward's shell round the team.
  const running = phase === 'running'
  if (trail !== undefined && trailOn !== (running && st.lantern > 0)) {
    trailOn = running && st.lantern > 0
    ParticleSystem.getMutable(trail).active = trailOn
  }
  const warded = running && st.ward > 0
  if (shell !== undefined && (warded || shellOn)) {
    shellOn = warded
    const k = warded ? 1 + 0.05 * Math.sin(st.t * 9) : 0
    const tr = Transform.getMutable(shell)
    tr.scale = Vector3.create(k * 2, k * 2.1, k * 4.8)
    // It lies along the team, from the reindeer to the sleigh wherever that has swung.
    const sx = team?.sx ?? 0
    tr.position = Vector3.create(sx * 0.6, 0.9, -1.5)
    tr.rotation = Quaternion.fromEulerDegrees(0, (Math.atan2(-sx, SLEIGH_BACK) * 180) / Math.PI, 0)
  }
  const first = Math.max(0, Math.floor((st.s - BEHIND) / RUN_CHUNK))
  const last = Math.floor((st.s + AHEAD) / RUN_CHUNK)
  for (let c = first; c <= last; c++) {
    for (const item of chunkItems(seed, c, st.luck)) {
      if (st.taken.has(item.key)) {
        const held = itemEntities.get(item.key)
        if (held && !held.hit) {
          // A pickup vanishes, and so does a thing smashed through a ward; a thing merely hit stays and rolls past.
          if (!isObstacle(item.kind) || st.ward > 0) dropItem(item.key)
          else held.hit = true
        }
        continue
      }
      if (item.at < st.s - BEHIND || item.at > st.s + AHEAD || itemEntities.has(item.key)) continue
      const look = itemModel(item.kind)
      const entity = engine.addEntity()
      Transform.create(entity, { parent: road, position: Vector3.create(laneOffset(item.lane), look.y, item.at - roadFrom), rotation: Quaternion.fromEulerDegrees(0, look.yaw, 0) })
      if (look.twin) {
        model(look.src, entity, Vector3.create(0, 0, -look.twin))
        model(look.src, entity, Vector3.create(0, 0, look.twin), 90)
      } else GltfContainer.create(entity, { src: look.src, invisibleMeshesCollisionMask: 0, visibleMeshesCollisionMask: 0 })
      if (look.glow) {
        // The sparks keep a snowflake or a ward readable at speed.
        const sparks = engine.addEntity()
        Transform.create(sparks, { parent: entity })
        ParticleSystem.create(sparks, { ...sparksConfig(item.kind === 'ember' ? 9 : 6, look.glow), active: true, loop: true, prewarm: true, playbackState: PLAYING })
      }
      if (item.kind === 'lantern') {
        const flame = engine.addEntity()
        Transform.create(flame, { parent: entity, position: Vector3.create(0, 0.1, 0) })
        ParticleSystem.create(flame, { ...flameConfig(0.35), active: true, loop: true, prewarm: true, playbackState: PLAYING })
      }
      const bounds = SHOW_ITEM_BOUNDS ? itemBounds(item) : undefined
      itemEntities.set(item.key, { entity, bounds, item, bob: !isObstacle(item.kind) })
    }
  }
  for (const [key, held] of itemEntities) {
    if (held.item.at - st.s < -BEHIND) {
      dropItem(key)
      continue
    }
    // The belt carries it: only what bobs is moved by hand, and the rest when the belt is laid again.
    if (!held.bob && !relaid) continue
    const look = itemModel(held.item.kind)
    const tr = Transform.getMutable(held.entity)
    const bob = held.bob ? Math.sin(st.t * 4 + held.item.at) * 0.15 : 0
    tr.position = Vector3.create(laneOffset(held.item.lane), look.y + bob, held.item.at - roadFrom)
    if (held.bob) tr.rotation = Quaternion.fromEulerDegrees(0, (st.t * 90) % 360, 0)
    if (held.bounds !== undefined && relaid) {
      const bounds = runItemBounds(held.item.kind)
      const y = isObstacle(held.item.kind) ? bounds.height / 2 : look.y + bounds.height / 2
      Transform.getMutable(held.bounds).position = Vector3.create(laneOffset(held.item.lane), y, held.item.at - roadFrom)
    }
  }
  // A stumble shakes the camera a little, settling as the hero recovers.
  if (rig) {
    // A smooth wobble that dies away, not random jitter: jitter reads as the picture skipping.
    const k = phase === 'running' ? st.stumble / RUN_STUMBLE_SECONDS : 0
    const wobble = k > 0 && cameraKicksOn() ? SHAKE * k * k : 0
    if (wobble > 0 || shaking) {
      shaking = wobble > 0
      const at = st.t * 28
      Transform.getMutable(rig.camera).position = Vector3.create(CAMERA_AT.x + Math.sin(at) * wobble, CAMERA_AT.y + Math.cos(at * 0.7) * wobble * 0.6, CAMERA_AT.z)
    }
  }
  for (let i = effects.length - 1; i >= 0; i--) {
    const fx = effects[i]
    fx.t += span
    if (fx.until !== undefined) {
      if (fx.t >= fx.until) {
        engine.removeEntity(fx.entity)
        effects.splice(i, 1)
      }
      continue
    }
    const k = Math.min(1, fx.t / 0.45)
    const tr = Transform.getMutable(fx.entity)
    tr.scale = Vector3.create(0.5 + k * 1.4, 0.5 + k * 1.4, 0.5 + k * 1.4)
    tr.position = Vector3.create(tr.position.x, tr.position.y + span * 1.5, tr.position.z)
    if (k >= 1) {
      engine.removeEntity(fx.entity)
      effects.splice(i, 1)
    }
  }
}

function dropItem(key: string) {
  const held = itemEntities.get(key)
  if (!held) return
  engine.removeEntityWithChildren(held.entity)
  if (held.bounds !== undefined) engine.removeEntity(held.bounds)
  itemEntities.delete(key)
}

function dropAllItems() {
  for (const key of [...itemEntities.keys()]) dropItem(key)
}

function onEvent(ev: RunEvent) {
  switch (ev) {
    case 'hit': fxSound('hurt', 0.8); fxSound('snow_thud', 0.8); burst(Color4.create(0.8, 0.9, 1, 1)); shower(Color4.create(1, 1, 1, 1)); break
    case 'smash': fxSound('hit_heavy', 0.7); shower(Color4.create(0.7, 0.5, 1, 1)); break
    case 'ember': fxSound('sleigh_bells', 0.7); shower(ICE); break
    case 'lantern': fxSound('fire_flare', 0.8); shower(Color4.create(1, 0.85, 0.4, 1)); break
    case 'ward': fxSound('reveal', 0.8); shower(Color4.create(0.6, 0.4, 1, 1)); break
    case 'over': fxSound('bell', 0.7); break
  }
}

/** A glowing puff at the reindeer's chest, gone in half a second. */
function burst(color: Color4) {
  const entity = engine.addEntity()
  Transform.create(entity, { position: Vector3.create(puppetX, ORIGIN.y + 1.1, ORIGIN.z + HERO_Z + 0.4), scale: Vector3.create(0.5, 0.5, 0.5) })
  MeshRenderer.setSphere(entity)
  Material.setPbrMaterial(entity, { albedoColor: Color4.create(color.r, color.g, color.b, 0.5), emissiveColor: color, emissiveIntensity: 3, transparencyMode: 2 })
  effects.push({ entity, t: 0 })
}

function finish() {
  phase = 'over'
  if (bells !== undefined) AudioSource.getMutable(bells).playing = false
  sinceOver = 0
  motion('stun')
  fxSound('bell', 0.7)
}
