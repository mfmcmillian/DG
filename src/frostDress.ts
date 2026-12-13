// Yuletide Slayer in the Frozen Depths: the generated gorge in its Christmas
// dress. The map is different every run, so nothing is placed by hand: each
// room is dressed by its kind (a lit tree and gifts where the party arrives,
// in the hoard rooms and at the boss's fire; snowmen in the empty rooms;
// gifts and nutcrackers where the fighting is). Everything stands in a corner
// with nothing to bump into, and the tall trees keep to the north corners so
// they never stand between the camera and a hero. Client only; the snow falls
// while it stands (src/frostSnow.ts).

import { engine, Entity, GltfContainer, Transform } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { onDungeonLoaded } from './dungeon'
import { cellCenter, DungeonStyle, floorLift } from './dungeon/config'
import { Room, tileHash } from './dungeon/generator'
import { isHeadless } from './multiplayer'

const PINE = 'models/frostwatch/pine.glb'
const YULE_TREE = 'models/frostwatch/yule_tree.glb'
const SNOWMAN = 'models/frostwatch/snowman.glb'
const GIFTS = 'models/frostwatch/gifts.glb'
const NUTCRACKER = 'models/frostwatch/nutcracker.glb'

/** What the dress stands up, for the preload plan. */
export const FROST_DRESS_ASSETS = [PINE, YULE_TREE, SNOWMAN, GIFTS, NUTCRACKER]

/** How far a piece stands in from its corner's two walls (metres). */
const INSET = 3

let root: Entity | undefined
let initialized = false

/** Client: a gorge stands dressed, so the snow falls on it. */
export function isFrostDressed(): boolean {
  return root !== undefined
}

function clear() {
  if (root === undefined) return
  engine.removeEntityWithChildren(root)
  root = undefined
}

/** One piece in a room's corner: `east` and `south` pick the corner, `along` slides it along the north or south wall (metres). */
function stand(style: DungeonStyle, room: Room, src: string, east: boolean, south: boolean, scale: number, yaw: number, along = 0) {
  const half = style.tile / 2 - INSET
  const c = cellCenter(style, east ? room.x + room.w - 1 : room.x, south ? room.y + room.h - 1 : room.y)
  const e = engine.addEntity()
  Transform.create(e, {
    parent: root,
    position: Vector3.create(c.x + (east ? half - along : along - half), floorLift(style), c.z + (south ? half : -half)),
    rotation: Quaternion.fromEulerDegrees(0, yaw, 0),
    scale: Vector3.create(scale, scale, scale)
  })
  GltfContainer.create(e, { src, invisibleMeshesCollisionMask: 0, visibleMeshesCollisionMask: 0 })
}

function dress(style: DungeonStyle, rooms: readonly Room[]) {
  root = engine.addEntity()
  Transform.create(root, { position: Vector3.Zero() })
  for (const room of rooms) {
    // The same room dresses the same way on every client: its own cell picks the sides.
    const pick = tileHash(room.x, room.y, 25)
    const east = pick < 0.5
    const turn = Math.floor(pick * 360)
    switch (room.kind) {
      case 'entrance':
        stand(style, room, YULE_TREE, false, false, 0.6, 0)
        stand(style, room, GIFTS, false, false, 1, 30, 2.6)
        stand(style, room, NUTCRACKER, true, false, 1.3, 180)
        stand(style, room, SNOWMAN, true, true, 1.2, 200)
        break
      case 'treasure':
        stand(style, room, YULE_TREE, east, false, 0.6, turn)
        stand(style, room, GIFTS, east, false, 1, turn, 2.6)
        stand(style, room, GIFTS, !east, true, 1, turn + 90)
        break
      case 'boss':
        stand(style, room, YULE_TREE, false, false, 0.6, 0)
        stand(style, room, YULE_TREE, true, false, 0.6, 90)
        stand(style, room, GIFTS, false, false, 1, 20, 2.6)
        stand(style, room, GIFTS, true, false, 1, -20, 2.6)
        stand(style, room, NUTCRACKER, false, true, 1.3, 180)
        stand(style, room, NUTCRACKER, true, true, 1.3, 180)
        break
      case 'quiet':
        stand(style, room, SNOWMAN, east, true, 1.2, turn)
        stand(style, room, PINE, !east, false, 0.9, turn)
        break
      default:
        stand(style, room, GIFTS, east, true, 1, turn)
        if (pick > 0.35) stand(style, room, NUTCRACKER, !east, true, 1.2, 180)
        stand(style, room, PINE, east, false, 0.85, turn)
    }
  }
}

export function initializeFrostDress() {
  if (initialized || isHeadless()) return
  initialized = true
  onDungeonLoaded((state) => {
    clear()
    if (state.style.id === 'frost' && state.dungeon) dress(state.style, state.dungeon.rooms)
  })
}
