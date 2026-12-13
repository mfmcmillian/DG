// Skill visuals the Vanguard, Berserker, Scout and Striker share: each class's
// own sigil and light, and the models their skills put in the world (a planted
// banner, shields turning round a hero, rock and crystal through the floor, a
// wolf answering the call). Built on the Gravecaller's effect engine
// (src/graveFx.ts), so the same rules hold: visual only, bounded, no colliders.
//
// Models are Meshy's (tools/generate-meshy.mjs, fitted one metre tall by
// tools/fit-meshy.mjs); the sigils are generated line art, white on alpha, and
// take their colour here.

import { BillboardMode, engine, Entity, Transform } from '@dcl/sdk/ecs'
import { Color3, Quaternion, Vector3 } from '@dcl/sdk/math'
import { beam, begin, clamp01, decal, FxPalette, gravePillar, graveShock, graveSigil, graveSlash, graveSpikes, model, punch, setAlpha, sprite, stretch } from './graveFx'

export const CLASS_SHIELD_MODEL = 'models/fx/class/aegis_shield.glb'
export const CLASS_BANNER_MODEL = 'models/fx/class/war_banner.glb'
export const CLASS_ROCKS_MODEL = 'models/fx/class/rock_shards.glb'
export const CLASS_WOLF_MODEL = 'models/fx/class/wolf_spirit.glb'
export const CLASS_CRYSTAL_MODEL = 'models/fx/class/crystal_cluster.glb'
const SOFT = 'images/fx/soft_spot.png'
const DEG = 180 / Math.PI

/** The classes drawn here; the Gravecaller has its own file. */
export type FxClass = 'blade' | 'heavy' | 'bow' | 'magic'

export const GOLD: FxPalette = { main: Color3.create(1, 0.72, 0.22), pale: Color3.create(1, 0.95, 0.75) }
export const CRIMSON: FxPalette = { main: Color3.create(1, 0.24, 0.1), pale: Color3.create(1, 0.75, 0.5) }
export const GREEN: FxPalette = { main: Color3.create(0.4, 0.95, 0.35), pale: Color3.create(0.88, 1, 0.8) }
export const VIOLET: FxPalette = { main: Color3.create(0.62, 0.4, 1), pale: Color3.create(0.9, 0.85, 1) }
export const FROST: FxPalette = { main: Color3.create(0.35, 0.75, 1), pale: Color3.create(0.88, 0.97, 1) }
export const FIRE: FxPalette = { main: Color3.create(1, 0.45, 0.1), pale: Color3.create(1, 0.9, 0.55) }
export const STEEL: FxPalette = { main: Color3.create(0.4, 0.78, 1), pale: Color3.create(0.9, 0.97, 1) }
export const HEAL: FxPalette = { main: Color3.create(0.3, 1, 0.45), pale: Color3.create(0.85, 1, 0.88) }
export const WIND: FxPalette = { main: Color3.create(0.3, 0.85, 1), pale: Color3.create(0.9, 1, 1) }

/** A palette from one colour: the colour itself, and the same pushed most of the way to white. */
export function paletteOf(r: number, g: number, b: number): FxPalette {
  return { main: Color3.create(r, g, b), pale: Color3.create(r + (1 - r) * 0.75, g + (1 - g) * 0.75, b + (1 - b) * 0.75) }
}

const PALETTE: Record<FxClass, FxPalette> = { blade: GOLD, heavy: CRIMSON, bow: GREEN, magic: VIOLET }
const SIGIL: Record<FxClass, string> = {
  blade: 'images/fx/sigil_vanguard.png',
  heavy: 'images/fx/sigil_berserker.png',
  bow: 'images/fx/sigil_scout.png',
  magic: 'images/fx/sigil_striker.png'
}

export function isFxClass(cls: string): cls is FxClass {
  return cls === 'blade' || cls === 'heavy' || cls === 'bow' || cls === 'magic'
}

export function classPalette(cls: FxClass): FxPalette {
  return PALETTE[cls]
}

/** What one class's skills draw with, for the preloader. */
export function classFxAssets(cls: FxClass): string[] {
  const models = cls === 'blade' ? [CLASS_SHIELD_MODEL, CLASS_BANNER_MODEL, CLASS_ROCKS_MODEL]
    : cls === 'heavy' ? [CLASS_BANNER_MODEL, CLASS_ROCKS_MODEL]
      : cls === 'bow' ? [CLASS_WOLF_MODEL]
        : [CLASS_ROCKS_MODEL, CLASS_CRYSTAL_MODEL]
  return [SIGIL[cls], ...models]
}

// --- light ---------------------------------------------------------------------------------

/** The class's sigil burning on the floor and turning; `follow` keeps it under a hero. */
export function classSigil(cls: FxClass, at: Vector3, radius: number, life: number, spin = 30, follow?: () => Vector3 | undefined, palette = PALETTE[cls]) {
  graveSigil(at, radius, life, spin, follow, SIGIL[cls], palette.main)
}

/** A ring of light racing out across the floor. */
export function classShock(at: Vector3, radius: number, palette: FxPalette, life = 0.5) {
  graveShock(at, radius, life, palette)
}

/** Light climbing off the floor round a hero. */
export function classPillar(at: Vector3, palette: FxPalette, radius = 0.6, height = 2.8, life = 0.8) {
  gravePillar(at, radius, height, life, palette)
}

/** A layered crescent across the front; `arc` is the half-angle in degrees, so 180 is a full turn. `tilt` is its climb from end to end. */
export function classSlash(at: Vector3, yaw: number, radius: number, arc: number, palette: FxPalette, tilt = 0.3) {
  graveSlash(at, yaw, radius, arc, palette, false, tilt)
}

/** A blow going off: streaks of light thrown out from a point and the flash behind them. `at` is the middle of it, not the floor. */
export function classBurst(at: Vector3, radius: number, palette: FxPalette, life = 0.4) {
  const f = begin(at, life)
  if (!f) return
  const n = 10
  const turn = Math.random() * Math.PI * 2
  const rays: { core: Entity; body: Entity; dir: Vector3; reach: number }[] = []
  for (let i = 0; i < n; i++) {
    const a = turn + (i / n) * Math.PI * 2
    const lift = (Math.random() - 0.3) * 0.8
    const flat = Math.sqrt(1 - lift * lift)
    rays.push({
      core: beam(f, palette.pale, 3.4), body: beam(f, palette.main, 2.2),
      dir: Vector3.create(Math.sin(a) * flat, lift, Math.cos(a) * flat), reach: radius * (0.7 + 0.3 * Math.random())
    })
  }
  const flash = sprite(f, SOFT, BillboardMode.BM_ALL, palette.main, 3)
  const k = Math.min(1.8, 0.5 + radius * 0.45)
  f.step = (t) => {
    // Each streak leaves the middle whole, then its tail catches its head up.
    const head = Math.sqrt(t)
    const tail = head * t
    const w = 1 - t
    for (const ray of rays) {
      const a = Vector3.scale(ray.dir, ray.reach * tail)
      const b = Vector3.scale(ray.dir, ray.reach * head)
      stretch(ray.core, a, b, 0.03 * k * w)
      stretch(ray.body, a, b, 0.1 * k * w)
    }
    const d = radius * (0.8 + 1.2 * t)
    Transform.getMutable(flash).scale = Vector3.create(d, d, 1)
    setAlpha(flash, palette.main, 0.9 * w)
  }
}

/** A thrust: a spear of light run out along `yaw` at chest height, `length` metres. */
export function classLance(at: Vector3, yaw: number, length: number, palette: FxPalette, life = 0.3) {
  const f = begin(at, life)
  if (!f) return
  Transform.getMutable(f.root).rotation = Quaternion.fromEulerDegrees(0, yaw * DEG, 0)
  const core = beam(f, palette.pale, 3.4)
  const body = beam(f, palette.main, 2.4)
  const sides = [beam(f, palette.main, 1.8), beam(f, palette.main, 1.8)]
  f.step = (t) => {
    const head = length * Math.sqrt(t)
    const tail = head * t
    const w = 1 - t
    stretch(core, Vector3.create(0, 1, tail), Vector3.create(0, 1, head + 0.3), 0.05 * w)
    stretch(body, Vector3.create(0, 1, tail), Vector3.create(0, 1, head), 0.18 * w)
    sides.forEach((side, i) => {
      const x = i ? 0.22 : -0.22
      stretch(side, Vector3.create(x, 1, tail), Vector3.create(x * 0.3, 1, tail + (head - tail) * 0.8 + 0.01), 0.05 * w)
    })
  }
}

// --- stone ---------------------------------------------------------------------------------

/** One cluster through the floor, tipped the way `yaw` runs. */
export function classRock(at: Vector3, size: number, yaw: number, palette: FxPalette, life = 1.1, crystal = false) {
  graveSpikes(at, size, yaw, life, 14, crystal ? CLASS_CRYSTAL_MODEL : CLASS_ROCKS_MODEL, palette.main)
}

/**
 * A ring of rock (or crystal) thrown up round a blow, every cluster leaning out
 * from the middle. `size` is a cluster's height in metres.
 */
export function classEruption(at: Vector3, radius: number, count: number, size: number, palette: FxPalette, life = 1.3, crystal = false) {
  const f = begin(at, life)
  if (!f) return
  const turn = Math.random() * Math.PI * 2
  const stones: Entity[] = []
  for (let i = 0; i < count; i++) {
    const a = turn + (i / count) * Math.PI * 2
    const stone = model(f, crystal ? CLASS_CRYSTAL_MODEL : CLASS_ROCKS_MODEL)
    const tr = Transform.getMutable(stone)
    tr.position = Vector3.create(Math.sin(a) * radius, -0.05, Math.cos(a) * radius)
    tr.rotation = Quaternion.fromEulerDegrees(crystal ? 12 : 24, a * DEG, 0)
    stones.push(stone)
  }
  const glow = decal(f, SOFT, palette.main, 3)
  // The rock model is a row nearly twice as wide as it is tall; a crystal is a spire.
  const wide = crystal ? 1 : 0.62
  f.step = (t) => {
    const down = clamp01((f.life - f.age) / 0.3)
    stones.forEach((stone, i) => {
      const up = punch((f.age - i * 0.02) / 0.16)
      const k = size * (i % 2 ? 0.8 : 1)
      Transform.getMutable(stone).scale = Vector3.create(k * wide * down, k * up * down, k * wide * down)
    })
    const g = Transform.getMutable(glow)
    const spread = radius * (2 + 1.2 * t)
    g.scale = Vector3.create(spread, spread, 1)
    setAlpha(glow, palette.main, 0.8 * (1 - t))
  }
}

// --- standards and shields -----------------------------------------------------------------

/** A war banner driven into the floor where a cry went up: it lands, stands swaying, and sinks. */
export function classBanner(at: Vector3, palette: FxPalette, height = 3.4, life = 3) {
  const f = begin(at, life)
  if (!f) return
  // Cloth is thin: turn it to whoever is watching so it never stands edge-on.
  const eye = Transform.getOrNull(engine.CameraEntity)?.position
  const yaw = eye ? Math.atan2(eye.x - at.x, eye.z - at.z) * DEG : 0
  const cloth = model(f, CLASS_BANNER_MODEL)
  const pole = beam(f, palette.pale, 1.2)
  const glow = decal(f, SOFT, palette.main, 3)
  const hang = height * 0.62
  f.step = (t) => {
    const land = clamp01(f.age / 0.16)
    const down = clamp01((f.life - f.age) / 0.35)
    const lift = (1 - land * land) * 6 - (1 - down) * height
    Transform.getMutable(f.root).rotation = Quaternion.fromEulerDegrees(0, yaw + Math.sin(f.age * 1.3) * 14, 0)
    const tr = Transform.getMutable(cloth)
    tr.position = Vector3.create(0, lift + height - hang, 0.05)
    tr.rotation = Quaternion.fromEulerDegrees(Math.sin(f.age * 2.6) * 4, 0, Math.sin(f.age * 2.1) * 2.5)
    tr.scale = Vector3.create(hang, hang, hang)
    stretch(pole, Vector3.create(0, lift, 0), Vector3.create(0, lift + height + 0.15, 0), 0.07)
    const g = Transform.getMutable(glow)
    const spread = 2.2 + 1.4 * Math.min(1, t * 4)
    g.scale = Vector3.create(spread, spread, 1)
    setAlpha(glow, palette.main, 0.7 * land * down)
  }
}

/** Shields turning round a hero, faces outward, for as long as a ward holds. */
export function classShields(at: Vector3, life: number, follow: () => Vector3 | undefined, count = 3) {
  orbit(at, life, follow, CLASS_SHIELD_MODEL, count, 0.85, GOLD.main, false)
}

/** Axes wheeling round a hero, end over end, for as long as a rage holds. `src` is the axe. */
export function classAxes(at: Vector3, life: number, follow: () => Vector3 | undefined, src: string, count = 2) {
  orbit(at, life, follow, src, count, 0.6, CRIMSON.main, true)
}

function orbit(at: Vector3, life: number, follow: () => Vector3 | undefined, src: string, count: number, size: number, tint: Color3, tumble: boolean) {
  const f = begin(at, life, follow)
  if (!f) return
  const shields: Entity[] = []
  for (let i = 0; i < count; i++) shields.push(model(f, src))
  const floor = decal(f, SOFT, tint, 2.4)
  f.step = () => {
    const k = punch(f.age / 0.3) * clamp01((f.life - f.age) / 0.35)
    shields.forEach((shield, i) => {
      const q = (i / count) * Math.PI * 2 + f.age * (tumble ? 2.4 : 1.5)
      const tr = Transform.getMutable(shield)
      tr.position = Vector3.create(Math.sin(q) * 1.05, (tumble ? 1.15 : 0.75) + Math.sin(f.age * 2.2 + i * 2) * 0.08, Math.cos(q) * 1.05)
      tr.rotation = tumble ? Quaternion.fromEulerDegrees(f.age * 420 + i * 120, q * DEG + 90, 0) : Quaternion.fromEulerDegrees(-6, q * DEG, 0)
      tr.scale = Vector3.create(size * k, size * k, size * k)
    })
    const s = Transform.getMutable(floor)
    const d = 2.8 * Math.min(1, k) * (0.94 + 0.06 * Math.sin(f.age * 4))
    s.scale = Vector3.create(d, d, 1)
    setAlpha(floor, tint, 0.5 * Math.min(1, k))
  }
}

// --- the pack ------------------------------------------------------------------------------

/** A spirit wolf rises beside a hero, howls, and is gone. */
export function classWolf(at: Vector3, follow?: () => Vector3 | undefined, life = 2.4, size = 1.7) {
  const f = begin(at, life, follow)
  if (!f) return
  const wolf = model(f, CLASS_WOLF_MODEL)
  const glow = decal(f, SOFT, GREEN.main, 3)
  const side = Math.random() * Math.PI * 2
  const x = Math.sin(side) * 1.1
  const z = Math.cos(side) * 1.1
  Transform.getMutable(glow).position = Vector3.create(x, 0.07, z)
  f.step = (t) => {
    const up = punch(f.age / 0.3)
    const down = clamp01((f.life - f.age) / 0.4)
    const tr = Transform.getMutable(wolf)
    tr.position = Vector3.create(x, 0, z)
    // Back to the hero, muzzle to the sky.
    tr.rotation = Quaternion.fromEulerDegrees(0, side * DEG, 0)
    tr.scale = Vector3.create(size * down, size * up * down, size * down)
    const g = Transform.getMutable(glow)
    const spread = 1.6 + 1.2 * t
    g.scale = Vector3.create(spread, spread, 1)
    setAlpha(glow, GREEN.main, 0.75 * down)
  }
}
