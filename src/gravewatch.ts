// Gravewatch on the client: the sheet's state, what the server last said, and
// the small animations (the wheel's turn, the board's dice and pawn). Everything the
// player can do is a message to the host; the answer is their whole sheet
// (gwState), so this file never computes an ember itself. The server's clock
// comes with every answer and every countdown is drawn from it.

import { engine, InputModifier, PointerLock } from '@dcl/sdk/ecs'
import { isMobile } from '@dcl/sdk/platform'
import { onNet, sendNet } from './net'
import { isSoloMode, localAddress } from './multiplayer'
import { getPlayerCharacterState, setPumpkinCurse } from './playerCharacter'
import { myPhase } from './party'
import { HUB } from './partyLookup'
import { isTitleOpen } from './titleScreen'
import { GW_BOARD, GW_BOARD_MILESTONES, GW_BOARD_TOKENS, GW_CROWN_TRADE, GW_EVENT_END, GW_GEAR_PACK_PIECES, GW_RISINGS, GW_WHEEL, GW_WHEEL_JACKPOT, GwGood, GwItem, GwRisingPhase, risingAt, TRIAL_CLASSES, TRIAL_SECONDS } from './shared/gravewatch'
import { RISING_PARTY } from './shared/levels'
import { fxSound } from './combatFx'
import { t, TextParams } from './i18n'
import { barrowRunRefused, initializeBarrowRun, startBarrowRun } from './barrowRun'
import { initializeFrostDress } from './frostDress'
import { initializeFrostSnow } from './frostSnow'
import { RUN_TOKENS, RunStat } from './shared/barrowRun'

export type GwTab = 'rounds' | 'wheel' | 'board' | 'rising' | 'reliquary'
export const GW_TABS: readonly GwTab[] = ['rounds', 'wheel', 'board', 'rising', 'reliquary']

export type GwSheet = {
  /** Something has arrived from the host at least once. */
  known: boolean
  over: boolean
  guest: boolean
  embers: number
  rounds: number
  clears: number
  spins: number
  /** Gravewalk: rolls today, the pawn's tile, tile levels, season points, milestones paid. */
  rolls: number
  pos: number
  tiles: number[]
  points: number
  miles: number
  /** Server times (0: none). */
  mult: number
  curse: number
  held: boolean
  /** Pumpkin Heads waiting to be handed out. */
  heads: number
  /** The Barrow Run: runs today, best distance today (m), mileage points banked. */
  runs: number
  best: number
  mileage: number
  /** Training levels: Endurance, Speed, Luck. */
  train: [number, number, number]
  /** Spins since the wheel last gave gear. */
  pity: number
  /** The Long Night (src/longNight.ts): chapters cleared, and which characters of the next one have been heard out. */
  quest: number
  questTalks: number
  live: GwItem[]
  won: GwItem[]
  sold: GwItem[]
  keyed: GwItem[]
  redeemed: Partial<Record<GwItem, 'pending' | 'granted' | 'failed'>>
  rising: number
  phase: GwRisingPhase
  signed: number
  signedUp: boolean
  arena: number
  /** The chapter the Rising is, what a win pays, and the host's dials (developers): the 9:15 start is automatic; the next manual launch pays. */
  chapter: number
  prize: number
  auto: boolean
  armed: boolean
  note: string
  noteFor: number
}

/** A spin: the wedge it ends on, the angle it started from and the one it rests at (degrees clockwise, the rest a little off the wedge's middle). */
type Wheel = { target: number; t: number; seq: number; done: boolean; from: number; land: number }
type Board = { dice: [number, number]; from: number; to: number; passed: boolean; paid: number; said: string; t: number }
type Gain = { amount: number; age: number }

/** The wheel sheet: 10 x 10 frames, frame k turned k * 3.6 degrees clockwise; segment 0 under the pointer at frame 0. */
// Deployed textures are capped at 1024 px by the asset-bundle converter, so the
// wheel ships as four 1024 sheets of sixteen 256-px frames rather than one big one.
export const WHEEL_FRAMES = 64
export const WHEEL_SHEET_FRAMES = 16
export const WHEEL_SHEET_COLS = 4
export const WHEEL_SHEETS = [0, 1, 2, 3].map((i) => `images/frostwatch/wheel-${i}.png`)
export function wheelSheet(frame: number): string { return WHEEL_SHEETS[Math.floor(frame / WHEEL_SHEET_FRAMES)] }
export const WHEEL_POINTER = 'images/gravewatch/wheel-pointer.png'
export const DICE_STRIP = 'images/gravewatch/dice.png'
/** A "+n embers" toast stays this long. */
export const GAIN_SECONDS = 3.5

const WHEEL_SECONDS = 4.6
const WHEEL_TURNS = 5
export const DICE_SECONDS = 0.9
/** The pawn takes this long per tile after the dice settle. */
const STEP_SECONDS = 0.16
const NOTE_SECONDS = 4
const POLL_SECONDS = 10

const sheet: GwSheet = {
  known: false, over: false, guest: false, embers: 0, rounds: 0, clears: 0, spins: 0, rolls: 0, pos: 0, tiles: GW_BOARD.map(() => 1), points: 0, miles: 0, mult: 0, curse: 0, held: false, heads: 0, pity: 0, quest: 0, questTalks: 0, runs: 0, best: 0, mileage: 0, train: [0, 0, 0],
  live: ['w1'], won: [], sold: [], keyed: [], redeemed: {}, rising: 0, phase: 'idle', signed: 0, signedUp: false, arena: 0, chapter: 1, prize: 300, auto: true, armed: false, note: '', noteFor: 0
}
let open = false
let tab: GwTab = 'board'
let sincePoll = 0
let askedOnce = false
/** Server clock minus ours. */
let clockOffset = 0
let lastSeq = 0
let wheel: Wheel | undefined
/** Where the wheel was left by its last spin, degrees clockwise, so the next starts from there. */
let wheelRest = 0
let board: Board | undefined
/** How far the pawn had hopped when we last made a sound, and the wheel's last lit wedge, so each gets one tick. */
let hopsHeard = 0
let landingHeard = false
let wedgeHeard = -1
/** Auto-roll: keep rolling one die while rolls remain. */
let autoRoll = false
/** The last gear prize the host told of, and the one waiting to be shown on its card. */
let gearSeen = ''
let gearPrize: { item: string; up: number } | undefined
/** The ember count the header shows, ticking toward the real one; held still while a roll or spin is still playing. */
let shownEmbersValue = 0
let tickSoundIn = 0
/** The count-up in progress: from, to, and how far along. */
let tick: { from: number; to: number; t: number } | undefined
/** The count-up lasts this long whatever the amount, and starts this long after the landing so the tile's word is read first. */
const TICK_SECONDS = 1.0
const TICK_AFTER_LANDING = 0.35
/** Waiting on the host's answer to a spin, a roll or a redeem. */
let busy = ''
let confirmItem: GwItem | GwGood | '' = ''
let screenNote = ''
let screenNoteFor = 0
let initialized = false
const gains: Gain[] = []
/** Embers earned since the hero last left the hall (the results card shows it). */
let runGain = 0
let lastPhase = ''

export function initializeGravewatch() {
  if (initialized) return
  initialized = true
  initializeBarrowRun()
  initializeFrostSnow()
  initializeFrostDress()
  onNet('gwBoardState', (msg) => {
    ladder = { ...ladder, loaded: true, week: msg.week.map((r) => ({ ...r })), all: msg.all.map((r) => ({ ...r })) }
  })
  onNet('gwTrial', (msg) => {
    trial = { dealt: msg.dealt, left: msg.left, begun: msg.begun, over: msg.over, scored: msg.scored, place: msg.place, best: msg.best, at: Date.now() }
  })
  onNet('gwTrialBoards', (msg) => {
    trialBoards = { ...trialBoards, loaded: true, used: msg.used, mine: [...msg.mine], boards: msg.boards.map((b) => ({ cid: b.cid, rows: b.rows.map((r) => ({ ...r })) })) }
  })
  onNet('gwState', (msg) => {
    clockOffset = msg.now - Date.now()
    const before = sheet.embers
    const known = sheet.known
    sheet.known = true
    sheet.over = msg.over
    sheet.guest = msg.guest
    sheet.embers = msg.embers
    sheet.rounds = msg.rounds
    sheet.clears = msg.clears
    sheet.spins = msg.spins
    sheet.rolls = msg.rolls
    sheet.pos = msg.pos
    sheet.tiles = msg.tiles
    sheet.points = msg.points
    // A season chest crossed: say which.
    if (known && msg.miles > sheet.miles && msg.miles <= GW_BOARD_MILESTONES.length) {
      sheet.note = `${t('Season chest')}: ${t(GW_BOARD_MILESTONES[msg.miles - 1].label)}`
      sheet.noteFor = NOTE_SECONDS * 1.5
    }
    sheet.miles = msg.miles
    if (!known) shownEmbersValue = msg.embers
    sheet.mult = msg.mult
    sheet.curse = msg.curse
    sheet.held = msg.held
    sheet.heads = msg.heads
    sheet.pity = msg.pity
    sheet.quest = msg.quest
    sheet.questTalks = msg.questTalks
    sheet.runs = msg.runs
    sheet.best = msg.best
    sheet.mileage = msg.mileage
    sheet.train = [msg.train[0] ?? 0, msg.train[1] ?? 0, msg.train[2] ?? 0]
    // A new gear prize: shown on its card once the wheel or the pawn has stopped.
    if (msg.gear !== gearSeen) {
      gearSeen = msg.gear
      const [, rest] = msg.gear.split(':')
      const [item, rank] = (rest ?? '').split('@')
      if (known && item) gearPrize = { item, up: Number(rank) || 0 }
    }
    sheet.live = msg.live as GwItem[]
    sheet.won = msg.won as GwItem[]
    sheet.sold = msg.sold as GwItem[]
    sheet.keyed = msg.keyed as GwItem[]
    const redeemed: GwSheet['redeemed'] = {}
    for (const entry of msg.redeemed) {
      const [item, state] = entry.split(':')
      if (item === 'w1' || item === 'w2' || item === 'w3') redeemed[item] = state as 'pending' | 'granted' | 'failed'
    }
    sheet.redeemed = redeemed
    sheet.rising = msg.rising
    sheet.phase = msg.phase as GwRisingPhase
    sheet.signed = msg.signed
    sheet.signedUp = msg.signedUp
    sheet.arena = msg.arena
    sheet.chapter = msg.chapter
    sheet.prize = msg.prize
    sheet.auto = msg.auto
    sheet.armed = msg.armed
    setPumpkinCurse(msg.curse > 0 ? msg.curse - clockOffset : 0)
    const fresh = msg.seq !== lastSeq
    lastSeq = msg.seq
    if (fresh && msg.note) takeNote(msg.note, msg, before)
    if (busy && fresh) busy = ''
    // Embers coming in (a Round, a clear, the Rising): say so on screen. The wheel and the board tell their own result when they stop.
    if (known && msg.embers > before && !msg.note.startsWith('spin:') && !msg.note.startsWith('board:')) {
      const gain = msg.embers - before
      gains.push({ amount: gain, age: 0 })
      if (gains.length > 3) gains.shift()
      runGain += gain
      fxSound('coin', 0.7)
    }
  })
  onNet('gwNote', (msg) => {
    let args: TextParams | undefined
    try {
      args = msg.args ? (JSON.parse(msg.args) as TextParams) : undefined
    } catch {
      args = undefined
    }
    screenNote = t(msg.text, args)
    screenNoteFor = NOTE_SECONDS
  })
  engine.addSystem(update)
}

function takeNote(note: string, msg: { spin: number; roll: number[] }, embersBefore: number) {
  if (note.startsWith('spin:')) {
    // Full turns, then on to the wedge: somewhere inside it rather than dead centre, as a real wheel stops (but clear of the pegs at its edges).
    const rest = (((360 - msg.spin * 36 + (Math.random() - 0.5) * 20) % 360) + 360) % 360
    wheel = { target: msg.spin, t: 0, seq: lastSeq, done: false, from: wheelRest, land: wheelRest + WHEEL_TURNS * 360 + ((rest - wheelRest + 360) % 360) }
    wheelRest = rest
    fxSound('coin', 0.5)
    return
  }
  if (note.startsWith('board:')) {
    const r = msg.roll
    if (r.length >= 6) board = { dice: [r[0], r[1]], from: r[2], to: r[3], passed: r[4] === 1, paid: r[5], said: note.slice('board:'.length), t: 0 }
    hopsHeard = 0
    landingHeard = false
    fxSound('dice', 0.8)
    return
  }
  if (note === 'poor' || note === 'guest' || note === 'over') barrowRunRefused()
  if (note === 'poor' || note === 'miles' || note === 'capped' || note === 'nokey' || note === 'locked' || note === 'ladder') fxSound('error', 0.6)
  const text = noteText(note, embersBefore)
  if (text) {
    sheet.note = text
    sheet.noteFor = NOTE_SECONDS
  }
}

/** The host's short reasons, in the player's words. */
function noteText(note: string, embersBefore: number): string {
  switch (note) {
    case 'over': return t('Yuletide Slayer has ended.')
    case 'guest': return t('Sign in with a wallet to take part in Yuletide Slayer.')
    case 'poor': return t('Not enough snowflakes.')
    case 'miles': return t('Not enough mileage points.')
    case 'trained': return t('Trained.')
    case 'capped': return t('No rolls left today. Come back tomorrow.')
    case 'tried': return t('No Trial tries left today. Come back tomorrow.')
    case 'nokey': return t('Not yet available.')
    case 'locked': return t('Not unlocked yet.')
    case 'ladder': return t('Claim the tier before it first.')
    case 'sold': return t('Sold out.')
    case 'yours': return t('Already yours.')
    case 'owned': return t('This wallet already holds one.')
    case 'minting': return t('Minting. Check your backpack in a minute.')
    case 'granted': return t('It is yours. Look in your backpack.')
    case 'failed': return t('The mint was refused; your snowflakes are back.')
    case 'pack': return t('Gear Pack opened: {n} pieces of gear.', { n: GW_GEAR_PACK_PIECES })
    case 'closed': return t('Not open right now.')
    case 'won': return t('The Rising was won tonight. The yard rests.')
    case 'busy': return t('Finish your run first.')
    case 'joined': return ''
    case 'signed': return t('You are on the list. Be in the hall at 9:15.')
    case 'party': return t('They have to be in your party.')
    case 'crowned': return t('They already wear a crown.')
    case 'traded': return t('Crown traded for {n} snowflakes.', { n: GW_CROWN_TRADE })
    case 'cursed': return sheet.curse > 0 ? t('You wear the Antler Crown: ×1.5 snowflakes for an hour.') : t('The Antler Crown is given.')
    default:
      return embersBefore !== sheet.embers ? '' : ''
  }
}

function update(dt: number) {
  const span = Number.isFinite(dt) && dt > 0 ? dt : 0
  if (sheet.noteFor > 0) {
    sheet.noteFor -= span
    if (sheet.noteFor <= 0) sheet.note = ''
  }
  if (screenNoteFor > 0) {
    screenNoteFor -= span
    if (screenNoteFor <= 0) screenNote = ''
  }
  if (wheel) wheel.t += span
  if (wheel && !wheel.done) {
    if (wheel.t >= WHEEL_SECONDS) {
      wheel.done = true
      // The stop: a chime, and a reveal on the big prizes.
      const kind = GW_WHEEL[wheel.target].kind
      fxSound('bell', 0.6)
      if (kind === 'embers' && GW_WHEEL[wheel.target].amount >= GW_WHEEL_JACKPOT) {
        fxSound('legendary', 1)
        fxSound('sleigh_bells', 0.9)
      } else if (kind === 'gear') fxSound('rare', 0.9)
      else if (kind === 'mult' || kind === 'curse') fxSound('reveal', 0.8)
    } else {
      // A tick as each wedge passes the pointer.
      const lit = wheelState()?.lit ?? -1
      if (lit !== wedgeHeard) {
        wedgeHeard = lit
        fxSound('hop', 0.35)
      }
    }
  }
  if (board && board.t < boardSeconds(board) + TICK_AFTER_LANDING) board.t += span
  if (board) {
    const play = boardState()
    // One knock per hop, then the landing: a chime, a reveal on the chest, gear and mystery tiles, the fire when Start is passed.
    const hopped = play.settled ? ((play.pawn - board.from) + GW_BOARD.length) % GW_BOARD.length : 0
    if (hopped > hopsHeard) {
      hopsHeard = hopped
      fxSound('hop', 0.6)
    }
    if (play.landed && !landingHeard) {
      landingHeard = true
      const kind = GW_BOARD[board.to].kind
      if (board.passed) fxSound('fire_flare', 0.5)
      if (kind === 'chest') fxSound('chest', 0.9)
      else if (kind === 'gear' || kind === 'mystery') fxSound('reveal', 0.8)
      else if (board.paid > 0) fxSound('coin', 0.8)
      else fxSound('bell', 0.4)
    }
  }
  // The header's ember count walks toward the truth rather than jumping, and waits for the pawn to land or the wheel to stop
  // so the prize is seen arriving: a steady climb with a coin's tick along the way.
  const holding = (board && board.t < boardSeconds(board) + TICK_AFTER_LANDING) || (wheel && !wheel.done)
  if (!holding && !tick && shownEmbersValue !== sheet.embers) tick = { from: shownEmbersValue, to: sheet.embers, t: 0 }
  if (tick) {
    tick.to = sheet.embers
    tick.t += span
    const k = Math.min(1, tick.t / TICK_SECONDS)
    shownEmbersValue = Math.round(tick.from + (tick.to - tick.from) * k)
    tickSoundIn -= span
    if (tickSoundIn <= 0 && tick.to > tick.from && k < 1) {
      tickSoundIn = 0.07
      fxSound('coin', 0.3)
    }
    if (k >= 1) tick = undefined
  }
  // Auto-roll: one die after another while rolls remain and the sheet is on the board.
  if (autoRoll) {
    if (!open || tab !== 'board' || sheet.rolls >= GW_BOARD_TOKENS || sheet.guest || sheet.over) autoRoll = false
    else if (!busy && !boardRolling() && !tick && !gearPrize && (!board || board.t >= boardSeconds(board) + TICK_AFTER_LANDING)) gravewatchRoll(false)
  }
  for (const g of gains) g.age += span
  while (gains.length && gains[0].age >= GAIN_SECONDS) gains.shift()
  const phase = myPhase()
  if (phase !== lastPhase) {
    // Out of the hall into a run: the run's tally starts at nothing.
    if (lastPhase === HUB || !lastPhase) runGain = 0
    lastPhase = phase
  }
  if (!available()) return
  // The first sheet on arrival, and a fresh one every so often while it is open.
  const inHall = myPhase() === HUB && !isTitleOpen() && getPlayerCharacterState().visible
  if (inHall && !askedOnce) {
    askedOnce = true
    ask('state')
  }
  if (open) {
    sincePoll += span
    if (sincePoll >= POLL_SECONDS) {
      sincePoll = 0
      ask('state')
    }
  }
}

// --- what the UI reads ---------------------------------------------------------------------

export function getGravewatch(): Readonly<GwSheet> {
  return sheet
}

export function isGravewatchOpen(): boolean {
  return open
}

export function gravewatchTab(): GwTab {
  return tab
}

export function gravewatchBusy(): string {
  return busy
}

export function gravewatchConfirm(): GwItem | GwGood | '' {
  return confirmItem
}

export function gravewatchScreenNote(): { text: string; left: number } {
  return { text: screenNote, left: screenNoteFor }
}

/** The host's clock, as near as the last answer put it. */
export function serverNow(): number {
  return Date.now() + clockOffset
}

/** The event shows at all: before its end, only with a host to keep the ledger, and on PC alone (its sheets are built for a mouse). */
export function available(): boolean {
  return !isMobile() && !isSoloMode() && serverNow() < GW_EVENT_END
}

/**
 * The wheel as it turns: its angle (degrees clockwise, and the sheet frame
 * nearest it), how fast it is turning (degrees a second), the segment under
 * the pointer right now, and whether it has stopped. Segment i sits 36 * i
 * degrees clockwise of segment 0, so 360 - 36 * i brings it under the pointer.
 */
export function wheelState(): { frame: number; angle: number; speed: number; lit: number; done: boolean; target: number; sinceDone: number } | undefined {
  if (!wheel) return undefined
  if (wheel.done) return { frame: frameAt(wheel.land), angle: wheel.land % 360, speed: 0, lit: wheel.target, done: true, target: wheel.target, sinceDone: Math.max(0, wheel.t - WHEEL_SECONDS) }
  const k = Math.min(1, wheel.t / WHEEL_SECONDS)
  // Fast off the hand, then a long crawl onto the wedge.
  const eased = 1 - Math.pow(1 - k, 4)
  const angle = wheel.from + eased * (wheel.land - wheel.from)
  const lit = ((GW_WHEEL.length - Math.round(angle / 36)) % GW_WHEEL.length + GW_WHEEL.length) % GW_WHEEL.length
  return { frame: frameAt(angle), angle: angle % 360, speed: (4 * Math.pow(1 - k, 3) * (wheel.land - wheel.from)) / WHEEL_SECONDS, lit, done: false, target: wheel.target, sinceDone: 0 }
}

/** Where the wheel stands with no spin in play: as its last spin left it, degrees clockwise. */
export function wheelRestAngle(): number {
  return wheelRest
}

/**
 * The gear prize waiting on its card, once the wheel has stopped or the pawn
 * has landed and the prize has had its beat; nothing while the sheet is closed.
 */
export function gearCard(): { item: string; up: number } | undefined {
  if (!gearPrize || !open) return undefined
  if (wheel && (!wheel.done || wheel.t - WHEEL_SECONDS < 1.4)) return undefined
  if (board && board.t < boardSeconds(board) + 0.6) return undefined
  return gearPrize
}

export function dismissGearCard() {
  gearPrize = undefined
}

function frameAt(angle: number): number {
  const step = 360 / WHEEL_FRAMES
  return ((Math.round(angle / step) % WHEEL_FRAMES) + WHEEL_FRAMES) % WHEEL_FRAMES
}

function boardSteps(b: Board): number {
  return ((b.to - b.from) + GW_BOARD.length) % GW_BOARD.length || (b.dice[0] + b.dice[1] > 0 ? GW_BOARD.length : 0)
}

function boardSeconds(b: Board): number {
  return DICE_SECONDS + boardSteps(b) * STEP_SECONDS
}

/**
 * The last roll as it plays: the dice tumble for a beat and settle, then the
 * pawn hops tile by tile to where the host put it; `landed` once it is there.
 * Without a roll in play the pawn stands where the sheet says.
 */
export function boardState(): { faces: [number, number]; settled: boolean; pawn: number; landed: boolean; roll?: Board } {
  if (!board) return { faces: [0, 0], settled: true, pawn: sheet.pos, landed: true }
  const settled = board.t >= DICE_SECONDS
  const steps = boardSteps(board)
  const walked = settled ? Math.min(steps, Math.floor((board.t - DICE_SECONDS) / STEP_SECONDS)) : 0
  const pawn = (board.from + walked) % GW_BOARD.length
  const tick = Math.floor(board.t * 12)
  const face = (salt: number) => 1 + ((tick * 7 + salt * 5) % 6)
  const faces: [number, number] = settled ? board.dice : [face(1), board.dice[1] ? face(2) : 0]
  return { faces, settled, pawn, landed: walked >= steps, roll: board }
}

export function boardRolling(): boolean {
  return !!board && board.t < boardSeconds(board)
}

/** Within the current hop, 0..1 (the pawn's arc), and seconds since the pawn landed (negative until then). */
export function boardTiming(): { hop: number; sinceLanded: number } {
  if (!board || board.t < DICE_SECONDS) return { hop: 0, sinceLanded: -1 }
  const steps = boardSteps(board)
  const walked = (board.t - DICE_SECONDS) / STEP_SECONDS
  return { hop: walked < steps ? walked % 1 : 0, sinceLanded: board.t - boardSeconds(board) }
}

export function isAutoRoll(): boolean {
  return autoRoll
}

export function toggleAutoRoll() {
  autoRoll = !autoRoll
}

/** The ember count as the header shows it, ticking toward the real one. */
export function shownEmbers(): number {
  return shownEmbersValue
}

/** Embers still to arrive in the header (positive while a prize is counting up). */
export function emberTickLeft(): number {
  return sheet.embers - shownEmbersValue
}

/** The "+n embers" toasts, newest last, with how long each has shown. */
export function emberGains(): readonly Gain[] {
  return gains
}

/** Embers earned on this trip out of the hall. */
export function runEmberGain(): number {
  return runGain
}

/** The next Rising from the host's clock: start, phase and seconds to the start (or to the gate shutting). */
export function risingClock(): { start: number; phase: GwRisingPhase; seconds: number } {
  const now = serverNow()
  const at = sheet.known ? { start: sheet.rising, phase: sheet.phase } : risingAt(now)
  const seconds = at.start > 0 ? Math.max(0, (at.start - now) / 1000) : 0
  return { start: at.start, phase: at.phase, seconds }
}

export function inRisingArena(): boolean {
  return myPhase() === RISING_PARTY
}

// --- what the player does ----------------------------------------------------------------------

export function openGravewatch(which: GwTab = tab): boolean {
  if (open) {
    tab = which
    return false
  }
  open = true
  tab = which
  confirmItem = ''
  sincePoll = 0
  InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableAll: true }) })
  PointerLock.createOrReplace(engine.CameraEntity, { isPointerLocked: false })
  ask('state')
  return true
}

export function closeGravewatch() {
  if (!open) return
  open = false
  autoRoll = false
  confirmItem = ''
  gearPrize = undefined
  ladder.open = false
  trialBoards.open = false
  InputModifier.deleteFrom(engine.PlayerEntity)
}

export function setGravewatchTab(which: GwTab) {
  tab = which
  autoRoll = false
  confirmItem = ''
}

function ask(what: string) {
  if (!localAddress()) return
  sendNet('gwAct', { what })
}

/** The Long Night: one of a chapter's characters was heard out (src/longNight.ts); the host pays if it is owed. */
export function gravewatchQuestTalk(map: number, which: number) {
  ask(`quest-talk:${map}:${which}`)
}

/** Developer-only on the host: the Long Night from its first step. */
export function resetQuest() {
  ask('quest-reset')
}

/** Developer-only on the host: add test embers and refresh the sheet. */
export function grantTestEmbers() {
  ask('grant')
}

/** Rounds: into an open Barrow Yard party, or off in one of your own. The sheet closes so the lobby can show. */
export function gravewatchRounds() {
  ask('rounds')
  closeGravewatch()
}

/** Mileage points into Endurance, Speed or Luck. */
export function gravewatchTrain(stat: RunStat) {
  if (sheet.guest || sheet.over) return
  sendNet('gwTrain', { stat })
}

/** The Barrow Run's leaderboards: asked of the host when opened, shown until closed. */
export type RunBoardRow = { id: string; name: string; m: number }
let ladder: { open: boolean; loaded: boolean; week: RunBoardRow[]; all: RunBoardRow[] } = { open: false, loaded: false, week: [], all: [] }

export function runBoard(): Readonly<typeof ladder> {
  return ladder
}

export function toggleRunBoard() {
  ladder.open = !ladder.open
  if (ladder.open) {
    ladder.loaded = false
    sendNet('gwBoard', { v: 1 })
  }
}

// --- the Trial (src/gravewatchServer.ts): Krampus alone, a fixed clock, the damage is the score ---

/** The run under way (or just over), as the host last told it; `at` is our clock when it did. */
export type TrialRun = { dealt: number; left: number; begun: boolean; over: boolean; scored: boolean; place: number; best: number; at: number }
let trial: TrialRun | undefined
let trialBoards: { open: boolean; loaded: boolean; used: number; mine: number[]; cid: string; boards: { cid: string; rows: RunBoardRow[] }[] } =
  { open: false, loaded: false, used: 0, mine: [], cid: '', boards: [] }

export function trialRun(): Readonly<TrialRun> | undefined {
  return trial
}

/** Seconds left on the Trial's clock, counted on from the host's last word. */
export function trialLeft(): number {
  if (!trial || !trial.begun) return TRIAL_SECONDS
  return trial.over ? 0 : Math.max(0, trial.left - (Date.now() - trial.at) / 1000)
}

export function trialSheet(): Readonly<typeof trialBoards> {
  return trialBoards
}

/** The Trial's card over the Rising tab: asked of the host when opened (which also pays a finished week), on the hero's own champion's board. */
export function toggleTrialSheet() {
  trialBoards.open = !trialBoards.open
  if (!trialBoards.open) return
  trialBoards.loaded = false
  const mine = getPlayerCharacterState().characterId ?? ''
  trialBoards.cid = (TRIAL_CLASSES as readonly string[]).includes(mine) ? mine : TRIAL_CLASSES[0]
  ask('trial-board')
}

export function pickTrialClass(cid: string) {
  trialBoards.cid = cid
}

/** Into the yard, alone: the sheet closes and the host starts the run. */
export function gravewatchTrial() {
  if (sheet.guest || sheet.over) return
  trial = undefined
  ask('trial')
  closeGravewatch()
}

/** The Barrow Run: the sheet closes and the host is asked for a run (src/barrowRun.ts takes it from there). */
export function gravewatchRun() {
  if (sheet.guest || sheet.over) return
  closeGravewatch()
  startBarrowRun()
}

export function gravewatchSpin() {
  if (busy) return
  if (wheel && !wheel.done) return
  busy = 'spin'
  wheel = undefined
  sendNet('gwSpin', { v: 1 })
}

export function gravewatchRoll(double: boolean) {
  if (busy) return
  if (boardRolling()) return
  busy = 'roll'
  sendNet('gwRoll', { double })
}

/** Two taps: the first asks, the second buys. */
export function gravewatchRedeem(item: GwItem | GwGood) {
  if (busy) return
  if (confirmItem !== item) {
    confirmItem = item
    return
  }
  confirmItem = ''
  busy = 'redeem'
  sendNet('gwRedeem', { item })
}

/** Developers only: test embers from the host. */
export function gravewatchGrant() {
  ask('grant')
}

export function gravewatchRising(what: 'signup' | 'unsign' | 'join' | 'leave' | 'launch-cinematic' | 'launch-skip' | 'auto-on' | 'auto-off' | 'arm' | 'disarm' | `embers:${number}` | `gift:${number}`) {
  ask(what)
  if (what === 'join' || what === 'leave' || what.startsWith('launch-')) closeGravewatch()
}

/** Hand the wheel's curse to a party member, or wear it yourself ('' ). */
export function gravewatchCurse(target: string) {
  ask(`curse:${target}`)
}

/** A crown with nobody to wear it, back to the host for snowflakes. */
export function gravewatchCrownTrade() {
  ask('crown-trade')
}

/** The hall button's second line: what is waiting today. */
export function gravewatchButtonLine(): string {
  const clock = risingClock()
  if (clock.phase === 'fight' && (clock.start === GW_RISINGS[0] || !sheet.auto) && sheet.arena === 0) return t('The Rising is near. Stay in the hall!')
  if (clock.phase === 'fight') return t('The Rising is on. Join!')
  if (clock.phase === 'lobby') return t('The Rising in {m} min', { m: Math.max(1, Math.ceil(clock.seconds / 60)) })
  if (sheet.known && sheet.runs < RUN_TOKENS) return t('Sleigh ready')
  if (sheet.known && sheet.spins === 0) return t('Wheel ready')
  if (sheet.known && sheet.rolls === 0) return t('Board ready')
  if (clock.start > 0) {
    const h = Math.floor(clock.seconds / 3600)
    return h >= 48 ? t('Rising in {d} days', { d: Math.floor(h / 24) }) : t('Rising in {h}h', { h: Math.max(1, h) })
  }
  return t('Snowflakes: {n}', { n: sheet.embers })
}
