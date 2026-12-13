// The Rising, on the headless host: Saturdays 9:15 PM ET everyone who signed
// up is walked into the Barrow Yard together, sealed inside the Lychgate, and
// must clear it before the Demon climbs out of the ritual circle, grown to the crowd. Sign-ups open a day before (kept in world
// Storage so a restart keeps the list), the sheet becomes the lobby a quarter
// hour before, latecomers press Join until 10 PM. Raid rules: a downed hero is
// raised by an ally standing over them for three seconds, or stands up alone
// after thirty; the whole party down is a wipe and everyone walks back to the
// hall, free to come again while the gate is open. A win pays embers and raid
// loot to everyone in the arena and flips the week's wearable live for the
// whole server. Dev wallets may launch the same mass move at any hour as a
// reward-free test.
//
// The party, the sim and the Demon's brain belong to partyServer/dungeonEnemies;
// this file is the clock, the roster and the verdict.

import { engine } from '@dcl/sdk/ecs'
import { Storage } from '@dcl/sdk/server'
import { holdRun, runBoss, runStatus, tuneRunBoss } from '../dungeonEnemies'
import { weaponPoolFor } from '../heroClasses'
import { heroDownFor, reviveHero } from '../heroVitals'
import { metricsGravewatchAction, metricsGravewatchRising, metricsHeroCount, metricsMark } from '../metrics'
import { allFighters, heroCharacters, heroPosition, NetFighter } from '../multiplayer'
import { sendNet } from '../net'
import { awardXpTo, ensureRising, inOtherRun, risingAdd, risingDisband, risingLeave, risingMembers } from '../partyServer'
import { recordProfileRising } from '../playerProfileServer'
import { newGearUid } from '../shared/gearBag'
import {
  GW_RISING_DIALS_KEY, GW_RISING_FIGHT_EMBERS, GW_RISING_OPEN_MS, GW_RISING_UNLOCKS, GW_RISING_WIN_EMBERS, GW_RISINGS, GwRisingDials, GwRisingPhase, risingAt, risingBossHp,
  risingChapter, risingDamageMult, risingKey
} from '../shared/gravewatch'
import { STREAMER_RAID_CHAPTER, STREAMER_RAID_DAMAGE, streamerRaidBossHealth } from '../shared/streamerRaid'
import { RISING_PARTY } from '../shared/levels'
import { rollRaidDrop } from '../weapons'

type Hooks = {
  credit: (id: string, amount: number, why: string) => void
  /** The week's wearable is live for everyone. */
  won: (item: 'w1' | 'w2' | 'w3') => void
  isGuest: (id: string) => boolean
  isDev: (id: string) => boolean
  /** Push a fresh sheet to one client. */
  tell: (id: string) => void
  /** A piece of armor at the hero's feet, rolled as a boss drop. */
  rewardGear: (id: string, x: number, z: number, source: 'elite' | 'boss') => void
}

type Record_ = { signed: string[]; result: '' | 'won'; winners?: string[] }

/** The Demon wakes this long after the move. */
const WAKE_SECONDS = 30
/** The longer opening film and chapter card finish before the first dead rise. */
const CINEMATIC_WAKE_SECONDS = 40
/** The fallen see the wipe for this long before the walk back. */
const WIPE_SECONDS = 5
/** The slain Demon lies there this long before the arena empties. */
const AFTER_WIN_SECONDS = 25
/** A dev test arena closes once it has stood empty this long. */
const TEST_EMPTY_SECONDS = 90
const REVIVE_SECONDS = 3
const REVIVE_RADIUS = 2.4
const XP_WIN = 320
/** The opening Saturday is launched by hand so the host controls the live event. */
const MANUAL_START = GW_RISINGS[0]

let hooks: Hooks | undefined
/** The Rising whose list is loaded: its start and the signed wallets. */
let start = 0
let signed = new Set<string>()
let result: '' | 'won' = ''
let loaded = false
let loadingFor = -1
/** Whether the mass move for `start` has been done (once per Rising, restart included: a restart during the fight moves again). */
let moved = false
/** Everyone who stood in the arena this Rising (the fight embers are theirs once, win or lose). */
const fought = new Set<string>()
const paidFight = new Set<string>()
let wipeIn = 0
let winIn = 0
let lastCrowd = -1
let emptyFor = 0
/** A dev's out-of-hours arena. */
let testing = false
/** The arena was launched by a developer (Settings › Developer), live or as a rehearsal. */
let manual = false
/** The arena counts as the week's Rising: the win is written to its record and flips its wearable. */
let official = false
/** A developer has armed the next manual launch to pay out as the night's Rising would, whatever the clock says. */
let armed = false
/** The host's dials: whether 9:15 moves everyone on its own, and what a win pays. Kept in Storage. */
let dials: GwRisingDials = { auto: true, embers: GW_RISING_WIN_EMBERS }
const EMBERS_CAP = 5000
const revive = new Map<string, number>()
let announced: GwRisingPhase | '' = ''

export function initializeRisingServer(h: Hooks) {
  hooks = h
  engine.addSystem(update)
  void loadDials()
  void creditPastWins()
  console.log('[Rising] the clock is set')
}

/** Risings won before the profile kept their masters: every winner on record is credited (recordProfileRising skips a master already written). */
async function creditPastWins() {
  for (const past of GW_RISINGS) {
    if (past >= Date.now()) break
    try {
      const record = await Storage.get<Record_>(risingKey(past))
      if (record?.result === 'won') for (const id of record.winners ?? []) recordProfileRising(id.toLowerCase(), risingChapter(past))
    } catch (error) {
      console.log('[Rising] could not read a past win', error)
    }
  }
}

async function loadDials() {
  try {
    const stored = await Storage.get<GwRisingDials>(GW_RISING_DIALS_KEY)
    if (stored) dials = { auto: stored.auto !== false, embers: clampEmbers(stored.embers) }
  } catch (error) {
    console.log('[Rising] could not read the dials', error)
  }
  // Tonight's finale is explicitly scheduled to launch automatically.
  const finale = Date.UTC(2026, 10, 1, 1, 15)
  if (Date.now() >= finale - 24 * 60 * 60 * 1000 && Date.now() < finale + GW_RISING_OPEN_MS) {
    dials.auto = true
    await saveDials()
  }
  console.log(`[Rising] dials: 9:15 start ${dials.auto ? 'automatic' : 'by hand'}, a win pays ${dials.embers} embers`)
}

async function saveDials() {
  try {
    await Storage.set(GW_RISING_DIALS_KEY, dials)
  } catch (error) {
    console.log('[Rising] could not save the dials', error)
  }
}

function clampEmbers(n: unknown): number {
  const v = typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : GW_RISING_WIN_EMBERS
  return Math.max(0, Math.min(EMBERS_CAP, v))
}

/** The chapter the clock's Rising is (the latest once the calendar runs out). */
function chapterNow(): number {
  return risingChapter(risingAt(Date.now()).start)
}

// --- the list ----------------------------------------------------------------------------------

async function load(forStart: number) {
  if (loadingFor === forStart) return
  loadingFor = forStart
  let stored: Record_ | undefined
  try {
    stored = forStart > 0 ? ((await Storage.get<Record_>(risingKey(forStart))) ?? undefined) : undefined
  } catch (error) {
    console.log('[Rising] could not read the list', error)
  }
  if (loadingFor !== forStart) return
  start = forStart
  signed = new Set(stored?.signed ?? [])
  result = stored?.result ?? ''
  moved = false
  fought.clear()
  paidFight.clear()
  loaded = true
  console.log(`[Rising] ${forStart > 0 ? new Date(forStart).toISOString() : 'no Rising ahead'}: ${signed.size} signed up${result ? `, ${result}` : ''}`)
}

async function save(winners?: string[]) {
  if (start <= 0) return
  try {
    const record: Record_ = { signed: [...signed], result }
    if (winners) record.winners = winners
    await Storage.set(risingKey(start), record)
  } catch (error) {
    console.log('[Rising] could not save the list', error)
  }
}

// --- the clock ---------------------------------------------------------------------------------

let beginnerRaid = false
let beginnerCountdown = 0
let beginnerHost = ''
let beginnerCooldownUntil = 0

/** Called only after the gift-drop server has checked streamer permissions. */
export function requestStreamerRaid(id: string): string {
  if (!hooks) return 'The raid is not ready yet. Try again shortly.'
  if (arenaOpen() || beginnerCountdown > 0) return 'A raid is already active or starting.'
  if (Date.now() < beginnerCooldownUntil) return 'Please wait a moment before starting another raid.'
  if (inOtherRun(id) || !heroPosition(id)) return 'Return to the hall to start a raid.'
  beginnerHost = id
  beginnerCountdown = 20
  notice(allFighters().filter(f => !inOtherRun(f.address)).map(f => f.address), 'RAID STARTS IN 20s / Everyone in the hall will join.')
  return 'Raid countdown started.'
}

function launchBeginnerRaid() {
  if (!hooks || arenaOpen()) return
  if (!heroPosition(beginnerHost) || inOtherRun(beginnerHost)) return
  const comers = [...new Set(allFighters().map(f => f.address))]
    .filter(id => !hooks!.isGuest(id) && heroPosition(id) !== undefined && !inOtherRun(id))
  if (!comers.length) return
  beginnerRaid = true
  testing = true // Never award seasonal Rising embers or unlock seasonal wearables.
  manual = true
  official = false
  winIn = wipeIn = emptyFor = 0
  lastCrowd = -1
  revive.clear()
  ensureRising(comers.length, 'skip', STREAMER_RAID_CHAPTER)
  for (const id of comers) risingAdd(id)
  holdRun(RISING_PARTY, 10)
  notice(comers, 'THE RISING / Eight waves, then the boss. Stand near fallen teammates to revive them!')
  for (const id of comers) hooks.tell(id)
  beginnerCooldownUntil = Date.now() + 60_000
}

function arenaOpen(): boolean {
  return risingMembers().length > 0 || runStatus(RISING_PARTY) !== undefined
}

function update(dt: number) {
  if (!hooks) return
  if (beginnerCountdown > 0) {
    const before = beginnerCountdown
    beginnerCountdown = Math.max(0, beginnerCountdown - dt)
    if (Math.ceil(before) !== Math.ceil(beginnerCountdown) && beginnerCountdown > 0) notice(allFighters().filter(f => !inOtherRun(f.address)).map(f => f.address), 'RAID STARTS IN {n}s / Everyone in the hall will join.', { n: Math.ceil(beginnerCountdown) })
    if (beginnerCountdown === 0) launchBeginnerRaid()
  }
  const now = Date.now()
  const at = risingAt(now)
  if (!beginnerRaid && manual && arenaOpen() && start > 0 && now >= start + GW_RISING_OPEN_MS) {
    close('the manual gate shuts')
    return
  }
  if (!loaded || at.start !== start) {
    if (loadingFor !== at.start) void load(at.start)
    if (!loaded) return
  }
  if (at.phase !== announced) {
    announced = at.phase
    console.log(`[Rising] phase ${at.phase}`)
  }

  // 9:15: the move. Everyone signed up who stands in the hall (or in an open party) goes in together,
  // unless the host has taken the start by hand (Settings › Developer).
  if (!beginnerRaid && beginnerCountdown === 0 && at.phase === 'fight' && at.start !== MANUAL_START && dials.auto && !moved && result !== 'won') {
    moved = true
    official = true
    const comers = [...signed].filter((id) => heroPosition(id) !== undefined && !inOtherRun(id))
    // Size the raised waves to the heroes who actually arrived, not everyone
    // who signed up yesterday. Boss health continues to retune for late joins.
    ensureRising(comers.length, 'cinematic', risingChapter(at.start))
    metricsGravewatchRising('attempts')
    for (const id of comers) if (risingAdd(id)) metricsGravewatchAction(id, 'join')
    holdRun(RISING_PARTY, CINEMATIC_WAKE_SECONDS)
    for (const id of comers) fought.add(id)
    console.log(`[Rising] begins: ${comers.length} of ${signed.size} signed heroes walked into the yard`)
    notice(comers, 'THE LYCHGATE SEALS — THE DEAD RISE IN {n} SECONDS', { n: CINEMATIC_WAKE_SECONDS })
    for (const id of comers) hooks.tell(id)
  }

  // 10 PM: the gate shuts. Whoever is still inside fought.
  if (at.phase !== 'fight' && !testing && !manual && arenaOpen()) {
    close('the gate shuts')
    return
  }

  if (!arenaOpen()) return
  const members = risingMembers()
  for (const id of members) fought.add(id)

  // The Demon grows and shrinks with the crowd.
  if (members.length !== lastCrowd && members.length > 0) {
    lastCrowd = members.length
    tuneRunBoss(RISING_PARTY, beginnerRaid ? streamerRaidBossHealth(members.length) : risingBossHp(members.length), beginnerRaid ? STREAMER_RAID_DAMAGE : risingDamageMult(members.length))
    if (!testing) metricsGravewatchRising('peak', members.length)
  }

  // A test arena, or a hand-launched one outside the night's window, closes on its own once it stands empty.
  if (testing || (manual && !official)) {
    emptyFor = members.length === 0 ? emptyFor + dt : 0
    if (emptyFor >= TEST_EMPTY_SECONDS) {
      close('the test arena stood empty')
      return
    }
  }

  const fighters = allFighters().filter((f) => members.includes(f.address))
  tendDowned(dt, fighters)

  const status = runStatus(RISING_PARTY)
  if (!status) return
  if (winIn > 0) {
    winIn -= dt
    if (winIn <= 0) {
      winIn = 0
      close('the Demon is slain')
    }
    return
  }
  if (status.won) {
    win(members, fighters)
    return
  }
  if (wipeIn > 0) {
    wipeIn -= dt
    if (wipeIn <= 0) {
      wipeIn = 0
      for (const id of members) if (heroDownFor(id) !== undefined) reviveHero(id, true)
      if (beginnerRaid) { close('beginner raid ended'); return }
      risingDisband()
      lastCrowd = -1
      revive.clear()
      console.log('[Rising] the party has fallen; the yard is empty again')
      for (const id of members) hooks.tell(id)
    }
    return
  }
  if (status.lost) {
    wipeIn = WIPE_SECONDS
    notice(members, 'THE PARTY HAS FALLEN')
    for (const id of members) metricsMark(id, 'rising-wipe')
    if (!testing) metricsGravewatchRising('wipes')
    console.log('[Rising] wipes the party')
  }
}

/** Pay the fight embers to everyone who stood in the arena, once per Rising. */
function payFight(why: string) {
  if (!hooks || testing) return
  for (const id of fought) {
    if (paidFight.has(id)) continue
    paidFight.add(id)
    hooks.credit(id, GW_RISING_FIGHT_EMBERS, why)
  }
}

function win(members: string[], fighters: NetFighter[]) {
  if (!hooks) return
  const boss = runBoss(RISING_PARTY)
  console.log(`[Rising] ${boss?.name ?? 'the Demon'} is slain by ${members.length} heroes`)
  notice(members, '{name} IS SLAIN', { name: (boss?.name ?? 'THE DEMON').toUpperCase() })
  const cids = heroCharacters((owner) => members.includes(owner))
  const pool = weaponPoolFor(cids)
  for (const id of members) {
    if (beginnerRaid) awardXpTo(id, 100)
    metricsMark(id, 'rising-win')
    metricsHeroCount(id, 'raidClears')
    if (!testing) {
      hooks.credit(id, dials.embers, 'the Rising won')
      awardXpTo(id, XP_WIN)
    }
    const mine = heroCharacters((owner) => owner === id)
    const { id: item, up } = rollRaidDrop(mine.length ? weaponPoolFor(mine) : pool)
    const f = fighters.find((x) => x.address === id)
    const at = f ? f.position : heroPosition(id) ?? { x: 85, z: 96 }
    sendNet('loot', { party: RISING_PARTY, x: at.x, z: at.z, coin: 60, heart: 1, item, boss: true, up, uid: item ? newGearUid() : '' }, { to: [id] })
    hooks.rewardGear(id, at.x + 0.6, at.z - 0.6, 'boss')
  }
  for (const id of members) if (heroDownFor(id) !== undefined) reviveHero(id, true)
  if (!testing) {
    payFight('the Rising fought')
    metricsGravewatchRising('wins')
  }
  // Only the week's own Rising is written down and flips its wearable; a paying launch on another night is embers alone.
  if (official) {
    result = 'won'
    void save(members)
    for (const id of members) recordProfileRising(id, risingChapter(start))
    const item = GW_RISING_UNLOCKS[start]
    if (item) hooks.won(item)
  }
  winIn = AFTER_WIN_SECONDS
  sendNet('gwRisingEnd', { won: true }, { to: members })
  for (const id of members) hooks.tell(id)
}

/** Everyone out, the arena gone; the next Join (while the gate is open) raises a fresh Demon. */
function close(why: string) {
  if (!hooks) return
  const members = risingMembers()
  for (const id of members) if (heroDownFor(id) !== undefined) reviveHero(id, true)
  if (!testing) payFight('the Rising fought')
  risingDisband()
  testing = false
  beginnerRaid = false
  manual = false
  official = false
  wipeIn = 0
  winIn = 0
  lastCrowd = -1
  emptyFor = 0
  revive.clear()
  console.log(`[Rising] closed: ${why}`)
  for (const id of members) hooks.tell(id)
}

/** A line across those screens: `text` is an English key the clients translate, `args` fills its slots. */
function notice(to: string[], text: string, args?: Record<string, string | number>) {
  if (to.length) sendNet('gwNote', { text, args: args ? JSON.stringify(args) : '' }, { to })
}

// --- downed heroes (the raid's rule) -------------------------------------------------------

function tendDowned(dt: number, fighters: NetFighter[]) {
  const down: string[] = []
  for (const f of fighters) {
    const id = f.address
    if (heroDownFor(id) === undefined) {
      revive.delete(id)
      continue
    }
    down.push(id)
    let helped = false
    for (const other of fighters) {
      if (other.address === id || other.health <= 0) continue
      const dx = other.position.x - f.position.x
      const dz = other.position.z - f.position.z
      if (dx * dx + dz * dz < REVIVE_RADIUS * REVIVE_RADIUS) {
        helped = true
        break
      }
    }
    const k = revive.get(id) ?? 0
    const next = helped ? k + dt / REVIVE_SECONDS : Math.max(0, k - dt / 1.5)
    if (next >= 1) {
      revive.delete(id)
      reviveHero(id, true)
      notice([id], 'Raised')
    } else revive.set(id, next)
  }
  for (const id of [...revive.keys()]) if (!down.includes(id)) revive.delete(id)
}

// --- the sheet -----------------------------------------------------------------------------------

export type RisingSnapshot = {
  start: number; phase: GwRisingPhase; signed: number; signedUp: boolean; arena: number
  /** The chapter the clock's Rising is; the host's dials (9:15 start automatic, a win's embers); whether the next manual launch pays. */
  chapter: number; auto: boolean; prize: number; armed: boolean
}

export function risingSnapshot(id: string, now: number): RisingSnapshot {
  const at = risingAt(now)
  const members = risingMembers()
  let phase: GwRisingPhase = at.phase
  if ((testing || manual) && arenaOpen()) phase = 'fight'
  else if (at.phase === 'fight' && result === 'won') phase = 'closed'
  return {
    start: at.start, phase, signed: signed.size, signedUp: signed.has(id), arena: members.length,
    chapter: beginnerRaid ? 1 : risingChapter(at.start), auto: dials.auto, prize: dials.embers, armed: armed || at.phase === 'fight'
  }
}

/** sign up / unsign / join / leave; the short reason when refused, '' when done. */
export function risingAct(id: string, what: string): string {
  if (!hooks) return ''
  const at = risingAt(Date.now())
  // The host's dials (developers only): the 9:15 start, the win's embers, and arming a paying launch.
  if (what === 'auto-on' || what === 'auto-off' || what === 'arm' || what === 'disarm' || what.startsWith('embers:')) {
    if (!hooks.isDev(id)) return 'closed'
    if (what === 'auto-on' || what === 'auto-off') {
      dials = { ...dials, auto: what === 'auto-on' }
      void saveDials()
      console.log(`[Rising] 9:15 start ${dials.auto ? 'automatic' : 'by hand'} (${id})`)
    } else if (what === 'arm' || what === 'disarm') {
      armed = what === 'arm'
      console.log(`[Rising] the next manual launch ${armed ? 'pays out' : 'is a rehearsal'} (${id})`)
    } else {
      dials = { ...dials, embers: clampEmbers(Number(what.slice('embers:'.length))) }
      void saveDials()
      console.log(`[Rising] a win pays ${dials.embers} embers (${id})`)
    }
    return ''
  }
  switch (what) {
    case 'launch-cinematic':
    case 'launch-skip':
      return launchManual(id, what === 'launch-cinematic' ? 'cinematic' : 'skip')
    case 'signup':
      if (at.phase !== 'signup' && at.phase !== 'lobby') return 'closed'
      if (signed.has(id)) return ''
      signed.add(id)
      metricsMark(id, 'rising-signup')
      metricsGravewatchAction(id, 'signup')
      void save()
      return 'signed'
    case 'unsign':
      if (!signed.delete(id)) return ''
      void save()
      return ''
    case 'join': {
      const dev = hooks.isDev(id)
      // Off-hours only a developer may launch the test; once it is open,
      // anybody may walk in to help.
      if (at.phase !== 'fight' && !dev && !manual && !(testing && arenaOpen())) return 'closed'
      // A night launched by hand from Settings (opening night; any night the 9:15 start is stood down): nobody (the host included) opens the yard with Play.
      if (at.phase === 'fight' && (at.start === MANUAL_START || !dials.auto) && !manual && !arenaOpen()) return 'closed'
      if (at.phase === 'fight' && result === 'won' && !(testing && arenaOpen())) return 'won'
      if (inOtherRun(id)) return 'busy'
      if (!arenaOpen()) {
        testing = at.phase !== 'fight' && !manual
        if (testing) {
          // Rehearse the real opening: move every eligible hero currently in
          // the hall together, size the encounter to that crowd, and give them
          // the same warning before the Demon wakes. The dev gate controls who
          // can launch this; it does not limit who participates.
          const comers = [...new Set([id, ...allFighters().map((f) => f.address)])]
            .filter((hero) => !hooks!.isGuest(hero) && heroPosition(hero) !== undefined && !inOtherRun(hero))
          ensureRising(comers.length, 'skip', chapterNow())
          for (const hero of comers) risingAdd(hero)
          holdRun(RISING_PARTY, WAKE_SECONDS)
          notice(comers, chapterNow() === 1 ? 'THE LYCHGATE SEALS — KRAMPUS SENDS HIS DEAD IN {n} SECONDS' : 'THE LYCHGATE SEALS — THE DEAD RISE IN {n} SECONDS', { n: WAKE_SECONDS })
          for (const hero of comers) hooks.tell(hero)
          console.log(`[Rising] a developer test moves ${comers.length} heroes into the yard`)
        } else {
          // During the real window, if nobody made the mass move, the first
          // late join opens the same floor.
          official = true
          ensureRising(1, 'skip', chapterNow())
          holdRun(RISING_PARTY, manual ? 8 : WAKE_SECONDS)
          metricsGravewatchRising('attempts')
        }
        lastCrowd = -1
        emptyFor = 0
        console.log(`[Rising] ${testing ? 'a test arena' : 'the arena'} opens for ${id}`)
      }
      if (!risingAdd(id)) return ''
      if (!testing) {
        fought.add(id)
        metricsGravewatchAction(id, 'join')
      }
      return 'joined'
    }
    case 'leave':
      risingLeave(id)
      return ''
    default:
      return ''
  }
}

/** Developer-only official launch for opening night: everyone eligible in the hall goes together. */
function launchManual(id: string, intro: 'cinematic' | 'skip'): string {
  if (!hooks?.isDev(id)) return 'closed'
  if (arenaOpen()) return 'busy'
  const comers = [...new Set([id, ...allFighters().map((f) => f.address)])]
    .filter((hero) => !hooks!.isGuest(hero) && heroPosition(hero) !== undefined && !inOtherRun(hero))
  // Outside the Saturday window this is a rehearsal: the same fight and films,
  // but it pays no embers or XP, writes no result, and leaves the 9:15 move
  // untouched. Armed from Settings it pays as the night would; on the day of a
  // Rising it is the week's Rising itself (written down, the wearable flipped,
  // the 9:15 move stood down). Once this week's Rising is won, a further launch
  // is an encore on the same terms, so the night's rewards cannot be farmed twice.
  const at = risingAt(Date.now())
  const tonight = at.start > 0 && at.phase !== 'idle' && at.phase !== 'closed'
  const live = at.phase === 'fight' || armed
  const encore = result === 'won' && tonight
  const rehearsal = !live || encore
  testing = rehearsal
  manual = true
  official = tonight && !rehearsal
  armed = false
  if (official) moved = true
  ensureRising(comers.length, intro, risingChapter(at.start))
  if (!rehearsal) metricsGravewatchRising('attempts')
  for (const hero of comers) {
    const added = risingAdd(hero)
    if (rehearsal) continue
    if (added) metricsGravewatchAction(hero, 'join')
    fought.add(hero)
  }
  lastCrowd = -1
  emptyFor = 0
  holdRun(RISING_PARTY, intro === 'cinematic' ? CINEMATIC_WAKE_SECONDS : 8)
  // Opening night's master is Krampus; the later chapters keep their own wording.
  const krampus = risingChapter(at.start) === 1
  notice(comers, intro === 'cinematic' ? (krampus ? 'THE LYCHGATE SEALS — KRAMPUS IS COMING' : 'THE LYCHGATE SEALS') : krampus ? 'KRAMPUS IS COMING' : 'THE DEAD ARE RISING')
  for (const hero of comers) hooks.tell(hero)
  console.log(`[Rising] manual launch (${intro}, chapter ${risingChapter(at.start)}${encore ? ', encore' : rehearsal ? ', rehearsal' : official ? ', the week\'s Rising' : ', paying'}) moves ${comers.length} heroes into the Lychgate`)
  return 'launched'
}

/** For the server logs. */
export function risingStatus(): string {
  const boss = runBoss(RISING_PARTY)
  return `${risingAt(Date.now()).phase}${testing ? ' (test)' : ''}, chapter ${chapterNow()}, ${signed.size} signed, ${risingMembers().length} in the yard${boss ? `, ${boss.name} ${boss.health}/${boss.max}` : ''}`
}
