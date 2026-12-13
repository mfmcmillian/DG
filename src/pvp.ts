import { inPvpBase, pvpPathClear } from './shared/pvpMap'
import { GuideInput, guideBearing, observePvpGuide, pvpGuide, resetPvpGuide } from './pvpGuidance'
import { fxSound } from './combatFx'
import { heroClassOf } from './heroClasses'
import { AUTH_SERVER_PEER_ID } from '@dcl/sdk/network/message-bus-sync'
import { BattleObject, BattleEvent, matchHealth, spawnPoint, canAttackObject } from './shared/pvpBattle'
import { clearBattleView, renderBattleObjects, updateBattleGuideView, updateBattleMotion } from './pvpBattleView'
import { engine, executeTask, InputModifier, Transform } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { attackRange, CombatPose, facesCombatant, HeroAttackMotion, isRangedAttack } from './combatActions'
import { COURTYARD } from './courtyard'
import { loadDungeon } from './dungeon'
import { snapCrawlerCameraToPlayer } from './dungeon/crawlerCamera'
import { getPlayerCharacterState, resetPlayerMatchCombat, endPlayerDemonForm, getPlayerCombatPose, getPlayerVitals, setPlayerFacingOverride, setPlayerStepIn } from './playerCharacter'
import { beginSceneTransition, sceneTransitionActive } from './sceneTransitionUi'
import { knownHeroVitals } from './allyVitals'
import { heroOwner, heroPosition, localAddress, remoteHeroes } from './multiplayer'
import { isSolo, onNet, sendNet } from './net'
import { closeLobby } from './party'
import { setPartyOverride } from './partyLookup'
import { preparePlayerForCameraReturn } from './playerPlacement'
import { applyCameraSetting } from './settings'
import { HUB_LEVEL, PVP_LEVEL } from './shared/levels'
import { AttackContext, setHealthOverride } from './roamingCombat'
import { SkillDef, skillsFor } from './shared/skills'
import { clearRemoteDemonForms, presentRemoteShot } from './remotePlayers'

export type PvpPhase = '' | 'countdown' | 'fight' | 'overtime' | 'round' | 'done'
export type PvpState = {
  revision: number
  queue4: number
  battle: string
  queue1: number
  queue2: number
  queuedMode: number
  queueWait: number
  mode: number
  id: string
  phase: PvpPhase
  round: number
  scoreA: number
  scoreB: number
  left: number
  boundary: number
  winner: number
  rematch: number
  members: string[]
  teamA: string[]
  teamB: string[]
  activeIds: string[]
  activeMatches: string[]
}

const state: PvpState = {
  revision: 0, queue4: 0, battle: '', queue1: 0, queue2: 0, queuedMode: 0, queueWait: 0, mode: 0, id: '', phase: '', round: 0, scoreA: 0, scoreB: 0,
  left: 0, boundary: 0, winner: 0, rematch: 0, members: [], teamA: [], teamB: [], activeIds: [], activeMatches: []
}
const phases = new Map<string, string>()
let initialized = false
let appliedMatch = ''
let placedRound = 0
let placementPending = false
let controlsLocked = false

type BattlePlayer = { id: string; ready: boolean; connected: boolean; protected: boolean; shield: number; health: number; max: number; level: number; xp: number; boost: string; boostLeft: number; respawn: number; serial: number }
let readyRetry = 0
let snapshotAge = 0
export function pvpConnectionDelayed() { return pvpActive() && snapshotAge > 3 }
let battlefield: { endReason: string; canRematch: boolean; ready: number; events: BattleEvent[]; objects: BattleObject[]; players: BattlePlayer[]; clock: number } = { endReason: "", canRematch: false, ready: 0, events: [], objects: [], players: [], clock: 0 }
let respawnSerial = 0
export function pvpGuideInput(): GuideInput {
  return { key: `${state.id}:${state.round}`, phase: state.phase, clock: battlefield.clock, left: state.left,
    team: state.teamA.includes(localAddress()) ? 1 : 2, scoreA: state.scoreA, scoreB: state.scoreB,
    objects: battlefield.objects, player: myBattleProgress(), position: getPlayerCombatPose()?.position }
}
export function pvpGuideDirection(target: BattleObject) {
  const p = getPlayerCombatPose()?.position
  const camera = Transform.getOrNull(engine.CameraEntity)
  if (!p) return ''
  const dx = target.x - p.x, dz = target.z - p.z, meters = Math.round(Math.hypot(dx, dz))
  if (meters < 3) return 'HERE'
  if (!camera) return `${meters} m away`
  const forward = Vector3.rotate(Vector3.Forward(), camera.rotation)
  const right = Vector3.rotate(Vector3.Right(), camera.rotation)
  return `${guideBearing(dx, dz, forward, right)} · ${meters} m`
}

export function getBattlefield() { return battlefield }
export function myBattleProgress() { return battlefield.players.find(p => p.id === localAddress()) }
export function pvpLevel() { return myBattleProgress()?.level ?? 1 }
export function inPvpSpawn() {
  const p = getPlayerCombatPose()?.position
  return pvpActive() && !!p && inPvpBase(p, state.teamA.includes(localAddress()) ? 1 : 2)
}
export function claimPvpChest(id: string) { sendNet('pvpAct', { action: `chest:${id}` }) }
export function nearestPvpChest(): BattleObject | undefined {
  const p = getPlayerCombatPose()?.position
  return p && battlefield.objects.find(o => o.kind === 'chest' && o.hp > 0 && Math.hypot(o.x - p.x, o.z - p.z) <= 2.8 &&
    !battlefield.objects.some(m => m.id.startsWith(`monster:${o.id.split(':').slice(1).join(':')}:`) && m.hp > 0))
}
export function respawnInPvp(): boolean {
  if (!pvpActive()) return false
  const spawn = spawnFor(localAddress())
  executeTask(async () => { await preparePlayerForCameraReturn(spawn.at, spawn.look); snapCrawlerCameraToPlayer() })
  return true
}

export function getPvpState(): Readonly<PvpState> {
  return state
}

export function pvpActive(): boolean {
  return !!state.id && state.members.includes(localAddress())
}

export function pvpFighting(): boolean {
  return pvpActive() && (state.phase === 'fight' || state.phase === 'overtime')
}

export function togglePvpQueue(mode: 2 | 4) {
  sendNet('pvpAct', { action: state.queuedMode === mode ? 'leave' : `queue${mode}` })
}

export function startCustomPvp(teamA: readonly string[]) {
  sendNet('pvpAct', { action: `custom:${teamA.map((id) => id.toLowerCase()).join(',')}` })
}

export function leavePvp() {
  sendNet('pvpAct', { action: 'leave' })
}

export function rematchPvp() {
  sendNet('pvpAct', { action: 'rematch' })
}

export function returnFromPvp() {
  sendNet('pvpAct', { action: 'return' })
}

function myTeam(): string[] {
  const me = localAddress()
  return state.teamA.includes(me) ? state.teamA : state.teamB
}

export function pvpOpponents(): string[] {
  if (!pvpActive()) return []
  const mine = myTeam()
  return [...state.members.filter((id) => !mine.includes(id)), ...battlefield.objects.filter(o => canAttackObject(o, state.teamA.includes(localAddress()) ? 1 : 2)).map(o => o.id)]
}

function targetPose(id: string): CombatPose | undefined {
  const object = battlefield.objects.find(o => o.id === id)
  if (object) return { position: Vector3.create(object.x, getPlayerCombatPose()?.position.y ?? COURTYARD.characterFloorY, object.z), facing: object.facing }
  const position = heroPosition(id)
  if (!position) return undefined
  for (const [entity, hero] of remoteHeroes()) {
    if (heroOwner(entity, hero) === id) return { position, facing: hero.f }
  }
  return { position, facing: 0 }
}

function bestOpponent(attacker: CombatPose, range: number, minDot: number): { id: string; pose: CombatPose; distance: number } | undefined {
  let best: { id: string; pose: CombatPose; distance: number } | undefined
  for (const id of pvpOpponents()) {
    if (!battlefield.objects.some(o => o.id === id) && (knownHeroVitals(id)?.health ?? 1) <= 0) continue
    const pose = targetPose(id)
    if (!pose || !pvpPathClear(attacker.position, pose.position)) continue
    const dx = pose.position.x - attacker.position.x
    const dz = pose.position.z - attacker.position.z
    const distance = Math.hypot(dx, dz)
    if (distance > range || !facesCombatant(attacker, pose, minDot)) continue
    if (!best || distance < best.distance) best = { id, pose, distance }
  }
  return best
}

function skillRange(def: SkillDef): number {
  const effect = def.effect
  if (effect.kind === 'strike') return effect.range + effect.carry
  if (effect.kind === 'shot' || effect.kind === 'line') return effect.range
  if (effect.kind === 'zone') return effect.at === 'self' ? effect.radius : effect.aimRange + effect.radius
  if (effect.kind === 'drain') return effect.aimRange + effect.radius
  return 0
}

/** Called before the local swing: face and step toward the nearest opposing hero. */
export function pvpAttackStart(motion: HeroAttackMotion, context: AttackContext): boolean {
  if (!pvpActive()) return false
  if (!pvpFighting()) return true
  const attacker = getPlayerCombatPose()
  if (!attacker || getPlayerVitals().health <= 0) return true
  if (context.skill) {
    const effect = context.skill.effect
    const target = bestOpponent(attacker, skillRange(context.skill), effect.kind === 'aura' || effect.kind === 'summon' || effect.kind === 'transform' ? -1 : 0.1)
    if (target) {
      setPlayerFacingOverride(Math.atan2(target.pose.position.x - attacker.position.x, target.pose.position.z - attacker.position.z))
      if (effect.kind === 'strike' && effect.carry > 0) {
        setPlayerStepIn(Math.min(effect.carry, Math.max(0, target.distance - effect.range + 0.2)))
      }
    }
    return true
  }
  const ranged = isRangedAttack(motion)
  const target = bestOpponent(attacker, attackRange(motion) + 1.3, ranged ? 0.45 : 0.2)
  if (!target) return true
  setPlayerFacingOverride(Math.atan2(target.pose.position.x - attacker.position.x, target.pose.position.z - attacker.position.z))
  if (!ranged) setPlayerStepIn(Math.min(1.3, Math.max(0, target.distance - Math.min(1.65, attackRange(motion) - 0.15))))
  return true
}

/** Called on the contact frame; the host independently checks this target and blow. */
export function pvpAttackContact(motion: HeroAttackMotion, context: AttackContext): boolean {
  if (!pvpActive()) return false
  if (!pvpFighting()) return true
  const attacker = getPlayerCombatPose()
  if (!attacker || getPlayerVitals().health <= 0) return true
  if (context.skill) {
    const target = bestOpponent(attacker, skillRange(context.skill), -0.05)
    const aim = target?.pose.position ?? Vector3.create(
      attacker.position.x + Math.sin(attacker.facing) * Math.max(1, skillRange(context.skill)),
      attacker.position.y,
      attacker.position.z + Math.cos(attacker.facing) * Math.max(1, skillRange(context.skill))
    )
    if (context.skill.effect.kind === 'shot') presentRemoteShot({ id: localAddress(), motion: `skill:${context.skill.id}`,
      x: attacker.position.x, y: attacker.position.y + 1.15, z: attacker.position.z,
      yaw: Math.atan2(aim.x - attacker.position.x, aim.z - attacker.position.z), pitch: 0 })
    sendNet('pvpSkill', {
      skill: context.skill.id,
      target: target?.id ?? '',
      x: aim.x,
      z: aim.z,
      yaw: attacker.facing
    })
    return true
  }
  const target = bestOpponent(attacker, attackRange(motion) + 0.8, isRangedAttack(motion) ? 0.35 : 0.15)
  // A local projectile must appear even on a miss; the server still owns damage.
  if (isRangedAttack(motion)) {
    const aim = target?.pose.position
    presentRemoteShot({ id: localAddress(), motion, x: attacker.position.x, y: attacker.position.y + 1.15,
      z: attacker.position.z, yaw: aim ? Math.atan2(aim.x - attacker.position.x, aim.z - attacker.position.z) : attacker.facing, pitch: 0 })
  }
  if (target) sendNet('pvpHit', { target: target.id, motion, finisher: !!context.finisher })
  return true
}

export function pvpEnemyWithin(range: number): boolean | undefined {
  if (!pvpFighting()) return undefined
  const attacker = getPlayerCombatPose()
  return !!attacker && !!bestOpponent(attacker, range, -0.15)
}

function spawnFor(id: string): { at: Vector3; look: Vector3 } {
  const teamA = state.teamA.includes(id)
  const team = teamA ? state.teamA : state.teamB
  const slot = Math.max(0, team.indexOf(id))
  const { x, z } = spawnPoint(teamA ? 1 : 2, slot, team.length)
  return {
    at: Vector3.create(x, COURTYARD.characterFloorY, z),
    look: Vector3.create(teamA ? 48 : 48, COURTYARD.characterFloorY + 1.2, z)
  }
}

function placeForRound() {
  if (!pvpActive() || state.round <= 0 || placedRound === state.round) return
  placedRound = state.round
  placementPending = true
  const spawn = spawnFor(localAddress())
  executeTask(async () => {
    try {
      resetPlayerMatchCombat()
      endPlayerDemonForm()
      clearRemoteDemonForms()
      await preparePlayerForCameraReturn(spawn.at, spawn.look)
      snapCrawlerCameraToPlayer()
      sendNet('pvpAct', { action: 'ready' })
    } catch (error) {
      placedRound = 0
      console.log('[PvP] round placement failed', error)
    } finally { placementPending = false }
  })
}

function enterArena() {
  const match = state.id
  appliedMatch = match
  placedRound = 0
  closeLobby()
  beginSceneTransition('THE ANTROM ARENA', async () => {
    resetPlayerMatchCombat()
    loadDungeon(PVP_LEVEL.seed, PVP_LEVEL.style)
    applyCameraSetting()
    const spawn = spawnFor(localAddress())
    await preparePlayerForCameraReturn(spawn.at, spawn.look)
    placedRound = state.round
    snapCrawlerCameraToPlayer()
    sendNet('pvpAct', { action: 'ready' })
  })
}

function returnToHall() {
  appliedMatch = ''
  clearBattleView()
  resetPvpGuide()
  battlefield = { endReason: "", canRematch: false, ready: 0, events: [], objects: [], players: [], clock: 0 }
  placedRound = 0
  setLocked(false)
  beginSceneTransition('THE HALL OF ANTROM', async () => {
    loadDungeon(HUB_LEVEL.seed, HUB_LEVEL.style)
    applyCameraSetting()
    await preparePlayerForCameraReturn(Vector3.create(45.5, 0.3, 68), Vector3.create(45.5, 1.5, 58))
    snapCrawlerCameraToPlayer()
  })
}

function setLocked(locked: boolean) {
  const input = InputModifier.getOrNull(engine.PlayerEntity)
  const disableAll = input?.mode?.$case === 'standard' && !!input.mode.standard.disableAll
  if (locked) {
    controlsLocked = true
    // Transition cleanup can remove the shared modifier while the ready countdown still owns it.
    if (!disableAll) InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableAll: true }) })
    return
  }
  // Never delete a lock owned by a menu, cinematic or transition.
  if (!controlsLocked) return
  controlsLocked = false
  if (disableAll) InputModifier.deleteFrom(engine.PlayerEntity)
}

function applyState(msg: Omit<PvpState, 'phase'> & { phase: string }) {
  if (!Number.isFinite(msg.revision) || msg.revision <= state.revision) return
  let incoming = battlefield
  try { if (msg.battle) incoming = JSON.parse(msg.battle) } catch { return }
  snapshotAge = 0
  const was = state.id
  const previousRound = state.round
  Object.assign(state, {
    ...msg,
    phase: (msg.phase === 'countdown' || msg.phase === 'fight' || msg.phase === 'overtime' || msg.phase === 'round' || msg.phase === 'done' ? msg.phase : '') as PvpPhase,
    members: msg.members.map((id) => id.toLowerCase()),
    teamA: msg.teamA.map((id) => id.toLowerCase()),
    teamB: msg.teamB.map((id) => id.toLowerCase()),
    activeIds: msg.activeIds.map((id) => id.toLowerCase()),
    activeMatches: [...msg.activeMatches]
  })
  battlefield = incoming
  if (was !== state.id || previousRound !== state.round) respawnSerial = 0
  if (state.id && observePvpGuide(pvpGuideInput(), skillsFor(heroClassOf(getPlayerCharacterState().characterId).id).map(s => s.name))) fxSound('reveal', 0.22)
  if (state.id) {
    setHealthOverride(matchHealth(pvpLevel()))
    const serial = myBattleProgress()?.serial ?? 0
    if (serial > respawnSerial) { respawnSerial = serial; respawnInPvp() }
    if (was === state.id && !sceneTransitionActive()) renderBattleObjects(battlefield.objects, battlefield.clock, claimPvpChest, state.teamA.includes(localAddress()) ? 1 : 2, getPlayerCombatPose()?.position)
  }
  phases.clear()
  for (let i = 0; i < state.activeIds.length; i++) phases.set(state.activeIds[i], state.activeMatches[i] ?? '')
  if (state.id && was !== state.id) {
    setHealthOverride(matchHealth(pvpLevel()))
    enterArena()
  } else if (was && !state.id) {
    setHealthOverride(undefined)
    returnToHall()
  }
}

function update(dt: number) {
  if (Number.isFinite(dt) && dt > 0) snapshotAge += dt
  // The transition owns the shared input lock until the Arena has fully appeared.
  if (sceneTransitionActive()) return
  if (!pvpActive()) {
    setLocked(false)
    return
  }
  setLocked(state.phase === 'countdown')
  if (state.phase === 'countdown') {
    placeForRound()
    readyRetry -= dt
    if (!placementPending && placedRound === state.round && !myBattleProgress()?.ready && readyRetry <= 0) {
      readyRetry = 2
      sendNet('pvpAct', { action: 'ready' })
    }
  } else readyRetry = 0
  updateBattleMotion(dt)
  const cue = pvpGuide(pvpGuideInput())
  updateBattleGuideView(dt, state.phase === 'fight' && !myBattleProgress()?.respawn ? cue.target : undefined, cue.kind)
}

export function initializePvp() {
  if (initialized) return
  initialized = true
  setPartyOverride((id) => phases.get(id.toLowerCase()))
  // Room already authenticates server replies and invokes client handlers without context.
  onNet('pvpState', (msg, ctx) => { if (isSolo() || !ctx || ctx.from === AUTH_SERVER_PEER_ID) applyState(msg) })
  engine.addSystem(update)
}
