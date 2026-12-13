// The Yule Wheel in the round: a standing prize wheel in the snowfield of
// src/frostBoard.ts, which builds it, shows it on the wheel's tab and moves its
// camera here. Nothing here decides anything: it turns to the angle the spin in
// src/gravewatch.ts is at, knocks its pointer on the pegs, runs its lights and
// throws up snow and stars when the wheel stops.

import {
  engine, Entity, GltfContainer, LightSource, Material, MaterialTransparencyMode, MeshRenderer, ParticleSystem,
  PBParticleSystem_BlendMode, PBParticleSystem_PlaybackState, Transform
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { wheelRestAngle, wheelState } from './gravewatch'
import { GW_WHEEL, GW_WHEEL_JACKPOT, GwSegment } from './shared/gravewatch'

/**
 * The camera for the wheel's tab, from the snowfield's middle: closer in than the
 * board's and looking the same way, so the wheel fills the screen under the
 * sheet's header and left of the spin panel. Worked out for a 60 degree lens.
 */
export const WHEEL_CAMERA_AT = Vector3.create(0.81, 18.15, -7.69)
export const WHEEL_CAMERA_LOOK = Vector3.create(0.81, 4.76, 7.17)
/** Where the wheel's middle lands on the screen, for what the sheet draws over it: right of the screen's middle and down from its top, as parts of its height. */
export const WHEEL_SCREEN = { right: -0.044, down: 0.678 }

/** The wheel's middle over the snowfield's, its radius, and how far it leans back toward the camera's eye. */
const HUB = Vector3.create(0, 5, 2)
const RADIUS = 4.6
const LEAN = 30
/** The painted wheel stops short of the picture's edge (scripts/build-frostwatch-wheel.py: 123 of 128). */
const FACE_SIZE = (RADIUS * 2 * 128) / 123
const GROUND = -0.5
const WEDGE = 360 / GW_WHEEL.length
const BULBS = 20

const TEX_FACE = 'images/frostwatch/wheel-face.png'
const TEX_FLAKE = 'images/frostwatch/flake.png'
const TEX_STAR = 'images/gravewatch/star.png'
const MODEL = {
  // The wheel itself, made by tools/build-yule-wheel.py from the measures above: what stands, what turns, and the pointer's tongue.
  stand: 'models/frostwatch/yule_wheel_stand.glb',
  disc: 'models/frostwatch/yule_wheel_disc.glb',
  pointer: 'models/frostwatch/yule_wheel_pointer.glb',
  gifts: 'models/frostwatch/gifts.glb',
  nutcracker: 'models/frostwatch/nutcracker.glb',
  yuleTree: 'models/frostwatch/yule_tree.glb'
}
const BULB_COLOURS = [Color4.create(1, 0.2, 0.16, 1), Color4.create(1, 0.82, 0.3, 1), Color4.create(0.24, 1, 0.42, 1), Color4.create(0.66, 0.9, 1, 1)]
/** A bulb's glow when dim, lit and flashing. */
const BULB_GLOW = [0.2, 2.4, 5.5]
// The protocol enums are const enums in the SDK typings: no runtime export.
const BLEND_ADD = 1 as PBParticleSystem_BlendMode
const PLAYING = 0 as PBParticleSystem_PlaybackState

let group: Entity
let lean: Entity
let turning: Entity
let flapper: Entity
let glow: Entity
const lights: Entity[] = []
const bulbs: { entity: Entity; colour: Color4; level: number }[] = []
let clock = 0
let shown = true
let shownAngle = NaN
let shownFlap = NaN
let shownFlare = 0
/** The stop that has had its snow and stars, by the wheel's resting angle. */
let cheered = NaN
/** How long the lights go on flashing, and the bursts still to come. */
let party = 0
const queue: { at: number; gold: boolean; count: number }[] = []
const effects: { entity: Entity; left: number }[] = []

/** The wheel, its stand and what stands round it, under the snowfield's root; built once. */
export function buildFrostWheel(root: Entity) {
  group = engine.addEntity()
  Transform.create(group, { parent: root })

  // Everything on the wheel is laid out in the wheel's own plane: x across, y up its face, z into it.
  lean = engine.addEntity()
  Transform.create(lean, { parent: group, position: HUB, rotation: Quaternion.fromEulerDegrees(LEAN, 0, 0) })
  // What stands still: the marquee ring, the pointer's housing and star, the trestles on their runners.
  model(group, MODEL.stand)
  // What turns: the board, the gold rim, a peg on every line between two wedges for the pointer to knock on, the hub; the painted face over the board.
  turning = engine.addEntity()
  Transform.create(turning, { parent: lean, position: Vector3.create(0, 0, -0.2) })
  const face = engine.addEntity()
  Transform.create(face, { parent: turning, scale: Vector3.create(FACE_SIZE, FACE_SIZE, 1) })
  // The plane's corners run bottom-left, top-left, top-right, bottom-right as the camera sees them (seen in-game: the
  // other order drew the face a quarter turn clockwise, so the wheel stopped two and a half wedges off its prize).
  MeshRenderer.setPlane(face, [0, 0, 0, 1, 1, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 0])
  Material.setPbrMaterial(face, {
    texture: Material.Texture.Common({ src: TEX_FACE }), emissiveTexture: Material.Texture.Common({ src: TEX_FACE }), albedoColor: Color4.White(),
    emissiveColor: Color3.White(), emissiveIntensity: 0.75, transparencyMode: MaterialTransparencyMode.MTM_ALPHA_TEST, alphaTest: 0.5,
    roughness: 0.9, metallic: 0, specularIntensity: 0, castShadows: false
  })
  model(turning, MODEL.disc)

  // Lights in the ring's channel, one in each gold cup.
  for (let i = 0; i < BULBS; i++) {
    const a = (i / BULBS) * Math.PI * 2
    const colour = BULB_COLOURS[i % BULB_COLOURS.length]
    const entity = ball(lean, Vector3.create(Math.sin(a) * (RADIUS + 0.82), Math.cos(a) * (RADIUS + 0.82), -0.26), 0.36, colour, BULB_GLOW[1])
    bulbs.push({ entity, colour, level: 1 })
  }

  // The pointer: a red tongue hung from the housing on the ring's top, which the pegs push aside as they pass.
  flapper = engine.addEntity()
  Transform.create(flapper, { parent: lean, position: Vector3.create(0, RADIUS + 0.75, -0.78) })
  model(flapper, MODEL.pointer)

  // Round it, turned to the wheel's camera: a nutcracker on guard and a heap of gifts by each trestle, a lit tree behind each shoulder.
  const facing = (x: number, z: number) => (Math.atan2(WHEEL_CAMERA_AT.x - x, WHEEL_CAMERA_AT.z - z) * 180) / Math.PI
  const stand = (src: string, x: number, z: number, scale: number, turn = 0) => {
    const e = engine.addEntity()
    Transform.create(e, { parent: group, position: Vector3.create(x, GROUND, z), rotation: Quaternion.fromEulerDegrees(0, facing(x, z) + turn, 0), scale: Vector3.create(scale, scale, scale) })
    GltfContainer.create(e, { src, invisibleMeshesCollisionMask: 0, visibleMeshesCollisionMask: 0 })
  }
  for (const side of [-1, 1]) {
    stand(MODEL.nutcracker, side * 8.6, 1.2, 1.8)
    stand(MODEL.gifts, side * 8.4, -1.5, 1.2, side * 25)
    stand(MODEL.gifts, side * 9.4, 3.4, 0.9, side * -30)
    stand(MODEL.yuleTree, side * 12, 7, 0.6)
  }

  // A warm lamp on the face, another that flares when the wheel pays, and a pool of light at each tree.
  lamp(Vector3.create(0, 9.5, -4.5), Color3.create(1, 0.9, 0.74), 6, 26)
  lamp(Vector3.create(-11, 6, 4), Color3.create(1, 0.74, 0.4), 4, 16)
  lamp(Vector3.create(11, 6, 4), Color3.create(1, 0.74, 0.4), 4, 16)
  glow = lamp(Vector3.create(0, 6.5, -2), Color3.create(1, 0.84, 0.45), 0, 22)
}

/** On the wheel's tab the wheel stands in the snow; off it, it is put away and its lamps are out. */
export function setFrostWheelShown(on: boolean) {
  if (on === shown) return
  shown = on
  Transform.getMutable(group).scale = on ? Vector3.One() : Vector3.Zero()
  for (const e of lights) LightSource.getMutable(e).active = on
}

/** One frame of the wheel: its angle, the pointer, the lights, and the snow and stars of a stop. */
export function drawFrostWheel(dt: number) {
  clock += dt
  for (let i = effects.length - 1; i >= 0; i--) {
    effects[i].left -= dt
    if (effects[i].left <= 0) {
      engine.removeEntity(effects[i].entity)
      effects.splice(i, 1)
    }
  }
  if (!shown) return
  const spin = wheelState()
  const angle = spin ? spin.angle : wheelRestAngle()
  const speed = spin && !spin.done ? spin.speed : 0

  // Clockwise to the eye is a turn back about z: the camera looks down +z, where a turn about z runs counter-clockwise
  // (seen in-game with the face the right way up: turned forward, the wheel stopped two wedges short of its prize).
  const turned = Math.round(angle * 10) / 10
  if (turned !== shownAngle) {
    shownAngle = turned
    Transform.getMutable(turning).rotation = Quaternion.fromEulerDegrees(0, 0, -turned)
  }
  // The pointer's tongue: pushed over as a peg comes through, let go a few degrees on. The wheel rests clear of the pegs.
  const past = (((angle + WEDGE / 2) % WEDGE) + WEDGE) % WEDGE
  const push = speed <= 0 ? 0 : past < 5 ? past / 5 : Math.max(0, 1 - (past - 5) / 3)
  const flap = Math.round(push * 26)
  if (flap !== shownFlap) {
    shownFlap = flap
    Transform.getMutable(flapper).rotation = Quaternion.fromEulerDegrees(0, 0, flap)
  }

  // The stop: once per spin, and only if it is seen as it happens.
  if (spin?.done && cheered !== spin.angle) {
    cheered = spin.angle
    if (spin.sinceDone < 0.6) cheer(GW_WHEEL[spin.target])
  }
  for (let i = queue.length - 1; i >= 0; i--) {
    queue[i].at -= dt
    if (queue[i].at > 0) continue
    burst(queue[i].gold, queue[i].count)
    queue.splice(i, 1)
  }
  party = Math.max(0, party - dt)
  const flare = party > 0 ? Math.round(6 + 5 * Math.sin(clock * 14)) : 0
  if (flare !== shownFlare) {
    shownFlare = flare
    LightSource.getMutable(glow).intensity = flare
  }

  // The lights: all flashing after a stop, a chase the way the wheel turns while it spins, every other one by turns at rest.
  const beat = Math.floor(clock * (party > 0 ? 9 : 1.4))
  const head = Math.floor(clock * Math.min(14, Math.max(6, speed / 60)))
  bulbs.forEach((bulb, i) => {
    let level: number
    if (party > 0) level = (beat + i) % 2 === 0 ? 2 : 0
    else if (speed > 0) {
      const behind = (((head - i) % 5) + 5) % 5
      level = behind === 0 ? 2 : behind === 1 ? 1 : 0
    } else level = (beat + i) % 2 === 0 ? 1 : 0
    if (level === bulb.level) return
    bulb.level = level
    solid(bulb.entity, bulb.colour, BULB_GLOW[level])
  })
}

/** What a stop throws up: a puff of snow for a small prize, snow and stars for a good one, a long shower for gear and the jackpot. */
function cheer(prize: GwSegment) {
  const jackpot = prize.kind === 'embers' && prize.amount >= GW_WHEEL_JACKPOT
  const big = jackpot || prize.kind === 'gear'
  const good = big || prize.kind === 'mult' || prize.kind === 'curse' || (prize.kind === 'embers' && prize.amount >= 60) || (prize.kind === 'coins' && prize.amount >= 1000)
  queue.push({ at: 0, gold: false, count: good ? 60 : 26 })
  if (good) queue.push({ at: 0.12, gold: true, count: 40 })
  party = jackpot ? 6 : big ? 3.2 : good ? 1.8 : 0.9
  const more = jackpot ? 12 : big ? 5 : 0
  for (let i = 1; i <= more; i++) queue.push({ at: i * 0.42, gold: i % 2 === 1, count: 46 })
}

/** Snowflakes or gold stars flung out from the wheel's face. */
function burst(gold: boolean, count: number) {
  const e = engine.addEntity()
  Transform.create(e, { parent: lean, position: Vector3.create(0, 0, -1.2) })
  ParticleSystem.create(e, {
    texture: { src: gold ? TEX_STAR : TEX_FLAKE }, blendMode: BLEND_ADD, rate: 0, maxParticles: count + 10, lifetime: 1.5, gravity: 0, additionalForce: Vector3.create(0, -2.2, 0),
    initialSize: { start: gold ? 0.3 : 0.26, end: gold ? 0.6 : 0.58 }, sizeOverTime: { start: 1, end: 0.25 },
    initialColor: gold ? { start: Color4.create(1, 0.86, 0.36, 1), end: Color4.create(1, 0.62, 0.18, 1) } : { start: Color4.create(1, 1, 1, 1), end: Color4.create(0.7, 0.9, 1, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 1, 1, 0) },
    initialVelocitySpeed: { start: 4, end: 9.5 }, shape: ParticleSystem.Shape.Sphere({ radius: 1.4 }),
    bursts: { values: [{ time: 0, count, cycles: 1 }] }, active: true, loop: false, playbackState: PLAYING
  })
  effects.push({ entity: e, left: 2 })
}

// --- parts ------------------------------------------------------------------------------------

/** A flat colour that carries a little of its own light, so it reads in the night. */
function solid(e: Entity, colour: Color4, glowing: number) {
  Material.setPbrMaterial(e, {
    albedoColor: colour, emissiveColor: Color3.create(colour.r, colour.g, colour.b), emissiveIntensity: glowing, roughness: 0.55, metallic: 0, specularIntensity: 0.4, castShadows: false
  })
}

function ball(parent: Entity, position: Vector3, size: number, colour: Color4, glowing: number): Entity {
  const e = engine.addEntity()
  Transform.create(e, { parent, position, scale: Vector3.create(size, size, size) })
  MeshRenderer.setSphere(e)
  solid(e, colour, glowing)
  return e
}

/** One of the wheel's own models, at its parent's origin. They are made facing +z like the rest; the wheel faces the camera, down -z. */
function model(parent: Entity, src: string) {
  const e = engine.addEntity()
  Transform.create(e, { parent, rotation: Quaternion.fromEulerDegrees(0, 180, 0) })
  GltfContainer.create(e, { src, invisibleMeshesCollisionMask: 0, visibleMeshesCollisionMask: 0 })
}

function lamp(position: Vector3, color: Color3, intensity: number, range: number): Entity {
  const e = engine.addEntity()
  Transform.create(e, { parent: group, position })
  LightSource.create(e, { type: LightSource.Type.Point({}), color, intensity, range, shadow: false, active: true })
  lights.push(e)
  return e
}
