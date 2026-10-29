// Isolated logic/storage tests. Does not start the scene or touch live storage.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
function load(file, imports = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const module = { exports: {} }
  new Function('require', 'module', 'exports', js)(name => {
    if (!(name in imports)) throw Error('Unexpected import ' + name)
    return imports[name]
  }, module, module.exports)
  return module.exports
}
const shared = load('src/shared/clearLeaderboard.ts')
const row = (id, ms) => ({ id, ms, name: id, hero: 'scout', size: 1 })
assert.equal(shared.clearWeek(Date.parse('2026-10-25T23:59:59Z')), '2026-10-19')
assert.equal(shared.clearWeek(Date.parse('2026-10-26T00:00:00Z')), '2026-10-26')
assert.equal(shared.clearWeek(Date.parse('2027-01-01T12:00:00Z')), '2026-12-28')
assert.equal(shared.clearTime(61001), '1:01.001')
let rows = shared.addClear([], row('a', 10000))
rows = shared.addClear(rows, row('a', 12000))
assert.equal(rows[0].ms, 10000)
rows = shared.addClear(rows, row('b', 10000))
rows = shared.addClear(rows, row('c', 11000))
assert.equal(shared.clearView(rows, 'b').rank, 1)
assert.equal(shared.clearView(rows, 'c').rank, 3)
assert.equal(shared.clearView(rows, 'c').gap, 1000)
assert.equal(shared.clearView(rows, 'missing').rank, 0)
for (let i = 0; i < 110; i++) rows = shared.addClear(rows, row('p' + i, 20000 + i))
assert.equal(rows.length, 100)
assert.equal(shared.clearView(rows, 'p109').rank, 0)
function host(storage) {
  const handlers = {}, replies = []
  const server = load('src/clearLeaderboardServer.ts', {
    '@dcl/sdk/server': { Storage: storage },
    '@dcl/sdk/ecs': { engine: { addSystem() {}, removeSystem() {} } },
    './net': { onNet: (key, fn) => { handlers[key] = fn }, sendNet: (key, msg) => replies.push(msg) },
    './multiplayer': { isHeadless: () => true },
    './shared/levels': { LEVELS: [{ id: 0 }, { id: 1 }, { id: 4, hidden: true }], DIFFICULTIES: [{ id: 0 }, { id: 1 }] },
    './shared/clearLeaderboard': shared
  })
  server.initializeClearLeaderboardServer()
  let token = 0
  return { server, replies, request: (id, run = '', level = 0, diff = 0) => handlers.clearBoardRequest({ run, level, diff, token: ++token }, { from: id }) }
}
const flush = async () => { for (let i = 0; i < 40; i++) await Promise.resolve() }
const member = id => ({ id, name: id, hero: 'scout', size: 2 })
;(async () => {
  const db = new Map()
  const storage = { get: async key => db.get(key), set: async (key, value) => { await Promise.resolve(); db.set(key, structuredClone(value)) } }
  const h = host(storage)
  h.server.recordFortressClear('r1', 0, 0, 12, [member('a')], true)
  h.server.recordFortressClear('r2', 0, 0, 10, [member('b')], true)
  h.request('a', 'r1'); h.request('b', 'r2')
  await flush()
  assert.equal(h.replies.length, 2)
  for (const board of db.values()) assert.equal(board.rows.length, 2, 'simultaneous clears must not overwrite')
  const result = JSON.parse(h.replies.find(r => r.run === 'r2').data)
  assert.equal(result.all.rank, 1)
  h.server.recordFortressClear('practice', 0, 0, 1, [member('dev')], false)
  h.request('dev', 'practice')
  await flush()
  assert.match(JSON.parse(h.replies.find(r => r.run === 'practice').data).error, /Practice/)
  for (const board of db.values()) assert.equal(board.rows.length, 2)
  h.server.recordFortressClear('other', 1, 1, 8, [member('c')], true)
  await flush()
  assert.equal(db.size, 4, 'fortress and difficulty boards must remain separate')
  const writes = db.size
  h.server.recordFortressClear('raid', -1, 0, 1, [member('z')], true)
  h.server.recordFortressClear('hidden', 4, 0, 1, [member('z')], true)
  await flush()
  assert.equal(db.size, writes)
  const restart = host(storage)
  restart.request('reader')
  await flush()
  assert.equal(JSON.parse(restart.replies[0].data).all.rows.length, 2, 'records survive server restart')
  let attemptedWrites = 0
  const broken = host({ get: async () => { throw Error('offline') }, set: async () => { attemptedWrites++ } })
  broken.server.recordFortressClear('failed', 0, 0, 5, [member('x')], true)
  broken.request('x', 'failed')
  await flush()
  assert.equal(attemptedWrites, 0, 'failed reads must never overwrite stored rankings')
  assert.match(JSON.parse(broken.replies[0].data).error, /unavailable/)
  const handlers = {}, sent = []
  const client = load('src/clearLeaderboard.ts', {
    '@dcl/sdk/network/message-bus-sync': { AUTH_SERVER_PEER_ID: 'server' },
    './net': { isSolo: () => false, onNet: (key, fn) => { handlers[key] = fn }, sendNet: (_, msg) => sent.push(msg) },
    './shared/clearLeaderboard': shared
  })
  client.initializeClearLeaderboard()
  client.requestClearBoard(0, 0)
  client.requestClearBoard(1, 1)
  handlers.clearBoardState({ token: sent[0].token, run: '', data: JSON.stringify(result) }, { from: 'server' })
  assert.equal(client.getClearBoard(1, 1), undefined, 'ignore stale filter responses')
  handlers.clearBoardState({ token: sent[1].token, run: '', data: JSON.stringify(result) }, { from: 'attacker' })
  assert.equal(client.getClearBoard(1, 1), undefined, 'ignore forged rankings')
  handlers.clearBoardState({ token: sent[1].token, run: '', data: JSON.stringify(result) })
  assert.equal(client.getClearBoard(1, 1).all.rank, 1)
  const realNow=Date.now
  let now=realNow()
  Date.now=()=>now
  try {
    client.requestClearBoard(0,0)
    const token=sent.at(-1).token
    now+=9000
    client.getClearBoard(0,0)
    assert.equal(sent.at(-1).token,token,'Slow-response retry must retain the request token')
    handlers.clearBoardState({token,run:'',data:JSON.stringify(result)})
    assert.equal(client.getClearBoard(0,0).all.rank,1,'Late valid response should be accepted')
    client.requestClearBoard(0,0);now+=21000
    assert.match(client.getClearBoard(0,0).error,/timed out/)
  } finally {Date.now=realNow}
  console.log('Clear leaderboard checks passed: rollover, precision, ties, PB, top 100, concurrency, persistence, isolation, exclusions, storage failure, stale replies, sender validation.')
})().catch(error => { console.error(error); process.exitCode = 1 })
