import { engine } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { attackCanReach, facesCombatant, HeroAttackMotion, isHeavyMotion, isRangedAttack, resolveCombatHit, resolveSkillHit, STAMINA } from './combatActions'
import {
  applyBuff, buffMight, healHero, heroDownFor, heroHealth, heroMaxHealth, reviveHero, setDeathMetricsPolicy, setMaxHealthPolicy, strikeHero
} from './heroVitals'
import {
  allFighters, heroCharacters, heroPosition, heroWeapon, heroWeaponRank
} from './multiplayer'
import { onNet, sendNet } from './net'
import { leavePartyForActivity, openActivityGroup } from './partyServer'
import { HUB, partyOf, setPartyOverride } from './partyLookup'
import { weaponStats } from './weapons'
import { DEMON_FORM_CLASS, heroClassOf } from './heroClasses'
import { SkillDef, skillById } from './shared/skills'
import { PIT_ARENA } from './dungeon/pit'
import { metricsPvpCombat, metricsPvpDisconnect, metricsPvpMatch, metricsPvpQueue, metricsPvpResult, metricsPvpRound } from './metrics'

type Phase = 'countdown' | 'fight' | 'overtime' | 'round' | 'done'
type Match = {
  id: string
  mode: 1 | 2
  members: string[]
  teamA: string[]
  teamB: string[]
  phase: Phase
  round: number
  scoreA: number
  scoreB: number
  left: number
  winner: number
  missing: Map<string, number>
  ready: Set<string>
  waited: number
  outside: Map<string, number>
  rematch: Set<string>
  roundStarted: number
  resultRecorded: boolean
  disconnectCounted: Set<string>
}
type TimedSkill = {
  match: Match
  owner: string
  def: SkillDef
  center: Vector3
  age: number
  next: number
  tick: number
  healed: number
}

const PVP_HEALTH = 120
/** Covers the arena transition on slower clients, then gives both teams a visible ready count. */
const COUNTDOWN_SECONDS = 8
const ROUND_SECONDS = 90
const OVERTIME_SECONDS = 30
const OVERTIME_DAMAGE = 1.35
const PVP_SKILL_DAMAGE = 0.72
const PVP_HEALING = 0.6
const CC_IMMUNITY_SECONDS = 1.75
const MAX_PVP_STAGGER = 0.55
const ROUND_END_SECONDS = 4
const MATCH_END_SECONDS = 20
const DISCONNECT_GRACE_SECONDS = 8
const LOAD_GRACE_SECONDS = 20
const BOUNDARY_GRACE_SECONDS = 3
const BROADCAST_SECONDS = 0.5
const MIN_HIT_GAP = 0.4

const ATTACKS = new Set<HeroAttackMotion>([
  'attack_light', 'attack_light2', 'attack_heavy', 'attack_light3',
  'heavy_combo_a', 'heavy_combo_c', 'leap',
  'bow_shoot', 'bow_volley', 'bow_bash', 'cast_bolt', 'cast_nova'
])

const queues: Record<1 | 2, string[]> = { 1: [], 2: [] }
const premade = new Map<string, string>()
const queuedAt = new Map<string, number>()
const matches = new Map<string, Match>()
const membership = new Map<string, Match>()
const lastHit = new Map<string, number>()
const skillReady = new Map<string, number>()
const controlImmuneUntil = new Map<string, number>()
const transformedUntil = new Map<string, number>()
const skillStamina = new Map<string, { value: number; at: number }>()
const timedSkills: TimedSkill[] = []
let counter = 0
let elapsed = 0
let broadcastIn = 0
let initialized = false

function uniquePresent(): string[] {
  return [...new Set(allFighters().map((fighter) => fighter.address.toLowerCase()).filter(Boolean))]
}

function shuffled<T>(values: T[]): T[] {
  const out = [...values]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

function restore(id: string) {
  if (heroHealth(id) <= 0) reviveHero(id, true)
  else healHero(id, heroMaxHealth(id))
}

function resetRound(match: Match) {
  for (let i = timedSkills.length - 1; i >= 0; i--) if (timedSkills[i].match === match) timedSkills.splice(i, 1)
  for (const id of match.members) {
    restore(id)
    lastHit.delete(id)
    controlImmuneUntil.delete(id)
    transformedUntil.delete(id)
    skillStamina.set(id, { value: STAMINA.max, at: elapsed })
    for (const key of [...skillReady.keys()]) if (key.startsWith(`${id}:`)) skillReady.delete(key)
    applyBuff(id, '', 1, 1, 0)
  }
  match.phase = 'countdown'
  match.left = COUNTDOWN_SECONDS
  match.winner = 0
  match.ready.clear()
  match.waited = 0
  match.outside.clear()
  match.rematch.clear()
  match.roundStarted = 0
}

function matchedTeams(members: string[], mode: 1 | 2): { teamA: string[]; teamB: string[] } {
  if (mode === 1) return { teamA: [members[0]], teamB: [members[1]] }
  const pairs: string[][] = []
  const singles: string[] = []
  const seen = new Set<string>()
  for (const member of members) {
    if (seen.has(member)) continue
    const key = premade.get(member)
    const pair = key ? members.filter((id) => premade.get(id) === key) : []
    if (pair.length === 2) {
      pairs.push(pair)
      pair.forEach((id) => seen.add(id))
    } else {
      singles.push(member)
      seen.add(member)
    }
  }
  if (pairs.length >= 2) return { teamA: pairs[0], teamB: pairs[1] }
  if (pairs.length === 1) return { teamA: pairs[0], teamB: singles.slice(0, 2) }
  return { teamA: [members[0], members[2]], teamB: [members[1], members[3]] }
}

function heroClassId(id: string): string {
  return heroClassOf(heroCharacters((owner) => owner === id)[0]).id
}

function startMatch(players: string[], mode: 1 | 2, fixedTeams?: { teamA: string[]; teamB: string[] }) {
  const members = fixedTeams ? [...players] : shuffled(players)
  const id = `pvp:${++counter}`
  for (const member of members) leavePartyForActivity(member)
  const teams = fixedTeams ?? matchedTeams(members, mode)
  const match: Match = {
    id,
    mode,
    members,
    teamA: teams.teamA,
    teamB: teams.teamB,
    phase: 'countdown',
    round: 1,
    scoreA: 0,
    scoreB: 0,
    left: COUNTDOWN_SECONDS,
    winner: 0,
    missing: new Map(),
    ready: new Set(),
    waited: 0,
    outside: new Map(),
    rematch: new Set(),
    roundStarted: 0,
    resultRecorded: false,
    disconnectCounted: new Set()
  }
  matches.set(id, match)
  for (const member of members) {
    membership.set(member, match)
    premade.delete(member)
    queuedAt.delete(member)
  }
  resetRound(match)
  metricsPvpMatch(mode, match.teamA.map(heroClassId), match.teamB.map(heroClassId))
  console.log(`[PvP] ${id} begins: ${match.teamA.join('+')} vs ${match.teamB.join('+')}`)
}

function removeQueued(id: string) {
  const key = premade.get(id)
  const remove = key ? [...premade.entries()].filter(([, group]) => group === key).map(([member]) => member) : [id]
  for (const member of remove) {
    for (const queue of Object.values(queues)) {
      const at = queue.indexOf(member)
      if (at >= 0) queue.splice(at, 1)
    }
    premade.delete(member)
    queuedAt.delete(member)
  }
}

function takeQueuedMatch(mode: 1 | 2): string[] | undefined {
  const queue = queues[mode]
  if (mode === 1) return queue.length >= 2 ? queue.splice(0, 2) : undefined
  const groups: string[][] = []
  const seen = new Set<string>()
  for (const id of queue) {
    if (seen.has(id)) continue
    const key = premade.get(id)
    const group = key ? queue.filter((member) => premade.get(member) === key) : [id]
    group.forEach((member) => seen.add(member))
    groups.push(group)
  }
  let chosen: string[] | undefined
  const choose = (index: number, members: string[]) => {
    if (chosen || members.length > 4) return
    if (members.length === 4) {
      chosen = members
      return
    }
    for (let i = index; i < groups.length; i++) choose(i + 1, [...members, ...groups[i]])
  }
  choose(0, [])
  if (!chosen) return undefined
  for (const id of chosen) {
    const at = queue.indexOf(id)
    if (at >= 0) queue.splice(at, 1)
  }
  return chosen
}

function makeMatches() {
  for (const mode of [1, 2] as const) {
    const queue = queues[mode]
    for (let i = queue.length - 1; i >= 0; i--) {
      const id = queue[i]
      if (partyOf(id) !== HUB || !heroPosition(id)) removeQueued(id)
    }
    const size = mode * 2
    while (queue.length >= size) {
      const players = takeQueuedMatch(mode)
      if (!players) break
      startMatch(players, mode)
    }
  }
}

function recordResult(match: Match) {
  if (match.resultRecorded || match.phase !== 'done') return
  match.resultRecorded = true
  const winners = match.scoreA > match.scoreB ? match.teamA : match.teamB
  const classes = winners.map(heroClassId)
  metricsPvpResult(classes, classes)
}

function finishRound(match: Match, winner: number) {
  if (match.phase !== 'fight' && match.phase !== 'overtime') return
  if (match.roundStarted > 0) metricsPvpRound(elapsed - match.roundStarted)
  if (winner === 1) match.scoreA++
  else if (winner === 2) match.scoreB++
  match.winner = winner
  match.phase = match.scoreA >= 2 || match.scoreB >= 2 ? 'done' : 'round'
  match.left = match.phase === 'done' ? MATCH_END_SECONDS : ROUND_END_SECONDS
  recordResult(match)
  console.log(`[PvP] ${match.id} round ${match.round}: ${winner ? `team ${winner}` : 'draw'} (${match.scoreA}-${match.scoreB})`)
}

function teamAlive(team: string[]): boolean {
  return team.some((id) => heroDownFor(id) === undefined)
}

function teamHealth(team: string[]): number {
  return team.reduce((sum, id) => sum + Math.max(0, heroHealth(id)), 0)
}

function teamCenterScore(team: string[]): number {
  const distances = team.map((id) => heroPosition(id)).filter((p): p is Vector3 => !!p)
    .map((p) => Math.hypot(p.x - 48, p.z - 43))
  return distances.length ? distances.reduce((sum, value) => sum + value, 0) / distances.length : Infinity
}

function finishMatch(match: Match) {
  for (let i = timedSkills.length - 1; i >= 0; i--) if (timedSkills[i].match === match) timedSkills.splice(i, 1)
  matches.delete(match.id)
  for (const id of match.members) {
    membership.delete(id)
    lastHit.delete(id)
    controlImmuneUntil.delete(id)
    transformedUntil.delete(id)
    skillStamina.delete(id)
    for (const key of [...skillReady.keys()]) if (key.startsWith(`${id}:`)) skillReady.delete(key)
  }
  // PvE health sizing applies again only after phase ownership is released.
  for (const id of match.members) restore(id)
  console.log(`[PvP] ${match.id} closed`)
}

function releaseMember(match: Match, id: string) {
  if (membership.get(id) !== match) return
  membership.delete(id)
  lastHit.delete(id)
  controlImmuneUntil.delete(id)
  transformedUntil.delete(id)
  skillStamina.delete(id)
  for (const key of [...skillReady.keys()]) if (key.startsWith(`${id}:`)) skillReady.delete(key)
  restore(id)
}

function forfeit(match: Match, id: string) {
  if (match.phase === 'done') return
  match.scoreA = match.teamB.includes(id) ? 2 : 0
  match.scoreB = match.teamA.includes(id) ? 2 : 0
  match.winner = match.scoreA > match.scoreB ? 1 : 2
  match.phase = 'done'
  match.left = MATCH_END_SECONDS
  recordResult(match)
  console.log(`[PvP] ${match.id}: ${id} forfeits`)
}

function action(id: string, what: string) {
  const match = membership.get(id)
  if (what === 'ready' && match?.phase === 'countdown') {
    match.ready.add(id)
    publish()
    return
  }
  if (what === 'rematch' && match?.phase === 'done') {
    match.rematch.add(id)
    if (match.members.every((member) => membership.get(member) === match && match.rematch.has(member))) {
      match.round = 1
      match.scoreA = 0
      match.scoreB = 0
      match.resultRecorded = false
      resetRound(match)
      metricsPvpMatch(match.mode, match.teamA.map(heroClassId), match.teamB.map(heroClassId))
      console.log(`[PvP] ${match.id}: rematch`)
    }
    publish()
    return
  }
  if (what === 'return' && match?.phase === 'done') {
    match.rematch.delete(id)
    releaseMember(match, id)
    publish()
    return
  }
  if (what === 'leave') {
    removeQueued(id)
    if (match) forfeit(match, id)
    publish()
    return
  }
  if (what.startsWith('custom:')) {
    const open = openActivityGroup(id)
    if (match || !open || open.leader !== id || (open.members.length !== 2 && open.members.length !== 4)) return
    if (open.members.some((member) => membership.has(member) || partyOf(member) !== HUB || !heroPosition(member))) return
    const selected = new Set(what.slice('custom:'.length).split(',').map((member) => member.toLowerCase()).filter(Boolean))
    if (selected.size !== open.members.length / 2 || [...selected].some((member) => !open.members.includes(member))) return
    const teamA = open.members.filter((member) => selected.has(member))
    const teamB = open.members.filter((member) => !selected.has(member))
    for (const member of open.members) removeQueued(member)
    startMatch(open.members, open.members.length === 2 ? 1 : 2, { teamA, teamB })
    publish()
    return
  }
  const mode = what === 'queue1' ? 1 : what === 'queue2' ? 2 : 0
  if (!mode || match || partyOf(id) !== HUB || !heroPosition(id)) return
  const open = openActivityGroup(id)
  if (open && ((mode === 1 && open.members.length > 1) || open.members.length > 2 || (open.members.length === 2 && open.leader !== id))) return
  const entrants = mode === 2 && open?.members.length === 2 ? open.members : [id]
  if (entrants.some((member) => membership.has(member) || partyOf(member) !== HUB || !heroPosition(member))) return
  for (const member of entrants) removeQueued(member)
  if (entrants.length === 2) {
    const key = `duo:${++counter}`
    for (const member of entrants) premade.set(member, key)
  }
  for (const member of entrants) {
    leavePartyForActivity(member)
    queues[mode].push(member)
    queuedAt.set(member, elapsed)
  }
  metricsPvpQueue(mode, entrants.length)
  console.log(`[PvP] ${entrants.join('+')} queued for ${mode}v${mode} (${queues[mode].length}/${mode * 2})`)
  makeMatches()
  publish()
}

function opposingTeam(match: Match, id: string): string[] {
  return match.teamA.includes(id) ? match.teamB : match.teamA
}

function alliedTeam(match: Match, id: string): string[] {
  return match.teamA.includes(id) ? match.teamA : match.teamB
}

function pvpWeapon(id: string) {
  const rank = Math.min(1, Math.max(0, heroWeaponRank(id)))
  return weaponStats(heroWeapon(id), true, rank, 0, 0)
}

function damageScale(match: Match, attackerId: string): number {
  return buffMight(attackerId) * (match.phase === 'overtime' ? OVERTIME_DAMAGE : 1)
}

function controlledStagger(id: string, amount: number): number {
  if (amount <= 0 || (controlImmuneUntil.get(id) ?? 0) > elapsed) return 0
  controlImmuneUntil.set(id, elapsed + CC_IMMUNITY_SECONDS)
  return Math.min(MAX_PVP_STAGGER, amount)
}

function spendSkillStamina(id: string, amount: number): boolean {
  const prior = skillStamina.get(id) ?? { value: STAMINA.max, at: elapsed }
  const value = Math.min(STAMINA.max, prior.value + Math.max(0, elapsed - prior.at) * STAMINA.regenPerSecond)
  if (value + 0.01 < amount) {
    skillStamina.set(id, { value, at: elapsed })
    return false
  }
  skillStamina.set(id, { value: value - amount, at: elapsed })
  return true
}

function sendImpact(attackerId: string, at: Vector3, dealt: number, heavy: boolean, blocked = false) {
  sendNet('impact', {
    id: attackerId,
    x: at.x,
    y: at.y + 1,
    z: at.z,
    heavy,
    blocked,
    label: `${dealt}`,
    kind: heavy ? 'heavy' : 'light',
    sound: heavy ? 'hit_heavy' : 'hit_light',
    vol: 0.7,
    material: ''
  })
}

function applyHit(attackerId: string, targetId: string, rawMotion: string) {
  const match = membership.get(attackerId)
  if (!match || (match.phase !== 'fight' && match.phase !== 'overtime') || membership.get(targetId) !== match) return
  const allies = match.teamA.includes(attackerId) ? match.teamA : match.teamB
  if (allies.includes(targetId) || heroDownFor(attackerId) !== undefined || heroDownFor(targetId) !== undefined) return
  if (!ATTACKS.has(rawMotion as HeroAttackMotion)) return
  const hero = (transformedUntil.get(attackerId) ?? 0) > elapsed
    ? DEMON_FORM_CLASS
    : heroClassOf(heroCharacters((owner) => owner === attackerId)[0])
  if (!hero.light.includes(rawMotion as HeroAttackMotion) && hero.heavy !== rawMotion && hero.pointBlank?.motion !== rawMotion) return

  const now = elapsed
  if (now - (lastHit.get(attackerId) ?? -Infinity) < MIN_HIT_GAP) return
  const fighters = allFighters()
  const attacker = fighters.find((fighter) => fighter.address === attackerId)
  const target = fighters.find((fighter) => fighter.address === targetId)
  if (!attacker || !target || !inArena(attacker.position) || !inArena(target.position) ||
    !attackCanReach(attacker, target, rawMotion as HeroAttackMotion)) return
  lastHit.set(attackerId, now)

  const guarded = target.blocking && facesCombatant(target, attacker, 0.1)
  const weapon = pvpWeapon(attackerId)
  const hit = resolveCombatHit(rawMotion as HeroAttackMotion, guarded, false, weapon)
  const damage = Math.max(1, Math.round(hit.damage * damageScale(match, attackerId)))
  const yaw = Math.atan2(target.position.x - attacker.position.x, target.position.z - attacker.position.z)
  if (isRangedAttack(rawMotion as HeroAttackMotion)) {
    const horizontal = Math.max(0.01, Math.hypot(target.position.x - attacker.position.x, target.position.z - attacker.position.z))
    sendNet('shot', {
      id: attackerId,
      motion: rawMotion,
      x: attacker.position.x,
      y: attacker.position.y + 1.15,
      z: attacker.position.z,
      yaw,
      pitch: Math.atan2(target.position.y - attacker.position.y, horizontal)
    })
  }
  const dealt = strikeHero(targetId, damage, guarded || target.invulnerable ? 0 : controlledStagger(targetId, hit.stagger), yaw, {
    blocked: guarded && !hit.interrupt,
    dodged: target.invulnerable,
    normalized: true
  })
  metricsPvpCombat('damage', dealt)
  if (!target.invulnerable) sendImpact(attackerId, target.position, dealt, isHeavyMotion(rawMotion as HeroAttackMotion), guarded)
}

function distance(a: Vector3, b: Vector3): number {
  return Math.hypot(a.x - b.x, a.z - b.z)
}

function inArena(position: Vector3): boolean {
  return position.x >= PIT_ARENA.minX && position.x <= PIT_ARENA.maxX &&
    position.z >= PIT_ARENA.minZ && position.z <= PIT_ARENA.maxZ
}

function pointToLineDistance(point: Vector3, start: Vector3, end: Vector3): number {
  const dx = end.x - start.x
  const dz = end.z - start.z
  const length2 = dx * dx + dz * dz
  if (length2 <= 0.0001) return distance(point, start)
  const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.z - start.z) * dz) / length2))
  return Math.hypot(point.x - (start.x + dx * t), point.z - (start.z + dz * t))
}

function applySkillDamage(match: Match, attackerId: string, def: SkillDef, targets: ReturnType<typeof allFighters>, mult: number, stagger: number): number {
  const attacker = allFighters().find((fighter) => fighter.address === attackerId)
  if (!attacker) return 0
  const weapon = pvpWeapon(attackerId)
  let total = 0
  for (const target of targets) {
    if (heroDownFor(target.address) !== undefined) continue
    const guarded = target.blocking && facesCombatant(target, attacker, 0.1)
    const hit = resolveSkillHit(mult * PVP_SKILL_DAMAGE, stagger, 0, guarded, weapon)
    const damage = Math.max(1, Math.round(hit.damage * damageScale(match, attackerId)))
    const yaw = Math.atan2(target.position.x - attacker.position.x, target.position.z - attacker.position.z)
    const dealt = strikeHero(target.address, damage, target.invulnerable ? 0 : controlledStagger(target.address, hit.stagger), yaw, {
      dodged: target.invulnerable,
      normalized: true
    })
    total += dealt
    metricsPvpCombat('damage', dealt)
    if (!target.invulnerable) sendImpact(attackerId, target.position, dealt, true)
  }
  return total
}

function applySkill(attackerId: string, skillId: string, requestedTarget: string, aimX: number, aimZ: number) {
  const match = membership.get(attackerId)
  if (!match || (match.phase !== 'fight' && match.phase !== 'overtime') || heroDownFor(attackerId) !== undefined) return
  const def = skillById(skillId)
  const cid = heroCharacters((owner) => owner === attackerId)[0]
  if (!def || def.cls !== heroClassOf(cid).id) return
  const readyKey = `${attackerId}:${def.id}`
  if ((skillReady.get(readyKey) ?? 0) > elapsed) return

  const fighters = allFighters()
  const attacker = fighters.find((fighter) => fighter.address === attackerId)
  if (!attacker || !inArena(attacker.position)) return
  if (!spendSkillStamina(attackerId, def.stamina)) return
  const opponents = fighters.filter((fighter) => opposingTeam(match, attackerId).includes(fighter.address) &&
    heroDownFor(fighter.address) === undefined && inArena(fighter.position))
  const requested = opponents.find((fighter) => fighter.address === requestedTarget)
  const effect = def.effect
  let visual = attacker.position
  let valid = true

  const aimedCenter = (range: number): Vector3 => {
    if (requested && distance(attacker.position, requested.position) <= range + 0.8 && facesCombatant(attacker, requested, 0.05)) {
      return requested.position
    }
    if (Number.isFinite(aimX) && Number.isFinite(aimZ)) {
      const dx = aimX - attacker.position.x
      const dz = aimZ - attacker.position.z
      const length = Math.hypot(dx, dz)
      if (length > 0.01) {
        const scale = Math.min(range, length) / length
        return Vector3.create(attacker.position.x + dx * scale, attacker.position.y, attacker.position.z + dz * scale)
      }
    }
    return Vector3.create(
      attacker.position.x + Math.sin(attacker.facing) * range,
      attacker.position.y,
      attacker.position.z + Math.cos(attacker.facing) * range
    )
  }

  if (effect.kind === 'strike') {
    const minDot = Math.cos(effect.arc * Math.PI / 180)
    const inArc = opponents.filter((target) => distance(attacker.position, target.position) <= effect.range + 0.8 && facesCombatant(attacker, target, minDot))
    const targets = effect.all ? inArc : inArc.sort((a, b) => distance(attacker.position, a.position) - distance(attacker.position, b.position)).slice(0, 1)
    valid = targets.length > 0
    if (valid) {
      visual = targets[0].position
      applySkillDamage(match, attackerId, def, targets, effect.mult, effect.stagger)
    }
  } else if (effect.kind === 'zone') {
    const center = effect.at === 'self' ? attacker.position : aimedCenter(effect.aimRange)
    visual = center
    if (effect.ticks > 1 || effect.at === 'aim') {
      timedSkills.push({ match, owner: attackerId, def, center: Vector3.clone(center), age: 0, next: effect.at === 'aim' ? 0.5 : 0, tick: 0, healed: 0 })
    } else {
      const targets = opponents.filter((target) => distance(center, target.position) <= effect.radius)
      applySkillDamage(match, attackerId, def, targets, effect.mult, effect.stagger)
    }
  } else if (effect.kind === 'shot') {
    const first = requested && distance(attacker.position, requested.position) <= effect.range + 0.8 && facesCombatant(attacker, requested, 0.15)
      ? requested : undefined
    valid = !!first
    if (first) {
      visual = first.position
      const yaw = Math.atan2(first.position.x - attacker.position.x, first.position.z - attacker.position.z)
      const horizontal = Math.max(0.01, distance(attacker.position, first.position))
      sendNet('shot', {
        id: attackerId,
        motion: `skill:${def.id}`,
        x: attacker.position.x,
        y: attacker.position.y + 1.15,
        z: attacker.position.z,
        yaw,
        pitch: Math.atan2(first.position.y - attacker.position.y, horizontal)
      })
      let targets = [first]
      if (effect.variant === 'pierce') {
        targets = opponents.filter((target) => distance(attacker.position, target.position) <= effect.range &&
          facesCombatant(attacker, target, 0.82))
      } else if (effect.variant === 'chain') {
        targets = [first, ...opponents.filter((target) => target !== first && distance(first.position, target.position) <= (effect.reach ?? 0))
          .sort((a, b) => distance(first.position, a.position) - distance(first.position, b.position)).slice(0, effect.chain ?? 0)]
      } else if (effect.variant === 'burst') {
        targets = opponents.filter((target) => distance(first.position, target.position) <= (effect.radius ?? 0))
      }
      if (effect.variant === 'chain') {
        applySkillDamage(match, attackerId, def, targets.slice(0, 1), effect.mult, 0.45)
        applySkillDamage(match, attackerId, def, targets.slice(1), effect.mult * 0.6, 0.3)
      } else applySkillDamage(match, attackerId, def, targets, effect.mult, 0.45)
    }
  } else if (effect.kind === 'line') {
    const end = aimedCenter(effect.range)
    const targets = opponents.filter((target) => pointToLineDistance(target.position, attacker.position, end) <= effect.radius)
    visual = end
    applySkillDamage(match, attackerId, def, targets, effect.mult, effect.stagger)
  } else if (effect.kind === 'drain') {
    const center = aimedCenter(effect.aimRange)
    visual = center
    timedSkills.push({ match, owner: attackerId, def, center: Vector3.clone(center), age: 0, next: 0.5, tick: 0, healed: 0 })
  } else if (effect.kind === 'aura') {
    const recipients = effect.target === 'self' ? [attackerId] : alliedTeam(match, attackerId).filter((id) => {
      const position = heroPosition(id)
      return !!position && distance(attacker.position, position) <= effect.radius
    })
    for (const id of recipients) {
      if (effect.heal > 0) {
        const healingScale = match.mode === 2 && def.id === 'mend' ? 0.4 : PVP_HEALING
        const heal = Math.max(effect.heal, Math.round(heroMaxHealth(id)*(effect.healPercent??0))) * healingScale * (match.phase === 'overtime' ? 0.5 : 1)
        metricsPvpCombat('healing', healHero(id, heal))
      }
      if (effect.seconds > 0) {
        const might = 1 + (effect.might - 1) * 0.65
        const toughness = def.id === 'arcane_shield' ? 0.85 : 1 + (effect.toughness - 1) * 0.65
        applyBuff(id, def.id, might, toughness, effect.seconds)
      }
    }
  } else if (effect.kind === 'summon') {
    // The PvE minions cannot authoritatively chase player avatars, so the arena
    // version folds their pressure into a short offensive/defensive spectral guard.
    applyBuff(attackerId, def.id, 1.15, 0.95, Math.min(12, effect.seconds))
  } else if (effect.kind === 'transform') {
    const seconds = Math.min(12, effect.seconds)
    transformedUntil.set(attackerId, elapsed + seconds)
    applyBuff(attackerId, def.id, 1 + (effect.meleeMight - 1) * 0.3, 0.9, seconds)
  }

  if (!valid) return
  skillReady.set(readyKey, elapsed + def.cooldown)
  if (effect.kind !== 'summon') {
    sendNet('skillCast', {
      id: attackerId,
      skill: def.id,
      x: visual.x,
      z: visual.z,
      yaw: attacker.facing
    })
  }
}

function updateTimedSkills(dt: number) {
  for (let i = timedSkills.length - 1; i >= 0; i--) {
    const active = timedSkills[i]
    const effect = active.def.effect
    if ((active.match.phase !== 'fight' && active.match.phase !== 'overtime') ||
      heroDownFor(active.owner) !== undefined || (effect.kind !== 'zone' && effect.kind !== 'drain')) {
      timedSkills.splice(i, 1)
      continue
    }
    active.age += dt
    const interval = effect.ticks > 1 ? effect.seconds / (effect.ticks - 1) : 0
    while (active.tick < effect.ticks && active.age >= active.next) {
      const fighters = allFighters()
      const targets = fighters.filter((fighter) =>
        opposingTeam(active.match, active.owner).includes(fighter.address) &&
        heroDownFor(fighter.address) === undefined &&
        inArena(fighter.position) &&
        distance(active.center, fighter.position) <= effect.radius
      )
      const dealt = applySkillDamage(active.match, active.owner, active.def, targets, effect.mult, effect.kind === 'zone' ? effect.stagger : 0.25)
      if (effect.kind === 'drain' && dealt > 0) {
        const cap = effect.healCap * PVP_HEALING
        const heal = Math.min(Math.max(0, cap - active.healed), dealt * effect.leech) *
          (active.match.phase === 'overtime' ? 0.5 : 1)
        const restored = healHero(active.owner, heal)
        active.healed += restored
        metricsPvpCombat('healing', restored)
      }
      active.tick++
      active.next += interval
    }
    if (active.tick >= effect.ticks) timedSkills.splice(i, 1)
  }
}

function payload(id: string) {
  const match = membership.get(id)
  const active = [...membership.entries()]
  const queuedMode = queues[1].includes(id) ? 1 : queues[2].includes(id) ? 2 : 0
  return {
    queue1: queues[1].length,
    queue2: queues[2].length,
    queuedMode,
    queueWait: queuedMode ? Math.max(0, elapsed - (queuedAt.get(id) ?? elapsed)) : 0,
    mode: match?.mode ?? 0,
    id: match?.id ?? '',
    phase: match?.phase ?? '',
    round: match?.round ?? 0,
    scoreA: match?.scoreA ?? 0,
    scoreB: match?.scoreB ?? 0,
    left: match?.left ?? 0,
    boundary: match?.outside.has(id) ? Math.max(0, BOUNDARY_GRACE_SECONDS - (match.outside.get(id) ?? 0)) : 0,
    winner: match?.winner ?? 0,
    rematch: match?.rematch.size ?? 0,
    members: match ? [...match.members] : [],
    teamA: match ? [...match.teamA] : [],
    teamB: match ? [...match.teamB] : [],
    activeIds: active.map(([member]) => member),
    activeMatches: active.map(([, activeMatch]) => activeMatch.id)
  }
}

function publish() {
  const recipients = new Set([...uniquePresent(), ...queues[1], ...queues[2], ...membership.keys()])
  for (const id of recipients) sendNet('pvpState', payload(id), { to: [id] })
}

function updateMatch(match: Match, dt: number) {
  let disconnected = ''
  for (const id of match.members) {
    if (heroPosition(id)) {
      match.missing.delete(id)
      match.disconnectCounted.delete(id)
    }
    else match.missing.set(id, (match.missing.get(id) ?? 0) + dt)
    if ((match.missing.get(id) ?? 0) >= DISCONNECT_GRACE_SECONDS) disconnected = id
  }
  if (match.phase === 'countdown' && match.ready.size < match.members.length && match.waited < LOAD_GRACE_SECONDS) {
    match.waited += dt
    return
  }
  if (match.phase === 'countdown' && disconnected) {
    if (!match.disconnectCounted.has(disconnected)) {
      match.disconnectCounted.add(disconnected)
      metricsPvpDisconnect()
    }
    forfeit(match, disconnected)
    return
  }
  if ((match.phase === 'fight' || match.phase === 'overtime') && disconnected) {
    if (!match.disconnectCounted.has(disconnected)) {
      match.disconnectCounted.add(disconnected)
      metricsPvpDisconnect()
    }
    finishRound(match, match.teamA.includes(disconnected) ? 2 : 1)
    return
  }
  if (match.phase === 'fight' || match.phase === 'overtime') {
    for (const id of match.members) {
      const position = heroPosition(id)
      if (position && !inArena(position)) match.outside.set(id, (match.outside.get(id) ?? 0) + dt)
      else match.outside.delete(id)
      if ((match.outside.get(id) ?? 0) >= BOUNDARY_GRACE_SECONDS) {
        finishRound(match, match.teamA.includes(id) ? 2 : 1)
        return
      }
    }
  } else match.outside.clear()
  match.left = Math.max(0, match.left - dt)
  if (match.phase === 'countdown' && match.left <= 0) {
    match.phase = 'fight'
    match.left = ROUND_SECONDS
    match.roundStarted = elapsed
    return
  }
  if (match.phase === 'fight' || match.phase === 'overtime') {
    const a = teamAlive(match.teamA)
    const b = teamAlive(match.teamB)
    if (!a || !b) {
      finishRound(match, a === b ? 0 : a ? 1 : 2)
      return
    }
    if (match.left <= 0) {
      if (match.phase === 'fight') {
        match.phase = 'overtime'
        match.left = OVERTIME_SECONDS
        console.log(`[PvP] ${match.id} round ${match.round}: overtime`)
        return
      }
      const healthA = teamHealth(match.teamA)
      const healthB = teamHealth(match.teamB)
      if (healthA !== healthB) finishRound(match, healthA > healthB ? 1 : 2)
      else {
        const centerA = teamCenterScore(match.teamA)
        const centerB = teamCenterScore(match.teamB)
        finishRound(match, centerA === centerB ? (Math.random() < 0.5 ? 1 : 2) : centerA < centerB ? 1 : 2)
      }
    }
    return
  }
  if (match.phase === 'round' && match.left <= 0) {
    match.round++
    resetRound(match)
  } else if (match.phase === 'done' && match.left <= 0) finishMatch(match)
}

/** Authoritative 1v1/2v2 matchmaking, round state and combat validation. */
export function initializePvpServer() {
  if (initialized) return
  initialized = true
  setPartyOverride((id) => membership.get(id)?.id)
  setMaxHealthPolicy((id) => membership.has(id) ? PVP_HEALTH : undefined)
  setDeathMetricsPolicy((id) => !membership.has(id))
  onNet('pvpAct', (msg, context) => {
    const id = context?.from?.toLowerCase()
    if (id) action(id, msg.action)
  })
  onNet('pvpHit', (msg, context) => {
    const id = context?.from?.toLowerCase()
    if (id) applyHit(id, msg.target.toLowerCase(), msg.motion)
  })
  onNet('pvpSkill', (msg, context) => {
    const id = context?.from?.toLowerCase()
    if (id) applySkill(id, msg.skill, msg.target.toLowerCase(), msg.x, msg.z)
  })
  engine.addSystem((dt) => {
    const span = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.2) : 0
    elapsed += span
    updateTimedSkills(span)
    for (const match of [...matches.values()]) updateMatch(match, span)
    makeMatches()
    broadcastIn -= span
    if (broadcastIn <= 0) {
      broadcastIn = BROADCAST_SECONDS
      publish()
    }
  })
}
