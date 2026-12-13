// Frostwatch's weather: snow falling round the hero in the hall for as long as
// the event runs. One emitter, high over the hero and following them (the bog's
// rain, slowed to a drift), and in the two places dressed for it: the Rising's yard and the
// Long Night's gorge. Gone on the road, in any other dungeon and once the event ends.

import {
  engine, Entity, ParticleSystem, PBParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_PlaybackState, PBParticleSystem_SimulationSpace, Transform
} from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { isBarrowRunOpen } from './barrowRun'
import { COURTYARD } from './courtyard'
import { isYardDressed } from './cryptFx'
import { isFrostDressed } from './frostDress'
import { isHeadless } from './multiplayer'
import { myPhase } from './party'
import { HUB } from './partyLookup'
import { GW_EVENT_END } from './shared/gravewatch'
import { isTitleOpen } from './titleScreen'

// The protocol enums are const enums in the SDK typings: no runtime export.
const BLEND_ALPHA = 0 as PBParticleSystem_BlendMode
const PLAYING = 0 as PBParticleSystem_PlaybackState
const WORLD_SPACE = 1 as PBParticleSystem_SimulationSpace

let sky: Entity | undefined
let initialized = false

function snowConfig(): PBParticleSystem {
  return {
    texture: { src: 'images/frostwatch/flake.png' },
    blendMode: BLEND_ALPHA,
    rate: 90,
    maxParticles: 420,
    lifetime: 4.5,
    gravity: 0,
    additionalForce: Vector3.create(0.4, -0.3, 0.15),
    initialSize: { start: 0.14, end: 0.3 },
    sizeOverTime: { start: 1, end: 1 },
    initialColor: { start: Color4.create(1, 1, 1, 0.95), end: Color4.create(0.88, 0.94, 1, 0.75) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 1, 1, 0.4) },
    initialVelocitySpeed: { start: 2.4, end: 3.4 },
    shape: ParticleSystem.Shape.Box({ size: Vector3.create(34, 0.5, 34) }),
    simulationSpace: WORLD_SPACE
  }
}

export function initializeFrostSnow() {
  if (initialized || isHeadless()) return
  initialized = true
  engine.addSystem(snowSystem)
}

function snowSystem() {
  const on = Date.now() < GW_EVENT_END && (myPhase() === HUB || isYardDressed() || isFrostDressed()) && !isTitleOpen() && !isBarrowRunOpen()
  const hero = on ? Transform.getOrNull(engine.PlayerEntity)?.position : undefined
  if (!hero) {
    if (sky !== undefined) {
      engine.removeEntityWithChildren(sky)
      sky = undefined
    }
    return
  }
  if (sky === undefined) {
    sky = engine.addEntity()
    Transform.create(sky, { position: Vector3.create(hero.x, COURTYARD.characterFloorY, hero.z) })
    const flakes = engine.addEntity()
    // Turned over: the box throws its flakes down its own -y, the force keeps them drifting.
    Transform.create(flakes, { parent: sky, position: Vector3.create(0, 13, 0), rotation: Quaternion.fromEulerDegrees(180, 0, 0) })
    ParticleSystem.create(flakes, { ...snowConfig(), active: true, loop: true, prewarm: true, playbackState: PLAYING })
  }
  Transform.getMutable(sky).position = Vector3.create(hero.x, COURTYARD.characterFloorY, hero.z)
}
