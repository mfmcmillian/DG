import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { knownHeroVitals } from './allyVitals'
import { heroTagText } from './heroNameTag'
import { MenuAction } from './menuUi'
import { localAddress } from './multiplayer'
import { getPlayerVitals } from './playerCharacter'
import { getPvpState, leavePvp, pvpActive, rematchPvp, returnFromPvp } from './pvp'

const ink = Color4.create(0.025, 0.04, 0.065, 0.94)
const white = Color4.create(0.95, 0.97, 1, 1)
const muted = Color4.create(0.68, 0.74, 0.82, 1)
const blue = Color4.create(0.24, 0.68, 1, 1)
const red = Color4.create(1, 0.3, 0.24, 1)
const gold = Color4.create(1, 0.82, 0.3, 1)

function healthOf(id: string): { health: number; max: number } {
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
      const ratio = Math.max(0, Math.min(1, vitals.health / Math.max(1, vitals.max)))
      return <UiEntity key={id} uiTransform={{ width: 220 * s, height: 31 * s, margin: { bottom: 4 * s }, flexDirection: 'column', pointerFilter: 'none' }}>
        <Label value={heroTagText(id)} color={vitals.health > 0 ? white : muted} fontSize={11 * s}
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
  if (state.phase === 'countdown') return `ROUND ${state.round} IN ${Math.max(1, Math.ceil(state.left))}`
  if (state.phase === 'fight') return `${Math.max(0, Math.ceil(state.left))}`
  if (state.phase === 'overtime') return `OVERTIME · ${Math.max(0, Math.ceil(state.left))}`
  if (state.phase === 'round') return state.winner ? `TEAM ${state.winner === 1 ? 'BLUE' : 'RED'} TAKES THE ROUND` : 'ROUND DRAW'
  if (state.phase === 'done') return state.winner ? `TEAM ${state.winner === 1 ? 'BLUE' : 'RED'} WINS` : 'MATCH DRAW'
  return ''
}

export function PvpHud({ width, scale: s }: { width: number; scale: number }) {
  if (!pvpActive()) return null
  const state = getPvpState()
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: width / 2 - 330 * s, top: 22 * s }, width: 660 * s,
    flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>
    <UiEntity uiTransform={{ width: '100%', minHeight: 80 * s, padding: { top: 8 * s, bottom: 8 * s, left: 14 * s, right: 14 * s },
      borderRadius: 8 * s, borderWidth: s, borderColor: gold, flexDirection: 'row', justifyContent: 'space-between', pointerFilter: 'none' }}
      uiBackground={{ color: ink }}>
      <Team members={state.teamA} color={blue} align="left" scale={s} />
      <UiEntity uiTransform={{ width: 110 * s, flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>
        <Label value={`${state.scoreA}  —  ${state.scoreB}`} color={gold} font="serif" fontSize={28 * s} textWrap="nowrap"
          uiTransform={{ width: '100%', height: 35 * s, pointerFilter: 'none' }} />
        <Label value={phaseLine()} color={white} fontSize={11 * s} textWrap="nowrap"
          uiTransform={{ width: 230 * s, height: 20 * s, pointerFilter: 'none' }} />
      </UiEntity>
      <Team members={state.teamB} color={red} align="right" scale={s} />
    </UiEntity>
    {state.phase === 'done'
      ? <UiEntity uiTransform={{ positionType: 'absolute', position: { right: -236 * s, top: 2 * s }, flexDirection: 'row', pointerFilter: 'none' }}>
        <MenuAction id="pvp-rematch" text={`Rematch ${state.rematch}/${state.members.length}`} onClick={rematchPvp} width={130} height={34} scale={s} fontSize={11} />
        <UiEntity uiTransform={{ width: 8 * s, pointerFilter: 'none' }} />
        <MenuAction id="pvp-return" text="Return" onClick={returnFromPvp} width={100} height={34} scale={s} fontSize={11} />
      </UiEntity>
      : <UiEntity uiTransform={{ positionType: 'absolute', position: { right: -126 * s, top: 2 * s }, pointerFilter: 'none' }}>
        <MenuAction id="pvp-forfeit" text="Forfeit" onClick={leavePvp} width={110} height={34} scale={s} fontSize={11} />
      </UiEntity>}
    <Label value={`${state.mode}V${state.mode} · PVP-SCALED SKILLS · BLOCK · DODGE`} color={muted} fontSize={10 * s} textWrap="nowrap"
      uiTransform={{ width: 280 * s, height: 18 * s, margin: { top: 3 * s }, pointerFilter: 'none' }} />
  </UiEntity>
}
