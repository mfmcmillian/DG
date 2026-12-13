import { heroTagText } from './heroNameTag'
import { getPvpState, togglePvpQueue, startCustomPvp } from './pvp'
// The hall's lobby, behind the HUD's Play button. It asks one question first:
// create a party, or join one. Join lists every party in the hall with its
// doors open. Create is one dungeon, five difficulties (Easy to Impossible), one
// button: Go. It makes a party of one whose doors close in a few seconds; anyone
// in the hall can step in before they do, and the leader can close them at once
// or hold them for friends. Every difficulty past Easy asks for a hero level, the
// way Dungeon Quest does; a locked row says which. With a party the party card shows,
// whichever page was up. Shown over the hub (no camera change); the host's
// `parties` broadcast is what every row here reflects.

import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { sheetLayout, uiViewport, wholeCanvas } from './uiScale'
import { playerDisplayName } from './heroNameTag'
import { isClientSynced, localAddress } from './multiplayer'
import { menuColors, MenuAction as Action, SheetClose, sheetCloseSize } from './menuUi'
import {
  bestClear, comingSoonPick, cycleLobbyPickLevel, doorsWait, getLobbyPick, getLobbyState, goRun, hiddenLevelsShown, holdDoors, isLeader, joinParty, leaveParty, lobbyPages, myParty,
  openParties, PartyInfo, runStartPending, setLobbyPage, setLobbyPickDiff, startRun
} from './party'
import { devToolsOn } from './devAccess'
import { closeLobby, invitePending, invitePlayer } from './party'
import { presence } from './presence'
import { InviteToast } from './inviteUi'
import { questLobbyNote } from './longNight'
import { ARMOR_DROP_REALMS, DIFFICULTIES, difficultyAllowed, FROST_LEVEL, LevelDefinition, levelById, levelUnlocked, MAX_PARTY, previousLevel, RealmId } from './shared/levels'
import { EQUIPMENT_ITEMS } from './equipmentCatalog'
import { rankName } from './shared/ranks'
import { localXp } from './heroXp'
import { tomeDropsAt } from './weapons'
import { getPreloadGroup } from './preload'
import { isRealmPreloaded, preloadCaption, realmGroupId, requestRealmPreload } from './preloadPlan'
import { t, tn } from './i18n'

import { showPlayerProfile, ensureProfile } from './playerProfile'
import { ProfileLink, ProfilePortrait } from './playerProfileUi'
import { ClearLeaderboardPage, openClearLeaderboard } from './clearLeaderboardUi'
let boardOpen = false
function closeLobbySheet() {
  boardOpen = false
  closeLobby()
}
function showClearBoard() {
  const pick = getLobbyPick()
  openClearLeaderboard(pick.level, pick.diff)
  boardOpen = true
}
let requestedRealm = ''

/**
 * The run's door waits on its realm: the kit and the roster for the level the
 * lobby has picked. Picking a realm moves it to the front of the download
 * queue; the button holds (with counts) until it is in.
 */
function realmGate(level: number): { ready: boolean; caption: string } {
  if (comingSoonPick(level)) return { ready: false, caption: t('Coming soon') }
  const style = levelById(level).style
  if (requestedRealm !== style) {
    requestedRealm = style
    requestRealmPreload(style, true)
  }
  return { ready: isRealmPreloaded(style), caption: preloadCaption(getPreloadGroup(realmGroupId(style)), t('Preparing')) }
}

const { white, muted, gold, panel, card, line, goldLine, coral } = menuColors
const veil = Color4.create(0.01, 0.02, 0.03, 0.62)
const sheet = Color4.create(0.025, 0.045, 0.07, 0.97)
/** The Inventory's frame: Play, Create and the party sit where that sheet does, at its size. */
/** The create / party page: the map on the left, five difficulties, eight seats and Go on the right. */
const FRAME = { width: 820, height: 680 }
const FRAME_CHOOSE = { width: 820, height: 612 }
/** The list of parties to step into, and the Arena's placeholder, at their own sizes. */
const FRAME_JOIN = { width: 760, height: 560 }
const FRAME_ARENA = { width: 1040, height: 760 }
/** The two columns of the Create sheet: the fortress, and the ladder with the seats. */
const LEFT = 390
const RIGHT = 330
let hovered = ''

/** In virtual pixels of the UI root (uiScale.ts): the sheet fits the room the screen has, and never grows past its drawn size. */
function layout(frame = FRAME) {
  const { width: screenWidth, height: screenHeight, reserved, mobile } = uiViewport()
  // The Inventory's placement for the sheets that share its frame; Join and the Arena keep their own.
  const inventorySized = frame === FRAME || frame === FRAME_CHOOSE
  const left = inventorySized && !mobile ? Math.max(screenWidth * 0.25, reserved.left) + 24 : 24
  return { ...sheetLayout(frame, { left, right: 24, top: 48, bottom: 24 }, { maxScale: inventorySized ? 1.45 : 1, sidePadding: inventorySized ? 24 : 40 }), screenWidth, screenHeight }
}

export function heroLabel(address: string): string {
  const name = playerDisplayName(address)
  if (name) return name
  if (address === localAddress()) return t('You')
  return address.length > 10 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address || '—'
}

/** "Your party" / "Ada's party". */
export function partyTitle(party: PartyInfo): string {
  return party.leader === localAddress() ? t('Your party') : t("{name}'s party", { name: heroLabel(party.leader) })
}

export function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${s < 10 ? '0' : ''}${s}`
}

function Heading({ title, scale: s }: { title: string; scale: number }) {
  return <Label value={title} color={gold} fontSize={15 * s} textAlign="middle-left" textWrap="nowrap"
    uiTransform={{ width: '100%', height: 24 * s, margin: { bottom: 8 * s }, flexShrink: 0, pointerFilter: 'none' }} />
}

/** Each dungeon's card picture: painted key art of the realm (570 x 400). */
const LEVEL_PICTURES: Record<number, string> = {
  0: 'images/levels/fortress.jpg', 1: 'images/levels/pass.jpg', 2: 'images/levels/bog.jpg', 3: 'images/levels/crypt.jpg',
  4: 'images/levels/skyhold.jpg', 5: 'images/levels/coast.jpg', [FROST_LEVEL.id]: 'images/scene-thumbnail-yuletide-slayer.jpg'
}

/** The ladder is linear: a dungeon opens once the one before it has been cleared; a hidden one only where hiddenLevelsShown. */
export function lobbyLevelOpen(level: number): boolean {
  return hiddenLevelsShown() || (!levelById(level).hidden && levelUnlocked(getLobbyState().progress, level))
}

/** One arrow of the dungeon switcher. */
function LevelArrow({ id, glyph, scale: s, enabled, onClick }: { id: string; glyph: string; scale: number; enabled: boolean; onClick: () => void }) {
  const hover = hovered === id && enabled
  return <UiEntity uiTransform={{ width: 40 * s, height: 40 * s, borderRadius: 4 * s, borderWidth: s, borderColor: hover ? gold : line,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0, opacity: enabled ? 1 : 0.35, pointerFilter: enabled ? 'block' : 'none' }}
    uiBackground={{ color: hover ? card : panel }}
    onMouseEnter={() => { hovered = id }} onMouseLeave={() => { if (hovered === id) hovered = '' }}
    onMouseDown={enabled ? () => { hovered = ''; onClick() } : undefined}>
    <Label value={glyph} color={enabled ? white : muted} fontSize={24 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }} />
  </UiEntity>
}

/**
 * The picked dungeon: its picture, then its name between the arrows that step along
 * the ladder. A locked one says what to clear first; one with no map yet says so.
 */
function MapCard({ scale: s, canPick }: { scale: number; canPick: boolean }) {
  const page = getLobbyPick().level
  const soon = comingSoonPick(page)
  const level = soon ? undefined : levelById(page)
  const open = !!level && lobbyLevelOpen(level.id)
  const before = level ? previousLevel(level.id) : undefined
  const picture = { w: LEFT, h: Math.round(LEFT * 400 / 570) }
  const many = lobbyPages().length > 1 && canPick
  // The Long Night says which chapter a run from here walks.
  const quest = level?.id === FROST_LEVEL.id ? questLobbyNote() : undefined
  const note = quest ? quest.text : soon ? t('The map is still being built.') : !open && before ? t('Clear {name} first', { name: before.name }) : ''
  return <UiEntity uiTransform={{ width: LEFT * s, flexDirection: 'column', flexShrink: 0, pointerFilter: 'none' }}>
    {level
      ? <UiEntity uiTransform={{ width: picture.w * s, height: picture.h * s, borderRadius: 8 * s, borderWidth: s, borderColor: goldLine, flexShrink: 0, pointerFilter: 'none', opacity: open ? 1 : 0.55 }}
        uiBackground={{ textureMode: 'stretch', texture: { src: LEVEL_PICTURES[level.id] ?? LEVEL_PICTURES[0] } }} />
      : <UiEntity uiTransform={{ width: picture.w * s, height: picture.h * s, borderRadius: 8 * s, borderWidth: s, borderColor: line, flexShrink: 0,
        alignItems: 'center', justifyContent: 'center', pointerFilter: 'none' }}
        uiBackground={{ color: panel }}>
        <Label value={t('Coming soon')} font="serif" color={gold} fontSize={30 * s} textAlign="middle-center" textWrap="nowrap"
          uiTransform={{ width: '100%', height: 40 * s, pointerFilter: 'none' }} />
      </UiEntity>}
    <UiEntity uiTransform={{ width: '100%', height: 44 * s, margin: { top: 12 * s }, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
      <LevelArrow id="level-prev" glyph="‹" scale={s} enabled={many} onClick={() => cycleLobbyPickLevel(-1)} />
      <Label value={soon ? t(soon.name) : level!.name} font="serif" color={white} fontSize={24 * s} textAlign="middle-center" textWrap="nowrap"
        uiTransform={{ width: (LEFT - 100) * s, height: '100%', pointerFilter: 'none' }} />
      <LevelArrow id="level-next" glyph="›" scale={s} enabled={many} onClick={() => cycleLobbyPickLevel(1)} />
    </UiEntity>
    <Label value={note} color={quest?.here ? gold : coral} fontSize={14 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 22 * s, margin: { top: 4 * s }, flexShrink: 0, pointerFilter: 'none' }} />
    {level && <RealmLootStrip level={level} scale={s} />}

  </UiEntity>
}

/** One tile of the realm's own loot. */
type LootTile = { key: string; label: string; icon: string }

/**
 * What a dungeon alone drops: its realm's armor sets (one tile each, shown by the
 * chest piece) and any weapon tied to the realm. Everything else in the loot pool
 * falls anywhere, so it is not listed.
 */
function realmLoot(level: LevelDefinition): LootTile[] {
  const realms = ARMOR_DROP_REALMS[level.realm]
  const sets = new Map<string, LootTile>()
  const weapons: LootTile[] = []
  for (const item of EQUIPMENT_ITEMS) {
    if (item.weapon) {
      if (item.weapon.realm && realms.includes(item.weapon.realm) && !item.weapon.npc) weapons.push({ key: item.id, label: item.name, icon: item.icon })
      continue
    }
    if (!item.set || !item.realm || !realms.includes(item.realm as RealmId)) continue
    const have = sets.get(item.set)
    if (!have || item.slot === 'chest') sets.set(item.set, { key: item.set, label: item.setLabel ?? item.set, icon: item.icon })
  }
  return [...sets.values(), ...weapons]
}

const LOOT_TILE = 70
const LOOT_GAP = 8

/** Under the map: "Only found here", then the realm's sets and steel as icon tiles, wrapping to a second row when there are many. */
function RealmLootStrip({ level, scale: s }: { level: LevelDefinition; scale: number }) {
  const tiles = realmLoot(level)
  if (!tiles.length) return null
  return <UiEntity uiTransform={{ width: '100%', margin: { top: 10 * s }, flexDirection: 'column', flexShrink: 0, pointerFilter: 'none' }}>
    <Label value={t('Only found here')} color={gold} fontSize={13 * s} textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 20 * s, margin: { bottom: 6 * s }, flexShrink: 0, pointerFilter: 'none' }} />
    <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', flexWrap: 'wrap', flexShrink: 0, pointerFilter: 'none' }}>
      {tiles.map((tile) => <UiEntity key={`loot-${tile.key}`} uiTransform={{ width: LOOT_TILE * s, margin: { right: LOOT_GAP * s, bottom: LOOT_GAP * s }, flexDirection: 'column', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
        <UiEntity uiTransform={{ width: LOOT_TILE * s, height: LOOT_TILE * s, borderRadius: 6 * s, borderWidth: s, borderColor: line, flexShrink: 0, pointerFilter: 'none' }}
          uiBackground={{ color: panel }}>
          <UiEntity uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }}
            uiBackground={{ textureMode: 'stretch', texture: { src: tile.icon } }} />
        </UiEntity>
        <Label value={tile.label} color={muted} fontSize={10.5 * s} textAlign="middle-center" textWrap="nowrap"
          uiTransform={{ width: (LOOT_TILE + LOOT_GAP) * s, height: 16 * s, margin: { top: 2 * s }, flexShrink: 0, pointerFilter: 'none' }} />
      </UiEntity>)}
    </UiEntity>
  </UiEntity>
}

/** A rank's colour: D is ash, B plain, A silver-blue, S gold, SS and SSS burn hotter. */
export function rankColor(rank: number): Color4 {
  switch (rankName(rank)) {
    case 'D': return Color4.create(0.55, 0.58, 0.62, 1)
    case 'B': return white
    case 'A': return Color4.create(0.62, 0.84, 1, 1)
    case 'S': return gold
    case 'SS': return Color4.create(1, 0.72, 0.25, 1)
    default: return Color4.create(1, 0.45, 0.2, 1)
  }
}

/** A rank's letters in a small framed badge, `size` virtual pixels tall. */
export function RankBadge({ rank, size, scale: s }: { rank: number; size: number; scale: number }) {
  const name = rankName(rank)
  const color = rankColor(rank)
  const wide = name.length > 1
  return <UiEntity uiTransform={{ width: (wide ? size * 1.5 : size) * s, height: size * s, borderRadius: size * 0.15 * s, borderWidth: Math.max(1, size * 0.05) * s, borderColor: color,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0, pointerFilter: 'none' }}
    uiBackground={{ color: Color4.create(color.r, color.g, color.b, 0.14) }}>
    <Label value={name} font="serif" color={color} fontSize={size * (wide ? 0.42 : 0.62) * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }} />
  </UiEntity>
}

const clearedGreen = Color4.create(0.55, 0.92, 0.6, 1)

/** A small tome and its name, for a difficulty row whose boss can leave them. */
function tomeTag(picture: string, text: string, s: number) {
  return [
    <UiEntity key={picture} uiTransform={{ width: 13 * s, height: 13 * s, margin: { right: 3 * s }, flexShrink: 0, pointerFilter: 'none' }}
      uiBackground={{ textureMode: 'stretch', texture: { src: picture }, color: Color4.White() }} />,
    <Label key={picture + '-text'} value={text} color={gold} fontSize={10 * s} textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ height: '100%', margin: { right: 8 * s }, flexShrink: 0, pointerFilter: 'none' }} />
  ]
}

/**
 * Easy to Impossible as rows; a row above the hero's level is locked and says so.
 * An open row shows the hero's standing at the picked dungeon: a tick where it is
 * cleared (at this difficulty or a harder one, as the progress array counts), and
 * the best time and rank of their clears at exactly this difficulty, where they
 * have one (clears from before ranks were kept show the tick alone).
 */
function DifficultyLadder({ scale: s, canPick }: { scale: number; canPick: boolean }) {
  const { level: page, diff: current } = getLobbyPick()
  const level = comingSoonPick(page) ? undefined : levelById(page)
  const heroLvl = localXp().level
  const allowed = devToolsOn() ? DIFFICULTIES.length - 1 : difficultyAllowed(heroLvl)
  return <UiEntity uiTransform={{ width: '100%', flexDirection: 'column', flexShrink: 0, pointerFilter: 'none' }}>
    {DIFFICULTIES.map((diff) => {
      const open = diff.id <= allowed
      const active = current === diff.id
      const key = `diff-${diff.id}`
      const hover = hovered === key && open && canPick
      const cleared = !!level && (getLobbyState().progress[level.id] ?? 0) > diff.id
      const best = level ? bestClear(level.id, diff.id) : undefined
      const tomes = tomeDropsAt(diff.id)
      return <UiEntity key={key} uiTransform={{ width: '100%', height: 46 * s, margin: { bottom: 6 * s }, padding: { left: 18 * s, right: 18 * s },
        borderRadius: 4 * s, borderWidth: s, borderColor: active ? gold : hover ? goldLine : line, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        opacity: open ? 1 : 0.55, flexShrink: 0, pointerFilter: open && canPick ? 'block' : 'none' }}
        uiBackground={{ color: active ? Color4.create(0.16, 0.12, 0.06, 0.96) : hover ? card : panel }}
        onMouseEnter={() => { hovered = key }} onMouseLeave={() => { if (hovered === key) hovered = '' }}
        onMouseDown={!open || !canPick ? undefined : () => { hovered = ''; setLobbyPickDiff(diff.id) }}>
        <UiEntity uiTransform={{ width: (RIGHT - 36 - 150) * s, height: '100%', flexDirection: 'column', justifyContent: 'center', pointerFilter: 'none' }}>
          <Label value={t(diff.name)} font="serif" color={active ? gold : white} fontSize={20 * s} textAlign="middle-left" textWrap="nowrap"
            uiTransform={{ width: '100%', height: 25 * s, flexShrink: 0, pointerFilter: 'none' }} />
          {/* What the boss can leave here beyond gear: the tomes the pit's stars ask (src/weapons.ts). */}
          {tomes.tomes && <UiEntity uiTransform={{ height: 14 * s, flexDirection: 'row', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
            {tomeTag('images/frostwatch/tome.jpg', t('Tomes'), s)}
            {tomes.mythic && tomeTag('images/frostwatch/tome-mythic.jpg', t('Mythic Tomes'), s)}
          </UiEntity>}
        </UiEntity>
        {open
          ? <UiEntity uiTransform={{ width: 150 * s, height: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', pointerFilter: 'none' }}>
            {cleared && <Label value="✓" color={clearedGreen} font="sans-serif" fontSize={17 * s} textAlign="middle-center" textWrap="nowrap"
              uiTransform={{ width: 22 * s, height: '100%', flexShrink: 0, pointerFilter: 'none' }} />}
            {best && <Label value={formatTime(best.t)} color={muted} fontSize={15 * s} textAlign="middle-right" textWrap="nowrap"
              uiTransform={{ width: 52 * s, height: '100%', margin: { right: 8 * s }, flexShrink: 0, pointerFilter: 'none' }} />}
            {best && <RankBadge rank={best.r} size={28} scale={s} />}
          </UiEntity>
          : <Label value={t('Level {n} needed', { n: diff.level })}
            color={coral} fontSize={15 * s} textAlign="middle-right" textWrap="nowrap"
            uiTransform={{ width: 150 * s, height: '100%', pointerFilter: 'none' }} />}
      </UiEntity>
    })}
  </UiEntity>
}

/** What a difficulty changes, and only that: Easy, which changes nothing, says nothing. */
function describeDifficulty(id: number): string {
  const d = DIFFICULTIES[id] ?? DIFFICULTIES[0]
  const parts: string[] = []
  if (d.health !== 1) parts.push(t('Health ×{n}', { n: d.health }))
  if (d.damage !== 1) parts.push(t('damage ×{n}', { n: d.damage }))
  if (d.coins !== 1) parts.push(t('coins ×{n}', { n: d.coins }))
  if (d.extra) parts.push(t('+{n} per wave', { n: d.extra }))
  return parts.join('  ·  ')
}

/** Most parties the join page lists; the hall rarely has more going at once. */
const JOIN_ROWS = 5

/** One party with its doors open: who leads, where to, how hard, the seats, the doors, and the way in. */
function OpenPartyRow({ scale: s, party: p, width }: { key?: string; scale: number; party: PartyInfo; width: number }) {
  const wait = doorsWait(p)
  const full = p.members.length >= MAX_PARTY
  const allowed = devToolsOn() ? DIFFICULTIES.length - 1 : difficultyAllowed(localXp().level)
  const tooHard = p.diff > allowed
  const diff = DIFFICULTIES[p.diff]
  const seats = Array.from({ length: MAX_PARTY }, (_, i) => i < p.members.length)
  return <UiEntity uiTransform={{ width: '100%', height: 58 * s, margin: { bottom: 8 * s }, padding: { left: 14 * s, right: 10 * s },
    borderRadius: 4 * s, borderWidth: s, borderColor: line, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}
    uiBackground={{ color: panel }}>
    <UiEntity uiTransform={{ width: (width - 458) * s, height: '100%', flexDirection: 'column', justifyContent: 'center', pointerFilter: 'none' }}>
      <Label value={`${partyTitle(p)}  ·  ${levelById(p.level).name}`} color={white} fontSize={15 * s} textAlign="middle-left" textWrap="nowrap"
        uiTransform={{ width: '100%', height: 22 * s, flexShrink: 0, pointerFilter: 'none' }} />
      <Label value={tooHard ? `${t(diff?.name ?? '')}  ·  ${t('Level {n} needed', { n: diff?.level ?? 1 })}` : `${t(diff?.name ?? '')}  ·  ${describeDifficulty(p.diff)}`}
        color={tooHard ? coral : muted} fontSize={11 * s} textAlign="middle-left" textWrap="nowrap"
        uiTransform={{ width: '100%', height: 16 * s, flexShrink: 0, pointerFilter: 'none' }} />
    </UiEntity>
    <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
      {seats.map((taken, i) => <UiEntity key={i} uiTransform={{ width: 10 * s, height: 10 * s, margin: { right: 4 * s }, borderRadius: 2 * s,
        borderWidth: taken ? 0 : s, borderColor: line, flexShrink: 0, pointerFilter: 'none' }} uiBackground={{ color: taken ? gold : Color4.create(0, 0, 0, 0) }} />)}
      <Label value={`${p.members.length} / ${MAX_PARTY}`} color={muted} fontSize={12 * s} textAlign="middle-left" textWrap="nowrap"
        uiTransform={{ width: 44 * s, height: 20 * s, margin: { left: 6 * s }, flexShrink: 0, pointerFilter: 'none' }} />
      <Label value={full ? t('Full') : wait > 0 ? t('Doors close in {n}s', { n: Math.ceil(wait) }) : t('Waiting for friends')}
        color={full ? coral : wait > 0 && wait < 5 ? gold : muted} fontSize={12 * s} textAlign="middle-right" textWrap="nowrap"
        uiTransform={{ width: 130 * s, height: 20 * s, margin: { right: 14 * s }, flexShrink: 0, pointerFilter: 'none' }} />
      <ProfileLink id={p.leader} size={32*s}/>
      <Action id={`join-${p.id}`} text={t('Join')} accent="gold" width={92} height={32} scale={s} fontSize={13}
        disabled={full || tooHard} onClick={() => joinParty(p.id)} />
    </UiEntity>
  </UiEntity>
}

/** Join: everyone in the hall about to go, and a way to lead instead. */
function JoinPage({ scale: s, width }: { scale: number; width: number }) {
  const open = openParties()
  const synced = isClientSynced()
  return <UiEntity uiTransform={{ width: '100%', flexDirection: 'column', flexGrow: 1, flexShrink: 0, pointerFilter: 'none' }}>
    <Heading title={open.length > 0 ? `${t('GOING NOW')}  ·  ${open.length}` : t('GOING NOW')} scale={s} />
    {open.slice(0, JOIN_ROWS).map((p) => <OpenPartyRow key={p.id} scale={s} party={p} width={width} />)}
    {open.length === 0 && <UiEntity uiTransform={{ width: '100%', height: 120 * s, borderRadius: 4 * s, borderWidth: s, borderColor: line,
      flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flexShrink: 0, pointerFilter: 'none' }} uiBackground={{ color: panel }}>
      <Label value={!synced ? t('Connecting to the hall…') : t('No one is going yet.')} font="serif" color={synced ? white : coral} fontSize={22 * s} textAlign="middle-center" textWrap="nowrap"
        uiTransform={{ width: '100%', height: 30 * s, flexShrink: 0, pointerFilter: 'none' }} />
      <Label value={t('Lead the way and the hall will see your doors open.')} color={muted} fontSize={12 * s} textAlign="middle-center" textWrap="nowrap"
        uiTransform={{ width: '100%', height: 18 * s, margin: { top: 4 * s }, flexShrink: 0, pointerFilter: 'none' }} />
    </UiEntity>}
    {open.length > JOIN_ROWS && <Label value={t('+{n} more', { n: open.length - JOIN_ROWS })} color={muted} fontSize={11 * s} textAlign="middle-right" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 16 * s, flexShrink: 0, pointerFilter: 'none' }} />}
    {open.length > 0 && <Label value={t('Rows come and go as doors open and close around the hall.')} color={muted} fontSize={11 * s} textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 16 * s, margin: { top: 2 * s }, flexShrink: 0, pointerFilter: 'none' }} />}
    <UiEntity uiTransform={{ flexGrow: 1, pointerFilter: 'none' }} />
    <UiEntity uiTransform={{ width: '100%', height: 44 * s, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
      <Label value={t('Nobody you want to follow?')} color={muted} fontSize={12 * s} textAlign="middle-left" textWrap="nowrap"
        uiTransform={{ width: 300 * s, height: '100%', pointerFilter: 'none' }} />
      <Action id="join-create-instead" text={t('Create a party instead')} onClick={() => setLobbyPage('create')} width={230} height={44} scale={s} fontSize={15} primary />
    </UiEntity>
  </UiEntity>
}

/** The three things Play offers: a dungeon party, an open party, or the Arena. */
function ChoosePage({ scale: s, width, party }: { scale: number; width: number; party?: PartyInfo }) {
  const open = openParties().length
  const rowWidth = width
  const card = (id: string, title: string, line: string, action: ReactEcs.JSX.Element) =>
    <UiEntity key={id} uiTransform={{ width: rowWidth * s, height: 118 * s, padding: { left: 22 * s, right: 18 * s, top: 16 * s, bottom: 16 * s },
      margin: { bottom: id === 'choose-arena' ? 0 : 14 * s },
      borderRadius: 8 * s, borderWidth: s, borderColor: goldLine, flexDirection: 'row', alignItems: 'center',
      justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}
      uiBackground={{ color: panel }}>
      <UiEntity uiTransform={{ width: (rowWidth - 240) * s, height: '100%', flexDirection: 'column', justifyContent: 'center', flexShrink: 0, pointerFilter: 'none' }}>
        <Label value={title} font="serif" color={white} fontSize={25 * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: '100%', height: 34 * s, flexShrink: 0, pointerFilter: 'none' }} />
        <Label value={line} color={muted} fontSize={14 * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: '100%', height: 24 * s, margin: { top: 4 * s }, flexShrink: 0, pointerFilter: 'none' }} />
      </UiEntity>
      {action}
    </UiEntity>
  return <UiEntity uiTransform={{ width: '100%', flexDirection: 'column', justifyContent: 'center', flexGrow: 1, pointerFilter: 'none' }}>
    {card('choose-create', party ? t('Your party') : t('Create a party'), party ? tn(party.members.length, 'One player.', '{n} players.') : t('Pick a fortress and go.'),
      <Action id="choose-create-go" text={party ? t('Open') : t('Create')} onClick={() => setLobbyPage('create')} width={200} height={54} scale={s} fontSize={20} primary />)}
    {card('choose-join', t('Join a party'),
      party ? t('Leave your party first.') : open > 0 ? tn(open, 'One party has its doors open.', '{n} parties have their doors open.') : t('No parties open right now.'),
      <Action id="choose-join-go" text={open > 0 ? `${t('Join')}  ·  ${open}` : t('Join')} onClick={() => setLobbyPage('join')} width={200} height={54} scale={s} fontSize={20} accent="gold" active={open > 0} disabled={!!party} />)}
    {card('choose-arena', t('Arena'), '2v2 / 4v4 · Farm, raid, defend · 5 minutes',
      <Action id="choose-arena-go" text="Enter" onClick={() => setLobbyPage('arena')} width={200} height={54} scale={s} fontSize={20} accent="gold" />)}
    <UiEntity uiTransform={{width:rowWidth*s,height:48*s,flexDirection:'row',justifyContent:'space-between',flexShrink:0}}>
    <Action id="choose-profile" text="Player profile" onClick={() => showPlayerProfile()} width={rowWidth*.44} height={44} scale={s} fontSize={18} />
    <Action id="choose-leaderboards" text="Fastest clears · Weekly / All-time" onClick={showClearBoard} width={rowWidth*.54} height={44} scale={s} fontSize={18} />
    </UiEntity>
  </UiEntity>
}

/** Queue keeps parties together; four or eight players can start a private match. */
function ArenaPage({ scale: s }: { scale: number }) {
  const state = getPvpState()
  const party = myParty()
  const leader = !party || party.leader === localAddress()
  return <UiEntity uiTransform={{ width: '100%', minHeight: 400 * s, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
    <Label value="2V2 / 4V4 · THE ANTROM ARENA" font="serif" color={gold} fontSize={28 * s} uiTransform={{ width: '100%', height: 45 * s }} />
    <Label value="5 minutes · Player kill +10 · Target destroyed +100" color={white} fontSize={16 * s} uiTransform={{ width: '100%', height: 32 * s }} />
    <Label value="Farm to unlock skills at 2 / 5 / 9 / 14. Raid camps for personal boosts." color={muted} fontSize={14 * s} uiTransform={{ width: '100%', height: 32 * s }} />
    <Label value="Destroy both outer targets to expose the core. Highest score wins." color={muted} fontSize={14 * s} uiTransform={{ width: '100%', height: 32 * s }} />
    <Label value={`2v2: ${state.queue2}/4 queued · 4v4: ${state.queue4}/8 queued${state.queuedMode ? ` · Waiting ${Math.floor(state.queueWait)}s` : ''}`} color={gold} fontSize={18 * s} uiTransform={{ width: '100%', height: 36 * s }} />
    {([2, 4] as const).map(mode => <Action key={`arena-queue-${mode}`} id={`arena-queue-${mode}`} text={state.queuedMode === mode ? `Leave ${mode}v${mode} queue` : `Join ${mode}v${mode} queue`} onClick={() => togglePvpQueue(mode)} width={240} height={48} scale={s} primary disabled={state.queuedMode !== mode && (!!state.queuedMode || !leader || !!party && party.members.length > mode)} />)}
    {party && [4, 8].includes(party.members.length) && leader ? <Action id="arena-private" text={`Start private ${party.members.length / 2}v${party.members.length / 2} · first half vs last half`} onClick={() => startCustomPvp(party.members.slice(0, party.members.length / 2))} width={420} height={44} scale={s} /> : null}
    {party && [4, 8].includes(party.members.length) ? <Label value={`BLUE: ${party.members.slice(0, party.members.length / 2).map(id => heroTagText(id).slice(0, 12)).join(', ')} · RED: ${party.members.slice(party.members.length / 2).map(id => heroTagText(id).slice(0, 12)).join(', ')}`} color={gold} fontSize={13 * s} uiTransform={{ width: '100%', height: 42 * s }} /> : null}
    <Label value={!leader ? 'Your party leader chooses the mode. Leaving the queue removes your whole group.' : state.queuedMode ? 'Waiting for full teams. Leave this queue before choosing another mode.' : '2v2 needs four players; 4v4 needs eight. Your queued party stays together.'} color={muted} fontSize={13 * s} uiTransform={{ width: '100%', height: 32 * s }} />
    <Label value="2v2: solo or duo. 4v4: solo or up to four. Private: party of four or eight." color={muted} fontSize={13 * s} uiTransform={{ width: '100%', height: 32 * s }} />
  </UiEntity>
}

/** Whether the hall-player picker is up over the sheet (the "+ Invite" seat was clicked). */
let pickerOpen = false

/** Everyone else in the hall with a champion who is not in the party: who a seat could go to. */
function hallPeople(members: readonly string[]) {
  return presence().filter((p) => p.inHall && !p.me && !!p.cls && !members.includes(p.id))
}

/**
 * The eight seats, always all eight: who is in (the leader crowned), who has been
 * asked, and "+ Invite" on each empty one while there is anyone in the hall to ask.
 * Without a party the first invite opens one and holds the doors (src/party.ts).
 */
function Seats({ scale: s, party }: { scale: number; party?: PartyInfo }) {
  const me = localAddress()
  const members = party ? party.members : [me]
  const leader = party ? party.leader : me
  const people = hallPeople(members)
  const asked = people.filter((p) => invitePending(p.id))
  const canAsk = people.some((p) => !invitePending(p.id))
  const classOf = (id: string) => presence().find((p) => p.id === id)?.cls ?? ''
  // Eight seats in two columns of four: a name above its class, so a half-width seat still reads.
  const cols = 2
  const rows = Math.ceil(MAX_PARTY / cols)
  const gap = 6
  const seatWidth = (RIGHT - gap * (cols - 1)) / cols
  return <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', flexShrink: 0, margin: { top: 12 * s }, pointerFilter: 'none' }}>
    {Array.from({ length: MAX_PARTY }, (_, i) => {
      const member = members[i]
      if(member)ensureProfile(member)
      const invited = member ? undefined : asked[i - members.length]
      const empty = !member && !invited
      const key = `seat-${i}`
      const hover = hovered === key && empty && canAsk
      const faint = Color4.create(0.32, 0.39, 0.44, 0.3)
      const lastRow = Math.floor(i / cols) === rows - 1
      return <UiEntity key={key} uiTransform={{ width: seatWidth * s, height: 44 * s, margin: { bottom: lastRow ? 0 : gap * s }, padding: { left: 10 * s, right: 10 * s },
        borderRadius: 6 * s, borderWidth: s, borderColor: empty ? (hover ? goldLine : faint) : line, flexDirection: 'column', justifyContent: 'center',
        flexShrink: 0, pointerFilter: member || empty && canAsk ? 'block' : 'none' }}
        uiBackground={{ color: empty ? (hover ? card : Color4.create(0, 0, 0, 0)) : panel }}
        onMouseEnter={() => { hovered = key }} onMouseLeave={() => { if (hovered === key) hovered = '' }}
        onMouseDown={member ? () => showPlayerProfile(member) : empty && canAsk ? () => { hovered = ''; pickerOpen = true } : undefined}>
        {member&&<UiEntity uiTransform={{positionType:'absolute',position:{right:5*s,top:3*s},width:36*s,height:36*s,pointerFilter:'none'}}><ProfilePortrait id={member} size={36*s}/></UiEntity>}
        <Label value={member ? `${member === leader ? '♛ ' : ''}${member === me ? t('You') : heroLabel(member)}` : invited ? heroLabel(invited.id) : canAsk ? `+ ${t('Invite')}` : t('Open seat')}
          color={member ? white : invited ? muted : canAsk ? gold : Color4.create(0.5, 0.55, 0.6, 0.8)} fontSize={14 * s} textAlign={empty ? 'middle-center' : 'middle-left'} textWrap="nowrap"
          uiTransform={{ width: member ? (seatWidth-62)*s : '100%', height: empty ? '100%' : 20 * s, flexShrink: 0, pointerFilter: 'none' }} />
        {!empty && <Label value={member ? (member === me ? t(playerClassLabel()) : t(classOf(member))) : t('Invited')}
          color={invited ? gold : muted} fontSize={11 * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: member ? (seatWidth-62)*s : '100%', height: 16 * s, flexShrink: 0, pointerFilter: 'none' }} />}
      </UiEntity>
    })}
  </UiEntity>
}

/** The hero's own class, for the first seat. */
function playerClassLabel(): string {
  return presence().find((p) => p.me)?.cls ?? ''
}

/** The card over the sheet listing who in the hall a seat could go to; one press asks them. */
function InvitePicker({ scale: s, party }: { scale: number; party?: PartyInfo }) {
  const members = party ? party.members : [localAddress()]
  const people = hallPeople(members).filter((p) => !invitePending(p.id)).slice(0, 6)
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width: '100%', height: '100%',
    alignItems: 'center', justifyContent: 'center', pointerFilter: 'none' }}>
    <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width: '100%', height: '100%', pointerFilter: 'block' }}
      uiBackground={{ color: veil }} onMouseDown={() => { pickerOpen = false }} />
    <UiEntity uiTransform={{ width: 360 * s, padding: 18 * s, borderRadius: 10 * s, borderWidth: s, borderColor: goldLine, flexDirection: 'column', pointerFilter: 'block' }}
      uiBackground={{ color: sheet }}>
      <UiEntity uiTransform={{ width: '100%', height: Math.max(32, sheetCloseSize()) * s, margin: { bottom: 10 * s }, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
        <Label value={t('IN THE HALL')} color={gold} fontSize={12 * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: 200 * s, height: '100%', pointerFilter: 'none' }} />
        <SheetClose id="invite-picker-close" onClick={() => { pickerOpen = false }} scale={s} />
      </UiEntity>
      {people.map((p) => <UiEntity key={p.id} uiTransform={{ width: '100%', height: 44 * s, margin: { bottom: 6 * s }, padding: { left: 12 * s, right: 6 * s },
        borderRadius: 6 * s, borderWidth: s, borderColor: line, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}
        uiBackground={{ color: panel }}>
        <Label value={heroLabel(p.id)} color={white} fontSize={15 * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: 130 * s, height: '100%', pointerFilter: 'none' }} />
        <Label value={t(p.cls)} color={muted} fontSize={13 * s} textAlign="middle-right" textWrap="nowrap"
          uiTransform={{ width: 90 * s, height: '100%', margin: { right: 8 * s }, pointerFilter: 'none' }} />
        <Action id={`invite-${p.id}`} text={t('Invite')} accent="gold" width={80} height={32} scale={s} fontSize={13}
          onClick={() => { invitePlayer(p.id); pickerOpen = false }} />
      </UiEntity>)}
    </UiEntity>
  </UiEntity>
}

/** Under the seats with a party up: the doors, and the leader's Go / hold / leave. A member only waits. */
function PartyControls({ scale: s, party }: { scale: number; party: PartyInfo }) {
  const leader = isLeader()
  // The leader may be paging through the coming-soon realms: the run still goes to the party's level, but not from that page.
  const gate = realmGate(getLobbyPick().level)
  const wait = doorsWait(party)
  const held = party.wait <= 0
  return <UiEntity uiTransform={{ width: '100%', flexDirection: 'column', flexShrink: 0, margin: { top: 8 * s }, pointerFilter: 'none' }}>
    <Label value={held ? t('Doors held') : t('Doors close in {n}s', { n: Math.ceil(wait) })} color={!held && wait < 5 ? gold : muted} fontSize={14 * s} textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 22 * s, flexShrink: 0, pointerFilter: 'none' }} />
    <UiEntity uiTransform={{ width: '100%', height: 48 * s, margin: { top: 6 * s }, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
      {leader
        ? <Action id="party-start" text={gate.ready ? t('Start run') : gate.caption} onClick={startRun} width={104} height={48} scale={s} fontSize={17} primary disabled={!gate.ready} />
        : <Label value={t('Waiting for leader')} color={muted} fontSize={14 * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: 214 * s, height: '100%', pointerFilter: 'none' }} />}
      {leader && <Action id="party-hold" text={held ? t('Close the doors') : t('Hold the doors')} width={110} height={48} scale={s} fontSize={12} accent="gold" active={held} onClick={holdDoors} />}
      <Action id="party-leave" text={t('Leave party')} width={100} height={48} scale={s} fontSize={12} accent="gold"
        onClick={() => { leaveParty(); setLobbyPage('choose') }} />
    </UiEntity>
  </UiEntity>
}

/** Under the seats with no party yet: the one button. */
function GoButton({ scale: s }: { scale: number }) {
  const synced = isClientSynced()
  const soon = !!comingSoonPick(getLobbyPick().level)
  const gate = realmGate(getLobbyPick().level)
  const open = !soon && lobbyLevelOpen(getLobbyPick().level)
  const pending = runStartPending()
  return <Action id="lobby-go" text={pending ? t('Creating party...') : !synced ? t('Connecting…') : soon ? t('Coming soon') : !open ? t('Locked') : gate.ready ? t('Go') : gate.caption}
    onClick={() => goRun(getLobbyPick().level, getLobbyPick().diff)}
    width={RIGHT} height={56} scale={s} fontSize={24} primary disabled={pending || !synced || !open || !gate.ready} />
}

/**
 * The sheet every page sits on: the veil (a click on it goes back to the hall), the
 * title with a "‹" beside it when there is a page before, "×", and whatever the page puts under.
 */
function Sheet({ frame, title, back, children }: { frame: { width: number; height: number }; title: string; back?: () => void; children?: ReactEcs.JSX.Element | ReactEcs.JSX.Element[] }) {
  const { scale: s, width, height, x, y, screenWidth, screenHeight } = layout(frame)
  const banner = getLobbyState().banner
  const pad = frame === FRAME || frame === FRAME_CHOOSE ? 24 : 40
  return <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute', position: { left: 0, top: 0 }, pointerFilter: 'none' }}>
    <UiEntity uiTransform={{ ...wholeCanvas(), pointerFilter: 'block' }} uiBackground={{ color: veil }} onMouseDown={closeLobbySheet} />
    <UiEntity uiTransform={{ width, height, positionType: 'absolute', position: { left: x, top: y },
      padding: pad * s, borderRadius: 10 * s, borderWidth: s, borderColor: goldLine, flexDirection: 'column', pointerFilter: 'block' }}
      uiBackground={{ color: sheet }}>
      <UiEntity uiTransform={{ width: '100%', height: Math.max(48, sheetCloseSize()) * s, margin: { bottom: 16 * s }, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
        <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
          {back && <SheetClose id="lobby-back" text="‹" onClick={back} scale={s} />}
          {back && <UiEntity uiTransform={{ width: 12 * s, pointerFilter: 'none' }} />}
          <Label value={title} font="serif" color={white} fontSize={30 * s} textAlign="middle-left" textWrap="nowrap"
            uiTransform={{ width: 500 * s, height: '100%', pointerFilter: 'none' }} />
        </UiEntity>
        <SheetClose id="lobby-close" onClick={closeLobbySheet} scale={s} />
      </UiEntity>
      {banner && <UiEntity uiTransform={{ width: '100%', height: 30 * s, margin: { bottom: 12 * s }, padding: { left: 14 * s, right: 14 * s },
        borderRadius: 4 * s, borderWidth: s, borderColor: goldLine, alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}
        uiBackground={{ color: Color4.create(0.16, 0.12, 0.06, 0.96) }}>
        <Label value={banner} color={gold} fontSize={13 * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }} />
      </UiEntity>}
      {children}
    </UiEntity>
    <InviteToast width={screenWidth} top={Math.min(y + height + 12 * s, screenHeight - 90 * s)} scale={s} />
  </UiEntity>
}

/** The fortress on the left; the ladder, the eight seats and Go (or the party's doors) on the right. */
function CreateOrParty({ party }: { party?: PartyInfo }) {
  const { scale: s } = layout(FRAME)
  const canPick = !party || isLeader()
  if (pickerOpen && !hallPeople(party ? party.members : [localAddress()]).some((p) => !invitePending(p.id))) pickerOpen = false
  return <Sheet frame={FRAME} title={party ? partyTitle(party) : t('Create a party')} back={party ? undefined : () => setLobbyPage('choose')}>
    <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
      <MapCard scale={s} canPick={canPick} />
      <UiEntity uiTransform={{ width: RIGHT * s, flexDirection: 'column', flexShrink: 0, pointerFilter: 'none' }}>
        <DifficultyLadder scale={s} canPick={canPick} />
        <Seats scale={s} party={party} />
        {party ? <PartyControls scale={s} party={party} /> : <UiEntity uiTransform={{ margin: { top: 12 * s }, pointerFilter: 'none' }}><GoButton scale={s} /></UiEntity>}
      </UiEntity>
    </UiEntity>
    {pickerOpen && <InvitePicker scale={s} party={party} />}
  </Sheet>
}

export function LobbyUi() {
  if (boardOpen) {
    const { scale: s } = layout(FRAME)
    return <Sheet frame={FRAME} title="Fastest clears" back={() => { boardOpen = false }}><ClearLeaderboardPage scale={s} /></Sheet>
  }
  const party = myParty()
  const page = getLobbyState().page
  if (!getLobbyState().open) pickerOpen = false
  if (page === 'arena') {
    const { scale: s } = layout(FRAME_ARENA)
    return <Sheet frame={FRAME_ARENA} title={t('Arena')} back={() => setLobbyPage('choose')}>
      <ArenaPage scale={s} />
    </Sheet>
  }
  if (page === 'create') return <CreateOrParty party={party} />
  if (page === 'join') {
    const { scale: s, inner } = layout(FRAME_JOIN)
    return <Sheet frame={FRAME_JOIN} title={t('Join a party')} back={() => setLobbyPage('choose')}>
      <JoinPage scale={s} width={inner} />
    </Sheet>
  }
  const { scale: s, inner } = layout(FRAME_CHOOSE)
  return <Sheet frame={FRAME_CHOOSE} title={t('Play')}>
    <ChoosePage scale={s} width={inner} party={party} />
  </Sheet>
}
