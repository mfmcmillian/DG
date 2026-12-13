// The Long Night's pointer, the way Guild Wars does it: nothing is laid on the
// floor. The place the chapter asks for next (the one waiting to be spoken to,
// each captive, then the boss's room) is marked on the dungeon's map
// (src/minimapUi.tsx), and a small gold mark hangs over it in the world. The
// room off the trail is the chapter's bonus and gets neither: it is there to
// be found. The mark is drawn by tools/build-quest-trail.py. Client only, and
// each hero sees their own.

import { Billboard, BillboardMode, engine, Entity, Material, MaterialTransparencyMode, MeshRenderer, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Color3, Color4, Vector3 } from '@dcl/sdk/math'
import { cinematicPlaying } from './cinematics'
import { floorY } from './courtyard'
import { getWorldRivalState } from './dungeonEnemies'
import { questTarget } from './longNight'
import { isHeadless } from './multiplayer'

export const QUEST_MARK = 'images/fx/quest_marker.png'

/** How high over the floor the mark hangs, and how large it is (metres). */
const MARK_HEIGHT = 2.9
const MARK_SIZE = 0.6

let mark: Entity | undefined
let clock = 0
let initialized = false

/** Where the chapter asks the hero to go next (world metres), if anywhere. */
export function questMarkAt(): { x: number; z: number } | undefined {
  const rival = getWorldRivalState()
  return questTarget(rival.total > 0 && !rival.bossAlive)
}

function build(): Entity {
  if (mark !== undefined) return mark
  const e = engine.addEntity()
  Transform.create(e, { position: Vector3.create(0, -50, 0), scale: Vector3.create(MARK_SIZE, MARK_SIZE, 1) })
  MeshRenderer.setPlane(e)
  const map = Material.Texture.Common({ src: QUEST_MARK })
  Material.setPbrMaterial(e, {
    texture: map, emissiveTexture: map, albedoColor: Color4.White(), emissiveColor: Color3.create(1, 0.92, 0.75), emissiveIntensity: 1.2,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, roughness: 1, metallic: 0, specularIntensity: 0, castShadows: false
  })
  Billboard.create(e, { billboardMode: BillboardMode.BM_ALL })
  VisibilityComponent.create(e, { visible: false })
  mark = e
  return e
}

function update(dt: number) {
  // A shot has the screen; the mark waits for the camera to come back.
  const target = cinematicPlaying() ? undefined : questMarkAt()
  if (!target && mark === undefined) return
  const e = build()
  if (VisibilityComponent.get(e).visible !== !!target) VisibilityComponent.getMutable(e).visible = !!target
  if (!target) return
  clock += Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0
  Transform.getMutable(e).position = Vector3.create(target.x, floorY() + MARK_HEIGHT + Math.sin(clock * 2) * 0.08, target.z)
}

export function initializeQuestTrail() {
  if (initialized || isHeadless()) return
  initialized = true
  engine.addSystem(update)
}
