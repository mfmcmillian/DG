import { AUTH_SERVER_PEER_ID } from '@dcl/sdk/network/message-bus-sync'
import { isSolo, onNet, sendNet } from './net'
import { ClearBoards, clearWeek, emptyClearBoards } from './shared/clearLeaderboard'
let token = 0
const pending = new Map<string, { token: number; sent: number; started: number; level: number; diff: number; data?: ClearBoards }>()
export function initializeClearLeaderboard() {
  onNet('clearBoardState', (msg, ctx) => {
    // SDK Room authenticates client-bound messages and invokes cb(payload) without context.
    if (ctx && ctx.from !== AUTH_SERVER_PEER_ID) return
    const key = msg.run || 'browse', state = pending.get(key)
    if (!state || state.token !== msg.token) return
    try { state.data = JSON.parse(msg.data) as ClearBoards } catch { /* retry remains possible */ }
  })
}
export function requestClearBoard(level: number, diff: number, run = '') {
  const key = run || 'browse'
  if (pending.size > 8) pending.clear()
  const state = { token: ++token, sent: Date.now(), started: Date.now(), level, diff }
  pending.set(key, state)
  sendNet('clearBoardRequest', { token, level, diff, run })
}
export function getClearBoard(level: number, diff: number, run = ''): ClearBoards | undefined {
  if (isSolo()) return emptyClearBoards('Leaderboards need a connection to the World server.')
  const state = pending.get(run || 'browse')
  const rolledOver = !run && !!state?.data?.weekStart && state.data.weekStart !== clearWeek(Date.now())
  if (!state || state.level !== level || state.diff !== diff || rolledOver) requestClearBoard(level, diff, run)
  if (state && state.level === level && state.diff === diff && !state.data) {
    if (Date.now() - state.started > 20000) state.data = emptyClearBoards('Leaderboard timed out. Select Refresh to retry.')
    else if (Date.now() - state.sent > 8000) {
      state.sent = Date.now()
      sendNet('clearBoardRequest', { token: state.token, level, diff, run })
    }
  }
  return state?.level === level && state?.diff === diff ? state.data : undefined
}
