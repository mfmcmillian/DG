import { PVP_BASES, PVP_COVER } from './shared/pvpMap'
// Match-scoped presentation of authoritative objectives, camps and chests.
import { Animator, Billboard, BillboardMode, Material, MaterialTransparencyMode, MeshCollider, MeshRenderer, ColliderLayer, engine, Entity, GltfContainer, InputAction, pointerEventsSystem, TextShape, Transform } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { BattleObject } from './shared/pvpBattle'
import { COURTYARD } from './courtyard'
const terrain: Entity[] = []
const views = new Map<string, { body: Entity; label: Entity; motion: string; ring?: Entity; target?: { x: number; z: number; yaw: number } }>()
export function clearBattleView() {
  for (const view of views.values()) { engine.removeEntity(view.label); engine.removeEntity(view.body); if (view.ring !== undefined) engine.removeEntity(view.ring) }
  views.clear()
  for (const entity of terrain) engine.removeEntity(entity)
  terrain.length = 0
  if (guideCrest !== undefined) engine.removeEntity(guideCrest)
  if (guideLabel !== undefined) engine.removeEntity(guideLabel)
  guideCrest = undefined; guideLabel = undefined; lastFrame = -1; guideAge = 0
}
export function renderBattleObjects(objects: BattleObject[], clock: number, claim: (id: string) => void, myTeam: number, player?: { x: number; z: number }) {
  if (!terrain.length && objects.length) buildBattleCover()
  for (const o of objects) {
    let view = views.get(o.id)
    if (!view) {
      const body = engine.addEntity(), label = engine.addEntity()
      const src = o.kind === 'monster' ? 'models/enemies/crypt/dk-skeleton.gltf'
        : o.kind === 'chest' ? 'models/kits/forge/forge_chest.gltf' : 'models/kits/pit/pit_obelisk_glow.gltf'
      const scale = o.kind === 'core' ? 0.45 : o.kind === 'outer' ? 0.32 : 1
      Transform.create(body, { position: Vector3.create(o.x, COURTYARD.characterFloorY, o.z), scale: Vector3.create(scale, scale, scale) })
      GltfContainer.create(body, { src, visibleMeshesCollisionMask: o.kind === 'chest' ? ColliderLayer.CL_POINTER : 0, invisibleMeshesCollisionMask: 0 })
      Transform.create(label, { position: Vector3.create(o.x, COURTYARD.characterFloorY + (o.kind === 'monster' ? 2.4 : o.kind === 'core' ? 4.7 : 3.5), o.z) })
      Billboard.create(label, { billboardMode: BillboardMode.BM_ALL })
      TextShape.create(label, { text: '', fontSize: 2, textColor: o.team === 1 ? Color4.create(0.3, 0.7, 1, 1) : o.team === 2 ? Color4.create(1, 0.3, 0.2, 1) : Color4.create(1, 0.85, 0.2, 1), outlineWidth: 0.1 })
      if (o.kind === 'monster') Animator.create(body, { states: ['combat_idle', 'A_MOD_BL_Walk_F_Masc', 'attack_light', 'death'].map(clip => ({ clip, playing: clip === 'combat_idle', loop: clip !== 'death' })) })
      if (o.kind === 'chest') pointerEventsSystem.onPointerDown({ entity: body, opts: { button: InputAction.IA_POINTER, hoverText: 'Open boost chest', maxDistance: 3 } }, () => claim(o.id))
      let ring: Entity | undefined
      if (o.kind === 'outer' || o.kind === 'core') {
        ring = engine.addEntity()
        Transform.create(ring, { position: Vector3.create(o.x, COURTYARD.characterFloorY + 0.08, o.z), rotation: Quaternion.fromEulerDegrees(90, 0, 0), scale: Vector3.create(4, 4, 1) })
        MeshRenderer.setPlane(ring)
        const texture = Material.Texture.Common({ src: 'images/fx/ring_02.png' })
        const color = o.team === 1 ? Color3.create(0.15, 0.55, 1) : Color3.create(1, 0.18, 0.12)
        Material.setPbrMaterial(ring, { texture, emissiveTexture: texture, albedoColor: Color4.create(color.r, color.g, color.b, 0.65), emissiveColor: color, emissiveIntensity: 0.8, transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false })
      }
      view = { body, label, motion: '', ring }; views.set(o.id, view)
    }
    const alive = o.hp > 0
    if (view.ring !== undefined) Transform.getMutable(view.ring).position.y = alive ? COURTYARD.characterFloorY + 0.08 : -20
    const t = Transform.getMutable(view.body)
    if (o.kind === 'monster' && alive) {
      // Preserve the current rendered position between snapshots, except on respawn.
      if (t.position.y < 0) t.position = Vector3.create(o.x, COURTYARD.characterFloorY, o.z)
      view.target = { x: o.x, z: o.z, yaw: o.facing }
    } else {
      view.target = undefined
      t.position = Vector3.create(o.x, alive ? COURTYARD.characterFloorY : -20, o.z)
      t.rotation = Quaternion.fromEulerDegrees(0, o.facing * 180 / Math.PI, 0)
    }
    Transform.getMutable(view.label).position = Vector3.create(o.x, COURTYARD.characterFloorY + (o.kind === 'monster' ? 2.4 : o.kind === 'core' ? 4.7 : 3.5), o.z)
    const camp = o.id.split(':').slice(1).join(':')
    const guarded = o.kind === 'chest' && objects.some(m => m.id.startsWith(`monster:${camp}:`) && m.hp > 0)
    TextShape.getMutable(view.label).text = o.kind === 'chest'
      ? `${o.boost === 'might' ? 'MIGHT +25%' : 'WARD -20% DAMAGE'}\n${!alive ? `Returns ${Math.max(0, Math.ceil(o.readyAt - clock))}s` : guarded ? 'LOCKED · Clear guardians' : 'OPEN · Personal boost · 20s'}`
      : !alive ? (o.kind === 'monster' ? '' : 'DESTROYED') : `${o.kind === 'monster' ? 'FARM · Guardian' : `${o.team === myTeam ? 'DEFEND YOUR' : 'ATTACK ENEMY'} ${o.kind === 'core' ? 'CORE' : 'OUTER'} · 100 pts`}\n${o.locked ? 'LOCKED · Both outer targets must fall' : `${Math.ceil(o.hp)} / ${o.max}`}`
    // Keep the battlefield readable: only nearby camp labels, persistent objective labels.
    if ((o.kind === 'monster' || o.kind === 'chest') && player && Math.hypot(player.x - o.x, player.z - o.z) > 12) TextShape.getMutable(view.label).text = ''
    if (o.kind === 'monster' && view.motion !== o.motion) {
      view.motion = o.motion
      for (const state of Animator.getMutable(view.body).states) state.playing = state.clip === o.motion
    }
  }
}

// One small flipbook crest highlights the suggested destination. It faces the
// actual camera; a separate floor ring keeps team identity readable from above.
let guideCrest: Entity | undefined, guideLabel: Entity | undefined
let guideAge = 0, lastFrame = -1
function guideUvs(frame: number) {
  const inset = 0.002, u = frame % 4 / 4 + inset, v = 1 - Math.floor(frame / 4) / 4 - inset
  const r = u + 0.25 - inset * 2, b = v - 0.25 + inset * 2
  return [u,b,r,b,r,v,u,v,u,b,r,b,r,v,u,v]
}
export function updateBattleGuideView(dt: number, target: BattleObject | undefined, kind: string) {
  if (!target) {
    if (guideCrest !== undefined) Transform.getMutable(guideCrest).position.y = -30
    if (guideLabel !== undefined) Transform.getMutable(guideLabel).position.y = -30
    return
  }
  if (guideCrest === undefined || guideLabel === undefined) {
    guideCrest = engine.addEntity(); guideLabel = engine.addEntity()
    Transform.create(guideCrest, { scale: Vector3.create(0.85, 0.85, 1) })
    Transform.create(guideLabel, {})
    Billboard.create(guideCrest, { billboardMode: BillboardMode.BM_ALL })
    Billboard.create(guideLabel, { billboardMode: BillboardMode.BM_ALL })
    MeshRenderer.setPlane(guideCrest, guideUvs(8))
    const texture = Material.Texture.Common({ src: 'images/fx/heavenbreaker-sigil-v2.png' })
    Material.setPbrMaterial(guideCrest, { texture, emissiveTexture: texture, albedoColor: Color4.create(1,1,1,0.8), emissiveColor: Color3.create(1,0.8,0.35), emissiveIntensity: 0.6, transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false })
    TextShape.create(guideLabel, { text: '', fontSize: 2.2, textColor: Color4.create(1,0.85,0.35,1), outlineWidth: 0.12 })
  }
  guideAge += Math.min(0.1, Math.max(0, dt))
  const frame = 8 + Math.floor(guideAge * 6) % 4
  if (frame !== lastFrame) { MeshRenderer.setPlane(guideCrest, guideUvs(frame)); lastFrame = frame }
  const height = target.kind === 'core' ? 6 : target.kind === 'outer' ? 4.7 : 3.6
  Transform.getMutable(guideCrest).position = Vector3.create(target.x, COURTYARD.characterFloorY + height + Math.sin(guideAge * 2) * 0.12, target.z)
  Transform.getMutable(guideLabel).position = Vector3.create(target.x, COURTYARD.characterFloorY + height + 0.65, target.z)
  TextShape.getMutable(guideLabel).text = kind === 'farm' ? 'FARM HERE' : kind === 'boost' ? 'OPEN CHEST' : kind === 'defend' ? 'DEFEND HERE' : 'ATTACK HERE'
}

/** Match-scoped stone screens; the shared footprints also govern attacks and lunges. */
function buildBattleCover() {
  for (const cover of PVP_COVER) {
    const model = engine.addEntity(), collider = engine.addEntity()
    terrain.push(model, collider)
    Transform.create(model, { position: Vector3.create(cover.x, COURTYARD.characterFloorY, cover.z), scale: Vector3.create(cover.width / 5, cover.height / 5, cover.depth / 0.564) })
    GltfContainer.create(model, { src: 'models/kits/forge/forge_wall_a.gltf', visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
    Transform.create(collider, { position: Vector3.create(cover.x, COURTYARD.characterFloorY + cover.height / 2, cover.z), scale: Vector3.create(cover.width, cover.height, cover.depth) })
    MeshCollider.setBox(collider, ColliderLayer.CL_PHYSICS)
  }
  for (const base of PVP_BASES) {
    const color = base.team === 1 ? Color3.create(0.15, 0.55, 1) : Color3.create(1, 0.18, 0.12)
    const x = (base.minX + base.maxX) / 2, z = (base.minZ + base.maxZ) / 2
    for (const [px, pz, width, depth] of [
      [base.minX + 0.08, z, 0.16, 20], [base.maxX - 0.08, z, 0.16, 20],
      [x, base.minZ + 0.08, 8, 0.16], [x, base.maxZ - 0.08, 8, 0.16]
    ]) {
      const line = engine.addEntity(); terrain.push(line)
      Transform.create(line, { position: Vector3.create(px, COURTYARD.characterFloorY + 0.06, pz),
        rotation: Quaternion.fromEulerDegrees(90, 0, 0), scale: Vector3.create(width, depth, 1) })
      MeshRenderer.setPlane(line)
      Material.setPbrMaterial(line, { albedoColor: Color4.create(color.r, color.g, color.b, 1),
        emissiveColor: color, emissiveIntensity: 0.6, castShadows: false })
    }
    const label = engine.addEntity(); terrain.push(label)
    Transform.create(label, { position: Vector3.create(x, COURTYARD.characterFloorY + 3, z) })
    Billboard.create(label, { billboardMode: BillboardMode.BM_ALL })
    TextShape.create(label, { text: `${base.team === 1 ? 'BLUE' : 'RED'} SAFE BASE
Step out to attack`,
      fontSize: 2, textColor: Color4.create(color.r, color.g, color.b, 1), outlineWidth: 0.1 })
  }
  for (const [z, text] of [[28, 'NORTH LANE'], [58, 'SOUTH LANE'], [43, 'CROSSING']] as const) {
    const marker = engine.addEntity(); terrain.push(marker)
    Transform.create(marker, { position: Vector3.create(48, COURTYARD.characterFloorY + 0.1, z), rotation: Quaternion.fromEulerDegrees(90, 0, 0), scale: Vector3.create(0.7,0.7,0.7) })
    TextShape.create(marker, { text, fontSize: 2.8, textColor: Color4.create(0.78,0.71,0.55,0.7), outlineWidth: 0 })
  }
}


/** Smooth authoritative mob positions without extrapolating them through cover. */
export function updateBattleMotion(dt: number) {
  if (!Number.isFinite(dt) || dt <= 0) return
  const alpha = 1 - Math.exp(-12 * dt)
  for (const view of views.values()) {
    if (!view.target) continue
    const t = Transform.getMutable(view.body), goal = view.target
    t.position.x += (goal.x - t.position.x) * alpha
    t.position.z += (goal.z - t.position.z) * alpha
    t.rotation = Quaternion.slerp(t.rotation, Quaternion.fromEulerDegrees(0, goal.yaw * 180 / Math.PI, 0), alpha)
    const label = Transform.getMutable(view.label)
    label.position.x = t.position.x; label.position.z = t.position.z
  }
}
