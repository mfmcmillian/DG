import { inPvpBase, pvpAimPoint, pvpPathClear, pvpWalkable } from './shared/pvpMap'
import { BATTLE, BattleObject, BattleEvent, BattleProgress, createBattlefield, freshProgress, matchLevel, matchHealth, matchMight, unlockCores, canAttackObject, awardCampXp } from './shared/pvpBattle'
import { engine } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { attackCanReach, createSwing, facesCombatant, HeroAttackMotion, isHeavyMotion, isRangedAttack, resolveCombatHit, resolveSkillHit, STAMINA } from './combatActions'
import {
  applyBuff, buffMight, healHero, heroDownFor, heroHealth, heroMaxHealth, reviveHero, setDeathMetricsPolicy, setMaxHealthPolicy, strikeHero
} from './heroVitals'
import {
  allFighters, heroCharacters, heroPosition, onHeroLeave
} from './multiplayer'
import { onNet, sendNet } from './net'
import { leavePartyForActivity, openActivityGroup } from './partyServer'
import { HUB, partyOf, setPartyOverride } from './partyLookup'
import { weaponStats } from './weapons'
import { DEMON_FORM_CLASS, heroClassOf } from './heroClasses'
import { SkillDef, skillById, skillsFor } from './shared/skills'
import { metricsPvpCombat, metricsPvpDisconnect, metricsPvpMatch, metricsPvpQueue, metricsPvpResult, metricsPvpRound } from './metrics'

type Phase = 'countdown' | 'fight' | 'overtime' | 'round' | 'done'
type Match = {
  id: string
  mode: 2 | 4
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
  endReason: string
  resultRecorded: boolean
  disconnectCounted: Set<string>
  events: BattleEvent[]
  objects: BattleObject[]
  progress: Map<string, BattleProgress>
  contributors: Map<string, Map<string, number>>
  mobAttack: Map<string, number>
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

/** Covers the arena transition on slower clients, then gives both teams a visible ready count. */
const COUNTDOWN_SECONDS = 8
const PVP_SKILL_DAMAGE = 0.72
const PVP_HEALING = 0.6
const CC_IMMUNITY_SECONDS = 1.75
const MAX_PVP_STAGGER = 0.55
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

const queues: Record<2 | 4, string[]> = { 2: [], 4: [] }
const premade = new Map<string, string>()
const queuedAt = new Map<string, number>()
const matches = new Map<string, Match>()
const membership = new Map<string, Match>()
const lastHit = new Map<string, { at: number; recovery: number }>()
const skillReady = new Map<string, number>()
const controlImmuneUntil = new Map<string, number>()
const transformedUntil = new Map<string, number>()
const skillStamina = new Map<string, { value: number; at: number }>()
const timedSkills: TimedSkill[] = []
let revision = 0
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
  match.endReason = ""
  match.events = []
  match.missing.clear()
  match.objects = createBattlefield()
  match.progress = new Map(match.members.map(id => [id, freshProgress()]))
  match.contributors.clear()
  match.mobAttack.clear()
  for (const id of match.members) {
    if (membership.get(id) !== match) continue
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

function matchedTeams(members: string[], mode: 2 | 4): { teamA: string[]; teamB: string[] } {
  const groups: string[][] = []
  for (const id of members) {
    if (groups.some(g => g.includes(id))) continue
    const key = premade.get(id)
    groups.push(key ? members.filter(other => premade.get(other) === key) : [id])
  }
  let selected: string[] | undefined
  const choose = (i: number, team: string[]) => {
    if (selected || team.length > mode) return
    if (team.length === mode) { selected = team; return }
    for (let n = i; n < groups.length; n++) choose(n + 1, [...team, ...groups[n]])
  }
  choose(0, [])
  const teamA = selected ?? members.slice(0, mode)
  return { teamA, teamB: members.filter(id => !teamA.includes(id)) }
}

function heroClassId(id: string): string {
  return heroClassOf(heroCharacters((owner) => owner === id)[0]).id
}

function startMatch(players: string[], mode: 2 | 4, fixedTeams?: { teamA: string[]; teamB: string[] }) {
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
    events: [],
    missing: new Map(),
    ready: new Set(),
    waited: 0,
    outside: new Map(),
    rematch: new Set(),
    roundStarted: 0,
    endReason: "",
    resultRecorded: false,
    disconnectCounted: new Set(),
    objects: createBattlefield(), progress: new Map(), contributors: new Map(), mobAttack: new Map()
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

function takeQueuedMatch(mode: 2 | 4): string[] | undefined {
  const groups: string[][] = []
  for (const id of queues[mode]) {
    if (groups.some(g => g.includes(id))) continue
    const key = premade.get(id)
    groups.push(key ? queues[mode].filter(other => premade.get(other) === key) : [id])
  }
  let chosen: string[] | undefined
  const pack = (i: number, a: string[], b: string[]) => {
    if (chosen || a.length > mode || b.length > mode) return
    if (a.length === mode && b.length === mode) { chosen = [...a, ...b]; return }
    if (i === groups.length) return
    pack(i + 1, [...a, ...groups[i]], b)
    pack(i + 1, a, [...b, ...groups[i]])
    pack(i + 1, a, b)
  }
  // Bound the search on a busy server; later parties wait for the next match.
  groups.splice(16)
  pack(0, [], [])
  if (chosen) for (const id of chosen) queues[mode].splice(queues[mode].indexOf(id), 1)
  return chosen
}

function makeMatches() {
  for (const mode of [2, 4] as const) {
    const queue = queues[mode]
    for (const id of [...queue]) {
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
  if (match.winner) {
    const classes = (match.winner === 1 ? match.teamA : match.teamB).map(heroClassId)
    metricsPvpResult(classes, classes)
  }
}

function finishRound(match: Match, winner: number, reason = "time") {
  if (match.phase === 'done') return
  match.winner = winner
  match.endReason = reason
  match.phase = 'done'
  match.left = MATCH_END_SECONDS
  if (match.roundStarted) metricsPvpRound(elapsed - match.roundStarted)
  for (const id of match.members) {
    if (membership.get(id) !== match) continue
    restore(id)
    applyBuff(id, '', 1, 1, 0)
  }
  recordResult(match)
}

function finishMatch(match: Match) {
  for (let i = timedSkills.length - 1; i >= 0; i--) if (timedSkills[i].match === match) timedSkills.splice(i, 1)
  matches.delete(match.id)
  for (const id of match.members) {
    if (membership.get(id) !== match) continue
    membership.delete(id)
    lastHit.delete(id)
    controlImmuneUntil.delete(id)
    transformedUntil.delete(id)
    skillStamina.delete(id)
    for (const key of [...skillReady.keys()]) if (key.startsWith(`${id}:`)) skillReady.delete(key)
    restore(id)
  }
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

function leaveScene(id: string) {
  removeQueued(id)
  const match = membership.get(id)
  if (match) {
    match.ready.delete(id)
    match.rematch.delete(id)
    match.outside.delete(id)
    releaseMember(match, id)
  }
  publish()
}

function forfeit(match: Match, id: string) {
  if (match.phase === 'done') return
  finishRound(match, match.teamA.includes(id) ? 2 : 1, 'forfeit')
}

function action(id: string, what: string) {
  const match = membership.get(id)
  if (what.startsWith('chest:') && match?.phase === 'fight') { claimChest(match, id, what.slice(6)); return }
  if (what === 'ready' && match?.phase === 'countdown') {
    const position = heroPosition(id)
    if (!position || !inArena(position)) return
    match.ready.add(id)
    publish()
    return
  }
  if (what === 'rematch' && match?.phase === 'done') {
    match.rematch.add(id)
    if (match.members.every((member) => membership.get(member) === match && !!heroPosition(member) && match.rematch.has(member))) {
      match.round++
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
    if (match || !open || open.leader !== id || ![4, 8].includes(open.members.length)) return
    if (open.members.some((member) => membership.has(member) || partyOf(member) !== HUB || !heroPosition(member))) return
    const selected = new Set(what.slice('custom:'.length).split(',').map((member) => member.toLowerCase()).filter(Boolean))
    if (selected.size !== open.members.length / 2 || [...selected].some((member) => !open.members.includes(member))) return
    const teamA = open.members.filter((member) => selected.has(member))
    const teamB = open.members.filter((member) => !selected.has(member))
    for (const member of open.members) removeQueued(member)
    startMatch(open.members, open.members.length === 4 ? 2 : 4, { teamA, teamB })
    publish()
    return
  }
  const mode = what === 'queue2' ? 2 : what === 'queue4' ? 4 : 0
  if (!mode || match || partyOf(id) !== HUB || !heroPosition(id)) return
  if (Object.values(queues).some(queue => queue.includes(id))) return
  const open = openActivityGroup(id)
  if (open && (open.members.length > mode || open.leader !== id)) return
  const entrants = open ? [...open.members] : [id]
  if (entrants.some((member) => membership.has(member) || partyOf(member) !== HUB || !heroPosition(member))) return
  for (const member of entrants) removeQueued(member)
  if (entrants.length > 1) {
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
  return (match.teamA.includes(id) ? match.teamA : match.teamB).filter(member => membership.get(member) === match)
}

function pvpWeapon(id: string) {
  // Cosmetic equipment never changes competitive damage, rarity, temper or affixes.
  return weaponStats(heroClassOf(heroCharacters(owner => owner === id)[0]).starterWeapon, false, 0, 0, 0)
}

function damageScale(match: Match, attackerId: string): number {
  const p = match.progress.get(attackerId)!
  // Preserve earned advantages without multiplying buffs into instant kills.
  return Math.min(1.65, buffMight(attackerId) * matchMight(matchLevel(p.xp)) *
    (p.boostUntil > elapsed && p.boost === 'might' ? BATTLE.boostMight : 1))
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
    label: dealt > 0 ? `${dealt}` : blocked ? 'BLOCKED' : 'PROTECTED',
    kind: heavy ? 'heavy' : 'light',
    sound: heavy ? 'hit_heavy' : 'hit_light',
    vol: 0.7,
    material: ''
  })
}

function applyHit(attackerId: string, targetId: string, rawMotion: string) {
  const match = membership.get(attackerId)
  if (!match || (match.phase !== 'fight' && match.phase !== 'overtime') ) return
  const allies = match.teamA.includes(attackerId) ? match.teamA : match.teamB
  if (allies.includes(targetId) || heroDownFor(attackerId) !== undefined || heroDownFor(targetId) !== undefined) return
  if (!ATTACKS.has(rawMotion as HeroAttackMotion)) return
  const hero = (transformedUntil.get(attackerId) ?? 0) > elapsed
    ? DEMON_FORM_CLASS
    : heroClassOf(heroCharacters((owner) => owner === attackerId)[0])
  if (!hero.light.includes(rawMotion as HeroAttackMotion) && hero.heavy !== rawMotion && hero.pointBlank?.motion !== rawMotion) return

  if (atSpawn(match, attackerId)) return
  const now = elapsed
  const timing = createSwing(rawMotion as HeroAttackMotion, now)
  const prior = lastHit.get(attackerId)
  if (prior && now - prior.at < Math.max(MIN_HIT_GAP, prior.recovery + timing.contact - 0.15)) return
  const fighters = battleFighters(match, attackerId)
  const attacker = fighters.find((fighter) => fighter.address === attackerId)
  const target = fighters.find((fighter) => fighter.address === targetId)
  if (!attacker || !target || !inArena(attacker.position) || !inArena(target.position) ||
    !pvpPathClear(attacker.position, target.position) || !attackCanReach(attacker, target, rawMotion as HeroAttackMotion)) return
  if (isHeavyMotion(rawMotion as HeroAttackMotion) && !spendSkillStamina(attackerId, STAMINA.heavyCost)) return
  lastHit.set(attackerId, { at: now, recovery: Math.max(0, timing.duration - timing.contact) })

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
  const dealt = battleStrike(match, attackerId, targetId, damage, guarded || target.invulnerable ? 0 : controlledStagger(targetId, hit.stagger), yaw, {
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
  return pvpWalkable(position.x, position.z, 0)
}

function pointToLineDistance(point: Vector3, start: Vector3, end: Vector3): number {
  const dx = end.x - start.x
  const dz = end.z - start.z
  const length2 = dx * dx + dz * dz
  if (length2 <= 0.0001) return distance(point, start)
  const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.z - start.z) * dz) / length2))
  return Math.hypot(point.x - (start.x + dx * t), point.z - (start.z + dz * t))
}

function applySkillDamage(match: Match, attackerId: string, def: SkillDef, targets: ReturnType<typeof allFighters>, mult: number, stagger: number, origin?: Vector3): number {
  const attacker = allFighters().find((fighter) => fighter.address === attackerId)
  if (!attacker) return 0
  const weapon = pvpWeapon(attackerId)
  let total = 0
  for (const target of targets) {
    if (heroDownFor(target.address) !== undefined || !pvpPathClear(origin ?? attacker.position, target.position)) continue
    const guarded = target.blocking && facesCombatant(target, attacker, 0.1)
    const hit = resolveSkillHit(mult * PVP_SKILL_DAMAGE, stagger, 0, guarded, weapon)
    const damage = Math.max(1, Math.round(hit.damage * damageScale(match, attackerId)))
    const yaw = Math.atan2(target.position.x - attacker.position.x, target.position.z - attacker.position.z)
    const dealt = battleStrike(match, attackerId, target.address, damage, target.invulnerable ? 0 : controlledStagger(target.address, hit.stagger), yaw, {
      dodged: target.invulnerable,
      normalized: true, origin
    })
    // Structures cannot be used as a life-steal battery.
    if (!match.objects.some(o => o.id === target.address && (o.kind === 'outer' || o.kind === 'core'))) total += dealt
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
  if (!def || !skillsFor(heroClassOf(cid).id).some(s => s.id === def.id) || matchLevel(match.progress.get(attackerId)!.xp) < def.level) return
  const readyKey = `${attackerId}:${def.id}`
  if ((skillReady.get(readyKey) ?? 0) > elapsed) return

  const fighters = battleFighters(match, attackerId)
  const attacker = fighters.find((fighter) => fighter.address === attackerId)
  if (!attacker || !inArena(attacker.position) || atSpawn(match, attackerId)) return
  if (!spendSkillStamina(attackerId, def.stamina)) return
  match.progress.get(attackerId)!.shieldUntil = 0
  const opponents = fighters.filter((fighter) => (opposingTeam(match, attackerId).includes(fighter.address) || match.objects.some(o => o.id === fighter.address && canAttackObject(o, teamNumber(match, attackerId)))) &&
    heroDownFor(fighter.address) === undefined && inArena(fighter.position) && pvpPathClear(attacker.position, fighter.position))
  const requested = opponents.find((fighter) => fighter.address === requestedTarget)
  const effect = def.effect
  let visual = attacker.position
  let valid = true

  const clipAim = (point: Vector3): Vector3 => {
    const safe = pvpAimPoint(attacker.position, point)
    return Vector3.create(safe.x, attacker.position.y, safe.z)
  }
  const aimedCenter = (range: number): Vector3 => {
    if (requested && distance(attacker.position, requested.position) <= range + 0.8 && facesCombatant(attacker, requested, 0.05)) {
      return clipAim(requested.position)
    }
    if (Number.isFinite(aimX) && Number.isFinite(aimZ)) {
      const dx = aimX - attacker.position.x
      const dz = aimZ - attacker.position.z
      const length = Math.hypot(dx, dz)
      if (length > 0.01) {
        const scale = Math.min(range, length) / length
        return clipAim(Vector3.create(attacker.position.x + dx * scale, attacker.position.y, attacker.position.z + dz * scale))
      }
    }
    return clipAim(Vector3.create(
      attacker.position.x + Math.sin(attacker.facing) * range,
      attacker.position.y,
      attacker.position.z + Math.cos(attacker.facing) * range
    ))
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
        const healingScale = def.id === 'mend' ? 0.4 : PVP_HEALING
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

  if (!valid) {
    // A missed cast still consumes its cooldown, matching the local skill bar.
    skillReady.set(readyKey, elapsed + def.cooldown)
    return
  }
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
    if (membership.get(active.owner) !== active.match || (active.match.phase !== 'fight' && active.match.phase !== 'overtime') ||
      heroDownFor(active.owner) !== undefined || (effect.kind !== 'zone' && effect.kind !== 'drain')) {
      timedSkills.splice(i, 1)
      continue
    }
    active.age += dt
    const interval = effect.ticks > 1 ? effect.seconds / (effect.ticks - 1) : 0
    while (active.tick < effect.ticks && active.age >= active.next) {
      const fighters = battleFighters(active.match, active.owner)
      const targets = fighters.filter((fighter) =>
        (opposingTeam(active.match, active.owner).includes(fighter.address) || active.match.objects.some(o => o.id === fighter.address && canAttackObject(o, teamNumber(active.match, active.owner)))) &&
        heroDownFor(fighter.address) === undefined &&
        inArena(fighter.position) &&
        distance(active.center, fighter.position) <= effect.radius
      )
      const dealt = applySkillDamage(active.match, active.owner, active.def, targets, effect.mult, effect.kind === 'zone' ? effect.stagger : 0.25, active.center)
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
  const queuedMode = queues[2].includes(id) ? 2 : queues[4].includes(id) ? 4 : 0
  return {
    revision: ++revision,
    queue1: 0, queue2: queues[2].length, queue4: queues[4].length,
    battle: match ? JSON.stringify({ endReason: match.endReason, canRematch: match.members.every(member => membership.get(member) === match && !!heroPosition(member)), ready: match.ready.size, events: match.events.filter(e => elapsed - e.at < 6), objects: match.objects, players: match.members.map(member => { const p = match.progress.get(member)!; return { id: member, ready: match.ready.has(member), connected: membership.get(member) === match && !!heroPosition(member), protected: protectedHero(match, member), shield: Math.max(0, p.shieldUntil - elapsed), health: heroHealth(member), max: heroMaxHealth(member), level: matchLevel(p.xp), xp: p.xp, boost: p.boostUntil > elapsed ? p.boost : '', boostLeft: Math.max(0, p.boostUntil - elapsed), respawn: heroDownFor(member) === undefined ? 0 : Math.max(0, BATTLE.respawn - heroDownFor(member)!), serial: p.respawn } }), clock: elapsed }) : '',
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
  const recipients = new Set([...uniquePresent(), ...queues[2], ...queues[4], ...membership.keys()])
  for (const id of recipients) sendNet('pvpState', payload(id), { to: [id] })
}

function teamNumber(match: Match, id: string) { return match.teamA.includes(id) ? 1 : 2 }
function atSpawn(match: Match, id: string) {
  const p = heroPosition(id)
  return !!p && inPvpBase(p, teamNumber(match, id))
}
function protectedHero(match: Match, id: string) {
  return atSpawn(match, id) || (match.progress.get(id)?.shieldUntil ?? 0) > elapsed
}
function battleFighters(match: Match, attackerId: string): ReturnType<typeof allFighters> {
  const humans = allFighters().filter(f => membership.get(f.address) === match)
  const y = humans.find(f => f.address === attackerId)?.position.y ?? 0.3
  return [...humans, ...match.objects.filter(o => canAttackObject(o, teamNumber(match, attackerId))).map(o => ({
    address: o.id, position: Vector3.create(o.x, y, o.z), facing: o.facing, health: o.hp,
    invulnerable: false, blocking: false, swinging: false, local: false
  }))]
}
function addPoints(match: Match, team: number, points: number) {
  if (team === 1) match.scoreA += points
  else match.scoreB += points
}
function battleStrike(match: Match, attackerId: string, targetId: string, amount: number, stagger: number, yaw: number,
  opts: { blocked?: boolean; dodged?: boolean; normalized?: boolean; origin?: Vector3 } = {}): number {
  if (match.phase !== 'fight' || atSpawn(match, attackerId)) return 0
  const attackerPosition = heroPosition(attackerId)
  const objectPosition = match.objects.find(o => o.id === targetId)
  const targetPosition = objectPosition ?? heroPosition(targetId)
  if (!attackerPosition || !targetPosition || !pvpPathClear(opts.origin ?? attackerPosition, targetPosition)) return 0
  const owner = match.progress.get(attackerId)
  if (!owner) return 0
  owner.shieldUntil = 0 // Attacking ends temporary respawn protection.
  const object = match.objects.find(o => o.id === targetId)
  if (object) {
    if (!canAttackObject(object, teamNumber(match, attackerId))) return 0
    const dealt = Math.min(object.hp, Math.max(0, Math.round(amount)))
    object.hp -= dealt
    if (object.kind === 'monster') {
      const participants = match.contributors.get(object.id) ?? new Map<string, number>()
      participants.set(attackerId, elapsed); match.contributors.set(object.id, participants)
      if (object.hp === 0) {
        const team = alliedTeam(match, attackerId)
        awardCampXp(match.progress, team, [...participants].filter(([id, at]) => team.includes(id) && elapsed - at <= 10).map(([id]) => id))
        match.contributors.delete(object.id)
        object.readyAt = elapsed + BATTLE.monsterRespawn; object.motion = 'death'
      }
    } else if (object.hp === 0) {
      addPoints(match, teamNumber(match, attackerId), BATTLE.objectivePoints)
      match.events.push({ actor: attackerId, target: object.id, team: teamNumber(match, attackerId), points: BATTLE.objectivePoints, at: elapsed })
      match.events = match.events.slice(-4)
      unlockCores(match.objects)
    }
    if (object.hp === 0) publish()
    return dealt
  }
  if (membership.get(targetId) !== match || !opposingTeam(match, attackerId).includes(targetId) || protectedHero(match, targetId)) return 0
  const p = match.progress.get(targetId)!
  const alive = heroDownFor(targetId) === undefined
  const ward = p.boost === 'ward' && p.boostUntil > elapsed ? BATTLE.boostToughness : 1
  const dealt = strikeHero(targetId, amount * ward, stagger, yaw, opts)
  if (alive && heroDownFor(targetId) !== undefined) {
    addPoints(match, teamNumber(match, attackerId), BATTLE.killPoints)
    match.events.push({ actor: attackerId, target: targetId, team: teamNumber(match, attackerId), points: BATTLE.killPoints, at: elapsed })
    match.events = match.events.slice(-4)
    p.boost = ''; p.boostUntil = 0
    publish()
  }
  return dealt
}
function claimChest(match: Match, id: string, objectId: string) {
  const chest = match.objects.find(o => o.id === objectId && o.kind === 'chest')
  const p = heroPosition(id)
  if (!chest || chest.hp <= 0 || !p || heroDownFor(id) !== undefined || !inArena(p) || !pvpPathClear(p, chest) || Math.hypot(p.x - chest.x, p.z - chest.z) > 2.8) return
  // Any team may steal, but the nearby camp must first be cleared.
  const camp = chest.id.split(':').slice(1).join(':')
  if (match.objects.some(o => o.id.startsWith(`monster:${camp}:`) && o.hp > 0)) return
  const progress = match.progress.get(id)!
  progress.boost = chest.boost; progress.boostUntil = elapsed + BATTLE.boostSeconds
  chest.hp = 0
  // Both sides replenish on the same match-clock boundaries.
  chest.readyAt = match.roundStarted + (Math.floor((elapsed - match.roundStarted) / BATTLE.chestCycle) + 1) * BATTLE.chestCycle
  publish()
}
function updateBattlefield(match: Match, dt: number) {
  const fighters = allFighters().filter(f => membership.get(f.address) === match && heroDownFor(f.address) === undefined && !protectedHero(match, f.address))
  for (const o of match.objects) {
    if (o.hp <= 0 && o.readyAt > 0 && elapsed >= o.readyAt) {
      o.hp = o.max; o.readyAt = 0; o.x = o.homeX; o.z = o.homeZ; o.motion = 'combat_idle'
    }
    if (o.kind !== 'monster' || o.hp <= 0) continue
    const target = fighters.filter(f => Math.hypot(f.position.x - o.homeX, f.position.z - o.homeZ) < 7 && pvpPathClear(o, f.position))
      .sort((a, b) => Math.hypot(a.position.x - o.x, a.position.z - o.z) - Math.hypot(b.position.x - o.x, b.position.z - o.z))[0]
    const roam = elapsed * 0.45 + Number(o.id.slice(-1)) * 2
    const tx = target?.position.x ?? o.homeX + Math.sin(roam) * 1.4
    const tz = target?.position.z ?? o.homeZ + Math.cos(roam) * 1.4
    const d = Math.hypot(tx - o.x, tz - o.z)
    o.facing = Math.atan2(tx - o.x, tz - o.z)
    if (target && d < 1.8) {
      o.motion = 'attack_light'
      if (elapsed >= (match.mobAttack.get(o.id) ?? 0)) {
        match.mobAttack.set(o.id, elapsed + 1.5)
        const p = match.progress.get(target.address)!
        const guarded = target.blocking && facesCombatant(target, { position: Vector3.create(o.x, target.position.y, o.z), facing: o.facing }, 0.1)
        strikeHero(target.address, 9 * (p.boost === 'ward' && p.boostUntil > elapsed ? BATTLE.boostToughness : 1), 0.12, o.facing,
          { normalized: true, blocked: guarded, dodged: target.invulnerable })
      }
    } else {
      const step = Math.min(d, dt * (target ? 2.2 : 0.8))
      if (d > 0.01) {
        const nx = o.x + (tx - o.x) / d * step, nz = o.z + (tz - o.z) / d * step
        if (pvpWalkable(nx, nz) && pvpPathClear(o, { x: nx, z: nz }, 0.4)) { o.x = nx; o.z = nz }
      }
      o.motion = d > 0.1 ? 'A_MOD_BL_Walk_F_Masc' : 'combat_idle'
    }
  }
}

function updateMatch(match: Match, dt: number) {
  if (match.phase === 'done') {
    match.left -= dt
    if (match.left <= 0) finishMatch(match)
    return
  }
  for (const id of match.members) {
    if (membership.get(id) === match && heroPosition(id)) {
      if (match.phase === 'fight' && (match.missing.get(id) ?? 0) >= 2) {
        const progress = match.progress.get(id)!
        progress.respawn++
        progress.shieldUntil = elapsed + BATTLE.protection
        progress.boost = ''; progress.boostUntil = 0
      }
      match.missing.delete(id)
    } else {
      match.missing.set(id, (match.missing.get(id) ?? 0) + dt)
      if (match.phase === 'countdown') match.ready.delete(id)
    }
  }
  if (match.phase === 'countdown') {
    if (match.ready.size < match.members.length) {
      match.waited += dt
      if (match.waited >= LOAD_GRACE_SECONDS) { finishRound(match, 0, 'loading'); publish() }
      return
    }
    match.left = Math.max(0, match.left - dt)
    if (match.left === 0) {
      match.phase = 'fight'; match.left = BATTLE.seconds; match.roundStarted = elapsed
      for (const p of match.progress.values()) p.shieldUntil = elapsed + BATTLE.protection
    }
    return
  }
  // A single disconnect does not award an entire match. Empty teams forfeit.
  const absent = [match.teamA, match.teamB].map(team =>
    team.every(id => (match.missing.get(id) ?? 0) >= DISCONNECT_GRACE_SECONDS))
  if (absent[0] || absent[1]) {
    finishRound(match, absent[0] && absent[1] ? 0 : absent[0] ? 2 : 1, 'disconnect')
    return
  }
  match.left = Math.max(0, match.left - dt)
  if (match.left === 0) { finishRound(match, match.scoreA === match.scoreB ? 0 : match.scoreA > match.scoreB ? 1 : 2); return }
  for (const id of match.members) {
    if (membership.get(id) !== match) continue
    const p = match.progress.get(id)!
    const down = heroDownFor(id)
    if (down !== undefined && down >= BATTLE.respawn) {
      reviveHero(id, true); p.respawn++; p.shieldUntil = elapsed + BATTLE.protection
      p.boost = ''; p.boostUntil = 0
      applyBuff(id, '', 1, 1, 0)
      publish()
    }
    const position = heroPosition(id)
    if (position && !inArena(position)) match.outside.set(id, (match.outside.get(id) ?? 0) + dt)
    else match.outside.delete(id)
    if ((match.outside.get(id) ?? 0) >= BOUNDARY_GRACE_SECONDS && down === undefined) {
      p.respawn++; p.shieldUntil = elapsed + BATTLE.protection; match.outside.delete(id); publish()
    }
  }
  updateBattlefield(match, Math.min(dt, 0.2))
}

/** Authoritative 2v2 and 4v4 objective matches and combat validation. */
export function initializePvpServer() {
  if (initialized) return
  initialized = true
  onHeroLeave(leaveScene)
  setPartyOverride((id) => membership.get(id)?.id)
  setMaxHealthPolicy((id) => { const p = membership.get(id)?.progress.get(id); return p ? matchHealth(matchLevel(p.xp)) : undefined })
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
    const span = Number.isFinite(dt) && dt > 0 ? dt : 0
    elapsed += span
    // Match clocks use wall time; only movement steps are bounded after a hitch.
    for (const match of [...matches.values()]) updateMatch(match, span)
    updateTimedSkills(span)
    makeMatches()
    broadcastIn -= span
    if (broadcastIn <= 0) {
      broadcastIn = BROADCAST_SECONDS
      publish()
    }
  })
}
