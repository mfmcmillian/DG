import { sceneTransitionActive } from './sceneTransitionUi'
import { uiViewport } from './uiScale'
import { pvpGuide, guideNotice } from './pvpGuidance'
import { SKILL_LEVELS } from './shared/skills'
import { BATTLE } from './shared/pvpBattle'
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { knownHeroVitals } from './allyVitals'
import { heroTagText } from './heroNameTag'
import { MenuAction } from './menuUi'
import { localAddress } from './multiplayer'
import { getPlayerVitals } from './playerCharacter'
import { pvpConnectionDelayed, pvpGuideInput, pvpGuideDirection, inPvpSpawn, getBattlefield, myBattleProgress, nearestPvpChest, claimPvpChest, getPvpState, leavePvp, pvpActive, rematchPvp, returnFromPvp } from './pvp'

const ink = Color4.create(0.025, 0.04, 0.065, 0.94)
const white = Color4.create(0.95, 0.97, 1, 1)
const muted = Color4.create(0.68, 0.74, 0.82, 1)
const blue = Color4.create(0.24, 0.68, 1, 1)
const red = Color4.create(1, 0.3, 0.24, 1)
const gold = Color4.create(1, 0.82, 0.3, 1)

function healthOf(id: string): { health: number; max: number } {
  const authoritative = getBattlefield().players.find(p => p.id === id)
  if (authoritative) return authoritative
  if (id === localAddress()) {
    const vitals = getPlayerVitals()
    return { health: vitals.health, max: vitals.maxHealth }
  }
  return knownHeroVitals(id) ?? { health: 1, max: 1 }
}

function Team({ members, color, align, scale: s }: { members: string[]; color: Color4; align: 'left' | 'right'; scale: number }) {
  return <UiEntity uiTransform={{ width: 260 * s, flexDirection: 'column', alignItems: align === 'left' ? 'flex-start' : 'flex-end', pointerFilter: 'none' }}>
    {members.map((id) => {
      const vitals = healthOf(id)
      const p = getBattlefield().players.find(player => player.id === id)
      const ratio = Math.max(0, Math.min(1, vitals.health / Math.max(1, vitals.max)))
      return <UiEntity key={id} uiTransform={{ width: 220 * s, height: 31 * s, margin: { bottom: 4 * s }, flexDirection: 'column', pointerFilter: 'none' }}>
        <Label value={`${heroTagText(id).slice(0, 16)} · Lv ${p?.level ?? 1} · ${p && !p.connected ? "OFFLINE" : p?.respawn ? `BACK ${Math.ceil(p.respawn)}s` : p?.protected ? "SHIELDED" : p?.boost ? p.boost.toUpperCase() : "READY"}`} color={vitals.health > 0 ? white : muted} fontSize={11 * s}
          textAlign={align === 'left' ? 'middle-left' : 'middle-right'} textWrap="nowrap"
          uiTransform={{ width: '100%', height: 18 * s, pointerFilter: 'none' }} />
        <UiEntity uiTransform={{ width: '100%', height: 7 * s, flexDirection: align === 'left' ? 'row' : 'row-reverse', borderRadius: 3 * s, pointerFilter: 'none' }}
          uiBackground={{ color: Color4.create(0.05, 0.07, 0.1, 0.9) }}>
          <UiEntity uiTransform={{ width: `${ratio * 100}%`, height: '100%', borderRadius: 3 * s, pointerFilter: 'none' }} uiBackground={{ color }} />
        </UiEntity>
      </UiEntity>
    })}
  </UiEntity>
}

function phaseLine(): string {
  const state = getPvpState()
  if (state.boundary > 0) return `RETURN TO THE ARENA · ${Math.max(1, Math.ceil(state.boundary))}`
  if (state.phase === 'countdown') return getBattlefield().ready < state.members.length
    ? `PLAYERS READY ${getBattlefield().ready}/${state.members.length}`
    : `STARTS IN ${Math.max(1, Math.ceil(state.left))}`
  if (state.phase === 'fight') { const seconds = Math.ceil(Math.max(0, state.left)); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` }
  if (state.phase === 'overtime') return `OVERTIME · ${Math.max(0, Math.ceil(state.left))}`
  if (state.phase === 'round') return state.winner ? `TEAM ${state.winner === 1 ? 'BLUE' : 'RED'} TAKES THE ROUND` : 'ROUND DRAW'
  if (state.phase === 'done') return state.winner ? `TEAM ${state.winner === 1 ? 'BLUE' : 'RED'} WINS` : 'MATCH DRAW'
  return ''
}

let detailsOpen = false, rulesOpen = false, confirmForfeit = false, hudMatch = ''
function Rules({ scale: s, team, countdown }: { scale: number; team: string; countdown?: string }) {
  const steps = [
    ['01  FARM', 'Kill guardians to gain levels.', 'Skills unlock at 2 / 5 / 9 / 14.'],
    ['02  POWER UP', 'Clear a camp. Open its chest.', '20-second boost for you. Enemies can steal it.'],
    ['03  PUSH', 'Break both enemy outer targets.', 'Use north or south lane. Each target earns 100.']
  ]
  return <UiEntity uiTransform={{ width: '100%', padding: 14 * s, margin: { top: 8 * s }, flexDirection: 'column', borderRadius: 8 * s, borderWidth: s, borderColor: gold, pointerFilter: 'none' }} uiBackground={{ color: ink }}>
    <Label value={countdown ? `${getPvpState().mode}V${getPvpState().mode} · YOU ARE ${team} · ${countdown}` : 'THE BATTLE PLAN'} color={gold} font="sans-serif" fontSize={23 * s} uiTransform={{ width: '100%', height: 34 * s }} />
    {steps.map(([title, line, detail]) => <UiEntity key={title} uiTransform={{ width: '100%', flexDirection: 'row', height: 48 * s, alignItems: 'center', pointerFilter: 'none' }}>
      <Label value={title} color={gold} fontSize={16 * s} textAlign="middle-left" uiTransform={{ width: 150 * s, height: '100%' }} />
      <UiEntity uiTransform={{ flexDirection: 'column', flexGrow: 1, pointerFilter: 'none' }}>
        <Label value={line} color={white} fontSize={16 * s} textAlign="middle-left" uiTransform={{ width: '100%', height: 23 * s }} />
        <Label value={detail} color={muted} fontSize={14 * s} textAlign="middle-left" uiTransform={{ width: '100%', height: 23 * s }} />
      </UiEntity>
    </UiEntity>)}
    <Label value="5 MINUTES · KILL +10 · TARGET +100 · MOST POINTS WINS" color={white} fontSize={15 * s} uiTransform={{ width: '100%', height: 30 * s }} />
    <Label value="Start at level 1. Basic attacks work immediately; the four skills unlock as you level." color={muted} fontSize={14 * s} uiTransform={{ width: '100%', height: 26 * s }} />
    <Label value="Farmers get 100 XP per guardian; each other teammate gets 60. Maximum level: 14." color={muted} fontSize={14 * s} uiTransform={{ width: '100%', height: 26 * s }} />
    <Label value="The core is worth 100 too. Destroying it does not end the match. Ties are draws." color={muted} fontSize={14 * s} uiTransform={{ width: '100%', height: 26 * s }} />
    <Label value="Cover blocks attacks. Use the crossing to rotate. Death keeps your level." color={muted} fontSize={14 * s} uiTransform={{ width: '100%', height: 26 * s }} />
  </UiEntity>
}
function TargetStatus({ team, scale: s }: { team: number; scale: number }) {
  const objects = getBattlefield().objects.filter(o => o.team === team && (o.kind === 'outer' || o.kind === 'core'))
  return <UiEntity uiTransform={{ flexDirection: 'row', justifyContent: 'center', width: '100%', pointerFilter: 'none' }}>
    {objects.map((o, i) => <UiEntity key={o.id} uiTransform={{ width: 74 * s, height: 30 * s, margin: { left: 2 * s, right: 2 * s }, flexDirection: 'column', pointerFilter: 'none' }}>
      <Label value={o.hp <= 0 ? 'DOWN' : o.kind === 'core' ? o.locked ? 'CORE LOCKED' : 'CORE OPEN' : `OUTER ${i + 1}`} color={o.hp <= 0 ? muted : team === 1 ? blue : red} fontSize={11 * s} uiTransform={{ width: '100%', height: 22 * s }} />
      <UiEntity uiTransform={{ width: '100%', height: 4 * s, pointerFilter: 'none' }} uiBackground={{ color: Color4.create(.15,.17,.2,1) }}>
        <UiEntity uiTransform={{ width: `${o.max ? o.hp / o.max * 100 : 0}%`, height: '100%', pointerFilter: 'none' }} uiBackground={{ color: team === 1 ? blue : red }} />
      </UiEntity>
    </UiEntity>)}
  </UiEntity>
}
export function PvpHud({ width, scale: s }: { width: number; scale: number }) {
  if (!pvpActive() || sceneTransitionActive()) return null
  const viewport = uiViewport()
  s = Math.min(s, Math.max(0.4, (width - 24) / 700))
  const state = getPvpState(), input = pvpGuideInput(), progress = myBattleProgress()
  const key = `${state.id}:${state.round}`
  if (hudMatch !== key) { hudMatch = key; detailsOpen = false; rulesOpen = false; confirmForfeit = false }
  const mine = state.teamA.includes(localAddress()) ? 1 : 2
  const teamName = mine === 1 ? 'BLUE' : 'RED'
  const cue = pvpGuide(input), notice = guideNotice(input.clock), chest = nearestPvpChest()
  const nextLevel = SKILL_LEVELS.find(level => level > (progress?.level ?? 1))
  const xpLeft = nextLevel ? (nextLevel - 1) * BATTLE.xpPerLevel - (progress?.xp ?? 0) : 0
  const nextSlot = nextLevel ? SKILL_LEVELS.indexOf(nextLevel) + 1 : 0
  const myScore = mine === 1 ? state.scoreA : state.scoreB, theirScore = mine === 1 ? state.scoreB : state.scoreA
  const lead = myScore === theirScore ? 'TIED' : myScore > theirScore ? `LEADING +${myScore - theirScore}` : `TRAILING ${theirScore - myScore}`
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: (width - 700 * s) / 2, top: Math.max(12, viewport.reserved.top + 8) }, width: 700 * s, flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>
    <UiEntity uiTransform={{ width: '100%', padding: 8 * s, borderRadius: 8 * s, borderWidth: s, borderColor: mine === 1 ? blue : red, flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }} uiBackground={{ color: ink }}>
      <UiEntity uiTransform={{ width: 245 * s, flexDirection: 'column', pointerFilter: 'none' }}>
        <Label value={`BLUE${mine === 1 ? ' · YOUR TEAM' : ' · ENEMY'}`} color={blue} fontSize={16 * s} uiTransform={{ width: '100%', height: 26 * s }} />
        <Label value={`${state.scoreA}`} color={white} fontSize={30 * s} uiTransform={{ width: '100%', height: 36 * s }} />
        <TargetStatus team={1} scale={s} />
      </UiEntity>
      <UiEntity uiTransform={{ width: 194 * s, flexDirection: 'column', pointerFilter: 'none' }}>
        <Label value={phaseLine()} color={state.left <= 60 && state.phase === 'fight' ? gold : white} fontSize={state.phase === 'fight' ? 30 * s : 16 * s} uiTransform={{ width: '100%', height: 38 * s }} />
        <Label value={lead} color={gold} fontSize={14 * s} uiTransform={{ width: '100%', height: 24 * s }} />
        <Label value="KILL +10 / TARGET +100" color={muted} fontSize={12 * s} uiTransform={{ width: '100%', height: 22 * s }} />
      </UiEntity>
      <UiEntity uiTransform={{ width: 245 * s, flexDirection: 'column', pointerFilter: 'none' }}>
        <Label value={`RED${mine === 2 ? ' · YOUR TEAM' : ' · ENEMY'}`} color={red} fontSize={16 * s} uiTransform={{ width: '100%', height: 26 * s }} />
        <Label value={`${state.scoreB}`} color={white} fontSize={30 * s} uiTransform={{ width: '100%', height: 36 * s }} />
        <TargetStatus team={2} scale={s} />
      </UiEntity>
    </UiEntity>
    {pvpConnectionDelayed() ? <Label value="CONNECTION DELAY · Waiting for the server" color={gold} fontSize={16 * s} uiTransform={{ width: '100%', height: 28 * s }} /> : null}
    {state.phase === 'countdown' || rulesOpen ? <Rules scale={s} team={teamName} countdown={state.phase === 'countdown' ? phaseLine() : undefined} /> : null}
    {state.phase === 'fight' && !rulesOpen ? <UiEntity uiTransform={{ width: '100%', flexDirection: 'column', padding: 8 * s, margin: { top: 5 * s }, borderRadius: 6 * s, pointerFilter: 'none' }} uiBackground={{ color: ink }}>
      <Label value={progress?.respawn ? `RESPAWN IN ${Math.ceil(progress.respawn)}s · KEEP YOUR LEVEL` : `${cue.title}${cue.target ? ` · ${pvpGuideDirection(cue.target)}` : ''}`} color={cue.kind === 'defend' ? red : gold} fontSize={17 * s} textAlign="middle-left" uiTransform={{ width: '100%', height: 26 * s }} />
      <Label value={inPvpSpawn() ? 'Protected base: step out to fight. The gold crest marks your suggested destination.' : progress?.shield ? `SPAWN SHIELD · ${Math.ceil(progress.shield)}s · Attacking ends protection.` : cue.detail} color={white} fontSize={14 * s} textAlign="middle-left" uiTransform={{ width: '100%', height: 26 * s }} />
      <Label value={`LEVEL ${progress?.level ?? 1}/14 · ${nextLevel ? `${Math.max(0,xpLeft)} XP to skill ${nextSlot} at Lv ${nextLevel}` : 'ALL FOUR SKILLS UNLOCKED'}${progress?.boost ? ` · ${progress.boost.toUpperCase()} ${Math.ceil(progress.boostLeft)}s` : ''}`} color={muted} fontSize={14 * s} textAlign="middle-left" uiTransform={{ width: '100%', height: 24 * s }} />
    </UiEntity> : null}
    {state.phase === 'fight' && !rulesOpen ? getBattlefield().events.slice(-3).map((event, i) => <Label key={`battle-event-${i}`} value={`${event.team === mine ? 'YOUR TEAM' : 'ENEMY'} +${event.points} · ${heroTagText(event.actor).slice(0, 16)} ${event.points === 100 ? 'destroyed a target' : `defeated ${heroTagText(event.target).slice(0, 16)}`}`} color={event.team === mine ? blue : red} fontSize={14 * s} uiTransform={{ width: '100%', height: 24 * s, pointerFilter: 'none' }} />) : null}
    {notice && state.phase === 'fight' && !rulesOpen ? <UiEntity uiTransform={{ width: '100%', padding: 6 * s, margin: { top: 5 * s }, flexDirection: 'column', borderRadius: 6 * s, pointerFilter: 'none' }} uiBackground={{ color: Color4.create(.12,.09,.035,.96) }}>
      <Label value={notice.title.toUpperCase()} color={gold} fontSize={19 * s} uiTransform={{ width: '100%', height: 28 * s }} />
      <Label value={notice.detail} color={white} fontSize={14 * s} uiTransform={{ width: '100%', height: 25 * s }} />
    </UiEntity> : null}
    {state.phase === 'done' ? <UiEntity uiTransform={{ width: '100%', padding: 12 * s, flexDirection: 'column', margin: { top: 8 * s }, pointerFilter: 'none' }} uiBackground={{ color: ink }}>
      <Label value={getBattlefield().endReason === 'loading' ? 'MATCH CANCELLED' : state.winner === 0 ? 'DRAW' : state.winner === mine ? 'VICTORY' : 'DEFEAT'} font="sans-serif" color={gold} fontSize={32 * s} uiTransform={{ width: '100%', height: 42 * s }} />
      <Label value={`Your team ${myScore} · Enemy ${theirScore}. Match levels and boosts reset next game.`} color={white} fontSize={16 * s} uiTransform={{ width: '100%', height: 30 * s }} />
      <Label value={getBattlefield().endReason === 'loading' ? 'Not all players loaded in time.' : getBattlefield().endReason === 'disconnect' ? state.winner === 0 ? 'Both teams disconnected. No winner.' : 'A whole team disconnected.' : getBattlefield().endReason === 'forfeit' ? 'A player forfeited the match for their team.' : 'Time is up. Highest score wins.'} color={muted} fontSize={14 * s} uiTransform={{ width: '100%', height: 26 * s }} />
      <Label value={`${getBattlefield().canRematch ? 'Everyone must choose Rematch.' : 'A player left. Return to the hall to form a new match.'} Returning to hall in ${Math.ceil(state.left)}s.`} color={muted} fontSize={14 * s} uiTransform={{ width: '100%', height: 26 * s }} />
      <UiEntity uiTransform={{ flexDirection: 'row', justifyContent: 'center', pointerFilter: 'none' }}>
        <MenuAction id="pvp-rematch" text={`Rematch ${state.rematch}/${state.members.length}`} onClick={rematchPvp} disabled={!getBattlefield().canRematch} width={170} height={40} scale={s} fontSize={15} />
        <MenuAction id="pvp-return" text="Return to hall" onClick={returnFromPvp} width={170} height={40} scale={s} fontSize={15} />
      </UiEntity>
    </UiEntity> : <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', justifyContent: 'center', margin: { top: 4 * s }, pointerFilter: 'none' }}>
      <MenuAction id="pvp-rules" text={rulesOpen ? 'Hide guide' : 'How to play'} onClick={() => { rulesOpen = !rulesOpen }} width={120} height={34} scale={s} fontSize={13} />
      <MenuAction id="pvp-teams" text={detailsOpen ? 'Hide teams' : 'Teams'} onClick={() => { detailsOpen = !detailsOpen }} width={100} height={34} scale={s} fontSize={13} />
      {detailsOpen ? <MenuAction id="pvp-forfeit" text={confirmForfeit ? "Confirm team loss" : "Forfeit match"} onClick={() => { if (confirmForfeit) leavePvp(); else confirmForfeit = true }} width={170} height={34} scale={s} fontSize={13} /> : null}
      {chest && state.phase === 'fight' && !progress?.respawn ? <MenuAction id="pvp-chest" text={`Open ${chest.boost} · 20s`} onClick={() => claimPvpChest(chest.id)} width={200} height={40} scale={s} fontSize={15} /> : null}
    </UiEntity>}
    {detailsOpen ? <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', justifyContent: 'space-between', padding: 8 * s, pointerFilter: 'none' }} uiBackground={{ color: ink }}><Team members={state.teamA} color={blue} align="left" scale={s} /><Team members={state.teamB} color={red} align="right" scale={s} /></UiEntity> : null}
  </UiEntity>
}
