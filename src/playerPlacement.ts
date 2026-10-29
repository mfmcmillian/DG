import { sceneTransitionActive } from './sceneTransitionUi'
import { ColliderLayer, engine, executeTask, MeshCollider, Transform } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'
import { rearmAvatarHiding } from './avatarHiding'
import { COURTYARD, courtyardSpawnCameraTarget, courtyardSpawnPosition, floorY, isInCourtyard } from './courtyard'
import { isCrawlerCameraOn } from './dungeon/crawlerCamera'
import { isGodotClient } from './explorerAgent'

const CHECK_INTERVAL = 0.25
const RETRY_INTERVAL = 1
/**
 * Below this the player is off the floor and gets put back at the entrance.
 * A lifted floor (the Drowned Coast's islets, 8 m over the mist) lifts the
 * line with it: stepping off an edge is a fall back to the start, and the
 * support slab under the whole grid stays at the origin as the landing.
 */
function recoveryY(): number {
  return COURTYARD.supportTopY + floorY() - COURTYARD.characterFloorY - 0.05
}
let initialized = false
let placed = false
let movement: Promise<boolean> | undefined
let arrival: { position: Vector3; elapsed: number; requested: boolean; resolve: () => void; reject: (error: Error) => void } | undefined
let elapsed = 0
let retryAfter = 0

/** Menu handoffs share the same move owner as under-floor recovery. */
export async function preparePlayerForCameraReturn(position: Vector3, cameraTarget?: Vector3): Promise<void> {
  if (arrival) throw new Error('Player placement is already in progress')
  try {
    // The RPC only queues a teleport. Wait for the renderer's player transform,
    // not just its success response. The deadline also covers waiting on the RPC.
    await new Promise<void>((resolve, reject) => {
      const attempt = { position, elapsed: 0, requested: false, resolve, reject }
      arrival = attempt
      executeTask(async () => {
        try {
          if (movement) await movement
          if (arrival !== attempt) return
          const accepted = await requestMove(position, cameraTarget)
          if (arrival !== attempt) return
          if (!accepted) throw new Error('Player placement was rejected')
          attempt.requested = true
        } catch (error) {
          if (arrival !== attempt) return
          arrival = undefined
          reject(error)
        }
      })
    })
  } finally {
    retryAfter = RETRY_INTERVAL
  }
}

/** Cancel the arrival observer and queued work; an issued renderer RPC cannot be undone. */
export function cancelPlayerCameraReturn() {
  const pending = arrival
  if (!pending) return
  arrival = undefined
  pending.reject(new Error('Camera return was cancelled'))
}

/** Gameplay respawn: back to the entrance through the shared move owner, facing into the dungeon. */
export function movePlayerToSpawn() {
  if (arrival) return
  executeTask(async () => {
    try {
      if (movement) await movement
      await requestMove(courtyardSpawnPosition(), isGodotClient() && isCrawlerCameraOn() ? undefined : courtyardSpawnCameraTarget())
    } catch (error) {
      console.log('Player respawn failed', error)
    } finally {
      retryAfter = RETRY_INTERVAL
    }
  })
}

/** Dungeon handoff: move to the current entrance and resolve only after the renderer reports arrival. */
export function movePlayerToSpawnAndWait(): Promise<void> {
  // A virtual crawler camera already owns the view. Sending a native camera
  // target as well can land later on mobile and tug the view after the reveal.
  return preparePlayerForCameraReturn(
    courtyardSpawnPosition(),
    isCrawlerCameraOn() ? undefined : courtyardSpawnCameraTarget()
  )
}

function requestMove(position: Vector3, cameraTarget?: Vector3): Promise<boolean> {
  const pending = movePlayerTo({ newRelativePosition: position, cameraTarget, avatarTarget: cameraTarget })
    .then((result) => {
      // A teleport can land the avatar shown; run it through the hide again.
      rearmAvatarHiding()
      // Only an explicit refusal counts. The mobile (Godot) client answers with
      // an empty object, so an absent flag is a queued move, not a rejection;
      // the arrival watch below is what confirms the teleport took.
      return result.success !== false
    })
    .finally(() => { if (movement === pending) movement = undefined })
  movement = pending
  return pending
}

/** Ground and recovery live for the whole scene, independently of menus and models. */
export function initializePlayerPlacement() {
  if (initialized) return
  initialized = true

  // Use the same walking plane as the courtyard's characters. The old support
  // at -0.5m could catch the native player underneath the visible dirt before
  // scenery colliders loaded, and recovery then accepted that buried position.
  const ground = engine.addEntity()
  Transform.create(ground, {
    position: Vector3.create(
      (COURTYARD.minX + COURTYARD.maxX) / 2,
      COURTYARD.supportTopY - COURTYARD.supportDepth / 2,
      (COURTYARD.minZ + COURTYARD.maxZ) / 2
    ),
    scale: Vector3.create(
      COURTYARD.maxX - COURTYARD.minX,
      COURTYARD.supportDepth,
      COURTYARD.maxZ - COURTYARD.minZ
    )
  })
  // PHYSICS alone maps to the renderer's CharacterOnly layer. The combined
  // mask also blocks the native third-person camera from passing under the floor.
  MeshCollider.setBox(ground, ColliderLayer.CL_PHYSICS | ColliderLayer.CL_POINTER)
  engine.addSystem(updatePlayerPlacement)
}

function updatePlayerPlacement(dt: number) {
  if (arrival) {
    arrival.elapsed += dt
    const player = Transform.getOrNull(engine.PlayerEntity)?.position
    const target = arrival.position
    // The height window is loose on top: clients differ in where on the body
    // they report the player, and a teleport may settle from a little above.
    if (arrival.requested && player && Math.abs(player.x - target.x) < 0.35 && Math.abs(player.z - target.z) < 0.35 &&
      player.y >= recoveryY() && player.y <= target.y + 1.5) {
      const ready = arrival
      arrival = undefined
      placed = true
      ready.resolve()
    } else if (arrival.elapsed >= 5) {
      const expired = arrival
      arrival = undefined
      expired.reject(new Error('Player did not arrive at the return position'))
    }
  }
  // Covered rebuilds temporarily remove floors; explicit arrival checks above still run.
  if (sceneTransitionActive()) return
  retryAfter = Math.max(0, retryAfter - dt)
  elapsed += dt
  if (elapsed < CHECK_INTERVAL || movement || arrival || retryAfter > 0) return
  elapsed = 0

  const position = Transform.getOrNull(engine.PlayerEntity)?.position
  if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y) || !Number.isFinite(position.z)) return
  // A scene must not pull a player back after they leave its parcels.
  const plot = COURTYARD.plot
  if (position.x < plot.minX || position.x >= plot.maxX || position.z < plot.minZ || position.z >= plot.maxZ) return

  const inside = isInCourtyard(position)
  if (inside && position.y >= recoveryY()) {
    placed = true
    return
  }
  // Off the grid is fine at floor height (wall tops, the yard's verges); a
  // body well under a lifted floor has fallen off it and goes back.
  if (placed && !inside && position.y >= recoveryY() - 1.5) return

  executeTask(async () => {
    try {
      // Omit cameraTarget and avatarTarget: recover position without resetting
      // either orientation or queuing an aim change behind a menu camera.
      await requestMove(courtyardSpawnPosition())
    } catch (error) {
      console.log('Player position recovery failed', error)
    } finally {
      retryAfter = RETRY_INTERVAL
    }
  })
}
