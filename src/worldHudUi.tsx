import { ProfileLink } from './playerProfileUi'
import { profileTitle } from './playerProfile'
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { ClearResultPlacement } from './clearLeaderboardUi'
import { uiViewport } from './uiScale'
import { getEquippedCharacter, getPickerState, openPicker } from './characterPicker'
import { openInventory } from './inventory'
import { IconButton, StackButton } from './hudButtons'
import { getPlayerCharacterState, getPlayerVitals, retryPlayerCharacter } from './playerCharacter'
import { dungeonRescueHint, getWorldRivalState, retryWorldRival } from './dungeonEnemies'
import { getLootState, getLootToasts, TOAST_SECONDS } from './loot'
import { getEquipmentItemOrNull } from './equipmentCatalog'
import { gearDisplayName, RARITIES, rarityOf, WEAPON_CLASSES } from './weapons'
import { armorStatLine } from './armor'
import { isClientSynced, isSoloMode, localAddress, netStatus } from './multiplayer'
import { netDebugSummary, recentLogs } from './netDebug'
import { MenuAction } from './menuUi'
import {
  acknowledgeGravecaller, atPitGate, dismissGravecallerReveal, doorsWait, getLobbyState, incomingInvites, inRaid, inRun, joinParty, leaveParty, myParty, myPhase, openLobby, openParties,
  resultsWait, RunResult
} from './party'
import { ColossusBar, RaidPrompt } from './raid/raidHudUi'
import { HUB } from './partyLookup'
import { getSettings, openSettings, setStarsIntroSeen } from './settings'
import { flushHeroSave } from './heroSave'
import { devToolsOn, isPreview } from './devAccess'
import { ambientProbe } from './ambience'
import { playerDisplayName } from './heroNameTag'
import { presence } from './presence'
import { trainingActive, trainingTally } from './trainingDummies'
import { closeTalk, getTalkState, nextLine, TalkOpen } from './hallTalk'
import { questGoal, questObjectives, questBanner, questSummary } from './longNight'
import { getHint, HintChip, newGearWaiting } from './hints'
import { newGearCount } from './newGear'
import { localXp, dismissLevelUp } from './heroXp'
import { bonusLinesText } from './heroXp'
import { MAX_LEVEL } from './shared/progression'
import { heroClassOf } from './heroClasses'
import { skillsUnlockedBetween } from './shared/skills'
import { SkillBar, SKILL_BAR_HEIGHT } from './skillBarUi'
import { formatTime, heroLabel, partyTitle, RankBadge, rankColor } from './lobbyUi'
import { DIFFICULTIES, levelById, LEVELS, MAX_PARTY, RISING_PARTY, TRIAL_LEVEL } from './shared/levels'
import { rankName } from './shared/ranks'
import { fxSound } from './combatFx'
import { t, tn } from './i18n'
import { InviteToast } from './inviteUi'
import { FeedbackNotice } from './feedbackNoticeUi'
import { pitCinematicPlaying } from './pitCinematic'
import { cinematicCard, cinematicLetterbox, cinematicPlaying, cinematicSkippable, cinematicLine } from './cinematics'
import { partyVitals } from './allyVitals'
import { emberPayout, EmberToasts, GravewatchButton, GravewatchNotice } from './gravewatchUi'
import { available as gravewatchAvailable, trialLeft, trialRun } from './gravewatch'
import { clearTutorialPlayNudge, tutorialPlayNudge } from './tutorial'
import { MobileCombatUi } from './mobileCombatUi'
import { dungeonMinimapHeight, DungeonMinimap } from './minimapUi'
import { sceneTransitionActive } from './sceneTransitionUi'
import { PvpHud } from './pvpUi'

/** Still shaking hands with the party server (solo play never waits). */
function joining() {
  return !isSoloMode() && !isClientSynced()
}

/** The handshake log and the network readout are for us, with the developer panel on. */
function showNetLog() {
  return devToolsOn() && joining()
}
import { DungeonDevPanel } from './dungeon/ui'

const white = Color4.create(0.94, 0.96, 0.98, 1)
const muted = Color4.create(0.76, 0.80, 0.85, 1)
const red = Color4.create(0.88, 0.23, 0.28, 1)
const panel = Color4.create(0.04, 0.065, 0.10, 0.82)
const hoverPanel = Color4.create(0.13, 0.17, 0.22, 0.96)
const line = Color4.create(0.52, 0.58, 0.66, 0.6)
const track = Color4.create(0.035, 0.045, 0.065, 0.86)
const goldDim = Color4.create(0.62, 0.5, 0.2, 0.9)
const cyanBright = Color4.create(0.45, 0.85, 1, 1)
const stamina = Color4.create(0.35, 0.72, 0.95, 1)
const staminaLow = Color4.create(0.95, 0.62, 0.2, 1)
const gold = Color4.create(1, 0.84, 0.32, 1)
const bossRed = Color4.create(0.75, 0.12, 0.2, 1)
/** What a blow just took off a bar, before it drains away (ghostRatio). */
const ghostWhite = Color4.create(1, 0.9, 0.82, 0.9)
/** The hall's bottom-right stack: Settings, Inventory and Play. */
const STACK_WIDTH = 190
const STACK_HEIGHT = 50 + 10 + 50 + 10 + 66
/** The featured Gravewatch event card, while the event runs (gravewatchUi.tsx GravewatchButton). */
const GW_STACK_EXTRA = 90
let hovered = ''

/**
 * Virtual pixels of the UI root (see uiScale.ts): the SDK scales them to the
 * canvas and keeps the root inside the device's safe margins, so the layout
 * holds one set of sizes and no scale of its own.
 */
function hudLayout() {
  const { width, height, reserved } = uiViewport()
  const scale = 1
  const left = 24
  const right = 28
  const bottom = 40
  // Vitals sit on the right, clear of the Explorer's left sidebar and the chat
  // column, under the minimap / top-right controls.
  const vitalsTop = Math.max(110, height * 0.12)
  return { width, height, scale, left, right, bottom, vitalsTop, reserved }
}

/** Names longer than the column are cut with an ellipsis: labels do not clip. */
function fit(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/** The gold bar under the name: experience into the level, and the step to the next. */
function XpBar({ numbers, scale: s }: { numbers: boolean; scale: number }) {
  const x = localXp()
  const capped = x.span <= 0
  const ratio = capped ? 1 : Math.max(0, Math.min(1, x.into / x.span))
  return <UiEntity uiTransform={{ width: '100%', flexDirection: 'column', flexShrink: 0, margin: { top: 2 * s }, pointerFilter: 'none' }}>
    {/* The level is on the line above; only the progress needs saying, and in a run the bar alone says it. */}
    {numbers && <Label value={capped ? t('MAX') : t('{into} / {span} XP', { into: x.into, span: x.span })} color={muted} font="sans-serif" fontSize={9 * s} textAlign="middle-right" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 14 * s, flexShrink: 0, pointerFilter: 'none' }} />}
    <UiEntity uiTransform={{ width: '100%', height: 4 * s, borderRadius: 2 * s, flexShrink: 0, flexDirection: 'row', margin: { top: 1 * s }, pointerFilter: 'none' }} uiBackground={{ color: track }}>
      <UiEntity uiTransform={{ width: `${ratio * 100}%`, height: '100%', borderRadius: 2 * s, pointerFilter: 'none' }} uiBackground={{ color: gold }} />
    </UiEntity>
  </UiEntity>
}

/** Most rows the hall roster shows before folding the rest into "+n more". */
const ROSTER_ROWS = 8

/** A hairline across the card. */
function Rule({ scale: s }: { scale: number }) {
  return <UiEntity uiTransform={{ width: '100%', height: s, margin: { top: 9 * s, bottom: 7 * s }, flexShrink: 0, pointerFilter: 'none' }} uiBackground={{ color: line }} />
}

/**
 * In the hall, where the health and stamina bars would be: who is in the
 * realm and where they are. Nobody needs a health bar between fights.
 */
function HallRoster({ scale: s }: { scale: number }) {
  const list = presence()
  // The hero's own row says nothing the card above it does not.
  const others = list.filter((p) => !p.me)
  const shown = others.slice(0, ROSTER_ROWS)
  const rowHeight = 22 * s
  return <UiEntity uiTransform={{ width: '100%', flexDirection: 'column', flexShrink: 0, pointerFilter: 'none' }}>
    <Rule scale={s} />
    <Label value={`${t('ONLINE')}  ${list.length}`} color={gold} font="sans-serif" fontSize={9 * s} textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 14 * s, flexShrink: 0, margin: { bottom: shown.length ? 3 * s : 0 }, pointerFilter: 'none' }} />
    {shown.map((p) => <UiEntity key={p.id} uiTransform={{ width: '100%', height: rowHeight, flexDirection: 'row', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
      <UiEntity uiTransform={{ width: 6 * s, height: 6 * s, margin: { right: 8 * s }, borderRadius: 3 * s, flexShrink: 0, pointerFilter: 'none' }}
        uiBackground={{ color: p.inHall ? stamina : p.short === 'Gate' ? muted : gold }} />
      <Label value={fit(p.name, 14)} color={white} font="sans-serif" fontSize={12 * s} textAlign="middle-left" textWrap="nowrap"
        uiTransform={{ width: 104 * s, height: rowHeight, flexShrink: 0, pointerFilter: 'none' }} />
      <Label value={p.cls ? `${fit(p.cls, 12)}  <color=#8d9aa8>·</color>  ${fit(t(p.short), 12)}` : fit(t(p.short), 12)} color={muted} font="sans-serif" fontSize={10 * s}
        textAlign="middle-right" textWrap="nowrap"
        uiTransform={{ width: 118 * s, height: rowHeight, flexShrink: 0, pointerFilter: 'none' }} />
    </UiEntity>)}
    {others.length > shown.length && <Label value={t('+{n} more', { n: others.length - shown.length })} color={muted} font="sans-serif" fontSize={10 * s}
      textAlign="middle-right" textWrap="nowrap" uiTransform={{ width: '100%', height: 16 * s, flexShrink: 0, pointerFilter: 'none' }} />}
  </UiEntity>
}

/** The card's width and its inner column, shared by the hall and run layouts. */
const CARD_WIDTH = 258
const CARD_PAD = 11

/** Most allies the party readout lists before folding the rest into "+n more" (a raid party can outgrow a dungeon's). */
const ALLY_ROWS = 7
const downGrey = Color4.create(0.5, 0.54, 0.6, 0.9)

/**
 * Under our own bars in a run: the rest of the party, each with the health
 * the host last stated for them. A downed ally reads DOWN in place of the
 * number, so whoever is nearest knows to go and raise them.
 */
function PartyVitals({ inner, scale: s }: { inner: number; scale: number }) {
  const allies = partyVitals()
  if (!allies.length) return null
  const shown = allies.slice(0, ALLY_ROWS)
  const rowHeight = 18 * s
  const nameWidth = 92 * s
  const numberWidth = 54 * s
  const barWidth = inner - nameWidth - numberWidth - 8 * s
  return <UiEntity uiTransform={{ width: '100%', flexDirection: 'column', flexShrink: 0, pointerFilter: 'none' }}>
    <Rule scale={s} />
    <Label value={`${t('PARTY')}  ${allies.length + 1}`} color={gold} font="sans-serif" fontSize={9 * s} textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 14 * s, flexShrink: 0, margin: { bottom: 2 * s }, pointerFilter: 'none' }} />
    {shown.map((a) => {
      const ratio = a.down ? 0 : Math.max(0, Math.min(1, a.health / Math.max(1, a.max)))
      return <UiEntity key={a.id} uiTransform={{ width: '100%', height: rowHeight, flexDirection: 'row', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
        <Label value={fit(a.name, 13)} color={a.down ? downGrey : white} font="sans-serif" fontSize={11 * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: nameWidth, height: rowHeight, flexShrink: 0, pointerFilter: 'none' }} />
        <UiEntity uiTransform={{ width: barWidth, height: 7 * s, padding: s, borderRadius: 3 * s, flexShrink: 0, flexDirection: 'row', margin: { left: 4 * s, right: 4 * s }, pointerFilter: 'none' }}
          uiBackground={{ color: track }}>
          <UiEntity uiTransform={{ width: `${ratio * 100}%`, height: '100%', borderRadius: 2 * s, pointerFilter: 'none' }} uiBackground={{ color: ratio < 0.3 ? staminaLow : red }} />
        </UiEntity>
        <Label value={a.down ? t('DOWN') : `${Math.ceil(a.health)} / ${Math.round(a.max)}`} color={a.down ? staminaLow : muted} font="sans-serif" fontSize={10 * s}
          textAlign="middle-right" textWrap="nowrap" uiTransform={{ width: numberWidth, height: rowHeight, flexShrink: 0, pointerFilter: 'none' }} />
      </UiEntity>
    })}
    {allies.length > shown.length && <Label value={t('+{n} more', { n: allies.length - shown.length })} color={muted} font="sans-serif" fontSize={10 * s}
      textAlign="middle-right" textWrap="nowrap" uiTransform={{ width: '100%', height: 16 * s, flexShrink: 0, pointerFilter: 'none' }} />}
  </UiEntity>
}

/**
 * A bar's ghost: where the bar stood before the last loss. It holds a moment,
 * then drains to the truth, so the eye sees how much a blow took. Returns the
 * share to draw behind the bar (never less than the bar itself). The UI is
 * redrawn every frame, so the clock is the wall's.
 */
const ghosts = new Map<string, { shown: number; last: number; hold: number; at: number }>()
const GHOST_HOLD = 0.35
const GHOST_DRAIN = 0.55
function ghostRatio(key: string, ratio: number): number {
  const now = Date.now()
  const g = ghosts.get(key)
  if (!g) {
    ghosts.set(key, { shown: ratio, last: ratio, hold: 0, at: now })
    return ratio
  }
  const dt = Math.min(0.1, Math.max(0, (now - g.at) / 1000))
  g.at = now
  if (ratio < g.last) g.hold = GHOST_HOLD
  g.last = ratio
  if (ratio >= g.shown) g.shown = ratio
  else if (g.hold > 0) g.hold -= dt
  else g.shown = Math.max(ratio, g.shown - GHOST_DRAIN * dt)
  return g.shown
}

/** 1 at the moment `value` last grew, easing to 0 over a fifth of a second: for numbers that swell when they change. */
const punches = new Map<string, { value: number; at: number }>()
function punch(key: string, value: number): number {
  const now = Date.now()
  const p = punches.get(key)
  if (!p) {
    punches.set(key, { value, at: 0 })
    return 0
  }
  if (value > p.value) p.at = now
  p.value = value
  const k = 1 - Math.min(1, (now - p.at) / 220)
  return k * k
}

/** A figure that climbs to its value instead of jumping there (the Trial's damage, which the host states twice a second). */
const counts = new Map<string, { shown: number; at: number }>()
function countUp(key: string, value: number, rate = 9): number {
  const now = Date.now()
  const c = counts.get(key)
  if (!c || value < c.shown) {
    counts.set(key, { shown: c ? value : 0, at: now })
    return c ? value : 0
  }
  const dt = Math.min(0.1, Math.max(0, (now - c.at) / 1000))
  c.at = now
  c.shown += (value - c.shown) * Math.min(1, rate * dt)
  if (value - c.shown < 1) c.shown = value
  return Math.round(c.shown)
}

/** The card folded down to its header (and the health bar in a run); the chevron on the header toggles it. */
/** The card starts folded to its name line; unfolded, in the hall, it has the right edge to itself. */
let vitalsCollapsed = true

/**
 * The card is drawn large in the hall, where it is the thing to read; in the
 * dungeons it steps down to leave the fight the screen. On a narrow screen it
 * is held to a quarter of the width.
 */
function cardScale(width: number, s: number, hall: boolean): number {
  return Math.min(hall ? 1.5 : 1.05, (width * 0.26) / CARD_WIDTH) * s
}

function PlayerVitals({ right, top, scale: s }: { right: number; top: number; scale: number }) {
  const state = getWorldRivalState()
  if (!state.visible) return null
  const vitals = getPlayerVitals()
  const maximum = Math.max(1, vitals.maxHealth)
  const health = Math.max(0, Math.min(maximum, vitals.health))
  const staminaRatio = Math.max(0, Math.min(1, vitals.stamina / vitals.maxStamina))
  const coins = getLootState().coins
  const hall = myPhase() === HUB
  // The hall card is about who you are; the run card drops the name and class (you know) and leads with the level.
  const name = hall ? playerDisplayName(localAddress()) || t('You') : t('Level {n}', { n: localXp().level })
  const cls = `${getEquippedCharacter().name}  ·  ${t('Level {n}', { n: localXp().level })}`
  const portraitSize = uiViewport().mobile ? 60 : 88
  const cardWidth = CARD_WIDTH * s + (hall ? portraitSize + 12 : 0)
  const inner = cardWidth - CARD_PAD * 2 * s
  const folded = vitalsCollapsed
  const toggle = 22 * s
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { right, top },
    width: cardWidth, flexDirection: 'column', padding: CARD_PAD * s, borderRadius: 10 * s, pointerFilter: 'none' }}
    uiBackground={{ color: panel }}>
    <UiEntity uiTransform={{ width: '100%', height: hall ? portraitSize : 22 * s, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
      {hall && <ProfileLink id={localAddress()} size={portraitSize} />}
      <UiEntity uiTransform={{ width: inner - 70 * s - toggle - 6 * s - (hall ? portraitSize + 12 : 0), flexDirection: 'column', justifyContent: 'center', flexShrink: 0 }}>
      <Label value={fit(name, 16)} color={white} font="sans-serif" fontSize={15 * s} textAlign="middle-left" textWrap="nowrap"
        uiTransform={{ width: '100%', height: 22 * s, flexShrink: 0, pointerFilter: 'none' }} />
      {hall && <Label value={fit(profileTitle(localAddress()) || cls, 24)} color={gold} fontSize={11 * s} textAlign="middle-left" textWrap="nowrap" uiTransform={{ width: '100%', height: 20 * s }} />}
      </UiEntity>
      <UiEntity uiTransform={{ width: 70 * s, height: 22 * s, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', flexShrink: 0, pointerFilter: 'none' }}>
        <UiEntity uiTransform={{ width: 14 * s, height: 14 * s, margin: { right: 4 * s }, flexShrink: 0, pointerFilter: 'none' }}
          uiBackground={{ textureMode: 'stretch', texture: { src: 'images/hud/coin.png' } }} />
        <Label value={state.party > 1 && !hall ? `${coins}  ·  ${state.party}` : `${coins}`} color={gold} font="sans-serif" fontSize={13 * s * (1 + 0.3 * punch('coins', coins))}
          textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ height: 22 * s, flexShrink: 0, pointerFilter: 'none' }} />
      </UiEntity>
      {/* Fold / unfold. */}
      <UiEntity uiTransform={{ width: toggle, height: toggle, margin: { left: 6 * s }, borderRadius: 4 * s, flexShrink: 0, justifyContent: 'center', alignItems: 'center', pointerFilter: 'block' }}
        uiBackground={{ color: hovered === 'vitals-fold' ? hoverPanel : track }}
        onMouseEnter={() => { hovered = 'vitals-fold' }} onMouseLeave={() => { if (hovered === 'vitals-fold') hovered = '' }}
        onMouseDown={() => { vitalsCollapsed = !vitalsCollapsed }}>
        <Label value={folded ? '▸' : '▾'} color={white} font="sans-serif" fontSize={13 * s} textAlign="middle-center" textWrap="nowrap"
          uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }} />
      </UiEntity>
    </UiEntity>
    {!folded && hall && <UiEntity uiTransform={{ width: '100%', height: 16 * s, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
      <Label value={cls} color={muted} font="sans-serif" fontSize={11 * s} textAlign="middle-left" textWrap="nowrap"
        uiTransform={{ width: inner - 80 * s, height: 16 * s, flexShrink: 0, pointerFilter: 'none' }} />
      {/* In the hall the bar is not drawn (nothing hits the hero here), so the number says what the armor adds up to. */}
      {hall && <UiEntity uiTransform={{ width: 80 * s, height: 16 * s, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', flexShrink: 0, pointerFilter: 'none' }}>
        <UiEntity uiTransform={{ width: 12 * s, height: 12 * s, margin: { right: 5 * s }, flexShrink: 0, pointerFilter: 'none' }}
          uiBackground={{ textureMode: 'stretch', texture: { src: 'images/hud/heart.png' } }} />
        <Label value={`${Math.ceil(health)} / ${maximum}`} color={white} font="sans-serif" fontSize={11 * s} textAlign="middle-right" textWrap="nowrap"
          uiTransform={{ height: 16 * s, flexShrink: 0, pointerFilter: 'none' }} />
      </UiEntity>}
    </UiEntity>}
    {!folded && <XpBar numbers={hall} scale={s} />}
    {!folded && hall && <HallRoster scale={s} />}
    {!hall && <UiEntity uiTransform={{ width: '100%', flexDirection: 'column', flexShrink: 0, pointerFilter: 'none' }}>
    {!folded && <Rule scale={s} />}
    <UiEntity uiTransform={{ width: '100%', height: 18 * s, flexDirection: 'row', alignItems: 'center', flexShrink: 0, margin: { top: folded ? 8 * s : 0 }, pointerFilter: 'none' }}>
      <UiEntity uiTransform={{ width: 17 * s, height: 17 * s, margin: { right: 9 * s }, flexShrink: 0, pointerFilter: 'none' }}
        uiBackground={{ textureMode: 'stretch', texture: { src: 'images/hud/heart.png' } }} />
      <UiEntity uiTransform={{ width: inner - 26 * s - 66 * s, height: 9 * s, padding: s, borderRadius: 3 * s, flexShrink: 0, flexDirection: 'row', pointerFilter: 'none' }} uiBackground={{ color: track }}>
        <UiEntity uiTransform={{ width: `${health / maximum * 100}%`, height: '100%', borderRadius: 2 * s, flexShrink: 0, pointerFilter: 'none' }} uiBackground={{ color: red }} />
        <UiEntity uiTransform={{ width: `${Math.max(0, ghostRatio('hero', health / maximum) - health / maximum) * 100}%`, height: '100%', flexShrink: 0, pointerFilter: 'none' }} uiBackground={{ color: ghostWhite }} />
      </UiEntity>
      <Label value={`${Math.ceil(health)} / ${maximum}`} color={white} font="sans-serif" fontSize={11 * s}
        textAlign="middle-right" textWrap="nowrap"
        uiTransform={{ width: 66 * s, height: 18 * s, flexShrink: 0, pointerFilter: 'none' }} />
    </UiEntity>
    {!folded && <UiEntity uiTransform={{ width: '100%', height: 12 * s, flexDirection: 'row', alignItems: 'center', flexShrink: 0, margin: { top: 5 * s }, pointerFilter: 'none' }}>
      <UiEntity uiTransform={{ width: 17 * s, height: 12 * s, margin: { right: 9 * s }, flexShrink: 0, pointerFilter: 'none' }} />
      <UiEntity uiTransform={{ width: inner - 26 * s, height: 5 * s, padding: s, borderRadius: 2 * s, flexShrink: 0, flexDirection: 'row', pointerFilter: 'none' }} uiBackground={{ color: track }}>
        <UiEntity uiTransform={{ width: `${staminaRatio * 100}%`, height: '100%', pointerFilter: 'none' }}
          uiBackground={{ color: vitals.exhausted || staminaRatio < 0.3 ? staminaLow : stamina }} />
      </UiEntity>
    </UiEntity>}
    {!folded && <PartyVitals inner={inner} scale={s} />}
    </UiEntity>}
  </UiEntity>
}

/** Boss bar across the top while the run's boss is engaged. */
function BossBar({ width, scale: s }: { width: number; scale: number }) {
  const party = myParty()
  if (party?.level === TRIAL_LEVEL.id) return party.state === 'running' ? <TrialTally width={width} scale={s} /> : null
  const state = getWorldRivalState()
  if (!state.visible || state.phase !== 'fighting' || !state.bossAlive || !state.name) return null
  const barWidth = Math.min(420 * s, width * 0.5)
  const ratio = Math.max(0, Math.min(1, state.health / Math.max(1, state.maxHealth)))
  // Under the run clock.
  const top = 58 * s
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: (width - barWidth) / 2, top },
    width: barWidth, height: 44 * s, flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>
    <Label value={state.bossLabel ? `${t(state.name)}  ·  ${t(state.bossLabel)}` : t(state.name)} color={white} font="sans-serif" fontSize={15 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 22 * s, flexShrink: 0, pointerFilter: 'none' }} />
    <UiEntity uiTransform={{ width: '100%', height: 10 * s, padding: s, borderRadius: 3 * s, borderWidth: s, borderColor: line, flexDirection: 'row', flexShrink: 0, pointerFilter: 'none' }} uiBackground={{ color: track }}>
      <UiEntity uiTransform={{ width: `${ratio * 100}%`, height: '100%', flexShrink: 0, pointerFilter: 'none' }} uiBackground={{ color: bossRed }} />
      <UiEntity uiTransform={{ width: `${Math.max(0, ghostRatio(`boss:${state.name}`, ratio) - ratio) * 100}%`, height: '100%', flexShrink: 0, pointerFilter: 'none' }} uiBackground={{ color: ghostWhite }} />
    </UiEntity>
  </UiEntity>
}

/** The Trial has no bar to empty: under the clock, the damage dealt so far, or the way in before the first step. */
function TrialTally({ width, scale: s }: { width: number; scale: number }) {
  const run = trialRun()
  const boxWidth = Math.min(420 * s, width * 0.6)
  const dealt = run?.begun ? countUp('trial', run.dealt) : 0
  const swell = run?.begun ? punch('trial', run.dealt) : 0
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: (width - boxWidth) / 2, top: 58 * s },
    width: boxWidth, flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>
    {run?.begun
      ? <Label value={`${dealt.toLocaleString('en-US')}`} color={swell > 0.05 ? white : gold} font="serif" fontSize={34 * s * (1 + 0.18 * swell)} textAlign="middle-center" textWrap="nowrap"
        uiTransform={{ width: '100%', height: 40 * s, flexShrink: 0, pointerFilter: 'none' }} />
      : <Label value={t('Step into the barrow to begin')} color={gold} font="serif" fontSize={20 * s} textAlign="middle-center" textWrap="nowrap"
        uiTransform={{ width: '100%', height: 40 * s, flexShrink: 0, pointerFilter: 'none' }} />}
    <Label value={run?.begun ? (run.scored ? t('DAMAGE') : t('DAMAGE · UNSCORED')) : t('THE KRAMPUS TRIAL')} color={muted} font="sans-serif" fontSize={11 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 16 * s, flexShrink: 0, pointerFilter: 'none' }} />
  </UiEntity>
}

/** The Trial's verdict: the damage, where it stands on the champion's board this week, and the hero's best. */
function TrialResult({ width, height, scale: s }: { width: number; height: number; scale: number }) {
  const run = trialRun()
  const wait = resultsWait()
  const cardWidth = Math.min(620 * s, width * 0.9)
  const total = run?.over ? run.dealt : 0
  const dealt = countUp('trial-result', total, 4)
  const standing = !run?.over ? t('Counting...')
    : !run.scored ? t('Unscored run')
      : run.place > 0 ? t('#{n} on your class board this week', { n: run.place }) : t('Not in the top ten this week')
  const best = run?.over && run.scored ? (run.best <= total ? t('Your best this week') : t('Your best this week: {n}', { n: run.best.toLocaleString('en-US') })) : ''
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: (width - cardWidth) / 2, top: height * 0.1 },
    width: cardWidth, padding: { top: 22 * s, bottom: 20 * s, left: 24 * s, right: 24 * s }, borderRadius: 12 * s, borderWidth: 1.5 * s, borderColor: gold,
    flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }} uiBackground={{ color: panel }}>
    <Label value={t('TRIAL OVER')} font="serif" color={gold} fontSize={36 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 46 * s, flexShrink: 0, pointerFilter: 'none' }} />
    <Label value={dealt.toLocaleString('en-US')} font="serif" color={white} fontSize={56 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 70 * s, margin: { top: 6 * s }, flexShrink: 0, pointerFilter: 'none' }} />
    <Label value={t('DAMAGE')} color={muted} font="sans-serif" fontSize={12 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 18 * s, flexShrink: 0, pointerFilter: 'none' }} />
    <Label value={standing} color={run?.over && run.place > 0 ? gold : white} font="sans-serif" fontSize={16 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 26 * s, margin: { top: 12 * s }, flexShrink: 0, pointerFilter: 'none' }} />
    <Label value={best} color={muted} font="sans-serif" fontSize={13 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 20 * s, flexShrink: 0, pointerFilter: 'none' }} />
    <Label value={t('Returning to the Hall in {time}.', { time: formatTime(wait) })}
      color={muted} font="sans-serif" fontSize={14 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 24 * s, margin: { top: 14 * s }, flexShrink: 0, pointerFilter: 'none' }} />
    <MenuAction id="results-leave" text={t('Leave now')} onClick={leaveParty}
      width={150} height={38} scale={s} fontSize={14} />
  </UiEntity>
}

function TextAction({ id, text, onClick, scale: s, width = 82 }: {
  id: string; text: string; onClick: () => void; scale: number; width?: number
}) {
  return <UiEntity uiTransform={{ width: width * s, height: 36 * s, flexShrink: 0,
    justifyContent: 'center', alignItems: 'center', borderRadius: 6 * s, borderWidth: s, borderColor: line, pointerFilter: 'block' }}
    uiBackground={{ color: hovered === id ? hoverPanel : panel }}
    onMouseEnter={() => { hovered = id }} onMouseLeave={() => { if (hovered === id) hovered = '' }}
    onMouseDown={() => { hovered = ''; onClick() }}>
    <Label value={text} color={white} font="sans-serif" fontSize={13 * s} textWrap="nowrap"
      uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }} />
  </UiEntity>
}

function StatusNotice({ width, bottom, scale: s }: { width: number; bottom: number; scale: number }) {
  const player = getPlayerCharacterState()
  const rival = getWorldRivalState()
  let message = ''
  let retry: (() => void) | undefined
  if (player.active && player.loading === 'error') {
    message = t('Could not load your character.')
    retry = retryPlayerCharacter
  } else if (player.active && player.loading !== 'ready') {
    message = t('Preparing your character…')
  } else if (rival.visible && rival.phase === 'error') {
    message = t('Could not load the dungeon enemies.')
    retry = retryWorldRival
  } else if (rival.visible && rival.phase === 'defeat') {
    message = dungeonRescueHint() || t('Recovering in {n}s', { n: Math.ceil(rival.respawnSeconds) })
  } else if (joining()) {
    message = t('Joining the realm…')
  }
  if (!message) message = dungeonRescueHint()
  // Keep rescue instructions visible while a teammate needs help.
  if (!message) return null
  const noticeWidth = Math.min(380 * s, width * 0.65)
  return <UiEntity uiTransform={{ positionType: 'absolute',
    position: { left: Math.max(width * 0.28, (width - noticeWidth) / 2), bottom: bottom + 78 * s },
    width: noticeWidth, height: 52 * s, padding: 8 * s, borderRadius: 8 * s,
    flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }} uiBackground={{ color: panel }}>
    <Label value={message} color={white} font="sans-serif" fontSize={13 * s} textAlign={retry ? 'middle-left' : 'middle-center'} textWrap="nowrap"
      uiTransform={{ width: noticeWidth - (retry ? 102 : 16) * s, height: 36 * s, flexShrink: 0, pointerFilter: 'none' }} />
    {retry && <TextAction id="retry-hud" text={t('Retry')} onClick={retry} scale={s} />}
  </UiEntity>
}

function withAlpha(color: Color4, alpha: number): Color4 {
  return Color4.create(color.r, color.g, color.b, color.a * alpha)
}

/**
 * Weapon pickups, stacked above the action buttons on the right: the icon, the
 * name in its rarity's colour and what it is, or what a duplicate salvaged for.
 * Each card fades out over its last second.
 */
function LootToasts({ right, bottom, scale: s }: { right: number; bottom: number; scale: number }) {
  const toasts = getLootToasts()
  if (!toasts.length) return null
  const cardWidth = 300 * s
  const cardHeight = 54 * s
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { right, bottom: bottom + 60 * s },
    width: cardWidth, flexDirection: 'column-reverse', pointerFilter: 'none' }}>
    {toasts.map((toast, i) => {
      const fade = Math.max(0, Math.min(1, (TOAST_SECONDS - toast.age) / 0.9))
      const rarity = RARITIES[toast.rarity]
      const rarityColor = rarity.color
      const subtitle = toast.salvaged > 0
        ? `${toast.wrongClass ? t('Cut for another class') : t('Already carried')}  ·  ${t('salvaged for {n} coins', { n: toast.salvaged })}`
        : toast.full ? `${t(rarity.label)}  ·  ${t('Bag full · sell extras in your Inventory')}`
        : toast.item.weapon ? `${t(rarity.label)}  ·  ${t(WEAPON_CLASSES[toast.item.weapon.class].label)}  ·  ${t('now in your inventory')}`
        : `${t(rarity.label)}  ·  ${t('{set} set', { set: toast.item.setLabel ?? '' })}  ·  ${armorStatLine(toast.item, RARITIES[toast.rarity].rank, 1, toast.affix ?? 0) || t('now in your wardrobe')}`
      return <UiEntity key={`${toast.item.id}-${i}`} uiTransform={{ width: cardWidth, height: cardHeight, margin: { top: 6 * s },
        padding: 7 * s, borderRadius: 8 * s, borderWidth: s, borderColor: withAlpha(toast.salvaged > 0 ? line : toast.full ? staminaLow : rarityColor, fade * 0.9),
        flexDirection: 'row', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }} uiBackground={{ color: withAlpha(panel, fade) }}>
        <UiEntity uiTransform={{ width: 40 * s, height: 40 * s, borderRadius: 6 * s, flexShrink: 0, pointerFilter: 'none' }}
          uiBackground={{ color: withAlpha(track, fade), textureMode: 'stretch', texture: { src: toast.item.icon } }} />
        <UiEntity uiTransform={{ width: cardWidth - 62 * s, height: 40 * s, margin: { left: 8 * s }, flexDirection: 'column', justifyContent: 'center', pointerFilter: 'none' }}>
          <Label value={gearDisplayName(toast.item, toast.affix ?? 0)} color={withAlpha(toast.salvaged > 0 ? muted : rarityColor, fade)} font="sans-serif" fontSize={13.5 * s}
            textAlign="middle-left" textWrap="nowrap" uiTransform={{ width: '100%', height: 20 * s, flexShrink: 0, pointerFilter: 'none' }} />
          <Label value={subtitle} color={withAlpha(muted, fade)} font="sans-serif" fontSize={11 * s}
            textAlign="middle-left" textWrap="nowrap" uiTransform={{ width: '100%', height: 17 * s, flexShrink: 0, pointerFilter: 'none' }} />
        </UiEntity>
      </UiEntity>
    })}
  </UiEntity>
}

/** Card geometry for the rewards screen (unscaled). */
const CARD = { w: 150, h: 214, icon: 108, gap: 14 }
/** The first card turns over this long after the screen comes up; each next one this much later. */
const REVEAL_FIRST = 0.7
const REVEAL_EVERY = 0.55
let revealKey = ''
let revealStart = 0
let revealedShown = 0

/**
 * The haul as big cards, Dungeon Quest style: each item found is a face-down
 * card that turns over in turn, its picture framed in its rarity's colour, its
 * name and rarity beneath. Nothing found is one quiet card that says so.
 */
function LootCards({ found, salvaged, width, scale: s, resultKey }: { found: string[]; salvaged: number; width: number; scale: number; resultKey: string }) {
  if (revealKey !== resultKey) {
    revealKey = resultKey
    revealStart = Date.now()
    revealedShown = 0
  }
  const age = (Date.now() - revealStart) / 1000
  // Each find is "item@rank@affix": the copy's own rarity and affix, not whatever the hero has in use.
  const items = found.map((entry) => {
    const [id, rank, affix] = entry.split('@')
    const item = getEquipmentItemOrNull(id)
    return item ? { ...item, rank: Number(rank) || 0, affix: Number(affix) || 0 } : undefined
  }).filter((item) => !!item)
  const perRow = Math.max(1, Math.min(items.length || 1, Math.floor((width + CARD.gap * s) / ((CARD.w + CARD.gap) * s)), 5))
  const shown = items.slice(0, perRow * 2)
  const more = items.length - shown.length
  const revealed = Math.min(shown.length, Math.max(0, Math.floor((age - REVEAL_FIRST) / REVEAL_EVERY) + 1))
  if (revealed > revealedShown) {
    revealedShown = revealed
    fxSound('coin', 0.55)
  }
  const salvageText = salvaged > 0 ? tn(salvaged, '{n} duplicate turned to coin', '{n} duplicates turned to coin') : ''
  const rows: Array<typeof shown> = []
  for (let k = 0; k < shown.length; k += perRow) rows.push(shown.slice(k, k + perRow))
  return <UiEntity uiTransform={{ width, margin: { top: 16 * s }, flexDirection: 'column', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
    <Label value={items.length ? t('YOUR LOOT') : t('NO LOOT THIS TIME')} color={items.length ? gold : muted} font="sans-serif" fontSize={12 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 20 * s, flexShrink: 0, pointerFilter: 'none' }} />
    {items.length === 0 && <UiEntity uiTransform={{ width: CARD.w * s, height: CARD.h * s, margin: { top: 8 * s }, borderRadius: 10 * s, borderWidth: 1.5 * s, borderColor: line,
      justifyContent: 'center', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }} uiBackground={{ color: track }}>
      <Label value={t('Fight on. The Warlord drops the best.')} color={muted} font="sans-serif" fontSize={12 * s} textAlign="middle-center" textWrap="wrap"
        uiTransform={{ width: '84%', height: '60%', pointerFilter: 'none' }} />
    </UiEntity>}
    {rows.map((row, r) => <UiEntity key={`row-${r}`} uiTransform={{ height: CARD.h * s, margin: { top: 8 * s }, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
      {row.map((item, k) => {
        const index = r * perRow + k
        const up = index < revealed
        const rarity = RARITIES[rarityOf(item.id, item.rank)]
        const fresh = up && age - REVEAL_FIRST - index * REVEAL_EVERY < 0.3
        const grow = fresh ? 1.06 : 1
        return <UiEntity key={`${item.id}-${index}`} uiTransform={{ width: CARD.w * s * grow, height: CARD.h * s * grow, margin: { left: (CARD.gap / 2) * s, right: (CARD.gap / 2) * s },
          borderRadius: 10 * s, borderWidth: (up ? 2.5 : 1.5) * s, borderColor: up ? rarity.color : goldDim,
          flexDirection: 'column', alignItems: 'center', justifyContent: up ? 'flex-start' : 'center', padding: { top: up ? 12 * s : 0 }, flexShrink: 0, pointerFilter: 'none' }}
          uiBackground={{ color: up ? Color4.create(rarity.color.r * 0.16, rarity.color.g * 0.16, rarity.color.b * 0.16, 0.96) : track }}>
          {!up && <Label value="?" color={goldDim} font="serif" fontSize={72 * s} textAlign="middle-center" textWrap="nowrap"
            uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }} />}
          {up && <UiEntity uiTransform={{ width: CARD.icon * s, height: CARD.icon * s, borderRadius: 8 * s, flexShrink: 0, pointerFilter: 'none' }}
            uiBackground={{ color: Color4.create(0, 0, 0, 0.35) }}>
            <UiEntity uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }} uiBackground={{ textureMode: 'stretch', texture: { src: item.icon } }} />
          </UiEntity>}
          {up && <Label value={gearDisplayName(item, item.affix)} color={white} font="sans-serif" fontSize={12.5 * s} textAlign="middle-center" textWrap="wrap"
            uiTransform={{ width: '92%', height: 40 * s, margin: { top: 10 * s }, flexShrink: 0, pointerFilter: 'none' }} />}
          {up && <Label value={t(rarity.label).toUpperCase()} color={rarity.color} font="sans-serif" fontSize={11 * s} textAlign="middle-center" textWrap="nowrap"
            uiTransform={{ width: '100%', height: 18 * s, margin: { top: 4 * s }, flexShrink: 0, pointerFilter: 'none' }} />}
        </UiEntity>
      })}
    </UiEntity>)}
    {(more > 0 || salvageText) && <Label value={[more > 0 ? t('+{n} more in your bag', { n: more }) : '', salvageText].filter(Boolean).join('  ·  ')}
      color={muted} font="sans-serif" fontSize={11.5 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 18 * s, margin: { top: 8 * s }, flexShrink: 0, pointerFilter: 'none' }} />}
  </UiEntity>
}

/** One big number with a word under it: the coins and the experience a run paid. */
function Payout({ value, label, color, scale: s }: { value: string; label: string; color: Color4; scale: number }) {
  return <UiEntity uiTransform={{ width: 170 * s, flexDirection: 'column', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
    <Label value={value} color={color} font="serif" fontSize={30 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 36 * s, flexShrink: 0, pointerFilter: 'none' }} />
    <Label value={label} color={muted} font="sans-serif" fontSize={11 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 16 * s, flexShrink: 0, pointerFilter: 'none' }} />
  </UiEntity>
}

/**
 * The run's clock, top centre where dungeon crawlers keep it: the time left
 * (red inside the last minute), or the time taken where there is no limit.
 * The fortress, room and kill tally are not repeated on screen; the results
 * card tells that story at the end.
 */
function RunClock({ width, scale: s }: { width: number; scale: number }) {
  const party = myParty()
  // The Rising has no clock: the gate shuts at ten, the sheet says when.
  if (!party || party.state !== 'running' || inRaid() || party.id === RISING_PARTY) return null
  const level = levelById(party.level)
  const elapsed = party.time + getLobbyState().silence
  // The Trial's clock is its own: it starts on the first step into the barrow (src/gravewatch.ts trialLeft).
  const trial = party.level === TRIAL_LEVEL.id
  const limit = trial ? 1 : level?.seconds ?? 0
  const left = trial ? trialLeft() : limit > 0 ? Math.max(0, limit - elapsed) : 0
  const urgent = limit > 0 && left < (trial ? 30 : 60) && (!trial || !!trialRun()?.begun)
  const clockWidth = 132 * s
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: (width - clockWidth) / 2, top: 12 * s },
    width: clockWidth, height: 38 * s, borderRadius: 8 * s, justifyContent: 'center', alignItems: 'center', pointerFilter: 'none' }}
    uiBackground={{ color: panel }}>
    <Label value={limit > 0 ? formatTime(left) : formatTime(elapsed)} color={urgent ? red : white} font="serif" fontSize={(urgent ? 28 : 24) * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }} />
  </UiEntity>
}

/**
 * The run's rank (src/shared/ranks.ts) under the verdict, and for a ladder
 * dungeon how it stands against the hero's record there: first clear, a new
 * best, or the best to beat.
 */
function RankLine({ result, scale: s }: { result: RunResult; scale: number }) {
  const ladder = result.level >= 0 && result.level < LEVELS.length
  const before = result.before
  const rank = result.rank
  let note = ''
  let improved = false
  if (result.won && ladder) {
    const faster = !before || result.time < before.t
    const higher = !before || rank > before.r
    improved = faster || higher
    if (!before) note = t('First clear')
    else if (faster && higher) note = t('New best time and rank')
    else if (faster) note = t('New best time')
    else if (higher) note = t('New best rank')
    else note = t('Best {time} · {rank}', { time: formatTime(before.t), rank: rankName(before.r) })
  }
  return <UiEntity uiTransform={{ width: '100%', height: 64 * s, margin: { top: 10 * s }, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexShrink: 0, pointerFilter: 'none' }}>
    <Label value={t('RANK')} color={muted} font="serif" fontSize={14 * s} textAlign="middle-right" textWrap="nowrap"
      uiTransform={{ width: 70 * s, height: '100%', margin: { right: 14 * s }, flexShrink: 0, pointerFilter: 'none' }} />
    <RankBadge rank={rank} size={56} scale={s} />
    <Label value={note} color={improved ? rankColor(rank) : muted} font="sans-serif" fontSize={14 * s} textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ width: 220 * s, height: '100%', margin: { left: 14 * s }, flexShrink: 0, pointerFilter: 'none' }} />
  </UiEntity>
}

/**
 * The rewards screen. The party stands in the fortress it just fought through
 * while the cards turn over, then the host returns everyone to the Hall and
 * disbands the completed party.
 */
function ResultProfiles({members,scale:s}:{members:string[];scale:number}){
 return <UiEntity uiTransform={{width:'100%',height:46*s,flexDirection:'row',justifyContent:'center',margin:{top:6*s},flexShrink:0}}>
 {members.map(id=><UiEntity key={id} uiTransform={{width:48*s,height:44*s}}><ProfileLink id={id} size={40*s}/></UiEntity>)} </UiEntity>
}
function ResultsOverlay({ width, height, scale: s }: { width: number; height: number; scale: number }) {
  const party = myParty()
  const result = getLobbyState().result
  if (myPhase() === HUB || !party || party.state !== 'done' || !result) return null
  if (result.level === TRIAL_LEVEL.id) return <TrialResult width={width} height={height} scale={s} />
  const level = levelById(result.level)
  const diff = DIFFICULTIES[result.diff]
  const wait = resultsWait()
  const cardWidth = Math.min(860 * s, width * 0.9)
  const outOfTime = !result.won && (level?.seconds ?? 0) > 0 && result.time >= (level?.seconds ?? 0)
  const title = result.won ? (questSummary() ? t('CHAPTER COMPLETE') : t('DUNGEON CLEARED')) : outOfTime ? t('OUT OF TIME') : t('THE PARTY HAS FALLEN')
  const resultKey = `${party.id}:${party.run}:${result.won ? 'w' : 'l'}:${result.time.toFixed(0)}`
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: (width - cardWidth) / 2, top: height * 0.06 },
    width: cardWidth, padding: { top: 22 * s, bottom: 20 * s, left: 24 * s, right: 24 * s }, borderRadius: 12 * s, borderWidth: 1.5 * s, borderColor: result.won ? gold : line,
    flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }} uiBackground={{ color: panel }}>
    <Label value={title} font="serif" color={result.won ? gold : red} fontSize={36 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 46 * s, flexShrink: 0, pointerFilter: 'none' }} />
    <Label value={`${level?.name ?? ''}  ·  ${t(diff?.name ?? '')}  ·  ${formatTime(result.time)}  ·  ${t('Slain {n} / {total}', { n: result.slain, total: result.total })}`}
      color={muted} font="sans-serif" fontSize={13 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 22 * s, margin: { top: 2 * s }, flexShrink: 0, pointerFilter: 'none' }} />
    <RankLine result={result} scale={s} />
    <ResultProfiles members={party.members} scale={s}/>
    {result.won && <QuestResult scale={s} />}
    {result.won && LEVELS.some(l => l.id === result.level && !l.hidden) && <ClearResultPlacement level={result.level} diff={result.diff} run={party.id + ':' + party.run} scale={s} />}
    <LootCards found={result.found} salvaged={result.salvaged} width={cardWidth - 48 * s} scale={s} resultKey={resultKey} />
    <UiEntity uiTransform={{ width: '100%', margin: { top: 16 * s }, flexDirection: 'row', justifyContent: 'center', flexShrink: 0, pointerFilter: 'none' }}>
      <Payout value={`+${Math.max(0, result.coins)}`} label={t('coins')} color={gold} scale={s} />
      <Payout value={`+${localXp().runGain}`} label={t('experience')} color={cyanBright} scale={s} />
      {emberPayout() > 0 && <Payout value={`+${emberPayout()}`} label={t('snowflakes')} color={Color4.create(0.82, 0.94, 1, 1)} scale={s} />}
    </UiEntity>
    <Label value={t('Returning to the Hall in {time}.', { time: formatTime(wait) })}
      color={muted} font="sans-serif" fontSize={14 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 24 * s, margin: { top: 14 * s }, flexShrink: 0, pointerFilter: 'none' }} />
    <MenuAction id="results-leave" text={t('Leave now')} onClick={leaveParty}
      width={150} height={38} scale={s} fontSize={14} />
  </UiEntity>
}

/**
 * In the hall: where the party stands, and whoever is about to go. The way to
 * the dungeons is the HUD's Play button; the hall itself is just a place to be.
 */
function HubPrompt({ width, bottom, scale: s }: { width: number; bottom: number; scale: number }) {
  if (myPhase() !== HUB || getLobbyState().open) return null
  const talk = getTalkState()
  if (talk.open) return <TalkPanel width={width} bottom={bottom} scale={s} open={talk.open} />
  const party = myParty()
  // Someone in the hall is about to go (doors counting down): the offer to step in follows you around the hall.
  const going = party ? undefined : openParties().find((p) => p.members.length < MAX_PARTY && doorsWait(p) > 0)
  if (!party && !going) return null
  if (!party && atPitGate()) return null
  const wait = party ? doorsWait(party) : going ? doorsWait(going) : 0
  const caption = party
    ? `${partyTitle(party)}  ·  ${party.members.length}/${MAX_PARTY}  ·  ${levelById(party.level).name}${wait > 0 ? `  ·  ${t('Doors close in {n}s', { n: Math.ceil(wait) })}` : ''}`
    : `${t('{name} is going to {level}', { name: heroLabel(going!.leader), level: levelById(going!.level).name })}${wait > 0 ? `  ·  ${t('Doors close in {n}s', { n: Math.ceil(wait) })}` : ''}`
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: (width - 460 * s) / 2, bottom },
    width: 460 * s, flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>
    <Label value={caption} color={gold} font="sans-serif" fontSize={12 * s} textWrap="nowrap"
      uiTransform={{ width: '100%', height: 24 * s, margin: { bottom: 6 * s }, pointerFilter: 'none' }} />
    <UiEntity uiTransform={{ flexDirection: 'row', justifyContent: 'center', pointerFilter: 'none' }}>
      {going && <MenuAction id="join-going" text={t('Join {name}', { name: heroLabel(going.leader) })} onClick={() => joinParty(going.id)} width={200} height={34} scale={s} fontSize={13} primary />}
      {party && <TextAction id="open-lobby" text={t('Party')} onClick={() => openLobby()} scale={s} width={200} />}
    </UiEntity>
  </UiEntity>
}

/** A word with one of the hall's folk: their title, the line they are on, and the way on or out. */
function TalkPanel({ width, bottom, scale: s, open }: { width: number; bottom: number; scale: number; open: TalkOpen }) {
  const panelWidth = Math.min(600 * s, width * 0.72)
  const last = open.index + 1 >= open.lines.length
  const action = last ? open.action : undefined
  const offer = open.offer
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: (width - panelWidth) / 2, bottom },
    width: panelWidth, flexDirection: 'column', alignItems: 'center', padding: { top: 10 * s, bottom: 10 * s, left: 16 * s, right: 16 * s },
    borderRadius: 8 * s, borderWidth: s, borderColor: line, pointerFilter: 'block' }} uiBackground={{ color: panel }}>
    <Label value={t(open.title)} color={gold} font="serif" fontSize={15 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 20 * s, pointerFilter: 'none' }} />
    <Label value={open.lines[open.index] ?? ''} color={white} font="sans-serif" fontSize={13 * s} textAlign="middle-center" textWrap="wrap"
      uiTransform={{ width: '100%', height: 66 * s, margin: { top: 4 * s, bottom: 8 * s }, pointerFilter: 'none' }} />
    <UiEntity uiTransform={{ flexDirection: 'row', justifyContent: 'center', pointerFilter: 'none' }}>
      {offer && <UiEntity uiTransform={{ margin: { right: 8 * s }, pointerFilter: 'none' }}>
        <MenuAction id="talk-offer" text={offer.label} onClick={offer.run} width={180} height={34} scale={s} fontSize={13} primary />
      </UiEntity>}
      {action && <UiEntity uiTransform={{ margin: { right: 8 * s }, pointerFilter: 'none' }}>
        <MenuAction id="talk-action" text={action.label} onClick={action.run} width={220} height={34} scale={s} fontSize={13} primary={!offer} />
      </UiEntity>}
      <TextAction id="talk-next" text={last ? t('Farewell') : `${t('Go on')}  (${open.index + 1}/${open.lines.length})`} onClick={nextLine} scale={s} width={150} />
      {!last && <UiEntity uiTransform={{ margin: { left: 8 * s }, pointerFilter: 'none' }}>
        <TextAction id="talk-leave" text={t('Enough')} onClick={closeTalk} scale={s} width={100} />
      </UiEntity>}
    </UiEntity>
  </UiEntity>
}

/** Someone in a chapter of the Long Night is being heard out as a scene: who is speaking and their line, over the lower bar. */
function SceneSubtitle({ width, bottom, scale: s, open }: { width: number; bottom: number; scale: number; open: TalkOpen }) {
  const boxWidth = Math.min(860 * s, width * 0.84)
  const last = open.index + 1 >= open.lines.length
  const turn = last && open.action ? open.action.label : `${t('Go on')}  (${open.index + 1}/${open.lines.length})`
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: (width - boxWidth) / 2, bottom }, width: boxWidth,
    flexDirection: 'column', alignItems: 'center', padding: { top: 8 * s, bottom: 8 * s, left: 18 * s, right: 18 * s }, borderRadius: 8 * s, pointerFilter: 'none' }}
    uiBackground={{ color: Color4.create(0, 0, 0, 0.55) }}>
    <Label value={t(open.title)} color={gold} font="serif" fontSize={17 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 24 * s, pointerFilter: 'none' }} />
    <Label value={open.lines[open.index] ?? ''} color={white} font="sans-serif" fontSize={16 * s} textAlign="middle-center" textWrap="wrap"
      uiTransform={{ width: '100%', height: 70 * s, margin: { top: 2 * s }, pointerFilter: 'none' }} />
    <Label value={`${t('E, click or tap')}:  ${turn}`} color={muted} font="sans-serif" fontSize={11 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 18 * s, pointerFilter: 'none' }} />
  </UiEntity>
}

/** The Long Night in a chapter's dungeon: what the chapter asks, ticked off as it is done; the one off the trail is a bonus. */
function QuestObjectives({ top, scale: s }: { top: number; scale: number }) {
  const rival = getWorldRivalState()
  const quest = questObjectives(rival.total > 0 && !rival.bossAlive)
  if (!quest) return null
  const done = Color4.create(0.45, 0.9, 0.55, 1)
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 14 * s, top }, width: 280 * s, flexDirection: 'column',
    padding: { top: 6 * s, bottom: 8 * s, left: 10 * s, right: 10 * s }, borderRadius: 8 * s, borderWidth: s, borderColor: line, pointerFilter: 'none' }}
    uiBackground={{ color: panel }}>
    <Label value={t('THE LONG NIGHT')} color={gold} font="serif" fontSize={12 * s} textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 18 * s, pointerFilter: 'none' }} />
    <Label value={quest.title} color={white} font="serif" fontSize={13 * s} textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 20 * s, margin: { bottom: 4 * s }, pointerFilter: 'none' }} />
    {quest.items.map((item, i) => <UiEntity key={`quest-objective-${i}`} uiTransform={{ width: '100%', height: 34 * s, flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
      <UiEntity uiTransform={{ width: 11 * s, height: 11 * s, flexShrink: 0, margin: { right: 8 * s }, borderRadius: 2 * s, borderWidth: s, borderColor: item.done ? done : item.bonus ? gold : muted, pointerFilter: 'none' }}
        uiBackground={{ color: item.done ? done : Color4.create(0, 0, 0, 0) }} />
      <Label value={item.bonus ? `${t('Bonus')}: ${item.text}` : item.text} color={item.done ? done : item.bonus ? gold : white} font="sans-serif" fontSize={12 * s} textAlign="middle-left" textWrap="wrap"
        uiTransform={{ width: 240 * s, height: 32 * s, pointerFilter: 'none' }} />
    </UiEntity>)}
    <Label value={quest.reward} color={muted} font="sans-serif" fontSize={11 * s} textAlign="middle-left" textWrap="wrap"
      uiTransform={{ width: '100%', height: 30 * s, margin: { top: 4 * s }, pointerFilter: 'none' }} />
  </UiEntity>
}

/** The Long Night: a deed done, a new objective or an ambush, called out across the top of the screen for a few seconds (src/longNight.ts). */
function QuestBanner({ width, top, scale: s }: { width: number; top: number; scale: number }) {
  const banner = questBanner()
  if (!banner || banner.alpha <= 0) return null
  const boxWidth = Math.min(620 * s, width * 0.8)
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: (width - boxWidth) / 2, top }, width: boxWidth, flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>
    <Label value={banner.kicker} color={Color4.create(gold.r, gold.g, gold.b, banner.alpha)} font="serif" fontSize={15 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 22 * s, pointerFilter: 'none' }} />
    <UiEntity uiTransform={{ width: 220 * s, height: Math.max(1, 1.5 * s), margin: { top: 2 * s, bottom: 2 * s }, pointerFilter: 'none' }} uiBackground={{ color: Color4.create(gold.r, gold.g, gold.b, 0.6 * banner.alpha) }} />
    <Label value={banner.text} color={Color4.create(white.r, white.g, white.b, banner.alpha)} font="serif" fontSize={26 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 36 * s, pointerFilter: 'none' }} />
  </UiEntity>
}

/** On the results screen after a chapter of the Long Night is won: what was asked and what was done, and what it paid. */
function QuestResult({ scale: s }: { scale: number }) {
  const quest = questSummary()
  if (!quest) return null
  const done = Color4.create(0.45, 0.9, 0.55, 1)
  return <UiEntity uiTransform={{ width: 440 * s, margin: { top: 10 * s }, padding: { top: 8 * s, bottom: 8 * s, left: 14 * s, right: 14 * s }, flexDirection: 'column', flexShrink: 0,
    borderRadius: 8 * s, borderWidth: s, borderColor: line, pointerFilter: 'none' }}>
    <Label value={quest.title} color={gold} font="serif" fontSize={16 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 24 * s, margin: { bottom: 4 * s }, pointerFilter: 'none' }} />
    {quest.items.map((item, i) => <UiEntity key={`quest-result-${i}`} uiTransform={{ width: '100%', height: 22 * s, flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
      <UiEntity uiTransform={{ width: 11 * s, height: 11 * s, flexShrink: 0, margin: { right: 8 * s }, borderRadius: 2 * s, borderWidth: s, borderColor: item.done ? done : muted, pointerFilter: 'none' }}
        uiBackground={{ color: item.done ? done : Color4.create(0, 0, 0, 0) }} />
      <Label value={item.bonus ? `${t('Bonus')}: ${item.text}` : item.text} color={item.done ? done : muted} font="sans-serif" fontSize={12 * s} textAlign="middle-left" textWrap="nowrap"
        uiTransform={{ width: 390 * s, height: '100%', pointerFilter: 'none' }} />
    </UiEntity>)}
    <Label value={quest.own ? quest.reward : t('Not your chapter: no chapter reward this time')} color={quest.own ? gold : muted} font="sans-serif" fontSize={12 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 22 * s, margin: { top: 4 * s }, pointerFilter: 'none' }} />
  </UiEntity>
}

/** The Long Night in the hall: its name, and what the hero is to do next (src/longNight.ts). */
function QuestTracker({ top, scale: s }: { top: number; scale: number }) {
  if (myPhase() !== HUB) return <QuestObjectives top={top} scale={s} />
  if (getLobbyState().open) return null
  const goal = questGoal()
  if (!goal) return null
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 14 * s, top }, width: 270 * s, flexDirection: 'column',
    padding: { top: 6 * s, bottom: 8 * s, left: 10 * s, right: 10 * s }, borderRadius: 8 * s, borderWidth: s, borderColor: line, pointerFilter: 'none' }}
    uiBackground={{ color: panel }}>
    <Label value={t('THE LONG NIGHT')} color={gold} font="serif" fontSize={12 * s} textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 18 * s, pointerFilter: 'none' }} />
    <Label value={goal} color={white} font="sans-serif" fontSize={12 * s} textAlign="top-left" textWrap="wrap"
      uiTransform={{ width: '100%', height: 36 * s, pointerFilter: 'none' }} />
  </UiEntity>
}

/** A line over the hall for a few seconds: the welcome, or what the last run changed. */
function HubNotice({ width, top, scale: s }: { width: number; top: number; scale: number }) {
  const { notice, noticeFor, open } = getLobbyState()
  if (!notice || open || myPhase() !== HUB) return null
  const alpha = Math.min(1, noticeFor / 0.6)
  const noticeWidth = Math.min(720 * s, width * 0.8)
  const welcome = notice === t('Welcome to the Hall of Antrom. Press Play to head for the fortresses.')
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: (width - noticeWidth) / 2, top },
    width: noticeWidth, height: (welcome ? 88 : 40) * s, borderRadius: 8 * s, flexDirection: 'column',
    alignItems: 'center', justifyContent: 'center', pointerFilter: 'none' }}
    uiBackground={{ color: Color4.create(panel.r, panel.g, panel.b, panel.a * alpha) }}>
    {welcome
      ? <UiEntity uiTransform={{ width: '100%', height: 68 * s, flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>
        <Label value={t('WELCOME TO THE HALL OF ANTROM')} color={Color4.create(white.r, white.g, white.b, alpha)}
          font="serif" fontSize={18 * s} textAlign="middle-center" textWrap="nowrap"
          uiTransform={{ width: '100%', height: 28 * s, pointerFilter: 'none' }} />
        <Label value={t('PRESS PLAY TO BEGIN')} color={Color4.create(gold.r, gold.g, gold.b, alpha)}
          font="sans-serif" fontSize={30 * s} textAlign="middle-center" textWrap="nowrap"
          uiTransform={{ width: '100%', height: 40 * s, pointerFilter: 'none' }} />
      </UiEntity>
      : <Label value={notice} color={Color4.create(gold.r, gold.g, gold.b, alpha)} font="sans-serif" fontSize={13 * s} textAlign="middle-center" textWrap="nowrap"
        uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }} />}
  </UiEntity>
}

/**
 * The training yard's tally, top centre while the player is working a dummy:
 * the last blow, the string so far and its pace, and the best blow yet.
 */
function TrainingTally({ width, top, scale: s }: { width: number; top: number; scale: number }) {
  if (myPhase() !== HUB || getLobbyState().open || !trainingActive()) return null
  const tally = trainingTally()
  // Fade in on the first blow, out over the last second and a half.
  const alpha = Math.min(1, (6 - tally.since) / 1.5)
  const boxWidth = Math.min(560 * s, width * 0.7)
  const dim = Color4.create(muted.r, muted.g, muted.b, alpha)
  const bright = Color4.create(white.r, white.g, white.b, alpha)
  const cell = (label: string, value: string, colour = bright) => <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'center', width: boxWidth / 4, pointerFilter: 'none' }}>
    <Label value={value} color={colour} font="sans-serif" fontSize={22 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 28 * s, pointerFilter: 'none' }} />
    <Label value={label} color={dim} font="sans-serif" fontSize={10 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 14 * s, pointerFilter: 'none' }} />
  </UiEntity>
  return <UiEntity key="level-up-notice" uiTransform={{ positionType: 'absolute', position: { left: (width - boxWidth) / 2, top },
    width: boxWidth, flexDirection: 'column', alignItems: 'center', padding: { top: 6 * s, bottom: 8 * s }, borderRadius: 8 * s, pointerFilter: 'none' }}
    uiBackground={{ color: Color4.create(panel.r, panel.g, panel.b, panel.a * alpha) }}>
    <Label value={t('TRAINING YARD')} color={Color4.create(gold.r, gold.g, gold.b, alpha)} font="sans-serif" fontSize={10 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 14 * s, margin: { bottom: 2 * s }, pointerFilter: 'none' }} />
    <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', pointerFilter: 'none' }}>
      {cell(t('LAST BLOW'), `${tally.last}`, Color4.create(gold.r, gold.g, gold.b, alpha))}
      {cell(tn(tally.hits, '{n} BLOW', '{n} BLOWS'), `${tally.total}`)}
      {cell(t('PER SECOND'), tally.perSecond > 0 ? tally.perSecond.toFixed(1) : '—')}
      {cell(t('BEST BLOW'), `${tally.best}`)}
    </UiEntity>
  </UiEntity>
}

/** "LEVEL 7": the local hero climbed; what the level brings, then it fades. */
function LevelUpNotice({ width, top, scale: s }: { width: number; top: number; scale: number }) {
  const x = localXp()
  if (!x.levelUp || getLobbyState().open) return null
  const alpha = Math.min(1, x.levelUpFor / 0.4, Math.max(0, (6 - x.levelUpFor) / 1.2))
  const boxWidth = Math.min(540 * s, width * 0.75)
  const cid = getEquippedCharacter().id
  const line = bonusLinesText(cid).join('   ·   ')
  // A skill this level opened: the bar's new key.
  const opened = skillsUnlockedBetween(heroClassOf(cid).id, x.levelUp - 1, x.levelUp)
  return <UiEntity key="level-up-notice" uiTransform={{ positionType: 'absolute', position: { left: (width - boxWidth) / 2, top },
    width: boxWidth, flexDirection: 'column', alignItems: 'center', padding: { top: 8 * s, bottom: 10 * s }, borderRadius: 8 * s, pointerFilter: 'none' }}
    uiBackground={{ color: Color4.create(panel.r, panel.g, panel.b, panel.a * alpha) }}>
    <Label value={`${t('LEVEL {n}', { n: x.levelUp })}${x.levelUp >= MAX_LEVEL ? `  ·  ${t('THE SUMMIT')}` : ''}`} color={Color4.create(gold.r, gold.g, gold.b, alpha)} font="serif" fontSize={26 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 32 * s, pointerFilter: 'none' }} />
    <Label value={`${getEquippedCharacter().name}  ·  ${line}`} color={Color4.create(white.r, white.g, white.b, alpha)} font="sans-serif" fontSize={11 * s} textAlign="middle-center" textWrap="wrap"
      uiTransform={{ width: '92%', height: 42 * s, flexShrink: 0, pointerFilter: 'none' }} />
    <MenuAction id="dismiss-level-up" text="Dismiss" onClick={dismissLevelUp} width={100} height={30} scale={s} fontSize={13}/>
    {opened.map((def) => <Label key={def.id} value={`${t('NEW SKILL')}  ·  ${t('{skill} on key {key}', { skill: def.name, key: def.slot + 1 })}  ·  ${t(def.blurb)}`}
      color={Color4.create(gold.r, gold.g, gold.b, alpha)} font="sans-serif" fontSize={12 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 18 * s, margin: { top: 4 * s }, pointerFilter: 'none' }} />)}
  </UiEntity>
}

function GravecallerReveal({ width, height, scale: s }: { width: number; height: number; scale: number }) {
  if (!getLobbyState().gravecallerReveal) return null
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width, height,
    justifyContent: 'center', alignItems: 'center', pointerFilter: 'block' }}
    uiBackground={{ color: Color4.create(0.01, 0.015, 0.025, 0.86) }}>
    <UiEntity uiTransform={{ width: Math.min(580 * s, width * 0.82), padding: { top: 34 * s, bottom: 30 * s, left: 34 * s, right: 34 * s },
      flexDirection: 'column', alignItems: 'center', borderRadius: 10 * s, borderWidth: 2 * s,
      borderColor: Color4.create(0.2, 0.88, 0.82, 1), pointerFilter: 'block' }}
      uiBackground={{ color: Color4.create(0.025, 0.035, 0.07, 0.98) }}>
      <Label value={t('THE CRYPT HAS ANSWERED')} color={Color4.create(0.2, 0.88, 0.82, 1)} font="serif"
        fontSize={16 * s} textAlign="middle-center" textWrap="nowrap"
        uiTransform={{ width: '100%', height: 24 * s, pointerFilter: 'none' }} />
      <Label value={t('Gravecaller Unlocked')} color={white} font="serif" fontSize={36 * s}
        textAlign="middle-center" textWrap="nowrap"
        uiTransform={{ width: '100%', height: 50 * s, margin: { top: 8 * s }, pointerFilter: 'none' }} />
      <Label value={t('Wield the scythe. Raise the fallen. Become the Demon.')} color={muted}
        font="sans-serif" fontSize={14 * s} textAlign="middle-center" textWrap="wrap"
        uiTransform={{ width: '100%', height: 42 * s, margin: { top: 8 * s, bottom: 20 * s }, pointerFilter: 'none' }} />
      <MenuAction id="gravecaller-reveal-close" text={t('View Gravecaller')}
        onClick={() => { dismissGravecallerReveal(); acknowledgeGravecaller(); openInventory() }}
        width={190} height={44} scale={s} fontSize={15} primary />
    </UiEntity>
  </UiEntity>
}

/** Heroes below this level are not shown the stars card: the pit's coin levels come first. */
const STARS_INTRO_LEVEL = 10
const STARS_INTRO_STEPS = [
  'Forge a Legendary weapon or armor piece to level 10 at the Upgrade pit.',
  'Win Tomes from the bosses of Nightmare and Impossible dungeons, or buy them with snowflakes in Yuletide Slayer.',
  'Offer the piece to the pit again: Tomes earn up to 5 stars, each with bigger stats and new specials. 10 Mythic Tomes then make it Mythic.'
]

/** Once per hero, in the hall: what stars and Mythic gear are and how to get them (the pit, src/upgrades.ts). */
function StarsIntro({ width, height, scale: s }: { width: number; height: number; scale: number }) {
  if (getSettings().starsIntroSeen || localXp().level < STARS_INTRO_LEVEL) return null
  const tome = (src: string) => <UiEntity uiTransform={{ width: 76 * s, height: 76 * s, margin: { left: 6 * s, right: 6 * s }, borderRadius: 6 * s, borderWidth: s, borderColor: gold, flexShrink: 0, pointerFilter: 'none' }}
    uiBackground={{ textureMode: 'stretch', texture: { src }, color: Color4.White() }} />
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width, height,
    justifyContent: 'center', alignItems: 'center', pointerFilter: 'block' }}
    uiBackground={{ color: Color4.create(0.01, 0.015, 0.025, 0.86) }}>
    <UiEntity uiTransform={{ width: Math.min(620 * s, width * 0.86), padding: { top: 30 * s, bottom: 28 * s, left: 34 * s, right: 34 * s },
      flexDirection: 'column', alignItems: 'center', borderRadius: 10 * s, borderWidth: 2 * s, borderColor: gold, pointerFilter: 'block' }}
      uiBackground={{ color: Color4.create(0.025, 0.035, 0.07, 0.98) }}>
      <Label value={t('NEW')} color={gold} font="serif" fontSize={16 * s} textAlign="middle-center" textWrap="nowrap"
        uiTransform={{ width: '100%', height: 24 * s, pointerFilter: 'none' }} />
      <Label value={t('Stars and Mythic gear')} color={white} font="serif" fontSize={34 * s} textAlign="middle-center" textWrap="nowrap"
        uiTransform={{ width: '100%', height: 48 * s, margin: { top: 4 * s, bottom: 12 * s }, pointerFilter: 'none' }} />
      <UiEntity uiTransform={{ flexDirection: 'row', justifyContent: 'center', margin: { bottom: 14 * s }, flexShrink: 0, pointerFilter: 'none' }}>
        {tome('images/frostwatch/tome.jpg')}
        {tome('images/frostwatch/tome-mythic.jpg')}
      </UiEntity>
      {STARS_INTRO_STEPS.map((step, i) => <UiEntity key={'stars-step-' + i} uiTransform={{ width: '100%', flexDirection: 'row', margin: { bottom: 8 * s }, flexShrink: 0, pointerFilter: 'none' }}>
        <Label value={`${i + 1}`} color={gold} font="serif" fontSize={22 * s} textAlign="top-center" textWrap="nowrap"
          uiTransform={{ width: 30 * s, height: 44 * s, flexShrink: 0, pointerFilter: 'none' }} />
        <Label value={t(step)} color={white} font="sans-serif" fontSize={14 * s} textAlign="top-left" textWrap="wrap"
          uiTransform={{ flexGrow: 1, flexBasis: 0, height: (i === 2 ? 62 : 44) * s, pointerFilter: 'none' }} />
      </UiEntity>)}
      <UiEntity uiTransform={{ height: 10 * s, pointerFilter: 'none' }} />
      <MenuAction id="stars-intro-close" text={t('Got it')} onClick={() => { setStarsIntroSeen(); flushHeroSave() }}
        width={190} height={44} scale={s} fontSize={15} primary />
    </UiEntity>
  </UiEntity>
}

/** One key cap with its word: a dark rounded cap, the key in white, what it does in muted grey beside it. */
function KeyCap({ chip, alpha, scale: s }: { key?: string; chip: HintChip; alpha: number; scale: number }) {
  const capWidth = Math.max(30, 12 + chip.key.length * 9) * s
  return <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', margin: { left: 7 * s, right: 7 * s }, pointerFilter: 'none' }}>
    <UiEntity uiTransform={{ width: capWidth, height: 28 * s, borderRadius: 5 * s, borderWidth: s, borderColor: withAlpha(line, alpha), justifyContent: 'center', alignItems: 'center', pointerFilter: 'none' }}
      uiBackground={{ color: withAlpha(track, alpha) }}>
      <Label value={chip.key} color={withAlpha(white, alpha)} font="sans-serif" fontSize={13 * s} textAlign="middle-center" textWrap="nowrap"
        uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }} />
    </UiEntity>
    <Label value={chip.label} color={withAlpha(muted, alpha)} font="sans-serif" fontSize={12 * s} textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ width: Math.max(36, chip.label.length * 7.5) * s, height: 28 * s, margin: { left: 6 * s }, pointerFilter: 'none' }} />
  </UiEntity>
}

/** Something more pressing is on screen: a status line, a level-up, a hall notice or a verdict. The hint strip waits. */
function busyWithNotices(): boolean {
  const lobby = getLobbyState()
  if (lobby.open || lobby.result) return true
  if (lobby.notice && myPhase() === HUB) return true
  if (localXp().levelUp) return true
  const player = getPlayerCharacterState()
  const rival = getWorldRivalState()
  return (player.active && player.loading !== 'ready') || (rival.visible && (rival.phase === 'error' || rival.phase === 'defeat')) || joining()
}

/** The how-to-play strip (src/hints.ts): key caps and a line, faded in and out, across the top of the screen where the eye is not on the fight. */
function HintStrip({ width, top, scale: s }: { width: number; top: number; scale: number }) {
  const hint = getHint()
  if (!hint || busyWithNotices()) return null
  const alpha = Math.min(1, hint.age / 0.35, Math.max(0, hint.remaining / 0.6))
  const stripWidth = Math.min(640 * s, width * 0.8)
  // The hall's tally and invite toast take the same spot; the strip steps under them.
  const crowded = myPhase() === HUB && (trainingActive() || incomingInvites().length > 0)
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: (width - stripWidth) / 2, top: top + (crowded ? 84 * s : 0) },
    width: stripWidth, flexDirection: 'column', alignItems: 'center', padding: { top: 8 * s, bottom: 8 * s }, borderRadius: 8 * s, pointerFilter: 'none' }}
    uiBackground={{ color: withAlpha(panel, alpha) }}>
    {hint.chips.length > 0 && <UiEntity uiTransform={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', height: 30 * s, pointerFilter: 'none' }}>
      {hint.chips.map((chip) => <KeyCap key={chip.key} chip={chip} alpha={alpha} scale={s} />)}
    </UiEntity>}
    {hint.text !== '' && <Label value={hint.text} color={withAlpha(hint.id === 'downed' ? red : gold, alpha)} font="sans-serif" fontSize={13 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 20 * s, margin: { top: hint.chips.length > 0 ? 4 * s : 0 }, pointerFilter: 'none' }} />}
  </UiEntity>
}

/** The way out of a fight: a door button while a run is on, and a question before it is taken. */
let leaveAsked = false

function LeaveConfirm({ width, height, scale: s }: { width: number; height: number; scale: number }) {
  const party = myParty()
  if (!leaveAsked) return null
  if (!party || party.state !== 'running' || inRaid()) {
    leaveAsked = false
    return null
  }
  const alone = party.members.length <= 1
  const boxWidth = Math.min(440 * s, width * 0.7)
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width, height, justifyContent: 'center', alignItems: 'center', pointerFilter: 'block' }}
    uiBackground={{ color: Color4.create(0.01, 0.02, 0.03, 0.55) }}>
    <UiEntity uiTransform={{ width: boxWidth, flexDirection: 'column', alignItems: 'center', padding: { top: 18 * s, bottom: 16 * s, left: 20 * s, right: 20 * s },
      borderRadius: 8 * s, borderWidth: s, borderColor: gold, pointerFilter: 'block' }} uiBackground={{ color: hoverPanel }}>
      <Label value={t('Leave the fortress?')} color={gold} font="serif" fontSize={24 * s} textAlign="middle-center" textWrap="nowrap"
        uiTransform={{ width: '100%', height: 32 * s, pointerFilter: 'none' }} />
      <Label value={alone ? t('The run ends and you walk back to the hall. Your coins and experience stay with you.') : t('You walk back to the hall; your party fights on without you. Your coins and experience stay with you.')}
        color={white} font="sans-serif" fontSize={12 * s} textAlign="middle-center" textWrap="wrap"
        uiTransform={{ width: '100%', height: 44 * s, margin: { top: 6 * s, bottom: 12 * s }, pointerFilter: 'none' }} />
      <UiEntity uiTransform={{ flexDirection: 'row', justifyContent: 'center', pointerFilter: 'none' }}>
        <MenuAction id="leave-run-yes" text={t('Leave')} onClick={() => { leaveAsked = false; leaveParty() }} width={150} height={40} scale={s} fontSize={14} primary />
        <UiEntity uiTransform={{ width: 10 * s, pointerFilter: 'none' }} />
        <MenuAction id="leave-run-no" text={t('Stay')} onClick={() => { leaveAsked = false }} width={150} height={40} scale={s} fontSize={14} accent="gold" />
      </UiEntity>
    </UiEntity>
  </UiEntity>
}

export function WorldHudUi() {
  const { width, height, scale: s, right, bottom, vitalsTop, reserved } = hudLayout()
  // The transition overlay owns the whole screen; never let newly loaded dungeon HUD leak over it.
  if (sceneTransitionActive()) {
    return <UiEntity uiTransform={{ width: 0, height: 0, pointerFilter: 'none' }} />
  }
  // A shot has the screen to itself; one that can be skipped says so in the corner.
  if (pitCinematicPlaying() || cinematicPlaying()) {
    // A story shot plays between black bars, with its title over the lower third.
    const card = cinematicCard()
    const bar = height * 0.11
    return <UiEntity key={`world-hud-${myPhase()}-${myParty()?.state ?? 'hall'}`} uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width, height, pointerFilter: 'none' }}>
      {cinematicLetterbox() && <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width, height: bar, pointerFilter: 'none' }} uiBackground={{ color: Color4.Black() }} />}
      {cinematicLetterbox() && <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, bottom: 0 }, width, height: bar, pointerFilter: 'none' }} uiBackground={{ color: Color4.Black() }} />}
      {cinematicLetterbox() && getTalkState().open && <SceneSubtitle width={width} bottom={bar + 10 * s} scale={s} open={getTalkState().open!} />}
      {card && card.alpha > 0 && <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, bottom: bar + 36 * s }, width, height: 92 * s,
        flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>
        <Label value={card.kicker} color={Color4.create(gold.r, gold.g, gold.b, card.alpha)} font="serif" fontSize={15 * s} textAlign="middle-center" textWrap="nowrap"
          uiTransform={{ width: '100%', height: 24 * s, pointerFilter: 'none' }} />
        <Label value={card.title} color={Color4.create(white.r, white.g, white.b, card.alpha)} font="serif" fontSize={44 * s} textAlign="middle-center" textWrap="nowrap"
          uiTransform={{ width: '100%', height: 62 * s, pointerFilter: 'none' }} />
      </UiEntity>}
      {cinematicLine() && <UiEntity uiTransform={{ positionType: 'absolute', position: { left: width * 0.1, bottom: 0 }, width: width * 0.8, height: bar,
        flexDirection: 'column', alignItems: 'center', justifyContent: 'center', pointerFilter: 'none' }}>
        {cinematicLine()!.who !== '' && <Label value={t(cinematicLine()!.who)} color={gold} font="serif" fontSize={15 * s} textAlign="middle-center" textWrap="nowrap"
          uiTransform={{ width: '100%', height: 22 * s, pointerFilter: 'none' }} />}
        <Label value={cinematicLine()!.text} color={white} font="sans-serif" fontSize={17 * s} textAlign="middle-center" textWrap="wrap"
          uiTransform={{ width: '100%', height: 48 * s, pointerFilter: 'none' }} />
      </UiEntity>}
      {cinematicSkippable() && <Label value={t('Press E, click or tap to skip')} color={Color4.create(0.85, 0.85, 0.9, 0.75)} font="sans-serif" fontSize={11 * s} textAlign="middle-right" textWrap="nowrap"
        uiTransform={{ positionType: 'absolute', position: { right: 18 * s, bottom: 14 * s }, width: 320 * s, height: 20 * s }} />}
    </UiEntity>
  }
  const created = getPickerState().hasCreatedCharacter
  const player = getPlayerCharacterState()
  const ready = created && player.active && player.loading === 'ready'
  const inHub = myPhase() === HUB && !getLobbyState().open
  // A phone in a fortress keeps the top right clear: no minimap, no vitals card, no door. The fight has the screen.
  const bareRun = uiViewport().mobile && inRun()
  const canLeave = ready && inRun() && !inRaid() && !bareRun
  const vitalsScale = cardScale(width, s, myPhase() === HUB)
  const minimapTop = Math.max(8 * s, reserved.top + 8 * s)
  // The card sits in the top right corner; in a run, under the dungeon minimap.
  const runVitalsTop = inRun() ? Math.max(vitalsTop, minimapTop + dungeonMinimapHeight(s) + 12 * s) : minimapTop
  // The skill bar sits at the foot of the screen; the prompts that used to stand there move up over it.
  const showBar = ready && !getLobbyState().open
  const lift = showBar ? SKILL_BAR_HEIGHT * s + 6 * s : 0
  return <UiEntity key={`world-hud-${myPhase()}-${myParty()?.state ?? 'hall'}`} uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width, height, pointerFilter: 'none' }}>
    {showBar && <SkillBar width={width} bottom={bottom} scale={s} />}
    {ready && !inHub && <MobileCombatUi />}
    {ready && !bareRun && <PlayerVitals right={right} top={runVitalsTop} scale={vitalsScale} />}
    {ready && inRun() && !bareRun && <DungeonMinimap
      right={right}
      top={minimapTop}
      scale={s}
    />}
    {ready && myPhase() !== HUB && <ResultsOverlay width={width} height={height} scale={s} />}
    {ready && <HubPrompt width={width} bottom={bottom + lift} scale={s} />}
    {/* A chapter of the Long Night: its characters are talked to in the dungeon itself. */}
    {ready && myPhase() !== HUB && getTalkState().open && <TalkPanel width={width} bottom={bottom + lift} scale={s} open={getTalkState().open!} />}
    {ready && <HubNotice width={width} top={vitalsTop - 60 * s} scale={s} />}
    {ready && <QuestTracker top={height * 0.3} scale={s} />}
    {ready && <QuestBanner width={width} top={height * 0.16} scale={s} />}
    {ready && <InviteToast width={width} top={vitalsTop} scale={s} />}
    {ready && <TrainingTally width={width} top={vitalsTop - 8 * s} scale={s} />}
    {ready && <LevelUpNotice width={width} top={vitalsTop + 60 * s} scale={s} />}
    {ready && <HintStrip width={width} top={vitalsTop - 8 * s} scale={s} />}
    {ready && <RunClock width={width} scale={s} />}
    {ready && <BossBar width={width} scale={s} />}
    {ready && <ColossusBar width={width} scale={s} />}
    {ready && <RaidPrompt width={width} bottom={bottom + lift} scale={s} />}
    {ready && <LootToasts right={right} bottom={inHub ? bottom + (STACK_HEIGHT + (gravewatchAvailable() ? GW_STACK_EXTRA : 0)) * s : bottom} scale={s} />}
    {ready && <GravewatchNotice width={width} top={vitalsTop + 110 * s} scale={s} />}
    {ready && <PvpHud width={width} scale={s} />}
    {ready && <EmberToasts right={right} top={runVitalsTop + 170 * s} scale={s} />}
    {ready && devToolsOn() && <DungeonDevPanel />}
    {created && <StatusNotice width={width} bottom={bottom + lift} scale={s} />}
    {created && devToolsOn() && <Label value={`${netStatus()} | ${netDebugSummary()}`} color={muted} font="sans-serif" fontSize={10 * s} textAlign="bottom-left" textWrap="nowrap"
      uiTransform={{ positionType: 'absolute', position: { left: 12 * s, bottom: 4 * s }, width: width - 140 * s, height: 16 * s, pointerFilter: 'none' }} />}
    {/* The preview's cost line (src/ambience.ts): read it before and after adding anything that lives in a level. */}
    {created && isPreview() && <Label value={ambientProbe()} color={muted} font="sans-serif" fontSize={10 * s} textAlign="bottom-left" textWrap="nowrap"
      uiTransform={{ positionType: 'absolute', position: { left: 12 * s, bottom: 20 * s }, width: width - 140 * s, height: 16 * s, pointerFilter: 'none' }} />}
    {created && showNetLog() && <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 12 * s, top: height * 0.32 }, width: 520 * s,
      flexDirection: 'column', padding: 6 * s, pointerFilter: 'none' }} uiBackground={{ color: Color4.create(0, 0, 0, 0.55) }}>
      {recentLogs().map((line, i) => <Label key={i} value={line} color={white} font="sans-serif" fontSize={9 * s} textAlign="middle-left" textWrap="nowrap"
        uiTransform={{ width: '100%', height: 12 * s, pointerFilter: 'none' }} />)}
    </UiEntity>}
    {/* The hall: Settings, Inventory and Play stacked bottom-right, while the unfolded card does not need the edge. Class and gear are chosen in Inventory. */}
    {created && inHub && (vitalsCollapsed || !ready) && <UiEntity uiTransform={{ positionType: 'absolute', position: { right, bottom },
      width: STACK_WIDTH * s, flexDirection: 'column', alignItems: 'flex-end', pointerFilter: 'none' }}>
      <StackButton id="settings" label={t('Settings')} icon="images/hud/settings.png" scale={s} onClick={openSettings} />
      <UiEntity uiTransform={{ height: 10 * s, pointerFilter: 'none' }} />
      <StackButton id="inventory" label={t('Inventory')} icon="images/hud/inventory.png" scale={s} tone="gold" disabled={!ready}
        onClick={() => { acknowledgeGravecaller(); openInventory() }}
        glow={newGearCount() > 0 || newGearWaiting() || getLobbyState().gravecallerNew} badge={t('NEW')} />
      <UiEntity uiTransform={{ height: 10 * s, pointerFilter: 'none' }} />
      <GravewatchButton scale={s} disabled={!ready} />
      <StackButton id="play" label={myParty() ? t('Party') : t('Play')} scale={s} tone="green" height={66} fontSize={28} disabled={!ready}
        glow={tutorialPlayNudge()} badge={tutorialPlayNudge() ? t('NEXT') : undefined}
        onClick={() => { clearTutorialPlayNudge(); openLobby() }} />
    </UiEntity>}
    {/* A run: one big door above the vitals card's left edge (over the level). Inventory and Settings wait for the hall; nothing else competes with the fight. */}
    {canLeave && <UiEntity uiTransform={{ positionType: 'absolute', position: { right: right + CARD_WIDTH * cardScale(width, s, false) - 64 * s, top: runVitalsTop - 76 * s },
      width: 64 * s, height: 64 * s, pointerFilter: 'none' }}>
      <IconButton id="leave-run" label={t('Leave the fortress')} icon="images/hud/leave.png" scale={s} size={64} tooltip="below" onClick={() => { leaveAsked = true }} />
    </UiEntity>}
    {canLeave && <LeaveConfirm width={width} height={height} scale={s} />}
    {!created && <UiEntity uiTransform={{ positionType: 'absolute', position: { left: (width - 250 * s) / 2, bottom },
      width: 250 * s, flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>
      <Label value={t('Make a character to begin.')} color={muted} font="sans-serif" fontSize={13 * s} textWrap="nowrap"
        uiTransform={{ width: '100%', height: 27 * s, margin: { bottom: 8 * s }, pointerFilter: 'none' }} />
      <TextAction id="create-character" text={t('Create character')} onClick={openPicker} scale={s} width={220} />
    </UiEntity>}
    {ready && <GravecallerReveal width={width} height={height} scale={s} />}
    {ready && inHub && !getLobbyState().gravecallerReveal && <StarsIntro width={width} height={height} scale={s} />}
    {ready && inHub && !getLobbyState().gravecallerReveal && <FeedbackNotice width={width} height={height} scale={s} />}
  </UiEntity>
}
