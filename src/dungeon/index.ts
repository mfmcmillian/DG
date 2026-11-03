import { PVP_MAP_SEED, pvpWalkable } from '../shared/pvpMap'
import { executeTask } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'
import { buildDungeonAsync, destroyDungeonAsync, buildDungeon, destroyDungeon, DungeonInstance, setDungeonCutaway, setSpawnMarkers, setTorchLightTarget } from './builder'
import { cellCenter, DungeonStyle, floorLift, gridOrigin, StyleId, styleGeneratorOptions, STYLES } from './config'
import { setCrawlerBoom, setCrawlerCamera } from './crawlerCamera'

import { Dungeon, generateDungeon } from './generator'
import { authoredLayout } from './layouts'

export type CameraChoice = 'native' | 'crawler'

export interface DungeonState {
  seed: number
  style: DungeonStyle
  dungeon: Dungeon | undefined
  instance: DungeonInstance | undefined
  showSpawns: boolean
  /** native = Explorer camera, crawler = top-down follow (open style only). */
  camera: CameraChoice
}

const loadedListeners: Array<(state: Readonly<DungeonState>) => void> = []
let cameraSuspended = false

const state: DungeonState = {
  seed: 1337,
  style: STYLES.open,
  dungeon: undefined,
  instance: undefined,
  showSpawns: false,
  camera: 'crawler'
}

/** The crawler camera only makes sense with no ceiling and a low camera-facing wall (an island's walls are all parapets). */
export function crawlerCameraAvailable(style: DungeonStyle = state.style): boolean {
  return !style.ceiling && !style.firstPerson && (style.cutawayWall !== undefined || style.island !== undefined)
}

export function getDungeonState(): Readonly<DungeonState> {
  return state
}

/** Fires after every (re)build, with the new layout in place. Enemy population hangs off this. */
export function onDungeonLoaded(listener: (state: Readonly<DungeonState>) => void) {
  loadedListeners.push(listener)
  if (state.instance) listener(state)
}

/** World-space bounds of the tile grid for the current style. */
export function dungeonBounds(): { minX: number; maxX: number; minZ: number; maxZ: number } {
  const o = gridOrigin(state.style)
  const span = state.style.size * state.style.tile
  return { minX: o.x, maxX: o.x + span, minZ: o.z, maxZ: o.z + span }
}

/** True when the point sits on room or corridor floor (not rock, not outside the grid). */
export function isDungeonFloor(x: number, z: number): boolean {
  const d = state.dungeon
  if (!d) return false
  if (state.style.id === 'pit' && state.seed === PVP_MAP_SEED && !pvpWalkable(x, z)) return false
  const o = gridOrigin(state.style)
  const cx = Math.floor((x - o.x) / state.style.tile)
  const cy = Math.floor((z - o.z) / state.style.tile)
  if (cx < 0 || cy < 0 || cx >= d.size || cy >= d.size) return false
  return d.cells[cy * d.size + cx] !== 0
}

/** Cell coordinates of a world point (may be outside the grid). */
export function dungeonCell(x: number, z: number): { cx: number; cy: number } {
  const o = gridOrigin(state.style)
  return { cx: Math.floor((x - o.x) / state.style.tile), cy: Math.floor((z - o.z) / state.style.tile) }
}

/**
 * Menus own the camera while they are open. Suspending releases the dungeon
 * camera without forgetting the player's choice; resuming re-applies it.
 */
export function suspendDungeonCamera() {
  cameraSuspended = true
  setCrawlerCamera(false)
}

export function resumeDungeonCamera() {
  cameraSuspended = false
  applyCamera()
}

export function entrancePosition(dungeon: Dungeon, style: DungeonStyle): Vector3 {
  const r = dungeon.entrance
  const c = cellCenter(style, r.x + (r.w - 1) / 2, r.y + (r.h - 1) / 2)
  return Vector3.create(c.x, floorLift(style) + 0.2, c.z)
}

/** Headless host needs topology, not meshes, lights, colliders or camera areas. */
export function loadDungeonData(seed: number, styleId: StyleId) {
  state.seed = seed >>> 0
  state.style = STYLES[styleId]
  state.dungeon = authoredLayout(state.style, state.seed) ?? generateDungeon(state.seed, styleGeneratorOptions(state.style))
}

/** Used only under the transition cover; publish the layout once construction is complete. */
export async function loadDungeonAsync(seed: number, styleId: StyleId) {
  setTorchLightTarget(undefined)
  const previous = state.instance
  state.instance = undefined
  if (previous) await destroyDungeonAsync(previous)
  loadDungeonData(seed, styleId)
  const style = state.style
  state.instance = await buildDungeonAsync(state.dungeon!, style, { cutaway: state.camera === 'crawler' && crawlerCameraAvailable(style) })
  setTorchLightTarget(state.instance)
  setSpawnMarkers(state.instance, state.showSpawns)
  applyCamera()
  for (const listener of loadedListeners) listener(state)
}

export function loadDungeon(seed: number, styleId: StyleId = state.style.id) {
  if (state.instance) {
    setTorchLightTarget(undefined)
    destroyDungeon(state.instance)
    state.instance = undefined
  }
  state.seed = seed >>> 0
  state.style = STYLES[styleId]
  const s = state.style
  // The hall and the arena are drawn by hand; every other style is generated from its seed.
  state.dungeon = authoredLayout(s, state.seed) ?? generateDungeon(state.seed, styleGeneratorOptions(s))
  const crawler = state.camera === 'crawler' && crawlerCameraAvailable(s)
  state.instance = buildDungeon(state.dungeon, s, { cutaway: crawler })
  setTorchLightTarget(state.instance)
  setSpawnMarkers(state.instance, state.showSpawns)
  applyCamera()
  console.log(
    `Dungeon ${state.seed} [${s.id}]: ${state.dungeon.rooms.length} rooms, ${state.instance.stats.entities} entities, ~${state.instance.stats.triangles} tris, ${state.instance.spawns.length} spawns`
  )
  for (const listener of loadedListeners) listener(state)
}

/** Rebuild with a fresh seed (optionally a different style) and put the player on the entrance tile. */
export function regenerateDungeon(styleId: StyleId = state.style.id) {
  loadDungeon(Math.floor(Math.random() * 0xffffffff), styleId)
  returnToEntrance()
}

export function switchStyle(styleId: StyleId) {
  if (styleId === state.style.id) return
  loadDungeon(state.seed, styleId)
  returnToEntrance()
}

function applyCamera() {
  if (cameraSuspended) return
  const crawler = state.camera === 'crawler' && crawlerCameraAvailable()
  setCrawlerBoom(state.style.camera)
  setCrawlerCamera(crawler)
}

/**
 * Pick a camera. Entering or leaving the crawler camera swaps the camera-facing
 * walls between parapets and full walls in place; nothing is rebuilt, so it is
 * safe mid-fight and loot stays on the floor.
 */
export function setCameraChoice(choice: CameraChoice) {
  if (choice === state.camera) return
  state.camera = choice
  if (state.instance) setDungeonCutaway(state.instance, choice === 'crawler' && crawlerCameraAvailable())
  applyCamera()
}

export function toggleSpawnMarkers() {
  state.showSpawns = !state.showSpawns
  if (state.instance) setSpawnMarkers(state.instance, state.showSpawns)
}

export function returnToEntrance() {
  if (!state.dungeon) return
  const target = entrancePosition(state.dungeon, state.style)
  executeTask(async () => {
    try {
      await movePlayerTo({
        newRelativePosition: target,
        cameraTarget: Vector3.create(target.x, 1.5, target.z - 8),
        avatarTarget: Vector3.create(target.x, target.y, target.z - 8)
      })
    } catch (error) {
      console.log('Could not move the player to the entrance', error)
    }
  })
}
