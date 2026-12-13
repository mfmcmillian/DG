// The Long Night's rune traps: every camp in the gorge has a ring of runes cut
// into the snow, and when one of Krampus's raiders steps onto it a ring of
// stakes comes up through the floor. It takes half the life of whatever stands
// on it (a keeper shrugs most of it off) and bites a hero caught there too, so
// the play is to stand on the far side and let them come to you across it.
// Then it lies spent for a few breaths before the runes light again.
//
// The host decides when a trap springs and what it does (src/dungeonEnemies.ts,
// with the numbers below); every client draws it from the `snare` message.
// The generator plants one per combat room for a style with `floorTraps`
// (src/dungeon/config.ts), and both sides read them off the rooms in the same
// order, so a trap's index means the same trap everywhere.

import { engine, Entity, GltfContainer, Transform } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { createDecal, Decal, destroyDecal, fxMagicBurst, fxSound, updateDecal } from './combatFx'
import { floorY } from './courtyard'
import { onDungeonLoaded } from './dungeon'
import { cellCenter } from './dungeon/config'
import { isHeadless } from './multiplayer'

/** The host's numbers: how near an enemy sets it off and how far it reaches (metres), the seconds it lies spent, the share of an enemy's (and a boss's) full health it takes, and what it does to a hero before the run's damage scale. */
export const FROST_TRAP = { trigger: 1.7, radius: 2.3, cool: 6, share: 0.5, bossShare: 0.06, damage: 14 }

const STAKE = 'models/kits/vik/vik_spikes.gltf'
/** What the traps stand up, for the preload plan. */
export const FROST_TRAP_ASSETS = [STAKE]

/** The stakes wait this far under the floor; they come up in RISE seconds, stand for HOLD and sink over SINK. */
const DEPTH = 2.8
const RISE = 0.12
const HOLD = 0.9
const SINK = 0.8

const ICE = Color3.create(0.5, 0.9, 1)
const SPENT = Color3.create(0.35, 0.4, 0.5)

type Trap = {
  at: Vector3
  ring: Decal
  stakes: Entity
  /** Seconds since it sprang; negative while the stakes are down. */
  age: number
  /** Seconds until the runes light again. */
  spent: number
}

let traps: Trap[] = []
/** How many of the gorge's enemies its traps have finished this run, as the host last told it. */
let kills = 0
/** How many ambushes have been sprung in this gorge (src/dungeonEnemies.ts questAmbush). */
let ambushes = 0
let initialized = false

/** The ring is drawn at one size whatever its brightness (updateDecal grows a decal with its progress). */
function light(trap: Trap, armed: boolean) {
  const progress = armed ? 0.6 : 0.1
  updateDecal(trap.ring, true, trap.at, FROST_TRAP.radius / (0.45 + 0.55 * progress), progress, armed ? ICE : SPENT)
}

function build(at: Vector3): Trap {
  const stakes = engine.addEntity()
  Transform.create(stakes, { position: Vector3.create(at.x, at.y - DEPTH, at.z) })
  // An outer ring leaning out over whoever stands on the runes, and a few upright in the middle.
  const stake = (angle: number, radius: number, lean: number, height: number) => {
    const e = engine.addEntity()
    Transform.create(e, {
      parent: stakes,
      position: Vector3.create(Math.sin(angle) * radius, 0, Math.cos(angle) * radius),
      rotation: Quaternion.fromEulerDegrees(lean, (angle * 180) / Math.PI, 0),
      scale: Vector3.create(1.7, height, 1.7)
    })
    GltfContainer.create(e, { src: STAKE, invisibleMeshesCollisionMask: 0, visibleMeshesCollisionMask: 0 })
  }
  for (let i = 0; i < 9; i++) stake((i / 9) * Math.PI * 2, 1.25, 22, 1)
  for (let i = 0; i < 4; i++) stake((i / 4) * Math.PI * 2 + 0.6, 0.5, 8, 0.8)
  const trap: Trap = { at, ring: createDecal('ritual'), stakes, age: -1, spent: 0 }
  light(trap, true)
  return trap
}

function clear() {
  for (const trap of traps) {
    destroyDecal(trap.ring)
    engine.removeEntityWithChildren(trap.stakes)
  }
  traps = []
  kills = 0
  ambushes = 0
}

/** How far out of the floor the stakes stand, 0 to 1, `age` seconds after the trap sprang. */
function raised(age: number): number {
  if (age < RISE) return age / RISE
  if (age < RISE + HOLD) return 1
  return Math.max(0, 1 - (age - RISE - HOLD) / SINK)
}

function update(dt: number) {
  const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0
  for (const trap of traps) {
    if (trap.age >= 0) {
      trap.age += step
      const up = raised(trap.age)
      Transform.getMutable(trap.stakes).position = Vector3.create(trap.at.x, trap.at.y - DEPTH * (1 - up), trap.at.z)
      if (trap.age >= RISE + HOLD + SINK) trap.age = -1
    }
    if (trap.spent > 0) {
      trap.spent -= step
      if (trap.spent <= 0) light(trap, true)
    }
  }
}

/** Client: the host sprang trap `index`; `finished` is how many enemies the gorge's traps have ended so far this run. */
export function presentFrostTrap(index: number, finished: number) {
  kills = Math.max(kills, finished)
  const trap = traps[index]
  if (!trap) return
  trap.age = 0
  trap.spent = FROST_TRAP.cool
  light(trap, false)
  fxMagicBurst(Vector3.create(trap.at.x, trap.at.y + 0.8, trap.at.z), Color4.create(0.6, 0.92, 1, 1), 1.5)
  fxSound('ice_shatter', 0.85)
}

/** Client: enemies the gorge's traps have finished this run. */
export function frostTrapKills(): number {
  return kills
}

/** Client: the raiders lying in wait at a captive's camp have come out. */
export function presentFrostAmbush() {
  ambushes++
  fxSound('war_horn', 0.75)
}

/** Client: how many ambushes this gorge has seen so far. */
export function frostAmbushes(): number {
  return ambushes
}

/** Client: how many traps this gorge has. */
export function frostTrapCount(): number {
  return traps.length
}

export function initializeFrostTraps() {
  if (initialized || isHeadless()) return
  initialized = true
  onDungeonLoaded((state) => {
    clear()
    if (!state.style.floorTraps || !state.dungeon) return
    const y = floorY(state.style)
    // Room by room, as the host counts them (src/dungeonEnemies.ts createRunSim).
    for (const room of state.dungeon.rooms) {
      for (const [tx, ty] of room.traps) {
        const c = cellCenter(state.style, tx, ty)
        traps.push(build(Vector3.create(c.x, y, c.z)))
      }
    }
  })
  engine.addSystem(update)
}
