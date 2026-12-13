import { sheetUvs,skillTexture } from './skillBarUi'
import { targeting,cancelGroundTarget } from './skillTargeting'
import ReactEcs, { Label, ReactEcsRenderer, UiEntity } from '@dcl/sdk/react-ecs'

import { Color4 } from '@dcl/sdk/math'

import { executeTask } from '@dcl/sdk/ecs'

import { getExplorerInformation } from '~system/Runtime'

import { uiRendererOptions, uiViewport, wholeCanvas } from './uiScale'

import { getInventoryState, closeInventory, onInventoryClosed } from './inventory'

import { InventoryUi, resetInventoryDialogs } from './inventoryUi'

import { getCombatState, closeCombat } from './combat'

import { CombatUi } from './combatUi'

import { WorldHudUi } from './worldHudUi'

import { getMenuLayout } from './menuLayout'

import { menuColors, MenuAction as Action } from './menuUi'

import { PATCH_NOTES } from './patchNotes'

import { kitTexture, UI_KIT, titleBackdrop } from './uiKit'

import { isSettingsOpen, closeSettings } from './settings'

import { SettingsUi } from './settingsUi'

import { isGravewatchOpen, closeGravewatch } from './gravewatch'

import { GravewatchUi } from './gravewatchUi'

import { isBarrowRunOpen } from './barrowRun'

import { BarrowRunUi } from './barrowRunUi'

import { closeUpgradePicker, isUpgradePickerOpen, UpgradeUi } from './upgradeUi'
import { ForgeShowUi, isForgeShowOpen } from './forgeShow'

import {

  isPickerFromSave, isSavedHeroReady, isTitleLooking, isTitleOpen, isTitleReady, isTitleResuming,

  pickerBackToTitle, titleBegin, titleContinue, titleResumeSaved

} from './titleScreen'

import { getHeroSaveState, isHeroSaveUnreachable, retryHeroLoad, savedHeroName } from './heroSave'

import { LEVELS } from './shared/levels'

import { isTestJumping, testJumpLevels, titleTestJump } from './testJump'

import { getLobbyState, closeLobby, clearGravecallerRevealForTransition } from './party'

import { LobbyUi } from './lobbyUi'

import { GAME_VERSION } from './version'

import { goToNewHome, hasMoved } from './home'

import { isTitleVideoShowing } from './titleVideo'

import { getPreloadGroup, releasePreload } from './preload'

import { t } from './i18n'

import { cinematicPlaying } from './cinematics'

import { LanguageRow } from './languageUi'

import { heroGroupId, preloadCaption, PRELOAD_HUB } from './preloadPlan'

import { BODY_TYPES, HAIR_STYLES, HAIR_COLORS, SKIN_TONES } from './appearance'

import {

  equipTutorialBow, skipTutorial, startTutorial, tutorialActive, tutorialOfferRequired, tutorialView

} from './tutorial'

import { attackRange, HeroAttackMotion, MAX_COMBAT_HEALTH, resolveCombatHit, STAMINA } from './combatActions'

import { classOfCharacter, heroClassOf } from './heroClasses'

import { skillsFor } from './shared/skills'

import { WEAPON_CLASSES, weaponStats } from './weapons'

import { MobileCombatUi } from './mobileCombatUi'

import { SceneTransitionUi, sceneTransitionActive } from './sceneTransitionUi'

import {

  CHARACTERS, getPickerState, getSelectedCharacter,

  getCreatorAppearance, setCreatorAppearance,

  closePicker, selectCharacter, confirmCharacter, rotatePreview,

  setPreviewMotion, toggleAutoRotate, isCharacterUnlocked

} from './characterPicker'

const { white, muted, gold, card, selectedGold, line, goldLine, coral, ink } = menuColors

const veil = Color4.create(0.01, 0.02, 0.03, 0.55)

/** Over the title's backdrop: enough to lift the crest and the lettering off it, no more. */

const titleVeil = Color4.create(0.01, 0.02, 0.03, 0.3)

/** A first champion sees one screen (class, rolled face, Enter); the face and outfit editors sit behind Customise. */

let customising = false

const veilDeep = Color4.create(0.01, 0.02, 0.03, 0.72)

/** The lobby's sheet: every full-screen panel in the game shares it. */

const sheet = Color4.create(0.025, 0.045, 0.07, 0.97)

let hovered = ''

/** Small gold caps over a section, as in the lobby. */

function Heading({ title, scale: s }: { title: string; scale: number }) {

  return <Label value={title} color={gold} fontSize={11 * s} textAlign="middle-left" textWrap="nowrap"

    uiTransform={{ width: '100%', height: 20 * s, margin: { bottom: 6 * s }, flexShrink: 0, pointerFilter: 'none' }} />

}

/** A lobby-style sheet placed inside the picker frame. */

function Sheet({ left, top, width, height, padding, scale: s, children }: {

  left: number; top: number; width: number; height: number; padding: number; scale: number; children?: ReactEcs.JSX.Element[] | ReactEcs.JSX.Element

}) {

  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: left * s, top: top * s }, width: width * s, height: height * s,

    padding: { left: padding * s, right: padding * s, top: 22 * s, bottom: 22 * s }, borderRadius: 6 * s, borderWidth: s, borderColor: goldLine,

    flexDirection: 'column', pointerFilter: 'none' }}

    uiBackground={{ color: sheet }}>

    {children}

  </UiEntity>

}

type AppearanceOption = { id: string; name: string; color?: string }

function optionName(options: readonly AppearanceOption[], selected: string) {

  const name = options.find((option) => option.id === selected)?.name

  return name ? t(name) : t('Choose a style')

}

function swatchColor(hex?: string) {

  const value = (hex || '#FFFFFF').replace('#', '')

  const expanded = value.length === 3 ? value.split('').map((digit) => digit + digit).join('') : value

  return Color4.create(parseInt(expanded.slice(0, 2), 16) / 255, parseInt(expanded.slice(2, 4), 16) / 255, parseInt(expanded.slice(4, 6), 16) / 255, 1)

}

function FieldHeading({ title, value, scale: s }: { title: string; value?: string; scale: number }) {

  return <UiEntity uiTransform={{ width: '100%', height: 20 * s, margin: { top: 16 * s, bottom: 6 * s },

    flexDirection: 'row', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>

    <Label value={title} color={gold} fontSize={11 * s} textAlign="middle-left" textWrap="nowrap"

      uiTransform={{ width: 148 * s, height: '100%', pointerFilter: 'none' }} />

    <Label value={value || ''} color={muted} fontSize={13 * s} textAlign="middle-right" textWrap="nowrap"

      uiTransform={{ width: 270 * s, height: '100%', pointerFilter: 'none' }} />

  </UiEntity>

}

function Swatches({ id, options, selected, onSelect, scale: s }: {

  id: string; options: readonly AppearanceOption[]; selected: string; onSelect: (value: string) => void; scale: number

}) {

  const size = Math.min(40, 438 / Math.max(1, options.length) - 10)

  const disabled = getPickerState().confirming

  return <UiEntity uiTransform={{ width: 438 * s, height: 44 * s, flexDirection: 'row', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>

    {options.map((option) => {

      const active = selected === option.id

      const key = `${id}-${option.id}`

      return <UiEntity key={key} uiTransform={{ width: size * s, height: size * s, minWidth: size * s, flexShrink: 0,

        margin: { right: 10 * s }, padding: 3 * s, borderRadius: size * s / 2, borderWidth: (active ? 2 : 1) * s,

        borderColor: active ? gold : hovered === key ? goldLine : line, opacity: disabled ? 0.45 : 1, pointerFilter: 'block' }}

        uiBackground={{ color: card }} onMouseEnter={() => { hovered = key }}

        onMouseLeave={() => { if (hovered === key) hovered = '' }} onMouseDown={disabled ? undefined : () => onSelect(option.id)}>

        <UiEntity uiTransform={{ width: '100%', height: '100%', borderRadius: size * s / 2, pointerFilter: 'none' }}

          uiBackground={{ color: swatchColor(option.color) }} />

      </UiEntity>

    })}

  </UiEntity>

}

function cycleHair(direction: number) {

  if (HAIR_STYLES.length === 0) return

  const current = HAIR_STYLES.findIndex((style) => style.id === getCreatorAppearance().hairStyle)

  const next = (Math.max(0, current) + direction + HAIR_STYLES.length) % HAIR_STYLES.length

  setCreatorAppearance({ hairStyle: HAIR_STYLES[next].id })

}

function AppearanceEditor({ scale: s }: { scale: number }) {

  const appearance = getCreatorAppearance()

  const disabled = getPickerState().confirming

  const hairIndex = HAIR_STYLES.findIndex((style) => style.id === appearance.hairStyle)

  return <Sheet left={794} top={100} width={486} height={538} padding={24} scale={s}>

    <Heading title={t('APPEARANCE')} scale={s} />

    <Label value={t('Your face')} font="serif" color={white} fontSize={26 * s} textAlign="middle-left" textWrap="nowrap"

      uiTransform={{ width: '100%', height: 38 * s, flexShrink: 0, pointerFilter: 'none' }} />

    <FieldHeading title={t('BODY')} scale={s} />

    <UiEntity uiTransform={{ width: '100%', height: 44 * s, flexDirection: 'row', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>

      {BODY_TYPES.map((body) => <Action key={body.id} id={`body-${body.id}`} text={t(body.name)} accent="gold"

        width={(438 - (BODY_TYPES.length - 1) * 10) / Math.max(1, BODY_TYPES.length)} height={44} scale={s}

        active={appearance.bodyType === body.id} disabled={disabled} onClick={() => setCreatorAppearance({ bodyType: body.id })} />)}

    </UiEntity>

    <FieldHeading title={t('HAIRSTYLE')} value={`${Math.max(0, hairIndex) + 1} / ${HAIR_STYLES.length}`} scale={s} />

    <UiEntity uiTransform={{ width: '100%', height: 48 * s, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>

      <Action id="hair-previous" text="‹" width={42} height={42} scale={s} fontSize={26} accent="gold"

        disabled={disabled || HAIR_STYLES.length < 2} onClick={() => cycleHair(-1)} />

      <Label value={optionName(HAIR_STYLES, appearance.hairStyle)} color={white} fontSize={17 * s} textWrap="nowrap"

        uiTransform={{ width: 342 * s, height: 42 * s, pointerFilter: 'none' }} />

      <Action id="hair-next" text="›" width={42} height={42} scale={s} fontSize={26} accent="gold"

        disabled={disabled || HAIR_STYLES.length < 2} onClick={() => cycleHair(1)} />

    </UiEntity>

    <FieldHeading title={t('HAIR COLOR')} value={optionName(HAIR_COLORS, appearance.hairColor)} scale={s} />

    <Swatches id="hair-color" options={HAIR_COLORS} selected={appearance.hairColor} onSelect={(hairColor) => setCreatorAppearance({ hairColor })} scale={s} />

    <UiEntity uiTransform={{ width: '100%', flexDirection: 'column', display: SKIN_TONES.length ? 'flex' : 'none', flexShrink: 0, pointerFilter: 'none' }}>

      <FieldHeading title={t('SKIN TONE')} value={optionName(SKIN_TONES, appearance.skinTone)} scale={s} />

      <Swatches id="skin-tone" options={SKIN_TONES} selected={appearance.skinTone} onSelect={(skinTone) => setCreatorAppearance({ skinTone })} scale={s} />

    </UiEntity>

  </Sheet>

}

function OutfitPresets({ scale: s }: { scale: number }) {

  const state = getPickerState()

  const first = false

  return <Sheet left={0} top={100} width={234} height={538} padding={18} scale={s}>

    <Heading title={first ? t('CHAMPION') : t('CHAMPIONS')} scale={s} />

    <Label value={first ? t('Pick one') : t('Choose your class')} font="serif" color={white} fontSize={20 * s} textAlign="middle-left" textWrap="nowrap"

      uiTransform={{ width: '100%', height: 34 * s, margin: { bottom: 12 * s }, flexShrink: 0, pointerFilter: 'none' }} />

    <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', pointerFilter: 'none' }}>

      {CHARACTERS.map((entry) => {

        const active = entry.id === state.selectedId

        const unlocked = isCharacterUnlocked(entry.id)

        const key = `outfit-${entry.id}`

        return <UiEntity key={key} uiTransform={{ width: 198 * s, height: 82 * s, margin: { bottom: 8 * s }, flexShrink: 0,

          borderRadius: 5 * s, borderWidth: (active ? 2 : 1) * s, borderColor: active ? gold : hovered === key ? goldLine : line,

          overflow: 'hidden', opacity: state.confirming ? 0.5 : 1, pointerFilter: unlocked ? 'block' : 'none' }}

          uiBackground={{ color: active ? selectedGold : card }}

          onMouseEnter={unlocked ? () => { hovered = key } : undefined} onMouseLeave={() => { if (hovered === key) hovered = '' }}

          onMouseDown={!unlocked || state.confirming ? undefined : () => selectCharacter(entry.id)}>

          <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 6 * s, left: 3 * s }, width: 90 * s, height: 76 * s,

            opacity: unlocked ? 1 : 0.12, pointerFilter: 'none' }}

            uiBackground={{ textureMode: 'stretch', texture: { src: entry.portrait }, color: unlocked ? Color4.White() : Color4.Black() }} />

          {!unlocked && <Label value="🔒" color={muted} fontSize={22 * s} textAlign="middle-center"

            uiTransform={{ positionType: 'absolute', position: { top: 28 * s, left: 0 }, width: '100%', height: 30 * s, pointerFilter: 'none' }} />}

          <UiEntity uiTransform={{ positionType: 'absolute', position: { bottom: 0, left: 88 * s }, width: 110 * s, height: 76 * s,

            padding: { left: 7 * s, top: 5 * s }, flexDirection: 'column', pointerFilter: 'none' }} uiBackground={{ color: ink }}>

            <Label value={unlocked ? entry.name : t('Locked')} color={active ? gold : white} fontSize={13 * s} textAlign="middle-left" textWrap="nowrap"

              uiTransform={{ width: '100%', height: 20 * s, flexShrink: 0, pointerFilter: 'none' }} />

            <Label value={unlocked ? t(entry.role) : t('Clear Bogmaw')} color={muted} fontSize={10 * s} textAlign="middle-left" textWrap="nowrap"

              uiTransform={{ width: '100%', height: 16 * s, flexShrink: 0, pointerFilter: 'none' }} />

          </UiEntity>

        </UiEntity>

      })}

    </UiEntity>

  </Sheet>

}

/**

 * The class in numbers, with the starter weapon in hand: what the hero starts with, what each

 * blow of the light string does, the heavy, how far it reaches, and what it can pick up.

 */

function classSheet(characterId: string): Array<{ label: string; value: string }> {

  const cls = heroClassOf(characterId)

  const weapon = weaponStats(cls.starterWeapon)

  const hit = (motion: HeroAttackMotion, finisher: boolean) => resolveCombatHit(motion, false, finisher, weapon).damage

  const lights = cls.light.map((motion, i) => hit(motion, i === cls.light.length - 1))

  const shots = cls.ranged[cls.heavy]?.count ?? 1

  const heavy = hit(cls.heavy, false)

  const heavyText = shots > 1 ? `${shots} × ${heavy}` : `${heavy}`

  const reach = Math.max(...cls.light.map(attackRange), attackRange(cls.heavy))

  return [

    { label: t('Health'), value: `${MAX_COMBAT_HEALTH}` },

    { label: t('Stamina'), value: `${STAMINA.max}` },

    { label: t('Light hits'), value: lights.join(' · ') },

    { label: t('Heavy hit'), value: `${heavyText}  ·  ${t('{n} stamina', { n: STAMINA.heavyCost })}` },

    { label: t('Reach'), value: t('{n} m', { n: reach }) },

    { label: t('Weapons'), value: cls.weaponClasses.map((id) => t(WEAPON_CLASSES[id].label)).join(' · ') }

  ]

}

/** One line of the class sheet: the name on the left, the number on the right, a hairline under. */

function StatRow({ label, value, scale: s }: { key?: string; label: string; value: string; scale: number }) {

  return <UiEntity uiTransform={{ width: '100%', height: 30 * s, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',

    borderWidth: { bottom: s }, borderColor: line, flexShrink: 0, pointerFilter: 'none' }}>

    <Label value={label} color={muted} fontSize={15 * s} textAlign="middle-left" textWrap="nowrap"

      uiTransform={{ width: 120 * s, height: '100%', pointerFilter: 'none' }} />

    <Label value={value} color={white} fontSize={17 * s} textAlign="middle-right" textWrap="nowrap"

      uiTransform={{ width: 310 * s, height: '100%', pointerFilter: 'none' }} />

  </UiEntity>

}

/** The right-hand sheet for a first champion: who this is, in numbers, and the door to the editors. */

function ChampionCard({ scale:s }:{scale:number}) {
 const selected=getSelectedCharacter(),skills=skillsFor(classOfCharacter(selected.id))
 const descriptions:Record<string,string>={blade:'Fight up close with sweeping attacks and party support.',bow:'Strike from range and control groups with volleys of arrows.',magic:'Unleash spells and support your party with magic.',heavy:'Deliver powerful blows and smash through groups of enemies.',grave:'Command dark magic and spectral allies.'}
 const label=(value:string,height:number,size:number,color=white)=><Label value={value} color={color} fontSize={size*s} textAlign="middle-left" textWrap="wrap" uiTransform={{width:'100%',height:height*s,flexShrink:0}}/>
 return <Sheet left={794} top={100} width={486} height={538} padding={24} scale={s}>
 {label(selected.name,58,40,gold)}{label(t(selected.role).toUpperCase(),28,15,muted)}
 {label(descriptions[classOfCharacter(selected.id)],66,18)}
 <UiEntity uiTransform={{width:'100%',height:68*s,flexDirection:'row',justifyContent:'space-between',flexShrink:0}}>
 {classSheet(selected.id).slice(0,2).map(row=><UiEntity key={row.label} uiTransform={{width:210*s,height:60*s,padding:8*s,borderWidth:s,borderColor:line,borderRadius:5*s,flexDirection:'column'}} uiBackground={{color:card}}>{label(row.label,20,14,muted)}{label(row.value,28,24)}</UiEntity>)}
 </UiEntity>
 {label('STARTING SKILLS',38,14,gold)}
 <UiEntity uiTransform={{width:'100%',height:102*s,flexDirection:'row',justifyContent:'space-between',flexShrink:0}}>
 {skills.map(skill=><UiEntity key={skill.id} uiTransform={{width:104*s,height:102*s,alignItems:'center',flexDirection:'column'}}>
 <UiEntity uiTransform={{width:72*s,height:72*s,borderWidth:s,borderColor:goldLine,flexShrink:0}} uiBackground={{textureMode:'stretch',texture:{src:skillTexture(skill)},uvs:sheetUvs(skill)}}/>
 <Label value={skill.name} color={white} fontSize={13*s} uiTransform={{width:'100%',height:28*s}}/>
 </UiEntity>)}</UiEntity>
 {label('Customize your four skills in Inventory.',32,15,muted)}
 {label('Weapons: '+heroClassOf(selected.id).weaponClasses.map(id=>WEAPON_CLASSES[id].label).join(' / '),36,15)}
 <UiEntity uiTransform={{flexGrow:1}}/>
 <Action id="customise" text="Customize appearance" onClick={()=>{customising=true}} width={438} height={36} scale={s} fontSize={14} accent="gold" disabled={getPickerState().confirming}/>
 </Sheet>
}

const MOTION_NAMES = { idle: 'Idle', walk: 'Walk', run: 'Run' } as const

function PreviewControls({ scale: s }: { scale: number }) {

  const state = getPickerState()

  const disabled = state.confirming || state.loading !== 'ready'

  const status = state.confirming ? t('Entering the hall…') : state.loading === 'loading' ? t('Updating your look…')

    : state.loading === 'error' ? t('Could not load this look') : ''

  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 254 * s, top: 654 * s }, width: 476 * s,

    flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>

    <Label value={status} color={state.loading === 'error' ? coral : muted} fontSize={13 * s} textWrap="nowrap"

      uiTransform={{ width: '100%', height: 22 * s, flexShrink: 0, pointerFilter: 'none' }} />

    <UiEntity uiTransform={{ width: 428 * s, height: 38 * s, flexDirection: 'row', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>

      <Action id="rotate-left" text="↶" onClick={() => rotatePreview(-45)} width={38} height={36} scale={s} fontSize={22} accent="gold" disabled={state.confirming} />

      {(['idle', 'walk', 'run'] as const).map((motion) => <Action key={motion} id={motion} accent="gold"

        text={t(MOTION_NAMES[motion])} onClick={() => setPreviewMotion(motion)}

        width={100} height={36} scale={s} active={state.motion === motion} disabled={disabled} fontSize={14} />)}

      <Action id="rotate-right" text="↷" onClick={() => rotatePreview(45)} width={38} height={36} scale={s} fontSize={22} accent="gold" disabled={state.confirming} />

    </UiEntity>

    <UiEntity uiTransform={{ margin: { top: 8 * s }, pointerFilter: 'none' }}>

      <Action id="spin" text={state.autoRotate ? t('Spin · On') : t('Spin · Off')} onClick={toggleAutoRotate}

        width={120} height={28} scale={s} active={state.autoRotate} disabled={state.confirming} fontSize={12} accent="gold" />

    </UiEntity>

  </UiEntity>

}

/** The crest's drawn size in canvas pixels at scale 1: the plaque from the scene's own thumbnail (the sprite is 768x665). */

const EMBLEM = { width: 460, height: 398 }

/** The Updates panel is up over the title. */

let updatesOpen = false
/** This week's additions: a splash stands over the title, once a session, until Sunday night (ET) is out. */
let newsDue = Date.now() < Date.UTC(2026, 11, 14, 5)
/** Hosted with the profile art (src/profileAssets.ts), so the scene upload does not carry it. 16:9; its bottom quarter is dark for the lettering. */
const NEWS_IMAGE = 'https://antrom-profile-assets.vercel.app/whats-new-v1.jpg'
const NEWS_TABS = [
  { tab: 'New this week', eyebrow: 'NEW THIS WEEK', title: 'Yuletide Slayer: new glory to earn', lines: [
    'Sixteen advanced achievements, with six new frames and eight new titles',
    'The Rising in the snow: Saturdays at 9:15 PM ET',
    'New skill effects and sounds for every class'
  ] },
  { tab: 'The Krampus Trial', eyebrow: 'NEW EVENT · YULETIDE SLAYER › RISING', title: 'The Krampus Trial', lines: [
    'Alone against Krampus for 90 seconds: your damage is your score',
    'A leaderboard for every class, three scored tries a day',
    'Each week, first place takes 1000 snowflakes and a Mythic Tome'
  ] }
]
let newsTab = 0

/**

 * The title fits the whole screen rather than the menu frame: the crest sits in the

 * middle, the one thing to press under it, and the corners hold the rest.

 */

function titleLayout() {

  // Virtual pixels of the UI root (uiScale.ts); the corners keep clear of the explorer's own HUD.

  const { width: screenWidth, height: screenHeight, reserved } = uiViewport()

  // Drawn for the full virtual screen; a phone's shorter screen shrinks the crest and its column to fit.

  const s = Math.max(0.5, Math.min(1, screenWidth / 1600, screenHeight / 900))

  return { s, screenWidth, screenHeight, left: reserved.left, right: reserved.right, top: reserved.top, bottom: reserved.bottom }

}

/** The old home's title: the crest and one button that sends the player to the World. */

function MovedScreen() {

  const { s, screenHeight, top } = titleLayout()

  const column = EMBLEM.height * s + 20 * s + 130 * s

  const columnTop = Math.max(top + 12 * s, (screenHeight - column) / 2 - 10 * s)

  return <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute', position: { left: 0, top: 0 }, pointerFilter: 'none' }}>

    <UiEntity uiTransform={wholeCanvas()} uiBackground={kitTexture(titleBackdrop())} />

    <UiEntity uiTransform={wholeCanvas()} uiBackground={{ color: titleVeil }} />

    <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: columnTop }, width: '100%',

      flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>

      <UiEntity uiTransform={{ width: EMBLEM.width * s, height: EMBLEM.height * s, flexShrink: 0, pointerFilter: 'none' }}

        uiBackground={kitTexture(UI_KIT.titleEmblem)} />

      <UiEntity uiTransform={{ width: 560 * s, margin: { top: 20 * s }, flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>

        <Action id="title-moved" text={t('New location')} onClick={goToNewHome} primary accent="gold" width={260} height={64} scale={s} fontSize={24} />

      </UiEntity>

    </UiEntity>

  </UiEntity>

}

function TitleScreen() {

  if (hasMoved()) return <MovedScreen />

  const { s, screenWidth, screenHeight, left, right, top, bottom } = titleLayout()

  const mobile = uiViewport().mobile

  const created = getPickerState().hasCreatedCharacter

  const ready = isTitleReady()

  const saved = getHeroSaveState()

  const unreachable = isHeroSaveUnreachable()

  const heroReady = isSavedHeroReady()

  const resuming = isTitleResuming()

  const looking = isTitleLooking()

  // The crest and what stands under it are one column, centred a little above the middle.

  const column = EMBLEM.height * s + 20 * s + 130 * s

  const columnTop = Math.max(top + 12 * s, (screenHeight - column) / 2 - 10 * s)

  return <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute', position: { left: 0, top: 0 }, pointerFilter: 'none' }}>

    {/* The still stands in until the video behind the UI is really playing (titleVideo.ts), and comes back if it stops. */}

    {!isTitleVideoShowing() && <UiEntity uiTransform={wholeCanvas()} uiBackground={kitTexture(titleBackdrop())} />}

    <UiEntity uiTransform={wholeCanvas()} uiBackground={{ color: titleVeil }} />

    <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: columnTop }, width: '100%',

      flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>

      <UiEntity uiTransform={{ width: EMBLEM.width * s, height: EMBLEM.height * s, flexShrink: 0, pointerFilter: 'none' }}

        uiBackground={kitTexture(UI_KIT.titleEmblem)} />

      <UiEntity uiTransform={{ width: 560 * s, margin: { top: 20 * s }, flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>

        {ready && looking

          // Nothing to press until the wallet has answered: a new champion made now would overwrite the saved one.

          ? <UiEntity uiTransform={{ width: '100%', flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>

              <Label value={saved.waited >= 20 ? 'Your champion has not arrived yet. Retrying is safe.' : t('Loading your champion…')}

                color={muted} fontSize={15 * s} textAlign="middle-center"

                uiTransform={{ width: '100%', height: 48 * s, flexShrink: 0, pointerFilter: 'none' }} />

              {saved.waited >= 20 && <Action id="title-retry-load" text="Retry connection" onClick={retryHeroLoad}

                accent="gold" width={260} height={52} scale={s} fontSize={18} />}

            </UiEntity>

          : ready

          ? <TitleActions created={created} saved={saved.found} unreachable={unreachable} heroReady={heroReady} resuming={resuming} scale={s} />

          : <TitleLoading scale={s} />}

      </UiEntity>

    </UiEntity>

    <UiEntity uiTransform={{ positionType: 'absolute', position: { left: left + 24 * s, bottom: bottom + 20 * s }, flexDirection: 'column', pointerFilter: 'none' }}>

      {!mobile && <LanguageRow scale={s} />}

      <Label value={`v${GAME_VERSION}`} color={gold} fontSize={12 * s} textAlign="middle-left" textWrap="nowrap"

        uiTransform={{ width: 160 * s, height: 20 * s, margin: { top: 6 * s }, flexShrink: 0, pointerFilter: 'none' }} />

    </UiEntity>

    {/* A phone's flags are thumb-sized, a 4+3 grid in the top right corner. */}

    {mobile && <UiEntity uiTransform={{ positionType: 'absolute', position: { right: right + 24 * s, top: top + 16 * s }, pointerFilter: 'none' }}>

      <LanguageRow scale={s * 2.2} columns={4} caption="below" align="center" />

    </UiEntity>}

    <UiEntity uiTransform={{ positionType: 'absolute', position: { right: right + 28 * s, bottom: bottom + 28 * s }, pointerFilter: 'none' }}>

      <Action id="title-updates" text={t('Updates')} onClick={() => { updatesOpen = !updatesOpen }} primary accent="green" width={170} height={54} scale={s} fontSize={20} />

    </UiEntity>

    {newsDue && !updatesOpen && <NewsSplash scale={s} screenWidth={screenWidth} screenHeight={screenHeight} />}

    {updatesOpen && <UpdatesPanel scale={s} screenWidth={screenWidth} screenHeight={screenHeight} />}

  </UiEntity>

}

function TutorialOverlay() {

  if (cinematicPlaying()) return null

  const view = tutorialView()

  if (!view) return null

  const { width, height, mobile } = uiViewport()

  const s = Math.max(0.65, Math.min(1, width / 1600, height / 900))

  const input = mobile ? view.touch : view.desktop

  const progress = view.goal > 0 ? `  ${view.progress}/${view.goal}` : ''

  return <UiEntity uiTransform={wholeCanvas()}>

    <UiEntity uiTransform={{ positionType: 'absolute', position: { left: (width - 760 * s) / 2, top: 28 * s },

      width: 760 * s, padding: { top: 24 * s, bottom: 24 * s, left: 32 * s, right: 32 * s },

      flexDirection: 'column', alignItems: 'center', borderRadius: 10 * s, borderWidth: 2 * s, borderColor: goldLine,

      pointerFilter: 'none' }} uiBackground={{ color: sheet }}>

      <Label value={t(view.title)} color={gold} font="serif" fontSize={34 * s} textWrap="nowrap"

        uiTransform={{ width: '100%', height: 46 * s, pointerFilter: 'none' }} />

      <Label value={`${t(view.instruction)}${progress}`} color={white} fontSize={22 * s} textWrap="nowrap"

        uiTransform={{ width: '100%', height: 34 * s, pointerFilter: 'none' }} />

      {input && <Label value={t(input)} color={muted} fontSize={20 * s} textWrap="nowrap"

        uiTransform={{ width: '100%', height: 32 * s, margin: { top: 4 * s }, pointerFilter: 'none' }} />}

      {view.feedback && <Label value={`✓ ${t(view.feedback)}`} color={Color4.create(0.55, 1, 0.65, 1)} fontSize={18 * s} textWrap="nowrap"

        uiTransform={{ width: '100%', height: 28 * s, margin: { top: 4 * s }, pointerFilter: 'none' }} />}

      {view.warning && <Label value={t(view.warning)} color={Color4.create(1, 0.45, 0.25, 1)} fontSize={20 * s} textWrap="nowrap"

        uiTransform={{ width: '100%', height: 30 * s, margin: { top: 4 * s }, pointerFilter: 'none' }} />}

      {view.phase === 'bow' && <UiEntity uiTransform={{ margin: { top: 14 * s }, pointerFilter: 'none' }}>

        <Action id="tutorial-equip-bow" text={t('Equip Bow')} onClick={equipTutorialBow} primary accent="gold"

          width={280} height={58} scale={s} fontSize={20} />

      </UiEntity>}

    </UiEntity>

    {view.phase !== 'starting' && view.phase !== 'complete' && <MobileCombatUi />}

    {view.phase !== 'complete' && <UiEntity uiTransform={{ positionType: 'absolute',

      position: { right: 18 * s, bottom: 18 * s }, pointerFilter: 'none' }}>

      <Action id="tutorial-skip" text={t('Skip Tutorial')} onClick={skipTutorial} accent="gold"

        width={180} height={42} scale={s} fontSize={15} />

    </UiEntity>}

  </UiEntity>

}

/** What stands under the crest once the hall is in: Play, and whatever the saved champion calls for around it. Another class is chosen in the hall, not here. */

function TitleActions({ created, saved, unreachable, heroReady, resuming, scale: s }: {

  created: boolean; saved: boolean; unreachable: boolean; heroReady: boolean; resuming: boolean; scale: number

}) {

  const savedOnly = saved && !created

  const caption = savedOnly ? t('Continue as {name}', { name: savedHeroName() }) : ''

  const preparing = savedOnly && !heroReady

  const playText = resuming ? t('Entering the hall…')

    : preparing ? preloadCaption(getPreloadGroup(heroGroupId(getHeroSaveState().cid)), t('Preparing your champion'))

    : unreachable && !created ? t('Play offline') : t('Play')

  const play = tutorialOfferRequired() ? startTutorial : savedOnly ? titleResumeSaved : created ? titleContinue : titleBegin

  return <UiEntity uiTransform={{ width: '100%', flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>

    {unreachable && !created && <UiEntity uiTransform={{ width: 520 * s, flexDirection: 'column', alignItems: 'center', margin: { bottom: 10 * s }, pointerFilter: 'none' }}>

      <Label value={t("Can't reach the server.")} color={coral} fontSize={15 * s} textAlign="middle-center" textWrap="nowrap"

        uiTransform={{ width: '100%', height: 22 * s, flexShrink: 0, pointerFilter: 'none' }} />

      <Label value={t('Your saved champion is safe there. Leave and come back in a moment, or play offline: nothing you do now is kept.')}

        color={muted} fontSize={12 * s} textAlign="top-center"

        uiTransform={{ width: '100%', height: 36 * s, flexShrink: 0, pointerFilter: 'none' }} />

    </UiEntity>}

    {caption && <Label value={caption} color={white} fontSize={15 * s} textAlign="middle-center" textWrap="nowrap"

      uiTransform={{ width: '100%', height: 22 * s, margin: { bottom: 8 * s }, flexShrink: 0, pointerFilter: 'none' }} />}

    <Action id="title-play" text={playText} onClick={play} disabled={resuming || preparing} primary accent="gold"

      width={preparing || resuming ? 360 : 220} height={64} scale={s} fontSize={preparing || resuming ? 17 : 26} />

    {created && <UiEntity uiTransform={{ margin: { top: 14 * s }, pointerFilter: 'none' }}>

      <Action id="title-enter" text={unreachable ? t('Play offline') : t('New game')} onClick={titleBegin} disabled={resuming} accent="gold" width={200} height={40} scale={s} fontSize={14} />

    </UiEntity>}

    {/* Local preview only: straight into a map still being built, skipping the hall and the war table. */}

    {(created || savedOnly) && testJumpLevels().map((id) => <UiEntity key={`title-test-${id}`} uiTransform={{ margin: { top: 10 * s }, pointerFilter: 'none' }}>

      <Action id={`title-test-${id}`} text={`Test: ${LEVELS[id].name}`} onClick={() => titleTestJump(id)} disabled={resuming || preparing || isTestJumping()}

        width={260} height={36} scale={s} fontSize={13} />

    </UiEntity>)}

  </UiEntity>

}

/** The week's splash over the title: the picture, three lines on its dark foot, and the way on. Everything behind it waits until it is dismissed. */
function NewsSplash({ scale: s, screenWidth, screenHeight }: { scale: number; screenWidth: number; screenHeight: number }) {
  // 16:9, as large as the screen allows.
  const width = Math.min(1040, screenWidth / s - 48, (screenHeight / s - 48) * 16 / 9)
  const height = width * 9 / 16
  const close = () => { newsDue = false }
  const page = NEWS_TABS[newsTab]
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width: '100%', height: '100%', pointerFilter: 'block' }}
    uiBackground={{ color: veil }}>
    <UiEntity uiTransform={{ positionType: 'absolute', position: { left: (screenWidth - width * s) / 2, top: (screenHeight - height * s) / 2 },
      width: width * s, height: height * s, borderRadius: 6 * s, borderWidth: 2 * s, borderColor: goldLine, pointerFilter: 'block' }}
      uiBackground={{ color: sheet }}>
      <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width: '100%', height: '100%', pointerFilter: 'none' }}
        uiBackground={{ textureMode: 'stretch', texture: { src: NEWS_IMAGE } }} />
      <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 10 * s, top: 10 * s }, flexDirection: 'row' }}>
        {NEWS_TABS.map((entry, i) => <UiEntity key={`news-tab-${i}`} uiTransform={{ margin: { right: 8 * s } }}>
          <Action id={`news-tab-${i}`} text={t(entry.tab)} onClick={() => { newsTab = i }} width={190} height={38} scale={s} fontSize={14} accent="gold" active={newsTab === i} />
        </UiEntity>)}
      </UiEntity>
      <UiEntity uiTransform={{ positionType: 'absolute', position: { right: 10 * s, top: 10 * s } }}>
        <Action id="news-close" text="×" onClick={close} width={38} height={38} scale={s} fontSize={26} accent="gold" />
      </UiEntity>
      <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, bottom: 0 }, width: '100%', height: height * 0.36 * s,
        padding: { left: 28 * s, right: 24 * s, bottom: 14 * s }, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', pointerFilter: 'none' }}
        uiBackground={{ color: Color4.create(0, 0, 0, 0.45) }}>
        <UiEntity uiTransform={{ width: (width - 300) * s, flexDirection: 'column', pointerFilter: 'none' }}>
          <Label value={t(page.eyebrow)} color={gold} fontSize={13 * s} textAlign="middle-left" textWrap="nowrap"
            uiTransform={{ width: '100%', height: 20 * s, flexShrink: 0, pointerFilter: 'none' }} />
          <Label value={t(page.title)} font="serif" color={white} fontSize={30 * s} textAlign="middle-left" textWrap="nowrap"
            uiTransform={{ width: '100%', height: 42 * s, margin: { bottom: 4 * s }, flexShrink: 0, pointerFilter: 'none' }} />
          {page.lines.map((text, i) => <Label key={`news-${newsTab}-${i}`} value={`·  ${t(text)}`} color={white} fontSize={14 * s} textAlign="middle-left" textWrap="nowrap"
            uiTransform={{ width: '100%', height: 22 * s, flexShrink: 0, pointerFilter: 'none' }} />)}
        </UiEntity>
        <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'flex-end', flexShrink: 0 }}>
          <Action id="news-all" text={t('All updates')} onClick={() => { newsDue = false; updatesOpen = true }} width={190} height={38} scale={s} fontSize={14} accent="gold" />
          <UiEntity uiTransform={{ height: 8 * s, pointerFilter: 'none' }} />
          <Action id="news-go" text={t('Let\'s go')} onClick={close} primary accent="green" width={190} height={52} scale={s} fontSize={20} />
        </UiEntity>
      </UiEntity>
    </UiEntity>
  </UiEntity>
}

/** The recent versions and what each changed, on the lobby's sheet over the title. */

function UpdatesPanel({ scale: s, screenWidth, screenHeight }: { scale: number; screenWidth: number; screenHeight: number }) {

  const width = 560

  const height = Math.min(500, Math.max(300, screenHeight / s - 80))

  const shown = PATCH_NOTES.slice(0, 6)

  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: (screenWidth - width * s) / 2, top: (screenHeight - height * s) / 2 },

    width: width * s, height: height * s, padding: { left: 32 * s, right: 32 * s, top: 22 * s, bottom: 22 * s },

    borderRadius: 6 * s, borderWidth: s, borderColor: goldLine, flexDirection: 'column', pointerFilter: 'block' }}

    uiBackground={{ color: sheet }}>

    <UiEntity uiTransform={{ width: '100%', height: 38 * s, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>

      <Label value={t("What's new")} font="serif" color={white} fontSize={26 * s} textAlign="middle-left" textWrap="nowrap"

        uiTransform={{ width: 300 * s, height: '100%', pointerFilter: 'none' }} />

      <Action id="updates-close" text="×" onClick={() => { updatesOpen = false }} width={38} height={38} scale={s} fontSize={26} accent="gold" />

    </UiEntity>

    <UiEntity uiTransform={{ width: 160 * s, height: 2 * s, margin: { top: 4 * s, bottom: 14 * s }, flexShrink: 0, pointerFilter: 'none' }}

      uiBackground={{ color: gold }} />

    <UiEntity uiTransform={{ width: '100%', flexGrow: 1, flexDirection: 'column', overflow: 'scroll', pointerFilter: 'block' }}>

      {shown.map((entry) => <UiEntity key={`notes-${entry.version}`} uiTransform={{ width: '100%', flexDirection: 'column', margin: { bottom: 12 * s }, flexShrink: 0, pointerFilter: 'none' }}>

        <Label value={`v${entry.version}`} color={gold} fontSize={12 * s} textAlign="middle-left" textWrap="nowrap"

          uiTransform={{ width: '100%', height: 18 * s, flexShrink: 0, pointerFilter: 'none' }} />

        {entry.notes.map((note, i) => {

          const text = `·  ${t(note)}`

          // Labels need a fixed height; a wrapped note takes one 17 px line per ~72 characters at this width.

          const lines = Math.max(1, Math.ceil(text.length / 72))

          return <Label key={`note-${entry.version}-${i}`} value={text} color={muted} fontSize={12.5 * s} textAlign="top-left" textWrap="wrap"

            uiTransform={{ width: '100%', height: (lines * 17 + 4) * s, flexShrink: 0, pointerFilter: 'none' }} />

        })}

      </UiEntity>)}

    </UiEntity>

  </UiEntity>

}

/** Seconds on the title before "Enter anyway" appears under the bar. */

const ENTER_ANYWAY_SECONDS = 15

function fileName(path: string) {

  return path.slice(path.lastIndexOf('/') + 1)

}

/** Shown in the buttons' place until the renderer has the hall cached. */

function TitleLoading({ scale: s }: { scale: number }) {

  const load = getPreloadGroup(PRELOAD_HUB)

  const width = 400

  const fill = Math.max(0.02, Math.min(1, load?.progress ?? 0))

  const pct = Math.round(fill * 100)

  const stalled = load?.stalledOn

  const slow = (load?.elapsed ?? 0) >= ENTER_ANYWAY_SECONDS

  return <UiEntity uiTransform={{ width: width * s, flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>

    <Label value={preloadCaption(load, t('Preparing the hall'))} color={muted} fontSize={14 * s} textAlign="middle-center" textWrap="nowrap"

      uiTransform={{ width: width * s, height: 22 * s, flexShrink: 0, pointerFilter: 'none' }} />

    <UiEntity uiTransform={{ width: width * s, height: 18 * s, margin: { top: 8 * s }, flexShrink: 0, pointerFilter: 'none',

      padding: 3 * s }}

      uiBackground={{ color: card }}>

      <UiEntity uiTransform={{ width: `${fill * 100}%`, height: '100%', pointerFilter: 'none' }}

        uiBackground={{ color: gold }} />

    </UiEntity>

    <UiEntity uiTransform={{ width: width * s, height: 20 * s, margin: { top: 4 * s }, flexDirection: 'row', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>

      <Label value={stalled ? t('Still waiting on {file}', { file: fileName(stalled) }) : ''} color={coral} fontSize={12 * s} textAlign="middle-left" textWrap="nowrap"

        uiTransform={{ width: (width - 60) * s, height: '100%', pointerFilter: 'none' }} />

      <Label value={`${pct}%`} color={gold} fontSize={13 * s} textAlign="middle-right" textWrap="nowrap"

        uiTransform={{ width: 60 * s, height: '100%', pointerFilter: 'none' }} />

    </UiEntity>

    {slow && <UiEntity uiTransform={{ margin: { top: 14 * s }, pointerFilter: 'none' }}>

      <Action id="title-enter-anyway" text={t('Enter anyway')} onClick={() => releasePreload(PRELOAD_HUB)} accent="gold"

        width={200} height={40} scale={s} fontSize={14} />

    </UiEntity>}

  </UiEntity>

}

function HallVeil() {

  return <UiEntity uiTransform={wholeCanvas()}>

    <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width: '22%', height: '100%', pointerFilter: 'none' }}

      uiBackground={{ color: veilDeep }} />

    <UiEntity uiTransform={{ positionType: 'absolute', position: { right: 0, top: 0 }, width: '22%', height: '100%', pointerFilter: 'none' }}

      uiBackground={{ color: veilDeep }} />

    <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width: '100%', height: '16%', pointerFilter: 'none' }}

      uiBackground={{ color: veil }} />

    <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, bottom: 0 }, width: '100%', height: '14%', pointerFilter: 'none' }}

      uiBackground={{ color: veil }} />

  </UiEntity>

}

function Picker() {

  const { scale: s, x, y, width, height } = getMenuLayout('picker')

  const state = getPickerState()

  const selected = getSelectedCharacter()

  // Editing an existing champion always shows the editors; a first one opens them on request.

  const editing = customising

  return <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute', position: { left: 0, top: 0 }, pointerFilter: 'none' }}>

    <HallVeil />

    <UiEntity uiTransform={{ width, height, positionType: 'absolute', position: { left: x, top: y }, pointerFilter: 'none' }}>

      <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width: 700 * s, flexDirection: 'column', pointerFilter: 'none' }}>

        <Label value="DUNGEONS OF ANTROM" color={gold} fontSize={11 * s} textAlign="middle-left" textWrap="nowrap"

          uiTransform={{ width: '100%', height: 18 * s, flexShrink: 0, pointerFilter: 'none' }} />

        <Label value={state.hasCreatedCharacter ? t('Switch champion') : t('Choose your champion')} font="serif" color={white} fontSize={32 * s}

          textAlign="middle-left" textWrap="nowrap"

          uiTransform={{ width: '100%', height: 44 * s, flexShrink: 0, pointerFilter: 'none' }} />

        <UiEntity uiTransform={{ width: 200 * s, height: 2 * s, margin: { top: 6 * s }, flexShrink: 0, pointerFilter: 'none' }}

          uiBackground={{ color: gold }} />

      </UiEntity>

      <UiEntity uiTransform={{ positionType: 'absolute', position: { right: 0, top: 18 * s }, pointerFilter: 'none' }}>

        {state.hasCreatedCharacter && <Action id="close" text="×" onClick={closePicker} width={38} height={38} scale={s} fontSize={26} accent="gold" disabled={state.confirming} />}

        {!state.hasCreatedCharacter && isPickerFromSave() && <Action id="picker-back" text={t('Back')} onClick={pickerBackToTitle} width={90} height={38} scale={s} fontSize={14} accent="gold" disabled={state.confirming} />}

      </UiEntity>

      <OutfitPresets scale={s} />

      {editing && <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 654 * s }, width: 234 * s, pointerFilter: 'none' }}>

        <LanguageRow scale={s * 0.82} columns={4} caption="below" />

      </UiEntity>}

      {editing ? <AppearanceEditor scale={s} /> : <ChampionCard scale={s} />}

      {editing && <PreviewControls scale={s} />}

      <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 794 * s, top: 650 * s }, width: 486 * s,

        flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>

        <Label value={state.confirmationError ? t(state.confirmationError)

          : state.hasCreatedCharacter ? t('Each champion keeps its own equipped gear.') : t('Gear can be changed after you enter.')} color={state.confirmationError ? coral : muted}

          fontSize={13 * s} uiTransform={{ width: '100%', height: 28 * s, margin: { bottom: 8 * s }, flexShrink: 0, pointerFilter: 'none' }} />

        <Action id="confirm"

          text={state.confirming ? t('Entering the hall…') : state.confirmationError ? t('Try again')

            : state.loading === 'error' ? t('Retry this look') : state.hasCreatedCharacter ? t('Switch to {name}', { name: t(selected.name) }) : t('Enter the hall')}

          onClick={state.loading === 'error' ? () => selectCharacter(selected.id) : () => { customising = false; confirmCharacter() }}

          width={438} height={52} scale={s} fontSize={18} primary accent="gold"

          disabled={state.confirming || state.loading === 'loading'} />

      </UiEntity>

    </UiEntity>

  </UiEntity>

}

import { PlayerProfileUi, ProfileRewardToast } from './playerProfileUi'
import { profileTarget, closePlayerProfile, setRewardNoticeVisibility, pauseRewardNotice } from './playerProfile'
import { registerTransitionMenuCleanup, closeTransitionMenus } from './uiLifecycle'
import { onDungeonLoaded } from './dungeon'
import { closeTalk } from './hallTalk'
import { ConnectionReportUi } from './connectionReportUi'

export function setupCharacterPickerUi() {
  const hallUnobscured = () => !sceneTransitionActive() && !isTitleOpen() && !getPickerState().open
    && !tutorialActive() && !getCombatState().open && !getInventoryState().open
    && !isSettingsOpen() && !isBarrowRunOpen() && !isGravewatchOpen()
    && !getLobbyState().open && !isUpgradePickerOpen() && !profileTarget
  setRewardNoticeVisibility(hallUnobscured)
  onInventoryClosed(resetInventoryDialogs)
  onDungeonLoaded(closeTransitionMenus)
  registerTransitionMenuCleanup(() => {
    // Silent closes must not invoke callbacks that reopen the previous screen.
    closeSettings(false)
    closeInventory(false)
    resetInventoryDialogs()
    closeUpgradePicker()
    closeGravewatch()
    closePlayerProfile()
    closeCombat()
    closePicker()
    closeLobby()
    clearGravecallerRevealForTransition()
    closeTalk()
    cancelGroundTarget()
    customising = false
    updatesOpen = false
    pauseRewardNotice()
  })

  const content = () => sceneTransitionActive() ? <SceneTransitionUi /> : profileTarget ? <PlayerProfileUi /> : tutorialActive() ? <TutorialOverlay /> : getCombatState().open ? <CombatUi /> : getInventoryState().open ? <InventoryUi />

    : isTitleOpen() ? <TitleScreen /> : getPickerState().open ? <Picker />

      : isSettingsOpen() ? <SettingsUi /> : isBarrowRunOpen() ? <BarrowRunUi /> : isGravewatchOpen() ? <GravewatchUi /> : getLobbyState().open ? <LobbyUi /> : isUpgradePickerOpen() ? <UpgradeUi /> : <WorldHudUi />

  const root = () => <UiEntity uiTransform={wholeCanvas()}>

    {content()}
    {targeting&&<UiEntity uiTransform={{positionType:'absolute',position:{top:100,left:'30%'},width:'40%',height:64,flexDirection:'row',alignItems:'center',pointerFilter:'none'}} uiBackground={{color:ink}}>
    <Label value={targeting.def.name+(targeting.keyboard?' / Press '+(targeting.slot+1)+' again to cast. F cancels.':' / Click ground to cast')} color={gold} fontSize={20} uiTransform={{width:'75%',height:64,pointerFilter:'none'}}/>
    <Action id="cancel-ground-skill" text="Cancel" onClick={cancelGroundTarget} width={110} height={44} scale={1}/>
    </UiEntity>}
    {hallUnobscured() && <ProfileRewardToast />}
    {isForgeShowOpen() && <ForgeShowUi />}

    <ConnectionReportUi />

  </UiEntity>

  // Every layout is drawn in virtual pixels of one screen (uiScale.ts); the SDK

  // scales it to the whole canvas.

  ReactEcsRenderer.setUiRenderer(root, uiRendererOptions())

  // The explorer says what platform this is only after main() has run; a phone

  // gets its own, larger-drawing virtual screen once the answer is in.

  executeTask(async () => {

    try {

      const info = await getExplorerInformation({})

      if (info.platform.toLowerCase() === 'mobile') ReactEcsRenderer.setUiRenderer(root, uiRendererOptions(true))

    } catch {

      // Desktop sizing stands.

    }

  })

}

