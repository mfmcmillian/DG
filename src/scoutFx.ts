import { engine, Entity, GltfContainer, Material, MeshRenderer, Transform } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { isHeadless } from './multiplayer'
import { fxMagicBurst } from './combatFx'
import { classBurst, classShock, paletteOf } from './classFx'

// Visuals only: bounded, no colliders, damage, or camera motion.
export const SCOUT_BOW_MODEL = 'models/native/weapons/bw-longbow-06.glb'
const ARROW_MODEL = 'models/roaming/projectiles/arrow.glb'
const VOLLEYS = new Set(['arrow_rain', 'pinning_volley', 'starfall_volley', 'skybreaker'])
type Arrow = { entity: Entity; trail: Entity; from: Vector3; to: Vector3; delay: number; size: number; hit: boolean }
type Fx = { root: Entity; parts: Entity[]; arrows: Arrow[]; at: Vector3; id: string; age: number; life: number; radius: number; tick: number; follow?: () => Vector3 | undefined }
const active: Fx[] = []
let installed = false
export function scoutColor(id: string): Color4 {
  if (id === 'starfall_volley') return Color4.create(.7, .5, 1, 1)
  if (id === 'explosive_arrow' || id === 'siege_arrow') return Color4.create(1, .65, .16, 1)
  if (id === 'deadeye' || id === 'horizon_piercer' || id === 'skybreaker') return Color4.create(.8, .95, 1, 1)
  if (id === 'scatterburst' || id === 'sheltering_wind') return Color4.create(.3, .85, 1, 1)
  return Color4.create(.3, 1, .65, 1)
}
function remove(i: number) {
  const f = active[i]
  for (const part of f.parts) engine.removeEntity(part)
  engine.removeEntity(f.root)
  active.splice(i, 1)
}
export function clearScoutFx() { while (active.length) remove(active.length - 1) }
function model(parent: Entity, src: string): Entity {
  const e = engine.addEntity()
  Transform.create(e, { parent, scale: Vector3.Zero() })
  GltfContainer.create(e, { src, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
  return e
}
function light(parent: Entity, color: Color4): Entity {
  const e = engine.addEntity()
  Transform.create(e, { parent, scale: Vector3.Zero() })
  MeshRenderer.setBox(e)
  Material.setPbrMaterial(e, { albedoColor: color, emissiveColor: Color3.create(color.r, color.g, color.b), emissiveIntensity: 1.6, castShadows: false })
  return e
}
function segment(entity: Entity, a: Vector3, b: Vector3, width: number) {
  const tr = Transform.getMutable(entity)
  tr.position = Vector3.scale(Vector3.add(a, b), .5)
  tr.rotation = Quaternion.fromLookAt(a, b)
  tr.scale = Vector3.create(Math.max(.001, width), Math.max(.001, width), Math.max(.001, Vector3.distance(a, b)))
}
export function scoutFx(id: string, at: Vector3, radius = 1, life = .65, tick = 0, follow?: () => Vector3 | undefined) {
  if (isHeadless()) return
  if (id !== 'skybow' && !VOLLEYS.has(id)) {
    // An arrow skill landing, in its own colour: the streaks of the hit and, for the ones that explode, the blast ring.
    const shade = scoutColor(id), palette = paletteOf(shade.r, shade.g, shade.b)
    const blast = id === 'explosive_arrow' || id === 'siege_arrow'
    classBurst(at, Math.max(.6, radius * (blast ? 1.2 : 1.6)), palette, life)
    if (blast) classShock(Vector3.create(at.x, at.y - 1, at.z), radius, palette, .45)
    return
  }
  if (!installed) { installed = true; engine.addSystem(update) }
  if (active.length >= 20) remove(0)
  // Each volley uses at most 12 shared arrow models; cap simultaneous volleys independently.
  if (VOLLEYS.has(id)) {
    const volleys = active.filter(f => VOLLEYS.has(f.id))
    if (volleys.length >= 6) remove(active.indexOf(volleys[0]))
  }
  const root = engine.addEntity()
  Transform.create(root, { position: Vector3.clone(at) })
  const c = scoutColor(id), parts: Entity[] = [], arrows: Arrow[] = []
  if (id === 'skybow') {
    parts.push(model(root, SCOUT_BOW_MODEL))
    for (let i = 0; i < 3; i++) parts.push(model(root, ARROW_MODEL))
  } else {
    const pins = id === 'pinning_volley', star = id === 'starfall_volley', sky = id === 'skybreaker'
    const count = sky ? 9 : pins ? 10 : 12
    for (let i = 0; i < count; i++) {
      const angle = i / count * Math.PI * 2 + tick * .65
      const reach = pins ? radius * .78 : radius * Math.sqrt((i + .5) / count) * .9
      const to = Vector3.create(Math.sin(angle) * reach, .12, Math.cos(angle) * reach)
      const from = Vector3.create(to.x - (star ? 1.8 : sky ? to.x * .8 : .65), sky ? 4.8 : 3.8, to.z - (star ? .8 : 0))
      if (sky && i === 0) { to.x = to.z = from.x = from.z = 0 }
      const entity = model(root, ARROW_MODEL), trail = light(root, c)
      parts.push(entity, trail)
      arrows.push({ entity, trail, from, to, delay: pins ? 0 : (i % 4) * .035, size: sky && i === 0 ? 2.2 : pins ? 1.25 : star ? 1.15 : 1, hit: false })
    }
  }
  active.push({ root, parts, arrows, at: Vector3.clone(at), id, age: 0, life, radius, tick, follow })
}
function update(dt: number) {
  if (!Number.isFinite(dt) || dt <= 0) return
  for (let k = active.length - 1; k >= 0; k--) {
    const f = active[k]
    if (f.follow) {
      const at = f.follow()
      if (!at) { remove(k); continue }
      Transform.getMutable(f.root).position = Vector3.clone(at)
    }
    f.age += dt
    if (f.age >= f.life) { remove(k); continue }
    const t = f.age / f.life, fade = Math.min(1, (1 - t) * 5)
    if (f.id === 'skybow') {
      const scale = 1.5 * Math.min(1, f.age * 6, (f.life - f.age) * 4)
      const bow = Transform.getMutable(f.parts[0])
      bow.position = Vector3.create(0, 3.4, 0)
      bow.rotation = Quaternion.fromEulerDegrees(90, 20, 0)
      bow.scale = Vector3.create(scale, scale, scale)
      for (let i = 1; i < f.parts.length; i++) {
        const tr = Transform.getMutable(f.parts[i]), q = (i - 1) / 3 * Math.PI * 2 + f.age * .65
        tr.position = Vector3.create(Math.sin(q) * .85, 3.1 + Math.sin(f.age * 4 + i) * .12, Math.cos(q) * .85)
        tr.rotation = Quaternion.fromEulerDegrees(90, 0, 0)
        tr.scale = Vector3.create(scale * .7, scale * .7, scale * .7)
      }
      continue
    }
    if (f.arrows.length) {
      for (let i = 0; i < f.arrows.length; i++) {
        const a = f.arrows[i], tr = Transform.getMutable(a.entity)
        const phase = Math.max(0, Math.min(1, (f.age - a.delay) / .26))
        const pos = Vector3.lerp(a.from, a.to, phase * phase)
        tr.position = pos
        tr.rotation = Quaternion.fromLookAt(a.from, a.to)
        const size = a.size * fade * (f.age >= a.delay ? 1 : 0)
        tr.scale = Vector3.create(size, size, size)
        const direction = Vector3.normalize(Vector3.subtract(a.to, a.from))
        segment(a.trail, pos, Vector3.subtract(pos, Vector3.scale(direction, phase < 1 ? a.size * .7 : .001)), phase < 1 ? .025 * fade : .001)
        if (phase >= 1 && !a.hit) {
          a.hit = true
          // A few impacts per volley keep busy parties readable and particle counts bounded.
          if (i % 3 === 0) fxMagicBurst(Vector3.add(f.at, a.to), scoutColor(f.id), f.id === 'skybreaker' && i === 0 ? .75 : .2)
        }
        if (phase >= 1 && f.id !== 'pinning_volley') {
          tr.scale = Vector3.scale(tr.scale, Math.max(0, 1 - (f.age - a.delay - .26) / .16))
        }
      }
    }
  }
}
