import { engine, executeTask, InputModifier } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { attackRange, CombatPose, facesCombatant, HeroAttackMotion, isRangedAttack } from './combatActions'
import { COURTYARD } from './courtyard'
import { loadDungeon } from './dungeon'
import { snapCrawlerCameraToPlayer } from './dungeon/crawlerCamera'
import { endPlayerDemonForm, getPlayerCombatPose, getPlayerVitals, setPlayerFacingOverride, setPlayerStepIn } from './playerCharacter'
import { beginSceneTransition, sceneTransitionActive } from './sceneTransitionUi'
import { knownHeroVitals } from './allyVitals'
import { heroOwner, heroPosition, localAddress, remoteHeroes } from './multiplayer'
import { onNet, sendNet } from './net'
import { closeLobby } from './party'
import { setPartyOverride } from './partyLookup'
import { preparePlayerForCameraReturn } from './playerPlacement'
import { applyCameraSetting } from './settings'
import { HUB_LEVEL, PVP_LEVEL } from './shared/levels'
import { AttackContext, setHealthOverride } from './roamingCombat'
import { SkillDef } from './shared/skills'
import { clearRemoteDemonForms } from './remotePlayers'

export type PvpPhase = '' | 'countdown' | 'fight' | 'overtime' | 'round' | 'done'
export type PvpState = {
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
  queue1: 0, queue2: 0, queuedMode: 0, queueWait: 0, mode: 0, id: '', phase: '', round: 0, scoreA: 0, scoreB: 0,
  left: 0, boundary: 0, winner: 0, rematch: 0, members: [], teamA: [], teamB: [], activeIds: [], activeMatches: []
}
const phases = new Map<string, string>()
const PVP_HEALTH = 120
let initialized = false
let appliedMatch = ''
let placedRound = 0
let controlsLocked = false

export function getPvpState(): Readonly<PvpState> {
  return state
}

export function pvpActive(): boolean {
  return !!state.id && state.members.includes(localAddress())
}

export function pvpFighting(): boolean {
  return pvpActive() && (state.phase === 'fight' || state.phase === 'overtime')
}

export function togglePvpQueue(mode: 1 | 2) {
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
  return state.members.filter((id) => !mine.includes(id))
}

function targetPose(id: string): CombatPose | undefined {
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
    if ((knownHeroVitals(id)?.health ?? 1) <= 0) continue
    const pose = targetPose(id)
    if (!pose) continue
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
  if (!pvpFighting()) return false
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
  if (!pvpFighting()) return false
  const attacker = getPlayerCombatPose()
  if (!attacker || getPlayerVitals().health <= 0) return true
  if (context.skill) {
    const target = bestOpponent(attacker, skillRange(context.skill), -0.05)
    const aim = target?.pose.position ?? Vector3.create(
      attacker.position.x + Math.sin(attacker.facing) * Math.max(1, skillRange(context.skill)),
      attacker.position.y,
      attacker.position.z + Math.cos(attacker.facing) * Math.max(1, skillRange(context.skill))
    )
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
  const x = teamA ? 31 : 65
  const z = slot === 0 ? 35 : 51
  return {
    at: Vector3.create(x, COURTYARD.characterFloorY, z),
    look: Vector3.create(teamA ? 48 : 48, COURTYARD.characterFloorY + 1.2, z)
  }
}

function placeForRound() {
  if (!pvpActive() || state.round <= 0 || placedRound === state.round) return
  placedRound = state.round
  const spawn = spawnFor(localAddress())
  executeTask(async () => {
    try {
      endPlayerDemonForm()
      clearRemoteDemonForms()
      await preparePlayerForCameraReturn(spawn.at, spawn.look)
      snapCrawlerCameraToPlayer()
      sendNet('pvpAct', { action: 'ready' })
    } catch (error) {
      console.log('[PvP] round placement failed', error)
    }
  })
}

function enterArena() {
  const match = state.id
  appliedMatch = match
  placedRound = 0
  closeLobby()
  beginSceneTransition('THE ANTROM ARENA', async () => {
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
  const was = state.id
  Object.assign(state, {
    ...msg,
    phase: (msg.phase === 'countdown' || msg.phase === 'fight' || msg.phase === 'overtime' || msg.phase === 'round' || msg.phase === 'done' ? msg.phase : '') as PvpPhase,
    members: msg.members.map((id) => id.toLowerCase()),
    teamA: msg.teamA.map((id) => id.toLowerCase()),
    teamB: msg.teamB.map((id) => id.toLowerCase()),
    activeIds: msg.activeIds.map((id) => id.toLowerCase()),
    activeMatches: [...msg.activeMatches]
  })
  phases.clear()
  for (let i = 0; i < state.activeIds.length; i++) phases.set(state.activeIds[i], state.activeMatches[i] ?? '')
  if (!was && state.id) {
    setHealthOverride(PVP_HEALTH)
    enterArena()
  } else if (was && !state.id) {
    setHealthOverride(undefined)
    returnToHall()
  }
}

function update() {
  // The transition owns the shared input lock until the Arena has fully appeared.
  if (sceneTransitionActive()) return
  if (!pvpActive()) {
    setLocked(false)
    return
  }
  setLocked(state.phase !== 'fight' && state.phase !== 'overtime' && state.phase !== 'done')
  if (state.phase === 'countdown') placeForRound()
}

export function initializePvp() {
  if (initialized) return
  initialized = true
  setPartyOverride((id) => phases.get(id.toLowerCase()))
  onNet('pvpState', applyState)
  engine.addSystem(update)
}
