// The director of what lives in a level besides the fight, and what it may cost.
//
// Everything ambient is engine-driven (tweens, clips, particle systems, audio
// loops) and costs the scene nothing per frame; what it costs is the renderer's,
// and the renderer pays for all of it whether it is in view or not. So the
// director walks the registry a few times a second, never per frame, and
//
//   emitters   (watchEmitter) a particle system far from the player stops
//              emitting and resumes before it comes back into view: the sea's
//              breakers on fifteen islets are drawn only round the one the party
//              is on;
//   voices     (watchVoice) an ambient loop is a source at the camera (the high
//              crawler camera would attenuate a source on the ground to nothing),
//              its volume set here from the player's distance to where it belongs,
//              and stopped when it is out of earshot;
//   the probe  (ambientProbe) for the preview HUD: the scene's frame time, the
//              entity count, and how much of the registry is live.
//
// Registered things are dropped when their entities go (a rebuilt level clears
// its own); nothing here needs telling.

import { AudioSource, engine, Entity, ParticleSystem, Transform } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { isHeadless } from './multiplayer'

/** An emitter stops this far from the player and resumes this near (the gap keeps one on the edge from flickering). */
const EMITTER_OFF = 90
const EMITTER_ON = 72
/** How often the director looks. */
const TICK = 1 / 3

type Emitter = { entity: Entity; x: number; z: number; on: boolean }
type Voice = { entity: Entity; x: number; z: number; volume: number; near: number; far: number; level: number }

const emitters: Emitter[] = []
const voices: Voice[] = []

/** A particle system that belongs at (x, z): emitting only while the player is near. */
export function watchEmitter(entity: Entity, x: number, z: number) {
  emitters.push({ entity, x, z, on: true })
}

/**
 * An ambient loop that belongs at (x, z): `src` plays at the camera at `volume`
 * within `near` metres of the spot, fading to nothing by `far`. The entity is the
 * caller's to remove (parent it to what it belongs to).
 */
export function watchVoice(entity: Entity, src: string, x: number, z: number, volume: number, near: number, far: number) {
  Transform.createOrReplace(entity, { position: Vector3.Zero(), parent: engine.CameraEntity })
  AudioSource.create(entity, { audioClipUrl: src, playing: false, loop: true, volume: 0 })
  voices.push({ entity, x, z, volume, near, far, level: 0 })
}

let tick = 0
let probeTick = 0
let dtSum = 0
let dtCount = 0
let worstDt = 0
let frameMs = 0
let worstMs = 0
let entities = 0
let started = false

export function initializeAmbience() {
  if (started || isHeadless()) return
  started = true
  engine.addSystem(update)
}

function update(dt: number) {
  dtSum += dt
  dtCount++
  if (dt > worstDt) worstDt = dt
  tick += dt
  if (tick < TICK) return
  tick = 0
  const me = Transform.getOrNull(engine.PlayerEntity)?.position
  if (!me) return
  for (let i = emitters.length - 1; i >= 0; i--) {
    const em = emitters[i]
    if (!ParticleSystem.has(em.entity)) {
      emitters.splice(i, 1)
      continue
    }
    const d = Math.hypot(em.x - me.x, em.z - me.z)
    const want = em.on ? d < EMITTER_OFF : d < EMITTER_ON
    if (want === em.on) continue
    em.on = want
    ParticleSystem.getMutable(em.entity).active = want
  }
  for (let i = voices.length - 1; i >= 0; i--) {
    const v = voices[i]
    if (!AudioSource.has(v.entity)) {
      voices.splice(i, 1)
      continue
    }
    const d = Math.hypot(v.x - me.x, v.z - me.z)
    const level = d <= v.near ? v.volume : d >= v.far ? 0 : v.volume * (1 - (d - v.near) / (v.far - v.near))
    if (Math.abs(level - v.level) < 0.02 && (level > 0) === (v.level > 0)) continue
    v.level = level
    const source = AudioSource.getMutable(v.entity)
    source.volume = level
    source.playing = level > 0
  }
  // The probe, once a second: the frame times since, and the entity count (a walk of every Transform: not every tick).
  if (++probeTick >= 3) {
    probeTick = 0
    frameMs = dtCount ? (dtSum / dtCount) * 1000 : 0
    worstMs = worstDt * 1000
    dtSum = dtCount = worstDt = 0
    let n = 0
    for (const _ of engine.getEntitiesWith(Transform)) n++
    entities = n
  }
}

/** One line for the preview HUD: frame time (mean and worst over the last second), entities, and the registry's live counts. */
export function ambientProbe(): string {
  const live = emitters.reduce((n, em) => n + (em.on ? 1 : 0), 0)
  const heard = voices.reduce((n, v) => n + (v.level > 0 ? 1 : 0), 0)
  return `${frameMs.toFixed(1)} ms (worst ${worstMs.toFixed(0)}) | ${entities} entities | emitters ${live}/${emitters.length} | voices ${heard}/${voices.length}`
}
