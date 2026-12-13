// The Gravecaller's skill visuals: bone bursting out of the floor, tombstones,
// summoning sigils and the souls that drift off the dead. Visual only and
// bounded: no colliders, no damage, no timing the fight depends on. The host
// decides every blow (src/dungeonEnemies.ts); this draws what it looked like.
// The building blocks, and the pieces that take a palette (shock ring, pillar,
// slash, sigil, eruption), are shared with the other classes: src/classFx.ts.
//
// Models are Meshy's (tools/generate-meshy.mjs, fitted one metre tall by
// tools/fit-meshy.mjs); the soul and sigil sprites are generated art keyed out
// of black into alpha.

import { Billboard, BillboardMode, engine, Entity, GltfContainer, Material, MaterialTransparencyMode, MeshRenderer, Transform } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { fxMagicBurst, fxSlam } from './combatFx'
import { isHeadless } from './multiplayer'

export const GRAVE_SPIKES_MODEL = 'models/fx/grave/bone_spikes.glb'
export const GRAVE_SKULL_MODEL = 'models/fx/grave/soul_skull.glb'
export const GRAVE_TOMB_MODEL = 'models/fx/grave/tombstone.glb'
const SOUL = 'images/fx/grave_soul.png'
const SIGIL = 'images/fx/grave_sigil.png'
const SOFT = 'images/fx/soft_spot.png'

export const GRAVE_TEAL = Color4.create(0.2, 0.95, 0.85, 1)
const TEAL = Color3.create(0.2, 0.95, 0.85)
const PALE = Color3.create(0.8, 1, 0.95)
const WHITE = Color3.create(1, 1, 1)
/** The two lights an effect is drawn in: its colour and the near-white of its hottest edge. */
export type FxPalette = { main: Color3; pale: Color3 }
const GRAVE: FxPalette = { main: TEAL, pale: PALE }
const FLAT = Quaternion.fromEulerDegrees(90, 0, 0)
/** Both faces of a plane, upright when it faces the camera. */
const UPRIGHT = [0, 0, 0, 1, 1, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 0]
const DEG = 180 / Math.PI

export type Fx = {
  root: Entity
  parts: Entity[]
  age: number
  life: number
  follow?: () => Vector3 | undefined
  /** `t` runs 0..1 over the effect's life. */
  step: (t: number, dt: number) => void
}
const active: Fx[] = []
const MAX_ACTIVE = 64
let installed = false

/** Every model and sprite here, for the title-screen preloader. */
export function graveFxAssets(): string[] {
  return [GRAVE_SPIKES_MODEL, GRAVE_SKULL_MODEL, GRAVE_TOMB_MODEL, SOUL, SIGIL]
}

export function clearGraveFx() {
  while (active.length) remove(active.length - 1)
}

function remove(i: number) {
  const f = active[i]
  for (const part of f.parts) engine.removeEntity(part)
  engine.removeEntity(f.root)
  active.splice(i, 1)
}

export function begin(at: Vector3, life: number, follow?: Fx['follow']): Fx | undefined {
  if (isHeadless()) return undefined
  if (!installed) {
    installed = true
    engine.addSystem(tick)
  }
  if (active.length >= MAX_ACTIVE) {
    // Whatever is nearest its end goes first; a buff riding a hero outlives the crowd.
    let drop = 0
    let least = Infinity
    active.forEach((f, i) => {
      const left = f.follow ? Infinity : f.life - f.age
      if (left < least) { least = left; drop = i }
    })
    remove(drop)
  }
  const root = engine.addEntity()
  Transform.create(root, { position: Vector3.clone(at) })
  const f: Fx = { root, parts: [], age: 0, life, follow, step: () => {} }
  active.push(f)
  return f
}

function tick(dt: number) {
  if (!Number.isFinite(dt) || dt <= 0) return
  for (let i = active.length - 1; i >= 0; i--) {
    const f = active[i]
    f.age += dt
    const at = f.follow?.()
    if (f.age >= f.life || (f.follow && !at)) {
      remove(i)
      continue
    }
    if (at) Transform.getMutable(f.root).position = Vector3.clone(at)
    f.step(f.age / f.life, dt)
  }
}

// --- parts ---------------------------------------------------------------------------------

export function model(f: Fx, src: string): Entity {
  const e = engine.addEntity()
  f.parts.push(e)
  Transform.create(e, { parent: f.root, scale: Vector3.Zero() })
  GltfContainer.create(e, { src, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
  return e
}

/** A textured plane that glows with its own picture; `mode` turns it to the camera. */
export function sprite(f: Fx, src: string, mode: BillboardMode | undefined, tint: Color3 = WHITE, glow = 2.2): Entity {
  const e = engine.addEntity()
  f.parts.push(e)
  Transform.create(e, { parent: f.root, scale: Vector3.Zero() })
  MeshRenderer.setPlane(e, UPRIGHT)
  const map = Material.Texture.Common({ src })
  Material.setPbrMaterial(e, {
    texture: map, emissiveTexture: map,
    albedoColor: Color4.create(tint.r, tint.g, tint.b, 1),
    emissiveColor: tint, emissiveIntensity: glow,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false
  })
  if (mode !== undefined) Billboard.create(e, { billboardMode: mode })
  return e
}

/** A sprite lying on the floor. */
export function decal(f: Fx, src: string, tint: Color3 = WHITE, glow = 2.6): Entity {
  const e = sprite(f, src, undefined, tint, glow)
  const t = Transform.getMutable(e)
  t.rotation = FLAT
  t.position = Vector3.create(0, 0.07, 0)
  return e
}

export function setAlpha(e: Entity, tint: Color3, alpha: number) {
  const m = Material.getMutable(e)
  if (m.material?.$case === 'pbr') m.material.pbr.albedoColor = Color4.create(tint.r, tint.g, tint.b, Math.max(0, Math.min(1, alpha)))
}

/** A glowing bar, laid between two points with `stretch`. */
export function beam(f: Fx, color: Color3, glow = 2.6): Entity {
  const e = engine.addEntity()
  f.parts.push(e)
  Transform.create(e, { parent: f.root, scale: Vector3.Zero() })
  MeshRenderer.setBox(e)
  Material.setPbrMaterial(e, { albedoColor: Color4.create(color.r, color.g, color.b, 1), emissiveColor: color, emissiveIntensity: glow, castShadows: false })
  return e
}

export function stretch(e: Entity, a: Vector3, b: Vector3, width: number) {
  const t = Transform.getMutable(e)
  const d = Vector3.subtract(b, a)
  const w = Math.max(0.001, width)
  t.position = Vector3.scale(Vector3.add(a, b), 0.5)
  t.rotation = Quaternion.fromLookAt(Vector3.Zero(), d)
  t.scale = Vector3.create(w, w, Math.max(0.001, Vector3.length(d)))
}

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
/** Past the mark and back: bone punches out of the floor, it does not slide. */
export const punch = (p: number) => { const q = clamp01(p) - 1; return 1 + 2.4 * q * q * q + 1.4 * q * q }

// --- bone ----------------------------------------------------------------------------------

/**
 * A cluster of bone bursts up out of the floor, stands, and sinks back. `size`
 * is its height in metres (it is about as wide); `lean` tips it along its yaw.
 */
export function graveSpikes(at: Vector3, size: number, yaw = Math.random() * Math.PI * 2, life = 1.15, lean = 0, src = GRAVE_SPIKES_MODEL, tint: Color3 = TEAL) {
  const f = begin(at, life)
  if (!f) return
  const spikes = model(f, src)
  const glow = decal(f, SOFT, tint, 3)
  Transform.getMutable(spikes).rotation = Quaternion.fromEulerDegrees(lean, yaw * DEG, 0)
  f.step = (t) => {
    const up = punch(f.age / 0.16)
    const down = clamp01((f.life - f.age) / 0.3)
    const tr = Transform.getMutable(spikes)
    tr.scale = Vector3.create(size * (0.7 + 0.3 * up) * down, size * up * down, size * (0.7 + 0.3 * up) * down)
    const g = Transform.getMutable(glow)
    const spread = size * (1.6 + 1.2 * t)
    g.scale = Vector3.create(spread, spread, 1)
    setAlpha(glow, tint, 0.85 * (1 - t))
  }
}

/** A ring of bone closing over a circle: the cage of a Bone Prison. */
export function graveCage(at: Vector3, radius: number, life: number) {
  const f = begin(at, life)
  if (!f) return
  const count = 9
  const bars: Entity[] = []
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2
    const bar = model(f, GRAVE_SPIKES_MODEL)
    const tr = Transform.getMutable(bar)
    tr.position = Vector3.create(Math.sin(a) * radius * 0.9, -0.05, Math.cos(a) * radius * 0.9)
    // Each cluster faces the middle and leans in over it.
    tr.rotation = Quaternion.fromEulerDegrees(24, a * DEG + 180, 0)
    bars.push(bar)
  }
  const width = radius * 0.5
  const height = radius * 0.95
  f.step = () => {
    const down = clamp01((f.life - f.age) / 0.35)
    bars.forEach((bar, i) => {
      const up = punch((f.age - i * 0.025) / 0.2)
      Transform.getMutable(bar).scale = Vector3.create(width * down, height * up * down, width * down)
    })
  }
}

// --- souls ---------------------------------------------------------------------------------

type SoulPath = 'rise' | 'inward' | 'burst'

/**
 * Souls leaving the ground: rising where they stand, drawn into the middle, or
 * thrown outward. `size` is a soul's width in metres; it is twice as tall.
 */
export function graveSouls(at: Vector3, radius: number, count: number, path: SoulPath, life = 1.2, size = 0.5) {
  const f = begin(at, life)
  if (!f) return
  const souls: { e: Entity; a: number; r: number; delay: number; lift: number }[] = []
  for (let i = 0; i < count; i++) {
    souls.push({
      e: sprite(f, SOUL, BillboardMode.BM_Y),
      a: (i / count) * Math.PI * 2 + Math.random() * 0.7,
      r: path === 'rise' ? radius * Math.sqrt(Math.random()) : radius * (0.75 + 0.25 * Math.random()),
      delay: Math.random() * 0.3,
      lift: 0.75 + Math.random() * 0.5
    })
  }
  f.step = (t) => {
    for (const s of souls) {
      const p = clamp01((t - s.delay) / (1 - s.delay))
      let r = s.r
      let a = s.a
      let y = 0.35 + p * 2.3 * s.lift
      if (path === 'inward') {
        r = s.r * (1 - p * p)
        a = s.a + p * 2.6
        y = 0.45 + p * 1.7 * s.lift
      } else if (path === 'burst') {
        r = s.r * Math.sqrt(p)
        y = 0.6 + Math.sin(p * Math.PI) * 0.9 * s.lift
      }
      const k = size * Math.pow(Math.sin(p * Math.PI), 0.6)
      const tr = Transform.getMutable(s.e)
      tr.position = Vector3.create(Math.sin(a) * r, y, Math.cos(a) * r)
      tr.scale = Vector3.create(k, k * 2, 1)
    }
  }
}

/** Souls torn from a circle and flown to whoever is drinking them. */
export function graveSoulStream(from: Vector3, to: () => Vector3 | undefined, count = 5, life = 0.9) {
  const f = begin(from, life)
  if (!f) return
  const souls: { e: Entity; delay: number; side: number }[] = []
  for (let i = 0; i < count; i++) souls.push({ e: sprite(f, SOUL, BillboardMode.BM_Y), delay: (i / count) * 0.45, side: (Math.random() - 0.5) * 2.4 })
  f.step = (t) => {
    const goal = to()
    for (const s of souls) {
      const tr = Transform.getMutable(s.e)
      if (!goal) {
        tr.scale = Vector3.Zero()
        continue
      }
      const p = clamp01((t - s.delay) / (1 - s.delay))
      const dx = goal.x - from.x
      const dz = goal.z - from.z
      const flat = Math.max(0.01, Math.hypot(dx, dz))
      const bow = Math.sin(p * Math.PI) * s.side
      const k = 0.42 * Math.pow(Math.sin(p * Math.PI), 0.5)
      tr.position = Vector3.create(dx * p + (-dz / flat) * bow, 0.5 + (goal.y + 1.1 - from.y - 0.5) * p + Math.sin(p * Math.PI) * 0.8, dz * p + (dx / flat) * bow)
      tr.scale = Vector3.create(k, k * 2, 1)
    }
  }
}

/** One soul leaping from a body to the next: the Wailing Host's jump. */
export function graveChain(from: Vector3, to: Vector3, delay = 0) {
  const f = begin(from, delay + 0.34)
  if (!f) return
  const soul = sprite(f, SOUL, BillboardMode.BM_Y)
  const core = beam(f, PALE, 3)
  const haze = beam(f, TEAL, 2)
  const d = Vector3.subtract(to, from)
  f.step = () => {
    const p = clamp01((f.age - delay) / 0.2)
    const out = clamp01((f.life - f.age) / 0.14)
    if (f.age < delay) return
    const head = Vector3.scale(d, p)
    const tail = Vector3.scale(d, Math.max(0, p - 0.55))
    const tr = Transform.getMutable(soul)
    tr.position = Vector3.create(head.x, head.y + 0.2, head.z)
    tr.scale = Vector3.create(0.55 * out, 1.1 * out, 1)
    stretch(core, tail, head, 0.035 * out)
    stretch(haze, tail, head, 0.11 * out)
  }
}

// --- the ground ----------------------------------------------------------------------------

/** The summoning circle, burning on the floor and turning. `spin` is degrees a second. */
export function graveSigil(at: Vector3, radius: number, life: number, spin = 24, follow?: () => Vector3 | undefined, src = SIGIL, tint: Color3 = WHITE) {
  const f = begin(at, life, follow)
  if (!f) return
  const sigil = decal(f, src, tint)
  f.step = () => {
    const open = punch(f.age / 0.3)
    const out = clamp01((f.life - f.age) / 0.4)
    const tr = Transform.getMutable(sigil)
    const d = radius * 2 * open
    tr.scale = Vector3.create(d, d, 1)
    tr.rotation = Quaternion.multiply(Quaternion.fromEulerDegrees(0, f.age * spin, 0), FLAT)
    setAlpha(sigil, tint, out * (0.8 + 0.2 * Math.sin(f.age * 9)))
  }
}

/** A ring of light racing out across the floor from a blow. */
export function graveShock(at: Vector3, radius: number, life = 0.5, palette: FxPalette = GRAVE) {
  const f = begin(at, life)
  if (!f) return
  const n = 28
  const outer: Entity[] = []
  const inner: Entity[] = []
  for (let i = 0; i < n; i++) {
    outer.push(beam(f, palette.main, 2.2))
    inner.push(beam(f, palette.pale, 3.2))
  }
  const point = (a: number, r: number, y: number) => Vector3.create(Math.sin(a) * r, y, Math.cos(a) * r)
  f.step = (t) => {
    const r = radius * Math.sqrt(t)
    const w = 1 - t
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const b = ((i + 1) / n) * Math.PI * 2
      stretch(outer[i], point(a, r, 0.1), point(b, r, 0.1), 0.2 * w)
      stretch(inner[i], point(a, r * 0.94, 0.14), point(b, r * 0.94, 0.14), 0.06 * w)
    }
  }
}

// --- the scythe ----------------------------------------------------------------------------

/** Reaping Arc: a crescent of soul-light swept across the front, edge to edge. `tilt` is how far it climbs from one end to the other. */
export function graveSlash(at: Vector3, yaw: number, radius: number, arc: number, palette: FxPalette = GRAVE, souls = true, tilt = 0.3) {
  const f = begin(at, 0.42)
  if (!f) return
  Transform.getMutable(f.root).rotation = Quaternion.fromEulerDegrees(0, yaw * DEG, 0)
  const n = 22
  const half = (arc * Math.PI) / 180
  const edge: Entity[] = []
  const body: Entity[] = []
  const wake: Entity[] = []
  for (let i = 0; i < n; i++) {
    edge.push(beam(f, palette.pale, 3.4))
    body.push(beam(f, palette.main, 2.4))
    wake.push(beam(f, Color3.create(palette.main.r * 0.4, palette.main.g * 0.4, palette.main.b * 0.4), 1.4))
  }
  const point = (a: number, r: number) => Vector3.create(Math.sin(a) * r, 1.05 + Math.sin(a) * tilt, Math.cos(a) * r)
  f.step = (t) => {
    // The blade's head runs the arc in the first two thirds; the light behind it thins out.
    const head = t * 1.6
    for (let i = 0; i < n; i++) {
      const u = i / n
      const behind = head - u
      const lit = behind >= 0 && behind <= 0.8 ? (1 - behind / 0.8) * (1 - t * 0.6) : 0
      const a = -half + u * half * 2
      const b = -half + ((i + 1) / n) * half * 2
      const taper = Math.sin((u + 0.5 / n) * Math.PI)
      stretch(edge[i], point(a, radius), point(b, radius), 0.05 * lit * taper)
      stretch(body[i], point(a, radius * 0.9), point(b, radius * 0.9), 0.24 * lit * taper)
      stretch(wake[i], point(a, radius * 0.72), point(b, radius * 0.72), 0.3 * lit * taper)
    }
  }
  if (souls) graveSouls(Vector3.create(at.x + Math.sin(yaw) * radius * 0.7, at.y, at.z + Math.cos(yaw) * radius * 0.7), radius * 0.6, 3, 'rise', 0.7, 0.34)
}

// --- the tomb ------------------------------------------------------------------------------

/** Tombfall's stone: it drops for `seconds`, stands in the crater, and sinks away. */
export function graveTombFall(at: Vector3, seconds: number, size = 3.6) {
  const f = begin(at, seconds + 1.7)
  if (!f) return
  const tomb = model(f, GRAVE_TOMB_MODEL)
  const shadow = decal(f, SOFT, TEAL, 3)
  const yaw = Math.random() * 360
  f.step = () => {
    const fall = clamp01(f.age / seconds)
    const down = clamp01((f.life - f.age) / 0.4)
    const tr = Transform.getMutable(tomb)
    tr.position = Vector3.create(0, 11 * (1 - fall * fall) - 0.25 - (1 - down) * size, 0)
    tr.rotation = Quaternion.fromEulerDegrees(7, yaw, 4)
    tr.scale = Vector3.create(size, size, size)
    const s = Transform.getMutable(shadow)
    const d = size * (0.6 + 1.2 * fall)
    s.scale = Vector3.create(d, d, 1)
    setAlpha(shadow, TEAL, fall < 1 ? 0.3 + 0.6 * fall : 0.9 * down)
  }
}

/** The tomb lands: the shock, bone thrown up round the crater, the dead let loose. */
export function graveTombImpact(at: Vector3, radius: number) {
  if (isHeadless()) return
  graveShock(at, radius, 0.55)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4
    graveSpikes(Vector3.create(at.x + Math.sin(a) * radius * 0.62, at.y, at.z + Math.cos(a) * radius * 0.62), radius * 0.4, a, 1.3, 26)
  }
  graveSouls(at, radius, 9, 'burst', 1.1, 0.55)
  fxSlam(at, radius)
  fxMagicBurst(Vector3.create(at.x, at.y + 0.5, at.z), GRAVE_TEAL, radius * 0.6)
}

// --- on a hero -----------------------------------------------------------------------------

/**
 * Skulls circling a hero for as long as a pact holds. `follow` gives the
 * hero's feet and ends the effect when it has nothing to give.
 */
export function graveOrbit(at: Vector3, life: number, follow: () => Vector3 | undefined, skulls = 3) {
  const f = begin(at, life, follow)
  if (!f) return
  const heads: Entity[] = []
  for (let i = 0; i < skulls; i++) heads.push(model(f, GRAVE_SKULL_MODEL))
  const wisps: Entity[] = []
  for (let i = 0; i < skulls; i++) wisps.push(sprite(f, SOUL, BillboardMode.BM_Y))
  f.step = () => {
    const k = clamp01(f.age / 0.35) * clamp01((f.life - f.age) / 0.35)
    heads.forEach((head, i) => {
      const q = (i / skulls) * Math.PI * 2 + f.age * 2.1
      const tr = Transform.getMutable(head)
      tr.position = Vector3.create(Math.sin(q) * 0.9, 1.25 + Math.sin(f.age * 2.6 + i * 2) * 0.22, Math.cos(q) * 0.9)
      // Jaw first, the way it travels.
      tr.rotation = Quaternion.fromEulerDegrees(0, Math.atan2(Math.cos(q), -Math.sin(q)) * DEG, 0)
      tr.scale = Vector3.create(0.3 * k, 0.3 * k, 0.3 * k)
      const tail = Transform.getMutable(wisps[i])
      const back = q - 0.45
      tail.position = Vector3.create(Math.sin(back) * 0.9, tr.position.y + 0.12, Math.cos(back) * 0.9)
      tail.scale = Vector3.create(0.3 * k, 0.6 * k, 1)
    })
  }
}

/** The dead standing guard round a hero: tall pale shapes turning slowly about them. */
export function graveShroud(at: Vector3, life: number, follow: () => Vector3 | undefined) {
  const f = begin(at, life, follow)
  if (!f) return
  const count = 5
  const ghosts: Entity[] = []
  for (let i = 0; i < count; i++) {
    const g = sprite(f, SOUL, BillboardMode.BM_Y, PALE, 1.6)
    setAlpha(g, PALE, 0.7)
    ghosts.push(g)
  }
  const floor = decal(f, SOFT, TEAL, 2.4)
  f.step = () => {
    const k = clamp01(f.age / 0.4) * clamp01((f.life - f.age) / 0.4)
    ghosts.forEach((g, i) => {
      const q = (i / count) * Math.PI * 2 - f.age * 0.9
      const tr = Transform.getMutable(g)
      tr.position = Vector3.create(Math.sin(q) * 0.95, 1.15 + Math.sin(f.age * 1.7 + i) * 0.12, Math.cos(q) * 0.95)
      tr.scale = Vector3.create(0.75 * k, 1.9 * k, 1)
    })
    const s = Transform.getMutable(floor)
    const d = 2.6 * k * (0.92 + 0.08 * Math.sin(f.age * 4))
    s.scale = Vector3.create(d, d, 1)
    setAlpha(floor, TEAL, 0.55 * k)
  }
}

// --- the big ones --------------------------------------------------------------------------

/** A pillar of soul-light: a legionary's grave opening (small) or the Demon taking shape (large). */
export function gravePillar(at: Vector3, radius: number, height: number, life = 0.9, palette: FxPalette = GRAVE) {
  const f = begin(at, life)
  if (!f) return
  const n = 10
  const bars: { e: Entity; a: number; speed: number; r: number }[] = []
  for (let i = 0; i < n; i++) {
    bars.push({ e: beam(f, i % 3 ? palette.main : palette.pale, i % 3 ? 2.2 : 3.2), a: (i / n) * Math.PI * 2, speed: 0.7 + Math.random() * 0.6, r: radius * (0.35 + 0.65 * Math.random()) })
  }
  f.step = (t) => {
    for (const bar of bars) {
      const p = clamp01(t * bar.speed * 1.5)
      const x = Math.sin(bar.a + t * 3) * bar.r * (1 - p * 0.4)
      const z = Math.cos(bar.a + t * 3) * bar.r * (1 - p * 0.4)
      const top = height * p
      stretch(bar.e, Vector3.create(x, Math.max(0.05, top - height * 0.45), z), Vector3.create(x, top + 0.05, z), 0.07 * radius * (1 - t))
    }
  }
}

/**
 * Requiem's field for as long as it tolls: the great sigil, a ring of tombs
 * risen at its edge, the dead wheeling round it and a storm hanging overhead.
 */
export function graveRequiem(at: Vector3, radius: number, life: number) {
  const f = begin(at, life)
  if (!f) return
  graveSigil(at, radius, life, 14)
  const tombs: Entity[] = []
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    const tomb = model(f, GRAVE_TOMB_MODEL)
    const tr = Transform.getMutable(tomb)
    tr.position = Vector3.create(Math.sin(a) * radius * 0.92, 0, Math.cos(a) * radius * 0.92)
    tr.rotation = Quaternion.fromEulerDegrees(-6, a * DEG + 180, i % 2 ? 5 : -5)
    tombs.push(tomb)
  }
  const dead: Entity[] = []
  for (let i = 0; i < 10; i++) dead.push(sprite(f, SOUL, BillboardMode.BM_Y))
  const clouds: Entity[] = []
  for (let i = 0; i < 12; i++) {
    const c = engine.addEntity()
    f.parts.push(c)
    Transform.create(c, { parent: f.root, scale: Vector3.Zero() })
    MeshRenderer.setSphere(c)
    Material.setPbrMaterial(c, {
      albedoColor: Color4.create(0.05, 0.13, 0.13, 0.6), emissiveColor: Color3.create(0.04, 0.3, 0.27), emissiveIntensity: 0.6, roughness: 1,
      transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false
    })
    clouds.push(c)
  }
  f.step = () => {
    const k = clamp01((f.life - f.age) / 0.5)
    tombs.forEach((tomb, i) => {
      const up = punch((f.age - i * 0.06) / 0.4)
      const tr = Transform.getMutable(tomb)
      tr.scale = Vector3.create(2.3 * k, 2.3 * up * k, 2.3 * k)
    })
    dead.forEach((soul, i) => {
      const q = (i / dead.length) * Math.PI * 2 + f.age * (0.9 + (i % 3) * 0.15)
      const r = radius * (0.45 + 0.4 * ((i * 7) % 5) / 4)
      const tr = Transform.getMutable(soul)
      tr.position = Vector3.create(Math.sin(q) * r, 1 + (i % 4) * 0.55 + Math.sin(f.age * 2 + i) * 0.25, Math.cos(q) * r)
      const s = 0.7 * k * clamp01(f.age / 0.5)
      tr.scale = Vector3.create(s, s * 2, 1)
    })
    clouds.forEach((cloud, i) => {
      const q = (i / clouds.length) * Math.PI * 2 + f.age * 0.08
      const r = radius * (i % 2 ? 0.8 : 1.05)
      const tr = Transform.getMutable(cloud)
      tr.position = Vector3.create(Math.sin(q) * r, 4.4 + (i % 3) * 0.3 + Math.sin(f.age * 1.3 + i) * 0.1, Math.cos(q) * r)
      const grow = clamp01(f.age / 0.6) * k
      tr.scale = Vector3.create(3 * grow, (0.7 + (i % 3) * 0.2) * grow, 2 * grow)
    })
  }
}

/** One toll of Requiem: bone through the floor at random and the dead rising; the first lands like a tomb. */
export function graveRequiemPulse(at: Vector3, radius: number, opening: boolean) {
  if (isHeadless()) return
  if (opening) {
    graveShock(at, radius, 0.7)
    graveSouls(at, radius, 12, 'burst', 1.3, 0.6)
    fxSlam(at, radius * 0.7)
    fxMagicBurst(Vector3.create(at.x, at.y + 0.6, at.z), GRAVE_TEAL, radius * 0.5)
  } else {
    graveShock(at, radius, 0.45)
    graveSouls(at, radius * 0.85, 5, 'rise', 1, 0.5)
  }
  for (let i = 0; i < (opening ? 6 : 3); i++) {
    const a = Math.random() * Math.PI * 2
    const r = radius * 0.85 * Math.sqrt(Math.random())
    graveSpikes(Vector3.create(at.x + Math.sin(a) * r, at.y, at.z + Math.cos(a) * r), 1.5 + Math.random() * 0.8, a, 0.85)
  }
}
