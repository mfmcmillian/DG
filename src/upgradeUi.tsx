// The pit's sheet: which weapon or armor piece to offer. Each of the hero's items is a card
// with its icon, its level now and the one the fire will give it, and the coins
// it asks; what the hero has on wears a WORN tag and comes first, since that is
// what the next fight feels. Pick one, confirm, and the coins are spent and the shot begins
// (src/pitCinematic.ts). Same dark sheet and gold rule as the settings;
// the world camera stays where it is behind the veil, so the hero is still by
// the fire when the sheet closes.

import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { engine, InputModifier, PointerLock } from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import { onDungeonLoaded } from './dungeon'
import { STAR_HEALTH } from './armor'
import { getEquipmentItemOrNull } from './equipmentCatalog'
import { t, tn } from './i18n'
import { showGravewatchItems } from './gravewatchUi'
import { getLootState } from './loot'
import { MYTHIC_TOME_COST, STAR_LEVELS, starsOf, TOME_COSTS, tomeCounts } from './shared/gearBag'
import { MYTHIC_STEP, nextSpecial, SPECIAL_INFO, SpecialId, specialsAt, specialStep } from './shared/specials'
import { menuColors, MenuAction as Action, CoinAmount, levelLabel } from './menuUi'
import { startPitCinematic } from './pitCinematic'
import { attemptUpgrade, LEVEL_FLAT_DAMAGE, LEVEL_PERCENT, UpgradeOffer, upgradeOffers } from './upgrades'
import { MAX_LEVEL } from './shared/upgradeRanks'
import { RARITIES } from './weapons'
import { sheetLayout, uiViewport, wholeCanvas } from './uiScale'

const { white, muted, gold, ink, panel, card, line, goldLine, coral } = menuColors
const MYTHIC = RARITIES.mythic.color
const veil = Color4.create(0.01, 0.02, 0.03, 0.62)
const sheet = Color4.create(0.025, 0.045, 0.07, 0.97)
const FRAME = { width: 760, height: 600 }
const CARD = { width: 148, height: 172, gap: 12 }
const PER_ROW = 4
const PER_PAGE = 8

let open = false
let selectedId = ''
let page = 0
let hovered = ''

export function isUpgradePickerOpen(): boolean {
  return open
}

/** The sheet closes on its own when the hall is left with it up (the host started the run). */
export function initializeUpgradePicker() {
  onDungeonLoaded(closeUpgradePicker)
}

/** Open the sheet (the prompt at the pit). False when it is up already or the hero owns nothing to offer. */
export function openUpgradePicker(): boolean {
  if (open) return false
  const offers = upgradeOffers()
  if (!offers.length) return false
  open = true
  page = 0
  hovered = ''
  selectedId = offers.find((o) => !!o.to && o.affordable)?.uid ?? offers[0].uid
  InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableAll: true }) })
  PointerLock.createOrReplace(engine.CameraEntity, { isPointerLocked: false })
  return true
}

export function closeUpgradePicker() {
  if (!open) return
  open = false
  const current = InputModifier.getOrNull(engine.PlayerEntity)
  if (current?.mode?.$case === 'standard' && current.mode.standard.disableAll) InputModifier.deleteFrom(engine.PlayerEntity)
}

/** A step above the coin levels: it asks tomes as well as coins. */
function onTomes(offer: UpgradeOffer): boolean {
  return offer.tomes > 0 || offer.mythics > 0
}

/** "20 Tomes" or "10 Mythic Tomes": the tomes such a step asks. */
function tomeCount(offer: UpgradeOffer): string {
  return offer.mythic ? tn(offer.mythics, '1 Mythic Tome', '{n} Mythic Tomes') : tn(offer.tomes, '1 Tome', '{n} Tomes')
}

/** "20 Tomes + 1560 coins": everything such a step asks. */
function tomePrice(offer: UpgradeOffer): string {
  return `${tomeCount(offer)} + ${offer.coins} ${t('coins')}`
}

/**
 * For a copy on the star steps: what each star is worth, the special the
 * chosen step unlocks (or the next one and when), and those already earned
 * (src/shared/specials.ts). Empty for a copy still on the coin levels.
 */
function specialsBlurb(chosen: UpgradeOffer): string {
  const step = specialStep(chosen.rank, chosen.from)
  if (!onTomes(chosen) && step === 0) return ''
  const weapon = !!getEquipmentItemOrNull(chosen.id)?.weapon
  const say = (id: SpecialId) => `${t(SPECIAL_INFO[id].name)} (${t(SPECIAL_INFO[id].about)})`
  const parts: string[] = []
  if (chosen.to && !chosen.mythic) {
    parts.push(weapon
      ? t('Each star adds {pct}% weapon damage and +{flat} flat damage.', { pct: LEVEL_PERCENT * STAR_LEVELS, flat: LEVEL_FLAT_DAMAGE * STAR_LEVELS })
      : t('Each star adds {pct}% to this armor\'s damage and defense, and +{health} health or +{stamina} stamina.', { pct: LEVEL_PERCENT * STAR_LEVELS, health: STAR_HEALTH, stamina: STAR_LEVELS }))
  }
  const next = nextSpecial(weapon, step)
  if (next && chosen.to) {
    const reached = chosen.mythic ? MYTHIC_STEP : starsOf(chosen.to)
    parts.push(reached >= next.at
      ? t('This step unlocks {special}.', { special: say(next.id) })
      : t('At {when}: {special}.', { when: next.at === MYTHIC_STEP ? t('Mythic') : levelLabel(MAX_LEVEL + next.at), special: say(next.id) }))
  }
  const have = specialsAt(weapon, step).map(say)
  if (have.length) parts.push(t('Earned: {list}.', { list: have.join(' · ') }))
  return parts.join(' ')
}

/** The footer's line for the chosen card: what it costs, or why the fire will not have it. */
function offerLine(chosen: UpgradeOffer | undefined): string {
  if (!chosen) return ''
  if (!chosen.to) return chosen.rarity === 'mythic' ? t('Mythic: nothing stands above it') : t('Already at level {n}', { n: chosen.from })
  if (!chosen.affordable) return chosen.mythics > tomeCounts().mythic ? t('Not enough Mythic Tomes') : chosen.tomes > tomeCounts().plain ? t('Not enough tomes') : t('Not enough coins')
  if (chosen.mythic) return t('{price} · the fire makes it Mythic', { price: tomePrice(chosen) })
  if (chosen.tomes) return t(chosen.equipped ? '{price} · worn now · the fire always takes' : '{price} · the fire always takes', { price: tomePrice(chosen) })
  return t(chosen.equipped ? '{n} coins · worn now · the fire always takes' : '{n} coins · the fire always takes', { n: chosen.coins })
}

/** The fire asks tomes the hero does not hold. */
function shortOfTomes(offer: UpgradeOffer | undefined): boolean {
  return !!offer?.to && !offer.affordable && (offer.mythics > tomeCounts().mythic || offer.tomes > tomeCounts().plain)
}

/** Tomes are sold on the event sheet's Items page: leave the pit's sheet and open that one. */
function getTomes() {
  closeUpgradePicker()
  showGravewatchItems()
}

function confirm() {
  const result = attemptUpgrade(selectedId)
  if (!result) return
  closeUpgradePicker()
  startPitCinematic(result)
}

/** Turn the page; the selection follows onto it so the footer always describes a card in view. */
function turnPage(step: number, offers: UpgradeOffer[], pages: number) {
  page = Math.max(0, Math.min(pages - 1, page + step))
  const shown = offers.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE)
  if (!shown.some((o) => o.uid === selectedId)) selectedId = (shown.find((o) => !!o.to && o.affordable) ?? shown[0])?.uid ?? selectedId
}

/** In virtual pixels of the UI root (uiScale.ts): the sheet fits the room the screen has, and never grows past its drawn size. */
function layout() {
  const { width: screenWidth, reserved, mobile } = uiViewport()
  // Clear of the explorer's chat column on the left, as the main menu is (menuLayout.ts). A phone has no chat column.
  const left = mobile ? 24 : Math.max(screenWidth * 0.25, reserved.left) + 24
  return sheetLayout(FRAME, { left, right: 24, top: 48, bottom: 24 })
}

function WeaponCard({ offer, scale: s }: { key?: string; offer: UpgradeOffer; scale: number }) {
  const item = getEquipmentItemOrNull(offer.id)
  const id = `up-${offer.uid}`
  const selected = selectedId === offer.uid
  const hover = hovered === id
  const rarity = RARITIES[offer.rarity]
  const to = offer.to
  const dim = !to
  return <UiEntity key={id} uiTransform={{ width: CARD.width * s, height: CARD.height * s, margin: { right: CARD.gap * s, bottom: CARD.gap * s },
    padding: 8 * s, borderRadius: 4 * s, borderWidth: (selected ? 2 : 1) * s, borderColor: selected ? gold : hover ? goldLine : rarity.rank > 0 ? rarity.color : line,
    flexDirection: 'column', alignItems: 'center', opacity: dim ? 0.55 : 1, flexShrink: 0, pointerFilter: 'block' }}
    uiBackground={{ color: selected ? Color4.create(0.16, 0.12, 0.06, 0.96) : hover ? card : panel }}
    onMouseEnter={() => { hovered = id }} onMouseLeave={() => { if (hovered === id) hovered = '' }}
    onMouseDown={() => { selectedId = offer.uid }}>
    {item?.icon ? <UiEntity uiTransform={{ width: 72 * s, height: 72 * s, flexShrink: 0, pointerFilter: 'none' }}
      uiBackground={{ textureMode: 'stretch', texture: { src: item.icon } }} />
      : <UiEntity uiTransform={{ width: 72 * s, height: 72 * s, flexShrink: 0, pointerFilter: 'none' }} />}
    <Label value={item ? t(item.name) : offer.id} color={white} fontSize={13 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 18 * s, margin: { top: 2 * s }, flexShrink: 0, pointerFilter: 'none' }} />
    <Label value={t(rarity.label)} color={rarity.color} fontSize={11.5 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 16 * s, flexShrink: 0, pointerFilter: 'none' }} />
    <UiEntity uiTransform={{ width: '100%', height: 16 * s, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
      <Label value={levelLabel(offer.from)} color={muted} fontSize={12 * s} textAlign="middle-right" textWrap="nowrap"
        uiTransform={{ width: 50 * s, height: '100%', pointerFilter: 'none' }} />
      <Label value={to ? '→' : ''} color={muted} fontSize={12 * s} textAlign="middle-center" textWrap="nowrap"
        uiTransform={{ width: 18 * s, height: '100%', pointerFilter: 'none' }} />
      <Label value={!to ? '' : offer.mythic ? t('Mythic') : levelLabel(to)} color={!to ? muted : offer.mythic ? MYTHIC : gold} fontSize={12 * s} textAlign="middle-left" textWrap="nowrap"
        uiTransform={{ width: 50 * s, height: '100%', pointerFilter: 'none' }} />
    </UiEntity>
    {!to ? <Label value={t('Cannot rise further')} color={muted} fontSize={12 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 16 * s, margin: { top: 2 * s }, flexShrink: 0, pointerFilter: 'none' }} />
      : !onTomes(offer) ? <CoinAmount value={offer.coins} scale={s} fontSize={12} color={offer.affordable ? gold : coral} align="left" height={16} />
      // A star: its tomes, then its coins, on the one line the card has.
      : <UiEntity uiTransform={{ width: '100%', height: 16 * s, margin: { top: 2 * s }, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
        <Label value={tomeCount(offer)} color={offer.affordable ? (offer.mythic ? MYTHIC : gold) : coral} fontSize={11 * s} textWrap="nowrap"
          uiTransform={{ height: '100%', margin: { right: 5 * s }, pointerFilter: 'none' }} />
        <CoinAmount value={offer.coins} scale={s} fontSize={11} color={offer.affordable ? gold : coral} align="left" height={16} />
      </UiEntity>}
    {offer.equipped && <UiEntity uiTransform={{ width: 46 * s, height: 16 * s, positionType: 'absolute', position: { top: -8 * s, right: 8 * s },
      borderRadius: 8 * s, alignItems: 'center', justifyContent: 'center', pointerFilter: 'none' }}
      uiBackground={{ color: gold }}>
      <Label value={t('WORN')} color={ink} font="sans-serif" fontSize={10 * s} textWrap="nowrap"
        uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }} />
    </UiEntity>}
  </UiEntity>
}

/** Phone layout uses readable type at the mobile virtual resolution, not desktop scaling. */
function MobileUpgradeUi() {
  const viewport = uiViewport()
  const width = viewport.width - 32, height = viewport.height - 32
  const inner = width - 34
  const bodyHeight = height - 34 - 64 - 58
  const gridWidth = inner * .65, detailWidth = inner * .33
  const offers = upgradeOffers()
  const pages = Math.max(1, Math.ceil(offers.length / 3))
  page = Math.min(page, pages - 1)
  // Opening selects the first affordable offer, which can be beyond the first page.
  const selectedIndex = offers.findIndex(o => o.uid === selectedId)
  if (selectedIndex >= 0 && Math.floor(selectedIndex / 3) !== page) page = Math.floor(selectedIndex / 3)
  const shown = offers.slice(page * 3, page * 3 + 3)
  const chosen = shown.find(o => o.uid === selectedId) ?? shown[0]
  const item = chosen ? getEquipmentItemOrNull(chosen.id) : undefined
  const turn = (step: number) => {
    page = Math.max(0, Math.min(pages - 1, page + step))
    selectedId = offers[page * 3]?.uid ?? ''
  }
  const text = (value: string, h: number, size = 26, color = white) => <Label value={value} fontSize={size} color={color} textAlign="middle-left" textWrap="wrap" uiTransform={{ width: '100%', height: h, flexShrink: 0, pointerFilter: 'none' }} />
  return <UiEntity uiTransform={{ ...wholeCanvas(), pointerFilter: 'block' }} uiBackground={{ color: veil }}>
    <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 16, top: 16 }, width, height, padding: 16, borderWidth: 1, borderColor: goldLine, borderRadius: 10, flexDirection: 'column' }} uiBackground={{ color: sheet }}>
      <UiEntity uiTransform={{ width: '100%', height: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
        <Label value={t('Upgrade pit')} fontSize={32} color={gold} textAlign="middle-left" uiTransform={{ width: 460, height: 56, margin: { left: 230 } }} />
        <CoinAmount value={getLootState().coins} scale={1} fontSize={28} width={160} height={52} />
        <Action id="mobile-up-close" text="×" onClick={closeUpgradePicker} width={64} height={52} scale={1} fontSize={30} />
      </UiEntity>
      <UiEntity uiTransform={{ width: '100%', height: bodyHeight, flexDirection: 'row', justifyContent: 'space-between', flexShrink: 0 }}>
        <UiEntity uiTransform={{ width: gridWidth, height: '100%', flexDirection: 'row' }}>
          {shown.map(offer => {
            const gear = getEquipmentItemOrNull(offer.id)
            const active = offer.uid === chosen?.uid
            return <UiEntity key={offer.uid} uiTransform={{ width: '32%', height: '100%', margin: { right: '1%' }, padding: 12, borderWidth: 2, borderColor: active ? gold : line, borderRadius: 8, flexDirection: 'column', alignItems: 'center', pointerFilter: 'block' }} uiBackground={{ color: active ? Color4.create(.16, .12, .06, 1) : panel }} onMouseDown={() => { selectedId = offer.uid }}>
              <Label value={offer.equipped ? t('Equipped') : t(RARITIES[offer.rarity].label)} fontSize={22} color={gold} uiTransform={{ width: '100%', height: 34, flexShrink: 0 }} />
              <UiEntity uiTransform={{ width: 116, height: 116, flexShrink: 0 }} uiBackground={gear?.icon ? { textureMode: 'stretch', texture: { src: gear.icon } } : { color: panel }} />
              <Label value={gear ? t(gear.name) : offer.id} fontSize={24} color={white} textWrap="wrap" textAlign="middle-center" uiTransform={{ width: '100%', height: 94, flexShrink: 0 }} />
              <Label value={offer.to ? levelLabel(offer.from) + ' → ' + (offer.mythic ? t('Mythic') : levelLabel(offer.to)) : levelLabel(offer.from) + ' · Max'} fontSize={26} color={gold} uiTransform={{ width: '100%', height: 40, flexShrink: 0 }} />
              <Label value={!offer.to ? t('Cannot rise further') : onTomes(offer) ? tomePrice(offer) : offer.coins + ' coins'} fontSize={24} color={offer.to && !offer.affordable ? coral : white} uiTransform={{ width: '100%', height: 38, flexShrink: 0 }} />
            </UiEntity>
          })}
        </UiEntity>
        <UiEntity uiTransform={{ width: detailWidth, height: '100%', padding: 16, borderWidth: 1, borderColor: goldLine, borderRadius: 8, flexDirection: 'column' }} uiBackground={{ color: panel }}>
          {text(item ? t(item.name) : t('Select an item'), 88, 28, gold)}
          {text(!chosen ? '' : !chosen.to ? levelLabel(chosen.from) + ' · Max' : levelLabel(chosen.from) + ' → ' + (chosen.mythic ? t('Mythic') : levelLabel(chosen.to)), 40)}
          {text(!chosen?.to ? 'This item is fully upgraded.' : chosen.mythic ? 'The fire makes this item Mythic.' : item?.slot === 'weapon' ? '+' + LEVEL_PERCENT * (onTomes(chosen) ? STAR_LEVELS : 1) + '% weapon damage and +' + LEVEL_FLAT_DAMAGE * (onTomes(chosen) ? STAR_LEVELS : 1) + ' flat damage.' : 'Improves this armor’s existing bonuses.', 94, 24)}
          {/* A step above the coin levels asks tomes too: what the hero holds of them. */}
          {text(!chosen?.to ? '' : onTomes(chosen) ? t('Tomes {a}  ·  Mythic {b}', { a: tomeCounts().plain, b: tomeCounts().mythic })
            : !chosen.affordable ? 'Need ' + Math.max(0, chosen.coins - getLootState().coins) + ' more coins' : 'Guaranteed upgrade', 40, 24, chosen?.to && !chosen.affordable ? coral : muted)}
          <UiEntity uiTransform={{ flexGrow: 1 }} />
          {shortOfTomes(chosen)
            ? <Action id="mobile-up-tomes" text={t('Get tomes') + ' ›'} onClick={getTomes} width={detailWidth - 34} height={56} scale={1} fontSize={26} primary />
            : <Action id="mobile-up-confirm" text={!chosen?.to ? 'Fully upgraded' : 'Upgrade · ' + (onTomes(chosen) ? tomePrice(chosen) : chosen.coins + ' coins')} onClick={() => { if (chosen) { selectedId = chosen.uid; confirm() } }} width={detailWidth - 34} height={56} scale={1} fontSize={26} primary disabled={!chosen?.to || !chosen.affordable} />}
        </UiEntity>
      </UiEntity>
      <UiEntity uiTransform={{ width: '100%', height: 58, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', flexShrink: 0 }}>
        <Action id="mobile-up-prev" text="‹" onClick={() => turn(-1)} width={72} height={52} scale={1} fontSize={28} disabled={page === 0} />
        <Label value={(page + 1) + ' / ' + pages} fontSize={26} color={white} uiTransform={{ width: 120, height: 52 }} />
        <Action id="mobile-up-next" text="›" onClick={() => turn(1)} width={72} height={52} scale={1} fontSize={28} disabled={page >= pages - 1} />
      </UiEntity>
    </UiEntity>
  </UiEntity>
}

export function UpgradeUi() {
  if (uiViewport().mobile) return <MobileUpgradeUi />
  const { scale: s, width, height, x, y, inner } = layout()
  const offers = upgradeOffers()
  const pages = Math.max(1, Math.ceil(offers.length / PER_PAGE))
  page = Math.min(page, pages - 1)
  const shown = offers.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE)
  const chosen = offers.find((o) => o.uid === selectedId)
  const coins = getLootState().coins
  const canOffer = !!chosen?.to && chosen.affordable
  // The grid takes the sheet's whole width and centres the cards with padding: a row sized to
  // the cards exactly wrapped the fourth one at some scales, over a fraction of a pixel.
  const gridPad = (inner - (PER_ROW * (CARD.width + CARD.gap) - CARD.gap)) / 2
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
          <Label value={t('Upgrade pit')} font="serif" color={white} fontSize={32 * s} textAlign="middle-left" textWrap="nowrap"
            uiTransform={{ width: 300 * s, height: 42 * s, flexShrink: 0, pointerFilter: 'none' }} />
        </UiEntity>
        <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
          <Label value={t('Tomes {a}  ·  Mythic {b}', { a: tomeCounts().plain, b: tomeCounts().mythic })} color={muted} fontSize={13 * s} textAlign="middle-right" textWrap="nowrap"
            uiTransform={{ width: 190 * s, height: 38 * s, margin: { right: 14 * s }, pointerFilter: 'none' }} />
          <CoinAmount value={coins} scale={s} fontSize={16} width={120} height={38} />
          <UiEntity uiTransform={{ width: 16 * s, pointerFilter: 'none' }} />
          <Action id="upgrade-close" text="×" onClick={closeUpgradePicker} width={38} height={38} scale={s} fontSize={26} accent="gold" />
        </UiEntity>
      </UiEntity>
      <UiEntity uiTransform={{ width: 200 * s, height: 2 * s, margin: { bottom: 10 * s }, flexShrink: 0, pointerFilter: 'none' }}
        uiBackground={{ color: gold }} />
      <Label value={(chosen && specialsBlurb(chosen)) || t('Offer gear to the fire to forge it up to level {max}. Each level adds {pct}% weapon damage or armor damage and defense. Health and stamina gain flat points; weapons also gain +{flat} flat damage.', { max: MAX_LEVEL, pct: LEVEL_PERCENT, flat: LEVEL_FLAT_DAMAGE })
        + ' ' + t('Legendary gear then earns up to {top} stars on tomes; {n} Mythic Tomes then make it Mythic.', { top: TOME_COSTS.length, n: MYTHIC_TOME_COST })}
        color={chosen && specialsBlurb(chosen) ? gold : muted} fontSize={13 * s} textAlign="top-left" textWrap="wrap"
        uiTransform={{ width: '100%', height: 52 * s, margin: { bottom: 10 * s }, flexShrink: 0, pointerFilter: 'none' }} />

      <UiEntity uiTransform={{ width: '100%', height: (PER_PAGE / PER_ROW) * (CARD.height + CARD.gap) * s, padding: { left: gridPad * s }, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'flex-start', flexShrink: 0, pointerFilter: 'none' }}>
        {shown.map((offer) => <WeaponCard key={offer.uid} offer={offer} scale={s} />)}
      </UiEntity>

      <UiEntity uiTransform={{ width: '100%', height: 44 * s, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
        <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
          {pages > 1 && <Action id="upgrade-prev" text="‹" onClick={() => turnPage(-1, offers, pages)} width={38} height={38} scale={s} fontSize={20} accent="gold" disabled={page === 0} />}
          {pages > 1 && <Label value={`${page + 1} / ${pages}`} color={muted} fontSize={12 * s} textAlign="middle-center" textWrap="nowrap"
            uiTransform={{ width: 56 * s, height: 38 * s, pointerFilter: 'none' }} />}
          {pages > 1 && <Action id="upgrade-next" text="›" onClick={() => turnPage(1, offers, pages)} width={38} height={38} scale={s} fontSize={20} accent="gold" disabled={page >= pages - 1} />}
        </UiEntity>
        <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
          {/* Short of tomes: the line is a way to the sheet that sells them. */}
          {shortOfTomes(chosen)
            ? <Label value={`${offerLine(chosen)}  ·  ${t('Get tomes')} ›`} color={hovered === 'get-tomes' ? white : coral} fontSize={13 * s} textAlign="middle-right" textWrap="nowrap"
              uiTransform={{ width: 270 * s, height: 38 * s, margin: { right: 12 * s }, pointerFilter: 'block' }}
              onMouseDown={getTomes} onMouseEnter={() => { hovered = 'get-tomes' }} onMouseLeave={() => { if (hovered === 'get-tomes') hovered = '' }} />
            : <Label value={offerLine(chosen)}
              color={chosen?.to && !chosen.affordable ? coral : muted} fontSize={13 * s} textAlign="middle-right" textWrap="nowrap"
              uiTransform={{ width: 270 * s, height: 38 * s, margin: { right: 12 * s }, pointerFilter: 'none' }} />}
          <Action id="upgrade-cancel" text={t('Cancel')} onClick={closeUpgradePicker} width={100} height={40} scale={s} fontSize={14} accent="gold" />
          <UiEntity uiTransform={{ width: 10 * s, pointerFilter: 'none' }} />
          <Action id="upgrade-confirm" text={t('Offer to the fire')} onClick={confirm} width={160} height={40} scale={s} fontSize={14} accent="gold" primary disabled={!canOffer} />
        </UiEntity>
      </UiEntity>
    </UiEntity>
  </UiEntity>
}
