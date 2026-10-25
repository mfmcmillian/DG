// The Drowned Coast's small life (models from scripts/build-coast-critters.py):
// gulls on the rails and crabs on the shore that answer the party, each client
// staging its own (nothing here is shared or fought).
//
//   gulls   a roost of them sits on a rail (ROOSTS) until a hero comes within
//           FLUSH_GULLS metres; then, one after another, they go up with a cry
//           and fly a loop out over the water and back to the rail, and keep
//           flying it until the party has gone and they are over the rail again,
//           when they settle. The flight is one engine tween sequence per bird
//           (position) and one on its body (heading and bank): the scene writes
//           nothing while they fly but the odd clip change.
//   crabs   a few on a shore until a hero is within FLUSH_CRABS metres; then they
//           scuttle sideways for the edge and drop into the sea with a splash,
//           and are back on their rock a while after the party has left.
//
// At most MAX_UP roosts are in the air at once; a roost passed while the sky is
// full sits tight. The director's rule (src/ambience.ts): life that answers you
// is worth more than life that loops, and it is bounded.

import { Animator, ColliderLayer, EasingFunction, engine, Entity, GltfContainer, PBTween, Transform, Tween, TweenLoop, TweenSequence, VisibilityComponent } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { fxMagicBurst, fxSound } from './combatFx'
import { getDungeonState, onDungeonLoaded } from './dungeon'
import { floorLift } from './dungeon/config'
import { isHeadless } from './multiplayer'
import { SEA_BELOW } from './sea'

const GULL_SRC = 'models/kits/coast/coast_gull.glb'
const CRAB_SRC = 'models/kits/coast/coast_crab.glb'
export const CRITTER_ASSETS = [GULL_SRC, CRAB_SRC]

/** A hero this near puts the roost up. */
const FLUSH_GULLS = 7.5
const FLUSH_CRABS = 5
/** The party this far from a roost counts as gone (the gulls settle, the crabs come back after CRAB_RETURN s). */
const GONE = 24
const CRAB_RETURN = 7
/** Roosts in the air at once. */
const MAX_UP = 2
/** The rail's top over the floor, where a gull stands. */
const RAIL = 1.0
/** How often the roosts are looked at. */
const TICK = 1 / 3
/** The gull's flight: up and out, round a ring over the water, and back to the rail (seconds per leg). */
const CLIMB = 1.3
const RING_LEG = 1.6
const RING_LEGS = 4
const LAND = 1.5
const FLIGHT = CLIMB + RING_LEG * RING_LEGS + LAND
/** The crab's run for the edge and its drop. */
const SCUTTLE = 1.3
const DROP = 0.55

type Roost = {
  kind: 'gulls' | 'crabs'
  x: number
  z: number
  /** Unit step toward the water (gulls fly out that way; crabs run that way to the edge `run` metres off). */
  out: [number, number]
  count: number
  run?: number
}

/** Where the Coast's life sits (src/dungeon/coast.ts rooms, in metres). */
const ROOSTS: Roost[] = [
  { kind: 'gulls', x: 214, z: 206.3, out: [0, -1], count: 3 },        // the Landing's north rail
  { kind: 'gulls', x: 199.2, z: 195, out: [1, 0], count: 3 },         // the Reef's east rail
  { kind: 'gulls', x: 30, z: 15.8, out: [0, -1], count: 4 },          // the Shelf's north rail
  { kind: 'gulls', x: 182, z: 44.2, out: [0, 1], count: 3 },          // the Boneyard's south rail
  { kind: 'gulls', x: 149.2, z: 172, out: [1, 0], count: 2 },         // the Lighthouse Rock's east rail, south of the Teeth's bridge
  { kind: 'gulls', x: 70, z: 150.8, out: [0, -1], count: 3 },         // the Brig's north rail
  { kind: 'gulls', x: 91, z: 11, out: [-0.7, -0.7], count: 2 },       // the flagship's bow
  { kind: 'crabs', x: 226, z: 226.5, out: [0, 1], count: 3, run: 3.6 },   // the Landing's south-east shore
  { kind: 'crabs', x: 8.5, z: 40, out: [-1, 0], count: 3, run: 3.6 },     // the Shelf's west shore
  { kind: 'crabs', x: 153.5, z: 211, out: [-1, 0], count: 2, run: 3.6 },  // the Reef's west end
  { kind: 'crabs', x: 8.5, z: 72, out: [-1, 0], count: 3, run: 3.6 },     // the Dock's west shore
  { kind: 'crabs', x: 216.5, z: 177, out: [1, 0], count: 2, run: 3.6 }    // the Teeth's east shore
]

type Critter = {
  root: Entity
  body: Entity
  perch: Vector3
  yaw: number
  /** Gulls: when this one goes up (staggered), and when it did; crabs: when it ran. -1: on its perch. */
  upAt: number
  flewAt: number
  clip: string
  /** Crabs: in the sea. */
  gone: boolean
}

type Live = { roost: Roost; critters: Critter[]; up: boolean; goneSince: number }

const SEA = Color4.create(0.6, 0.95, 0.9, 1)
let live: Live[] = []
let floorY = 0
let elapsed = 0
let tick = 0
let started = false

export function initializeCoastCritters() {
  if (started || isHeadless()) return
  started = true
  engine.addSystem(update)
  onDungeonLoaded((state) => {
    clear()
    if (state.style.id === 'coast') build()
  })
}

function build() {
  floorY = floorLift(getDungeonState().style)
  live = ROOSTS.map((roost) => ({ roost, critters: roost.kind === 'gulls' ? gulls(roost) : crabs(roost), up: false, goneSince: -1 }))
}

function clear() {
  for (const l of live) for (const c of l.critters) engine.removeEntityWithChildren(c.root)
  live = []
}

function critter(src: string, perch: Vector3, yaw: number, clips: string[], first: string): Critter {
  const root = engine.addEntity()
  Transform.create(root, { position: Vector3.clone(perch) })
  const body = engine.addEntity()
  Transform.create(body, { parent: root, rotation: Quaternion.fromEulerDegrees(0, yaw, 0) })
  GltfContainer.create(body, { src, visibleMeshesCollisionMask: ColliderLayer.CL_NONE, invisibleMeshesCollisionMask: ColliderLayer.CL_NONE })
  Animator.create(body, { states: clips.map((clip) => ({ clip, playing: clip === first, loop: true })) })
  return { root, body, perch, yaw, upAt: -1, flewAt: -1, clip: first, gone: false }
}

/** The roost's gulls along the rail, a pace apart, each facing a little differently out to sea. */
function gulls(roost: Roost): Critter[] {
  const along: [number, number] = [-roost.out[1], roost.out[0]]
  const out = []
  for (let i = 0; i < roost.count; i++) {
    const t = (i - (roost.count - 1) / 2) * 1.1
    const perch = Vector3.create(roost.x + along[0] * t, floorY + RAIL, roost.z + along[1] * t)
    const yaw = (Math.atan2(roost.out[0], roost.out[1]) * 180) / Math.PI + (i % 2 ? 25 : -20) + i * 7
    out.push(critter(GULL_SRC, perch, yaw, ['perch', 'flap', 'glide'], 'perch'))
  }
  return out
}

/** The roost's crabs in a loose knot on the shore, turned every way. */
function crabs(roost: Roost): Critter[] {
  const out = []
  for (let i = 0; i < roost.count; i++) {
    const a = i * 2.3 + 0.7
    const perch = Vector3.create(roost.x + Math.sin(a) * 0.8, floorY + 0.01, roost.z + Math.cos(a) * 0.8)
    out.push(critter(CRAB_SRC, perch, (i * 137) % 360, ['sit', 'scuttle'], 'sit'))
  }
  return out
}

function update(dt: number) {
  elapsed += dt
  tick += dt
  if (tick < TICK || !live.length) return
  tick = 0
  const me = Transform.getOrNull(engine.PlayerEntity)?.position
  if (!me) return
  const inAir = live.reduce((n, l) => n + (l.up ? 1 : 0), 0)
  let room = MAX_UP - inAir
  for (const l of live) {
    const d = Math.hypot(l.roost.x - me.x, l.roost.z - me.z)
    if (!l.up) {
      const reach = l.roost.kind === 'gulls' ? FLUSH_GULLS : FLUSH_CRABS
      if (d < reach && room > 0) {
        room--
        flush(l)
      }
      continue
    }
    if (l.roost.kind === 'gulls') tickGulls(l, d > GONE)
    else tickCrabs(l, d > GONE)
  }
}

function flush(l: Live) {
  l.up = true
  l.goneSince = -1
  l.critters.forEach((c, i) => {
    c.upAt = elapsed + i * 0.35
    c.flewAt = -1
  })
  if (l.roost.kind === 'gulls') fxSound('gull_cry', 0.7)
}

// --- gulls -------------------------------------------------------------------------------------

function tickGulls(l: Live, gone: boolean) {
  let flying = 0
  for (const c of l.critters) {
    if (c.flewAt < 0) {
      if (elapsed >= c.upAt) {
        takeOff(c, l.roost)
        flying++
      }
      continue
    }
    const phase = (elapsed - c.flewAt) % FLIGHT
    // Over the rail again, and the party gone: settle.
    if (gone && phase < TICK * 1.3) {
      settle(c)
      continue
    }
    flying++
    // Beating up and out, gliding round the ring, beating again to land.
    const want = phase < CLIMB + 0.6 ? 'flap' : phase < FLIGHT - LAND - 0.3 ? 'glide' : 'flap'
    if (want !== c.clip) {
      c.clip = want
      Animator.playSingleAnimation(c.body, want, false)
    }
  }
  if (!flying && l.critters.every((c) => c.flewAt < 0 && c.upAt < 0)) l.up = false
}

/**
 * The flight as two tween sequences that loop together: the root's position
 * round the legs, the body's heading (and bank) leg by leg. A loop starts and
 * ends on the perch, so a bird landing is a bird at the top of its loop.
 */
function takeOff(c: Critter, roost: Roost) {
  c.flewAt = elapsed
  c.clip = 'flap'
  Animator.playSingleAnimation(c.body, 'flap', true)
  const out = Vector3.create(roost.out[0], 0, roost.out[1])
  const side = Vector3.create(-out.z, 0, out.x)
  // Which way round, and how far out: each bird its own ring.
  const seed = Math.abs(Math.round(c.perch.x * 7 + c.perch.z * 13))
  const turn = seed % 2 === 0 ? 1 : -1
  const radius = 6 + (seed % 3) * 1.2
  const height = 5 + (seed % 4) * 0.8
  const centre = Vector3.add(c.perch, Vector3.add(Vector3.scale(out, radius + 2.5), Vector3.create(0, height, 0)))
  // The ring's first point is the one nearest the rail (the climb's end), then on round, the way `turn` says.
  const back = Vector3.scale(out, -1)
  const points: Vector3[] = []
  for (let k = 0; k < RING_LEGS; k++) {
    const a = (k / RING_LEGS) * Math.PI * 2 * turn
    const dir = Vector3.add(Vector3.scale(back, Math.cos(a)), Vector3.scale(side, Math.sin(a)))
    points.push(Vector3.add(centre, Vector3.add(Vector3.scale(dir, radius), Vector3.create(0, Math.sin(a) * 0.8, 0))))
  }
  // Up to the ring's near point, all the way round it, and down from there.
  const path = [c.perch, ...points, points[0], c.perch]
  const seconds = [CLIMB, ...Array<number>(RING_LEGS).fill(RING_LEG), LAND]
  const moves: PBTween[] = []
  const turns: PBTween[] = []
  for (let i = 0; i < path.length - 1; i++) {
    const from = path[i]
    const to = path[i + 1]
    const ms = seconds[i] * 1000
    const ease = i === 0 ? EasingFunction.EF_EASEOUTSINE : i === path.length - 2 ? EasingFunction.EF_EASEINSINE : EasingFunction.EF_LINEAR
    moves.push({ duration: ms, easingFunction: ease, mode: Tween.Mode.Move({ start: Vector3.clone(from), end: Vector3.clone(to) }) })
    turns.push({ duration: ms, easingFunction: ease, mode: Tween.Mode.Rotate({ start: heading(path, i, turn), end: heading(path, i + 1, turn) }) })
  }
  Tween.createOrReplace(c.root, moves[0])
  TweenSequence.createOrReplace(c.root, { sequence: moves.slice(1), loop: TweenLoop.TL_RESTART })
  Tween.createOrReplace(c.body, turns[0])
  TweenSequence.createOrReplace(c.body, { sequence: turns.slice(1), loop: TweenLoop.TL_RESTART })
}

/** The bird's attitude at a path point: facing the next leg (or the last, landing), banked into the turn on the ring, nosed up climbing and down landing. */
function heading(path: Vector3[], i: number, turn: number): Quaternion {
  const last = path.length - 1
  const from = path[Math.min(i, last - 1)]
  const to = path[Math.min(i + 1, last)]
  const yaw = (Math.atan2(to.x - from.x, to.z - from.z) * 180) / Math.PI
  const onRing = i > 0 && i < last - 1
  const bank = onRing ? -18 * turn : 0
  const pitch = i === 0 ? -14 : i >= last - 1 ? 10 : 0
  return Quaternion.fromEulerDegrees(pitch, yaw, bank)
}

function settle(c: Critter) {
  Tween.deleteFrom(c.root)
  TweenSequence.deleteFrom(c.root)
  Tween.deleteFrom(c.body)
  TweenSequence.deleteFrom(c.body)
  Transform.getMutable(c.root).position = Vector3.clone(c.perch)
  Transform.getMutable(c.body).rotation = Quaternion.fromEulerDegrees(0, c.yaw, 0)
  c.flewAt = -1
  c.upAt = -1
  c.clip = 'perch'
  Animator.playSingleAnimation(c.body, 'perch', true)
}

// --- crabs -------------------------------------------------------------------------------------

function tickCrabs(l: Live, gone: boolean) {
  const out = Vector3.create(l.roost.out[0], 0, l.roost.out[1])
  for (const c of l.critters) {
    if (c.gone) continue
    if (c.flewAt < 0) {
      if (elapsed >= c.upAt) scuttle(c, out, l.roost.run ?? 3.5)
      continue
    }
    if (elapsed - c.flewAt >= SCUTTLE + DROP) {
      // Into the sea: a splash where it went in, and it is gone for now.
      const edge = Vector3.add(c.perch, Vector3.scale(out, (l.roost.run ?? 3.5) + 0.8))
      fxMagicBurst(Vector3.create(edge.x, floorY - SEA_BELOW + 1.1, edge.z), SEA, 0.5)
      VisibilityComponent.createOrReplace(c.body, { visible: false })
      Tween.deleteFrom(c.root)
      TweenSequence.deleteFrom(c.root)
      c.gone = true
    }
  }
  if (!l.critters.every((c) => c.gone)) return
  // All in the water: once the party has been gone a while, back on the rock.
  if (!gone) {
    l.goneSince = -1
    return
  }
  if (l.goneSince < 0) l.goneSince = elapsed
  if (elapsed - l.goneSince < CRAB_RETURN) return
  for (const c of l.critters) {
    Transform.getMutable(c.root).position = Vector3.clone(c.perch)
    Transform.getMutable(c.body).rotation = Quaternion.fromEulerDegrees(0, c.yaw, 0)
    VisibilityComponent.createOrReplace(c.body, { visible: true })
    c.gone = false
    c.flewAt = -1
    c.upAt = -1
    c.clip = 'sit'
    Animator.playSingleAnimation(c.body, 'sit', true)
  }
  l.up = false
  l.goneSince = -1
}

/** Sideways for the edge (a crab runs side-on), then over it and down into the water. */
function scuttle(c: Critter, out: Vector3, run: number) {
  c.flewAt = elapsed
  c.clip = 'scuttle'
  Animator.playSingleAnimation(c.body, 'scuttle', true)
  const edge = Vector3.add(c.perch, Vector3.scale(out, run))
  const splash = Vector3.add(edge, Vector3.add(Vector3.scale(out, 0.8), Vector3.create(0, -(SEA_BELOW + 1.5), 0)))
  Transform.getMutable(c.body).rotation = Quaternion.fromEulerDegrees(0, (Math.atan2(out.x, out.z) * 180) / Math.PI + 90, 0)
  Tween.createOrReplace(c.root, { duration: SCUTTLE * 1000, easingFunction: EasingFunction.EF_EASEINSINE, mode: Tween.Mode.Move({ start: Vector3.clone(c.perch), end: edge }) })
  TweenSequence.createOrReplace(c.root, {
    sequence: [{ duration: DROP * 1000, easingFunction: EasingFunction.EF_EASEINQUAD, mode: Tween.Mode.Move({ start: edge, end: splash }) }],
    loop: undefined
  })
}
