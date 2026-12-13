// Match-only progression. Never written to hero saves.
import { SKILL_LEVELS } from './skills'
export const BATTLE = { seconds: 300, maxLevel: SKILL_LEVELS[3], xpPerLevel: 100, monsterXp: 100,
  share: 0.6, killPoints: 10, objectivePoints: 100, respawn: 8, protection: 3,
  monsterRespawn: 25, chestCycle: 60, boostSeconds: 20, boostMight: 1.25, boostToughness: 0.8 } as const
export type BattleObject = { id: string; kind: 'outer' | 'core' | 'monster' | 'chest'; team: number;
  x: number; z: number; homeX: number; homeZ: number; hp: number; max: number; readyAt: number;
  locked: boolean; boost: string; motion: string; facing: number }
export type BattleEvent = { actor: string; target: string; team: number; points: number; at: number }
export type BattleProgress = { xp: number; boost: string; boostUntil: number; shieldUntil: number; respawn: number }
export function matchLevel(xp: number) { return Math.min(BATTLE.maxLevel, 1 + Math.floor(Math.max(0, xp) / BATTLE.xpPerLevel)) }
export function matchHealth(level: number) { return 120 + (level - 1) * 2 }
export function matchMight(level: number) { return 1 + (level - 1) * 0.015 }
export function spawnPoint(team: number, slot: number, teamSize = 4) { return { x: team === 1 ? 23 : 73, z: 43 + (slot - (teamSize - 1) / 2) * 4 } }
export function freshProgress(): BattleProgress { return { xp: 0, boost: '', boostUntil: 0, shieldUntil: 0, respawn: 0 } }
export function createBattlefield(): BattleObject[] {
  const out: BattleObject[] = []
  const add = (id: string, kind: BattleObject['kind'], team: number, x: number, z: number, hp: number, boost = '') =>
    out.push({ id, kind, team, x, z, homeX: x, homeZ: z, hp, max: hp, readyAt: 0,
      locked: kind === 'core', boost, motion: 'combat_idle', facing: 0 })
  for (const team of [1, 2]) {
    const mirror = (x: number) => team === 1 ? x : 96 - x
    add(`outer:${team}:0`, 'outer', team, mirror(33), 28, 1400)
    add(`outer:${team}:1`, 'outer', team, mirror(33), 58, 1400)
    add(`core:${team}`, 'core', team, mirror(28), 43, 2000)
    for (const [camp, z] of [20, 66].entries()) {
      for (let n = 0; n < 3; n++) add(`monster:${team}:${camp}:${n}`, 'monster', 0, mirror(39 + n * 2), z, 95)
      add(`chest:${team}:${camp}`, 'chest', team, mirror(35), z, 1, camp === 0 ? 'might' : 'ward')
    }
  }
  return out
}
export function unlockCores(objects: BattleObject[]) {
  for (const core of objects.filter(o => o.kind === 'core'))
    core.locked = objects.some(o => o.kind === 'outer' && o.team === core.team && o.hp > 0)
}
export function canAttackObject(o: BattleObject, team: number) {
  return o.hp > 0 && !o.locked && o.kind !== 'chest' && (o.kind === 'monster' || o.team !== team)
}
export function awardCampXp(progress: Map<string, BattleProgress>, team: string[], contributors: string[]) {
  const participating = new Set(contributors)
  for (const id of team) {
    const p = progress.get(id)
    if (p) p.xp = Math.min((BATTLE.maxLevel - 1) * BATTLE.xpPerLevel,
      p.xp + Math.round(BATTLE.monsterXp * (participating.has(id) ? 1 : BATTLE.share)))
  }
}
