import { closeTransitionMenus } from './uiLifecycle'
import { risingFilm } from './raid/risingFilms'
// Client mirror of the host's parties, and the lobby actions. The host's
// `parties` broadcast is the truth; this module keeps the latest copy, works
// out which phase we are in (our running party, or the hub) and, when that
// changes, rebuilds the dungeon for it and puts the player on the entrance.

import { isMobile } from '@dcl/sdk/platform'
import { engine, InputModifier, PointerLock, Transform } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { markMilestone } from './clientInfo'
import { devToolsOn, isPreview } from './devAccess'
import { COURTYARD } from './courtyard'
import { getDungeonState, loadDungeon, loadDungeonAsync } from './dungeon'
import { YARD_CIRCLE, YARD_RISING_ENTRY, YARD_TRIAL_ENTRY } from './dungeon/barrowYard'
import { isCrawlerCameraOn, snapCrawlerCameraToPlayer } from './dungeon/crawlerCamera'
import { PIT_GATE_REACH, PIT_GATE_TAG } from './dungeon/hub'
import { setClientRun } from './dungeonEnemies'
import { getLootState, getRunLoot, resetRunLoot } from './loot'
import { isClientSynced, localAddress } from './multiplayer'
import { onNet, sendNet } from './net'
import { initializePlayerProfiles } from './playerProfile'
import { initializeClearLeaderboard } from './clearLeaderboard'
import { HUB, partyOf, setPartyLookup } from './partyLookup'
import { movePlayerToSpawn, movePlayerToSpawnAndWait, preparePlayerForCameraReturn } from './playerPlacement'
import { applyCameraSetting, getSettings, setGravecallerRevealSeen } from './settings'
import { isRealmPreloaded } from './preloadPlan'
import { t } from './i18n'
import { getPickerState, setCharacterProgress } from './characterPicker'
import { getPlayerCharacterState } from './playerCharacter'
import { GW_EVENT_END } from './shared/gravewatch'
import { COMING_SOON, DIFFICULTIES, difficultyById, HUB_LEVEL, levelById, LEVELS, MAX_PARTY, FROST_LEVEL, RAID_PARTY, RealmDefinition, RISING_PARTY, runSeed, TRIAL_LEVEL } from './shared/levels'
import { Parties } from './shared/parties'
import { ClearRecord, ClearRecords, mergeRecords, parseRecords, rankRun, recordKey } from './shared/ranks'
import { fxSound } from './combatFx'
import { beginSceneTransition, sceneTransitionActive } from './sceneTransitionUi'
import { isTitleOpen } from './titleScreen'
import { tutorialActive } from './tutorial'
import { askAfterRun } from './playtestFeedback'

/** What the player has picked in the lobby before they have a party of their own. */
let pickLevel = 0
let pickDiff = 0
/** The party the pick was last lined up with, so a new one starts the pages at its level. */
let pickedFor = ''
let joinedPartyPage: 'create' | 'arena' | undefined

/**
 * The page and difficulty the war table shows. In a party that is the party's,
 * except that a leader with the doors open may page on past the last dungeon
 * to the coming-soon realms, which no party can hold (the host clamps).
 */
export function getLobbyPick(): { level: number; diff: number } {
  const party = myParty()
  if (!party) return { level: visibleLevel(pickLevel), diff: pickDiff }
  const browsing = party.state === 'open' && party.leader === localAddress() && comingSoonPick(pickLevel) !== undefined
  return { level: visibleLevel(browsing ? pickLevel : party.level), diff: party.diff }
}

/** Hidden levels (maps still being built) are on the war table in a local preview and for a developer with the tools on. */
export function hiddenLevelsShown(): boolean {
  return isPreview() || devToolsOn()
}

/** A hidden level is never shown (see hiddenLevelsShown), a shelved one nowhere: the first page stands in for it. */
function visibleLevel(level: number): number {
  const l = LEVELS[level]
  return l && (l.shelved || (l.hidden && !hiddenLevelsShown())) ? lobbyPages()[0] : level
}

/**
 * Pages on the war table, as pick levels in order: every dungeon not hidden
 * (plus the hidden ones where hiddenLevelsShown), the Frozen Depths while
 * Yuletide Slayer runs, then the realms with no map yet (COMING_SOON, numbered
 * on past LEVELS), which cannot be picked for a party.
 */
export function lobbyPages(): number[] {
  const pages = LEVELS.filter((l) => !l.shelved && (!l.hidden || hiddenLevelsShown())).map((l) => l.id)
  if (Date.now() < GW_EVENT_END) pages.push(FROST_LEVEL.id)
  for (let i = 0; i < COMING_SOON.length; i++) pages.push(LEVELS.length + i)
  return pages
}

/** The realm a page past the last dungeon shows as coming soon, or undefined for a real level. */
export function comingSoonPick(level: number): RealmDefinition | undefined {
  return level >= LEVELS.length ? COMING_SOON[level - LEVELS.length] : undefined
}

export function setLobbyPickLevel(level: number) {
  pickLevel = level === FROST_LEVEL.id ? level : Math.max(0, Math.min(LEVELS.length + COMING_SOON.length - 1, Math.floor(level)))
  const party = myParty()
  if (party && isLeader() && pickLevel < LEVELS.length) setPartyLevel(pickLevel)
}

export function cycleLobbyPickLevel(dir: number) {
  const pages = lobbyPages()
  const at = pages.indexOf(getLobbyPick().level)
  // A stale hidden pick steps from the start.
  const from = at < 0 ? (dir > 0 ? -1 : 0) : at
  setLobbyPickLevel(pages[(from + dir + pages.length) % pages.length])
}

export function setLobbyPickDiff(diff: number) {
  pickDiff = Math.max(0, Math.min(DIFFICULTIES.length - 1, Math.floor(diff)))
  const party = myParty()
  if (party && isLeader()) setPartyDifficulty(pickDiff)
}

export type PartyInfo = {
  id: string
  leader: string
  level: number
  diff: number
  state: 'open' | 'running' | 'done'
  members: string[]
  ready: string[]
  time: number
  slain: number
  total: number
  won: boolean
  run: number
  /** Seconds left on the results before the host sends the party to the hall; while open, seconds until the doors close (0: held). */
  wait: number
  /** The Rising only: the crowd its waves were sized for. */
  crowd: number
  /** The Rising only: cinematic or skip, selected by its manual launch. */
  intro: string
  /** The Rising only: the chapter whose master is up. */
  chapter: number
}

export type RunResult = {
  won: boolean
  level: number
  diff: number
  time: number
  slain: number
  total: number
  /** The run's rank, an index into RANKS (src/shared/ranks.ts), judged from the same numbers the server saves. */
  rank: number
  /** The best at this level and difficulty before this run (undefined: first clear), to say when the run beat it. */
  before: ClearRecord | undefined
  coins: number
  /** Weapon ids this hero unlocked during the run, in the order they were picked up. */
  found: string[]
  /** Duplicates picked up and turned into coin. */
  salvaged: number
}

/** The Play menu: choose a dungeon path, browse parties, or enter the Arena queue. */
export type LobbyPage = 'choose' | 'join' | 'create' | 'arena'

type LobbyState = {
  parties: PartyInfo[]
  /** The lobby panel is up (hub only). */
  open: boolean
  /** Which page is showing while we have no party (with one, the party card shows regardless). */
  page: LobbyPage
  /** Seconds since the last `parties` broadcast; large means the host is not talking. */
  silence: number
  /** Our level progress: one number per level, 0 = never cleared, n = cleared up to difficulty n-1. */
  progress: number[]
  /** Our best clear time and rank per level and difficulty (src/shared/ranks.ts). */
  records: ClearRecords
  /** The verdict of the run we just finished, while the party shows results. */
  result: RunResult | undefined
  /** The level the player is standing in (HUB_LEVEL.id in the hall). */
  levelId: number
  /** One line for the lobby's header after a run: what the last fight opened, or took. */
  banner: string
  /** A line over the hall for a few seconds: the welcome, or what the last run changed. */
  notice: string
  noticeFor: number
  /** One-time reveal when Bogmaw's first clear opens the Crypt and Gravecaller. */
  gravecallerReveal: boolean
  gravecallerNew: boolean
}

const state: LobbyState = { parties: [], open: false, page: 'choose', silence: 0, progress: [], records: {}, result: undefined, levelId: HUB_LEVEL.id, banner: '', notice: '', noticeFor: 0, gravecallerReveal: false, gravecallerNew: false }
/** The phase the built dungeon is for, and the party's run counter it was built for. */
let appliedPhase = HUB
let appliedRun = -1
let appliedState: PartyInfo['state'] | undefined = undefined
/** How long a hall notice stays up. */
const NOTICE_SECONDS = 9
/**
 * Each chapter's films: the opening (its hand-off time, on the edit's final
 * black frame, just before the native player reaches its endpoint), the card
 * that follows it, and the closing played when the master falls. A chapter
 * past the table plays the last one's.
 */
const RISING_INTROS: Record<number, {
  videoUrl?: string; videoSeconds?: number
  chapter: { eyebrow: string; title: string; lines: string[]; seconds: number }
  outro: { videoUrl?: string; videoSeconds?: number }
}> = {
  // Opening night: Krampus climbs out of the circle in the snow; a plain fade when he falls.
  1: {
    videoUrl: risingFilm('krampus'), videoSeconds: 8,
    chapter: { eyebrow: 'CHAPTER I', title: 'KRAMPUS',
      lines: ['He has come down the hill for the naughty.', 'Hold the Lychgate. Then bring him down.'], seconds: 5 },
    outro: {}
  },
  4: {
    videoUrl: risingFilm('opening'), videoSeconds: 8,
    chapter: { eyebrow: 'THE RISING / FINALE', title: 'THE LAST SEAL',
      lines: ['Krampus. The Gargoyle. Morvane.', 'Defeat the three masters. Face the Gravekeeper.'], seconds: 5 },
    outro: { videoUrl: risingFilm('victory'), videoSeconds: 8 }
  },
  2: {
    videoUrl: 'https://decentracraft.app/media/the-rising-intro-v4.mp4', videoSeconds: 32.4,
    chapter: {
      eyebrow: 'CHAPTER II',
      title: 'WHO’S THERE',
      lines: ['“Who’s there?”', '“Stone.”', '“Stone who?”', '“Stone that has watched this door for a thousand years. Come in.”'],
      seconds: 5
    },
    outro: { videoUrl: 'https://decentracraft.app/media/the-rising-outro-v2.mp4', videoSeconds: 30.0 }
  },
  3: {
    videoUrl: 'https://decentracraft.app/media/the-rising-intro-v6.mp4', videoSeconds: 30.2,
    chapter: {
      eyebrow: 'CHAPTER III',
      title: 'WHO’S THERE',
      lines: ['“Who’s there?”', '“Morvane.”', '“Morvane who?”', '“More than you buried, and every one of them awake. Come in.”'],
      seconds: 5
    },
    outro: { videoUrl: 'https://decentracraft.app/media/the-rising-outro-v4.mp4', videoSeconds: 29.4 }
  }
}
function risingIntroFor(chapter: number) {
  const known = Object.keys(RISING_INTROS).map(Number).sort((a, b) => a - b)
  const pick = known.filter((c) => c <= chapter).pop() ?? known[0]
  return RISING_INTROS[pick]
}
/** Coins when the run began, to show what the run paid. */
let coinsAtStart = 0
/** Our record at the run's level and difficulty when it began, to say whether the run beat it. */
let recordAtStart: ClearRecord | undefined = undefined
let initialized = false

export function initializeParty() {
  if (initialized) return
  initialized = true
  initializeClearLeaderboard()
  initializePlayerProfiles()
  setPartyLookup(phaseOfAddress)
  onNet('progress', (msg) => {
    if (msg.id.toLowerCase() === localAddress()) {
      if (state.progress.length > 2 && (state.progress[2] ?? 0) === 0 && (msg.progress[2] ?? 0) > 0 && !getSettings().gravecallerRevealSeen) {
        state.gravecallerReveal = SHOW_GRAVECALLER_UNLOCK_REVEAL
        state.gravecallerNew = true
      }
      state.progress = [...msg.progress]
      // Merged, not replaced: a solo host (no Storage) judges from an empty slate and must not blank what the server sent.
      state.records = mergeRecords(state.records, parseRecords(msg.records))
      setCharacterProgress(msg.progress)
    }
  })
  onNet('invite', (msg) => {
    if (msg.to.toLowerCase() !== localAddress() || myPhase() !== HUB) return
    const from = msg.from.toLowerCase()
    const at = invites.findIndex((i) => i.from === from)
    if (at >= 0) invites.splice(at, 1)
    invites.unshift({ from, party: msg.party, level: msg.level, diff: msg.diff, activity: msg.activity, left: INVITE_SECONDS })
    fxSound('notify', 0.6)
  })
  onNet('gwRisingEnd', (msg) => {
    const party = myParty()
    if (!msg.won || party?.id !== RISING_PARTY) return
    // The edit is already fully black at videoSeconds; hand off before the native player reaches its last frame.
    beginSceneTransition('', () => undefined, risingIntroFor(party.chapter).outro)
  })
  engine.addSystem(update)
}

// --- invites ------------------------------------------------------------------------------

/** Somebody in the hall asking us into their party. */
export type Invite = { from: string; party: string; level: number; diff: number; activity: string; left: number }

/** How long an invite stands, on both sides. */
const INVITE_SECONDS = 45
const invites: Invite[] = []
/** Who we have invited lately, and for how much longer the card says so. */
const sent = new Map<string, number>()

/** Invites waiting on us, newest first, for the toast. */
export function incomingInvites(): readonly Invite[] {
  return invites
}

/** Ask `address` into our party (the host opens one for us, held, if we have none). */
export function invitePlayer(address: string) {
  const target = address.toLowerCase()
  if (!target || target === localAddress() || myPhase() !== HUB) return
  const pick = getLobbyPick()
  if (act('invite', target, pick.level, pick.diff)) sent.set(target, INVITE_SECONDS)
}

/** Ask a Hall player directly into an Arena team. The underlying open party is only the temporary roster. */
export function inviteArenaPlayer(address: string) {
  const target = address.toLowerCase()
  if (!target || target === localAddress() || myPhase() !== HUB) return
  if (act('inviteArena', target)) sent.set(target, INVITE_SECONDS)
}

/** We invited them not long ago; the card shows "Invited" rather than the button. */
export function invitePending(address: string): boolean {
  return (sent.get(address.toLowerCase()) ?? 0) > 0
}

export function acceptInvite(invite: Invite) {
  invites.length = 0
  joinParty(invite.party, invite.activity === 'arena' ? 'arena' : 'create')
  if (invite.activity === 'arena') {
    if (state.open) state.page = 'arena'
    else openLobby('arena')
  }
}

export function declineInvite(invite: Invite) {
  const at = invites.indexOf(invite)
  if (at >= 0) invites.splice(at, 1)
}

/** Count the clocks down and drop invites to parties that have filled, gone, or set off. */
function tickInvites(dt: number) {
  for (let i = invites.length - 1; i >= 0; i--) {
    const invite = invites[i]
    invite.left -= dt
    const party = state.parties.find((p) => p.id === invite.party)
    const stale = !party || party.state !== 'open' || party.members.length >= MAX_PARTY || party.members.includes(localAddress())
    // The party snapshot travels just ahead of the invite; give it a moment before judging.
    if (invite.left <= 0 || (invite.left < INVITE_SECONDS - 1 && stale)) invites.splice(i, 1)
  }
  for (const [id, left] of [...sent.entries()]) {
    if (left - dt <= 0) sent.delete(id)
    else sent.set(id, left - dt)
  }
}

export function getLobbyState(): Readonly<LobbyState> {
  return state
}

export function setProgress(progress: readonly number[], records?: ClearRecords) {
  state.progress = [...progress]
  if (records) state.records = mergeRecords(state.records, records)
  setCharacterProgress(progress)
}

/** Our best at a level and difficulty, if we have cleared it. */
export function bestClear(level: number, diff: number): ClearRecord | undefined {
  return state.records[recordKey(level, diff)]
}

// Game-night safety switch: keep progression and the NEW marker, but do not
// interrupt players with the automatic character-unlock modal. Re-enable explicitly
// after the event; suppressed reveals are not marked as seen in saved preferences.
const SHOW_GRAVECALLER_UNLOCK_REVEAL = false

export function clearGravecallerRevealForTransition() {
  state.gravecallerReveal = false
}

export function dismissGravecallerReveal() {
  state.gravecallerReveal = false
  setGravecallerRevealSeen()
}

export function acknowledgeGravecaller() {
  state.gravecallerNew = false
}

/** Called after saved preferences load, so an unlocked wallet sees the reveal exactly once across sessions. */
export function presentGravecallerUnlockIfNeeded() {
  if ((state.progress[2] ?? 0) <= 0 || getSettings().gravecallerRevealSeen) return
  state.gravecallerReveal = SHOW_GRAVECALLER_UNLOCK_REVEAL
  state.gravecallerNew = true
}

export function myParty(): PartyInfo | undefined {
  const me = localAddress()
  if (!me) return undefined
  return state.parties.find((p) => p.members.includes(me))
}

export function isLeader(): boolean {
  const party = myParty()
  return !!party && party.leader === localAddress()
}

/** The phase we are in: our party while it fights or shows results, else the hub. */
export function myPhase(): string {
  return partyOf(localAddress())
}

export function inRun(): boolean {
  return myParty()?.state === 'running'
}

function phaseOfAddress(address: string): string {
  const id = address.toLowerCase()
  const party = state.parties.find((p) => p.members.includes(id))
  return party && party.state !== 'open' ? party.id : HUB
}

/** Parties in the hub that can still be joined. */
export function openParties(): PartyInfo[] {
  const mine = myParty()
  return state.parties.filter((p) => p.state === 'open' && p !== mine)
}

// --- lobby panel ------------------------------------------------------------------

/** Play. Opens on the one question (create or join); with a party already, the party card shows whatever the page. */
export function openLobby(page: LobbyPage = 'choose') {
  if (state.open || !getPickerState().hasCreatedCharacter || myPhase() !== HUB) return
  state.open = true
  state.page = page === 'choose' && myParty()?.state === 'open' ? 'create' : page
  InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableAll: true }) })
  PointerLock.createOrReplace(engine.CameraEntity, { isPointerLocked: false })
}

export function setLobbyPage(page: LobbyPage) {
  state.page = page
}

export function closeLobby() {
  if (!state.open) return
  state.open = false
  state.page = 'choose'
  state.banner = ''
  InputModifier.deleteFrom(engine.PlayerEntity)
}

// --- actions --------------------------------------------------------------------------

function act(action: string, party = '', level = 0, diff = 0): boolean {
  if (!isClientSynced()) return false
  sendNet('party', { action, party, level, diff })
  return true
}

/**
 * Seconds left in which our `leave` is in flight. If the leader's descend is
 * handled first, the next snapshot still lists us in the party with a new run;
 * without this we would build the next fortress and teleport into it for a
 * frame before the snapshot that drops us sends us to the hall.
 */
let leaving = 0
const LEAVE_IN_FLIGHT_SECONDS = 4

/**
 * The one button. A party of one whose doors close in a few seconds; anyone in
 * the hall can step in before they do, and the leader can close them at once
 * (startRun) or hold them (holdDoors).
 */
let pendingGo: { level: number; diff: number; age: number; retries: number } | undefined
export function runStartPending(): boolean { return !!pendingGo }
export function goRun(level = 0, diff = 0) {
  if (pendingGo) return
  if (!isClientSynced()) { state.banner = t('Not connected. Please try again in a moment.'); return }
  joinedPartyPage = 'create'
  pendingGo = { level, diff, age: 0, retries: 0 }
  state.banner = t('Creating your party...')
  act('go', '', level, diff)
}
function tickPendingGo(span: number) {
  if (!pendingGo) return
  if (myParty()) { pendingGo = undefined; state.banner = ''; return }
  pendingGo.age += span
  if (pendingGo.age >= 12) {
    pendingGo = undefined
    state.banner = t('The server did not confirm your party. Press Go to retry.')
    return
  }
  if (pendingGo.age >= (pendingGo.retries + 1) * 3 && pendingGo.retries < 2) {
    pendingGo.retries++
    act('go', '', pendingGo.level, pendingGo.diff)
  }
}

/** Leader: stop the doors closing, or start the timer again. */
export function holdDoors() {
  act('hold')
}

/** Seconds until an open party's doors close, counted down between broadcasts; 0 when held. */
export function doorsWait(party: PartyInfo): number {
  if (party.state !== 'open' || party.wait <= 0) return 0
  return Math.max(0, party.wait - state.silence)
}

export function joinParty(id: string, page: 'create' | 'arena' = 'create') {
  if (act('join', id)) joinedPartyPage = page
}

export function leaveParty() {
  if (act('leave') && myParty()) leaving = LEAVE_IN_FLIGHT_SECONDS
}

export function setReady(ready: boolean) {
  act(ready ? 'ready' : 'unready')
}

export function setPartyLevel(level: number) {
  const party = myParty()
  if (!party) return
  act('set', party.id, level, party.diff)
}

export function setPartyDifficulty(diff: number) {
  const party = myParty()
  if (!party) return
  act('set', party.id, party.level, diff)
}

export function startRun() {
  act('start')
}

/** Down the summoning circle into the Pit of Chains, whoever is already there. */
export function joinRaid() {
  act('raid')
}

/** Standing in the arena with the raid party. */
export function inRaid(): boolean {
  return myParty()?.id === RAID_PARTY
}

// The results screen's ways out (leader only; members mark themselves ready).

export function descend() {
  act('descend')
}

export function retryRun() {
  act('retry')
}

export function returnToHall() {
  act('hall')
}

/** Seconds the party has left on the results before the host walks it back to the hall. */
export function resultsWait(): number {
  const party = myParty()
  if (!party || party.state !== 'done') return 0
  return Math.max(0, party.wait - state.silence)
}

// --- the hall ---------------------------------------------------------------------------

/**
 * Standing on the summoning circle: in the hall it leads down to the Pit, in
 * the arena's gate room it leads home. Both layouts tag the piece the same.
 */
export function atPitGate(): boolean {
  const phase = myPhase()
  if (phase !== HUB && phase !== RAID_PARTY) return false
  const gate = getDungeonState().instance?.tagged[PIT_GATE_TAG]
  if (gate === undefined) return false
  const t = Transform.getOrNull(gate)
  const p = Transform.getOrNull(engine.PlayerEntity)
  if (!t || !p) return false
  const dx = p.position.x - t.position.x
  const dz = p.position.z - t.position.z
  return dx * dx + dz * dz <= PIT_GATE_REACH * PIT_GATE_REACH
}

/** Put a line over the hall for a while. */
function notice(text: string) {
  state.notice = text
  state.noticeFor = text ? NOTICE_SECONDS : 0
}

/** The same line, for the rest of the hall to use (the pit's verdicts). */
export function hallNotice(text: string) {
  notice(text)
}

// --- following the host ---------------------------------------------------------------

/** The hall says hello the first time the hero stands in it; the lobby waits to be asked. */
let greeted = false
let standingFor = 0
const GREET_AFTER_SECONDS = 0.8
/** The `rev` of the host's `Parties` snapshot we last mirrored. */
let partiesRev = -1

/** Mirror the host's synced `Parties` component (src/shared/parties.ts) when it has a new snapshot. */
function readParties() {
  for (const [, snapshot] of engine.getEntitiesWith(Parties)) {
    if (snapshot.rev === partiesRev) return
    partiesRev = snapshot.rev
    state.silence = 0
    state.parties = snapshot.list.map((p) => ({
      id: p.id, leader: p.leader.toLowerCase(), level: p.level, diff: p.diff,
      state: (p.state === 'running' || p.state === 'done' ? p.state : 'open'),
      members: p.members.map((m) => m.toLowerCase()), ready: p.ready.map((m) => m.toLowerCase()),
      time: p.time, slain: p.slain, total: p.total, won: p.won, run: p.run, wait: p.wait, crowd: p.crowd, intro: p.intro, chapter: p.chapter
    }))
    // A party we were not in a moment ago: the pages start where it is going.
    const mine = myParty()
    const key = mine ? mine.id : ''
    if (key !== pickedFor) {
      pickedFor = key
      if (mine) {
        pickLevel = mine.level
        // Navigate only after the host confirms membership. Do not reopen on
        // subsequent snapshots if the player closes the panel to walk around.
        if (mine.state === 'open') {
          const destination = joinedPartyPage ?? (state.page === 'arena' ? 'arena' : 'create')
          state.banner = ''
          if (state.open) setLobbyPage(destination)
          else openLobby(destination)
        }
        joinedPartyPage = undefined
      }
    }
    return
  }
}

function update(dt: number) {
  const span = Number.isFinite(dt) && dt > 0 ? dt : 0
  state.silence += span
  readParties()
  tickPendingGo(span)
  tickInvites(span)
  if (state.noticeFor > 0) {
    state.noticeFor -= span
    if (state.noticeFor <= 0) state.notice = ''
  }
  const party = myParty()
  const phase = myPhase()
  if (!greeted && phase === HUB && !party) {
    // `visible` is false while a menu camera has the hero suspended, so this
    // only counts once the title or creator has actually let the player in.
    standingFor = getPlayerCharacterState().visible ? standingFor + span : 0
    if (standingFor >= GREET_AFTER_SECONDS) {
      greeted = true
      notice(t('Welcome to the Hall of Antrom. Press Play to head for the fortresses.'))
    }
  }
  if (leaving > 0) leaving = phase === HUB ? 0 : leaving - span
  syncReadiness(party, span)
  // Party snapshots may arrive behind the intro. Do not rebuild or cover the
  // title/tutorial; dungeon entry begins once normal play owns the screen.
  if ((isTitleOpen() || tutorialActive()) && (phase !== appliedPhase || (party && phase !== HUB && party.run !== appliedRun))) return
  if (phase !== appliedPhase) {
    if (phase === HUB) enterHub()
    else if (party) enterRun(party)
  } else if (party && phase !== HUB && party.run !== appliedRun) {
    // Same party, new run: the leader chose to descend or retry from the results.
    // Not for us if we have just asked to leave: the hall is a snapshot away
    // (and if that snapshot never comes, the wait runs out and we follow after all).
    if (leaving <= 0) enterRun(party)
  }
  if (party && phase !== HUB && party.state === 'done' && appliedState !== 'done') {
    closeTransitionMenus()
    fxSound(party.won || party.level === TRIAL_LEVEL.id ? 'victory' : 'defeat', 0.7)
    state.result = {
      won: party.won, level: party.level, diff: party.diff, time: party.time,
      slain: party.slain, total: party.total,
      rank: rankRun(party.won, party.time, levelById(party.level).seconds, party.slain, party.total),
      before: recordAtStart, coins: getLootState().coins - coinsAtStart,
      found: [...getRunLoot().found], salvaged: getRunLoot().salvaged
    }
  }
  appliedState = party?.state
  if (state.open && phase !== HUB) closeLobby()
}

/**
 * Readiness the player never has to press. As leader of an open party we are
 * ready when the realm is on disk (the host holds the doors while we are not,
 * and Go now is refused until then).
 */
let readinessAge = 0
function syncReadiness(party: PartyInfo | undefined, span: number) {
  readinessAge += span
  if (!party || readinessAge < 1) return
  const me = localAddress()
  const leader = party.leader === me
  const ready = party.ready.includes(me)
  if (party.state === 'open' && leader) {
    const want = isRealmPreloaded(levelById(party.level).style)
    if (want !== ready) {
      readinessAge = 0
      act(want ? 'ready' : 'unready')
    }
  }
}

function enterRun(party: PartyInfo) {
  if (sceneTransitionActive()) return
  appliedPhase = party.id
  appliedRun = party.run
  state.result = undefined
  state.banner = ''
  notice('')
  coinsAtStart = getLootState().coins
  recordAtStart = bestClear(party.level, party.diff)
  resetRunLoot()
  const level = levelById(party.level)
  state.levelId = level.id
  closeLobby()
  const risingIntro = party.id === RISING_PARTY && party.intro === 'cinematic' && party.time < 8 ? risingIntroFor(party.chapter) : undefined
  beginSceneTransition(t(level.name), async () => {
    setClientRun({ party: party.id, level: party.level, diff: party.diff, crowd: party.crowd, chapter: party.chapter })
    applyCameraSetting()
    await loadDungeonAsync(runSeed(level, party.chapter), level.style)
    if (party.id === RISING_PARTY) {
      const spawn = risingSpawn(localAddress())
      const focus = Vector3.create(88, COURTYARD.characterFloorY + 1.5, YARD_RISING_ENTRY.z)
      await preparePlayerForCameraReturn(spawn, isCrawlerCameraOn() ? undefined : focus)
    } else if (party.level === TRIAL_LEVEL.id) {
      // The Trial starts on the stair, facing the circle: its clock waits for the first step into the barrow.
      const spawn = Vector3.create(YARD_TRIAL_ENTRY.x, COURTYARD.characterFloorY, YARD_TRIAL_ENTRY.z)
      const focus = Vector3.create(YARD_CIRCLE.x, COURTYARD.characterFloorY + 1.5, YARD_CIRCLE.z)
      await preparePlayerForCameraReturn(spawn, isCrawlerCameraOn() ? undefined : focus)
    } else {
      await movePlayerToSpawnAndWait()
    }
    snapCrawlerCameraToPlayer()
    markMilestone(`dungeon:${level.id}`)
    console.log(`[DG] entering ${level.name} (${difficultyById(party.diff).name}) with party ${party.id}, run ${party.run}`)
  }, risingIntro)
}

/** Spread the mass arrival inside the Lychgate before its two wards seal. */
function risingSpawn(id: string): Vector3 {
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = ((hash * 31) + id.charCodeAt(i)) >>> 0
  const offset = -7 + (hash % 1000) / 999 * 14
  return Vector3.create(
    YARD_RISING_ENTRY.x,
    COURTYARD.characterFloorY,
    YARD_RISING_ENTRY.z + offset
  )
}

function enterHub() {
  // Finish the covered rebuild before another phase can change its layout.
  if (sceneTransitionActive()) return
  const fromRun = appliedPhase !== HUB
  if (fromRun) closeTransitionMenus()
  appliedPhase = HUB
  appliedRun = -1
  state.levelId = HUB_LEVEL.id
  setClientRun(undefined)
  const rebuildHall = () => {
    applyCameraSetting()
    loadDungeon(HUB_LEVEL.seed, HUB_LEVEL.style)
  }
  if (isMobile() && fromRun) {
    beginSceneTransition(t(HUB_LEVEL.name), async () => {
      applyCameraSetting()
      await loadDungeonAsync(HUB_LEVEL.seed, HUB_LEVEL.style)
      await movePlayerToSpawnAndWait()
      snapCrawlerCameraToPlayer()
    })
  } else {
    rebuildHall()
    movePlayerToSpawn()
  }
  if (fromRun) {
    // Back from a fortress: say what it changed, over the hall now and again in
    // the lobby's header when it is next opened (with the party's advanced pick lit).
    state.banner = bannerFor(state.result)
    notice(state.banner)
    if (state.result) askAfterRun(state.result.won)
    state.result = undefined
  }
  console.log('[DG] back in the hall')
}

/** The line under the lobby title after a run. */
function bannerFor(result: RunResult | undefined): string {
  if (!result) return ''
  const level = levelById(result.level)
  const outOfTime = (level?.seconds ?? 0) > 0 && result.time >= (level?.seconds ?? 0)
  if (!result.won) return outOfTime ? t('Time ran out in {level}. Go again.', { level: level?.name ?? t('the fortress') }) : t('The party fell in {level}. Go again.', { level: level?.name ?? t('the fortress') })
  const diff = difficultyById(result.diff)
  return t('{level} cleared on {difficulty}.', { level: level?.name ?? t('The fortress'), difficulty: t(diff.name) })
}

export function levelName(id: number): string {
  return levelById(id).name
}
