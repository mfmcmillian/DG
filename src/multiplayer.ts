import { CreatedBy, engine, Entity, EntityState, PlayerIdentityData, RealmInfo, Transform } from '@dcl/sdk/ecs'
import { clampLevel } from './shared/upgradeRanks'
import { clampAffix } from './shared/affixes'
import { Vector3 } from '@dcl/sdk/math'
import { isStateSyncronized, syncEntity } from '@dcl/sdk/network'
import { AUTH_SERVER_PEER_ID } from '@dcl/sdk/network/message-bus-sync'
import { CombatPose, isMeleeSwing, MAX_COMBAT_HEALTH } from './combatActions'
import { EquipmentMotion } from './combatAnimations'
import { CharacterAppearance } from './appearance'
import { EquipmentLoadout, EQUIPMENT_SLOTS, sanitizeLoadout } from './equipmentCatalog'
import { dropHero, heroHealth, heroMaxHealth, initializeHeroVitals, rememberHeartDrop, resetHero } from './heroVitals'
import { HeroBody, HeroLook, HeroView } from './shared/heroBody'
import { room } from './shared/messages'
import { metricsLoot, metricsUpgrade } from './metrics'
import { enterSolo, isSolo, Name, onNet, Payload, sendNet } from './net'
import { partyOf } from './partyLookup'
import { GAME_VERSION } from './version'
import { Storage } from '@dcl/sdk/server'
import { isPreview } from './devAccess'

export type NetFighter = CombatPose & {
  address: string
  health: number
  invulnerable: boolean
  blocking: boolean
  /** Mid hand-weapon swing: the commit guard softens blows taken (combatActions MELEE). */
  swinging: boolean
  local: boolean
}

export type EnemySnap = {
  i: number
  x: number
  z: number
  f: number
  h: number
  m: EquipmentMotion
  dead: boolean
  engaged: boolean
  /** Arrived; false while asleep ahead of its wave. */
  a: boolean
}

/** A goblin's or the camp's deed for the clients to show (see Messages.enemyFx). */
export type EnemyFxNet = {
  party: string
  kind: string
  i: number
  j: number
  x: number
  y: number
  z: number
  tx: number
  ty: number
  tz: number
  r: number
}

export type ImpactNet = {
  x: number
  y: number
  z: number
  heavy: boolean
  blocked: boolean
  label: string
  kind: string
  sound: string
  vol: number
  /** '' for a body; 'wood' or 'straw' when the blow landed on a training dummy (chips instead of sparks). */
  material: string
}

/** A hero's shot as the room sees it: who fired what, from where, which way. */
export type ShotNet = {
  id: string
  motion: string
  x: number
  y: number
  z: number
  yaw: number
  pitch: number
}

/** What the owner writes into its HeroBody and HeroLook each time something changed. */
export type HeroPublish = Omit<HeroView, 'id' | 'beat'>
const LOOK_KEYS = ['cid', 'body', 'hair', 'hc', 'skin', 'loadout', 'weaponUp', 'armorUp', 'native'] as const
type LookKey = (typeof LOOK_KEYS)[number]
type BodyKey = Exclude<keyof HeroPublish, LookKey>

function splitPublish(hero: HeroPublish): { body: Pick<HeroPublish, BodyKey>; look: Pick<HeroPublish, LookKey> } {
  const { cid, body, hair, hc, skin, loadout, weaponUp, armorUp, native, ...pose } = hero
  return { body: pose, look: { cid, body, hair, hc, skin, loadout, weaponUp, armorUp, native } }
}

let initialized = false
/** Running as the headless server. */
let hostMode = false
/** Seconds this client has waited for the server's state without an answer. */
let unsyncedFor = 0
let pongAge = 0
let pingAge = 5
let receivedPong = false
let outageId = ''
let dismissedOutage = ''
let reportPending: { token: string; data: string } | undefined
let reportSent = ''
let reportAge = 10
export function connectionReportState() {
  return { open: !!outageId && dismissedOutage !== outageId,
    status: reportPending ? 'Report queued. Keep this session open; sending when connected.' : reportSent === outageId ? 'Report received. Thank you.' : '',
    code: outageId }
}
export function dismissConnectionReport() { dismissedOutage = outageId }
export function reportConnectionBug() {
  if (!outageId || reportPending || reportSent === outageId) return
  reportPending = { token: outageId, data: JSON.stringify({ version: GAME_VERSION, time: new Date().toISOString(),
    secondsWithoutReply: Math.round(pongAge), synchronized: isStateSyncronized(), party: partyOf(localAddress()) }) }
  reportAge = 10
}
export function retryConnectionProbe() { pingAge = 5 }

export function connectionNotice(): string {
  if (hostMode || isSolo() || unsyncedFor < 5) return ''
  return receivedPong ? 'Connection interrupted. Reconnecting…' : 'Connecting to the server…'
}
/**
 * A client that has waited this long for the server gives up on it and hosts
 * its own fight: enemies, loot and hero health run here, messages loop back
 * locally. Other players in the room are not shared with in that mode.
 */
const SOLO_AFTER_SECONDS = 12

/**
 * `server` is resolved once by main() from the runtime; it is held here so the
 * rest of the game never depends on the SDK's asynchronously-filled atom.
 */
export function initializeMultiplayer(server: boolean) {
  if (initialized) return
  initialized = true
  hostMode = server
  if (server) bindServer()
  else bindClient()
}

const hostStartHooks: Array<() => void> = []

/**
 * Run `fn` once this runtime hosts the fight: at once on the headless server,
 * or the moment a client gives up on the server and goes solo. Modules that own
 * server-side state (parties, saved heroes) register their bindings this way.
 */
export function onHostStart(fn: () => void) {
  hostStartHooks.push(fn)
  if (isHost()) fn()
}

/** Whoever runs the fight: the headless server, or a client that went solo. */
export function isHost(): boolean {
  return hostMode || isSolo()
}

/** The headless server runtime: no renderer, no bodies to load, no UI. */
export function isHeadless(): boolean {
  return hostMode
}

/** The client fell back to hosting its own fight because the server never answered. */
export function isSoloMode(): boolean {
  return isSolo()
}

/** Client: count the wait for the server and, past the limit, go solo. */
function watchForServer(dt: number) {
  if (isSolo()) return
  const elapsed = Number.isFinite(dt) && dt > 0 ? dt : 0
  reportAge += elapsed
  if (reportPending && receivedPong && pongAge < 20 && reportAge >= 10) {
    reportAge = 0
    sendNet('connectionReport', reportPending)
  }
  if (!reportPending && outageId && dismissedOutage === outageId && unsyncedFor === 0) outageId = ''
  pongAge += elapsed
  pingAge += elapsed
  if (pingAge >= 5 && localAddress()) {
    pingAge = 0
    sendNet('connectionPing', { v: 1 })
  }
  if (isStateSyncronized() && receivedPong && pongAge < 20) {
    unsyncedFor = 0
    return
  }
  unsyncedFor += elapsed
  if (receivedPong && unsyncedFor >= 5 && !outageId) {
    outageId = `${Date.now()}-${Math.floor(Math.random() * 1000000)}`
    console.log('[DG connection interrupted]', JSON.stringify({ outageId, version: GAME_VERSION, synchronized: isStateSyncronized(), pongAge }))
  }
  // Production keeps listening for recovery; offline hosting is preview-only.
  if (!isPreview() || receivedPong) return
  if (unsyncedFor < SOLO_AFTER_SECONDS) return
  const id = localAddress()
  if (!id) return
  console.log(`[DG] no answer from the server after ${unsyncedFor.toFixed(0)}s; hosting the fight locally`)
  enterSolo(id)
  engine.removeSystem(watchForServer)
  bindServer()
  initializeHeroVitals()
  for (const fn of hostStartHooks) fn()
}

export function localAddress(): string {
  const id = PlayerIdentityData.getOrNull(engine.PlayerEntity)?.address
  return id ? id.toLowerCase() : ''
}

export function playerEntityByAddress(address: string): Entity | undefined {
  const want = address.toLowerCase()
  for (const [entity, identity] of engine.getEntitiesWith(PlayerIdentityData)) {
    if (identity.address && identity.address.toLowerCase() === want) return entity
  }
  return undefined
}

/**
 * The address exactly as the renderer spells it. AvatarAttach matches it
 * case-sensitively against the avatar's profile id, so the normalised
 * lower-case id must not be used there.
 */
export function playerAddressAsReported(address: string): string | undefined {
  const want = address.toLowerCase()
  for (const [, identity] of engine.getEntitiesWith(PlayerIdentityData)) {
    if (identity.address && identity.address.toLowerCase() === want) return identity.address
  }
  return undefined
}

// --- heroes: the synced HeroBody entities --------------------------------------

/**
 * On the server the owner of a hero is whoever's connection created the entity,
 * not the id they wrote into it.
 */
export function heroOwner(entity: Entity, hero: { id: string }): string {
  const created = hostMode ? CreatedBy.getOrNull(entity)?.address : undefined
  return (created || hero.id).toLowerCase()
}

/** Every hero in the room whose body and look have both arrived, ours included. */
export function* heroes(): Iterable<[Entity, HeroView]> {
  for (const [entity, body, look] of engine.getEntitiesWith(HeroBody, HeroLook)) {
    if (!body.id) continue
    yield [entity, { ...body, ...look }]
  }
}

/**
 * Server: send a fight's event to those in its phase (a party, or the hub) and
 * to `always` (the hero it is about, in case their body is not in yet), and to
 * nobody else: another party's blows fall in these same metres but in their own
 * run, so the room should not carry them to everyone to be dropped on arrival.
 * Solo has only ourselves; the recipients are ignored there.
 */
export function sendToPhase<K extends Name>(type: K, msg: Payload<K>, phase: string, ...always: string[]) {
  if (!hostMode) {
    sendNet(type, msg)
    return
  }
  const to = phaseRecipients(phase, ...always)
  // An empty list would mean everyone to the room.
  if (to.length === 0) return
  sendNet(type, msg, { to })
}

/**
 * Server: the room addresses of everyone in `phase`, plus `always` (lower-case
 * ids). The room matches a recipient against the address the connection
 * reported, spelled as it reported it, so each goes out as the connection that
 * created the hero's body spelled it (`CreatedBy`), never our lower-case id.
 */
export function phaseRecipients(phase: string, ...always: string[]): string[] {
  const want = new Set(always.map((a) => a.toLowerCase()))
  const spelled = new Map<string, string>()
  for (const [entity, hero] of heroes()) {
    const id = heroOwner(entity, hero)
    if (want.has(id) || partyOf(id) === phase) spelled.set(id, CreatedBy.getOrNull(entity)?.address || playerAddressAsReported(id) || id)
  }
  for (const id of want) if (!spelled.has(id)) spelled.set(id, playerAddressAsReported(id) || id)
  return [...spelled.values()]
}

/** Every hero body in the room but our own. */
export function* remoteHeroes(): Iterable<[Entity, HeroView]> {
  const me = localAddress()
  for (const [entity, hero] of heroes()) {
    if (heroOwner(entity, hero) !== me) yield [entity, hero]
  }
}

export function remoteCount(): number {
  let n = 0
  for (const _ of remoteHeroes()) n++
  return n
}

/** The runtime transform's last reading per hero, to tell a live one from one that has stopped following. */
const runtimeSeen = new Map<string, { x: number; z: number; at: number }>()
/** A runtime transform this far from the body, unmoved this long, has stopped following the avatar. */
const RUNTIME_DISAGREE_METRES = 3
const RUNTIME_STALE_MS = 2000

/**
 * Where a hero stands. The runtime's avatar transform when it has one and it
 * is following: it has been seen to stall at the last place before a scene
 * teleport (the war table, while the hero walks the dungeon), so when it sits
 * still far from where the hero's body says it is, the body speaks instead.
 * Without a transform at all (the headless host is not always handed them),
 * the body speaks too.
 */
export function heroPosition(id: string): Vector3 | undefined {
  const entity = playerEntityByAddress(id)
  const tracked = entity !== undefined ? Transform.getOrNull(entity)?.position : undefined
  let body: Vector3 | undefined
  for (const [e, hero] of engine.getEntitiesWith(HeroBody)) {
    if (heroOwner(e, hero) === id) { body = Vector3.create(hero.x, hero.y, hero.z); break }
  }
  if (!tracked) return body
  if (!body) return tracked
  const now = Date.now()
  const seen = runtimeSeen.get(id)
  if (!seen || seen.x !== tracked.x || seen.z !== tracked.z) runtimeSeen.set(id, { x: tracked.x, z: tracked.z, at: now })
  const agree = Math.hypot(tracked.x - body.x, tracked.z - body.z) <= RUNTIME_DISAGREE_METRES
  const live = !seen || seen.x !== tracked.x || seen.z !== tracked.z || now - seen.at < RUNTIME_STALE_MS
  return agree || live ? tracked : body
}

export function allFighters(local?: (CombatPose & { health: number; invulnerable: boolean; blocking: boolean; swinging: boolean })): NetFighter[] {
  const list: NetFighter[] = []
  const me = localAddress()
  if (local && me) {
    list.push({ ...local, address: me, local: true })
  }
  for (const [entity, hero] of remoteHeroes()) {
    const id = heroOwner(entity, hero)
    list.push({
      address: id,
      position: heroPosition(id) ?? Vector3.create(hero.x, hero.y, hero.z),
      facing: hero.f,
      // Only the host keeps the ledger; clients use fighters for presence, not health.
      health: isHost() ? heroHealth(id) : MAX_COMBAT_HEALTH,
      invulnerable: hero.dodge,
      blocking: hero.block,
      swinging: isMeleeSwing(hero.motion),
      local: false
    })
  }
  return list
}

/**
 * The weapon a hero's body says it carries. The host resolves hits with this,
 * so a client cannot claim a better blade than the one everybody can see.
 */
export function heroWeapon(id: string): string {
  for (const [entity, hero] of heroes()) {
    if (heroOwner(entity, hero) === id) return hero.loadout.weapon || 'none-weapon'
  }
  return 'none-weapon'
}

/** Everything a hero's body says it wears, for the armor bonuses the host applies (src/armor.ts). */
export function heroLoadout(id: string): EquipmentLoadout | undefined {
  for (const [entity, hero] of heroes()) {
    if (heroOwner(entity, hero) === id) return fullLoadout(hero)
  }
  return undefined
}

/** How many rarity steps that weapon fell with, as the hero's synced look declares. */
export function heroWeaponRank(id: string): number {
  for (const [entity, hero] of heroes()) {
    if (heroOwner(entity, hero) === id) return unpackWeaponUp(hero.weaponUp).rank
  }
  return 0
}

/** The level the pit has forged that weapon to, as the hero's synced look declares. */
export function heroWeaponLevel(id: string): number {
  for (const [entity, hero] of heroes()) {
    if (heroOwner(entity, hero) === id) return unpackWeaponUp(hero.weaponUp).level
  }
  return 1
}

/** The affix that weapon fell with (shared/affixes.ts index), as the hero's synced look declares. */
export function heroWeaponAffix(id: string): number {
  for (const [entity, hero] of heroes()) {
    if (heroOwner(entity, hero) === id) return unpackWeaponUp(hero.weaponUp).affix
  }
  return 0
}

/** `HeroBody.weaponUp`: the rarity steps (0..9), ten times the level (1..10), and a thousand times the affix. */
export function packWeaponUp(rank: number, level: number, affix = 0): number {
  return Math.max(0, Math.min(9, Math.floor(rank))) + 10 * clampLevel(level) + 1000 * clampAffix(affix)
}

function unpackWeaponUp(packed: number | undefined): { rank: number; level: number; affix: number } {
  const v = Math.max(0, Math.floor(packed || 0))
  return { rank: v % 10, level: clampLevel(Math.floor(v / 10) % 100), affix: clampAffix(Math.floor(v / 1000)) }
}

/**
 * The rarity steps of each armor piece a hero wears, as the synced look
 * declares them: a lookup by item id for src/armor.ts armorBonuses, so the
 * host sizes toughness and health by the copy the hero really owns.
 */
export function heroArmorRankOf(id: string): (itemId: string) => number {
  for (const [entity, hero] of heroes()) {
    if (heroOwner(entity, hero) !== id) continue
    return armorRankLookup(fullLoadout(hero), hero.armorUp)
  }
  return () => 0
}

/** The level the pit has forged each worn armor piece to, as the synced look declares: a lookup by item id like heroArmorRankOf. */
export function heroArmorLevelOf(id: string): (itemId: string) => number {
  for (const [entity, hero] of heroes()) {
    if (heroOwner(entity, hero) !== id) continue
    return armorLevelLookup(fullLoadout(hero), hero.armorUp)
  }
  return () => 1
}

/** The affix each worn armor piece fell with, as the synced look declares: a lookup by item id like heroArmorRankOf. */
export function heroArmorAffixOf(id: string): (itemId: string) => number {
  for (const [entity, hero] of heroes()) {
    if (heroOwner(entity, hero) !== id) continue
    return armorAffixLookup(fullLoadout(hero), hero.armorUp)
  }
  return () => 0
}

/**
 * Pack a loadout's armor ranks, levels and affixes the way `HeroBody.armorUp`
 * carries them: six rank digits, six base-36 level digits, six affix digits
 * (the last six absent on looks from before affixes, read as none).
 */
export function packArmorRanks(
  loadout: EquipmentLoadout, rankOf: (itemId: string) => number, levelOf: (itemId: string) => number = () => 1, affixOf: (itemId: string) => number = () => 0
): string {
  let ranks = ''
  let levels = ''
  let affixes = ''
  for (const slot of EQUIPMENT_SLOTS) {
    if (slot.id === 'weapon') continue
    ranks += String(Math.max(0, Math.min(9, rankOf(loadout[slot.id]))))
    levels += clampLevel(levelOf(loadout[slot.id])).toString(36)
    affixes += String(Math.min(9, clampAffix(affixOf(loadout[slot.id]))))
  }
  return ranks + levels + affixes
}

function armorAffixLookup(loadout: EquipmentLoadout, packed: string | undefined): (itemId: string) => number {
  const affixes = new Map<string, number>()
  let i = 12
  for (const slot of EQUIPMENT_SLOTS) {
    if (slot.id === 'weapon') continue
    const n = Number(packed?.[i++] ?? 0)
    if (Number.isFinite(n) && n > 0) affixes.set(loadout[slot.id], clampAffix(n))
  }
  return (itemId) => affixes.get(itemId) ?? 0
}

function armorLevelLookup(loadout: EquipmentLoadout, packed: string | undefined): (itemId: string) => number {
  const levels = new Map<string, number>()
  let i = 6
  for (const slot of EQUIPMENT_SLOTS) {
    if (slot.id === 'weapon') continue
    const n = parseInt(packed?.[i++] ?? '1', 36)
    if (Number.isFinite(n) && n > 1) levels.set(loadout[slot.id], clampLevel(n))
  }
  return (itemId) => levels.get(itemId) ?? 1
}

function armorRankLookup(loadout: EquipmentLoadout, packed: string | undefined): (itemId: string) => number {
  const ranks = new Map<string, number>()
  let i = 0
  for (const slot of EQUIPMENT_SLOTS) {
    if (slot.id === 'weapon') continue
    const n = Number(packed?.[i++] ?? 0)
    if (Number.isFinite(n) && n > 0) ranks.set(loadout[slot.id], n)
  }
  return (itemId) => ranks.get(itemId) ?? 0
}

/** Every hero whose owner passes `member`, ours included: the wallet and the character it plays. */
export function heroMembers(member: (id: string) => boolean): Array<{ id: string; cid: string }> {
  const out: Array<{ id: string; cid: string }> = []
  for (const [entity, hero] of heroes()) {
    const id = heroOwner(entity, hero)
    if (member(id) && hero.cid && !out.some((h) => h.id === id)) out.push({ id, cid: hero.cid })
  }
  return out
}

/** The character (`cid`) of every hero body whose owner passes `member`, ours included. */
export function heroCharacters(member: (id: string) => boolean): string[] {
  const out: string[] = []
  for (const [entity, hero] of heroes()) {
    const id = heroOwner(entity, hero)
    if (member(id) && hero.cid) out.push(hero.cid)
  }
  return out
}

export function appearanceOf(hero: HeroView): CharacterAppearance {
  return { bodyType: hero.body === 'female' ? 'female' : 'male', hairStyle: hero.hair, hairColor: hero.hc, skinTone: hero.skin }
}

export function fullLoadout(hero: HeroView): EquipmentLoadout {
  const loadout = { ...hero.loadout } as EquipmentLoadout
  for (const slot of EQUIPMENT_SLOTS) {
    if (!loadout[slot.id]) loadout[slot.id] = slot.id === 'weapon' ? 'none-weapon' : `none-${slot.id}`
  }
  // A newer client may carry a weapon this build has never heard of.
  return sanitizeLoadout(loadout, hero.cid)
}

// --- client: owning our hero -------------------------------------------------------

let heroEntity: Entity | undefined
let beat = 0
let beatAge = 0
let sinceSent = 0
const BEAT_SECONDS = 1
/** Position and facing alone are sent at most this often; clips and looks go out at once. */
const POSE_INTERVAL = 0.12

function clientReady() {
  return !hostMode && (isSolo() || isStateSyncronized())
}

// --- diagnostics: what the client sees of the room ------------------------------

let syncError = ''
let snapshots = 0
let sinceSnapshot = 0

function tickNetDiag(dt: number) {
  if (snapshots > 0 && Number.isFinite(dt) && dt > 0) sinceSnapshot += dt
}

/** One line for the HUD and the server log: where this client stands with the server. */
export function netStatus(): string {
  if (hostMode) return 'server'
  const realm = RealmInfo.getOrNull(engine.RootEntity)
  const parts = [
    `v${GAME_VERSION}`,
    isSolo() ? 'solo (server did not answer)' : `waited ${unsyncedFor.toFixed(0)}s`,
    `room ${realm ? (realm.isConnectedSceneRoom ? 'joined' : 'not joined') : 'unknown'}`,
    `state ${isStateSyncronized() ? 'synced' : 'waiting'}`,
    `send ${room.isReady() ? 'live' : 'queued'}`,
    `hero ${heroEntity !== undefined && HeroBody.has(heroEntity) ? 'published' : 'none'}`,
    `others ${remoteCount()}`,
    `enemy feed ${snapshots === 0 ? 'none yet' : `${sinceSnapshot.toFixed(1)}s ago`}`
  ]
  if (syncError) parts.push(`sync error: ${syncError}`)
  return parts.join(' | ')
}

/**
 * Write our hero. The entity is created on first use (once the room state is
 * in, so the profile the sync needs is there) and again if the server dropped
 * it while we were away. Returns false when nothing could be sent yet.
 */
export function publishHero(hero: HeroPublish, dt: number): boolean {
  if (!clientReady()) return false
  const id = localAddress()
  if (!id) return false
  if (heroEntity === undefined || engine.getEntityState(heroEntity) !== EntityState.UsedEntity || !HeroBody.has(heroEntity)) {
    // A body of ours from an earlier session (scene reload) may have arrived in
    // the state dump; as its owner we can take it down for everyone.
    const stale: Entity[] = []
    for (const [entity, body] of engine.getEntitiesWith(HeroBody)) if (body.id === id) stale.push(entity)
    for (const entity of stale) engine.removeEntity(entity)
    const entity = engine.addEntity()
    // Solo: the body stays local; the ledger here reads it like any other.
    if (!isSolo()) {
      try {
        syncEntity(entity, [HeroBody.componentId, HeroLook.componentId])
      } catch (error) {
        // The sync profile is filled asynchronously; try again next tick.
        engine.removeEntity(entity)
        syncError = error instanceof Error ? error.message : String(error)
        console.log('hero sync not ready', error)
        return false
      }
    }
    syncError = ''
    const parts = splitPublish(hero)
    HeroBody.create(entity, { ...parts.body, id, beat })
    HeroLook.create(entity, parts.look)
    heroEntity = entity
    sinceSent = 0
    return true
  }
  beatAge += dt
  sinceSent += dt
  if (beatAge >= BEAT_SECONDS) {
    beatAge = 0
    beat++
  }
  const parts = splitPublish(hero)
  const look = HeroLook.getOrNull(heroEntity)
  if (!look || !sameLook(look, hero)) HeroLook.createOrReplace(heroEntity, parts.look)
  const current = HeroBody.get(heroEntity)
  const stateChanged = current.beat !== beat || !sameState(current, hero)
  const poseChanged = !samePose(current, hero)
  if (!stateChanged && (!poseChanged || sinceSent < POSE_INTERVAL)) return true
  HeroBody.createOrReplace(heroEntity, { ...parts.body, id, beat })
  sinceSent = 0
  return true
}

function sameLook(a: Pick<HeroView, LookKey>, b: HeroPublish): boolean {
  return a.cid === b.cid && a.body === b.body && a.hair === b.hair && a.hc === b.hc && a.skin === b.skin && a.weaponUp === b.weaponUp && a.native === b.native &&
    EQUIPMENT_SLOTS.every((slot) => a.loadout[slot.id] === b.loadout[slot.id])
}

function sameState(a: Pick<HeroView, BodyKey>, b: HeroPublish): boolean {
  return a.motion === b.motion && a.seq === b.seq && a.block === b.block && a.dodge === b.dodge && a.lock === b.lock
}

function samePose(a: Pick<HeroView, BodyKey>, b: HeroPublish): boolean {
  return Math.abs(a.x - b.x) < 0.1 && Math.abs(a.y - b.y) < 0.1 && Math.abs(a.z - b.z) < 0.1 && Math.abs(a.f - b.f) < 0.03
}

/** Take our hero out of the room (title screen, character dropped). */
export function withdrawHero() {
  if (heroEntity === undefined) return
  if (engine.getEntityState(heroEntity) === EntityState.UsedEntity) engine.removeEntity(heroEntity)
  heroEntity = undefined
}

export function publishHitEnemy(i: number, motion: string, finisher: boolean) {
  const id = localAddress()
  if (!clientReady() || !id) return
  sendNet('hitEnemy', { id, i, motion, finisher })
}

/** A skill's blow on enemy `i`, for the host to validate and apply (src/shared/skills.ts). */
export function publishHitSkill(i: number, skill: string) {
  const id = localAddress()
  if (!clientReady() || !id) return
  sendNet('hitSkill', { id, i, skill })
}

/** Our hero's skill fired: the host applies its aura or zone and everyone else plays it. */
export function publishSkillCast(skill: string, x: number, z: number, yaw: number) {
  const id = localAddress()
  if (!clientReady() || !id) return
  sendNet('skillCast', { id, skill, x, z, yaw })
}

/** Our hero's offering at the pit: the room plays the fire and the reveal too. `legend` is a legendary taken in a run (src/cinematics.ts): the party sees the beam. */
export function publishPitEvent(beat: 'throw' | 'result' | 'legend', item: string, rarity: string, success: boolean) {
  const id = localAddress()
  if (!clientReady() || !id) return
  sendNet('pitEvent', { id, beat, item, rarity, success })
}

export type PitEventNet = { id: string; beat: string; item: string; rarity: string; success: boolean }
let onPitEvent: ((msg: PitEventNet) => void) | undefined

/** Client: another hero's offering at the pit (the FX). */
export function setPitEventHandler(handler: (msg: PitEventNet) => void) {
  onPitEvent = handler
}

export function publishImpact(p: ImpactNet) {
  const id = localAddress()
  if (!clientReady() || !id) return
  sendNet('impact', { ...p, id })
}

/** Our hero fired: the other clients fly the same projectile for show. */
export function publishShot(p: Omit<ShotNet, 'id'>) {
  const id = localAddress()
  if (!clientReady() || !id) return
  sendNet('shot', { ...p, id })
}

/** Client -> server: the hero stepped onto a heart it saw at (x, z). Healing comes back as `heal`. */
export function publishPickup(x: number, z: number) {
  if (!clientReady()) return
  sendNet('pickup', { x, z })
}

/** Client -> server: the local recover countdown ended and no `revive` has arrived. */
export function publishRespawn() {
  const id = localAddress()
  if (!clientReady() || !id) return
  sendNet('respawn', { id })
}

/**
 * Client -> server: one line of client state for the server log. Sent even
 * before the state sync so a client that never syncs still shows up (the room
 * queues it until the connection is up).
 */
export function publishDiag(note: string) {
  if (hostMode || isSolo()) return
  sendNet('diag', { note })
}

/** Client -> server, once: the explorer this client runs in (src/clientInfo.ts). Queued until the room is up, like diag. */
export function publishHello(platform: string, agent: string) {
  if (hostMode || isSolo()) return
  sendNet('hello', { platform, agent })
}

/** Client -> server: a milestone reached, for the visit log (src/visitLog.ts). */
export function publishMark(what: string) {
  if (hostMode || isSolo()) return
  sendNet('mark', { what })
}

/** Whether this client has received the server's state (its messages are sent, not queued). */
export function isClientSynced(): boolean {
  return clientReady()
}

// --- server -> clients ---------------------------------------------------------------

/**
 * Server -> the party's members: where its enemies are. `to` narrows it to those
 * addresses; the room would read an empty list as everyone, so nobody is sent
 * a party's snapshot when nobody is in it.
 */
export function publishEnemies(party: string, list: EnemySnap[], only?: string) {
  // Solo: the enemies already are the ones the snapshot describes.
  if (!hostMode) return
  const to = only !== undefined ? phaseRecipients('', only) : phaseRecipients(party)
  if (to.length === 0) return
  sendNet('enemies', { party, list }, { to })
}

/** Server -> the party: a goblin's shot, blast, mending or gong for the clients to present. */
export function publishEnemyFx(fx: EnemyFxNet) {
  if (!hostMode) return
  sendToPhase('enemyFx', fx, fx.party)
}

/** `item` is a weapon id from the catalog, or '' when the kill dropped no weapon. */
/**
 * Announce a drop. Coins and hearts go to the whole party; gear goes to one
 * hero (`to`), each member having had their own roll, with the copy's id
 * (`uid`) minted here so the bag can tell copies apart.
 */
export function publishLoot(
  party: string, x: number, z: number, coin: number, heart: number, item: string, boss: boolean, up = 0, to?: string, uid = ''
) {
  if (!isHost()) return
  rememberHeartDrop(x, z, heart)
  metricsLoot(coin, item, boss)
  sendNet('loot', { party, x, z, coin, heart, item, boss, up, uid }, to ? { to: [to] } : undefined)
}

export type HeroHit = {
  id: string; damage: number; stagger: number; yaw: number; health: number; blocked: boolean; dodged: boolean
}

let onHitEnemy: ((id: string, i: number, motion: string, finisher: boolean) => void) | undefined
let onHitPlayer: ((hit: HeroHit) => void) | undefined
let onHeal: ((id: string, amount: number, health: number) => void) | undefined
let onRevive: ((id: string, health: number, inPlace: boolean) => void) | undefined
let onVitals: ((id: string, health: number, max: number) => void) | undefined
let onImpact: ((p: ImpactNet, from: string) => void) | undefined
let onShot: ((p: ShotNet) => void) | undefined
let onEnemies: ((party: string, list: EnemySnap[]) => void) | undefined
let onEnemyFx: ((fx: EnemyFxNet) => void) | undefined
let onLoot: ((party: string, x: number, z: number, coin: number, heart: number, item: string, boss: boolean, up: number, uid: string) => void) | undefined
let onJoin: ((id: string) => void) | undefined
let onLeave: ((id: string) => void) | undefined
const heroLeaveListeners = new Set<(id: string) => void>()
/** Observe confirmed departures without replacing the party cleanup handler. */
export function onHeroLeave(listener: (id: string) => void) {
  heroLeaveListeners.add(listener)
}
let onHitSkill: ((id: string, i: number, skill: string) => void) | undefined
let onSkillCast: ((id: string, skill: string, x: number, z: number, yaw: number) => void) | undefined
let onBuff: ((id: string, skill: string, might: number, toughness: number, seconds: number) => void) | undefined

export function setMultiplayerHandlers(handlers: {
  hitEnemy?: typeof onHitEnemy
  hitPlayer?: typeof onHitPlayer
  heal?: typeof onHeal
  revive?: typeof onRevive
  /** The server's periodic statement of a hero's health. */
  vitals?: typeof onVitals
  impact?: typeof onImpact
  /** Another hero's shot, for its flight only. */
  shot?: typeof onShot
  enemies?: typeof onEnemies
  /** Client: a goblin's deed to present (a shot in flight, a blast, a mending, the gong). */
  enemyFx?: typeof onEnemyFx
  loot?: typeof onLoot
  /** Server only: a hero body has appeared in the room. */
  join?: typeof onJoin
  /** Server only: a hero left the room or withdrew their body. */
  leave?: typeof onLeave
  /** Server only: a skill's blow on an enemy. */
  hitSkill?: typeof onHitSkill
  /** Server: a hero's skill fired (apply and relay). Client: another hero's, for the FX. */
  skillCast?: typeof onSkillCast
  /** Client: a hero's buff began (or ended, seconds 0). */
  buff?: typeof onBuff
}) {
  if (handlers.leave) onLeave = handlers.leave
  if (handlers.hitSkill) onHitSkill = handlers.hitSkill
  if (handlers.skillCast) onSkillCast = handlers.skillCast
  if (handlers.buff) onBuff = handlers.buff
  if (handlers.hitEnemy) onHitEnemy = handlers.hitEnemy
  if (handlers.hitPlayer) onHitPlayer = handlers.hitPlayer
  if (handlers.heal) onHeal = handlers.heal
  if (handlers.revive) onRevive = handlers.revive
  if (handlers.vitals) onVitals = handlers.vitals
  if (handlers.impact) onImpact = handlers.impact
  if (handlers.shot) onShot = handlers.shot
  if (handlers.enemies) onEnemies = handlers.enemies
  if (handlers.enemyFx) onEnemyFx = handlers.enemyFx
  if (handlers.loot) onLoot = handlers.loot
  if (handlers.join) onJoin = handlers.join
}

function bindClient() {
  onNet('connectionReportAck', (msg) => {
    if (reportPending?.token !== msg.token) return
    reportSent = msg.token
    reportPending = undefined
  })
  onNet('connectionPong', () => {
    if (unsyncedFor >= 5) console.log('[DG] server connection recovered')
    receivedPong = true
    pongAge = 0
    unsyncedFor = 0
  })
  onNet('hitPlayer', (msg) => onHitPlayer?.(msg))
  onNet('heal', (msg) => onHeal?.(msg.id, msg.amount, msg.health))
  onNet('revive', (msg) => onRevive?.(msg.id, msg.health, msg.inPlace))
  onNet('vitals', (msg) => onVitals?.(msg.id, msg.health, msg.max))
  onNet('impact', (msg) => {
    if (msg.id === localAddress() && !partyOf(msg.id).startsWith('pvp:')) return
    onImpact?.(msg, msg.id)
  })
  onNet('shot', (msg) => {
    if (msg.id === localAddress()) return
    onShot?.(msg)
  })
  onNet('pitEvent', (msg) => {
    if (msg.id === localAddress()) return
    onPitEvent?.(msg)
  })
  onNet('skillCast', (msg) => {
    if (msg.id === localAddress() && !partyOf(msg.id).startsWith('pvp:')) return
    onSkillCast?.(msg.id, msg.skill, msg.x, msg.z, msg.yaw)
  })
  onNet('buff', (msg) => onBuff?.(msg.id, msg.skill, msg.might, msg.toughness, msg.seconds))
  onNet('enemies', (msg) => {
    snapshots++
    sinceSnapshot = 0
    onEnemies?.(msg.party, msg.list.map((e) => ({ ...e, m: e.m as EquipmentMotion })))
  })
  onNet('loot', (msg) => onLoot?.(msg.party, msg.x, msg.z, msg.coin, msg.heart, msg.item, msg.boss, msg.up || 0, msg.uid || ''))
  onNet('enemyFx', (msg) => onEnemyFx?.(msg))
  engine.addSystem(tickNetDiag)
  engine.addSystem(watchForServer)
}

// --- server: who is in the room ---------------------------------------------------------

/** One synced HeroBody entity as the server sees it. */
type Body = { owner: string; beat: number; silence: number }
/** The ledger's hero: which body speaks for the owner right now. */
type Tracked = { entity: Entity; cid: string; missing: number }
const bodies = new Map<Entity, Body>()
const tracked = new Map<string, Tracked>()
/** A hero whose beat has stopped this long, with no player entity to show for it, is gone. */
const SILENCE_LIMIT = 20
/** A second body for the same owner whose beat has stopped this long is a leftover (scene reload). */
const STALE_BODY_SILENCE = 3
const HEARTBEAT_SECONDS = 15
const VITALS_SECONDS = 2
let heartbeatAge = 0
let vitalsAge = 0

/**
 * May `sender` write a hero entity? Only its owner: the client that created it,
 * and whose address every `id` on it carries. The server itself always may.
 * The SDK asks this for each component write a client sends (PUT or DELETE)
 * before it applies the write or relays it; a refused write is answered with
 * the state the server holds, so the sender's copy snaps back.
 */
function ownsHero(sender: string, createdBy: string, ...ids: Array<string | undefined>): boolean {
  if (!sender || sender === AUTH_SERVER_PEER_ID) return true
  const who = sender.toLowerCase()
  if (createdBy && createdBy !== AUTH_SERVER_PEER_ID && createdBy.toLowerCase() !== who) return false
  return ids.every((id) => id === undefined || id.toLowerCase() === who)
}

/**
 * Relayed cosmetics (impacts, shots, casts, pit fire) go to every client in the
 * room, so one client sending them in a loop would cost everyone. Each sender
 * gets a bucket per message: `burst` sends at once, refilling `perSecond`.
 */
const relayBuckets = new Map<string, { tokens: number; at: number }>()
function relayAllowed(from: string, kind: string, burst: number, perSecond: number): boolean {
  const key = `${kind}:${from.toLowerCase()}`
  const now = Date.now()
  let b = relayBuckets.get(key)
  if (!b) {
    b = { tokens: burst, at: now }
    relayBuckets.set(key, b)
  }
  b.tokens = Math.min(burst, b.tokens + ((now - b.at) / 1000) * perSecond)
  b.at = now
  if (b.tokens < 1) return false
  b.tokens -= 1
  return true
}

function finite(...values: number[]): boolean {
  return values.every((v) => Number.isFinite(v))
}

function bindServer() {
  const reportsWriting = new Set<string>()
  onNet('connectionReport', (msg, context) => {
    if (!context || !hostMode || msg.token.length > 80 || msg.data.length > 2048 || reportsWriting.has(context.from)) return
    if (!relayAllowed(context.from, 'connectionReport', 1, 0.1)) return
    reportsWriting.add(context.from)
    void Storage.player.set(context.from.toLowerCase(), 'lastConnectionReport', { token: msg.token, data: msg.data, received: Date.now() })
      .then(() => { sendNet('connectionReportAck', { token: msg.token }, { to: [context.from] }) })
      .catch(error => console.log('[DG] connection report storage failed', error))
      .finally(() => reportsWriting.delete(context.from))
  })
  onNet('connectionPing', (_msg, context) => {
    if (!context || isSolo() || !relayAllowed(context.from, 'ping', 2, 0.5)) return
    sendNet('connectionPong', { v: 1 }, { to: [context.from] })
  })
  // Only a hero's owner may write its synced body and look (src/shared/heroBody.ts):
  // nobody can move, re-arm or "dodge" another player's hero, nor take down their body.
  HeroBody.validateBeforeChange(({ currentValue, newValue, senderAddress, createdBy }) =>
    ownsHero(senderAddress, createdBy, currentValue?.id, newValue?.id))
  HeroLook.validateBeforeChange(({ entity, senderAddress, createdBy }) =>
    ownsHero(senderAddress, createdBy, HeroBody.getOrNull(entity)?.id))

  onNet('hitEnemy', (msg, context) => {
    if (!context) return
    onHitEnemy?.(context.from.toLowerCase(), msg.i, msg.motion, msg.finisher)
  })
  onNet('impact', (msg, context) => {
    // Relay to the other clients; solo has none (and relaying would loop back here).
    if (!context || isSolo()) return
    if (!finite(msg.x, msg.y, msg.z, msg.vol) || !relayAllowed(context.from, 'impact', 16, 10)) return
    const id = context.from.toLowerCase()
    sendToPhase('impact', { ...msg, id }, partyOf(id))
  })
  onNet('shot', (msg, context) => {
    if (!context || isSolo()) return
    if (!finite(msg.x, msg.y, msg.z, msg.yaw, msg.pitch) || !relayAllowed(context.from, 'shot', 8, 5)) return
    const id = context.from.toLowerCase()
    sendToPhase('shot', { ...msg, id }, partyOf(id))
  })
  onNet('pitEvent', (msg, context) => {
    if (!context || isSolo()) return
    if (!relayAllowed(context.from, 'pitEvent', 6, 2)) return
    if (msg.beat === 'result') metricsUpgrade(context.from, !!msg.success)
    const id = context.from.toLowerCase()
    sendToPhase('pitEvent', { ...msg, id }, partyOf(id))
  })
  onNet('hitSkill', (msg, context) => {
    if (!context) return
    onHitSkill?.(context.from.toLowerCase(), msg.i, msg.skill)
  })
  onNet('skillCast', (msg, context) => {
    if (!context) return
    // The host applies the aura or zone from this too, so a bad or flooded cast is dropped whole.
    if (!finite(msg.x, msg.z, msg.yaw) || !relayAllowed(context.from, 'skillCast', 4, 2)) return
    const id = context.from.toLowerCase()
    onSkillCast?.(id, msg.skill, msg.x, msg.z, msg.yaw)
    if (!isSolo()) sendToPhase('skillCast', { ...msg, id }, partyOf(id))
  })
  onNet('diag', (msg, context) => {
    if (!context) return
    console.log(`[Client ${context.from}] ${msg.note}`)
  })
  engine.addSystem(trackHeroes)
  console.log('[Server] multiplayer room ready')
}

/** Delete a body; the deletion travels through the sync to every client. */
function removeBody(entity: Entity) {
  bodies.delete(entity)
  if (engine.getEntityState(entity) === EntityState.UsedEntity) engine.removeEntity(entity)
}

/**
 * The hero entities arrive through the sync; this is the ledger's view of them:
 * a new body resets its health, and a body whose owner has gone is deleted
 * (the deletion reaches every client through the same sync).
 */
function trackHeroes(dt: number) {
  const span = Number.isFinite(dt) && dt > 0 ? dt : 0
  const present = new Set<string>()
  let withTransform = 0
  for (const [entity, identity] of engine.getEntitiesWith(PlayerIdentityData)) {
    if (!identity.address) continue
    present.add(identity.address.toLowerCase())
    if (Transform.has(entity)) withTransform++
  }

  // Every body in the room, grouped by owner; the freshest beat speaks for them.
  const byOwner = new Map<string, { entity: Entity; hero: HeroView; body: Body }[]>()
  const liveEntities = new Set<Entity>()
  for (const [entity, hero] of heroes()) {
    liveEntities.add(entity)
    const owner = heroOwner(entity, hero)
    let body = bodies.get(entity)
    if (!body) {
      body = { owner, beat: hero.beat, silence: 0 }
      bodies.set(entity, body)
    } else if (hero.beat !== body.beat) {
      body.beat = hero.beat
      body.silence = 0
    } else {
      body.silence += span
    }
    const list = byOwner.get(owner) ?? []
    list.push({ entity, hero, body })
    byOwner.set(owner, list)
  }
  for (const entity of [...bodies.keys()]) if (!liveEntities.has(entity)) bodies.delete(entity)

  for (const [id, list] of byOwner) {
    list.sort((a, b) => a.body.silence - b.body.silence)
    const primary = list[0]
    // A reload leaves the previous session's body behind until the owner takes
    // it down; if they did not, it stops beating and goes here.
    for (const extra of list.slice(1)) {
      if (extra.body.silence >= STALE_BODY_SILENCE) removeBody(extra.entity)
    }
    let t = tracked.get(id)
    if (!t) {
      t = { entity: primary.entity, cid: primary.hero.cid, missing: 0 }
      tracked.set(id, t)
      resetHero(id)
      sendNet('vitals', { id, health: heroHealth(id), max: heroMaxHealth(id) })
      console.log(`[Server] hero ${id} joined as ${primary.hero.cid}; player transform: ${present.has(id) ? 'yes' : 'no'}; heroes: ${tracked.size}`)
      onJoin?.(id)
      continue
    }
    t.entity = primary.entity
    if (primary.hero.cid !== t.cid) {
      // A different character is a fresh hero.
      t.cid = primary.hero.cid
      resetHero(id)
      sendNet('vitals', { id, health: heroHealth(id), max: heroMaxHealth(id) })
    }
    if (present.has(id)) {
      t.missing = 0
      continue
    }
    // The player entity vanished. The runtime takes it away on any comms blip,
    // and a blip is not a leave: the hero is only gone once their own beat has
    // stopped too. Dropping sooner deleted the body for everyone and threw them
    // out of their party while their game was still running.
    t.missing += span
    const gone = primary.body.silence >= SILENCE_LIMIT
    if (!gone) continue
    for (const { entity } of list) removeBody(entity)
    tracked.delete(id)
    dropHero(id)
    onLeave?.(id)
    for (const listener of heroLeaveListeners) listener(id)
    console.log(`[Server] hero ${id} left; heroes: ${tracked.size}`)
  }
  for (const id of [...tracked.keys()]) {
    if (byOwner.has(id)) continue
    // The body went away on its own (owner withdrew it: title screen, character dropped).
    tracked.delete(id)
    dropHero(id)
    onLeave?.(id)
    for (const listener of heroLeaveListeners) listener(id)
    console.log(`[Server] hero ${id} withdrew; heroes: ${tracked.size}`)
  }

  vitalsAge += span
  if (vitalsAge >= VITALS_SECONDS) {
    vitalsAge = 0
    for (const id of tracked.keys()) sendNet('vitals', { id, health: heroHealth(id), max: heroMaxHealth(id) })
  }
  heartbeatAge += span
  if (heartbeatAge >= HEARTBEAT_SECONDS) {
    heartbeatAge = 0
    const cutoff = Date.now() - 5 * 60 * 1000
    for (const [key, bucket] of relayBuckets) if (bucket.at < cutoff) relayBuckets.delete(key)
    console.log(`[Server] heartbeat: ${present.size} player entit(ies), ${withTransform} with transform, ${tracked.size} hero(es)`)
    // Where the runtime says each hero is against where their body says: the two should agree.
    for (const [id, list] of byOwner) {
      const runtime = (() => { const e = playerEntityByAddress(id); return e !== undefined ? Transform.getOrNull(e)?.position : undefined })()
      const b = list[0].hero
      console.log(`[Server]   ${id.slice(0, 8)} runtime ${runtime ? `${runtime.x.toFixed(1)}, ${runtime.z.toFixed(1)}` : 'none'} | body ${b.x.toFixed(1)}, ${b.z.toFixed(1)}`)
    }
  }
}
