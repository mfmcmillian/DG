// Turns a generated Dungeon into concrete module placements in scene space for
// a given style. Pure data so it can be checked offline
// (scripts/render-layout.py) and reused by a server. The builder only
// instantiates what this returns.

import { cellCenter, DungeonStyle, gridOrigin, SCENE_SIZE } from './config'
import { Dungeon, Edge, Room, Side, tileHash } from './generator'
import { chestTag, DOOR_OPENINGS, KIT, KitId, KitPiece, openedChestId, PRIMITIVE_TRIS } from './kit'

/**
 * Pieces that exist in only one camera mode. The layout always describes both
 * modes so the builder can switch between them in place, without a rebuild:
 * `only: 'cutaway'` pieces are the invisible full-height colliders behind the
 * low walls, `only: 'full'` pieces are the camera-facing doorways.
 */
export type PieceMode = 'full' | 'cutaway'

export type Placement =
  /** `hidden`: the walkable slab only, nothing drawn (an island room whose rock is scenery). */
  | { kind: 'ground'; x: number; y: number; z: number; sx: number; sy: number; sz: number; hidden?: boolean }
  /**
   * One plane over a `w` x `d` cell rectangle (texture repeats per cell), centred on x/z. A style's `roof` is a ceiling `only: 'full'`.
   * `texture`/`metres`: a room's own floor instead of the style's.
   */
  | { kind: 'floor' | 'ceiling'; x: number; y: number; z: number; w: number; d: number; only?: PieceMode; texture?: string; metres?: number }
  /** `lowId`: the cutaway wall this camera-facing wall becomes for the overhead camera. */
  | { kind: 'kit'; id: KitId; x: number; y: number; z: number; yaw: number; collide: boolean; lowId?: KitId; only?: PieceMode; tag?: string; scale?: number }
  /** Invisible box collider (door jambs and lintels). */
  | { kind: 'box'; x: number; y: number; z: number; yaw: number; sx: number; sy: number; sz: number; only?: PieceMode }

export interface LayoutOptions {
  /** Start with camera-facing (+Z side) walls as the style's low cutaway wall and +Z doorways open. */
  cutaway: boolean
}

export interface SpawnPoint {
  x: number
  z: number
  boss: boolean
  roomId: number
}

export interface Layout {
  placements: Placement[]
  stats: { entities: number; triangles: number; walls: number }
  /** Index into `placements` for every wall torch, in the same order as `dungeon.torches`. */
  torchIndices: number[]
  /** World-space enemy spawn points; the boss room contributes exactly one with `boss: true`. */
  spawns: SpawnPoint[]
}

/**
 * Greedy cover of the open cells with axis-aligned rectangles (in cell units):
 * from each uncovered open cell, run east as far as the row stays open, then
 * south while every row of that span is still open and uncovered. Rooms come
 * out as one rectangle each, corridors as a few.
 */
export function floorRectangles(dungeon: Dungeon, roomsFirst = false): { x: number; y: number; w: number; d: number; room?: Room }[] {
  const n = dungeon.size
  const open = (x: number, y: number) => x < n && y < n && dungeon.cells[y * n + x] !== 0
  const covered = new Uint8Array(n * n)
  const rects: { x: number; y: number; w: number; d: number; room?: Room }[] = []
  // An island's platforms are its rooms, one block of rock each: cover those as
  // drawn, so a bridge's run never carries on into the room it meets and leaves
  // the rest of that room in strips.
  if (roomsFirst) {
    for (const r of dungeon.rooms) {
      for (let yy = r.y; yy < r.y + r.h; yy++) for (let xx = r.x; xx < r.x + r.w; xx++) covered[yy * n + xx] = 1
      rects.push({ x: r.x, y: r.y, w: r.w, d: r.h, room: r })
    }
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!open(x, y) || covered[y * n + x]) continue
      let w = 1
      while (open(x + w, y) && !covered[y * n + x + w]) w++
      let d = 1
      rows: while (y + d < n) {
        for (let i = 0; i < w; i++) if (!open(x + i, y + d) || covered[(y + d) * n + x + i]) break rows
        d++
      }
      for (let yy = y; yy < y + d; yy++) for (let xx = x; xx < x + w; xx++) covered[yy * n + xx] = 1
      rects.push({ x, y, w, d })
    }
  }
  return rects
}

/** Yaw that turns a module's +Z face towards the cell that owns the edge. */
export function sideYaw(side: Side): number {
  switch (side) {
    case 'n':
      return 0
    case 's':
      return 180
    case 'w':
      return 90
    default:
      return -90
  }
}

/** Unit vector pointing from the edge into the owning cell. */
export function sideInward(side: Side): { x: number; z: number } {
  switch (side) {
    case 'n':
      return { x: 0, z: 1 }
    case 's':
      return { x: 0, z: -1 }
    case 'w':
      return { x: 1, z: 0 }
    default:
      return { x: -1, z: 0 }
  }
}

export function edgeMidpoint(style: DungeonStyle, e: Edge): { x: number; z: number } {
  const c = cellCenter(style, e.x, e.y)
  const inward = sideInward(e.side)
  return { x: c.x - inward.x * (style.tile / 2), z: c.z - inward.z * (style.tile / 2) }
}

/** Side of the plot in metres (the black ground covers all of it). */
const SCENE_SPAN = SCENE_SIZE

export function layoutDungeon(dungeon: Dungeon, style: DungeonStyle, options: LayoutOptions = { cutaway: false }): Layout {
  const T = style.tile
  const H = style.wallHeight
  const origin = gridOrigin(style)
  const placements: Placement[] = []
  const stats = { entities: 0, triangles: 0, walls: 0 }
  const torchIndices: number[] = []

  const push = (p: Placement, tris: number) => {
    placements.push(p)
    stats.entities++
    stats.triangles += tris
    return placements.length - 1
  }
  const kit = (id: KitId, x: number, y: number, z: number, yaw: number, collide = true, tag?: string) =>
    push({ kind: 'kit', id, x, y, z, yaw, collide, tag }, KIT[id].tris)
  // Styles with a cutaway wall get both variants laid out on camera-facing
  // edges; the builder shows one. Styles without never cut away.
  const cutaway = style.cutawayWall !== undefined
  // Camera-facing edges: the crawler camera sits at +Z looking towards -Z, so
  // a wall on a cell's south side stands between the camera and that cell.
  const facesCamera = (side: Side) => side === 's'

  // The ground is one dark slab over the entire scene footprint, not just the
  // grid: the crawler camera looks down at 58 degrees, so anything not covered
  // shows the Explorer's own terrain and sky tint. This is the void between and
  // around the rooms, the way top-down dungeons fill their negative space black.
  // An island style has no void: each floor rectangle stands on its own block
  // of rock instead (the walkable collider too), and the sky shows between.
  const rects = floorRectangles(dungeon, style.island !== undefined)
  if (!style.island) {
    push({ kind: 'ground', x: SCENE_SPAN / 2, y: -0.5, z: SCENE_SPAN / 2, sx: SCENE_SPAN, sy: 1, sz: SCENE_SPAN }, PRIMITIVE_TRIS.box)
  }

  // Floors and ceilings are one plane per rectangle of open cells rather than
  // one per cell: the texture repeats per cell either way, and a 30-room
  // dungeon is ~400 fewer entities and draw calls.
  for (const r of rects) {
    const a = cellCenter(style, r.x, r.y)
    const b = cellCenter(style, r.x + r.w - 1, r.y + r.d - 1)
    const x = (a.x + b.x) / 2
    const z = (a.z + b.z) / 2
    if (style.island?.pier && (r.w === 1 || r.d === 1)) {
      const yaw = r.w === 1 ? 0 : 90
      if (r.room?.bridge) {
        // A rope bridge: one piece spanning the gap, its walkway the box under it
        // (the mesh is slung ropes and boards, no surface to trust); the box is
        // only as wide as the boards so nobody walks on air beside them.
        kit(r.room.bridge, x, 0, z, yaw, false)
        const width = Math.min(T, KIT[r.room.bridge].size[0])
        push({ kind: 'box', x, y: -0.15, z, yaw: 0, sx: r.w === 1 ? width : T * r.w, sy: 0.3, sz: r.w === 1 ? T * r.d : width }, 0)
        continue
      }
      // A pier: one deck piece per cell, running the length of the rectangle, over
      // nothing. The deck mesh is the walking surface; a thin box under it closes
      // any seam between the planks.
      const pier = style.island.pier
      for (let i = 0; i < r.w * r.d; i++) {
        const c = cellCenter(style, r.x + (r.w === 1 ? 0 : i), r.y + (r.w === 1 ? i : 0))
        kit(pier, c.x, 0, c.z, yaw)
      }
      push({ kind: 'box', x, y: -0.15, z, yaw: 0, sx: T * r.w, sy: 0.3, sz: T * r.d }, 0)
      continue
    }
    if (style.island) {
      const depth = style.island.depth
      push({ kind: 'ground', x, y: -depth / 2, z, sx: T * r.w, sy: depth, sz: T * r.d, hidden: r.room?.bare }, r.room?.bare ? 0 : PRIMITIVE_TRIS.box)
    }
    push({ kind: 'floor', x, y: 0.005, z, w: r.w, d: r.d, texture: r.room?.floor, metres: r.room?.floorMetres }, PRIMITIVE_TRIS.plane)
    if (style.ceiling) push({ kind: 'ceiling', x, y: H, z, w: r.w, d: r.d }, PRIMITIVE_TRIS.plane)
    else if (style.roof) push({ kind: 'ceiling', only: 'full', x, y: H, z, w: r.w, d: r.d }, PRIMITIVE_TRIS.plane)
  }

  // A room drawn with its own wall pieces (the Coast's dock railings on a planked islet) uses them on every edge it owns.
  const wallsOf = (x: number, y: number): KitId[] => {
    for (const r of dungeon.rooms) if (r.walls && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return r.walls
    return style.walls
  }
  for (const w of dungeon.walls) {
    const m = edgeMidpoint(style, w)
    const roll = tileHash(w.x, w.y, w.side.charCodeAt(0))
    const lowered = cutaway && facesCamera(w.side)
    const variants = wallsOf(w.x, w.y)
    const id = variants[Math.floor(roll * variants.length)]
    if (lowered) {
      push({ kind: 'kit', id, lowId: style.cutawayWall!, x: m.x, y: 0, z: m.z, yaw: sideYaw(w.side), collide: true }, KIT[id].tris)
      // The camera sees over the low wall, but the player must not: an invisible
      // full-height collider stands where the tall wall would have been.
      push({ kind: 'box', only: 'cutaway', x: m.x, y: H / 2, z: m.z, yaw: sideYaw(w.side), sx: T, sy: H, sz: Math.max(0.5, KIT[style.cutawayWall!].size[2]) }, 0)
    } else {
      // Synty's battlement piece has corbels under its crenels (it is made to top a
      // wall); on an island they hang over the rock face instead of standing on the floor.
      kit(id, m.x, style.island && id === 'parapet' ? -0.75 : 0, m.z, sideYaw(w.side))
    }
    // Breached or doored wall variants collide only where they have mesh, so a
    // solid slab stands behind them; the cutaway box already covers the low wall.
    if ((KIT[id] as KitPiece).sealed) {
      push({ kind: 'box', only: lowered ? 'full' : undefined, x: m.x, y: H / 2, z: m.z, yaw: sideYaw(w.side), sx: T, sy: H, sz: Math.max(0.5, KIT[id].size[2]) }, 0)
    }
    stats.walls++
  }

  for (const d of dungeon.doors) {
    // Camera-facing doorways are an open gap for the overhead camera; the pillar rule still frames it.
    const only: PieceMode | undefined = cutaway && facesCamera(d.side) ? 'full' : undefined
    const m = edgeMidpoint(style, d)
    const yaw = sideYaw(d.side)
    const opening = DOOR_OPENINGS[style.door]
    if (!opening) {
      push({ kind: 'kit', id: style.door, only, x: m.x, y: 0, z: m.z, yaw, collide: true }, KIT[style.door].tris)
      continue
    }
    // Visual frame without a collider, plus tight boxes on the solid parts so
    // the camera de-occluder only reacts to the wall, not the trim.
    push({ kind: 'kit', id: style.door, only, x: m.x, y: 0, z: m.z, yaw, collide: false }, KIT[style.door].tris)
    const piece = KIT[style.door]
    const thick = piece.size[2]
    const jamb = (T - opening.width) / 2
    const rad = (yaw * Math.PI) / 180
    const local = (lx: number) => ({ x: m.x + lx * Math.cos(rad), z: m.z - lx * Math.sin(rad) })
    for (const sign of [-1, 1]) {
      const p = local(sign * (T / 2 - jamb / 2))
      push({ kind: 'box', only, x: p.x, y: H / 2, z: p.z, yaw, sx: jamb, sy: H, sz: thick }, 0)
    }
    if (opening.height < H) {
      push({ kind: 'box', only, x: m.x, y: (H + opening.height) / 2, z: m.z, yaw, sx: opening.width, sy: H - opening.height, sz: thick }, 0)
    }
  }

  const pillarCollides = (KIT[style.pillar] as KitPiece).collide !== false
  for (const [vx, vy] of dungeon.pillars) kit(style.pillar, origin.x + vx * T, 0, origin.z + vy * T, 0, pillarCollides)

  const torchInset = style.torchInset ?? 0.35
  for (const t of dungeon.torches) {
    const m = edgeMidpoint(style, t)
    const inward = sideInward(t.side)
    torchIndices.push(kit(style.torch, m.x + inward.x * torchInset, style.torchHeight, m.z + inward.z * torchInset, sideYaw(t.side), false))
  }

  const spawns: SpawnPoint[] = []
  for (const room of dungeon.rooms) {
    decorateRoom(style, room, kit)
    if (room.kind === 'boss' && style.bossCentrepiece) {
      const c = cellCenter(style, room.x + (room.w - 1) / 2, room.y + (room.h - 1) / 2)
      kit(style.bossCentrepiece, c.x, 0, c.z, 180)
    }
    if (style.trap) {
      for (const [tx, ty] of room.traps) {
        const c = cellCenter(style, tx, ty)
        kit(style.trap, c.x, 0, c.z, 0, false)
      }
    }
    for (const [ex, ey] of room.enemies) {
      const c = cellCenter(style, ex, ey)
      spawns.push({ x: c.x, z: c.z, boss: room.kind === 'boss', roomId: room.id })
    }
  }

  ;(dungeon.furniture ?? []).forEach((f, i) => {
    const piece: KitPiece = KIT[f.id]
    const c = cellCenter(style, f.x, f.y)
    const collide = f.collide ?? piece.collide !== false
    // A chest with an opened twin in its kit is one a hero can open (dungeonEnemies tickChests): named so the run can find it.
    const tag = f.tag ?? (openedChestId(f.id) ? chestTag(i) : undefined)
    if (f.side) {
      placeAgainstWall(style, f.id, c, f.side, f.yaw ?? 0, collide, kit, tag)
    } else {
      push({ kind: 'kit', id: f.id, x: c.x, y: f.lift ?? 0, z: c.z, yaw: f.yaw ?? 0, collide, tag, scale: f.scale }, piece.tris)
    }
  })

  return { placements, stats, torchIndices, spawns }
}

/**
 * Stand (or hang) a piece against the `side` wall of the cell centred at `c`:
 * wall-hung pieces at their anchor height, kept under the wall top; the rest
 * pushed back to the wall with a hand's breadth to spare.
 */
function placeAgainstWall(
  style: DungeonStyle,
  id: KitId,
  c: { x: number; z: number },
  side: Side,
  yawOffset: number,
  collide: boolean,
  kit: (id: KitId, x: number, y: number, z: number, yaw: number, collide?: boolean, tag?: string) => number,
  tag?: string
) {
  const T = style.tile
  const H = style.wallHeight
  const piece: KitPiece = KIT[id]
  const inward = sideInward(side)
  const yaw = sideYaw(side) + yawOffset
  if (piece.wall) {
    const inset = T / 2 - piece.wall.inset
    kit(id, c.x - inward.x * inset, Math.min(H - 0.15, piece.wall.height), c.z - inward.z * inset, yaw, false, tag)
  } else {
    const gap = T / 2 - piece.size[2] / 2 - 0.12
    kit(id, c.x - inward.x * gap, 0, c.z - inward.z * gap, yaw, collide, tag)
  }
}

function decorateRoom(
  style: DungeonStyle,
  room: Room,
  kit: (id: KitId, x: number, y: number, z: number, yaw: number, collide?: boolean, tag?: string) => number
) {
  const list = style.props[room.kind]
  room.props.forEach(([px, py, side], i) => {
    const id = list[(i + Math.floor(tileHash(px, py, 7) * list.length)) % list.length]
    const piece: KitPiece = KIT[id]
    // Floor props sit a little askew; hung pieces stay square to the wall.
    const skew = piece.wall ? 0 : (tileHash(px, py, 11) - 0.5) * 20
    placeAgainstWall(style, id, cellCenter(style, px, py), side, skew, piece.collide !== false, kit)
  })
}
