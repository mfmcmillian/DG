// The settings sheet: language, camera choice and the developer panel switch. Same
// dark sheet, gold rule and flat buttons as the lobby.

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
const FRAME = { width: 680, height: 640 }

/** The keys, for anyone who missed them in the yard. */
const CONTROLS: Array<[string, string]> = [
  ['E', 'Light blow'], ['F', 'Heavy blow'], ['Space', 'Guard'], ['Ctrl', 'Roll'], ['1-4', 'Skills'], ['E', 'Hold, near folk or the upgrade pit']
]
let hovered = ''
let adminPage = false
let hostDraft = ''
let hostInput = 0
let streamerPage = 0

/** In virtual pixels of the UI root (uiScale.ts): the sheet fits the room the screen has, and never grows past its drawn size. */
function layout(extra = 0) {
  return sheetLayout({ width: FRAME.width, height: FRAME.height + extra }, { left: 24, right: 24, top: 48, bottom: 24 }, { maxScale: 1 })
}

function Heading({ title, scale: s }: { title: string; scale: number }) {
  return <Label value={title} color={gold} fontSize={11 * s} textAlign="middle-left" textWrap="nowrap"
    uiTransform={{ width: '100%', height: 20 * s, margin: { bottom: 6 * s }, flexShrink: 0, pointerFilter: 'none' }} />
}

function StreamerAdminUi() {
  const state = getGiftDropAdmin()
  const { scale: s, width, height, x, y } = layout()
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
  return <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute', position: { left: 0, top: 0 }, pointerFilter: 'none' }}>
    <UiEntity uiTransform={wholeCanvas()} uiBackground={{ color: veil }} />
    <UiEntity uiTransform={{ width, height, positionType: 'absolute', position: { left: x, top: y },
      padding: { left: 40 * s, right: 40 * s, top: 28 * s, bottom: 28 * s }, borderRadius: 6 * s, borderWidth: s, borderColor: goldLine,
      flexDirection: 'column', pointerFilter: 'none' }} uiBackground={{ color: sheet }}>
      <UiEntity uiTransform={{ width: '100%', height: 62 * s, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', flexShrink: 0, pointerFilter: 'none' }}>
        <UiEntity uiTransform={{ flexDirection: 'column', pointerFilter: 'none' }}>
          <Label value="SUPER ADMIN" color={gold} fontSize={11 * s} textAlign="middle-left" textWrap="nowrap"
            uiTransform={{ width: 420 * s, height: 18 * s, pointerFilter: 'none' }} />
          <Label value="Streamer access" font="serif" color={white} fontSize={32 * s} textAlign="middle-left" textWrap="nowrap"
            uiTransform={{ width: 420 * s, height: 42 * s, pointerFilter: 'none' }} />
        </UiEntity>
        <Action id="streamer-admin-back" text="Back" onClick={() => { adminPage = false }} width={88} height={38} scale={s} fontSize={14} accent="gold" />
      </UiEntity>
      <UiEntity uiTransform={{ width: 240 * s, height: 2 * s, margin: { bottom: 18 * s }, flexShrink: 0, pointerFilter: 'none' }} uiBackground={{ color: gold }} />
      <Label value="Wallets listed here get one Chest Party launch every rolling 24 hours." color={muted} fontSize={13 * s}
        textAlign="middle-left" textWrap="nowrap" uiTransform={{ width: '100%', height: 24 * s, margin: { bottom: 12 * s }, pointerFilter: 'none' }} />
      <UiEntity uiTransform={{ width: '100%', height: 44 * s, margin: { bottom: 16 * s }, flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
        <Input key={`host-input-${hostInput}`} placeholder="0x wallet address" fontSize={13 * s} color={white}
          onChange={(value) => { hostDraft = value }} onSubmit={submit}
          uiTransform={{ height: 40 * s, flexGrow: 1, padding: { left: 12 * s, right: 12 * s }, borderRadius: 4 * s, borderWidth: s, borderColor: line }}
          uiBackground={{ color: panel }} />
        <UiEntity uiTransform={{ width: 10 * s, pointerFilter: 'none' }} />
        <Action id="streamer-admin-add" text="Add wallet" onClick={submit} width={124} height={40} scale={s} fontSize={14} accent="gold" />
      </UiEntity>
      <Heading title={`STREAMERS · ${state.hosts.length}`} scale={s} />
      {hosts.map((wallet) => <UiEntity key={wallet} uiTransform={{ width: '100%', height: 48 * s, margin: { bottom: 7 * s },
        padding: { left: 14 * s, right: 7 * s }, borderRadius: 4 * s, borderWidth: s, borderColor: line,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }} uiBackground={{ color: panel }}>
        <Label value={wallet} color={white} fontSize={13 * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ flexGrow: 1, height: '100%', pointerFilter: 'none' }} />
        <Action id={`streamer-remove-${wallet}`} text="Remove" onClick={() => removeGiftDropHost(wallet)}
          width={96} height={34} scale={s} fontSize={13} accent="gold" />
      </UiEntity>)}
      {state.hosts.length === 0 && <Label value="No streamer wallets added." color={muted} fontSize={14 * s} textAlign="middle-left"
        uiTransform={{ width: '100%', height: 44 * s, pointerFilter: 'none' }} />}
      {pages > 1 && <UiEntity uiTransform={{ width: '100%', height: 34 * s, flexDirection: 'row', justifyContent: 'flex-end', flexShrink: 0, pointerFilter: 'none' }}>
        <Action id="streamer-admin-previous" text="‹" onClick={() => { streamerPage = Math.max(0, streamerPage - 1) }}
          width={34} height={34} scale={s} disabled={streamerPage === 0} fontSize={24} accent="gold" />
        <Label value={`${first + 1}–${Math.min(first + rowsPerPage, state.hosts.length)} / ${state.hosts.length}`} color={muted} fontSize={13 * s}
          uiTransform={{ width: 100 * s, height: 34 * s, pointerFilter: 'none' }} />
        <Action id="streamer-admin-next" text="›" onClick={() => { streamerPage = Math.min(pages - 1, streamerPage + 1) }}
          width={34} height={34} scale={s} disabled={streamerPage >= pages - 1} fontSize={24} accent="gold" />
      </UiEntity>}
      <Label value={state.note} color={gold} fontSize={12 * s} textAlign="middle-left" textWrap="nowrap"
        uiTransform={{ width: '100%', height: 22 * s, margin: { top: 8 * s }, pointerFilter: 'none' }} />
    </UiEntity>
  </UiEntity>
}

export function SettingsUi() {
  const settings = getSettings()
  // The DEVELOPER heading is ours alone (preview or a listed wallet); its
  // jump and armoury rows only show with the panel switched on.
  const developer = isDeveloper()
  const superAdmin = isSuperAdmin()
  const dev = developer && settings.devTools
  const giftAdmin = getGiftDropAdmin()
  const chestHost = !developer && giftAdmin.allowed
  if (adminPage && superAdmin) return <StreamerAdminUi />
  const mobile = uiViewport().mobile
  const { scale: s, width, height, x, y, inner } = layout((developer ? 80 + (dev ? (mobile ? 350 : 300) : 0) : 0) + (superAdmin ? 80 : 0) + (chestHost ? 90 : 0))
  return <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute', position: { left: 0, top: 0 }, pointerFilter: 'none' }}>
    <UiEntity uiTransform={wholeCanvas()} uiBackground={{ color: veil }} />
    <UiEntity uiTransform={{ width, height, positionType: 'absolute', position: { left: x, top: y },
      padding: { left: 40 * s, right: 40 * s, top: 28 * s, bottom: 28 * s }, borderRadius: 6 * s, borderWidth: s, borderColor: goldLine,
      flexDirection: 'column', pointerFilter: 'none' }}
      uiBackground={{ color: sheet }}>
      <UiEntity uiTransform={{ width: '100%', height: 62 * s, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', flexShrink: 0, pointerFilter: 'none' }}>
        <UiEntity uiTransform={{ flexDirection: 'column', pointerFilter: 'none' }}>
          <Label value="DUNGEONS OF ANTROM" color={gold} fontSize={11 * s} textAlign="middle-left" textWrap="nowrap"
            uiTransform={{ width: 300 * s, height: 18 * s, flexShrink: 0, pointerFilter: 'none' }} />
          <Label value={t('Settings')} font="serif" color={white} fontSize={32 * s} textAlign="middle-left" textWrap="nowrap"
            uiTransform={{ width: 300 * s, height: 42 * s, flexShrink: 0, pointerFilter: 'none' }} />
        </UiEntity>
        <Action id="settings-close" text="×" onClick={closeSettings} width={38} height={38} scale={s} fontSize={26} accent="gold" />
      </UiEntity>
      <UiEntity uiTransform={{ width: 200 * s, height: 2 * s, margin: { bottom: 18 * s }, flexShrink: 0, pointerFilter: 'none' }}
        uiBackground={{ color: gold }} />

      <Heading title={t('LANGUAGE')} scale={s} />
      <UiEntity uiTransform={{ width: '100%', height: 36 * s, margin: { bottom: 16 * s }, flexDirection: 'row', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
        <LanguageRow scale={s} />
      </UiEntity>

      <Heading title={t('CONTROLS')} scale={s} />
      <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', flexWrap: 'wrap', margin: { bottom: 12 * s }, flexShrink: 0, pointerFilter: 'none' }}>
        {CONTROLS.map(([key, what], i) => <UiEntity key={`ctl-${i}`} uiTransform={{ width: (i === CONTROLS.length - 1 ? inner : inner / 3) * s, height: 26 * s, flexDirection: 'row', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
          <UiEntity uiTransform={{ width: Math.max(28, 10 + key.length * 8) * s, height: 20 * s, borderRadius: 4 * s, borderWidth: s, borderColor: line, justifyContent: 'center', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}
            uiBackground={{ color: card }}>
            <Label value={key === 'Space' ? t('Space') : key} color={white} fontSize={10.5 * s} textAlign="middle-center" textWrap="nowrap"
              uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }} />
          </UiEntity>
          <Label value={t(what)} color={muted} fontSize={11.5 * s} textAlign="middle-left" textWrap="nowrap"
            uiTransform={{ height: '100%', margin: { left: 6 * s }, flexGrow: 1, pointerFilter: 'none' }} />
        </UiEntity>)}
      </UiEntity>

      <Heading title={t('CAMERA')} scale={s} />
      {CAMERA_OPTIONS.map((option) => {
        const active = settings.camera === option.id
        const key = `camera-${option.id}`
        const hover = hovered === key
        return <UiEntity key={key} uiTransform={{ width: '100%', height: 64 * s, margin: { bottom: 8 * s }, padding: { left: 16 * s, right: 16 * s },
          borderRadius: 4 * s, borderWidth: s, borderColor: active ? gold : hover ? goldLine : line, flexDirection: 'column', justifyContent: 'center',
          flexShrink: 0, pointerFilter: 'block' }}
          uiBackground={{ color: active ? Color4.create(0.16, 0.12, 0.06, 0.96) : hover ? card : panel }}
          onMouseEnter={() => { hovered = key }} onMouseLeave={() => { if (hovered === key) hovered = '' }}
          onMouseDown={() => { hovered = ''; setCameraPreference(option.id) }}>
          <UiEntity uiTransform={{ width: '100%', height: 24 * s, flexDirection: 'row', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
            <Label value={t(option.name)} font="serif" color={active ? gold : white} fontSize={18 * s} textAlign="middle-left" textWrap="nowrap"
              uiTransform={{ width: (inner - 140) * s, height: '100%', pointerFilter: 'none' }} />
            <Label value={active ? t('Selected') : ''} color={gold} fontSize={11 * s} textAlign="middle-right" textWrap="nowrap"
              uiTransform={{ width: 100 * s, height: '100%', pointerFilter: 'none' }} />
          </UiEntity>
          <Label value={t(option.blurb)} color={muted} fontSize={11.5 * s} textAlign="middle-left" textWrap="nowrap"
            uiTransform={{ width: '100%', height: 18 * s, flexShrink: 0, pointerFilter: 'none' }} />
        </UiEntity>
      })}

      <UiEntity uiTransform={{ width: '100%', height: 20 * s, margin: { top: 10 * s }, flexShrink: 0, pointerFilter: 'none' }}>
        <Heading title={t('HERO')} scale={s} />
      </UiEntity>
      <UiEntity uiTransform={{ width: '100%', height: 44 * s, margin: { top: 6 * s }, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
        <Label value={t('Fight as your own avatar (experimental). Your clips play on it; the weapon rides its hand.')} color={muted} fontSize={11.5 * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: (inner - 150) * s, height: '100%', pointerFilter: 'none' }} />
        <Action id="settings-native" text={settings.nativeAvatar ? t('My avatar') : t('Hero body')} onClick={() => {
          setNativeAvatar(!getSettings().nativeAvatar)
          flushHeroSave()
        }}
          width={136} height={38} scale={s} fontSize={13} accent="gold" active={settings.nativeAvatar} />
      </UiEntity>

      {chestHost && <UiEntity uiTransform={{ width: '100%', height: 20 * s, margin: { top: 10 * s }, flexShrink: 0, pointerFilter: 'none' }}>
        <Heading title="ADMIN" scale={s} />
      </UiEntity>}
      {chestHost && <UiEntity uiTransform={{ width: '100%', height: 54 * s, margin: { top: 6 * s }, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
        <Label value="Launch five mystery reward chests in the Great Hall. Available once every 24 hours." color={muted} fontSize={11.5 * s} textAlign="middle-left" textWrap="wrap"
          uiTransform={{ width: (inner - 150) * s, height: '100%', pointerFilter: 'none' }} />
        <Action id="settings-host-gift-drop" text="Chest Party" onClick={() => { closeSettings(); startGiftDrop() }} width={136} height={38} scale={s} fontSize={13} accent="gold" />
      </UiEntity>}

      {superAdmin && <UiEntity uiTransform={{ width: '100%', height: 20 * s, margin: { top: 10 * s }, flexShrink: 0, pointerFilter: 'none' }}>
        <Heading title="SUPER ADMIN" scale={s} />
      </UiEntity>}
      {superAdmin && <UiEntity uiTransform={{ width: '100%', height: 44 * s, margin: { top: 6 * s }, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
        <Label value="Add or remove wallets allowed to launch a daily Chest Party." color={muted} fontSize={11.5 * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: (inner - 150) * s, height: '100%', pointerFilter: 'none' }} />
        <Action id="settings-streamer-admin" text="Manage" onClick={() => { adminPage = true }} width={136} height={38} scale={s} fontSize={13} accent="gold" />
      </UiEntity>}

      {developer && <UiEntity uiTransform={{ width: '100%', height: 20 * s, margin: { top: 10 * s }, flexShrink: 0, pointerFilter: 'none' }}>
        <Heading title="DEVELOPER" scale={s} />
      </UiEntity>}
      {developer && <UiEntity uiTransform={{ width: '100%', height: 44 * s, margin: { top: 6 * s }, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
        <Label value="Dungeon panel: seed, room counts, spawn markers and the native camera." color={muted} fontSize={11.5 * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: (inner - 150) * s, height: '100%', pointerFilter: 'none' }} />
        <Action id="settings-dev" text={settings.devTools ? 'Shown' : 'Hidden'} onClick={() => {
          setDevTools(!getSettings().devTools)
          flushHeroSave()
        }}
          width={136} height={38} scale={s} fontSize={13} accent="gold" active={settings.devTools} />
      </UiEntity>}

      {dev && mobile && <UiEntity uiTransform={{ width: '100%', height: 44 * s, margin: { top: 6 * s }, flexDirection: 'row',
        alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
        <Label value="Mobile taps: ground movement and enemy approach." color={muted} fontSize={11.5 * s}
          textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: (inner - 150) * s, height: '100%', pointerFilter: 'none' }} />
        <Action id="settings-mobile-tap" text={settings.mobileTapWorld ? 'Enabled' : 'Off'} onClick={() => {
          setMobileTapWorld(!getSettings().mobileTapWorld)
          flushHeroSave()
        }} width={136} height={38} scale={s} fontSize={13} accent="gold" active={settings.mobileTapWorld} />
      </UiEntity>}

      {dev && <UiEntity uiTransform={{ width: '100%', height: 44 * s, margin: { top: 6 * s }, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
        <Label value={`Jump: ${LEVELS[getLobbyPick().level]?.name ?? ''} (does not write clears).`} color={muted} fontSize={11.5 * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: (inner - 200) * s, height: '100%', pointerFilter: 'none' }} />
        <UiEntity uiTransform={{ flexDirection: 'row', pointerFilter: 'none' }}>
          <Action id="settings-level-prev" text="Prev" onClick={() => cycleLobbyPickLevel(-1)} width={72} height={38} scale={s} fontSize={13} accent="gold" />
          <UiEntity uiTransform={{ width: 8 * s, pointerFilter: 'none' }} />
          <Action id="settings-level-next" text="Next" onClick={() => cycleLobbyPickLevel(1)} width={72} height={38} scale={s} fontSize={13} accent="gold" />
        </UiEntity>
      </UiEntity>}

      {dev && <UiEntity uiTransform={{ width: '100%', height: 44 * s, margin: { top: 6 * s }, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
        <Label value={`Armoury: ${getUnlockedItems().length} loot weapon(s) owned.`} color={muted} fontSize={11.5 * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: (inner - 290) * s, height: '100%', pointerFilter: 'none' }} />
        <UiEntity uiTransform={{ flexDirection: 'row', pointerFilter: 'none' }}>
          <Action id="settings-armoury-all" text="Grant all" onClick={unlockAllWeapons} width={136} height={38} scale={s} fontSize={13} accent="gold" />
          <UiEntity uiTransform={{ width: 8 * s, pointerFilter: 'none' }} />
          <Action id="settings-armoury-none" text="Starter only" onClick={relockAllWeapons} width={136} height={38} scale={s} fontSize={13} accent="gold" />
        </UiEntity>
      </UiEntity>}

      {dev && <UiEntity uiTransform={{ width: '100%', height: 44 * s, margin: { top: 6 * s }, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
        <Label value={`Purse: ${getLootState().coins} coins (for testing the pit).`} color={muted} fontSize={11.5 * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: (inner - 290) * s, height: '100%', pointerFilter: 'none' }} />
        <UiEntity uiTransform={{ flexDirection: 'row', pointerFilter: 'none' }}>
          <Action id="settings-coins-add" text="+1000 coins" onClick={() => { setCoins(getLootState().coins + 1000); flushHeroSave() }} width={136} height={38} scale={s} fontSize={13} accent="gold" />
          <UiEntity uiTransform={{ width: 8 * s, pointerFilter: 'none' }} />
          <Action id="settings-coins-none" text="Empty purse" onClick={() => { setCoins(0); flushHeroSave() }} width={136} height={38} scale={s} fontSize={13} accent="gold" />
        </UiEntity>
      </UiEntity>}

      {dev && <UiEntity uiTransform={{ width: '100%', height: 44 * s, margin: { top: 6 * s }, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
        <Label value={`Gravewatch: ${getGravewatch().embers} embers (server test ledger).`} color={muted} fontSize={11.5 * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: (inner - 150) * s, height: '100%', pointerFilter: 'none' }} />
        <Action id="settings-embers-add" text="+1000 embers" onClick={grantTestEmbers} width={136} height={38} scale={s} fontSize={13} accent="gold" />
      </UiEntity>}

      {dev && <UiEntity uiTransform={{ width: '100%', height: 44 * s, margin: { top: 6 * s }, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
        <Label value="Launch the official Rising for everyone currently eligible in the hall." color={muted} fontSize={11.5 * s} textAlign="middle-left" textWrap="wrap"
          uiTransform={{ width: (inner - 290) * s, height: '100%', pointerFilter: 'none' }} />
        <UiEntity uiTransform={{ flexDirection: 'row', pointerFilter: 'none' }}>
          <Action id="settings-rising-film" text="With film" onClick={() => { closeSettings(); gravewatchRising('launch-cinematic') }} width={136} height={38} scale={s} fontSize={13} accent="gold" />
          <UiEntity uiTransform={{ width: 8 * s, pointerFilter: 'none' }} />
          <Action id="settings-rising-skip" text="Skip film" onClick={() => { closeSettings(); gravewatchRising('launch-skip') }} width={136} height={38} scale={s} fontSize={13} accent="gold" />
        </UiEntity>
      </UiEntity>}

      {dev && <UiEntity uiTransform={{ width: '100%', height: 44 * s, margin: { top: 6 * s }, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
        <Label value="Drop five mystery reward chests for heroes currently in the Great Hall." color={muted} fontSize={11.5 * s} textAlign="middle-left" textWrap="wrap"
          uiTransform={{ width: (inner - 150) * s, height: '100%', pointerFilter: 'none' }} />
        <Action id="settings-gift-drop" text="Drop chests" onClick={() => { closeSettings(); startGiftDrop() }} width={136} height={38} scale={s} fontSize={13} accent="gold" />
      </UiEntity>}

      <Label value={t('Saved with your champion.')} color={muted} fontSize={11 * s} textAlign="middle-left" textWrap="nowrap"
        uiTransform={{ width: '100%', height: 20 * s, margin: { top: 18 * s }, flexShrink: 0, pointerFilter: 'none' }} />
    </UiEntity>
  </UiEntity>
}
