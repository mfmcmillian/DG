import { skillById } from './shared/skills'
// Server authority over hero health. The headless host is the only writer:
// enemy blows, heart pickups and revives all resolve here and are broadcast,
// so every client (the struck hero included) renders the same number and sees
// the same death at the same moment. Clients keep a mirror that only follows
// these messages. Cross-player effects (heals, shields) plug in the same way.

import { engine } from '@dcl/sdk/ecs'
import { MAX_COMBAT_HEALTH } from './combatActions'
import { armorBonuses, armorSpecialPieces } from './armor'
import { EVASION, UNDYING, WARDEN } from './shared/specials'
import { heroBonusesFor } from './heroXp'
import { metricsDeath } from './metrics'
import { heroArmorAffixOf, heroArmorLevelOf, heroArmorRankOf, heroCharacters, heroLoadout, heroPosition, sendToPhase } from './multiplayer'
import { HUB, partyOf } from './partyLookup'
import { onNet, sendNet } from './net'

/** Seconds a downed hero lies before the host stands them back up at the entrance. */
export const RECOVER_SECONDS = 4
/** Rescue window in ordinary dungeon runs. */
export const DUNGEON_RECOVER_SECONDS = 15
/** In the Pit a fallen hero waits for an ally this long before the gate takes them. */
export const RAID_RECOVER_SECONDS = 30

/** How long each hero lies when down; the raid sets a longer wait for its members. */
let recoverSecondsFor: (id: string) => number = () => RECOVER_SECONDS
let maxHealthFor: (id: string) => number | undefined = () => undefined
let deathMetricsFor: (id: string) => boolean = () => true

export function setRecoverPolicy(policy: (id: string) => number) {
  recoverSecondsFor = policy
}

/** Activity-specific health normalization; undefined keeps the hero's PvE progression. */
export function setMaxHealthPolicy(policy: (id: string) => number | undefined) {
  maxHealthFor = policy
}

/** Activities with repeatable knockdowns (such as arena rounds) can keep them out of PvE death progression. */
export function setDeathMetricsPolicy(policy: (id: string) => boolean) {
  deathMetricsFor = policy
}
/** Health restored by one heart. */
export const HEART_HEAL = 30

/** A `respawn` request is honoured this much ahead of the automatic revive (clock drift). */
const RESPAWN_SLACK = 0.75
/** Hearts stay claimable this long after the drop (they bob on the floor until picked). */
const HEART_TTL = 180
/** How far the client's reported heart may be from where the host dropped it. */
const HEART_REPORT_SLACK = 2.5
/** How far the hero's own (server) position may be from the drop. */
const HEART_REACH = 4

/** `max` is the bar's size when it was last looked at, so a bar that grows can fill by the difference. */
type Vitals = { health: number; max: number; deadFor: number }
type HeartDrop = { x: number; z: number; hearts: number; age: number; taken: Map<string, number> }

const vitals = new Map<string, Vitals>()
const heartDrops: HeartDrop[] = []
/** Heroes (lower-case ids) whose Undying has saved them this run. */
const undyingSpent = new Set<string>()
let initialized = false
let downListener: (id: string) => void = () => {}
export function onHeroDown(listener: (id: string) => void) { downListener = listener }

// --- buffs (skills' auras, src/shared/skills.ts) -------------------------------------
//
// Buffs from different skills stack; recasting the same skill refreshes it.
// The host keeps the ledger and applies the combined multipliers.

export type Buff = { skill: string; might: number; toughness: number; left: number; seconds: number }
const buffs = new Map<string, Map<string, Buff>>()
let buffSystem = false

function ensureBuffSystem() {
  if (buffSystem) return
  buffSystem = true
  engine.addSystem((deltaTime: number) => {
    const dt = Number.isFinite(deltaTime) && deltaTime > 0 ? deltaTime : 0
    for (const [id, active] of buffs) {
      for (const [skill, buff] of active) {
        buff.left -= dt
        if (buff.left <= 0) active.delete(skill)
      }
      if (active.size === 0) buffs.delete(id)
    }
  })
}

/** Host: a hero's buff begins; told to everyone. */
export function applyBuff(id: string, skill: string, might: number, toughness: number, seconds: number) {
  noteBuff(id, skill, might, toughness, seconds)
  sendToPhase('buff', { id, skill, might, toughness, seconds }, partyOf(id), id)
}

/** Client: mirror of the host's `buff`. */
export function noteBuff(id: string, skill: string, might: number, toughness: number, seconds: number) {
  ensureBuffSystem()
  id = id.toLowerCase()
  if (seconds <= 0) {
    if (!skill) buffs.delete(id)
    else {
      const active = buffs.get(id)
      active?.delete(skill)
      if (active?.size === 0) buffs.delete(id)
    }
    return
  }
  const active = buffs.get(id) ?? new Map<string, Buff>()
  active.delete(skill)
  active.set(skill, { skill, might, toughness, left: seconds, seconds })
  buffs.set(id, active)
}

export function activeBuffs(id:string):ReadonlyArray<Readonly<Buff>> { return [...(buffs.get(id.toLowerCase())?.values()??[])] }

export function activeBuff(id: string): Readonly<Buff> | undefined {
  const active = buffs.get(id.toLowerCase())
  return active ? [...active.values()][active.size - 1] : undefined
}

/** Multiplier on the damage this hero deals right now (1 without a buff). */
export function buffMight(id: string): number {
  let total = 1
  for (const buff of buffs.get(id.toLowerCase())?.values() ?? []) total *= buff.might
  return total
}

/** Multiplier on the damage this hero takes right now (1 without a buff). */
/** Active movement bonuses add together; each server-confirmed buff owns its lifetime. */
export function buffMovement(id: string): number {
  let speed = 1
  for (const buff of buffs.get(id.toLowerCase())?.values() ?? []) {
    const effect = skillById(buff.skill)?.effect
    if (effect?.kind === 'aura' || effect?.kind === 'zone') speed += Math.max(0, (effect.movement ?? 1) - 1)
  }
  return speed
}

export function buffToughness(id: string): number {
  let total = 1
  for (const buff of buffs.get(id.toLowerCase())?.values() ?? []) total *= buff.toughness
  return total
}

export function initializeHeroVitals() {
  if (initialized) return
  initialized = true
  onNet('pickup', (msg, context) => {
    if (!context) return
    claimHeart(context.from.toLowerCase(), msg.x, msg.z)
  })
  onNet('respawn', (_msg, context) => {
    if (!context) return
    const id = context.from.toLowerCase()
    const v = vitals.get(id)
    if (v && v.health <= 0 && v.deadFor >= recoverSecondsFor(id) - RESPAWN_SLACK) reviveHero(id)
  })
  engine.addSystem(update)
}

function record(id: string): Vitals {
  let v = vitals.get(id)
  if (!v) {
    const max = heroMaxHealth(id)
    v = { health: max, max, deadFor: 0 }
    vitals.set(id, v)
  }
  return resized(id, v)
}

/** Catch up with a bar that changed size (new armor, a level): a bigger one fills by the difference, a smaller one only clamps. */
function resized(id: string, v: Vitals): Vitals {
  const max = heroMaxHealth(id)
  if (max !== v.max) {
    if (v.health > 0) v.health = Math.min(max, v.health + Math.max(0, max - v.max))
    v.max = max
  }
  return v
}

/**
 * A hero's health bar as the host sizes it: the base, the level's share and
 * the armor on their synced body (the client mirrors this in
 * src/roamingCombat.ts maxHealth, so the two never disagree on gear it can see).
 */
export function heroMaxHealth(id: string): number {
  const normalized = maxHealthFor(id.toLowerCase())
  if (normalized !== undefined) return Math.max(1, Math.round(normalized))
  const cid = heroCharacters((owner) => owner === id)[0] ?? ''
  return MAX_COMBAT_HEALTH + heroBonusesFor(id, cid).health + armorBonuses(heroLoadout(id), heroArmorRankOf(id), heroArmorLevelOf(id), heroArmorAffixOf(id)).health
}

/** Authoritative health; a hero the host has not met yet is at full. */
export function heroHealth(id: string): number {
  const v = vitals.get(id)
  return v ? resized(id, v).health : heroMaxHealth(id)
}

/** A fresh hero (first sight, character change, return from the title) starts full. */
export function resetHero(id: string) {
  const max = heroMaxHealth(id)
  vitals.set(id, { health: max, max, deadFor: 0 })
}

export function dropHero(id: string) {
  vitals.delete(id)
  for (const d of heartDrops) d.taken.delete(id)
}

/**
 * Resolve an enemy blow. Blocked and dodged blows carry no damage; they are
 * still broadcast so the hero (and everyone watching them) gets the feedback.
 */
export function strikeHero(
  id: string, damage: number, stagger: number, yaw: number, opts: { blocked?: boolean; dodged?: boolean; normalized?: boolean; elite?: boolean } = {}
): number {
  const v = record(id)
  if (v.health <= 0) return 0
  const blocked = !!opts.blocked
  // What the armor's stars have earned (src/shared/specials.ts); the arena's even fight leaves them out.
  const pieces = blocked || opts.normalized || partyOf(id).startsWith('pvp:')
    ? undefined
    : armorSpecialPieces(heroLoadout(id), heroArmorRankOf(id), heroArmorLevelOf(id))
  // Evasion: now and then a blow that would have landed is shrugged off like a roll.
  const dodged = !blocked && (!!opts.dodged || (!!pieces && damage > 0 && Math.random() < EVASION * pieces.evasion))
  // The hero's level takes some of the sting out of the blow, more so for a vanguard; so does the armor their body wears.
  const cid = heroCharacters((owner) => owner === id)[0] ?? ''
  const toughness = opts.normalized
    ? buffToughness(id)
    : heroBonusesFor(id, cid).toughness * buffToughness(id) * armorBonuses(heroLoadout(id), heroArmorRankOf(id), heroArmorLevelOf(id), heroArmorAffixOf(id)).toughness
  // Warden: an elite's or a boss's blow lands a little softer for each piece.
  const warden = pieces && opts.elite ? Math.max(0, 1 - WARDEN * pieces.warden) : 1
  const dealt = blocked || dodged ? 0 : Math.max(0, Math.round(damage * toughness * warden))
  v.health = Math.max(0, v.health - dealt)
  // Undying: the first killing blow of a run leaves the hero standing, with more left for each Mythic piece.
  const key = id.toLowerCase()
  if (v.health === 0 && pieces && pieces.undying > 0 && !undyingSpent.has(key)) {
    undyingSpent.add(key)
    v.health = Math.max(1, Math.round(heroMaxHealth(id) * Math.min(1, UNDYING * pieces.undying)))
    const at = heroPosition(id)
    if (at) sendToPhase('enemyFx', { party: partyOf(id), kind: 'undying', i: -1, j: -1, x: at.x, y: at.y + 1.2, z: at.z, tx: 0, ty: 0, tz: 0, r: 0 }, partyOf(id), id)
  }
  if (v.health === 0) {
    v.deadFor = 0
    downListener(id.toLowerCase())
    if (deathMetricsFor(id.toLowerCase())) metricsDeath(id)
  }
  sendToPhase('hitPlayer', { id, damage: dealt, stagger, yaw, health: v.health, blocked, dodged }, partyOf(id), id)
  return dealt
}

/** Returns the amount actually restored (0 when dead or already full). */
export function healHero(id: string, amount: number): number {
  const v = record(id)
  if (v.health <= 0) return 0
  const before = v.health
  v.health = Math.min(Math.max(v.health, heroMaxHealth(id)), v.health + Math.max(0, Math.round(amount)))
  const healed = v.health - before
  if (healed > 0) sendToPhase('heal', { id, amount: healed, health: v.health }, partyOf(id), id)
  return healed
}

export function reviveHero(id: string, inPlace = false) {
  const v = record(id)
  if (v.health > 0) return
  v.health = heroMaxHealth(id)
  v.deadFor = 0
  sendToPhase('revive', { id, health: v.health, inPlace }, partyOf(id), id)
}

/** Down, and for how long; undefined for a hero on their feet (or unknown). */
export function heroDownFor(id: string): number | undefined {
  const v = vitals.get(id)
  return v && v.health <= 0 ? v.deadFor : undefined
}

/** Called alongside every `loot` broadcast so pickups can be checked against a real drop. */
export function rememberHeartDrop(x: number, z: number, hearts: number) {
  if (hearts <= 0) return
  heartDrops.push({ x, z, hearts, age: 0, taken: new Map() })
}

function claimHeart(id: string, x: number, z: number) {
  if (partyOf(id).startsWith('pvp:')) return // Arena healing comes only from its own rules.
  const v = record(id)
  if (v.health <= 0 || v.health >= heroMaxHealth(id)) return
  const here = heroPosition(id)
  let best: HeartDrop | undefined
  let bestDistance = Infinity
  for (const d of heartDrops) {
    if ((d.taken.get(id) ?? 0) >= d.hearts) continue
    const reported = Math.hypot(d.x - x, d.z - z)
    if (reported > HEART_REPORT_SLACK) continue
    if (here && Math.hypot(d.x - here.x, d.z - here.z) > HEART_REACH) continue
    if (reported < bestDistance) {
      bestDistance = reported
      best = d
    }
  }
  if (!best) return
  best.taken.set(id, (best.taken.get(id) ?? 0) + 1)
  healHero(id, HEART_HEAL)
}

function update(deltaTime: number) {
  const dt = Number.isFinite(deltaTime) && deltaTime > 0 ? deltaTime : 0
  for (const [id, v] of vitals) {
    if (v.health > 0) continue
    v.deadFor += dt
    if (v.deadFor >= recoverSecondsFor(id)) reviveHero(id)
  }
  // Back in the hub the run is over: Undying is ready for the next one.
  for (const id of undyingSpent) if (partyOf(id) === HUB) undyingSpent.delete(id)
  for (let i = heartDrops.length - 1; i >= 0; i--) {
    heartDrops[i].age += dt
    if (heartDrops[i].age > HEART_TTL) heartDrops.splice(i, 1)
  }
}
