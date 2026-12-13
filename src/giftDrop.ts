import {
  Billboard, BillboardMode, engine, Entity, GltfContainer, Material, MeshRenderer, TextAlignMode, TextShape, Transform,
  VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { floorY } from './courtyard'
import { registerHallPromptTarget } from './hallPrompt'
import { t } from './i18n'
import { localAddress } from './multiplayer'
import { onNet, sendNet } from './net'
import { myPhase } from './party'
import { askAfterChest } from './playtestFeedback'
import { HUB } from './partyLookup'

const CLAIM_REACH = 2.6
const HIDDEN = Vector3.create(0, -50, 0)
const PROMPT_AT = Vector3.create(0, 1.55, 0)

type ChestState = { id: number; x: number; z: number; claimed: boolean }
type DropState = { drop: number; ends: number; eligible: string[]; winners: string[]; chests: ChestState[] }
type ChestView = { root: Entity; glow: Entity; label: Entity }
export type GiftDropAdminState = { allowed: boolean; superAdmin: boolean; hosts: string[]; note: string }

let state: DropState = { drop: 0, ends: 0, eligible: [], winners: [], chests: [] }
let views: ChestView[] = []
let clientStarted = false
const admin: GiftDropAdminState = { allowed: false, superAdmin: false, hosts: [], note: '' }
let adminAskedAt = 0

function normalized(values: string[]): string[] {
  return values.map((value) => value.toLowerCase())
}

function makeView(): ChestView {
  const root = engine.addEntity()
  Transform.create(root, { position: Vector3.clone(HIDDEN), rotation: Quaternion.fromEulerDegrees(0, 180, 0), scale: Vector3.create(1.2, 1.2, 1.2) })
  GltfContainer.create(root, { src: 'models/dungeon/chest.gltf', visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })

  const glow = engine.addEntity()
  Transform.create(glow, { parent: root, position: Vector3.create(0, 0.08, 0), scale: Vector3.create(1.25, 0.04, 0.8) })
  MeshRenderer.setBox(glow)
  Material.setPbrMaterial(glow, {
    albedoColor: Color4.create(0.08, 1, 0.32, 0.32),
    emissiveColor: Color3.create(0.08, 1, 0.32),
    emissiveIntensity: 5,
    castShadows: false
  })

  const label = engine.addEntity()
  Transform.create(label, { parent: root, position: Vector3.create(0, 1.25, 0) })
  Billboard.create(label, { billboardMode: BillboardMode.BM_ALL })
  TextShape.create(label, {
    text: t('MYSTERY CHEST'),
    fontSize: 2.3,
    textColor: Color4.create(0.65, 1, 0.72, 1),
    outlineColor: Color4.create(0.01, 0.08, 0.02, 1),
    outlineWidth: 0.12,
    textAlign: TextAlignMode.TAM_MIDDLE_CENTER
  })
  return { root, glow, label }
}

function updateViews() {
  while (views.length < state.chests.length) views.push(makeView())
  const active = state.ends > Date.now()
  for (let i = 0; i < views.length; i++) {
    const chest = active ? state.chests[i] : undefined
    const view = views[i]
    if (!chest) {
      Transform.getMutable(view.root).position = Vector3.clone(HIDDEN)
      continue
    }
    Transform.getMutable(view.root).position = Vector3.create(chest.x, floorY(), chest.z)
    TextShape.getMutable(view.label).text = chest.claimed ? t('CLAIMED') : t('MYSTERY CHEST')
    VisibilityComponent.createOrReplace(view.glow, { visible: !chest.claimed })
  }
}

function nearestChest() {
  if (myPhase() !== HUB || state.ends <= Date.now()) return undefined
  const player = Transform.getOrNull(engine.PlayerEntity)?.position
  if (!player) return undefined
  let nearest: ChestState | undefined
  let distance = CLAIM_REACH * CLAIM_REACH
  for (const chest of state.chests) {
    const d = (chest.x - player.x) ** 2 + (chest.z - player.z) ** 2
    if (d <= distance) {
      nearest = chest
      distance = d
    }
  }
  if (!nearest) return undefined
  const chest = nearest
  return {
    key: `gift:${state.drop}:${chest.id}:${chest.claimed}`,
    x: chest.x,
    z: chest.z,
    at: PROMPT_AT,
    title: chest.claimed ? t('CLAIMED CHEST') : t('MYSTERY CHEST'),
    hint: chest.claimed ? t('hold to inspect') : t('hold to open'),
    run: () => sendNet('giftDropAct', { action: 'claim', drop: state.drop, chest: chest.id })
  }
}

/** Client-side chest presentation and hold-E interaction. */
export function initializeGiftDrop() {
  if (clientStarted) return
  clientStarted = true
  onNet('giftDropState', (msg) => {
    const me = localAddress()
    // Only a change within one drop counts: the first snapshot after a reload may already list us.
    const watching = me !== '' && state.drop === msg.drop && !state.winners.includes(me)
    state = {
      drop: msg.drop,
      ends: Number(msg.ends),
      eligible: normalized(msg.eligible),
      winners: normalized(msg.winners),
      chests: msg.chests
    }
    updateViews()
    // Our name just joined the drop's winners: a chest opened for us, and the server's note says what came out.
    if (watching && state.winners.includes(me)) askAfterChest()
  })
  onNet('giftDropAdmin', (msg) => {
    Object.assign(admin, {
      allowed: msg.allowed,
      superAdmin: msg.superAdmin,
      hosts: normalized(msg.hosts),
      note: msg.note
    })
  })
  registerHallPromptTarget(nearestChest)
  engine.addSystem(() => {
    if (state.ends && state.ends <= Date.now()) updateViews()
    const elapsed = Date.now() / 1000
    for (let i = 0; i < state.chests.length && i < views.length; i++) {
      if (state.chests[i].claimed) continue
      const scale = 0.85 + Math.sin(elapsed * 4 + i) * 0.18
      Transform.getMutable(views[i].glow).scale = Vector3.create(1.25 * scale, 0.04, 0.8 * scale)
    }
  })
}

export function startStreamerRaid() {
  sendNet('giftDropAct', { action: 'startRaid', drop: 0, chest: -1 })
}

export function startGiftDrop() {
  sendNet('giftDropAct', { action: 'start', drop: 0, chest: -1 })
}

export function getGiftDropAdmin(): Readonly<GiftDropAdminState> {
  const now = Date.now()
  if (now - adminAskedAt >= 3000) {
    adminAskedAt = now
    sendNet('giftDropAct', { action: 'adminState', drop: 0, chest: -1 })
  }
  return admin
}

export function addGiftDropHost(wallet: string) {
  sendNet('giftDropAct', { action: `addHost:${wallet}`, drop: 0, chest: -1 })
}

export function removeGiftDropHost(wallet: string) {
  sendNet('giftDropAct', { action: `removeHost:${wallet}`, drop: 0, chest: -1 })
}
