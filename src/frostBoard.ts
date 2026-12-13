// Frostwalk's board in the round: the twenty gifts of src/shared/gravewatch.ts
// laid out as a real board on a snowfield high over the hall, the reindeer
// hopping round it and the dice tumbling on the ice in its middle. Nothing here
// decides anything: it draws the roll src/gravewatch.ts has in play. The camera
// is here for as long as the event sheet is open in the hall, so every tab has
// the snowfield behind it; on the board's own tab the sheet goes clear
// (src/gravewatchUi.tsx) and the board shows under its header.

import {
  engine, Entity, GltfContainer, LightSource, MainCamera, Material, MaterialTransparencyMode, MeshRenderer, ParticleSystem,
  PBParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_PlaybackState, PBParticleSystem_SimulationSpace, TextAlignMode, TextShape, Transform, VirtualCamera
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { isBarrowRunOpen } from './barrowRun'
import { resumeDungeonCamera, suspendDungeonCamera } from './dungeon'
import { buildFrostWheel, drawFrostWheel, setFrostWheelShown, WHEEL_CAMERA_AT, WHEEL_CAMERA_LOOK } from './frostWheel'
import { boardState, boardTiming, DICE_SECONDS, DICE_STRIP, getGravewatch, gravewatchTab, GwTab, isGravewatchOpen } from './gravewatch'
import { t } from './i18n'
import { isHeadless } from './multiplayer'
import { myPhase } from './party'
import { HUB } from './partyLookup'
import { setPlayerCharacterSuspended } from './playerCharacter'
import { isSceneCameraOpen } from './sceneCamera'
import { GW_BOARD, GW_TILE_MAX_LEVEL, GwTileKind, tilePay } from './shared/gravewatch'

/** Six tiles a side; twenty around the edge. */
export const BOARD_SIDE = 6

/** Tile i's column and row on the six-by-six rim, clockwise from the top-left. */
export function boardCell(i: number): { col: number; row: number } {
  const last = BOARD_SIDE - 1
  if (i < BOARD_SIDE) return { col: i, row: 0 }
  if (i < BOARD_SIDE + last) return { col: last, row: i - last }
  if (i < BOARD_SIDE + 2 * last) return { col: last - (i - (BOARD_SIDE + last) + 1), row: last }
  return { col: 0, row: last - (i - (BOARD_SIDE + 2 * last) + 1) }
}

/** Where the board sits: far above the hall and the sleigh road, inside the parcels. */
const CENTER = Vector3.create(120, 110, 220)
/**
 * The board is seen corner-on, as a diamond: turned an eighth of a turn under
 * the camera so two sides of every tile show, and drawn a little smaller so the
 * diamond is no wider than the square was. The tiles are blocks standing on the
 * snow (a dark body on a gold foot, a bright cap set in from its edges) with
 * their prize, pay and stars painted flat on the cap, and the ice is a lower
 * slab between them.
 */
const BOARD_YAW = -45
const BOARD_SCALE = 1.12
/** The track's sharp corner points right, so the board stands a little left to sit where the square did. */
const BOARD_SHIFT = -0.9
const GROUND = -0.5
/**
 * The tiles' places on the snow, in walking order, as column and row: not the
 * square of the sheet's flat board (boardCell) but a rounded oblong seven tiles
 * by five, three corners cut and one left sharp. Each is one step along or
 * across from the one before, and the last from the first.
 */
const TRACK: readonly (readonly [number, number])[] = [
  [1, 0], [2, 0], [3, 0], [4, 0], [5, 0], [5, 1], [6, 1], [6, 2], [6, 3], [6, 4],
  [5, 4], [4, 4], [3, 4], [2, 4], [1, 4], [1, 3], [0, 3], [0, 2], [0, 1], [1, 1]
]
/** How wide the round pond in the middle is: clear of the tiles on every side. */
const POND = 6.1
const TILE_HEIGHT = 0.9
const TILE_CAP = 0.1
const TILE_INSET = 0.11
const ICE_TOP = 0.5
/**
 * From due south and above, looking north and held high, so the whole board sits
 * under the sheet's header, a little right of the screen's middle and left of the
 * roll panel. Worked out for a 60 degree lens (30 m off, 56 degrees up) and checked
 * against a screenshot; the camera stands a touch west to put the board to the right.
 */
const CAMERA_AT = Vector3.create(CENTER.x - 2.07, CENTER.y + 24.87, CENTER.z - 16.78)
const CAMERA_LOOK = Vector3.create(CENTER.x - 2.07, CENTER.y + 11.32, CENTER.z - 2.07)
const CAMERA_FOV = 60
/** How far right of the screen's middle the board's own middle lands, as a part of the screen's height, for what the sheet draws over it. */
export const BOARD_SCREEN_RIGHT = 0.062
const PITCH = 2.2
const TILE = 1.9
/**
 * What is painted on a tile's cap, from its far edge to its near one: the
 * prize's picture, the pay or the name, the stars. The prizes that are models
 * (the coin, the gifts) stand over the far half instead.
 */
const DECAL_Y = TILE_HEIGHT + 0.03
const ICON = 0.85
const ICON_BACK = 0.33
const LABEL_FRONT = 0.33
const STAR = 0.22
const STAR_STEP = 0.26
const STAR_FRONT = 0.7
const PROP_Y = TILE_HEIGHT + 0.65
const PROP_BACK = 0.25
/** The gold rim each tile sits in. */
const TRIM = 0.16
const PAWN_SCALE = 0.8
const DIE = 1.3

const MODEL = {
  reindeer: 'models/frostwatch/reindeer.glb',
  sleigh: 'models/frostwatch/sleigh.glb',
  gifts: 'models/frostwatch/gifts.glb',
  snowman: 'models/frostwatch/snowman.glb',
  nutcracker: 'models/frostwatch/nutcracker.glb',
  pine: 'models/frostwatch/pine.glb',
  yuleTree: 'models/frostwatch/yule_tree.glb',
  coin: 'models/loot/coin.glb'
}
const TEX_FLAKE = 'images/frostwatch/flake.png'
const TEX_ICONS = 'images/frostwatch/board-icons.png'
const TEX_STAR = 'images/gravewatch/star.png'
const TEX_ICE = 'images/frostwatch/board-ice.png'
/** Cells of TEX_ICONS (four columns by two rows) for the tiles shown as a picture rather than a model. */
const ICON_CELL: Partial<Record<GwTileKind, readonly [number, number]>> = { start: [0, 0], embers: [1, 0], curse: [0, 1], mystery: [1, 1], gear: [2, 1] }
const TILE_COLORS: Record<GwTileKind, Color4> = {
  start: Color4.create(0.95, 0.7, 0.18, 1),
  embers: Color4.create(0.5, 0.74, 1, 1),
  coins: Color4.create(0.85, 0.6, 0.14, 1),
  chest: Color4.create(0.78, 0.1, 0.13, 1),
  gear: Color4.create(0.1, 0.56, 0.27, 1),
  curse: Color4.create(0.52, 0.3, 0.14, 1),
  mystery: Color4.create(0.42, 0.32, 0.82, 1)
}
// The protocol enums are const enums in the SDK typings: no runtime export.
const BLEND_ALPHA = 0 as PBParticleSystem_BlendMode
const BLEND_ADD = 1 as PBParticleSystem_BlendMode
const PLAYING = 0 as PBParticleSystem_PlaybackState
const WORLD_SPACE = 1 as PBParticleSystem_SimulationSpace

type Tile = {
  x: number
  z: number
  slab: Entity
  prop: Entity
  propY: number
  /** The prize turns and bobs over the tile (the models) or lies painted on it (the pictures). */
  spins: boolean
  label?: Entity
  stars: Entity[]
  level: number
  glow: number
}
type Die = { root: Entity; body: Entity; face: number }

let initialized = false
let built = false
let shown = false
let clock = 0
let root: Entity
/** Everything that is the board (its table, tiles, prizes, reindeer and dice), under the root, so it can be put away as one. */
let table: Entity
let iceLight: Entity
let rig: { camera: Entity; target: Entity } | undefined
/** Where the camera is now, and the tab the snowfield is dressed for. */
let pose = { at: CAMERA_AT, look: CAMERA_LOOK }
let shownTab: GwTab | undefined
const tiles: Tile[] = []
let pawn: Entity
let dice: Die[] = []
/** The roll whose landing has had its burst of flakes. */
let burstFor: unknown
const effects: { entity: Entity; left: number }[] = []

export function initializeFrostBoard() {
  if (initialized || isHeadless()) return
  initialized = true
  engine.addSystem(update)
}

/** The snowfield has the screen behind the sheet: no veil, and on the board's tab the sheet draws no board of its own. */
export function isFrostBoardShown(): boolean {
  return shown
}

function update(dt: number) {
  const want = isGravewatchOpen() && myPhase() === HUB
  if (want && !shown && !isSceneCameraOpen() && !isBarrowRunOpen()) show()
  else if (!want && shown) hide()
  for (let i = effects.length - 1; i >= 0; i--) {
    effects[i].left -= dt
    if (effects[i].left <= 0) {
      engine.removeEntity(effects[i].entity)
      effects.splice(i, 1)
    }
  }
  if (!shown) return
  clock += dt
  // The board and the wheel are each only there on their own tab; the other tabs have the bare snowfield behind them.
  const tab = gravewatchTab()
  if (tab !== shownTab) {
    shownTab = tab
    Transform.getMutable(table).scale = tab === 'board' ? Vector3.create(BOARD_SCALE, BOARD_SCALE, BOARD_SCALE) : Vector3.Zero()
    setFrostWheelShown(tab === 'wheel')
    // The glow over the ice would sit right on the wheel's face.
    LightSource.getMutable(iceLight).active = tab !== 'wheel'
  }
  glide(dt)
  if (tab === 'board') draw()
  drawFrostWheel(dt)
}

/** Where the camera stands and looks for a tab: in close on the wheel for its tab, over the board for the rest. */
function poseFor(tab: GwTab): { at: Vector3; look: Vector3 } {
  return tab === 'wheel' ? { at: Vector3.add(CENTER, WHEEL_CAMERA_AT), look: Vector3.add(CENTER, WHEEL_CAMERA_LOOK) } : { at: CAMERA_AT, look: CAMERA_LOOK }
}

/** The camera eases over to the tab's view rather than cutting to it. */
function glide(dt: number) {
  if (!rig || !shownTab) return
  const want = poseFor(shownTab)
  if (Vector3.distance(pose.at, want.at) < 0.005 && Vector3.distance(pose.look, want.look) < 0.005) return
  const k = Vector3.distance(pose.at, want.at) < 0.02 ? 1 : 1 - Math.exp(-Math.max(0, dt) * 7)
  pose = { at: Vector3.lerp(pose.at, want.at, k), look: Vector3.lerp(pose.look, want.look, k) }
  Transform.getMutable(rig.camera).position = pose.at
  Transform.getMutable(rig.target).position = pose.look
}

function show() {
  build()
  if (!rig) rig = { camera: engine.addEntity(), target: engine.addEntity() }
  // Straight to the open tab's view; the glide is for changing tabs.
  shownTab = undefined
  pose = poseFor(gravewatchTab())
  Transform.createOrReplace(rig.target, { position: pose.look })
  Transform.createOrReplace(rig.camera, { position: pose.at, rotation: Quaternion.lookRotation(Vector3.subtract(pose.look, pose.at), Vector3.Up()) })
  VirtualCamera.createOrReplace(rig.camera, { lookAtEntity: rig.target, fov: CAMERA_FOV, defaultTransition: { transitionMode: VirtualCamera.Transition.Time(0) } })
  suspendDungeonCamera()
  setPlayerCharacterSuspended(true)
  MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: rig.camera })
  shown = true
}

/** The camera back to the hall; the board is left standing for next time. */
function hide() {
  shown = false
  const mainCamera = MainCamera.getMutableOrNull(engine.CameraEntity)
  if (mainCamera && mainCamera.virtualCameraEntity === rig?.camera) mainCamera.virtualCameraEntity = undefined
  // The Sleigh Dash starts from this sheet and takes the camera and the hero for itself.
  if (isBarrowRunOpen()) return
  setPlayerCharacterSuspended(false)
  resumeDungeonCamera()
}

// --- the picture, each frame ---------------------------------------------------------------

function tileAt(i: number): Tile {
  return tiles[((i % tiles.length) + tiles.length) % tiles.length]
}

function draw() {
  const gw = getGravewatch()
  const play = boardState()
  const timing = boardTiming()
  const roll = play.roll
  const landedFor = roll && play.landed ? Math.max(0, timing.sinceLanded) : -1

  // The reindeer: on its tile, or in the air between this one and the next, nose along the track.
  const here = tileAt(play.pawn)
  const next = tileAt(play.pawn + 1)
  const k = play.landed ? 0 : timing.hop
  Transform.createOrReplace(pawn, {
    parent: table,
    position: Vector3.create(here.x + (next.x - here.x) * k, TILE_HEIGHT + Math.sin(k * Math.PI) * 0.9, here.z + (next.z - here.z) * k),
    rotation: Quaternion.fromEulerDegrees(0, (Math.atan2(next.x - here.x, next.z - here.z) * 180) / Math.PI, 0),
    scale: Vector3.create(PAWN_SCALE, PAWN_SCALE, PAWN_SCALE)
  })

  // The tiles: their stars and pay as the sheet has them, the prizes bobbing, the landing lit for a second.
  const pulse = landedFor >= 0 && landedFor < 1 ? 0.5 + 0.5 * Math.cos(landedFor * Math.PI * 4) : 0
  const pop = landedFor >= 0 ? 1 + 0.5 * Math.max(0, 1 - landedFor / 0.35) : 1
  tiles.forEach((tile, i) => {
    const info = GW_BOARD[i]
    const level = Math.max(1, Math.min(GW_TILE_MAX_LEVEL, gw.tiles[i] ?? 1))
    if (level !== tile.level) {
      tile.level = level
      tile.stars.forEach((star, n) => starLook(star, n < level))
      if (tile.label !== undefined) TextShape.getMutable(tile.label).text = labelOf(i, level)
    }
    const landing = landedFor >= 0 && play.pawn === i
    const glow = landing ? Math.round((0.35 + pulse) * 6) : 0
    if (glow !== tile.glow) {
      tile.glow = glow
      tileLook(tile.slab, TILE_COLORS[info.kind], glow / 6)
    }
    const size = landing ? pop : 1
    const turn = Transform.getMutable(tile.prop)
    turn.position.y = tile.propY + (tile.spins ? Math.sin(clock * 2 + i * 0.9) * 0.06 : 0)
    turn.scale = Vector3.create(size, size, size)
    if (tile.spins) turn.rotation = Quaternion.fromEulerDegrees(0, (clock * 70 + i * 40) % 360, 0)
  })
  if (roll && play.landed && burstFor !== roll) {
    burstFor = roll
    burst(here.x, here.z)
  }

  // The dice: thrown in from the camera's side (the diamond's near corner), tumbling less and less, at rest on the ice
  // side by side as the camera sees them, with the roll face up.
  const pair = !!roll && roll.dice[1] > 0
  dice.forEach((die, n) => {
    const face = roll ? roll.dice[n] : 0
    if (!roll || face <= 0) {
      Transform.getMutable(die.root).scale = Vector3.Zero()
      return
    }
    if (die.face !== face) {
      die.face = face
      Transform.getMutable(die.body).rotation = faceUp(face)
    }
    const p = Math.min(1, roll.t / DICE_SECONDS)
    const side = pair ? (n === 0 ? -0.66 : 0.66) : 0
    const rest = Vector3.create(side, ICE_TOP + DIE / 2, -side)
    const ease = 1 - (1 - p) * (1 - p)
    const spin = (1 - p) * (1 - p)
    Transform.createOrReplace(die.root, {
      parent: table,
      position: Vector3.create(
        -6 + (rest.x + 6) * ease,
        rest.y + (1 - ease) * 2.4 + Math.abs(Math.sin(p * Math.PI * 2.5)) * 1.6 * (1 - p),
        -6 + (rest.z + 6) * ease),
      rotation: Quaternion.fromEulerDegrees(spin * 900 * (n === 0 ? 1 : -0.8), (n === 0 ? 18 : -27) + spin * 500, spin * 640 * (n === 0 ? -0.7 : 1)),
      scale: Vector3.create(DIE, DIE, DIE)
    })
  })
}

/** What a tile says over its prize: the pay at its level, or its name. */
function labelOf(i: number, level: number): string {
  const info = GW_BOARD[i]
  if (info.kind === 'embers' || info.kind === 'coins') return `${tilePay(info.amount, level)}`
  return info.kind === 'mystery' ? '' : t(info.label)
}

function tileLook(slab: Entity, colour: Color4, glow: number) {
  Material.setPbrMaterial(slab, {
    albedoColor: colour, emissiveColor: Color3.create(colour.r, colour.g, colour.b), emissiveIntensity: 0.25 + glow * 2.6, roughness: 0.8, metallic: 0, specularIntensity: 0
  })
}

function starLook(star: Entity, lit: boolean) {
  Material.setPbrMaterial(star, {
    texture: Material.Texture.Common({ src: TEX_STAR }), emissiveTexture: lit ? Material.Texture.Common({ src: TEX_STAR }) : undefined,
    albedoColor: lit ? Color4.White() : Color4.create(0.2, 0.22, 0.3, 1), emissiveColor: lit ? Color3.White() : Color3.Black(), emissiveIntensity: lit ? 1.4 : 0,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_TEST, alphaTest: 0.5, roughness: 1, metallic: 0, specularIntensity: 0, castShadows: false
  })
}

/** The die's faces by the way they point: opposite faces make seven. */
const FACE_NORMALS: Record<number, Vector3> = {
  1: Vector3.create(0, 1, 0), 6: Vector3.create(0, -1, 0), 2: Vector3.create(1, 0, 0), 5: Vector3.create(-1, 0, 0), 3: Vector3.create(0, 0, 1), 4: Vector3.create(0, 0, -1)
}

/** The turn that brings a face to the top. */
function faceUp(face: number): Quaternion {
  if (face === 1) return Quaternion.Identity()
  if (face === 6) return Quaternion.fromEulerDegrees(180, 0, 0)
  return Quaternion.fromToRotation(FACE_NORMALS[face] ?? Vector3.Up(), Vector3.Up())
}

/** Snowflakes thrown up off the tile the reindeer lands on. */
function burst(x: number, z: number) {
  const e = engine.addEntity()
  Transform.create(e, { parent: table, position: Vector3.create(x, TILE_HEIGHT + 0.6, z) })
  ParticleSystem.create(e, {
    texture: { src: TEX_FLAKE }, blendMode: BLEND_ADD, rate: 0, maxParticles: 40, lifetime: 0.9, gravity: 0, additionalForce: Vector3.create(0, 1.5, 0),
    initialSize: { start: 0.2, end: 0.45 }, sizeOverTime: { start: 1, end: 0.2 },
    initialColor: { start: Color4.create(1, 1, 1, 1), end: Color4.create(0.7, 0.9, 1, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 1, 1, 0) },
    initialVelocitySpeed: { start: 2, end: 4.5 }, shape: ParticleSystem.Shape.Sphere({ radius: 0.4 }),
    bursts: { values: [{ time: 0, count: 30, cycles: 1 }] }, active: true, loop: false, playbackState: PLAYING
  })
  effects.push({ entity: e, left: 1.2 })
}

// --- building: once, and kept -----------------------------------------------------------------

function build() {
  if (built) return
  built = true
  root = engine.addEntity()
  Transform.create(root, { position: CENTER })
  table = engine.addEntity()
  Transform.create(table, {
    parent: root, position: Vector3.create(BOARD_SHIFT, GROUND, 0), rotation: Quaternion.fromEulerDegrees(0, BOARD_YAW, 0), scale: Vector3.create(BOARD_SCALE, BOARD_SCALE, BOARD_SCALE)
  })
  // Night snow as far as the camera sees, and standing on it the round pond the dice land on, with the tiles round it.
  box(0, GROUND - 0.1, 0, 190, 0.2, 190, Color4.create(0.2, 0.27, 0.4, 1))
  const ice = disc(ICE_TOP / 2, POND, ICE_TOP)
  Material.setPbrMaterial(ice, { albedoColor: Color4.create(0.56, 0.8, 0.98, 1), roughness: 0.25, metallic: 0.1 })
  // The pond's face: frost and a great snowflake, laid flat on the ice, in a thin gold rim.
  const face = engine.addEntity()
  Transform.create(face, { parent: table, position: Vector3.create(0, ICE_TOP + 0.02, 0), rotation: Quaternion.multiply(Quaternion.fromEulerDegrees(0, -BOARD_YAW, 0), FLAT), scale: Vector3.create(POND, POND, 1) })
  MeshRenderer.setPlane(face)
  Material.setPbrMaterial(face, {
    texture: Material.Texture.Common({ src: TEX_ICE }), emissiveTexture: Material.Texture.Common({ src: TEX_ICE }), emissiveColor: Color3.White(), emissiveIntensity: 0.55,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_TEST, alphaTest: 0.5, roughness: 0.35, metallic: 0, specularIntensity: 0.3, castShadows: false
  })
  const rim = disc((ICE_TOP - 0.07) / 2, POND + TRIM * 2, ICE_TOP - 0.07)
  Material.setPbrMaterial(rim, {
    albedoColor: Color4.create(0.95, 0.74, 0.3, 1), emissiveColor: Color3.create(1, 0.72, 0.25), emissiveIntensity: 0.6, roughness: 0.45, metallic: 0.3, castShadows: false
  })
  // Inside the ring, off the ice: a little yule tree at either end of the pond, and gifts in the sharp corner.
  model(MODEL.yuleTree, table, Vector3.create(-4.45, 0, 0), 0, 0.12)
  model(MODEL.yuleTree, table, Vector3.create(4.45, 0, 0.2), 0, 0.12)
  model(MODEL.gifts, table, Vector3.create(4.5, 0, -2.3), 30, 0.7)

  GW_BOARD.forEach((info, i) => {
    const [col, row] = TRACK[i % TRACK.length]
    const x = (col - 3) * PITCH
    const z = (2 - row) * PITCH
    const colour = TILE_COLORS[info.kind]
    const shade = Color4.create(colour.r * 0.5, colour.g * 0.5, colour.b * 0.5, 1)
    trim(x, 0.09, z, TILE + TRIM, 0.18, table)
    tileLook(box(x, (TILE_HEIGHT - TILE_CAP) / 2, z, TILE, TILE_HEIGHT - TILE_CAP, TILE, shade, table), shade, 0)
    const slab = box(x, TILE_HEIGHT - TILE_CAP / 2, z, TILE - TILE_INSET * 2, TILE_CAP, TILE - TILE_INSET * 2, colour, table)
    tileLook(slab, colour, 0)
    const cell = ICON_CELL[info.kind]
    const propY = cell ? DECAL_Y : PROP_Y
    const prop = engine.addEntity()
    Transform.create(prop, { parent: table, position: Vector3.create(x, propY, z + (cell ? ICON_BACK : PROP_BACK)) })
    if (cell) decal(prop, Vector3.Zero(), info.kind === 'embers' ? 0.62 + info.amount * 0.024 : ICON, TEX_ICONS, cellUvs(cell[0], cell[1], 4, 2))
    else if (info.kind === 'coins') Transform.getMutable(model(MODEL.coin, prop, Vector3.Zero(), 0, 3.2)).rotation = Quaternion.fromEulerDegrees(90, 0, 0)
    else model(MODEL.gifts, prop, Vector3.create(0, -0.59, 0), 0, 0.5)
    let label: Entity | undefined
    if (info.kind !== 'mystery') {
      label = engine.addEntity()
      Transform.create(label, { parent: table, position: Vector3.create(x, DECAL_Y, z - LABEL_FRONT), rotation: FLAT })
      TextShape.create(label, {
        text: labelOf(i, 1), fontSize: info.kind === 'embers' || info.kind === 'coins' ? 4.4 : 3.2,
        textColor: info.kind === 'start' ? Color4.create(1, 0.86, 0.4, 1) : Color4.White(),
        outlineColor: Color3.create(0.02, 0.06, 0.12), outlineWidth: 0.28, textAlign: TextAlignMode.TAM_MIDDLE_CENTER
      })
    }
    // Five stars painted along the tile's near edge, lit as far as its level.
    const stars: Entity[] = []
    if (info.kind !== 'start') {
      for (let n = 0; n < GW_TILE_MAX_LEVEL; n++) {
        const star = decal(table, Vector3.create(x + (n - (GW_TILE_MAX_LEVEL - 1) / 2) * STAR_STEP, DECAL_Y, z - STAR_FRONT), STAR, TEX_STAR)
        starLook(star, n === 0)
        stars.push(star)
      }
    }
    tiles.push({ x, z, slab, prop, propY, spins: !cell, label, stars, level: 1, glow: 0 })
  })

  pawn = model(MODEL.reindeer, table, Vector3.create(tiles[0].x, TILE_HEIGHT, tiles[0].z), 90, PAWN_SCALE)
  dice = [buildDie(), buildDie()]

  // Fairy lights round the pond's gold rim: red, green and gold by turns.
  const bulbs = [Color4.create(1, 0.16, 0.14, 1), Color4.create(0.2, 1, 0.38, 1), Color4.create(1, 0.78, 0.25, 1)]
  const BULBS = 24
  for (let n = 0; n < BULBS; n++) {
    const colour = bulbs[n % bulbs.length]
    const turn = (n / BULBS) * Math.PI * 2
    const bulb = engine.addEntity()
    Transform.create(bulb, {
      parent: table, position: Vector3.create(Math.cos(turn) * (POND + TRIM) / 2, ICE_TOP, Math.sin(turn) * (POND + TRIM) / 2), scale: Vector3.create(0.2, 0.2, 0.2)
    })
    MeshRenderer.setSphere(bulb)
    Material.setPbrMaterial(bulb, { albedoColor: colour, emissiveColor: colour, emissiveIntensity: 3, roughness: 1, metallic: 0, castShadows: false })
  }

  // Round the table, where the camera looks: a yule tree with its gifts either side (they are what shows beside the
  // sheet on the other tabs), the sleigh drawn up on the right, snowmen and nutcrackers turned to the camera, and pines
  // thickening toward the skyline. Nothing tall stands south of the board, between it and the camera.
  const ground = GROUND
  const facing = (x: number, z: number) => (Math.atan2(CAMERA_AT.x - CENTER.x - x, CAMERA_AT.z - CENTER.z - z) * 180) / Math.PI
  const stand = (src: string, x: number, z: number, scale = 1, turn = 0) => model(src, root, Vector3.create(x, ground, z), facing(x, z) + turn, scale)
  stand(MODEL.yuleTree, -21, 8, 0.75)
  stand(MODEL.yuleTree, 30, 9, 0.7)
  for (const [x, z, scale] of [[-17, 4.5, 1.2], [-24.5, 3.5, 1], [-15.5, 9.5, 0.9], [25.5, 5, 1.2], [33.5, 3.5, 1], [10.6, 6, 1], [2.5, 10.6, 0.9]]) stand(MODEL.gifts, x, z, scale, 20)
  for (const [x, z, scale] of [[-10.6, -1.5, 1], [-4.5, 10.6, 0.9], [-15, -4, 1.3], [18, -3, 1.3], [-27, -3, 1.1], [36, -2, 1.1]]) stand(MODEL.snowman, x, z, scale)
  for (const [x, z] of [[-9.9, 7.6], [-7.6, 9.9], [-13.5, 1.5], [15.5, 4.5], [-19, -7], [22.5, -7]]) stand(MODEL.nutcracker, x, z, 1.2)
  // The sleigh and its reindeer, drawn up beside the board.
  const team = engine.addEntity()
  Transform.create(team, { parent: root, position: Vector3.create(21, ground, 1), rotation: Quaternion.fromEulerDegrees(0, -70, 0), scale: Vector3.create(1.5, 1.5, 1.5) })
  model(MODEL.reindeer, team, Vector3.create(0, 0, 1.1), 0, 1)
  model(MODEL.sleigh, team, Vector3.create(0, 0, -1.1), 0, 1)
  const pines: [number, number, number][] = [
    [-9, 17, 1.1], [-17, 19, 1.4], [-3, 19, 1], [4, 16, 1.2], [10, 20, 1.4], [-11, 25, 1.5], [15, 13, 1.1], [18, 24, 1.4], [0, 28, 1.6], [8, 30, 1.6],
    [-28, 0, 1.2], [-31, 12, 1.4], [-25, 18, 1.5], [-35, 22, 1.6], [-37, 5, 1.5], [-30, -8, 1.1], [-22, -10, 1], [-42, 14, 1.7], [-46, -2, 1.5],
    [37, 5, 1.3], [41, 15, 1.5], [34, 20, 1.5], [47, 24, 1.7], [26, 24, 1.5], [45, -3, 1.4], [35, -9, 1.1], [27, -10, 1], [53, 10, 1.7], [56, -6, 1.5],
    [-52, 30, 1.8], [-40, 34, 1.8], [-28, 38, 1.9], [-14, 34, 1.8], [-2, 40, 1.9], [12, 35, 1.8], [24, 39, 1.9], [38, 36, 1.8], [52, 35, 1.9], [64, 28, 1.8],
    [-60, 44, 2], [-34, 50, 2], [-8, 52, 2], [18, 50, 2], [44, 52, 2], [70, 46, 2]
  ]
  pines.forEach(([x, z, scale], i) => model(MODEL.pine, root, Vector3.create(x, ground, z), (i * 67) % 360, scale))

  buildFrostWheel(root)

  // A cold moon over everything, a warm glow over the ice, and a pool of light at each tree.
  // The moon and the glow throw shadows, so what stands on the board is seen to stand on it.
  light(4, 16, -6, Color3.create(0.7, 0.78, 1), 5, 60, true)
  iceLight = light(0, 6, 0, Color3.create(1, 0.82, 0.58), 3, 18, true)
  light(-19, 6, 5, Color3.create(1, 0.74, 0.4), 5, 18)
  light(28, 6, 6, Color3.create(1, 0.74, 0.4), 5, 18)

  // Snow over the table and both its sides. Turned over: the box throws its flakes down its own -y.
  const snow = engine.addEntity()
  Transform.create(snow, { parent: root, position: Vector3.create(3, 14, 6), rotation: Quaternion.fromEulerDegrees(180, 0, 0) })
  ParticleSystem.create(snow, {
    texture: { src: TEX_FLAKE }, blendMode: BLEND_ALPHA, rate: 180, maxParticles: 950, lifetime: 5, gravity: 0, additionalForce: Vector3.create(0.3, -0.3, 0.1),
    initialSize: { start: 0.2, end: 0.42 }, sizeOverTime: { start: 1, end: 1 },
    initialColor: { start: Color4.create(1, 1, 1, 0.95), end: Color4.create(0.88, 0.94, 1, 0.8) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 1, 1, 0.4) },
    initialVelocitySpeed: { start: 2.4, end: 3.4 }, shape: ParticleSystem.Shape.Box({ size: Vector3.create(78, 0.5, 44) }), simulationSpace: WORLD_SPACE,
    active: true, loop: true, prewarm: true, playbackState: PLAYING
  })
}

function box(x: number, y: number, z: number, width: number, height: number, depth: number, colour: Color4, parent: Entity = root): Entity {
  const e = engine.addEntity()
  Transform.create(e, { parent, position: Vector3.create(x, y, z), scale: Vector3.create(width, height, depth) })
  MeshRenderer.setBox(e)
  Material.setPbrMaterial(e, { albedoColor: colour, roughness: 1, metallic: 0, specularIntensity: 0 })
  return e
}

/** A round slab on the board's middle, so wide across and so thick. */
function disc(y: number, width: number, height: number): Entity {
  const e = engine.addEntity()
  Transform.create(e, { parent: table, position: Vector3.create(0, y, 0), scale: Vector3.create(width, height, width) })
  MeshRenderer.setCylinder(e)
  return e
}

/** A square gold rim on the table: a slab a little wider than what sits in it, so only its edge shows. */
function trim(x: number, y: number, z: number, side: number, height: number, parent: Entity): Entity {
  const e = box(x, y, z, side, height, side, Color4.create(0.95, 0.74, 0.3, 1), parent)
  Material.setPbrMaterial(e, {
    albedoColor: Color4.create(0.95, 0.74, 0.3, 1), emissiveColor: Color3.create(1, 0.72, 0.25), emissiveIntensity: 0.6, roughness: 0.45, metallic: 0.3, castShadows: false
  })
  return e
}

function light(x: number, y: number, z: number, color: Color3, intensity: number, range: number, shadow = false): Entity {
  const e = engine.addEntity()
  Transform.create(e, { parent: root, position: Vector3.create(x, y, z) })
  LightSource.create(e, { type: LightSource.Type.Point({}), color, intensity, range, shadow, active: true })
  return e
}

/** A model with nothing to bump into. */
function model(src: string, parent: Entity, position: Vector3, yaw: number, scale: number): Entity {
  const e = engine.addEntity()
  Transform.create(e, { parent, position, rotation: Quaternion.fromEulerDegrees(0, yaw, 0), scale: Vector3.create(scale, scale, scale) })
  GltfContainer.create(e, { src, invisibleMeshesCollisionMask: 0, visibleMeshesCollisionMask: 0 })
  return e
}

/** One cell of a sheet as a plane's corners, the back mirrored so the picture reads the same from both sides. */
function cellUvs(col: number, row: number, cols: number, rows: number): number[] {
  const u0 = col / cols
  const u1 = (col + 1) / cols
  const top = 1 - row / rows
  const bottom = 1 - (row + 1) / rows
  return [u0, bottom, u1, bottom, u1, top, u0, top, u1, bottom, u0, bottom, u0, top, u1, top]
}

/** Lying flat and read from above, its top to the board's north. */
const FLAT = Quaternion.fromEulerDegrees(90, 0, 0)

/** A picture painted flat on what is under it, cut out by its own alpha and lit by itself. */
function decal(parent: Entity, position: Vector3, size: number, src: string, uvs?: number[]): Entity {
  const e = engine.addEntity()
  Transform.create(e, { parent, position, rotation: FLAT, scale: Vector3.create(size, size, size) })
  MeshRenderer.setPlane(e, uvs)
  picture(e, src)
  return e
}

function picture(e: Entity, src: string) {
  Material.setPbrMaterial(e, {
    texture: Material.Texture.Common({ src }), emissiveTexture: Material.Texture.Common({ src }), albedoColor: Color4.White(), emissiveColor: Color3.White(), emissiveIntensity: 0.9,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_TEST, alphaTest: 0.5, roughness: 1, metallic: 0, specularIntensity: 0, castShadows: false
  })
}

/** A die: a bone-white cube with the six faces of the dice sheet on it, under a root that does the tumbling. */
function buildDie(): Die {
  const dieRoot = engine.addEntity()
  Transform.create(dieRoot, { parent: table, scale: Vector3.Zero() })
  const body = engine.addEntity()
  Transform.create(body, { parent: dieRoot })
  const core = engine.addEntity()
  Transform.create(core, { parent: body, scale: Vector3.create(0.97, 0.97, 0.97) })
  MeshRenderer.setBox(core)
  Material.setPbrMaterial(core, { albedoColor: Color4.create(0.93, 0.88, 0.78, 1), roughness: 0.7, metallic: 0 })
  for (let face = 1; face <= 6; face++) {
    const normal = FACE_NORMALS[face]
    const side = engine.addEntity()
    Transform.create(side, {
      parent: body, position: Vector3.scale(normal, 0.5),
      rotation: Quaternion.lookRotation(normal, normal.y !== 0 ? Vector3.Forward() : Vector3.Up())
    })
    MeshRenderer.setPlane(side, cellUvs(face - 1, 0, 6, 1))
    picture(side, DICE_STRIP)
  }
  return { root: dieRoot, body, face: 0 }
}
