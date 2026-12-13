import { BOG_TEXTURES, BRICK_TEXTURE, CASTLE_TEXTURES, COAST_TEXTURES, CRYPT_TEXTURES, FLOOR_TEXTURE, FORGE_TEXTURES, KIT, KitId, PASS_TEXTURES, PIT_TEXTURES } from './kit'
import { RoomKind } from './generator'
import scene from '../../scene.json'

/**
 * The realms' square: 160 m, its south-west corner at the scene origin (the
 * base parcel). Every realm but the Coast lays out inside it.
 */
export const SCENE_SIZE = 160
/**
 * The plot itself, in metres from the origin: every parcel in scene.json. It
 * runs well past the realms' square on every side so the Drowned Coast's sea
 * (src/sea.ts) can go on to where the overhead camera stops seeing it instead
 * of ending in a line of sky; the Explorer clips anything outside the parcels.
 */
export const PLOT = plotBounds()

function plotBounds(): { minX: number; maxX: number; minZ: number; maxZ: number } {
  const parcels = scene.scene.parcels.map((p) => p.split(',').map(Number))
  const xs = parcels.map(([x]) => x)
  const zs = parcels.map(([, y]) => y)
  return { minX: Math.min(...xs) * 16, maxX: (Math.max(...xs) + 1) * 16, minZ: Math.min(...zs) * 16, maxZ: (Math.max(...zs) + 1) * 16 }
}
/**
 * The hall, the Pit and the generated styles were laid out when the scene was
 * 6 x 6 and are centred in that 96 m square still (their furniture, folk and
 * spawn are hand-placed in those metres); a style may name a wider span.
 */
export const LEGACY_SPAN = 96

/**
 * A style is a realm's look on the shared generator: which kit modules stand
 * on the grid, how big a cell is, how it is lit. `tight`, `open` and `hall`
 * are the Dark Fortress; every later realm (Synty pack exported through
 * scripts/realms/) is one more entry here.
 */
export type StyleId = 'tight' | 'open' | 'gauntlet' | 'hall' | 'castle' | 'forge' | 'pit' | 'pass' | 'frost' | 'bog' | 'crypt' | 'yard' | 'isle' | 'coast'

export interface DungeonStyle {
  id: StyleId
  label: string
  /** One grid cell in metres; equals the width of the wall module. */
  tile: number
  /** Cells per side. */
  size: number
  /** Metres the grid is centred in (LEGACY_SPAN when unset). */
  span?: number
  wallHeight: number
  entranceSize: number
  /** BSP leaf bounds and smallest room side, in cells. */
  minLeaf: number
  maxLeaf: number
  minRoom: number
  /** Roofed dungeons get ceiling planes and force first person (no room for the camera boom). */
  ceiling: boolean
  /**
   * Open to the sky for the overhead camera, roofed for the third-person one:
   * ceiling planes that show only with the full walls, so the player behind the
   * hero sees a hall and not a set of walls under the Explorer's sky.
   */
  roof?: boolean
  firstPerson: boolean
  /** Weighted pick list for plain wall edges. */
  walls: KitId[]
  door: KitId
  pillar: KitId
  torch: KitId
  torchHeight: number
  /** Metres the torch stands in from the wall line (0.35 when unset: hugging a flat wall). */
  torchInset?: number
  /** Every n-th room wall edge carries a torch. */
  torchEvery: number
  /** Room floor cells per wall prop; the generator's default is 6. */
  cellsPerProp?: number
  props: Record<RoomKind, KitId[]>
  /** Optional centrepiece placed in the middle of the boss room. */
  bossCentrepiece?: KitId
  /**
   * Low wall used for camera-facing (+Z) edges when the crawler camera is on,
   * so the player is never hidden behind their own room's near wall.
   */
  cutawayWall?: KitId
  /** How many torches carry a real LightSource at once (nearest to the player). */
  torchLightCount: number
  torchLightIntensity: number
  torchLightRange: number
  /** RGB 0..1 of the torch lights; the Dark Fortress's orange flame when unset. */
  torchLightColor?: [number, number, number]
  /** Tiling floor texture (one repeat per `floorMetres`, default 2.5) and, for roofed styles, the ceiling texture. */
  floorTexture: string
  floorMetres?: number
  ceilingTexture?: string
  /** Floor textures an authored layout gives its own rooms (Room.floor), so the preloader fetches them with the realm. */
  roomTextures?: string[]
  /**
   * Normal maps by colour texture (floor, room floors, the island rock): the
   * overhead light then picks out planks, flagstone joints and pebbles that
   * a flat colour map leaves looking like painted card.
   */
  normals?: Record<string, string>
  /** Combat-room floor trap mesh; the generator plants one cell per combat room. */
  trap?: KitId
  /** The generator plants one trap cell per combat room with no kit piece of its own: the Long Night's rune traps, which the run draws itself and which bite enemies too (src/frostTraps.ts). */
  floorTraps?: boolean
  /**
   * Crawler camera boom for this style (metres up, degrees down) when it needs
   * to see more than a room: the raid arena pulls back to frame the Colossus.
   */
  camera?: { height: number; pitch: number }
  /**
   * Platforms in the sky instead of rooms in a void: no black slab over the
   * plot; each floor rectangle stands on a rock block `depth` metres thick
   * faced with `texture`, and nothing is drawn beneath (src/backdrop.ts hangs
   * the cliffs and clouds). `pier`: one-cell-wide floor rectangles (the
   * bridges between platforms) get no rock and no floor plane; this kit piece
   * (a 5 m length of deck on pilings, top at y = 0) stands on every cell instead.
   */
  island?: { depth: number; texture: string; pier?: KitId }
  /**
   * Height of the floor above the scene origin (default 0). The Explorer's
   * scene shader discards everything under y = 0, so a realm that wants
   * cliffs and mist to show beneath its floor must stand that high: the
   * dungeon root, the backdrop, spawns and every floor-level pose move up by
   * this much (src/courtyard.ts floorY()).
   */
  floorY?: number
}

/** How far a style's floor stands above the scene origin. */
export function floorLift(style: DungeonStyle): number {
  return style.floorY ?? 0
}

/**
 * The Crypt, drawn by hand in ./crypt.ts: barrows under the hill, Synty's
 * Dark Fantasy pack (scripts/realms/crypt.json). Eight 2.5 m stone-block
 * pieces are welded into each 10 m x 6 m wall (windows, a niche, a ruined
 * top, a brick greeble); the doorway is a 4 m gothic arch between stacked
 * pillars; a half wall is the cutaway the overhead camera sees over; candle
 * sconces hang on every second wall. Open to the night like Bogmaw (the
 * graveyard is the first stage), floor tiles underfoot, candlelight cold and
 * sparse: the realm is meant to be dark.
 */
const CRYPT_STYLE: DungeonStyle = {
  id: 'crypt',
  label: 'The Crypt',
  tile: 10,
  size: 16,
  span: SCENE_SIZE,
  wallHeight: 6.0,
  entranceSize: 2,
  minLeaf: 3,
  maxLeaf: 5,
  minRoom: 2,
  ceiling: false,
  firstPerson: false,
  walls: ['crypt_wall_a', 'crypt_wall_b', 'crypt_wall_c', 'crypt_wall_a', 'crypt_wall_d', 'crypt_wall_e', 'crypt_wall_a', 'crypt_wall_c'],
  door: 'crypt_arch',
  pillar: 'crypt_pillar',
  torch: 'crypt_sconce',
  torchHeight: 2.6,
  torchInset: 0.28,
  torchEvery: 3,
  props: {
    entrance: ['crypt_plant_a', 'crypt_fern', 'crypt_stone_d', 'crypt_grass'],
    boss: ['crypt_candelabra', 'crypt_banner', 'crypt_statue', 'crypt_grunge_w', 'crypt_skull_pile', 'crypt_vine_b', 'crypt_ward', 'crypt_brazier'],
    treasure: ['crypt_vine_drape', 'crypt_bone_pile', 'crypt_skull_pile', 'crypt_head', 'crypt_moss_c', 'crypt_boards'],
    combat: ['crypt_stone_b', 'crypt_bone_pile', 'crypt_vine_b', 'crypt_skull_pile', 'crypt_banner', 'crypt_skeleton'],
    quiet: ['crypt_candle_blob', 'crypt_skull', 'crypt_boards', 'crypt_rubble', 'crypt_moss_b']
  },
  cutawayWall: 'crypt_wall_low',
  torchLightCount: 4,
  torchLightIntensity: 420,
  torchLightRange: 14,
  torchLightColor: [1, 0.74, 0.42],
  floorTexture: CRYPT_TEXTURES.floor,
  floorMetres: 4
}

/**
 * The Barrow Yard (src/dungeon/barrowYard.ts): the Crypt's kit and look on
 * its own style id, so the layout tables can tell the two maps apart while
 * everything keyed on the kit (the fog, the gates, the backdrop) treats them alike.
 */
const YARD_STYLE: DungeonStyle = { ...CRYPT_STYLE, id: 'yard', label: 'The Barrow Yard', torchEvery: 4 }

/**
 * The Skyhold, drawn by hand in ./isle.ts: the Warlord's eyrie, courts and
 * ramparts on a rock above the clouds with bridges between them. The Dark
 * Fortress's own kit at its 5 m pitch, but every wall is the 2 m parapet, so
 * the overhead camera sees across the whole island and the edges read as
 * drops; the gothic arch stands at each bridge end. No slab under the plot:
 * each platform is a block of rock, and the backdrop hangs cliffs beneath it.
 */
const ISLE_STYLE: DungeonStyle = {
  id: 'isle',
  label: 'The Skyhold',
  tile: 5,
  size: 32,
  span: SCENE_SIZE,
  wallHeight: 2,
  entranceSize: 2,
  minLeaf: 4,
  maxLeaf: 6,
  minRoom: 2,
  ceiling: false,
  firstPerson: false,
  walls: ['parapet'],
  door: 'wall_l_arch',
  pillar: 'pillar',
  torch: 'torch_stand',
  torchHeight: 0,
  torchInset: 0.9,
  torchEvery: 3,
  props: {
    entrance: ['torch_stand', 'banner', 'torch_stand'],
    boss: ['brazier', 'cage', 'skulls', 'brazier', 'bones'],
    treasure: ['chest', 'crystal', 'urn', 'rubble'],
    combat: ['cage', 'rubble', 'bones', 'skulls', 'brazier'],
    quiet: ['rubble', 'bones']
  },
  bossCentrepiece: 'statue',
  torchLightCount: 8,
  torchLightIntensity: 900,
  torchLightRange: 22,
  floorTexture: FLOOR_TEXTURE,
  camera: { height: 18, pitch: 50 },
  island: { depth: 12, texture: 'models/kits/isle/rock.png' }
}

/**
 * The Drowned Coast, drawn by hand in ./coast.ts: sea stacks and tide-washed
 * rock joined by piers and rope bridges, from the bare Teeth far out to the
 * Admiral's flagship aground on the shelf, her deck the last fight. Synty's
 * Pirate Realm (scripts/realms/coast.json) on the Skyhold's island plumbing:
 * each islet is a block of rock faced with sea cliff under its own ground
 * (rock, flagstones, shingle, planks, sand: Room.floor), every edge is a
 * railing the overhead camera sees over, the piers between the islets are
 * wooden decks on pilings standing in the sea (src/sea.ts, 5 m below the
 * decks), and a pair of lantern pilings marks each pier's end. The only realm
 * laid out past the 160 m square: 240 m of islets, the plot's sea all round.
 */
const COAST_STYLE: DungeonStyle = {
  id: 'coast',
  label: 'The Drowned Coast',
  tile: 5,
  size: 48,
  span: 240,
  wallHeight: 1.5,
  entranceSize: 2,
  minLeaf: 4,
  maxLeaf: 6,
  minRoom: 2,
  ceiling: false,
  firstPerson: false,
  walls: ['coast_fort_railing'],
  door: 'coast_gate',
  pillar: 'coast_post',
  torch: 'coast_lamp',
  torchHeight: 0,
  torchInset: 0.9,
  torchEvery: 3,
  props: {
    entrance: ['coast_crate', 'coast_barrel', 'coast_net', 'coast_sack'],
    boss: ['coast_cannon', 'coast_chest', 'coast_barrel_b', 'coast_flag_b', 'coast_treasure', 'coast_cage'],
    treasure: ['coast_chest', 'coast_crate_b', 'coast_treasure', 'coast_coins', 'coast_barrel'],
    combat: ['coast_barrel_broken', 'coast_crate', 'coast_bone_pile', 'coast_wood_shard', 'coast_cannonballs'],
    quiet: ['coast_ropes', 'coast_plank', 'coast_sack', 'coast_skull']
  },
  torchLightCount: 8,
  torchLightIntensity: 700,
  torchLightRange: 20,
  torchLightColor: [1, 0.78, 0.5],
  floorTexture: COAST_TEXTURES.floor,
  floorMetres: 4,
  // Each islet has its own ground (./coast.ts): bare rock, the lighthouse's flags, the cave's shingle, dock and deck planks.
  roomTextures: [COAST_TEXTURES.rock_flat, COAST_TEXTURES.tiles, COAST_TEXTURES.pebbles, COAST_TEXTURES.planks_grey, COAST_TEXTURES.planks],
  normals: {
    [COAST_TEXTURES.floor]: COAST_TEXTURES.floor_n,
    [COAST_TEXTURES.rock]: COAST_TEXTURES.rock_n,
    [COAST_TEXTURES.rock_flat]: COAST_TEXTURES.rock_flat_n,
    [COAST_TEXTURES.tiles]: COAST_TEXTURES.tiles_n,
    [COAST_TEXTURES.pebbles]: COAST_TEXTURES.pebbles_n,
    [COAST_TEXTURES.planks_grey]: COAST_TEXTURES.planks_grey_n,
    [COAST_TEXTURES.planks]: COAST_TEXTURES.planks_n
  },
  // Use the standard dungeon camera; no coastal zoom override.
  island: { depth: 10, texture: COAST_TEXTURES.rock, pier: 'coast_bridge' },
  // Over the water, not in it: the cliffs and the sea lie below the decks,
  // and the Explorer draws nothing under y = 0.
  floorY: 8
}

/** The Frozen Pass's kit (described where STYLES.pass takes it); the Frozen Depths wear it too. */
const PASS_STYLE: DungeonStyle = {
  id: 'pass',
  label: 'The Frozen Pass',
  tile: 10,
  size: 16,
  span: SCENE_SIZE,
  wallHeight: 7.2,
  entranceSize: 2,
  minLeaf: 3,
  maxLeaf: 5,
  minRoom: 2,
  ceiling: false,
  firstPerson: false,
  walls: ['pass_wall_a', 'pass_wall_b', 'pass_wall_c', 'pass_wall_d', 'pass_wall_e', 'pass_wall_c', 'pass_wall_b'],
  door: 'pass_arch',
  pillar: 'pass_pine',
  torch: 'vik_torch',
  torchHeight: 0,
  torchInset: 1.5,
  torchEvery: 2,
  props: {
    entrance: ['vik_flag', 'vik_skull_pole', 'vik_flag_b', 'vik_spikes'],
    boss: ['vik_flag', 'vik_totem', 'vik_fire_ring', 'vik_flag_b', 'vik_rack', 'vik_skull_pole', 'vik_barrel', 'vik_table'],
    treasure: ['vik_chest', 'vik_crate', 'vik_barrel', 'vik_chest', 'vik_wagon', 'vik_pot'],
    combat: ['vik_spikes_b', 'vik_skull_pole', 'pass_rock', 'vik_cow_skull', 'vik_fence', 'pass_boulder'],
    quiet: ['pass_rock_b', 'pass_mound', 'pass_pine_dead', 'pass_rock', 'pass_pebbles', 'vik_logs']
  },
  bossCentrepiece: 'vik_tower',
  cutawayWall: 'pass_ledge',
  torchLightCount: 8,
  torchLightIntensity: 800,
  torchLightRange: 20,
  torchLightColor: [1, 0.7, 0.42],
  floorTexture: PASS_TEXTURES.floor,
  floorMetres: 5
}

export const STYLES: Record<StyleId, DungeonStyle> = {
  tight: {
    id: 'tight',
    label: 'Tight (1st person)',
    tile: 2.5,
    size: 28,
    wallHeight: 3,
    entranceSize: 3,
    minLeaf: 5,
    maxLeaf: 9,
    minRoom: 3,
    ceiling: true,
    firstPerson: true,
    walls: ['wall_a', 'wall_a', 'wall_a', 'wall_a', 'wall_b'],
    door: 'wall_door',
    pillar: 'pillar',
    torch: 'torch_wall',
    torchHeight: 1.9,
    torchEvery: 3,
    props: {
      entrance: ['torch_stand', 'banner', 'torch_stand'],
      boss: ['brazier', 'banner', 'skulls', 'cage', 'brazier', 'banner'],
      treasure: ['chest', 'crystal', 'rune', 'urn', 'crystal'],
      combat: ['cage', 'skulls', 'urn', 'skulls', 'rune'],
      quiet: ['table', 'chair', 'urn', 'rune', 'urn']
    },
    torchLightCount: 6,
    torchLightIntensity: 260,
    torchLightRange: 12,
    floorTexture: FLOOR_TEXTURE,
    ceilingTexture: BRICK_TEXTURE
  },
  open: {
    id: 'open',
    label: 'Open (3rd person)',
    tile: 5,
    size: 18,
    wallHeight: 6,
    entranceSize: 2,
    minLeaf: 4,
    maxLeaf: 6,
    minRoom: 2,
    ceiling: false,
    firstPerson: false,
    walls: ['wall_l_a', 'wall_l_a', 'wall_l_a', 'wall_l_b', 'wall_l_window'],
    door: 'wall_l_arch',
    pillar: 'pillar_l',
    torch: 'torch_wall',
    torchHeight: 3.2,
    torchEvery: 2,
    props: {
      entrance: ['brazier', 'banner', 'brazier', 'torch_stand'],
      boss: ['brazier', 'banner', 'cage', 'skulls', 'brazier', 'bones'],
      treasure: ['chest', 'crystal', 'rune', 'urn', 'crystal', 'rubble'],
      combat: ['cage', 'rubble', 'bones', 'skulls', 'urn', 'brazier'],
      quiet: ['table', 'chair', 'urn', 'rubble', 'rune', 'bones']
    },
    bossCentrepiece: 'statue',
    cutawayWall: 'parapet',
    torchLightCount: 8,
    torchLightIntensity: 900,
    torchLightRange: 22,
    floorTexture: FLOOR_TEXTURE
  },
  /**
   * The one dungeon: the Dark Fortress drawn by hand in ./gauntlet.ts as a
   * line of rooms (Dungeon Quest shape). Same kit and camera as `open`; the
   * generator settings below are never used for it.
   */
  gauntlet: {
    id: 'gauntlet',
    label: 'The Dark Fortress',
    tile: 5,
    size: 20,
    span: SCENE_SIZE,
    wallHeight: 6,
    entranceSize: 2,
    minLeaf: 4,
    maxLeaf: 6,
    minRoom: 2,
    ceiling: false,
    firstPerson: false,
    walls: ['wall_l_a', 'wall_l_a', 'wall_l_a', 'wall_l_b', 'wall_l_window'],
    door: 'wall_l_arch',
    pillar: 'pillar_l',
    torch: 'torch_wall',
    torchHeight: 3.2,
    torchEvery: 2,
    props: {
      entrance: ['torch_stand', 'banner', 'torch_stand', 'banner'],
      boss: ['brazier', 'banner', 'cage', 'skulls', 'brazier', 'bones'],
      treasure: ['chest', 'crystal', 'rune', 'urn', 'crystal', 'rubble'],
      combat: ['cage', 'rubble', 'bones', 'skulls', 'urn', 'brazier'],
      quiet: ['torch_stand', 'rubble', 'bones', 'torch_stand']
    },
    bossCentrepiece: 'statue',
    cutawayWall: 'parapet',
    torchLightCount: 8,
    torchLightIntensity: 900,
    torchLightRange: 22,
    floorTexture: FLOOR_TEXTURE,
    ceilingTexture: BRICK_TEXTURE,
    roof: true
  },
  /**
   * The hub between runs: the Hall of Antrom, drawn by hand in ./hub.ts on
   * this 60 m grid, nobody to fight. Same kit as `open` so it reads as the
   * same fortress, but lit like a home: windows on every wall, a torch on
   * every edge. The prop lists below are only a fallback should the hall ever
   * be generated; the hub places its own furniture.
   */
  hall: {
    id: 'hall',
    label: 'Hall (hub)',
    tile: 5,
    size: 12,
    wallHeight: 6,
    entranceSize: 2,
    minLeaf: 4,
    maxLeaf: 7,
    minRoom: 3,
    ceiling: false,
    firstPerson: false,
    walls: ['wall_l_a', 'wall_l_window', 'wall_l_b', 'wall_l_window'],
    door: 'wall_l_arch',
    pillar: 'pillar_l',
    torch: 'torch_wall',
    torchHeight: 3.2,
    torchEvery: 1,
    cellsPerProp: 3,
    props: {
      entrance: ['brazier', 'banner', 'brazier', 'banner'],
      boss: ['banner', 'brazier', 'banner', 'brazier', 'table', 'chair'],
      treasure: ['chest', 'crystal', 'chest', 'rune', 'urn', 'crystal'],
      combat: ['table', 'chair', 'chair', 'table', 'urn', 'banner'],
      quiet: ['table', 'chair', 'rune', 'urn', 'torch_stand', 'chair']
    },
    bossCentrepiece: 'statue',
    cutawayWall: 'parapet',
    torchLightCount: 8,
    torchLightIntensity: 900,
    torchLightRange: 22,
    floorTexture: FLOOR_TEXTURE,
    ceilingTexture: BRICK_TEXTURE,
    roof: true
  },
  /**
   * First realm off the Dark Fortress: a king's castle from Synty's Fantasy
   * Kingdom (scripts/realms/castle.json). Its wall modules are 5 m x 5 m, so it
   * runs on the same 18-cell grid as `open` with a lower wall; battlements
   * stand in for the parapet when the crawler camera is on.
   */
  castle: {
    id: 'castle',
    label: 'Castle (3rd person)',
    tile: 5,
    size: 18,
    wallHeight: 5,
    entranceSize: 2,
    minLeaf: 4,
    maxLeaf: 6,
    minRoom: 2,
    ceiling: false,
    firstPerson: false,
    walls: [
      'castle_wall_a',
      'castle_wall_a',
      'castle_wall_b',
      'castle_wall_c',
      'castle_wall_window',
      'castle_wall_arrowslit',
      'castle_wall_a',
      'castle_wall_c'
    ],
    door: 'castle_wall_arch',
    pillar: 'castle_pillar',
    torch: 'castle_torch',
    torchHeight: 2.6,
    torchEvery: 2,
    props: {
      entrance: ['castle_brazier', 'castle_banner', 'castle_brazier', 'castle_weapon_rack'],
      boss: ['castle_brazier', 'castle_banner', 'castle_throne', 'castle_banner', 'castle_brazier', 'castle_armor'],
      treasure: ['castle_chest', 'castle_crate', 'castle_barrel', 'castle_chest', 'castle_sacks', 'castle_shelf'],
      combat: ['castle_cage', 'castle_weapon_rack', 'castle_dead_knight', 'castle_barrel', 'castle_hay', 'castle_armor'],
      quiet: ['castle_table', 'castle_chair', 'castle_bench', 'castle_barrel', 'castle_shelf', 'castle_cauldron']
    },
    bossCentrepiece: 'castle_statue',
    cutawayWall: 'castle_battlements',
    torchLightCount: 8,
    torchLightIntensity: 900,
    torchLightRange: 22,
    torchLightColor: [1, 0.72, 0.42],
    floorTexture: CASTLE_TEXTURES.floor
  },
  /**
   * The dwarven forge from Synty's Dungeon Realms (scripts/realms/forge.json):
   * 5 m carved-stone modules on the castle's grid, lit red by the furnaces.
   * Balustrades stand in for the parapet under the crawler camera.
   */
  forge: {
    id: 'forge',
    label: 'Forge (3rd person)',
    tile: 5,
    size: 18,
    wallHeight: 5,
    entranceSize: 2,
    minLeaf: 4,
    maxLeaf: 6,
    minRoom: 2,
    ceiling: false,
    firstPerson: false,
    walls: [
      'forge_wall_a',
      'forge_wall_b',
      'forge_wall_plain',
      'forge_wall_c',
      'forge_wall_d',
      'forge_wall_a',
      'forge_wall_dressed',
      'forge_wall_broken'
    ],
    door: 'forge_wall_arch',
    pillar: 'forge_pillar',
    torch: 'forge_torch',
    torchHeight: 2.8,
    torchEvery: 2,
    props: {
      entrance: ['forge_brazier', 'forge_totem', 'forge_brazier', 'forge_weapon_barrel'],
      boss: ['forge_brazier', 'forge_throne', 'forge_brazier', 'forge_totem', 'forge_trap_head', 'forge_smelting_pot'],
      treasure: ['forge_chest', 'forge_coins', 'forge_crystal', 'forge_chest', 'forge_shelf', 'forge_weapon_barrel'],
      combat: ['forge_trap_head', 'forge_weapon_barrel', 'forge_dead_dwarf', 'forge_cog_pile', 'forge_anvil_tools', 'forge_weapon_rack'],
      quiet: ['forge_table', 'forge_stool', 'forge_bench', 'forge_table_small', 'forge_shelf', 'forge_cog']
    },
    bossCentrepiece: 'forge_statue',
    cutawayWall: 'forge_balustrade',
    torchLightCount: 8,
    torchLightIntensity: 1000,
    torchLightRange: 22,
    torchLightColor: [1, 0.45, 0.18],
    floorTexture: FORGE_TEXTURES.floor,
    floorMetres: 5,
    trap: 'forge_saw'
  },
  /**
   * The Pit of Chains, the raid arena under the forge (src/dungeon/pit.ts,
   * scripts/realms/pit.json): the forge's carved walls around a 70 m ring of
   * cracked stone, hell braziers and lava, the Colossus in the middle. Lit red
   * from below; the crawler camera stands back far enough to frame a 13 m boss.
   */
  pit: {
    id: 'pit',
    label: 'Pit (raid)',
    tile: 5,
    size: 14,
    wallHeight: 5,
    entranceSize: 3,
    minLeaf: 4,
    maxLeaf: 6,
    minRoom: 2,
    ceiling: false,
    firstPerson: false,
    walls: ['forge_wall_plain', 'forge_wall_broken', 'forge_wall_a', 'forge_wall_plain', 'forge_wall_c', 'forge_wall_broken'],
    door: 'forge_wall_arch',
    pillar: 'forge_pillar',
    torch: 'forge_torch',
    torchHeight: 2.8,
    torchEvery: 2,
    props: {
      entrance: ['pit_brazier', 'pit_rubble_slab', 'pit_brazier'],
      boss: ['pit_brazier', 'pit_obelisk_a', 'pit_brazier', 'pit_spikes_a'],
      treasure: ['pit_crystals', 'pit_rubble_rocks', 'pit_crystals'],
      combat: ['pit_spikes_a', 'pit_rock_a', 'pit_rubble_slab', 'pit_brazier'],
      quiet: ['pit_rubble_slab', 'pit_rib', 'pit_rock_b', 'pit_rubble_rocks']
    },
    cutawayWall: 'forge_balustrade',
    torchLightCount: 8,
    torchLightIntensity: 1100,
    torchLightRange: 24,
    torchLightColor: [1, 0.36, 0.14],
    floorTexture: PIT_TEXTURES.floor,
    floorMetres: 5,
    camera: { height: 19, pitch: 52 }
  },
  /**
   * The Frozen Pass, drawn by hand in ./pass.ts: an open-air gorge through
   * Synty's Alpine Mountain biome (scripts/realms/pass.json) held by Vikings
   * (their camp props: scripts/realms/vik.json). Cliff modules are 10 m wide
   * and 7 m tall with their bulk shifted behind the wall line; rock arches
   * are the doorways, snow ledges the cutaway, pines stand on the corners and
   * a Viking torch stick burns at the foot of every second cliff.
   */
  pass: PASS_STYLE,
  // The Frozen Depths (src/shared/levels.ts FROST_LEVEL): the same gorge kit with no hand-drawn plan, so every run is cut by the generator.
  frost: { ...PASS_STYLE, id: 'frost', label: 'The Long Night', floorTraps: true },
  /**
   * Bogmaw, drawn by hand in ./bogmaw.ts: a goblin war camp in the swamp,
   * Synty's Goblin War Camp pack (scripts/realms/bog.json). Two log-wall
   * modules are welded into each 10 m palisade piece and stretched to 6.6 m;
   * the camp gate is the doorway (its doors left out), a stake post stands on
   * the corners, a standing torch burns at every second wall, and a long
   * barrier is the cutaway fence the overhead camera sees over. Mud underfoot.
   */
  bog: {
    id: 'bog',
    label: 'Bogmaw',
    tile: 10,
    size: 16,
    span: SCENE_SIZE,
    wallHeight: 6.6,
    entranceSize: 2,
    minLeaf: 3,
    maxLeaf: 5,
    minRoom: 2,
    ceiling: false,
    firstPerson: false,
    walls: ['bog_wall_a', 'bog_wall_b', 'bog_wall_c', 'bog_wall_d', 'bog_wall_e', 'bog_wall_a', 'bog_wall_c'],
    door: 'bog_gate',
    pillar: 'bog_post',
    torch: 'bog_torch',
    torchHeight: 0,
    torchInset: 1.2,
    torchEvery: 2,
    props: {
      entrance: ['bog_flag', 'bog_head_spike', 'bog_skull_pile', 'bog_reeds'],
      boss: ['bog_flag', 'bog_drum', 'bog_effigy', 'bog_weapon_rack', 'bog_head_spike', 'bog_barrel', 'bog_meat_rack', 'bog_gibbet'],
      treasure: ['bog_crate', 'bog_barrel', 'bog_cage', 'bog_weapon_rack', 'bog_sacks', 'bog_hide_rack'],
      combat: ['bog_head_spike', 'bog_bones', 'bog_reeds', 'bog_skull_pile_b', 'bog_barrier', 'bog_mushrooms'],
      quiet: ['bog_reeds', 'bog_grass', 'bog_mushrooms', 'bog_rock_b', 'bog_roots', 'bog_bush']
    },
    cutawayWall: 'bog_fence',
    torchLightCount: 8,
    torchLightIntensity: 750,
    torchLightRange: 20,
    torchLightColor: [1, 0.62, 0.3],
    floorTexture: BOG_TEXTURES.floor,
    floorMetres: 5
  },
  crypt: CRYPT_STYLE,
  yard: YARD_STYLE,
  isle: ISLE_STYLE,
  coast: COAST_STYLE
}

/** Options the generator needs from a style, including whether it plants traps. */
export function styleGeneratorOptions(style: DungeonStyle) {
  return {
    size: style.size,
    entranceSize: style.entranceSize,
    minLeaf: style.minLeaf,
    maxLeaf: style.maxLeaf,
    minRoom: style.minRoom,
    torchEvery: style.torchEvery,
    cellsPerProp: style.cellsPerProp,
    traps: style.trap !== undefined || !!style.floorTraps
  }
}

/** Floor (and ceiling) textures one style actually draws. */
export function styleTexturesFor(style: DungeonStyle): string[] {
  const out = [style.floorTexture, ...(style.roomTextures ?? [])]
  if (style.ceilingTexture) out.push(style.ceilingTexture)
  return out
}

/**
 * Kit GLTFs a style can place — not every piece in every realm's zip. Pass
 * `furniture` for an authored layout (the hall), whose pieces replace the
 * style's generated prop lists.
 */
export function kitSrcsForStyle(style: DungeonStyle, furniture?: KitId[]): string[] {
  const ids = new Set<KitId>([
    ...style.walls,
    style.door,
    style.pillar,
    style.torch
  ])
  if (style.cutawayWall) ids.add(style.cutawayWall)
  if (style.trap) ids.add(style.trap)
  if (furniture) {
    for (const id of furniture) ids.add(id)
  } else {
    if (style.bossCentrepiece) ids.add(style.bossCentrepiece)
    for (const list of Object.values(style.props)) {
      for (const id of list) ids.add(id)
    }
  }
  return [...ids].map((id) => KIT[id].src)
}

export function gridOrigin(style: DungeonStyle): { x: number; z: number } {
  const margin = ((style.span ?? LEGACY_SPAN) - style.size * style.tile) / 2
  return { x: margin, z: margin }
}

/** World-space centre of a grid cell (fractional cells allowed). */
export function cellCenter(style: DungeonStyle, x: number, y: number): { x: number; z: number } {
  const o = gridOrigin(style)
  return { x: o.x + (x + 0.5) * style.tile, z: o.z + (y + 0.5) * style.tile }
}
