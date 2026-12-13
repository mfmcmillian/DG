// Host-side parties, runs and saved heroes. Runs on the headless server, and
// on a client that hosts its own fight (solo fallback), where every message
// loops back locally. Clients mirror the `parties` broadcast in party.ts.
//
// A party is a group of up to four heroes. In the hub it is `open`: members
// come and go, the leader picks a level and difficulty. `start` hands it a
// simulation of that level (dungeonEnemies.createRunSim) and the party is
// `running` until the Warlord falls or every member is down at once. It is
// then `done`: the party stands in the cleared fortress with the results up
// briefly, after which the host returns everyone to the Hall and disbands it.

import { engine, Entity, executeTask } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'
import { AUTH_SERVER_PEER_ID } from '@dcl/sdk/network/message-bus-sync'
import { Storage } from '@dcl/sdk/server'
import { initializePlayerProfileServer, primePlayerProfile, recordProfileClear } from './playerProfileServer'
import { initializeClearLeaderboardServer, recordFortressClear } from './clearLeaderboardServer'
import { playerDisplayName } from './heroNameTag'
import { getRealm } from '~system/Runtime'
import { createRunSim, destroyRunSim, runBoss, runStatus } from './dungeonEnemies'
import { DUNGEON_RECOVER_SECONDS, heroDownFor, onHeroDown, healHero, heroHealth, heroMaxHealth, RAID_RECOVER_SECONDS, RECOVER_SECONDS, reviveHero, setRecoverPolicy } from './heroVitals'
import { addXp, heroLevel, setXpRecord, xpRecordOf } from './heroXp'
import { heroCharacters, heroPosition, playerEntityByAddress, isHeadless, onHostStart, setMultiplayerHandlers } from './multiplayer'
import { initializeSaveMigration, seedLegacySave } from './saveMigration'
import { HeroFacts, metricsHeroCount, metricsMark, metricsParty, metricsRaid, metricsRun, metricsXp, setMetricsHeroProbe, setMetricsLevelProbe } from './metrics'
import { heroClassOf } from './heroClasses'
import { onNet, sendNet, sendHeroReply } from './net'
import { HUB, partyOf, setPartyLookup } from './partyLookup'
import {
  BARROW_YARD, RISING_CRYPT, DIFFICULTIES, difficultyAllowed, difficultyById, levelById, LevelDefinition, LEVELS, levelUnlocked, MAX_PARTY, MAX_RAID,
  FROST_LEVEL, FROST_QUEST_MAPS, previousLevel, RAID_LEVEL, RAID_OPEN, RAID_PARTY, RISING_PARTY, TRIAL_LEVEL
} from './shared/levels'
import { QUEST_CHAPTERS, QUEST_CLOSE_SECONDS } from './shared/longNight'
import { GW_EVENT_END, TRIAL_IDLE_SECONDS, TRIAL_SECONDS } from './shared/gravewatch'
import { initializeColossusServer } from './raid/colossusServer'
import { clearXp, killXp, levelForXp, xpForLevel, XpRecord } from './shared/progression'
import { ClearRecords, rankName, rankRun, withClear } from './shared/ranks'
import { prefsHaveDevTools, prefsOpenAll } from './shared/prefs'
import { DEVELOPERS } from './shared/developers'
import { TUTORIAL_VERSION } from './shared/tutorial'
import { Parties } from './shared/parties'

/** The `Parties` entity's fixed sync id, so every client maps the host's entity to the same one. */
const PARTIES_ENTITY_ID = 1

type PartyState = 'open' | 'running' | 'done'

type Party = {
  id: string
  leader: string
  level: number
  diff: number
  state: PartyState
  members: string[]
  profileRun?: string
  profileDowns?: Set<string>
  profileRescues?: Map<string, Set<string>>
  ready: Set<string>
  /** `elapsed` when the run started / ended. */
  started: number
  ended: number
  slain: number
  total: number
  won: boolean
  /** Runs this party has started; clients key their dungeon rebuild on it. */
  run: number
  /** The heroes the run was sized for: the party at the door, or for the Rising the crowd its waves were cut to (src/dungeon/barrowYard.ts risingStages). */
  crowd?: number
  ranked?: boolean
  /** The Rising only: whether the launch includes its opening film. */
  intro?: 'cinematic' | 'skip'
  /** The Rising only: which chapter's master climbs out (src/dungeon/rosters.ts RISING_BOSSES). */
  chapter?: number
  /** The Trial only: `elapsed` when the master woke and its clock began. */
  trialAt?: number
  /** `elapsed` at which an open party's doors close and the run starts on its own; 0 while held open. */
  doors: number
}

type SavedHero = {
  cid: string; body: string; hair: string; hc: string; skin: string
  loadout: string; loadouts?: string; coins: number; unlocks: string[]; prefs?: string
  /** Before the bag: "itemId:ranks" per raised item (absent on saves from before the pit). */
  ups?: string[]
  /** The bag, "uid|item|rank|level|a" per copy (src/shared/gearBag.ts); absent on saves from before 2.8.35. */
  bag?: string[]
}

/** Time to reveal rewards before every member returns to the Hall and the completed party disbands. */
const RESULT_SECONDS = 12

/** How long a finished party's results stay up: longer after a chapter of the Long Night is won, whose closing shot plays first (src/longNight.ts). */
function resultSeconds(party: { level: number; won: boolean; chapter?: number }): number {
  return party.level === FROST_LEVEL.id && party.won && QUEST_CHAPTERS[(party.chapter ?? 0) - 1] ? RESULT_SECONDS + QUEST_CLOSE_SECONDS : RESULT_SECONDS
}
/** "Go" opens the doors for this long so others in the hall can step in; a joiner is given at least this much. */
const DOOR_SECONDS = 15
/** Gravewatch's Rounds hold the doors a little longer: the button joins whoever is going. */
const ROUNDS_DOOR_SECONDS = 20
const JOIN_GRACE_SECONDS = 8
/** Doors on a timer wait at least this long after an invite goes out, so the answer can arrive. */
const INVITE_HOLD_SECONDS = 30
const BROADCAST_SECONDS = 3

const parties = new Map<string, Party>()
const heroes = new Map<string, SavedHero>()
const progress = new Map<string, number[]>()
/** Best clear time and rank per level and difficulty (src/shared/ranks.ts), saved under 'records' beside the progress array. */
const records = new Map<string, ClearRecords>()
/** Running under `npm run start` (learned with the first hero load): hidden levels may be picked. */
let previewRealm = false
const tutorials = new Map<string, number>()
/** Wallets whose experience is loaded into src/heroXp.ts; those with unsaved gains. */
const xpLoaded = new Set<string>()
const xpDirty = new Set<string>()
const XP_SAVE_SECONDS = 8
let xpSaveAge = 0
let elapsed = 0
let broadcastAge = 0
let counter = 0
let initialized = false
/** The entity carrying the synced `Parties` component (src/shared/parties.ts); made on the first broadcast. */
let partiesEntity: Entity | undefined
/** Gravewatch listens for verdicts (src/gravewatchServer.ts): embers for Rounds and dungeon clears. */
const finishListeners: Array<(party: { id: string; level: number; diff: number; members: string[]; chapter: number }, won: boolean) => void> = []

export function onRunFinished(listener: (party: { id: string; level: number; diff: number; members: string[]; chapter: number }, won: boolean) => void) {
  finishListeners.push(listener)
}

export function initializePartyServer() {
  if (initialized) return
  initialized = true
  onHostStart(bind)
}

function bind() {
  initializeClearLeaderboardServer()
  initializePlayerProfileServer()
  onHeroDown(id => {
    const party = parties.get(partyOf(id))
    if (party?.state === 'running') party.profileDowns?.add(id)
  })
  if (isHeadless()) {
    setPartyLookup(phaseOf)
    // Only the host writes the registry; a client's write is refused and its copy snapped back.
    Parties.validateBeforeChange(({ senderAddress }) => !senderAddress || senderAddress === AUTH_SERVER_PEER_ID)
  }
  // Whether this is a local preview is wanted by clampLevel from the first party action, which can
  // arrive before the first hero's join (where it was learnt) has finished its awaits: ask at once.
  executeTask(async () => {
    try {
      previewRealm = !!(await getRealm({})).realmInfo?.isPreview
    } catch { /* stays false; the first join asks again */ }
  })
  // The metrics note a hero's level as they leave; only the party server knows it.
  setMetricsLevelProbe((address) => {
    const id = address.toLowerCase()
    if (!xpLoaded.has(id)) return undefined
    const cid = championOf(id)
    return cid ? heroLevel(id, cid) : undefined
  })
  setMetricsHeroProbe(heroFactsOf)
  onNet('party', (msg, context) => {
    if (!context) return
    handleAction(context.from.toLowerCase(), msg.action, msg.party, msg.level, msg.diff)
  })
  onNet('saveHero', (msg, context) => {
    if (!context) return
    const id = context.from.toLowerCase()
    // The client hides the card too, but persistence is authoritative: a forged save cannot unlock the fifth champion.
    if (msg.cid === 'gravecaller' && !levelUnlocked(progress.get(id) ?? [], 3)) {
      console.log(`[Server] refused locked Gravecaller save for ${id}`)
      return
    }
    const hero: SavedHero = {
      cid: msg.cid, body: msg.body, hair: msg.hair, hc: msg.hc, skin: msg.skin,
      loadout: msg.loadout, loadouts: msg.loadouts, coins: msg.coins, unlocks: [...msg.unlocks], prefs: msg.prefs, ups: [...msg.ups], bag: [...msg.bag]
    }
    heroes.set(id, hero)
    if (prefsHaveDevTools(hero.prefs) || prefsOpenAll(hero.prefs)) {
      const party = partyOfMember(id)
      if (party?.state === 'running') party.ranked = false
    }
    void persist(id, 'hero', hero)
  })
  onNet('loadHero', (msg, context) => {
    if (!context) return
    const id = context.from.toLowerCase()
    if (loadingHeroes.has(id)) return
    loadingHeroes.add(id)
    void answerLoad(context.from, msg.v).catch((error) => {
      sendNet('heroLoadError', { message: 'Saved champion data is temporarily unavailable. Retrying safely.' }, { to: [context.from] })
      console.log(`[Server] champion load failed for ${id}; waiting for client retry`, error)
    }).finally(() => loadingHeroes.delete(id))
  })
  onNet('tutorialDone', (msg, context) => {
    if (!context) return
    const id = context.from.toLowerCase()
    const version = Math.max(0, Math.min(TUTORIAL_VERSION, Math.floor(msg.version) || 0))
    if (version <= (tutorials.get(id) ?? 0)) return
    tutorials.set(id, version)
    void persist(id, 'tutorial', version)
  })
  initializeSaveMigration()
  setMultiplayerHandlers({ leave: leaveParty })
  engine.addSystem(update)
  if (RAID_OPEN) ensureRaid()
  // A hero who falls in the Pit (or the Rising's arena) waits for an ally; elsewhere the entrance takes them quickly.
  setRecoverPolicy((id) => (
    parties.get(RAID_PARTY)?.members.includes(id) ||
    parties.get(RISING_PARTY)?.members.includes(id) ||
    partyOf(id).startsWith('pvp:')
      ? RAID_RECOVER_SECONDS
      : parties.get(partyOf(id))?.state === 'running' ? DUNGEON_RECOVER_SECONDS : RECOVER_SECONDS
  ))
  initializeColossusServer({
    members: () => parties.get(RAID_PARTY)?.members ?? [],
    wipe: () => {
      for (const id of [...(parties.get(RAID_PARTY)?.members ?? [])]) leaveParty(id, false)
      broadcast()
    },
    awardXp: (id, amount) => awardXp(id, amount, 'clear'),
    saveXp: saveDirtyXp
  })
  console.log('[Server] party registry ready')
}

/**
 * The raid party: one per realm, always `running` on the arena, no leader, no
 * readiness. Heroes drop in from the hall's circle and leave the same way;
 * it never disbands and never reaches a verdict (the Colossus has its own,
 * in src/raid/colossusServer.ts).
 */
function ensureRaid() {
  if (parties.has(RAID_PARTY)) return
  const party: Party = {
    id: RAID_PARTY, leader: '', level: RAID_LEVEL.id, diff: 0, state: 'running',
    members: [], ready: new Set(), started: elapsed, ended: 0, slain: 0, total: 0, won: false, run: 1, doors: 0
  }
  parties.set(RAID_PARTY, party)
  createRunSim(RAID_PARTY, RAID_LEVEL.id, 0)
}

/**
 * The Rising's party (src/raid/risingServer.ts): like the raid's, one for the
 * whole server, always `running` on the Barrow Yard, no leader, no cap, no
 * verdict of its own here (the Rising server reads the run and decides).
 * `crowd` sizes the Demon's waves (src/dungeon/barrowYard.ts risingStages).
 */
export function ensureRising(crowd: number, intro: 'cinematic' | 'skip' = 'skip', chapter = 1): string[] {
  let party = parties.get(RISING_PARTY)
  if (!party) {
    party = {
      id: RISING_PARTY, leader: '', level: chapter >= 4 ? RISING_CRYPT.id : BARROW_YARD.id, diff: 0, state: 'running',
      members: [], ready: new Set(), started: elapsed, ended: 0, slain: 0, total: 0, won: false, run: 1, doors: 0, crowd, intro, chapter
    }
    parties.set(RISING_PARTY, party)
    createRunSim(RISING_PARTY, party.level, 0, crowd, chapter)
    party.total = runStatus(RISING_PARTY)?.total ?? 0
    console.log(`[Server] the Rising's arena is open (crowd ${crowd}, chapter ${chapter})`)
    broadcast()
  }
  return party.members
}

/** Put a hero in the Rising's arena (the arena must be open); whatever party they were in, they leave. */
export function risingAdd(id: string): boolean {
  const rising = parties.get(RISING_PARTY)
  if (!rising || rising.members.includes(id)) return false
  leaveParty(id, false)
  rising.members.push(id)
  restoreHero(id)
  metricsMark(id, 'rising')
  broadcast()
  return true
}

/** Walk out of the Rising's arena to the hall. */
export function risingLeave(id: string) {
  if (parties.get(RISING_PARTY)?.members.includes(id)) leaveParty(id)
}

export function risingMembers(): string[] {
  return [...(parties.get(RISING_PARTY)?.members ?? [])]
}

/** A hero is in a run that is not the Rising (the mass move skips them; they join from the hall when it ends). */
export function inOtherRun(id: string): boolean {
  const party = partyOfMember(id)
  return !!party && party.id !== RISING_PARTY && party.state !== 'open'
}

/** A separate authoritative activity takes ownership of this hero and removes any dungeon party first. */
export function leavePartyForActivity(id: string) {
  leaveParty(id.toLowerCase(), false)
  broadcast()
}

/** Everyone out of the arena and the arena closed; the next `ensureRising` makes a fresh Demon. */
export function risingDisband() {
  const rising = parties.get(RISING_PARTY)
  if (!rising) return
  for (const id of [...rising.members]) {
    rising.members = rising.members.filter((m) => m !== id)
    restoreHero(id)
  }
  destroyRunSim(RISING_PARTY)
  parties.delete(RISING_PARTY)
  console.log('[Server] the Rising\'s arena is closed')
  broadcast()
}

/**
 * The Trial (src/gravewatchServer.ts): a party of one, straight into the yard
 * with no doors to hold, so nobody else can step in. Returns the party's id,
 * or '' when the hero is not in the hall (a run, the arena).
 */
export function startTrial(id: string): string {
  if (partyOf(id) !== HUB) return ''
  leaveParty(id, false)
  counter++
  const party: Party = {
    id: `p${counter}`, leader: id, level: TRIAL_LEVEL.id, diff: 0, state: 'open',
    members: [id], ready: new Set([id]), started: 0, ended: 0, slain: 0, total: 0, won: false, run: 0, doors: 0
  }
  parties.set(party.id, party)
  beginRun(party)
  broadcast()
  return party.id
}

/**
 * The Long Night (src/gravewatchServer.ts) says which map of the Frozen Depths
 * a party walks: the one its leader's next chapter is told on, or 0 for none
 * (the host then hands out the next of its own).
 */
let frostMap: (leader: string) => number = () => 0
export function onFrostMap(source: (leader: string) => number) {
  frostMap = source
}

/** The map of the Frozen Depths this hero is walking right now, or 0 when they are not in a run of it. */
export function frostMapOf(id: string): number {
  const party = partyOfMember(id)
  return party && party.state === 'running' && party.level === FROST_LEVEL.id ? party.chapter ?? 0 : 0
}

/** A Trial under way: whether its clock has begun, and the seconds left on it. Undefined once the run is over or gone. */
export function trialClock(partyId: string): { begun: boolean; left: number } | undefined {
  const party = parties.get(partyId)
  if (!party || party.level !== TRIAL_LEVEL.id || party.state !== 'running') return undefined
  return party.trialAt === undefined ? { begun: false, left: TRIAL_SECONDS } : { begun: true, left: Math.max(0, TRIAL_SECONDS - (elapsed - party.trialAt)) }
}

/** Gravewatch's Rounds: step into an open party bound for the Barrow Yard, or set off in one of your own with the doors held a while. */
export function joinRounds(id: string) {
  const mine = partyOfMember(id)
  if (mine && mine.state !== 'open') return
  for (const party of parties.values()) {
    if (party.state !== 'open' || party.level !== BARROW_YARD.id || party.members.length >= MAX_PARTY || party === mine) continue
    handleAction(id, 'join', party.id, 0, 0)
    return
  }
  if (mine && mine.level === BARROW_YARD.id) return
  handleAction(id, 'go', '', BARROW_YARD.id, 0)
  const party = partyOfMember(id)
  if (party) {
    party.doors = elapsed + ROUNDS_DOOR_SECONDS
    broadcast()
  }
}

/** Experience to a wallet's champion, for the Rising's rewards. */
export function awardXpTo(id: string, amount: number) {
  awardXp(id, amount, 'clear')
  saveDirtyXp()
}

// --- saved heroes ------------------------------------------------------------------

// One write per wallet/key at a time. New values replace queued older values.
const pendingWrites = new Map<string, { id: string; key: string; json: string; retryAt: number }>()
const writing = new Set<string>()
function persist(id: string, key: string, value: unknown) {
  if (!isHeadless()) return
  const token = `${id}:${key}`
  pendingWrites.set(token, { id, key, json: JSON.stringify(value), retryAt: 0 })
}
function flushPendingWrites() {
  for (const [token, entry] of pendingWrites) {
    if (writing.size >= 8) break
    if (writing.has(token) || entry.retryAt > Date.now()) continue
    writing.add(token)
    void Storage.player.set(entry.id, entry.key, JSON.parse(entry.json)).then(() => {
      if (pendingWrites.get(token) === entry) pendingWrites.delete(token)
    }).catch(error => {
      const latest = pendingWrites.get(token)
      if (latest) latest.retryAt = Date.now() + 15000
      console.log(`[Server] save queued for retry: ${entry.key}`, error)
    }).finally(() => writing.delete(token))
  }
}

function storageRead<T>(read: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    let elapsed = 0
    const timeout = (dt: number) => {
      elapsed += Math.max(0, dt)
      if (elapsed < 15) return
      engine.removeSystem(timeout)
      reject(new Error('Storage read timed out'))
    }
    engine.addSystem(timeout)
    read().then(resolve, reject).finally(() => engine.removeSystem(timeout))
  })
}

async function fetch<T>(id: string, key: string): Promise<T | undefined> {
  if (!isHeadless()) return undefined
  try {
    const value = await storageRead(() => seedLegacySave(id).then(() => Storage.player.get<T>(id, key)))
    return value ?? undefined
  } catch (error) {
    console.log(`[Server] could not load ${key} for ${id}`, error)
    throw error
  }
}

async function progressOf(id: string): Promise<number[]> {
  let p = progress.get(id)
  if (!p) {
    p = (await fetch<number[]>(id, 'progress')) ?? []
    progress.set(id, p)
  }
  return p
}

async function recordsOf(id: string): Promise<ClearRecords> {
  let r = records.get(id)
  if (!r) {
    r = (await fetch<ClearRecords>(id, 'records')) ?? {}
    records.set(id, r)
  }
  return r
}

async function xpOf(id: string): Promise<XpRecord> {
  if (!xpLoaded.has(id)) {
    const record = (await fetch<XpRecord>(id, 'xp')) ?? {}
    setXpRecord(id, record)
    xpLoaded.add(id)
  }
  return xpRecordOf(id)
}

async function tutorialOf(id: string): Promise<number> {
  const known = tutorials.get(id)
  if (known !== undefined) return known
  const stored = Math.max(0, Math.floor((await fetch<number>(id, 'tutorial')) ?? 0))
  tutorials.set(id, stored)
  return stored
}

/** The champion a wallet is playing right now: the synced body first, the save as a fallback. */
function championOf(id: string): string {
  return heroCharacters((owner) => owner === id)[0] ?? heroes.get(id)?.cid ?? ''
}

/** The leaderboard's view of a wallet: its most experienced champion, and what the saves say. */
function heroFactsOf(address: string): HeroFacts | undefined {
  const id = address.toLowerCase()
  if (!xpLoaded.has(id)) return undefined
  const record = xpRecordOf(id)
  let cid = championOf(id)
  let best = record[cid] ?? 0
  let totalXp = 0
  for (const [champion, xp] of Object.entries(record)) {
    totalXp += xp
    if (xp > best) {
      best = xp
      cid = champion
    }
  }
  if (!cid) return undefined
  const p = progress.get(id) ?? []
  const hero = heroes.get(id)
  let ranks = 0
  if (hero?.bag?.length) {
    for (const entry of hero.bag) {
      const level = Number(entry.split('|')[3] ?? '1')
      if (Number.isFinite(level) && level > 1) ranks += level - 1
    }
  } else {
    for (const entry of hero?.ups ?? []) {
      const level = Number(entry.slice(entry.lastIndexOf(':') + 1).split('/')[1] ?? '1')
      if (Number.isFinite(level) && level > 1) ranks += level - 1
    }
  }
  return {
    cid, class: heroClassOf(cid).label, level: levelForXp(best), xp: best, totalXp,
    cleared: p.filter((d) => d > 0).length, hardest: p.reduce((m, d) => Math.max(m, d), 0),
    coins: hero?.coins ?? 0, ranks
  }
}

/** Award experience to whichever champion the wallet is playing and tell the room. */
function awardXp(id: string, amount: number, why: 'kill' | 'clear') {
  if (amount <= 0 || !xpLoaded.has(id)) return
  const cid = championOf(id)
  if (!cid) return
  const xp = addXp(id, cid, amount)
  xpDirty.add(id)
  metricsXp(id, amount, levelForXp(xp - Math.round(amount)), levelForXp(xp))
  sendNet('xp', { id, cid, xp, gained: Math.round(amount), why })
}

/** Where a wallet's champions stand, told to `to` (or the whole room). */
function tellXp(id: string, to?: string[]) {
  for (const [cid, xp] of Object.entries(xpRecordOf(id))) {
    sendNet('xp', { id, cid, xp, gained: 0, why: '' }, to ? { to } : undefined)
  }
}

function saveDirtyXp() {
  for (const id of xpDirty) void persist(id, 'xp', xpRecordOf(id))
  xpDirty.clear()
}

const loadingHeroes = new Set<string>()

async function answerLoad(from: string, version: number) {
  const id = from.toLowerCase()
  const started = Date.now()
  const [hero, p, recs, xp, tutorial] = await Promise.all([
    (async () => {
      const known = heroes.get(id)
      if (known) return known
      const stored = await fetch<SavedHero>(id, 'hero')
      if (stored) heroes.set(id, stored)
      return stored
    })(),
    progressOf(id), recordsOf(id), xpOf(id), tutorialOf(id)
  ])
  // Local preview convenience for our test wallets. This is session-only:
  // production saves and the preview storage file are never changed.
  try {
    // Preview conveniences must not block ordinary players on a runtime call.
    if (DEVELOPERS.has(id)) {
      const realm = await storageRead(() => getRealm({}))
      previewRealm = !!realm.realmInfo?.isPreview
    }
    if (previewRealm && DEVELOPERS.has(id)) {
      while (p.length < LEVELS.length) p.push(0)
      p[2] = Math.max(p[2] ?? 0, 1) // Bogmaw clear opens the Crypt and Gravecaller.
      progress.set(id, p)
      xp.gravecaller = Math.max(xp.gravecaller ?? 0, xpForLevel(20))
      setXpRecord(id, xp)
    }
  } catch {
    // A realm lookup failure leaves the real save untouched.
  }
  sendHeroReply({
    id,
    found: !!hero,
    cid: hero?.cid ?? '',
    body: hero?.body ?? '',
    hair: hero?.hair ?? '',
    hc: hero?.hc ?? '',
    skin: hero?.skin ?? '',
    loadout: hero?.loadout ?? '',
    loadouts: hero?.loadouts ?? '',
    coins: hero?.coins ?? 0,
    unlocks: hero?.unlocks ?? [],
    prefs: hero?.prefs ?? '',
    ups: hero?.ups ?? [],
    bag: hero?.bag ?? [],
    progress: p,
    records: JSON.stringify(recs),
    xp: JSON.stringify(xp),
    tutorial
  }, from, version >= 2)
  console.log(`[Server] champion reply prepared in ${Date.now() - started}ms`)
  // The room learns this wallet's levels; the newcomer learns everyone else's.
  tellXp(id)
  for (const other of xpLoaded) if (other !== id && playerEntityByAddress(other) !== undefined) tellXp(other, [from])
  console.log(`[Server] hero load for ${id}: ${hero ? `found (${hero.cid})` : 'nothing saved'}`)
}

/** A clear goes on the hero's record: the progress array opens the next rung, the records keep the best time and rank at this difficulty. */
async function recordClear(id: string, level: number, diff: number, seconds: number, rank: number) {
  const p = [...(await progressOf(id))]
  while (p.length < LEVELS.length) p.push(0)
  p[level] = Math.max(p[level] ?? 0, diff + 1)
  progress.set(id, p)
  const r = withClear(await recordsOf(id), level, diff, seconds, rank)
  records.set(id, r)
  await persist(id, 'progress', p)
  await persist(id, 'records', r)
  sendNet('progress', { id, progress: p, records: JSON.stringify(r) })
}

// --- parties -------------------------------------------------------------------------

/** The phase an address is in: its party while that party is fighting or showing results, else the hub. */
function phaseOf(id: string): string {
  const party = partyOfMember(id)
  return party && party.state !== 'open' ? party.id : HUB
}

/** Whether two heroes stand in one party (the hub's loose crowd does not count). */
export function sameParty(a: string, b: string): boolean {
  const party = partyOfMember(a)
  return !!party && party.members.includes(b)
}

/** An open hall party may enter another activity together; callers receive a copy they can safely consume. */
export function openActivityGroup(id: string): { leader: string; members: string[] } | undefined {
  const party = partyOfMember(id.toLowerCase())
  return party?.state === 'open' ? { leader: party.leader, members: [...party.members] } : undefined
}

function partyOfMember(id: string): Party | undefined {
  for (const party of parties.values()) if (party.members.includes(id)) return party
  return undefined
}

function clampLevel(id: string, level: number): number {
  // The Barrow Yard is outside the ladder and open to everyone.
  if (level === BARROW_YARD.id) return BARROW_YARD.id
  // The Frozen Depths are outside the ladder too, and open to everyone while Yuletide Slayer runs.
  if (level === FROST_LEVEL.id && Date.now() < GW_EVENT_END) return FROST_LEVEL.id
  const wanted = Math.max(0, Math.min(LEVELS.length - 1, Math.floor(level) || 0))
  const prefs = heroes.get(id)?.prefs
  // A shelved level is for nobody, whoever asks.
  if (LEVELS[wanted].shelved) return clampLevel(id, wanted - 1)
  // Hidden levels (maps still being built) can be selected in a local preview or
  // with developer tools, as the war table shows them there (party.ts hiddenLevelsShown).
  if (LEVELS[wanted].hidden && !(previewRealm || prefsHaveDevTools(prefs))) return clampLevel(id, wanted - 1)
  // Developer tools (or the older open-all switch) skip the progress gate; they do not write fake clears.
  if (prefsHaveDevTools(prefs) || prefsOpenAll(prefs)) return wanted
  // A local preview is for testing: no progress gate there either (the title's test shortcut, src/testJump.ts).
  if (previewRealm) return wanted
  const p = progress.get(id) ?? []
  // A hidden level (still being built) is locked for players whatever their progress.
  for (let l: LevelDefinition | undefined = LEVELS[wanted]; l; l = previousLevel(l.id)) if (!l.hidden && levelUnlocked(p, l.id)) return l.id
  return 0
}

/** The difficulty asked for, no higher than the hero's level allows (developer tools skip the gate). */
function clampDiff(id: string, diff: number): number {
  const wanted = Math.max(0, Math.min(DIFFICULTIES.length - 1, Math.floor(diff) || 0))
  const prefs = heroes.get(id)?.prefs
  if (prefsHaveDevTools(prefs)) return wanted
  return Math.min(wanted, difficultyAllowed(heroLevel(id, championOf(id))))
}

function handleAction(id: string, action: string, partyId: string, level: number, diff: number) {
  switch (action) {
    // `go` is the one button: a party of one whose doors close on a timer, so
    // anyone in the hall can step in first. `create` is the same party held open.
    case 'go':
    case 'create': {
      // Retrying Go must not recreate a party or reset its door countdown.
      if (action === 'go' && partyOfMember(id)) {
        broadcast()
        return
      }
      leaveParty(id, false)
      counter++
      const party: Party = {
        id: `p${counter}`, leader: id, level: clampLevel(id, level), diff: clampDiff(id, diff), state: 'open',
        members: [id], ready: new Set([id]), started: 0, ended: 0, slain: 0, total: 0, won: false, run: 0,
        doors: action === 'go' ? elapsed + DOOR_SECONDS : 0
      }
      parties.set(party.id, party)
      metricsParty('formed')
      console.log(`[Server] party ${party.id} ${action === 'go' ? 'going' : 'created'} by ${id}`)
      break
    }
    case 'join': {
      const party = parties.get(partyId)
      if (!party || party.state !== 'open' || party.members.length >= MAX_PARTY) return
      if (party.members.includes(id)) return
      leaveParty(id, false)
      party.members.push(id)
      metricsParty('joined')
      // Joining is the pick; the leader still has to start (or the doors close).
      party.ready.add(id)
      if (party.doors > 0) party.doors = Math.max(party.doors, elapsed + JOIN_GRACE_SECONDS)
      break
    }
    case 'invite':
    case 'inviteArena': {
      const target = partyId.toLowerCase()
      if (!target || target === id || phaseOf(id) !== HUB || phaseOf(target) !== HUB) return
      let party = partyOfMember(id)
      if (party && party.state !== 'open') return
      // No party yet: one is made and held, so the doors wait for the answer.
      if (!party) {
        handleAction(id, 'create', '', level, diff)
        party = partyOfMember(id)
      }
      if (!party || party.members.length >= MAX_PARTY || party.members.includes(target)) return
      if (party.doors > 0) party.doors = Math.max(party.doors, elapsed + INVITE_HOLD_SECONDS)
      sendNet('invite', {
        from: id,
        to: target,
        party: party.id,
        level: party.level,
        diff: party.diff,
        activity: action === 'inviteArena' ? 'arena' : 'dungeon'
      }, { to: [target] })
      console.log(`[Server] ${id} invites ${target} to ${party.id}`)
      break
    }
    case 'hold': {
      const party = partyOfMember(id)
      if (!party || party.leader !== id || party.state !== 'open') return
      party.doors = party.doors > 0 ? 0 : elapsed + DOOR_SECONDS
      break
    }
    case 'leave':
      leaveParty(id, false)
      break
    case 'raid': {
      if (!RAID_OPEN) return
      ensureRaid()
      const raid = parties.get(RAID_PARTY)!
      if (raid.members.includes(id) || raid.members.length >= MAX_RAID) return
      leaveParty(id, false)
      raid.members.push(id)
      restoreHero(id)
      metricsRaid('join')
      metricsMark(id, 'raid')
      console.log(`[Server] ${id} descends to the Pit (${raid.members.length} inside)`)
      break
    }
    case 'ready':
    case 'unready': {
      const party = partyOfMember(id)
      if (!party) return
      if (action === 'ready') party.ready.add(id)
      else party.ready.delete(id)
      break
    }
    case 'set': {
      const party = partyOfMember(id)
      if (!party || party.leader !== id || party.state !== 'open') return
      party.level = clampLevel(id, level)
      party.diff = clampDiff(id, diff)
      break
    }
    case 'start': {
      const party = partyOfMember(id)
      if (!party || party.leader !== id || party.state !== 'open') return
      if (!everyoneReady(party)) return
      // A party left holding a level that has since been hidden runs what it is allowed instead.
      party.level = clampLevel(id, party.level)
      beginRun(party)
      break
    }
    // Completed runs exit automatically; ignore obsolete result-screen actions.
    case 'descend':
    case 'retry':
    case 'hall':
      return
    default:
      return
  }
  broadcast()
}

/** Everyone in, or nobody goes: a member still browsing would be pulled into a fight they did not pick. */
function everyoneReady(party: Party): boolean {
  return party.members.every((m) => party.ready.has(m))
}

/** Runs of the Frozen Depths this host has started; each takes the next map. */
let frostRuns = Math.floor(Math.random() * 1000)

function beginRun(party: Party) {
  destroyRunSim(party.id)
  party.state = 'running'
  party.profileRun = party.id + ':' + Date.now() + ':' + party.run
  party.profileDowns = new Set()
  party.profileRescues = new Map()
  for (const id of party.members) primePlayerProfile(id)
  party.started = elapsed
  party.trialAt = undefined
  party.ranked = isHeadless() && !previewRealm && party.members.every(id => !prefsHaveDevTools(heroes.get(id)?.prefs) && !prefsOpenAll(heroes.get(id)?.prefs))
  party.slain = 0
  party.won = false
  party.run++
  // Everyone walks in at full health, whatever the last run left them with.
  for (const m of party.members) restoreHero(m)
  // The fortress is sized to the party at the door (src/shared/levels.ts partyScaling); the count rides in the run so clients build the same.
  party.crowd = party.members.length
  // The Frozen Depths: `chapter` picks the map (src/shared/levels.ts runSeed) and rides to the clients. The leader's chapter of the Long Night names it; otherwise each run is cut afresh.
  if (party.level === FROST_LEVEL.id) party.chapter = frostMap(party.leader) || FROST_QUEST_MAPS + (++frostRuns % 100000)
  createRunSim(party.id, party.level, party.diff, party.crowd, party.chapter ?? 0)
  party.total = runStatus(party.id)?.total ?? 0
  metricsRun('enter', party.level, { members: party.members.length })
  for (const m of party.members) {
    metricsMark(m, `dungeon:${party.level}`)
    metricsHeroCount(m, 'runs')
  }
  console.log(`[Server] party ${party.id} started ${levelById(party.level).name} (${DIFFICULTIES[party.diff].name}) with ${party.members.length} hero(es), run ${party.run}`)
}

/** Full health, up if down; the ledger broadcasts whichever it did. */
function restoreHero(id: string) {
  if (heroHealth(id) <= 0) reviveHero(id)
  else healHero(id, heroMaxHealth(id))
}

function leaveParty(id: string, announce = true) {
  const party = partyOfMember(id)
  if (!party) return
  party.members = party.members.filter((m) => m !== id)
  party.ready.delete(id)
  // Walking out of a fight (or its results) lands in the hall on your feet.
  if (party.state !== 'open') restoreHero(id)
  if (party.state === 'running' && party.id !== RAID_PARTY && party.id !== RISING_PARTY) metricsRun('leave', party.level)
  if (party.id === RAID_PARTY || party.id === RISING_PARTY) {
    // The arena stays; the Colossus (or the Rising server) notices on its own.
  } else if (party.members.length === 0) {
    destroyRunSim(party.id)
    parties.delete(party.id)
    console.log(`[Server] party ${party.id} disbanded`)
  } else if (party.leader === id) {
    party.leader = party.members[0]
  }
  if (announce) broadcast()
}

function finishRun(party: Party, won: boolean) {
  party.state = 'done'
  party.ended = elapsed
  party.won = won
  // Going deeper is a fresh pick for every member; the leader's click counts as theirs.
  party.ready = new Set()
  const seconds = elapsed - party.started
  // The run's rank (src/shared/ranks.ts): the clients judge the same numbers for the results screen.
  const rank = rankRun(won, seconds, levelById(party.level).seconds, party.slain, party.total)
  console.log(`[Server] party ${party.id} ${won ? 'cleared' : 'fell in'} ${levelById(party.level).name} after ${seconds.toFixed(0)}s, ${party.slain}/${party.total} slain: rank ${rankName(rank)}`)
  metricsRun(won ? 'clear' : 'wipe', party.level, { seconds })
  if (won) for (const member of party.members) {
    metricsMark(member, 'clear')
    metricsHeroCount(member, 'clears')
  }
  if (won && isHeadless() && !previewRealm && party.profileRun) {
    for (const id of party.members) recordProfileClear(id, {
      run: party.profileRun, ranked: !!party.ranked, level: party.level, diff: party.diff, seconds, cid: championOf(id),
      history: { ...(records.get(id) ?? {}) },
      rescues: party.profileRescues?.get(id)?.size ?? 0, group: (party.crowd ?? 1) > 1,
      allAlive: party.members.length === party.crowd && party.members.every(m => heroHealth(m) > 0),
      flawless: party.members.length === party.crowd && party.profileDowns?.size === 0
    })
  }
  if (won) {
    recordFortressClear(party.id + ':' + party.run, party.level, party.diff, seconds,
      party.members.map(id => ({ id, name: playerDisplayName(id).replace(/[<>\r\n]/g, '').slice(0, 32), hero: championOf(id), size: party.crowd ?? party.members.length })), !!party.ranked)
    // The ladder's levels write clears; the Barrow Yard pays experience alone.
    const ladder = party.level >= 0 && party.level < LEVELS.length
    const level = levelById(party.level)
    const diff = difficultyById(party.diff)
    for (const member of party.members) {
      // A first clear at this difficulty pays double; the clear itself is recorded after.
      const first = ladder && (progress.get(member)?.[party.level] ?? 0) < party.diff + 1
      awardXp(member, clearXp(level, diff, first), 'clear')
      if (ladder) void recordClear(member, party.level, party.diff, seconds, rank).catch(() => console.log('[Server] clear persistence failed'))
    }
  }
  saveDirtyXp()
  for (const listener of finishListeners) listener({ id: party.id, level: party.level, diff: party.diff, members: [...party.members], chapter: party.chapter ?? 0 }, won)
  broadcast()
}

const dungeonRescue = new Map<string, number>()
const dungeonRescuer = new Map<string, string>()

/** Same proximity rescue as the raids, restricted to living members of this run. */
function tendDungeonDowned(party: Party, dt: number) {
  for (const id of party.members) {
    const downFor = heroDownFor(id)
    if (downFor === undefined || downFor >= DUNGEON_RECOVER_SECONDS) {
      dungeonRescue.delete(id)
      dungeonRescuer.delete(id)
      continue
    }
    const here = heroPosition(id)
    const helped = here && party.members.find((ally) => {
      if (ally === id || heroHealth(ally) <= 0) return false
      const at = heroPosition(ally)
      return at && Math.abs(at.y - here.y) < 2 && Math.hypot(at.x - here.x, at.z - here.z) < 2.4
    })
    const next = helped ? (dungeonRescuer.get(id) === helped ? dungeonRescue.get(id) ?? 0 : 0) + dt / 3 : 0
    if (helped) dungeonRescuer.set(id, helped)
    else dungeonRescuer.delete(id)
    if (next >= 1) {
      dungeonRescue.delete(id)
      dungeonRescuer.delete(id)
      reviveHero(id, true)
      if (helped) {
        const rescued = party.profileRescues?.get(helped) ?? new Set<string>()
        rescued.add(id)
        party.profileRescues?.set(helped, rescued)
      }
    } else dungeonRescue.set(id, next)
  }
}

function update(deltaTime: number) {
  flushPendingWrites()
  const dt = Number.isFinite(deltaTime) && deltaTime > 0 ? deltaTime : 0
  elapsed += dt
  xpSaveAge += dt
  if (xpSaveAge >= XP_SAVE_SECONDS && xpDirty.size) {
    xpSaveAge = 0
    saveDirtyXp()
  }
  for (const id of dungeonRescue.keys()) {
    const party = parties.get(partyOf(id))
    if (!party || party.state !== 'running' || !party.members.includes(id)) { dungeonRescue.delete(id); dungeonRescuer.delete(id) }
  }
  let changed = false
  for (const party of parties.values()) {
    if (party.id === RAID_PARTY) continue
    if (party.state === 'running') {
      const status = runStatus(party.id)
      if (!status) continue
      if (party.id !== RISING_PARTY && !status.won && !status.lost) tendDungeonDowned(party, dt)
      if (status.slain !== party.slain || status.total !== party.total) {
        // Every member earns each kill, whoever landed it: tanks and archers alike.
        const level = levelById(party.level)
        const fresh = status.slain - party.slain
        if (fresh > 0) {
          const each = killXp(level, difficultyById(party.diff)) * fresh
          for (const member of party.members) awardXp(member, each, 'kill')
        }
        party.slain = status.slain
        party.total = status.total
        changed = true
      }
      // The Rising's verdicts are the Rising server's (src/raid/risingServer.ts).
      if (party.id === RISING_PARTY) continue
      if (party.level === TRIAL_LEVEL.id) {
        // The Trial's clock starts when the master wakes (the hero's first step into the barrow), and it is the whole verdict.
        if (party.trialAt === undefined && runBoss(party.id)?.awake) party.trialAt = elapsed
        const spent = party.trialAt === undefined ? elapsed - party.started >= TRIAL_IDLE_SECONDS : elapsed - party.trialAt >= TRIAL_SECONDS
        if (spent || status.lost) finishRun(party, false)
        continue
      }
      const limit = levelById(party.level).seconds
      if (status.won) finishRun(party, true)
      else if (status.lost) finishRun(party, false)
      else if (limit > 0 && elapsed - party.started >= limit) {
        console.log(`[Server] party ${party.id} ran out of time`)
        finishRun(party, false)
      }
    } else if (party.state === 'done' && elapsed - party.ended >= resultSeconds(party)) {
      console.log(`[Server] party ${party.id} results complete, returning members to the Hall`)
      for (const member of [...party.members]) leaveParty(member, false)
      changed = true
    } else if (party.state === 'open' && party.doors > 0 && elapsed >= party.doors) {
      // The doors close on their own. Someone not ready (the leader's client still
      // fetching the realm) holds them a moment longer.
      if (everyoneReady(party)) {
        console.log(`[Server] party ${party.id}: doors closed`)
        beginRun(party)
      } else {
        party.doors = elapsed + 2
      }
      changed = true
    }
  }
  broadcastAge += dt
  if (changed || broadcastAge >= BROADCAST_SECONDS) broadcast()
}

/** Write the registry to the synced `Parties` component; the SDK carries it to every client (and to joiners). */
function broadcast() {
  broadcastAge = 0
  if (partiesEntity === undefined) {
    partiesEntity = engine.addEntity()
    Parties.create(partiesEntity, { rev: 0, list: [] })
    // A solo host has no room to sync into; its own client reads the component where it is.
    if (isHeadless()) syncEntity(partiesEntity, [Parties.componentId], PARTIES_ENTITY_ID)
  }
  const current = Parties.get(partiesEntity)
  Parties.createOrReplace(partiesEntity, {
    rev: current.rev + 1,
    list: [...parties.values()].map((p) => ({
      id: p.id, leader: p.leader, level: p.level, diff: p.diff, state: p.state,
      members: [...p.members], ready: [...p.ready],
      time: p.state === 'open' ? 0 : (p.state === 'done' ? p.ended : elapsed) - p.started,
      slain: p.slain, total: p.total, won: p.won, run: p.run,
      wait: p.state === 'done' ? Math.max(0, resultSeconds(p) - (elapsed - p.ended))
        : p.state === 'open' && p.doors > 0 ? Math.max(0, p.doors - elapsed) : 0,
      crowd: p.crowd ?? 0,
      intro: p.intro ?? '',
      chapter: p.chapter ?? 0
    }))
  })
}
