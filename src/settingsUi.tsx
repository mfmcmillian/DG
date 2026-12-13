// The settings sheet: one row per choice, a caption on the left and the
// choice itself on the right, nothing to read. Language flags, the camera,
// the body the hero fights in, the keys. Developer and admin tools live on
// their own pages behind one button each, so a player never sees them.
// Same dark sheet as the Inventory; a click outside it closes it.

import ReactEcs, { Input, Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { sheetLayout, uiViewport, wholeCanvas } from './uiScale'
import { menuColors, MenuAction as Action, SheetClose, sheetCloseSize } from './menuUi'
import { CAMERA_OPTIONS, closeSettings, getSettings, setCameraPreference, setCameraShake, setDevTools, setMobileTapWorld, setNativeAvatar } from './settings'
import { getCommittedLoadout, getUnlockedItems, relockAllWeapons, unlockAllWeapons } from './inventory'
import { addGear, addTomes, MAX_LEVEL, MAX_RANK, tomeCounts } from './shared/gearBag'
import { isDeveloper, isSuperAdmin } from './devAccess'
import { flushHeroSave } from './heroSave'
import { getLootState, setCoins } from './loot'
import { cycleLobbyPickLevel, getLobbyPick } from './party'
import { levelById, LEVELS } from './shared/levels'
import { t } from './i18n'
import { LanguageRow } from './languageUi'
import { getGravewatch, grantTestEmbers, gravewatchRising, resetQuest } from './gravewatch'
import { chapterNumeral, GW_RISING_FIGHT_EMBERS } from './shared/gravewatch'
import { RISING_BOSSES } from './dungeon/rosters'
import { addGiftDropHost, getGiftDropAdmin, removeGiftDropHost, startGiftDrop, startStreamerRaid } from './giftDrop'
import { feedbackComplete, getFeedbackStatus, openFeedbackForm, showFeedbackNotice } from './playtestFeedback'

const { white, muted, gold, panel, card, line, goldLine } = menuColors
const veil = Color4.create(0.01, 0.02, 0.03, 0.62)
const sheet = Color4.create(0.025, 0.045, 0.07, 0.97)
/** The Inventory's frame, so the two sheets sit in the same place at the same size. */
const FRAME = { width: 820, height: 612 }
const ROW = 60
const GAP = 12
const CAPTION = 150
const BUTTON = { width: 190, height: 52, font: 16 }

/** The keys, for anyone who missed them in the yard. */
const CONTROLS: Array<[string, string]> = [
  ['E', 'Light hit'], ['F', 'Heavy hit'], ['Space', 'Guard'], ['Ctrl', 'Roll'], ['1-4', 'Skills'], ['E', 'Talk']
]
let mobileSettingsPage: 'display' | 'controls' | 'help' = 'display'
let adminPage = false
let devPage = false
let risingPage = false
let embersDraft = ''
let embersInput = 0
let giftDraft = ''
let giftInput = 0
let hostDraft = ''
let hostInput = 0
let streamerPage = 0

/** In virtual pixels of the UI root (uiScale.ts): the Inventory's placement, so the sheet lands where that one does. */
function layout() {
  const { width: screenWidth, reserved, mobile } = uiViewport()
  const left = mobile ? 24 : Math.max(screenWidth * 0.25, reserved.left) + 24
  const frame = mobile && !adminPage && !devPage ? { width: 820, height: 420 } : FRAME
  return sheetLayout(frame, { left, right: 24, top: 48, bottom: 24 }, { sidePadding: 24 })
}

/**
 * The sheet's frame: veil behind as a sibling (a click on it closes), the sheet itself,
 * its title row, then the rows centred in what is left so a short page does not sit at the top.
 */
function Sheet({ title, onClose, closeText = '×', children }: {
  title: string; onClose: () => void; closeText?: string; children?: ReactEcs.JSX.Element | ReactEcs.JSX.Element[]
}) {
  const { scale: s, width, height, x, y } = layout()
  return <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute', position: { left: 0, top: 0 }, pointerFilter: 'none' }}>
    <UiEntity uiTransform={{ ...wholeCanvas(), pointerFilter: 'block' }} uiBackground={{ color: veil }} onMouseDown={onClose} />
    <UiEntity uiTransform={{ width, height, positionType: 'absolute', position: { left: x, top: y },
      padding: 24 * s, borderRadius: 10 * s, borderWidth: s, borderColor: goldLine, flexDirection: 'column', pointerFilter: 'block' }}
      uiBackground={{ color: sheet }}>
      <UiEntity uiTransform={{ width: '100%', height: Math.max(48, sheetCloseSize()) * s, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
        <Label value={title} font="serif" color={white} fontSize={30 * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: 400 * s, height: '100%', pointerFilter: 'none' }} />
        <SheetClose id={`sheet-close-${title}`} text={closeText} onClick={onClose} scale={s} />
      </UiEntity>
      <UiEntity uiTransform={{ width: '100%', flexGrow: 1, flexDirection: 'column', justifyContent: 'center', pointerFilter: 'none' }}>
        {children}
      </UiEntity>
    </UiEntity>
  </UiEntity>
}

/** One choice: its caption on the left, the control on the right. */
function Row({ caption, scale: s, height = ROW, last, children }: {
  caption: string; scale: number; height?: number; last?: boolean; children?: ReactEcs.JSX.Element | ReactEcs.JSX.Element[]
}) {
  return <UiEntity uiTransform={{ width: '100%', height: height * s, margin: { bottom: last ? 0 : (uiViewport().mobile ? 14 : GAP) * s }, flexDirection: 'row', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
    <Label value={caption} color={gold} fontSize={(uiViewport().mobile ? 18 : 13) * s} textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ width: CAPTION * s, height: '100%', flexShrink: 0, pointerFilter: 'none' }} />
    <UiEntity uiTransform={{ flexGrow: 1, height: '100%', flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
      {children}
    </UiEntity>
  </UiEntity>
}

/** Two or three buttons, one lit: the choice is whichever is gold. */
function Segmented({ id, options, value, onPick, scale: s }: {
  id: string; options: Array<{ id: string; label: string }>; value: string; onPick: (id: string) => void; scale: number
}) {
  return <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
    {options.map((o, i) => <UiEntity key={`${id}-${o.id}`} uiTransform={{ margin: { right: i < options.length - 1 ? 12 * s : 0 }, pointerFilter: 'none' }}>
      <Action id={`${id}-${o.id}`} text={o.label} onClick={() => onPick(o.id)} width={BUTTON.width} height={BUTTON.height} scale={s} fontSize={uiViewport().mobile ? 20 : BUTTON.font} accent="gold" active={value === o.id} />
    </UiEntity>)}
  </UiEntity>
}

function KeyCap({ keyName, what, scale: s, width }: { key?: string; keyName: string; what: string; scale: number; width: number }) {
  return <UiEntity uiTransform={{ width: width * s, height: 40 * s, flexDirection: 'row', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
    <UiEntity uiTransform={{ width: Math.max(40, 16 + keyName.length * 10) * s, height: 32 * s, borderRadius: 6 * s, borderWidth: s, borderColor: line, justifyContent: 'center', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}
      uiBackground={{ color: card }}>
      <Label value={keyName === 'Space' ? t('Space') : keyName} color={white} fontSize={13 * s} textAlign="middle-center" textWrap="nowrap"
        uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }} />
    </UiEntity>
    <Label value={t(what)} color={muted} fontSize={15 * s} textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ height: '100%', margin: { left: 10 * s }, flexGrow: 1, pointerFilter: 'none' }} />
  </UiEntity>
}

// --- developer and admin pages -----------------------------------------------------------

/** A developer row: what it is on the left, its buttons on the right. English only: ours alone. */
function DevRow({ text, scale: s, children }: { text: string; scale: number; children?: ReactEcs.JSX.Element | ReactEcs.JSX.Element[] }) {
  return <UiEntity uiTransform={{ width: '100%', height: 42 * s, margin: { bottom: 12 * s }, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
    <Label value={text} color={muted} fontSize={13 * s} textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ flexGrow: 1, height: '100%', pointerFilter: 'none' }} />
    <UiEntity uiTransform={{ flexDirection: 'row', flexShrink: 0, pointerFilter: 'none' }}>{children}</UiEntity>
  </UiEntity>
}

const Gap = ({ scale: s }: { scale: number }) => <UiEntity uiTransform={{ width: 8 * s, pointerFilter: 'none' }} />

/** For testing the pit's stars: a Legendary, level 10 copy of the weapon in hand, put in the bag. */
function grantTestWeapon() {
  addGear(getCommittedLoadout().weapon, MAX_RANK, MAX_LEVEL, undefined, true)
  flushHeroSave()
}

function DeveloperUi() {
  const settings = getSettings()
  const mobile = uiViewport().mobile
  const { scale: s } = layout()
  return <Sheet title="Developer" closeText="Back" onClose={() => { devPage = false }}>
    <DevRow text="Dungeon panel: seed, room counts, spawn markers, native camera." scale={s}>
      <Action id="settings-dev" text={settings.devTools ? 'Shown' : 'Hidden'} onClick={() => { setDevTools(!getSettings().devTools); flushHeroSave() }}
        width={110} height={34} scale={s} fontSize={12.5} accent="gold" active={settings.devTools} />
    </DevRow>
    {mobile && <DevRow text="Mobile taps: ground movement and enemy approach." scale={s}>
      <Action id="settings-mobile-tap" text={settings.mobileTapWorld ? 'Enabled' : 'Off'} onClick={() => { setMobileTapWorld(!getSettings().mobileTapWorld); flushHeroSave() }}
        width={110} height={34} scale={s} fontSize={12.5} accent="gold" active={settings.mobileTapWorld} />
    </DevRow>}
    <DevRow text={`Jump: ${levelById(getLobbyPick().level).name} (does not write clears)`} scale={s}>
      <Action id="settings-level-prev" text="Prev" onClick={() => cycleLobbyPickLevel(-1)} width={64} height={34} scale={s} fontSize={12.5} accent="gold" />
      <Gap scale={s} />
      <Action id="settings-level-next" text="Next" onClick={() => cycleLobbyPickLevel(1)} width={64} height={34} scale={s} fontSize={12.5} accent="gold" />
    </DevRow>
    <DevRow text={`Armoury: ${getUnlockedItems().length} loot item(s) owned`} scale={s}>
      <Action id="settings-armoury-all" text="Grant all" onClick={unlockAllWeapons} width={110} height={34} scale={s} fontSize={12.5} accent="gold" />
      <Gap scale={s} />
      <Action id="settings-armoury-none" text="Starter only" onClick={relockAllWeapons} width={110} height={34} scale={s} fontSize={12.5} accent="gold" />
    </DevRow>
    <DevRow text={`Purse: ${getLootState().coins} coins`} scale={s}>
      <Action id="settings-coins-add" text="+1000" onClick={() => { setCoins(getLootState().coins + 1000); flushHeroSave() }} width={110} height={34} scale={s} fontSize={12.5} accent="gold" />
      <Gap scale={s} />
      <Action id="settings-coins-add-many" text="+50000" onClick={() => { setCoins(getLootState().coins + 50000); flushHeroSave() }} width={110} height={34} scale={s} fontSize={12.5} accent="gold" />
      <Gap scale={s} />
      <Action id="settings-coins-none" text="Empty" onClick={() => { setCoins(0); flushHeroSave() }} width={110} height={34} scale={s} fontSize={12.5} accent="gold" />
    </DevRow>
    <DevRow text={`Tomes: ${tomeCounts().plain} · Mythic ${tomeCounts().mythic}`} scale={s}>
      <Action id="settings-test-weapon" text="Legendary Lv 10" onClick={grantTestWeapon} width={130} height={34} scale={s} fontSize={12.5} accent="gold" />
      <Gap scale={s} />
      <Action id="settings-tomes-add" text="+150 tomes" onClick={() => { addTomes(150); flushHeroSave() }} width={100} height={34} scale={s} fontSize={12.5} accent="gold" />
      <Gap scale={s} />
      <Action id="settings-mythic-add" text="+10 mythic" onClick={() => { addTomes(10, true); flushHeroSave() }} width={100} height={34} scale={s} fontSize={12.5} accent="gold" />
    </DevRow>
    <DevRow text={`Yuletide Slayer: ${getGravewatch().embers} embers (server test ledger)`} scale={s}>
      <Action id="settings-embers-add" text="+1000 embers" onClick={grantTestEmbers} width={110} height={34} scale={s} fontSize={12.5} accent="gold" />
      <Gap scale={s} />
      <Action id="settings-quest-reset" text={`Quest: chapter ${getGravewatch().quest + 1} · reset`} onClick={resetQuest} width={170} height={34} scale={s} fontSize={12.5} accent="gold" />
    </DevRow>
    <DevRow text={`The Rising: chapter ${chapterNumeral(getGravewatch().chapter)}, ${risingMasterName(getGravewatch().chapter)} · 9:15 start ${getGravewatch().auto ? 'automatic' : 'by hand'} · a win pays ${getGravewatch().prize}`} scale={s}>
      <Action id="settings-rising-open" text="Open" onClick={() => { risingPage = true }} width={110} height={34} scale={s} fontSize={12.5} accent="gold" />
    </DevRow>
    <DevRow text="Drop five mystery reward chests in the Great Hall" scale={s}>
      <Action id="settings-gift-drop" text="Drop chests" onClick={() => { devPage = false; closeSettings(); startGiftDrop() }} width={110} height={34} scale={s} fontSize={12.5} accent="gold" />
    </DevRow>
  </Sheet>
}

/** The master a chapter brings out, for the host's page. */
function risingMasterName(chapter: number): string {
  return RISING_BOSSES[Math.max(0, Math.min(RISING_BOSSES.length - 1, chapter - 1))].name
}

/**
 * The host's Rising page (developers): which chapter the clock has reached, whether 9:15
 * moves everyone on its own or waits for the host, what a win pays, and the launch itself,
 * armed to pay out or left as a rehearsal. The dials live on the host (src/raid/risingServer.ts).
 */
function RisingAdminUi() {
  const gw = getGravewatch()
  const { scale: s } = layout()
  const launch = (what: 'launch-cinematic' | 'launch-skip') => { risingPage = false; devPage = false; closeSettings(); gravewatchRising(what) }
  const setEmbers = () => {
    const n = Math.round(Number(embersDraft))
    if (!Number.isFinite(n) || n < 0) return
    gravewatchRising(`embers:${n}`)
    embersDraft = ''
    embersInput++
  }
  const sendGift = () => {
    const n = Math.round(Number(giftDraft || '300'))
    if (!Number.isFinite(n) || n <= 0) return
    gravewatchRising(`gift:${n}`)
    giftDraft = ''
    giftInput++
  }
  return <Sheet title="The Rising" closeText="Back" onClose={() => { risingPage = false }}>
    <DevRow text={`Chapter ${chapterNumeral(gw.chapter)}: ${risingMasterName(gw.chapter)} climbs out · the clock stands at "${gw.phase}" · ${gw.signed} signed up, ${gw.arena} in the yard`} scale={s} />
    <DevRow text="9:15 PM start: automatic moves everyone signed up on its own; by hand waits for your launch below (Play waits too)" scale={s}>
      <Action id="settings-rising-auto" text="Automatic" onClick={() => gravewatchRising('auto-on')} width={110} height={34} scale={s} fontSize={12.5} accent="gold" active={gw.auto} />
      <Gap scale={s} />
      <Action id="settings-rising-hand" text="By hand" onClick={() => gravewatchRising('auto-off')} width={110} height={34} scale={s} fontSize={12.5} accent="gold" active={!gw.auto} />
    </DevRow>
    <DevRow text={`A win pays ${gw.prize} embers to everyone in the yard (fighting pays ${GW_RISING_FIGHT_EMBERS} regardless)`} scale={s}>
      <Input key={`embers-input-${embersInput}`} placeholder={String(gw.prize)} fontSize={13 * s} color={white}
        onChange={(value) => { embersDraft = value }} onSubmit={setEmbers}
        uiTransform={{ width: 110 * s, height: 34 * s, padding: { left: 10 * s, right: 10 * s }, borderRadius: 4 * s, borderWidth: s, borderColor: line }}
        uiBackground={{ color: panel }} />
      <Gap scale={s} />
      <Action id="settings-rising-embers" text="Set" onClick={setEmbers} width={110} height={34} scale={s} fontSize={12.5} accent="gold" />
    </DevRow>
    <DevRow text={gw.phase === 'fight' ? 'Inside the night\'s window every launch pays out and counts as the week\'s Rising' : 'The next launch: a rehearsal pays nothing; armed, it pays embers and XP (on the day of a Rising it counts as the week\'s)'} scale={s}>
      <Action id="settings-rising-rehearse" text="Rehearsal" onClick={() => gravewatchRising('disarm')} width={110} height={34} scale={s} fontSize={12.5} accent="gold" active={!gw.armed} />
      <Gap scale={s} />
      <Action id="settings-rising-arm" text="Pays out" onClick={() => gravewatchRising('arm')} width={110} height={34} scale={s} fontSize={12.5} accent="gold" active={gw.armed} />
    </DevRow>
    <DevRow text="Gift embers to every wallet in the world right now (guests get none)" scale={s}>
      <Input key={`gift-input-${giftInput}`} placeholder="300" fontSize={13 * s} color={white}
        onChange={(value) => { giftDraft = value }} onSubmit={sendGift}
        uiTransform={{ width: 110 * s, height: 34 * s, padding: { left: 10 * s, right: 10 * s }, borderRadius: 4 * s, borderWidth: s, borderColor: line }}
        uiBackground={{ color: panel }} />
      <Gap scale={s} />
      <Action id="settings-rising-gift" text="Gift" onClick={sendGift} width={110} height={34} scale={s} fontSize={12.5} accent="gold" />
    </DevRow>
    <DevRow text="Launch now for everyone in the hall" scale={s}>
      <Action id="settings-rising-film" text="With film" onClick={() => launch('launch-cinematic')} width={110} height={34} scale={s} fontSize={12.5} accent="gold" />
      <Gap scale={s} />
      <Action id="settings-rising-skip" text="Skip film" onClick={() => launch('launch-skip')} width={110} height={34} scale={s} fontSize={12.5} accent="gold" />
    </DevRow>
  </Sheet>
}

function StreamerAdminUi() {
  const state = getGiftDropAdmin()
  const rowsPerPage = 5
  const pages = Math.max(1, Math.ceil(state.hosts.length / rowsPerPage))
  streamerPage = Math.max(0, Math.min(streamerPage, pages - 1))
  const first = streamerPage * rowsPerPage
  const hosts = state.hosts.slice(first, first + rowsPerPage)
  const submit = () => {
    addGiftDropHost(hostDraft.trim())
    hostDraft = ''
    hostInput++
  }
  const { scale: s } = layout()
  return <Sheet title="Streamer access" closeText="Back" onClose={() => { adminPage = false }}>
    <Label value="Wallets listed here get four Chest Party waves of ten chests every rolling 20 hours." color={muted} fontSize={12 * s}
      textAlign="middle-left" textWrap="nowrap" uiTransform={{ width: '100%', height: 20 * s, margin: { bottom: 12 * s }, flexShrink: 0, pointerFilter: 'none' }} />
    <UiEntity uiTransform={{ width: '100%', height: 40 * s, margin: { bottom: 16 * s }, flexDirection: 'row', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
      <Input key={`host-input-${hostInput}`} placeholder="0x wallet address" fontSize={13 * s} color={white}
        onChange={(value) => { hostDraft = value }} onSubmit={submit}
        uiTransform={{ height: 40 * s, flexGrow: 1, padding: { left: 12 * s, right: 12 * s }, borderRadius: 4 * s, borderWidth: s, borderColor: line }}
        uiBackground={{ color: panel }} />
      <Gap scale={s} />
      <Action id="streamer-admin-add" text="Add wallet" onClick={submit} width={110} height={40} scale={s} fontSize={13} accent="gold" />
    </UiEntity>
    <Label value={`STREAMERS · ${state.hosts.length}`} color={gold} fontSize={10 * s} textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 18 * s, margin: { bottom: 6 * s }, flexShrink: 0, pointerFilter: 'none' }} />
    {hosts.map((wallet) => <UiEntity key={wallet} uiTransform={{ width: '100%', height: 48 * s, margin: { bottom: 7 * s },
      padding: { left: 14 * s, right: 7 * s }, borderRadius: 4 * s, borderWidth: s, borderColor: line,
      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }} uiBackground={{ color: panel }}>
      <Label value={wallet} color={white} fontSize={12 * s} textAlign="middle-left" textWrap="nowrap"
        uiTransform={{ flexGrow: 1, height: '100%', pointerFilter: 'none' }} />
      <Action id={`streamer-remove-${wallet}`} text="Remove" onClick={() => removeGiftDropHost(wallet)}
        width={90} height={34} scale={s} fontSize={12.5} accent="gold" />
    </UiEntity>)}
    {state.hosts.length === 0 && <Label value="No streamer wallets added." color={muted} fontSize={13 * s} textAlign="middle-left"
      uiTransform={{ width: '100%', height: 44 * s, pointerFilter: 'none' }} />}
    {pages > 1 && <UiEntity uiTransform={{ width: '100%', height: 34 * s, flexDirection: 'row', justifyContent: 'flex-end', flexShrink: 0, pointerFilter: 'none' }}>
      <Action id="streamer-admin-previous" text="‹" onClick={() => { streamerPage = Math.max(0, streamerPage - 1) }}
        width={34} height={34} scale={s} disabled={streamerPage === 0} fontSize={22} accent="gold" />
      <Label value={`${first + 1}–${Math.min(first + rowsPerPage, state.hosts.length)} / ${state.hosts.length}`} color={muted} fontSize={12 * s}
        textAlign="middle-center" uiTransform={{ width: 100 * s, height: 34 * s, pointerFilter: 'none' }} />
      <Action id="streamer-admin-next" text="›" onClick={() => { streamerPage = Math.min(pages - 1, streamerPage + 1) }}
        width={34} height={34} scale={s} disabled={streamerPage >= pages - 1} fontSize={22} accent="gold" />
    </UiEntity>}
    <Label value={state.note} color={gold} fontSize={12 * s} textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 22 * s, margin: { top: 8 * s }, pointerFilter: 'none' }} />
  </Sheet>
}

// --- the sheet ------------------------------------------------------------------------------

export function SettingsUi() {
  const settings = getSettings()
  const developer = isDeveloper()
  const superAdmin = isSuperAdmin()
  const chestHost = getGiftDropAdmin().allowed
  if (adminPage && superAdmin) return <StreamerAdminUi />
  if (devPage && developer && risingPage) return <RisingAdminUi />
  if (devPage && developer) return <DeveloperUi />
  const tools = developer || superAdmin
  const { scale: s } = layout()
  const mobile = uiViewport().mobile
  if (mobile) return <Sheet title={t('Settings')} onClose={closeSettings}>
    <UiEntity uiTransform={{ width: '100%', height: 60 * s, margin: { bottom: 14 * s }, flexDirection: 'row', justifyContent: 'space-between', flexShrink: 0 }}>
      {(['display', 'controls', 'help'] as const).map((page) => <Action key={page} id={'mobile-settings-' + page}
        text={t(page === 'display' ? 'Settings' : page === 'controls' ? 'Controls' : 'Help')} width={244} height={52} scale={s} fontSize={21}
        accent="gold" active={mobileSettingsPage === page} onClick={() => { mobileSettingsPage = page }} />)}
    </UiEntity>
    {mobileSettingsPage === 'display' ? <UiEntity uiTransform={{ width: '100%', flexDirection: 'column' }}>
      <Row caption={t('LANGUAGE')} scale={s}><LanguageRow scale={s * 1.7} caption="none" /></Row>
      <Row caption={t('CAMERA')} scale={s}><Segmented id="mobile-camera" scale={s} value={settings.camera}
        onPick={(id) => setCameraPreference(id as typeof settings.camera)} options={CAMERA_OPTIONS.map(o => ({ id: o.id, label: t(o.name) }))} /></Row>
      <Row caption={t('BODY')} scale={s} last><Segmented id="mobile-body" scale={s} value={settings.nativeAvatar ? 'avatar' : 'hero'}
        onPick={(id) => { setNativeAvatar(id === 'avatar'); flushHeroSave() }} options={[{ id: 'hero', label: t('Hero body') }, { id: 'avatar', label: t('My avatar') }]} /></Row>
    </UiEntity> : mobileSettingsPage === 'controls' ? <UiEntity uiTransform={{ width: '100%', flexDirection: 'column' }}>
      <Label value="Move with the left joystick." fontSize={23 * s} color={white} textAlign="middle-left" uiTransform={{ width: '100%', height: 54 * s }} />
      <Label value="Tap or hold LIGHT / HEAVY to attack." fontSize={23 * s} color={white} textAlign="middle-left" uiTransform={{ width: '100%', height: 54 * s }} />
      <Label value="Tap a skill icon to use it. The number shows its cooldown." fontSize={21 * s} color={muted} textAlign="middle-left" textWrap="wrap" uiTransform={{ width: '100%', height: 72 * s }} />
    </UiEntity> : <UiEntity uiTransform={{ width: '100%', flexDirection: 'column' }}>
      <Row caption={t('FEEDBACK')} scale={s}>
        <Action id="mobile-feedback" text={t('Leave feedback')} onClick={() => { closeSettings(); openFeedbackForm() }} width={270} height={56} scale={s} fontSize={20} accent="gold" />
        {!feedbackComplete() && <Action id="mobile-feedback-steps" text={t('The wearable steps')} onClick={() => { closeSettings(); showFeedbackNotice() }} width={270} height={56} scale={s} fontSize={19} accent="gold" />}
      </Row>
      {chestHost && <Action id="mobile-chest-party" text="Chest Party" onClick={() => { closeSettings(); startGiftDrop() }} width={270} height={56} scale={s} fontSize={20} accent="gold" />}
      {chestHost && <Action id="mobile-start-raid" text="Start raid" onClick={() => { closeSettings(); startStreamerRaid() }} width={270} height={56} scale={s} fontSize={20} accent="gold" />}
      {tools && <Row caption="TOOLS" scale={s} last>
        {developer && <Action id="mobile-dev" text="Developer" onClick={() => { devPage = true }} width={270} height={56} scale={s} fontSize={20} accent="gold" />}
        {superAdmin && <Action id="mobile-admin" text="Streamers" onClick={() => { adminPage = true }} width={270} height={56} scale={s} fontSize={20} accent="gold" />}
      </Row>}
    </UiEntity>}
  </Sheet>
  // Three key caps to a line, with a little slack so rounding never pushes the third one down.
  const capWidth = Math.floor((FRAME.width - 48 - CAPTION) / 3) - 6

  return <Sheet title={t('Settings')} onClose={() => { closeSettings() }}>
    <Row caption={t('LANGUAGE')} scale={s}>
      <LanguageRow scale={s * 1.4} caption="none" />
    </Row>
    <Row caption={t('CAMERA')} scale={s}>
      <Segmented id="camera" scale={s} value={settings.camera} onPick={(id) => setCameraPreference(id as typeof settings.camera)}
        options={CAMERA_OPTIONS.map((o) => ({ id: o.id, label: t(o.name) }))} />
      {/* The kick on impacts is the overhead camera's, and not for everyone: one button turns it off. */}
      <UiEntity uiTransform={{ width: 12 * s, pointerFilter: 'none' }} />
      <Action id="settings-shake" text={settings.cameraShake ? t('Shake: on') : t('Shake: off')} onClick={() => { setCameraShake(!getSettings().cameraShake); flushHeroSave() }}
        width={BUTTON.width} height={BUTTON.height} scale={s} fontSize={BUTTON.font} accent="gold" active={settings.cameraShake} />
    </Row>
    <Row caption={t('BODY')} scale={s}>
      <Segmented id="body" scale={s} value={settings.nativeAvatar ? 'avatar' : 'hero'}
        onPick={(id) => { setNativeAvatar(id === 'avatar'); flushHeroSave() }}
        options={[{ id: 'hero', label: t('Hero body') }, { id: 'avatar', label: t('My avatar') }]} />
    </Row>
    <Row caption={t('CONTROLS')} scale={s} height={80}>
      <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', flexWrap: 'wrap', pointerFilter: 'none' }}>
        {CONTROLS.filter(([, what]) => !mobile || (what !== 'Guard' && what !== 'Roll'))
          .map(([key, what], i) => <KeyCap key={`ctl-${i}`} keyName={key} what={what} scale={s} width={capWidth} />)}
      </UiEntity>
    </Row>
    <Row caption={t('FEEDBACK')} scale={s} last={!chestHost && !tools}>
      <Action id="settings-leave-feedback" text={t('Leave feedback')} onClick={() => { closeSettings(); openFeedbackForm() }} width={BUTTON.width} height={BUTTON.height} scale={s} fontSize={BUTTON.font} accent="gold" />
      {getFeedbackStatus().known && !feedbackComplete() && <UiEntity uiTransform={{ width: 12 * s, pointerFilter: 'none' }} />}
      {getFeedbackStatus().known && !feedbackComplete() && <Action id="settings-feedback-steps" text={t('The wearable steps')} onClick={() => { closeSettings(); showFeedbackNotice() }} width={BUTTON.width} height={BUTTON.height} scale={s} fontSize={BUTTON.font} accent="gold" />}
    </Row>
    {chestHost && <Row caption="STREAMER" scale={s} last={!tools}>
      <Action id="settings-host-start-raid" text="Start raid" onClick={() => { closeSettings(); startStreamerRaid() }} width={BUTTON.width} height={BUTTON.height} scale={s} fontSize={BUTTON.font} accent="gold" />
      <Action id="settings-host-gift-drop" text="Chest Party" onClick={() => { closeSettings(); startGiftDrop() }} width={BUTTON.width} height={BUTTON.height} scale={s} fontSize={BUTTON.font} accent="gold" />
    </Row>}
    {tools && <Row caption="TOOLS" scale={s} last>
      {developer && <Action id="settings-developer" text="Developer ›" onClick={() => { devPage = true }} width={BUTTON.width} height={BUTTON.height} scale={s} fontSize={BUTTON.font} accent="gold" />}
      {developer && superAdmin && <UiEntity uiTransform={{ width: 12 * s, pointerFilter: 'none' }} />}
      {superAdmin && <Action id="settings-streamer-admin" text="Streamers ›" onClick={() => { adminPage = true }} width={BUTTON.width} height={BUTTON.height} scale={s} fontSize={BUTTON.font} accent="gold" />}
    </Row>}
  </Sheet>
}
