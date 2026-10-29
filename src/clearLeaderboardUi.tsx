import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { menuColors, MenuAction } from './menuUi'
import { LEVELS, DIFFICULTIES } from './shared/levels'
import { clearTime, ClearBoardView } from './shared/clearLeaderboard'
import { getClearBoard, requestClearBoard } from './clearLeaderboard'
import { localAddress } from './multiplayer'
import { ProfileLink } from './playerProfileUi'
import { CHARACTERS } from './characterPicker'

const { white, muted, gold, card } = menuColors
let level = 0, diff = 0, weekly = true, page = 0
export function openClearLeaderboard(l: number, d: number) {
  level = LEVELS.some(x => x.id === l && !x.hidden) ? l : 0
  diff = DIFFICULTIES.some(x => x.id === d) ? d : 0
  page = 0
  requestClearBoard(level, diff)
}
function pick(kind: 'level' | 'diff', direction: number) {
  const options = kind === 'level' ? LEVELS.filter(l => !l.hidden) : DIFFICULTIES
  const current = kind === 'level' ? level : diff
  const value = options[(options.findIndex(x => x.id === current) + direction + options.length) % options.length].id
  if (kind === 'level') level = value
  else diff = value
  page = 0
  requestClearBoard(level, diff)
}
export function placement(view: ClearBoardView): string {
  if (!view.rank) return 'No top-100 time yet'
  return '#' + view.rank + ' · ' + clearTime(view.best) + (view.gap ? ' · ' + clearTime(view.gap) + ' to next faster hero' : ' · Fastest time')
}
export function ClearLeaderboardPage({ scale: s }: { scale: number }) {
  const data = getClearBoard(level, diff)
  const board = data ? (weekly ? data.week : data.all) : undefined
  const rows = board?.rows ?? [], pages = Math.max(1, Math.ceil(rows.length / 6))
  page = Math.min(page, pages - 1)
  const text = (value: string, height = 26, color = muted) => <Label value={value} fontSize={16 * s} color={color} textAlign="middle-center" textWrap="nowrap" uiTransform={{ width: '100%', height: height * s, flexShrink: 0, pointerFilter: 'none' }} />
  const selector = (kind: 'level' | 'diff', name: string) => <UiEntity uiTransform={{ width: '100%', height: 44 * s, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
    <MenuAction id={'board-' + kind + '-prev'} text="‹" width={48} height={40} scale={s} onClick={() => pick(kind, -1)} />
    <Label value={name} color={white} fontSize={22 * s} textAlign="middle-center" textWrap="nowrap" uiTransform={{ flexGrow: 1, height: '100%', pointerFilter: 'none' }} />
    <MenuAction id={'board-' + kind + '-next'} text="›" width={48} height={40} scale={s} onClick={() => pick(kind, 1)} />
  </UiEntity>
  return <UiEntity uiTransform={{ width: '100%', flexDirection: 'column', flexGrow: 1 }}>
    {selector('level', LEVELS.find(l => l.id === level)!.name)}
    {selector('diff', DIFFICULTIES.find(d => d.id === diff)!.name)}
    <UiEntity uiTransform={{ width: '100%', height: 50 * s, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <MenuAction id="board-week" text="Weekly" width={180} height={42} scale={s} active={weekly} onClick={() => { weekly = true; page = 0 }} />
      <MenuAction id="board-all" text="All-time" width={180} height={42} scale={s} active={!weekly} onClick={() => { weekly = false; page = 0 }} />
      <MenuAction id="board-refresh" text="Refresh" width={120} height={42} scale={s} onClick={() => requestClearBoard(level, diff)} />
    </UiEntity>
    {text(weekly ? 'Resets Monday 00:00 UTC' : 'Your fastest clear across all weeks')}
    <UiEntity uiTransform={{ width: '100%', height: 252 * s, flexDirection: 'column', flexShrink: 0 }}>
      {!data ? text('Loading leaderboard...', 60) : data.error ? text(data.error, 60) : !rows.length ? text('No clears yet. Set the first time!', 60) : null}
      {rows.slice(page * 6, page * 6 + 6).map(row => {
        const rank = rows.filter(r => r.ms < row.ms).length + 1
        const name = row.name || row.id.slice(0, 6) + '…' + row.id.slice(-4)
        return <UiEntity key={row.id} uiTransform={{ width: '100%', height: 40 * s, margin: { bottom: 2 * s }, flexDirection: 'row', alignItems: 'center', flexShrink: 0 }} uiBackground={{ color: card }}>
          <Label value={'#' + rank} color={gold} fontSize={18 * s} textAlign="middle-center" uiTransform={{ width: '10%', height: '100%' }} />
          <ProfileLink id={row.id} size={32*s}/>
          <Label value={(row.id === localAddress() ? 'You · ' : '') + name.slice(0, 22)} color={row.id === localAddress() ? gold : white} fontSize={18 * s} textAlign="middle-left" textWrap="nowrap" uiTransform={{ width: '34%', height: '100%' }} />
          <Label value={(CHARACTERS.find(c => c.id === row.hero)?.name ?? 'Hero') + ' · ' + row.size + 'P'} color={muted} fontSize={15 * s} textAlign="middle-left" textWrap="nowrap" uiTransform={{ width: '30%', height: '100%' }} />
          <Label value={clearTime(row.ms)} color={white} fontSize={20 * s} textAlign="middle-center" uiTransform={{ width: '20%', height: '100%' }} />
        </UiEntity>
      })}
    </UiEntity>
    {text(board && !data?.error ? 'Your best: ' + placement(board) : '', 30, gold)}
    <UiEntity uiTransform={{ width: '100%', height: 44 * s, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
      <MenuAction id="board-prev" text="Previous" width={130} height={40} scale={s} disabled={page === 0} onClick={() => page--} />
      <Label value={(page + 1) + ' / ' + pages} color={muted} fontSize={16 * s} textAlign="middle-center" uiTransform={{ flexGrow: 1, height: '100%' }} />
      <MenuAction id="board-next" text="Next" width={130} height={40} scale={s} disabled={page + 1 >= pages} onClick={() => page++} />
    </UiEntity>
    {text('Top 100 heroes · Best per wallet · Solo and parties · New clears only', 26)}
  </UiEntity>
}
export function ClearResultPlacement({ level, diff, run, scale: s }: { level: number; diff: number; run: string; scale: number }) {
  const data = getClearBoard(level, diff, run)
  return <UiEntity uiTransform={{ width: '100%', flexDirection: 'column', flexShrink: 0, pointerFilter: 'none' }}>
    {(data?.error ? [data.error] : data ? ['Weekly best: ' + placement(data.week), 'All-time best: ' + placement(data.all)] : ['Checking leaderboard...']).map((line, i) =>
      <Label key={String(i)} value={line} color={gold} fontSize={14 * s} textAlign="middle-center" textWrap="nowrap" uiTransform={{ width: '100%', height: 22 * s, flexShrink: 0, pointerFilter: 'none' }} />)}
  </UiEntity>
}
