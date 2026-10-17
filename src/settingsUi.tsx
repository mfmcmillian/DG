// The settings sheet: one row per choice, a caption on the left and the
// choice itself on the right, nothing to read. Language flags, the camera,
// the body the hero fights in, the keys. Developer and admin tools live on
// their own pages behind one button each, so a player never sees them.
// Same dark sheet as the Inventory; a click outside it closes it.

import ReactEcs, { Input, Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { sheetLayout, uiViewport, wholeCanvas } from './uiScale'
import { menuColors, MenuAction as Action } from './menuUi'
import { CAMERA_OPTIONS, closeSettings, getSettings, setCameraPreference, setDevTools, setMobileTapWorld, setNativeAvatar } from './settings'
import { getUnlockedItems, relockAllWeapons, unlockAllWeapons } from './inventory'
import { isDeveloper, isSuperAdmin } from './devAccess'
import { flushHeroSave } from './heroSave'
import { getLootState, setCoins } from './loot'
import { cycleLobbyPickLevel, getLobbyPick } from './party'
import { LEVELS } from './shared/levels'
import { t } from './i18n'
import { LanguageRow } from './languageUi'
import { getGravewatch, grantTestEmbers, gravewatchRising } from './gravewatch'
import { addGiftDropHost, getGiftDropAdmin, removeGiftDropHost, startGiftDrop } from './giftDrop'

const { white, muted, gold, panel, card, line, goldLine } = menuColors
const veil = Color4.create(0.01, 0.02, 0.03, 0.62)
const sheet = Color4.create(0.025, 0.045, 0.07, 0.97)
const FRAME = { width: 540, height: 0 }
const ROW = 40
const GAP = 12
const CAPTION = 96

/** The keys, for anyone who missed them in the yard. */
const CONTROLS: Array<[string, string]> = [
  ['E', 'Light hit'], ['F', 'Heavy hit'], ['Space', 'Guard'], ['Ctrl', 'Roll'], ['1-4', 'Skills'], ['E', 'Talk']
]
let adminPage = false
let devPage = false
let hostDraft = ''
let hostInput = 0
let streamerPage = 0

/** In virtual pixels of the UI root (uiScale.ts): the sheet fits the room the screen has, and never grows past its drawn size. */
function layout(height: number) {
  return sheetLayout({ width: FRAME.width, height }, { left: 24, right: 24, top: 48, bottom: 24 }, { maxScale: 1, sidePadding: 24 })
}

/** The sheet's frame: veil behind as a sibling (a click on it closes), the sheet itself, its title row. */
function Sheet({ height, title, onClose, closeText = '×', children }: {
  height: number; title: string; onClose: () => void; closeText?: string; children?: ReactEcs.JSX.Element | ReactEcs.JSX.Element[]
}) {
  const { scale: s, width, height: h, x, y } = layout(height)
  return <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute', position: { left: 0, top: 0 }, pointerFilter: 'none' }}>
    <UiEntity uiTransform={{ ...wholeCanvas(), pointerFilter: 'block' }} uiBackground={{ color: veil }} onMouseDown={onClose} />
    <UiEntity uiTransform={{ width, height: h, positionType: 'absolute', position: { left: x, top: y },
      padding: 24 * s, borderRadius: 10 * s, borderWidth: s, borderColor: goldLine, flexDirection: 'column', pointerFilter: 'block' }}
      uiBackground={{ color: sheet }}>
      <UiEntity uiTransform={{ width: '100%', height: 40 * s, margin: { bottom: 16 * s }, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
        <Label value={title} font="serif" color={white} fontSize={24 * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: 300 * s, height: '100%', pointerFilter: 'none' }} />
        <Action id={`sheet-close-${title}`} text={closeText} onClick={onClose} width={closeText === '×' ? 36 : 80} height={36} scale={s} fontSize={closeText === '×' ? 22 : 13} accent="gold" />
      </UiEntity>
      {children}
    </UiEntity>
  </UiEntity>
}

/** One choice: its caption on the left, the control on the right. */
function Row({ caption, scale: s, height = ROW, last, children }: {
  caption: string; scale: number; height?: number; last?: boolean; children?: ReactEcs.JSX.Element | ReactEcs.JSX.Element[]
}) {
  return <UiEntity uiTransform={{ width: '100%', height: height * s, margin: { bottom: last ? 0 : GAP * s }, flexDirection: 'row', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
    <Label value={caption} color={gold} fontSize={10 * s} textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ width: CAPTION * s, height: '100%', flexShrink: 0, pointerFilter: 'none' }} />
    <UiEntity uiTransform={{ flexGrow: 1, height: '100%', flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
      {children}
    </UiEntity>
  </UiEntity>
}

/** Two or three buttons, one lit: the choice is whichever is gold. */
function Segmented({ id, options, value, onPick, scale: s, width = 120 }: {
  id: string; options: Array<{ id: string; label: string }>; value: string; onPick: (id: string) => void; scale: number; width?: number
}) {
  return <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
    {options.map((o, i) => <UiEntity key={`${id}-${o.id}`} uiTransform={{ margin: { right: i < options.length - 1 ? 8 * s : 0 }, pointerFilter: 'none' }}>
      <Action id={`${id}-${o.id}`} text={o.label} onClick={() => onPick(o.id)} width={width} height={36} scale={s} fontSize={13} accent="gold" active={value === o.id} />
    </UiEntity>)}
  </UiEntity>
}

function KeyCap({ keyName, what, scale: s, width }: { key?: string; keyName: string; what: string; scale: number; width: number }) {
  return <UiEntity uiTransform={{ width: width * s, height: 26 * s, flexDirection: 'row', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
    <UiEntity uiTransform={{ width: Math.max(28, 10 + keyName.length * 8) * s, height: 22 * s, borderRadius: 4 * s, borderWidth: s, borderColor: line, justifyContent: 'center', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}
      uiBackground={{ color: card }}>
      <Label value={keyName === 'Space' ? t('Space') : keyName} color={white} fontSize={10.5 * s} textAlign="middle-center" textWrap="nowrap"
        uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }} />
    </UiEntity>
    <Label value={t(what)} color={muted} fontSize={11.5 * s} textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ height: '100%', margin: { left: 6 * s }, flexGrow: 1, pointerFilter: 'none' }} />
  </UiEntity>
}

// --- developer and admin pages -----------------------------------------------------------

/** A developer row: what it is on the left, its buttons on the right. English only: ours alone. */
function DevRow({ text, scale: s, children }: { text: string; scale: number; children?: ReactEcs.JSX.Element | ReactEcs.JSX.Element[] }) {
  return <UiEntity uiTransform={{ width: '100%', height: 38 * s, margin: { bottom: 8 * s }, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
    <Label value={text} color={muted} fontSize={11.5 * s} textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ flexGrow: 1, height: '100%', pointerFilter: 'none' }} />
    <UiEntity uiTransform={{ flexDirection: 'row', flexShrink: 0, pointerFilter: 'none' }}>{children}</UiEntity>
  </UiEntity>
}

const Gap = ({ scale: s }: { scale: number }) => <UiEntity uiTransform={{ width: 8 * s, pointerFilter: 'none' }} />

function DeveloperUi() {
  const settings = getSettings()
  const mobile = uiViewport().mobile
  const rows = 7 + (mobile ? 1 : 0)
  const { scale: s } = layout(48 + 56 + rows * 46)
  return <Sheet height={48 + 56 + rows * 46} title="Developer" closeText="Back" onClose={() => { devPage = false }}>
    <DevRow text="Dungeon panel: seed, room counts, spawn markers, native camera." scale={s}>
      <Action id="settings-dev" text={settings.devTools ? 'Shown' : 'Hidden'} onClick={() => { setDevTools(!getSettings().devTools); flushHeroSave() }}
        width={110} height={34} scale={s} fontSize={12.5} accent="gold" active={settings.devTools} />
    </DevRow>
    {mobile && <DevRow text="Mobile taps: ground movement and enemy approach." scale={s}>
      <Action id="settings-mobile-tap" text={settings.mobileTapWorld ? 'Enabled' : 'Off'} onClick={() => { setMobileTapWorld(!getSettings().mobileTapWorld); flushHeroSave() }}
        width={110} height={34} scale={s} fontSize={12.5} accent="gold" active={settings.mobileTapWorld} />
    </DevRow>}
    <DevRow text={`Jump: ${LEVELS[getLobbyPick().level]?.name ?? ''} (does not write clears)`} scale={s}>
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
      <Action id="settings-coins-none" text="Empty" onClick={() => { setCoins(0); flushHeroSave() }} width={110} height={34} scale={s} fontSize={12.5} accent="gold" />
    </DevRow>
    <DevRow text={`Gravewatch: ${getGravewatch().embers} embers (server test ledger)`} scale={s}>
      <Action id="settings-embers-add" text="+1000 embers" onClick={grantTestEmbers} width={110} height={34} scale={s} fontSize={12.5} accent="gold" />
    </DevRow>
    <DevRow text="Launch the Rising for everyone eligible in the hall" scale={s}>
      <Action id="settings-rising-film" text="With film" onClick={() => { devPage = false; closeSettings(); gravewatchRising('launch-cinematic') }} width={110} height={34} scale={s} fontSize={12.5} accent="gold" />
      <Gap scale={s} />
      <Action id="settings-rising-skip" text="Skip film" onClick={() => { devPage = false; closeSettings(); gravewatchRising('launch-skip') }} width={110} height={34} scale={s} fontSize={12.5} accent="gold" />
    </DevRow>
    <DevRow text="Drop five mystery reward chests in the Great Hall" scale={s}>
      <Action id="settings-gift-drop" text="Drop chests" onClick={() => { devPage = false; closeSettings(); startGiftDrop() }} width={110} height={34} scale={s} fontSize={12.5} accent="gold" />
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
  const height = 48 + 56 + 32 + 56 + 24 + rowsPerPage * 55 + 34 + 30
  const { scale: s } = layout(height)
  return <Sheet height={height} title="Streamer access" closeText="Back" onClose={() => { adminPage = false }}>
    <Label value="Wallets listed here get one Chest Party launch every rolling 24 hours." color={muted} fontSize={12 * s}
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
  const chestHost = !developer && getGiftDropAdmin().allowed
  if (adminPage && superAdmin) return <StreamerAdminUi />
  if (devPage && developer) return <DeveloperUi />
  const tools = developer || superAdmin
  const rows = 4 + (chestHost ? 1 : 0) + (tools ? 1 : 0)
  // Padding, title row, the rows (the keys row is two lines tall) and the gaps between them.
  const height = 48 + 56 + rows * ROW + 24 + (rows - 1) * GAP
  const { scale: s } = layout(height)
  const inner = FRAME.width - 48 - CAPTION
  const capWidth = Math.floor(inner / 3)

  return <Sheet height={height} title={t('Settings')} onClose={() => { closeSettings() }}>
    <Row caption={t('LANGUAGE')} scale={s}>
      <LanguageRow scale={s} caption="none" />
    </Row>
    <Row caption={t('CAMERA')} scale={s}>
      <Segmented id="camera" scale={s} value={settings.camera} onPick={(id) => setCameraPreference(id as typeof settings.camera)}
        options={CAMERA_OPTIONS.map((o) => ({ id: o.id, label: t(o.name) }))} />
    </Row>
    <Row caption={t('BODY')} scale={s}>
      <Segmented id="body" scale={s} value={settings.nativeAvatar ? 'avatar' : 'hero'}
        onPick={(id) => { setNativeAvatar(id === 'avatar'); flushHeroSave() }}
        options={[{ id: 'hero', label: t('Hero body') }, { id: 'avatar', label: t('My avatar') }]} />
    </Row>
    <Row caption={t('CONTROLS')} scale={s} height={ROW + 24} last={!chestHost && !tools}>
      <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', flexWrap: 'wrap', pointerFilter: 'none' }}>
        {CONTROLS.map(([key, what], i) => <KeyCap key={`ctl-${i}`} keyName={key} what={what} scale={s} width={capWidth} />)}
      </UiEntity>
    </Row>
    {chestHost && <Row caption="ADMIN" scale={s} last={!tools}>
      <Action id="settings-host-gift-drop" text="Chest Party" onClick={() => { closeSettings(); startGiftDrop() }} width={120} height={36} scale={s} fontSize={13} accent="gold" />
    </Row>}
    {tools && <Row caption="TOOLS" scale={s} last>
      {developer && <Action id="settings-developer" text="Developer ›" onClick={() => { devPage = true }} width={120} height={36} scale={s} fontSize={13} accent="gold" />}
      {developer && superAdmin && <Gap scale={s} />}
      {superAdmin && <Action id="settings-streamer-admin" text="Streamers ›" onClick={() => { adminPage = true }} width={120} height={36} scale={s} fontSize={13} accent="gold" />}
    </Row>}
  </Sheet>
}
