// Presentation-only advice derived from the authoritative match snapshot.
import { BATTLE, BattleObject } from './shared/pvpBattle'
import { SKILL_LEVELS } from './shared/skills'
export type GuidePlayer = { level: number; xp: number; boost: string; boostLeft: number; respawn: number }
export type GuideInput = { key: string; phase: string; clock: number; left: number; team: number; scoreA: number; scoreB: number;
  objects: BattleObject[]; player?: GuidePlayer; position?: { x: number; z: number } }
export type GuideCue = { title: string; detail: string; target?: BattleObject; kind: 'farm' | 'attack' | 'defend' | 'boost' | 'info' }
export type GuideNotice = { title: string; detail: string; kind: GuideCue['kind']; until: number }
let key = '', previous: GuideInput | undefined, notice: GuideNotice | undefined
let dangerId = '', dangerUntil = 0
export function resetPvpGuide() { key = ''; previous = undefined; notice = undefined; dangerId = ''; dangerUntil = 0 }
export function guideNotice(clock: number) { return notice && notice.until > clock ? notice : undefined }
export function observePvpGuide(next: GuideInput, skillNames: string[]): boolean {
  if (key !== next.key) { resetPvpGuide(); key = next.key; previous = next; return false }
  const old = previous
  previous = next
  if (!old || next.phase !== 'fight') return false
  let event: Omit<GuideNotice, 'until'> | undefined
  const changed = next.objects.filter(o => { const before = old.objects.find(p => p.id === o.id); return before && before.hp > o.hp && (o.kind === 'outer' || o.kind === 'core') })
  const threatened = changed.find(o => o.team === next.team && o.hp > 0)
  if (threatened) { dangerId = threatened.id; dangerUntil = next.clock + 5 }
  if (old.phase === 'countdown') event = { title: 'THE BATTLE BEGINS', detail: 'Farm to unlock skills. Enemy targets are worth 100 points.', kind: 'farm' }
  if (old.left > 60 && next.left <= 60) event = { title: 'FINAL MINUTE', detail: 'Most points wins. One target is worth ten player kills.', kind: 'attack' }
  const unlocked = SKILL_LEVELS.map((level, slot) => ({ level, slot })).filter(s => (old.player?.level ?? 1) < s.level && (next.player?.level ?? 1) >= s.level)
  if (unlocked.length) event = { title: unlocked.length === 1 ? `${skillNames[unlocked[0].slot] ?? 'NEW SKILL'} UNLOCKED` : `${unlocked.length} SKILLS UNLOCKED`, detail: `Ready in skill ${unlocked.length === 1 ? 'slot' : 'slots'} ${unlocked.map(s => s.slot + 1).join(', ')}.`, kind: 'farm' }
  if (next.player?.boost && (old.player?.boost !== next.player.boost || next.player.boostLeft > (old.player?.boostLeft ?? 0) + 1)) event = {
    title: next.player.boost === 'might' ? 'MIGHT CLAIMED' : 'WARD CLAIMED', detail: `${next.player.boost === 'might' ? '+25% damage' : '20% less damage taken'} for 20 seconds. Your boost starts now.`, kind: 'boost' }
  const destroyed = changed.find(o => o.hp === 0)
  if (destroyed) event = { title: destroyed.team === next.team ? 'YOUR TARGET WAS DESTROYED' : '+100 · ENEMY TARGET DESTROYED', detail: destroyed.team === next.team ? 'The enemy scores 100 points.' : 'Keep the pressure on. The timer still decides the match.', kind: destroyed.team === next.team ? 'defend' : 'attack' }
  const exposed = next.objects.find(o => o.kind === 'core' && !o.locked && old.objects.find(p => p.id === o.id)?.locked)
  if (exposed) event = { title: exposed.team === next.team ? 'YOUR CORE IS EXPOSED' : 'ENEMY CORE EXPOSED', detail: exposed.team === next.team ? 'Both outer targets are down. Defend your final target.' : 'Both outer targets are down. The core can now take damage.', kind: exposed.team === next.team ? 'defend' : 'attack' }
  if (!event) return false
  notice = { ...event, until: next.clock + 4 }
  return true
}
export function pvpGuide(input: GuideInput): GuideCue {
  const { objects, player, team, position, clock } = input
  const distance = (o: BattleObject) => position ? Math.hypot(o.x - position.x, o.z - position.z) : Infinity
  const nearest = (list: BattleObject[]) => [...list].sort((a,b) => distance(a) - distance(b))[0]
  if (player?.respawn) return { title: 'BACK IN THE FIGHT SOON', detail: 'You keep your match level. Respawn at your protected base.', kind: 'info' }
  const danger = objects.find(o => o.id === dangerId && o.hp > 0 && o.team === team)
  if (danger && clock < dangerUntil) return { title: 'DEFEND YOUR TARGET', detail: 'It is taking damage. Stop the enemy push.', target: danger, kind: 'defend' }
  const chest = nearest(objects.filter(o => o.kind === 'chest' && o.hp > 0))
  if (chest && distance(chest) <= 4 && !player?.boost && input.left > 60) {
    const camp = chest.id.split(':').slice(1).join(':')
    const guard = nearest(objects.filter(o => o.hp > 0 && o.id.startsWith(`monster:${camp}:`)))
    return guard ? { title: 'CLEAR THIS CAMP', detail: 'Defeat its guardians to open the boost chest.', target: guard, kind: 'farm' }
      : { title: 'CLAIM YOUR BOOST', detail: `${chest.boost === 'might' ? '+25% damage' : '20% less damage taken'} for 20 seconds. Only the opener gets it.`, target: chest, kind: 'boost' }
  }
  const enemy = nearest(objects.filter(o => o.team !== team && o.hp > 0 && (o.kind === 'outer' || o.kind === 'core') && !o.locked))
  const locked = nearest(objects.filter(o => o.kind === 'core' && o.team !== team && o.hp > 0 && o.locked))
  if (locked && distance(locked) < 7 && enemy) return { title: 'CORE PROTECTED', detail: 'Destroy both enemy outer targets first. Follow the ATTACK marker.', target: enemy, kind: 'attack' }
  const monster = nearest(objects.filter(o => o.kind === 'monster' && o.hp > 0))
  const nextSkill = SKILL_LEVELS.find(level => level > (player?.level ?? 1))
  const xpToSkill = nextSkill ? (nextSkill - 1) * BATTLE.xpPerLevel - (player?.xp ?? 0) : Infinity
  // A nearby camp can complete an unlock; don't send everyone into endless pushes at level five.
  if (!player?.boost && input.left > 75 && monster && distance(monster) <= 8 && xpToSkill <= BATTLE.monsterXp) return {
    title: 'ONE GUARDIAN FROM YOUR NEXT SKILL', detail: 'Help defeat this guardian, then return to the fight.', target: monster, kind: 'farm' }
  const myScore = team === 1 ? input.scoreA : input.scoreB
  const enemyScore = team === 1 ? input.scoreB : input.scoreA
  if (enemy && (player?.boost || (player?.level ?? 1) >= 5 || input.left <= 60)) return {
    title: player?.boost ? 'USE YOUR BOOST' : 'ATTACK AN ENEMY TARGET',
    detail: input.left <= 60 && enemyScore > myScore
      ? `Behind by ${enemyScore - myScore}. A target earns 100; each player kill earns 10. Push together.`
      : 'Use either outer lane. Cover blocks attacks; rotate through the crossing.', target: enemy, kind: 'attack' }
  if (monster && (player?.level ?? 1) < 14) {
    const next = SKILL_LEVELS.find(l => l > (player?.level ?? 1))
    return { title: 'FARM TO UNLOCK SKILLS', detail: `Next skill at level ${next}. Clear a camp, claim a boost, then consider a push.`, target: monster, kind: 'farm' }
  }
  return enemy ? { title: 'PRESS THE ATTACK', detail: 'No nearby farming opportunity. Enemy targets are worth 100.', target: enemy, kind: 'attack' }
    : { title: 'FIGHT FOR THE FINAL POINTS', detail: 'Enemy targets are gone. Each player kill adds 10 points.', kind: 'attack' }
}

/** Horizontal direction relative to the rendered camera, independent of camera preference. */
export function guideBearing(dx: number, dz: number, forward: { x: number; z: number }, right: { x: number; z: number }) {
  const length = Math.hypot(forward.x, forward.z)
  const fx = length > 0.05 ? forward.x / length : -right.z
  const fz = length > 0.05 ? forward.z / length : right.x
  const angle = Math.atan2(dx * right.x + dz * right.z, dx * fx + dz * fz)
  return ['AHEAD', 'AHEAD RIGHT', 'RIGHT', 'BEHIND RIGHT', 'BEHIND', 'BEHIND LEFT', 'LEFT', 'AHEAD LEFT'][(Math.round(angle / (Math.PI / 4)) + 8) % 8]
}
