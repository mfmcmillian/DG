import { knownHeroVitals } from './allyVitals'
import { HUB } from './partyLookup'
import { AvatarAnchorPointType, AvatarAttach, engine, Entity, PlayerIdentityData, Transform } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { rearmAvatarHiding } from './avatarHiding'
import { crawlerTickNote } from './dungeon/crawlerCamera'
import { isGodotClient } from './explorerAgent'
import { HeroAttackMotion, isRangedAttack, WeaponMotion } from './combatActions'
import { shotProfile, shotProfileForMotion, skillShotProfile } from './heroClasses'
import { skillById } from './shared/skills'
import { launchShot } from './projectiles'
import { EquipmentMotion } from './combatAnimations'
import { fxImpact, fxNumber, fxSlash, fxSound } from './combatFx'
import {
  destroyEquipmentAvatar, getEquipmentLoading, setEquipmentAvatar, setEquipmentMotion, setEquipmentVisible
} from './equipmentAvatar'
import {
  appearanceOf, fullLoadout, heroArmorRankOf, heroOwner, heroWeapon, heroWeaponRank, localAddress, netStatus, playerAddressAsReported,
  playerEntityByAddress, publishDiag, remoteHeroes
} from './multiplayer'
import { setLegendaryAura } from './legendaryAura'
import { legendaryPieces } from './weapons'
import { createHeroNameTag, destroyHeroNameTag, updateHeroNameTag, setNameTagText } from './heroNameTag'
import { heroLevel } from './heroXp'
import { syncNativeExclusions, syncNativeWeapon } from './nativeHero'
import { partyOf } from './partyLookup'
import { GW_REMOTE_BODY_CAP } from './shared/gravewatch'
import { RISING_PARTY } from './shared/levels'
import { HeroView } from './shared/heroBody'
import { DEFAULT_LOADOUTS } from './equipmentCatalog'

/**
 * Another hero's body. The synced HeroBody entity says who and what to show;
 * the body itself is built here, because the renderer's avatar is the only
 * thing that can carry it smoothly and only a local AvatarAttach can ride it.
 */
type Replica = {
  id: string
  /** Rides the remote avatar through the renderer (AvatarAttach). */
  anchor: Entity
  /** The custom body, a child of the anchor; carries the facing correction. */
  root: Entity
  /** The address spelling the anchor is attached with ('' until the renderer reports the avatar). */
  attachedAs: string
  look: string
  /** The clip playing on the body. */
  motion: EquipmentMotion
  /** The clip the owner last wrote, and its restart counter. */
  netMotion: EquipmentMotion
  seq: number
  /**
   * Seconds left in which the owner's own report of a clip we already started
   * from a server verdict (hit, death, revive) is not replayed on top of it.
   */
  echoGrace: number
  /** Seconds until a failed outfit load is requested again. */
  retryIn: number
  /** Owner's heartbeat and how long since it last ticked (a reload can leave two bodies for one owner). */
  beat: number
  silence: number
  /** The body's yaw offset from the native avatar it rides (radians), eased toward its target. */
  turn: number
  /** The lift above the anchor the body was last placed with; re-placed when the client is identified. */
  pivot: number
  /** The synced ranks the aura was last set from (`weaponUp|armorUp`); legendary copies light the body. */
  auraKey: string
  /** Whether the weapon in hand is a legendary copy, for the embers on a native hero's weapon. */
  weaponLegendary: boolean
  /** Billboard over the head: the owner's Decentraland display name. */
  nameTag: Entity
  demonLeft: number
}

/** How fast the lock-on offset eases in and out (1/s); fast enough to read as a turn, not a snap. */
const TURN_RATE = 14

/**
 * Other players' entities cannot be used as Transform parents (the renderer
 * does not expose them to the scene's hierarchy). AvatarAttach with the
 * player's address is the supported way to ride along with them. Its POSITION
 * anchor keeps the old client's pivot, 0.75 m below the feet; the body is
 * raised back onto the ground. The Godot client (the mobile app) anchors
 * POSITION at the avatar node itself, whose origin is the player's feet, so
 * there the same lift would hang the body in the air: no correction.
 */
const ATTACH_PIVOT_CORRECTION = 0.75

/** How far to raise the body above the POSITION anchor on this client; unknown clients get the desktop value. */
function attachPivotCorrection(): number {
  return isGodotClient() ? 0 : ATTACH_PIVOT_CORRECTION
}
const RETRY_SECONDS = 3
const DIAG_SECONDS = 10

const RESET_MOTIONS = new Set<EquipmentMotion>([
  'attack_light', 'attack_light2', 'attack_heavy', 'attack_light3', 'heavy_combo_c', 'leap', 'hit', 'death', 'block', 'dodge_roll',
  'bow_shoot', 'bow_volley', 'bow_bash', 'bow_block', 'cast_bolt', 'cast_nova',
  'fencing', 'flourish_heavy', 'heavy_combo_a', 'menace_enter', 'flourish'
])
/** The light strings; every other melee motion (heavies, skills) sounds heavy. */
const LIGHT_MOTIONS = new Set<EquipmentMotion>(['attack_light', 'attack_light2', 'attack_light3'])
const MELEE_MOTIONS = new Set<EquipmentMotion>(['attack_light', 'attack_light2', 'attack_heavy', 'attack_light3', 'heavy_combo_c', 'leap', 'fencing', 'flourish_heavy', 'heavy_combo_a'])

/** Keyed by the synced hero entity. */
const replicas = new Map<Entity, Replica>()
let systemAdded = false
let diagAge = 0

export function initializeRemotePlayers() {
  if (systemAdded) return
  systemAdded = true
  engine.addSystem(updateRemotePlayers)
}

function lookKey(hero: HeroView) {
  const l = hero.loadout
  return [hero.cid, hero.body, hero.hair, hero.hc, hero.skin, l.head, l.chest, l.shoulders, l.hands, l.legs, l.boots, l.weapon].join('|')
}

function createReplica(id: string, hero: HeroView): Replica {
  const anchor = engine.addEntity()
  Transform.create(anchor)
  const root = engine.addEntity()
  const pivot = attachPivotCorrection()
  Transform.create(root, { parent: anchor, position: Vector3.create(0, pivot, 0) })
  // A hero arriving means a native avatar arrived too; make sure the hide catches it.
  rearmAvatarHiding()
  return {
    id, anchor, root, attachedAs: '', look: '', motion: 'idle', netMotion: 'idle', seq: hero.seq, echoGrace: 0, retryIn: 0,
    beat: hero.beat, silence: 0, turn: 0, pivot, auraKey: '', weaponLegendary: false, nameTag: createHeroNameTag(root), demonLeft: 0
  }
}

function loadOutfit(replica: Replica, hero: HeroView) {
  setEquipmentAvatar(replica.root, hero.cid, fullLoadout(hero), false, { appearance: appearanceOf(hero) })
  replica.retryIn = RETRY_SECONDS
}

function applyMotion(replica: Replica, motion: EquipmentMotion, reset: boolean) {
  replica.motion = motion
  setEquipmentMotion(replica.root, motion, reset)
}

/** A clip started from the server's verdict; the owner will report the same one shortly. */
function presentMotion(replica: Replica, motion: EquipmentMotion) {
  applyMotion(replica, motion, true)
  replica.echoGrace = 0.6
}

function removeReplica(entity: Entity, replica: Replica) {
  syncNativeWeapon(replica.id, undefined, undefined)
  destroyHeroNameTag(replica.nameTag)
  destroyEquipmentAvatar(replica.root)
  engine.removeEntity(replica.root)
  engine.removeEntity(replica.anchor)
  replicas.delete(entity)
}

/** The body speaking for this owner: the one whose heartbeat ticked most recently. */
function replicaByAddress(id: string): Replica | undefined {
  let best: Replica | undefined
  for (const replica of replicas.values()) {
    if (replica.id === id && (!best || replica.silence < best.silence)) best = replica
  }
  return best
}

export function presentRemoteDemonForm(id: string, seconds: number, scale: number) {
  const replica = replicaByAddress(id)
  if (!replica) return
  replica.demonLeft = Math.max(replica.demonLeft, seconds)
  setEquipmentAvatar(replica.root, 'dk-demon', { ...DEFAULT_LOADOUTS.vanguard, weapon: 'dk-halberd-01' }, false)
  Transform.getMutable(replica.root).scale = Vector3.create(scale, scale, scale)
  applyMotion(replica, 'idle', true)
}

export function clearRemoteDemonForms() {
  for (const replica of replicas.values()) {
    if (replica.demonLeft <= 0) continue
    replica.demonLeft = 0
    replica.look = ''
    Transform.getMutable(replica.root).scale = Vector3.One()
  }
}

/** Into (-PI, PI], so easing between yaws takes the short way round. */
function wrapAngle(a: number) {
  return a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI))
}

function playerYaw(entity: Entity) {
  const rotation = Transform.getOrNull(entity)?.rotation
  if (!rotation) return 0
  return Quaternion.toEulerAngles(rotation).y * Math.PI / 180
}

/** Chest height above the remote avatar the renderer is driving. */
function remoteChest(id: string): Vector3 | undefined {
  const entity = playerEntityByAddress(id)
  const position = entity !== undefined ? Transform.getOrNull(entity)?.position : undefined
  return position ? Vector3.add(position, Vector3.create(0, 1.9, 0)) : undefined
}

/** An enemy blow the host resolved against another hero. */
export function presentRemoteHit(id: string, damage: number, health: number, stagger: number, blocked: boolean, dodged: boolean) {
  const replica = replicaByAddress(id)
  const at = remoteChest(id)
  if (blocked) {
    if (at) {
      fxNumber(at, 'Blocked', 'blocked')
      fxImpact(Vector3.add(at, Vector3.create(0, -0.7, 0)), false, true)
    }
    fxSound('block', 0.5)
    return
  }
  if (dodged) {
    if (at) fxNumber(at, 'Dodged', 'note')
    return
  }
  if (at) {
    fxNumber(at, `-${damage}`, 'player')
    fxImpact(Vector3.add(at, Vector3.create(0, -0.7, 0)), health <= 0, false)
  }
  if (replica && (health <= 0 || stagger > 0)) presentMotion(replica, health <= 0 ? 'death' : 'hit')
  fxSound(health <= 0 ? 'death' : 'hurt', 0.6)
}

export function presentRemoteHeal(id: string, amount: number) {
  const at = remoteChest(id)
  if (at && amount > 0) fxNumber(at, `+${Math.round(amount)}`, 'heal')
}

export function presentRemoteRevive(id: string) {
  const replica = replicaByAddress(id)
  if (replica && replica.motion === 'death') presentMotion(replica, 'idle')
}

/**
 * Another hero fired. The projectile flies here for show only; whatever it
 * hits is settled by the host and arrives through the enemy snapshot.
 */
export function presentRemoteShot(p: { id: string; motion: string; x: number; y: number; z: number; yaw: number; pitch: number }) {
  // A skill's shot travels as `skill:<id>`: the skill knows its own missile.
  if (p.motion.startsWith('skill:')) {
    const def = skillById(p.motion.slice(6))
    const profile = def ? skillShotProfile(def) : undefined
    if (!def || !profile) return
    launchShot({ origin: Vector3.create(p.x, p.y, p.z), yaw: p.yaw, pitch: p.pitch, profile, skillId:(def.cls==='bow'||def.cls==='magic')?def.id:undefined, motion: def.motion as HeroAttackMotion, finisher: false })
    return
  }
  const motion = p.motion as HeroAttackMotion
  if (!isRangedAttack(motion)) return
  const replica = replicaByAddress(p.id)
  const cid = replica ? heroCidOf(replica) : undefined
  const profile = shotProfile(cid, motion) ?? shotProfileForMotion(motion)
  if (!profile) return
  launchShot({ origin: Vector3.create(p.x, p.y, p.z), yaw: p.yaw, pitch: p.pitch, profile, motion, finisher: false, weapon: heroWeapon(p.id) })
}

/** The character the replica's look key was built from. */
function heroCidOf(replica: Replica): string | undefined {
  return replica.look.split('|')[0] || undefined
}

/** The `cap` heroes of `phase` closest to us, by their published position. */
function nearestHeroes(phase: string, cap: number): Set<string> {
  const me = Transform.getOrNull(engine.PlayerEntity)?.position
  const ranked: Array<[string, number]> = []
  for (const [entity, hero] of remoteHeroes()) {
    const id = heroOwner(entity, hero)
    if (partyOf(id) !== phase) continue
    const dx = me ? hero.x - me.x : 0
    const dz = me ? hero.z - me.z : 0
    ranked.push([id, dx * dx + dz * dz])
  }
  ranked.sort((a, b) => a[1] - b[1])
  return new Set(ranked.slice(0, cap).map(([id]) => id))
}

function updateRemotePlayers(dt: number) {
  const live = new Set<Entity>()
  let attached = 0
  let ready = 0
  const natives: string[] = []
  const myPhase = partyOf(localAddress())
  // The Rising puts everyone in one yard: a phone cannot draw forty bodies, so
  // only the nearest few are drawn in full and the rest are name tags.
  const near = myPhase === RISING_PARTY ? nearestHeroes(myPhase, GW_REMOTE_BODY_CAP) : undefined
  for (const [entity, hero] of remoteHeroes()) {
    live.add(entity)
    const id = heroOwner(entity, hero)
    let replica = replicas.get(entity)
    if (!replica) {
      replica = createReplica(id, hero)
      replicas.set(entity, replica)
    }
    if (hero.beat !== replica.beat) {
      replica.beat = hero.beat
      replica.silence = 0
    } else {
      replica.silence += dt
    }
    if (replica.demonLeft > 0) {
      replica.demonLeft = Math.max(0, replica.demonLeft - Math.max(0, dt))
      if (replica.demonLeft === 0) {
        replica.look = ''
        Transform.getMutable(replica.root).scale = Vector3.One()
      }
    }
    const look = lookKey(hero)
    if (replica.demonLeft <= 0 && look !== replica.look) {
      replica.look = look
      loadOutfit(replica, hero)
    }
    // Legendary copies, as the owner's synced ranks declare them (the ids alone say nothing of rank).
    const auraKey = `${look}|${hero.weaponUp}|${hero.armorUp}`
    if (auraKey !== replica.auraKey) {
      replica.auraKey = auraKey
      const armorRank = heroArmorRankOf(id)
      const weaponRank = heroWeaponRank(id)
      const loadout = fullLoadout(hero)
      const { weapon, pieces } = legendaryPieces(loadout, (item) => (item === loadout.weapon ? weaponRank : armorRank(item)))
      replica.weaponLegendary = weapon
      setLegendaryAura(replica.root, weapon, pieces)
    }

    // Ride the renderer's avatar, addressed exactly as the renderer spells it.
    // Until the renderer shows one there is nothing to stand next to, so the body waits unseen.
    const avatar = playerEntityByAddress(id)
    const reported = avatar !== undefined ? playerAddressAsReported(id) : undefined
    if (reported && replica.attachedAs !== reported) {
      replica.attachedAs = reported
      AvatarAttach.createOrReplace(replica.anchor, { avatarId: reported, anchorPointId: AvatarAnchorPointType.AAPT_POSITION })
    }
    if (reported) attached++
    // The explorer names itself a moment after the first heroes appear.
    const pivot = attachPivotCorrection()
    if (pivot !== replica.pivot) {
      replica.pivot = pivot
      Transform.getMutable(replica.root).position = Vector3.create(0, pivot, 0)
    }

    // Follow the owner's clip. A new `seq` restarts it even when the name did not
    // change (two hits in a row). A clip we already started from the server's
    // verdict is left alone when the owner's own report of it arrives.
    replica.echoGrace = Math.max(0, replica.echoGrace - dt)
    const motion = hero.motion as EquipmentMotion
    const restart = hero.seq !== replica.seq
    if (motion !== replica.netMotion || restart) {
      replica.netMotion = motion
      replica.seq = hero.seq
      if (!(replica.echoGrace > 0 && motion === replica.motion)) {
        applyMotion(replica, motion, restart && RESET_MOTIONS.has(motion))
        // Swings are heard only from heroes in our own phase: a party fighting
        // through its own dungeon in these same metres is out of earshot.
        const heard = restart && partyOf(id) === myPhase
        if (heard && MELEE_MOTIONS.has(motion)) {
          fxSlash(replica.root, motion as WeaponMotion, hero.loadout.weapon)
          fxSound(LIGHT_MOTIONS.has(motion) ? 'swing_light' : 'swing_heavy', 0.55)
        } else if (heard && motion === 'bow_bash') {
          fxSound('swing_light', 0.55)
        }
      }
    }

    const loading = getEquipmentLoading(replica.root)
    if (loading === 'error') {
      replica.retryIn -= dt
      if (replica.retryIn <= 0) loadOutfit(replica, hero)
    }
    const loaded = loading === 'ready'
    if (loaded) ready++
    // Only the owner's freshest body is shown; a leftover from their previous
    // session is hidden until the server takes it down. Heroes in another
    // party's run share these 96 m with us but are in their own phase: unseen.
    const shown = loaded && !!reported && replicaByAddress(id) === replica && partyOf(id) === myPhase
    // A hero fighting as their own avatar: the renderer shows them and plays
    // their clips; we show no body and no tag of our own, only their weapon.
    const speaking = replicaByAddress(id) === replica
    const native = hero.native && !!reported && speaking && partyOf(id) === myPhase
    if (native && reported) natives.push(reported)
    setEquipmentVisible(replica.root, shown && !native && (!near || near.has(id)))
    const rescuable = myPhase !== HUB && partyOf(id) === myPhase && knownHeroVitals(id)?.health === 0
    if (rescuable) setNameTagText(replica.nameTag, 'ALLY DOWN\nStand nearby for 3 seconds to revive', shown || native, Color4.create(1, .82, .3, 1))
    else {
      setNameTagText(replica.nameTag, '', false, Color4.create(.93, .82, .52, 1))
      updateHeroNameTag(replica.nameTag, id, shown && !native, heroLevel(id, hero.cid))
    }
    if (speaking) syncNativeWeapon(id, native ? reported : undefined, hero.loadout.weapon, replica.weaponLegendary)
    // The anchor turns with the native avatar, which the renderer interpolates
    // smoothly; the body normally adds nothing, so a turn shows the instant the
    // avatar makes it. Only while the owner is locked on does the body take the
    // published facing instead, eased in and out: that yaw is relayed and lags a
    // turn by a round trip, which read as a jitter when it was applied always.
    const baseYaw = avatar !== undefined && reported ? playerYaw(avatar) : 0
    const target = hero.lock ? wrapAngle(hero.f - baseYaw) : 0
    const ease = 1 - Math.exp(-(Number.isFinite(dt) && dt > 0 ? dt : 0) * TURN_RATE)
    replica.turn = wrapAngle(replica.turn + wrapAngle(target - replica.turn) * ease)
    Transform.getMutable(replica.root).rotation = Quaternion.fromEulerDegrees(0, (replica.turn * 180) / Math.PI, 0)
  }
  for (const [entity, replica] of [...replicas]) {
    if (!live.has(entity)) removeReplica(entity, replica)
  }
  syncNativeExclusions(natives)

  diagAge += Number.isFinite(dt) && dt > 0 ? dt : 0
  if (diagAge >= DIAG_SECONDS) {
    diagAge = 0
    let identities = 0
    for (const _ of engine.getEntitiesWith(PlayerIdentityData)) identities++
    const camera = crawlerTickNote()
    const note = `${netStatus()}; players seen by renderer: ${identities}; bodies: ${replicas.size} (${ready} loaded, ${attached} attached)${camera ? `; ${camera}` : ''}`
    console.log(`[DG] ${note}`)
    publishDiag(note)
  }
}
