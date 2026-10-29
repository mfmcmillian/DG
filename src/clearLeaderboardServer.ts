import { engine } from '@dcl/sdk/ecs'
import { Storage } from '@dcl/sdk/server'
import { onNet, sendNet } from './net'
import { isHeadless } from './multiplayer'
import { LEVELS, DIFFICULTIES } from './shared/levels'
import { addClear, clearView, clearWeek, ClearRow, ClearBoards, emptyClearBoards } from './shared/clearLeaderboard'

// Serialize reads and writes per board. Never substitute an empty board after a failed read.
const queues = new Map<string, Promise<unknown>>()
const cache = new Map<string, ClearRow[]>()
const requests = new Map<string, number>()
const results = new Map<string, { run: string; at: number; value: Promise<ClearBoards> }>()
function serial<T>(key: string, action: () => Promise<T>): Promise<T> {
  const next = (queues.get(key) ?? Promise.resolve()).catch(() => undefined).then(action)
  queues.set(key, next)
  void next.then(() => { if (queues.get(key) === next) queues.delete(key) }, () => { if (queues.get(key) === next) queues.delete(key) })
  return next
}
function valid(level: number, diff: number): boolean {
  return Number.isInteger(level) && Number.isInteger(diff) && !!LEVELS.find(l => l.id === level && !l.hidden) && !!DIFFICULTIES.find(d => d.id === diff)
}
function keys(level: number, diff: number, now: number): string[] {
  return ['clear:v1:w:' + clearWeek(now) + ':' + level + ':' + diff, 'clear:v1:all:' + level + ':' + diff]
}
function bounded<T>(job: Promise<T>): Promise<T> {
  return new Promise((resolve,reject) => {
    let age=0
    const tick=(dt:number)=>{age+=dt;if(age>=12){engine.removeSystem(tick);reject(Error('Leaderboard storage timeout'))}}
    engine.addSystem(tick)
    job.then(resolve,reject).finally(()=>engine.removeSystem(tick))
  })
}
async function read(key: string): Promise<ClearRow[]> {
  const held = cache.get(key)
  if (held) return held
  const stored = await bounded(Storage.get<{ rows: ClearRow[] }>(key))
  if (stored && (!Array.isArray(stored.rows) || stored.rows.some(r => !r || typeof r.id !== 'string' || typeof r.name !== 'string' || typeof r.hero !== 'string' || !Number.isFinite(r.ms) || r.ms <= 0))) throw Error('Invalid clear board')
  const rows = stored?.rows ?? []
  remember(key, rows)
  return rows
}
function remember(key: string, rows: ClearRow[]) {
  cache.delete(key)
  cache.set(key, rows)
  if (cache.size > 80) cache.delete(cache.keys().next().value!)
}
async function view(level: number, diff: number, id: string, now: number): Promise<ClearBoards> {
  const [week, all] = await Promise.all(keys(level, diff, now).map(key => serial(key, () => read(key))))
  return { week: clearView(week, id), all: clearView(all, id), weekStart: clearWeek(now), error: '' }
}
/** Called only by the authoritative finish path, never by a client time submission. */
export function recordFortressClear(run: string, level: number, diff: number, seconds: number, members: Omit<ClearRow, 'ms'>[], ranked: boolean) {
  if (!isHeadless() || !valid(level, diff)) return
  const now = Date.now()
  const ms = Math.max(1, Math.round(seconds * 1000))
  const job = ranked && Number.isFinite(seconds) && seconds > 0
    ? Promise.all(keys(level, diff, now).map(key => serial(key, async () => {
        let rows = await read(key)
        for (const member of members) rows = addClear(rows, { ...member, ms })
        await Storage.set(key, { rows })
        remember(key, rows)
        return rows
      })))
    : Promise.resolve(undefined)
  for (const member of members) {
    const value = job.then(boards => boards
      ? { week: clearView(boards[0], member.id), all: clearView(boards[1], member.id), weekStart: clearWeek(now), error: '' }
      : emptyClearBoards('Practice run: not ranked.'))
      .catch(() => { console.log('[Clear leaderboard] storage unavailable'); return emptyClearBoards('Leaderboard unavailable. Your dungeon rewards are unchanged.') })
    results.set(member.id, { run, at: now, value })
  }
}
export function initializeClearLeaderboardServer() {
  onNet('clearBoardRequest', (msg, ctx) => {
    if (!isHeadless() || !ctx || !valid(msg.level, msg.diff)) return
    const now = Date.now(), id = ctx.from.toLowerCase()
    for (const [key, at] of requests) if (now - at > 60000) requests.delete(key)
    for (const [key, result] of results) if (now - result.at > 120000) results.delete(key)
    if (now - (requests.get(id) ?? 0) < 500) return
    requests.set(id, now)
    const result = results.get(id)
    const job = msg.run ? (result?.run === msg.run ? result.value : Promise.resolve(emptyClearBoards('Clear result unavailable.'))) : view(msg.level, msg.diff, id, now)
    void bounded(job).catch(() => emptyClearBoards('Leaderboard unavailable. Please retry.')).then(data => {
      sendNet('clearBoardState', { token: msg.token, run: msg.run, data: JSON.stringify(data) }, { to: [ctx.from] })
    })
  })
}
