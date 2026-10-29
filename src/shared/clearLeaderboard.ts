/** One best clear per wallet, fortress and difficulty. Times use server milliseconds. */
export type ClearRow = { id: string; name: string; hero: string; ms: number; size: number }
export const CLEAR_BOARD_LIMIT = 100
export type ClearBoardView = { rows: ClearRow[]; rank: number; best: number; gap: number }
export type ClearBoards = { week: ClearBoardView; all: ClearBoardView; weekStart: string; error: string }

/** Monday 00:00 UTC; independent of the server's timezone or daylight saving. */
export function clearWeek(now: number): string {
  const day = Math.floor(now / 86400000)
  return new Date((day - ((day + 3) % 7)) * 86400000).toISOString().slice(0, 10)
}
export function clearTime(ms: number): string {
  const total = Math.round(Math.max(0, ms))
  return Math.floor(total / 60000) + ':' + String(Math.floor(total / 1000) % 60).padStart(2, '0') + '.' + String(total % 1000).padStart(3, '0')
}
export function addClear(rows: readonly ClearRow[], entry: ClearRow): ClearRow[] {
  const before = rows.find(r => r.id === entry.id)
  if (before && before.ms <= entry.ms) return [...rows]
  return [...rows.filter(r => r.id !== entry.id), entry]
    .sort((a, b) => a.ms - b.ms || a.id.localeCompare(b.id)).slice(0, CLEAR_BOARD_LIMIT)
}
export function clearView(rows: readonly ClearRow[], id: string): ClearBoardView {
  const mine = rows.find(r => r.id === id)
  const faster = mine ? rows.filter(r => r.ms < mine.ms) : []
  return { rows: [...rows], rank: mine ? faster.length + 1 : 0, best: mine?.ms ?? 0,
    gap: mine && faster.length ? mine.ms - faster[faster.length - 1].ms : 0 }
}
export function emptyClearBoards(error = ''): ClearBoards {
  return { week: clearView([], ''), all: clearView([], ''), weekStart: '', error }
}
