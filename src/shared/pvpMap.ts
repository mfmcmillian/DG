// PvP-only topology shared by rendered cover, movement and server combat.
export const PVP_MAP_SEED = 4004
export const PVP_BOUNDS = { minX: 18, maxX: 78, minZ: 13, maxZ: 73 } as const
export type PvpCover = { id: string; x: number; z: number; width: number; depth: number; height: number }
export const PVP_COVER: PvpCover[] = []
for (const side of [1, 2]) {
  const x = (value: number) => side === 1 ? value : 96 - value
  for (const z of [25, 61]) PVP_COVER.push({ id: `camp-screen-${side}-${z}`, x: x(40), z, width: 8, depth: 1, height: 2.2 })
  for (const z of [34.5, 51.5]) PVP_COVER.push({ id: `lane-screen-${side}-${z}`, x: x(39), z, width: 8, depth: 1, height: 2.2 })
  PVP_COVER.push({ id: `center-cover-${side}`, x: x(41), z: 43, width: 2, depth: 6, height: 2.2 })
}
export function pvpWalkable(x: number, z: number, radius = 0.4): boolean {
  return x >= PVP_BOUNDS.minX + radius && x <= PVP_BOUNDS.maxX - radius &&
    z >= PVP_BOUNDS.minZ + radius && z <= PVP_BOUNDS.maxZ - radius &&
    !PVP_COVER.some(c => Math.abs(x - c.x) < c.width / 2 + radius && Math.abs(z - c.z) < c.depth / 2 + radius)
}
/** A horizontal segment intersects a cover footprint, including its edge. */
export function pvpPathClear(a: { x: number; z: number }, b: { x: number; z: number }, padding = 0): boolean {
  return !PVP_COVER.some(c => {
    let enter = 0, leave = 1
    for (const axis of ['x', 'z'] as const) {
      const half = (axis === 'x' ? c.width : c.depth) / 2 + padding
      const lo = c[axis] - half, hi = c[axis] + half, delta = b[axis] - a[axis]
      if (Math.abs(delta) < 0.00001) { if (a[axis] < lo || a[axis] > hi) return false }
      else {
        const t1 = (lo - a[axis]) / delta, t2 = (hi - a[axis]) / delta
        enter = Math.max(enter, Math.min(t1, t2)); leave = Math.min(leave, Math.max(t1, t2))
        if (enter > leave) return false
      }
    }
    return true
  })
}
