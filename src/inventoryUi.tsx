import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import {
  getInventoryState, getInventoryItems, getInventoryNewItems,
  getCommittedLoadout, inventoryEntry, InventoryEntry, FREE_COPY, INVENTORY_PAGE_SIZE,
  setInventoryFilter, setInventoryPage, entryPowerScore,
  equipInventoryEntry, unequipInventorySlot, switchInventoryClass, autoEquipBest, closeInventory, releaseWornCopy
} from './inventory'
import { CHARACTERS, CharacterId, isCharacterUnlocked } from './characterPicker'
import { EquipmentItem, EquipmentSlot, EQUIPMENT_SLOTS, getEquipmentItem, getUnequippedItem } from './equipmentCatalog'
import { menuColors, MenuAction as Action, CoinAmount, SheetClose, sheetCloseSize } from './menuUi'
import { gearDisplayName, RARITIES, rarityOf, weaponStats } from './weapons'
import { armorBonuses, armorPieceStats } from './armor'
import { HeroAttackMotion, resolveCombatHit } from './combatActions'
import { heroClassOf } from './heroClasses'
import { upgradeAffixOf, upgradeLevelOf, upgradeRankOf } from './shared/upgradeRanks'
import { t } from './i18n'
import { isGearNew } from './newGear'
import { copyCommittedBy, getCommittedCopy } from './equipmentState'
import { getLootState, spendCoins } from './loot'
import { sellGear, sellPrice } from './sell'
import { BAG_STEP, bagExpandCost, BagKind, expandBag } from './shared/gearBag'
import { sheetLayout, uiViewport, wholeCanvas } from './uiScale'

const { white, muted, gold, green, line, panel, card, selectedGold, goldLine, coral } = menuColors
const veil = Color4.create(0.01, 0.02, 0.03, 0.62)
const sheet = Color4.create(0.025, 0.045, 0.07, 0.97)
const ink = Color4.create(0.12, 0.08, 0.02, 1)
const FRAME = { width: 820, height: 612 }

let hovered = ''
let hoveredEntry: InventoryEntry | undefined
/** The tile last clicked: ringed white, shown in the strip when nothing is hovered, and what the footer's Sell button sells. */
let selectedUid: string | undefined
/** The copy whose sale is being confirmed. */
let confirmSale: InventoryEntry | undefined

/** A copy the hero can part with: one in the bag that no other champion has on. Starters are not for sale. */
function sellable(entry: InventoryEntry): boolean {
  if (entry.virtual) return false
  const worn = copyCommittedBy(entry.uid)
  return !worn || worn.characterId === getInventoryState().characterId
}

function selectedEntry(): InventoryEntry | undefined {
  const entry = selectedUid ? inventoryEntry(selectedUid) : undefined
  if (!entry) selectedUid = undefined
  return entry
}

/** A tab or slot click: the list changes under the selection, so it lets go. */
function filterTo(filter: Parameters<typeof setInventoryFilter>[0]) {
  selectedUid = undefined
  setInventoryFilter(filter)
}

function confirmSell() {
  if (!confirmSale) return
  const uid = confirmSale.uid
  confirmSale = undefined
  if (hoveredEntry?.uid === uid) { hovered = ''; hoveredEntry = undefined }
  if (selectedUid === uid) selectedUid = undefined
  // What was clicked on just now is worn: the slot goes back to what it had first.
  if (releaseWornCopy(uid)) sellGear(uid)
}

/** Pay to sew BAG_STEP more slots of `kind` onto the bag. */
function buyBagRoom(kind: BagKind) {
  const cost = bagExpandCost(kind)
  if (!cost || !spendCoins(cost)) return
  expandBag(kind)
}

/** The button that buys more room of `kind` in the bag, for the footer. */
function BagRoom({ kind, coins, scale: s }: { kind: BagKind; coins: number; scale: number }) {
  const cost = bagExpandCost(kind)
  return <Action id={`bag-expand-${kind}`} text={cost ? t('+{n} slots', { n: BAG_STEP }) : t('Bag is full size')} coins={cost || undefined}
    onClick={() => buyBagRoom(kind)} width={100} height={28} scale={s} fontSize={11} accent="gold" disabled={!cost || coins < cost} />
}

function layout() {
  const { width: screenWidth, reserved, mobile } = uiViewport()
  const left = mobile ? 24 : Math.max(screenWidth * 0.25, reserved.left) + 24
  return sheetLayout(FRAME, { left, right: 24, top: 48, bottom: 24 }, { sidePadding: 24 })
}

function slotLabel(slot: EquipmentSlot) {
  return t(EQUIPMENT_SLOTS.find((entry) => entry.id === slot)?.label || slot)
}

function isEmptyItem(item?: EquipmentItem) {
  return !!item && item.id === getUnequippedItem(item.slot).id
}

function activeUid(itemId: string, slot: EquipmentSlot): string {
  const state = getInventoryState()
  return getCommittedCopy(state.characterId, slot) ?? FREE_COPY + itemId
}

function wornCopy(slot: EquipmentSlot): InventoryEntry {
  const state = getInventoryState()
  const committed = getCommittedLoadout(state.characterId)
  const item = getEquipmentItem(committed[slot])
  const uid = activeUid(item.id, slot)
  return inventoryEntry(uid) ?? {
    uid,
    item,
    rank: upgradeRankOf(item.id),
    level: upgradeLevelOf(item.id),
    affix: upgradeAffixOf(item.id),
    virtual: true
  }
}

type Copy = Pick<InventoryEntry, 'item' | 'rank' | 'level' | 'affix'>

const signed = (n: number, suffix = '') => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(Math.round(n * 10) / 10)}${suffix}`

/** The hits a copy lands; `level` overrides its forge level (0 = the weapon's base, before any upgrade). */
function weaponHits(characterId: string, copy: Copy, level = copy.level) {
  const cls = heroClassOf(characterId)
  const w = weaponStats(copy.item.id, true, copy.rank, level, copy.affix)
  const hit = (motion: HeroAttackMotion, finisher: boolean) => resolveCombatHit(motion, false, finisher, w).damage
  return {
    light: hit(cls.light[0], false),
    heavy: hit(cls.heavy, false),
    shots: cls.ranged[cls.heavy]?.count ?? 1
  }
}

function compareScore(characterId: string, entry: InventoryEntry, worn: InventoryEntry): number {
  if (isEmptyItem(worn.item)) return 1
  return Math.round((entryPowerScore(entry, characterId) - entryPowerScore(worn, characterId)) * 10) / 10
}

/** Another champion is wearing this exact copy: its name, or '' when free or ours. */
function wornByOther(entry: InventoryEntry): string {
  const state = getInventoryState()
  const assigned = copyCommittedBy(entry.uid)
  if (!assigned || assigned.characterId === state.characterId) return ''
  return CHARACTERS.find((c) => c.id === assigned.characterId)?.name ?? assigned.characterId
}

function armorLine(copy: Copy): string {
  const a = armorPieceStats(copy.item, () => copy.rank, () => copy.level, () => copy.affix)
  const parts: string[] = []
  if (a.toughness) parts.push(`${signed(-a.toughness, '%')} ${t('Damage taken').toLowerCase()}`)
  if (a.might) parts.push(`${signed(a.might, '%')} ${t('Damage dealt').toLowerCase()}`)
  if (a.health) parts.push(`${signed(a.health)} ${t('Health').toLowerCase()}`)
  if (a.stamina) parts.push(`${signed(a.stamina)} ${t('Stamina').toLowerCase()}`)
  return parts.join(' · ')
}

/**
 * The strip's two lines for the piece under the pointer: its stats now, and
 * below them the base (level 0) numbers next to what is worn, so a fresh drop
 * can be judged against an upgraded weapon on even terms.
 */
function hoverStatLine(characterId: string, entry: InventoryEntry): { text: string; detail: string; deltaText: string; better?: boolean } {
  const worn = wornCopy(entry.item.slot)
  const sameWorn = worn.uid === entry.uid && worn.item.id === entry.item.id
  const diff = sameWorn ? 0 : compareScore(characterId, entry, worn)
  const deltaText = sameWorn ? t('Equipped') : diff > 0 ? '▲ Better' : diff < 0 ? '▼ Worse' : t('Same')
  const better = diff > 0 ? true : diff < 0 ? false : undefined
  const wornShown = !sameWorn && !isEmptyItem(worn.item)
  if (entry.item.weapon) {
    const hits = (h: ReturnType<typeof weaponHits>) => `${h.light} · ${h.shots > 1 ? `${h.shots}×${h.heavy}` : h.heavy}`
    const a = weaponHits(characterId, entry)
    let detail = `${t('Base')} ${hits(weaponHits(characterId, entry, 0))}`
    if (wornShown && worn.item.weapon) {
      detail += `    ${t('Equipped')} Lv ${worn.level}: ${hits(weaponHits(characterId, worn))}  (${t('Base')} ${hits(weaponHits(characterId, worn, 0))})`
    }
    return { text: `${t('Light hit')} ${a.light}  ·  ${t('Heavy hit')} ${a.shots > 1 ? `${a.shots}×${a.heavy}` : a.heavy}`, detail, deltaText, better }
  }
  const detail = wornShown ? `${t('Equipped')} Lv ${worn.level}: ${armorLine(worn)}` : ''
  return { text: armorLine(entry), detail, deltaText, better }
}

function ItemIcon({ item, size, scale: s }: { item?: EquipmentItem; size: number; scale: number }) {
  return item?.icon && !isEmptyItem(item) ? <UiEntity
    uiTransform={{ width: size * s, height: size * s, flexShrink: 0, pointerFilter: 'none' }}
    uiBackground={{ textureMode: 'stretch', texture: { src: item.icon } }} /> :
    <Label value="—" fontSize={18 * s} color={muted} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: size * s, height: size * s, flexShrink: 0, pointerFilter: 'none' }} />
}

/** Top row: one champion, portrait and name. The active one is ringed in gold; clicking another swaps the hero in the world. */
function ClassChip({ id, name, portrait, scale: s }: { key?: string; id: CharacterId; name: string; portrait: string; scale: number }) {
  const state = getInventoryState()
  const active = state.characterId === id
  const key = `cls-${id}`
  const hover = hovered === key
  return <UiEntity uiTransform={{ width: 62 * s, height: 66 * s, margin: { right: 8 * s }, flexDirection: 'column', alignItems: 'center', flexShrink: 0, pointerFilter: 'block' }}
    onMouseEnter={() => { hovered = key }} onMouseLeave={() => { if (hovered === key) hovered = '' }}
    onMouseDown={() => switchInventoryClass(id)}>
    <UiEntity uiTransform={{ width: 48 * s, height: 48 * s, borderRadius: 24 * s, borderWidth: (active ? 2.5 : 1) * s,
      borderColor: active ? gold : hover ? goldLine : line, overflow: 'hidden', pointerFilter: 'none' }}
      uiBackground={{ color: active ? selectedGold : hover ? card : panel }}>
      <UiEntity uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }}
        uiBackground={{ textureMode: 'stretch', texture: { src: portrait } }} />
    </UiEntity>
    <Label value={t(name)} color={active ? gold : hover ? white : muted} fontSize={9.5 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 16 * s, margin: { top: 2 * s }, pointerFilter: 'none' }} />
  </UiEntity>
}

/** Left Panel: One of the 7 equipped slot icon boxes. Click to filter the bag to that slot; click again for all. */
function EquippedTile({ slot, size = 66, scale: s }: { key?: string; slot: EquipmentSlot; size?: number; scale: number }) {
  const state = getInventoryState()
  const worn = wornCopy(slot)
  const item = worn.item
  const empty = isEmptyItem(item)
  const id = `eq-${slot}`
  const hover = hovered === id
  const active = state.filter === slot
  const rarity = !empty ? RARITIES[rarityOf(item.id, worn.rank)] : undefined

  return <UiEntity uiTransform={{ width: (size + 6) * s, height: (size + 20) * s, flexDirection: 'column', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
    <UiEntity uiTransform={{ width: size * s, height: size * s, borderRadius: 8 * s,
      borderWidth: (active ? 2.5 : hover ? 2 : 1.5) * s,
      borderColor: active ? gold : hover ? goldLine : rarity && rarity.rank > 0 ? rarity.color : line,
      alignItems: 'center', justifyContent: 'center', pointerFilter: 'block' }}
      uiBackground={{ color: active ? selectedGold : hover ? card : sheet }}
      onMouseEnter={() => { hovered = id; hoveredEntry = empty ? undefined : worn }}
      onMouseLeave={() => { if (hovered === id) { hovered = ''; hoveredEntry = undefined } }}
      onMouseDown={() => filterTo(active ? (slot === 'weapon' ? 'weapon' : 'other') : slot)}>
      <ItemIcon item={item} size={size - 14} scale={s} />
      {active && rarity && rarity.rank > 0 && <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 2 * s, top: 2 * s },
        width: (size - 2 * 2.5 - 2 * 2) * s, height: (size - 2 * 2.5 - 2 * 2) * s, borderRadius: 6 * s, borderWidth: 1.5 * s, borderColor: rarity.color, pointerFilter: 'none' }} />}
      {!empty && worn.level > 1 && <Label value={`Lv ${worn.level}`} color={rarity?.color ?? white} fontSize={9.5 * s}
        textAlign="middle-left" textWrap="nowrap"
        uiTransform={{ positionType: 'absolute', position: { left: 4 * s, bottom: 2 * s }, width: 42 * s, height: 14 * s, pointerFilter: 'none' }} />}
    </UiEntity>
    <Label value={slotLabel(slot).toUpperCase()} color={active ? gold : muted} fontSize={9 * s} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 16 * s, margin: { top: 2 * s }, pointerFilter: 'none' }} />
  </UiEntity>
}

/** Right Panel: 5x3 grid tile. Single click immediately equips (or unequips armor if already worn). */
function GridTile({ entry, index, scale: s }: { key?: string; entry?: InventoryEntry; index: number; scale: number }) {
  const state = getInventoryState()
  const item = entry?.item
  const committed = getCommittedLoadout(state.characterId)
  const equipped = !!entry && committed[entry.item.slot] === entry.item.id && activeUid(entry.item.id, entry.item.slot) === entry.uid
  const id = entry ? `tile-${entry.uid}` : `empty-${index}`
  const hover = hovered === id && !!entry
  const fresh = !!entry && isGearNew(entry.uid)
  const rarity = entry && !isEmptyItem(item) ? RARITIES[rarityOf(entry.item.id, entry.rank)] : undefined
  const diff = entry && !equipped ? compareScore(state.characterId, entry, wornCopy(entry.item.slot)) : 0
  const selected = !!entry && entry.uid === selectedUid

  const onClick = entry ? () => {
    selectedUid = entry.uid
    if (equipped && entry.item.slot !== 'weapon') {
      unequipInventorySlot(entry.item.slot)
    } else {
      equipInventoryEntry(entry.uid)
    }
  } : undefined

  return <UiEntity uiTransform={{ width: 92 * s, height: 92 * s, margin: { right: index % 5 === 4 ? 0 : 10 * s, bottom: 10 * s },
    borderRadius: 8 * s, borderWidth: (equipped || selected || hover ? 2.5 : 1) * s,
    borderColor: equipped ? gold : selected ? white : hover ? goldLine : rarity && rarity.rank > 0 ? rarity.color : line,
    alignItems: 'center', justifyContent: 'center', opacity: entry ? 1 : 0.22, flexShrink: 0,
    pointerFilter: entry ? 'block' : 'none' }}
    uiBackground={{ color: equipped ? selectedGold : selected || hover ? card : panel }}
    onMouseEnter={entry ? () => { hovered = id; hoveredEntry = entry } : undefined}
    onMouseLeave={entry ? () => { if (hovered === id) { hovered = ''; hoveredEntry = undefined } } : undefined}
    onMouseDown={onClick}>
    {item && <ItemIcon item={item} size={68} scale={s} />}

    {/* Thin inner rarity ring so the gold ✓ frame does not hide what tier the worn item is */}
    {equipped && rarity && rarity.rank > 0 && <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 2 * s, top: 2 * s },
      width: (92 - 2 * 2.5 - 2 * 2) * s, height: (92 - 2 * 2.5 - 2 * 2) * s, borderRadius: 6 * s, borderWidth: 1.5 * s, borderColor: rarity.color, pointerFilter: 'none' }} />}

    {/* Bottom-left: Lv N */}
    {entry && entry.level > 1 && <Label value={`Lv ${entry.level}`} color={rarity?.color ?? white} fontSize={10 * s}
      textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ positionType: 'absolute', position: { left: 6 * s, bottom: 3 * s }, width: 48 * s, height: 15 * s, pointerFilter: 'none' }} />}

    {/* Bottom-right: ▲ / ▼ comparison arrow on unequipped items */}
    {diff !== 0 && <Label value={diff > 0 ? '▲' : '▼'} color={diff > 0 ? green : coral} fontSize={11 * s}
      textAlign="middle-right" textWrap="nowrap"
      uiTransform={{ positionType: 'absolute', position: { right: 5 * s, bottom: 3 * s }, width: 20 * s, height: 15 * s, pointerFilter: 'none' }} />}

    {/* Top-right: ✓ badge when equipped */}
    {equipped && <UiEntity uiTransform={{ positionType: 'absolute', position: { right: 4 * s, top: 4 * s },
      width: 20 * s, height: 20 * s, borderRadius: 10 * s, alignItems: 'center', justifyContent: 'center', pointerFilter: 'none' }}
      uiBackground={{ color: gold }}>
      <Label value="✓" color={ink} font="sans-serif" fontSize={12 * s} textAlign="middle-center" textWrap="nowrap"
        uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }} />
    </UiEntity>}

    {/* Top-left: NEW dot */}
    {fresh && <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 6 * s, top: 6 * s },
      width: 10 * s, height: 10 * s, borderRadius: 5 * s, pointerFilter: 'none' }}
      uiBackground={{ color: gold }} />}
  </UiEntity>
}

export function InventoryUi() {
  const state = getInventoryState()
  if (!state.open) {
    selectedUid = undefined
    confirmSale = undefined
    return null
  }
  // The copy went (sold, or lost from the bag) while its card was up: drop the card.
  if (confirmSale && !inventoryEntry(confirmSale.uid)) confirmSale = undefined
  const selected = selectedEntry()
  const salePrice = selected && sellable(selected) ? sellPrice(selected.item.id, selected.rank, selected.level) : undefined
  const { scale: s, x, y, width, height } = layout()
  const items = getInventoryItems()
  const pages = Math.max(1, Math.ceil(items.length / INVENTORY_PAGE_SIZE))
  const page = Math.min(state.page, pages - 1)
  const visibleItems = items.slice(page * INVENTORY_PAGE_SIZE, page * INVENTORY_PAGE_SIZE + INVENTORY_PAGE_SIZE)

  const coins = getLootState().coins
  const freshItems = getInventoryNewItems()
  const freshWeapons = freshItems.some((e) => e.item.slot === 'weapon')
  const freshArmor = freshItems.some((e) => e.item.slot !== 'weapon')

  const onWeaponTab = state.filter === 'weapon'
  const bagKind = onWeaponTab ? 'weapon' : 'armor'

  // Total Hero Stats for the Left Panel
  const loadout = getCommittedLoadout(state.characterId)
  const bonuses = armorBonuses(loadout)
  const weapon = wornCopy('weapon')
  const hits = weaponHits(state.characterId, weapon)
  const defPct = Math.round((1 - bonuses.toughness) * 1000) / 10

  // The strip shows what is under the pointer, else the last tile clicked
  const inspect = hoveredEntry ?? selected
  const inspectRarity = inspect ? RARITIES[rarityOf(inspect.item.id, inspect.rank)] : undefined
  const inspectStats = inspect ? hoverStatLine(state.characterId, inspect) : undefined
  const inspectWornBy = inspect ? wornByOther(inspect) : ''
  // Why the clicked tile cannot go: the free starter copy is not a thing in the bag; another champion's gear is theirs.
  const saleBlock = selected && salePrice === undefined
    ? (selected.virtual ? t('Starter · not for sale') : t('Worn by {name}', { name: t(wornByOther(selected)) }))
    : undefined

  return <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute', position: { left: 0, top: 0 }, pointerFilter: 'none' }}>
    {/* The veil is a sibling under the sheet, not its parent: a click on it closes, a click in the sheet cannot reach it. */}
    <UiEntity uiTransform={{ ...wholeCanvas(), pointerFilter: 'block' }} uiBackground={{ color: veil }} onMouseDown={closeInventory} />
    <UiEntity uiTransform={{ positionType: 'absolute', position: { left: x, top: y }, width, height,
      padding: 24 * s, borderRadius: 10 * s, borderWidth: s, borderColor: goldLine,
      flexDirection: 'column', pointerFilter: 'block' }}
      uiBackground={{ color: sheet }}>

      {/* Top Row: Champion portraits + Coins + Close */}
      <UiEntity uiTransform={{ width: '100%', height: Math.max(66, sheetCloseSize()) * s, margin: { bottom: 10 * s }, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', flexShrink: 0, pointerFilter: 'none' }}>
        <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'flex-start', pointerFilter: 'none' }}>
          <Label value={t('CHAMPION')} color={gold} fontSize={10 * s} textAlign="middle-left" textWrap="nowrap"
            uiTransform={{ width: 66 * s, height: 48 * s, margin: { right: 4 * s }, pointerFilter: 'none' }} />
          {CHARACTERS.map((ch) => {
            if (!isCharacterUnlocked(ch.id)) return null
            return <ClassChip key={ch.id} id={ch.id} name={ch.name} portrait={ch.portrait} scale={s} />
          })}
        </UiEntity>

        <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
          <CoinAmount value={coins} scale={s} fontSize={16} width={100} height={36} />
          <UiEntity uiTransform={{ width: 10 * s, pointerFilter: 'none' }} />
          <SheetClose id="inventory-close" onClick={closeInventory} scale={s} />
        </UiEntity>
      </UiEntity>

      {/* Second Row: EQUIPPED header on left, Weapons / Armor tabs + Auto Equip on right */}
      <UiEntity uiTransform={{ width: '100%', height: 40 * s, margin: { bottom: 12 * s }, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
        <Label value={t('EQUIPPED')} color={gold} fontSize={13 * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: 252 * s, height: 38 * s, pointerFilter: 'none' }} />

        <UiEntity uiTransform={{ width: 500 * s, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', pointerFilter: 'none' }}>
          <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
            <UiEntity uiTransform={{ margin: { right: 10 * s }, pointerFilter: 'none' }}>
              <Action id="tab-weapons" text={t('Weapons')} onClick={() => filterTo('weapon')}
                width={126} height={38} scale={s} fontSize={14} accent="gold" active={onWeaponTab} />
              {freshWeapons && <UiEntity uiTransform={{ positionType: 'absolute', position: { right: 6 * s, top: 6 * s }, width: 8 * s, height: 8 * s, borderRadius: 4 * s, pointerFilter: 'none' }} uiBackground={{ color: gold }} />}
            </UiEntity>
            <UiEntity uiTransform={{ pointerFilter: 'none' }}>
              <Action id="tab-armor" text={t('Armor')} onClick={() => filterTo('other')}
                width={126} height={38} scale={s} fontSize={14} accent="gold" active={!onWeaponTab} />
              {freshArmor && <UiEntity uiTransform={{ positionType: 'absolute', position: { right: 6 * s, top: 6 * s }, width: 8 * s, height: 8 * s, borderRadius: 4 * s, pointerFilter: 'none' }} uiBackground={{ color: gold }} />}
            </UiEntity>
          </UiEntity>

          <Action id="inventory-auto-equip" text={t('Auto Equip')} onClick={autoEquipBest}
            width={148} height={38} scale={s} fontSize={13.5} accent="green" primary />
        </UiEntity>
      </UiEntity>

      {/* Main Content: Left Equipped Loadout Icons + Right 5x3 Bag Grid */}
      <UiEntity uiTransform={{ width: '100%', height: 432 * s, flexDirection: 'row', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>

        {/* Left Panel: All 7 Equipped Slots as Icon Boxes + Total Stats */}
        <UiEntity uiTransform={{ width: 252 * s, height: '100%', padding: 14 * s, borderRadius: 8 * s,
          borderWidth: s, borderColor: line, flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}
          uiBackground={{ color: panel }}>

          {/* Top: Weapon Slot centered */}
          <EquippedTile slot="weapon" size={72} scale={s} />

          {/* Middle: 6 Armor Slots in a 3x2 icon grid */}
          <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', justifyContent: 'space-between', pointerFilter: 'none' }}>
            <EquippedTile slot="head" size={64} scale={s} />
            <EquippedTile slot="chest" size={64} scale={s} />
            <EquippedTile slot="shoulders" size={64} scale={s} />
          </UiEntity>
          <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', justifyContent: 'space-between', pointerFilter: 'none' }}>
            <EquippedTile slot="hands" size={64} scale={s} />
            <EquippedTile slot="legs" size={64} scale={s} />
            <EquippedTile slot="boots" size={64} scale={s} />
          </UiEntity>

          {/* Bottom: Compact Total Stats Strip */}
          <UiEntity uiTransform={{ width: '100%', height: 54 * s, padding: { left: 8 * s, right: 8 * s, top: 6 * s, bottom: 6 * s },
            borderRadius: 6 * s, borderWidth: s, borderColor: line, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', pointerFilter: 'none' }}
            uiBackground={{ color: sheet }}>
            <UiEntity uiTransform={{ width: 70 * s, flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>
              <Label value={`${hits.light}`} color={white} fontSize={15 * s} textAlign="middle-center" textWrap="nowrap"
                uiTransform={{ width: '100%', height: 20 * s, pointerFilter: 'none' }} />
              <Label value="DMG" color={muted} fontSize={9.5 * s} textAlign="middle-center" textWrap="nowrap"
                uiTransform={{ width: '100%', height: 14 * s, pointerFilter: 'none' }} />
            </UiEntity>
            <UiEntity uiTransform={{ width: 70 * s, flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>
              <Label value={`+${bonuses.health}`} color={green} fontSize={15 * s} textAlign="middle-center" textWrap="nowrap"
                uiTransform={{ width: '100%', height: 20 * s, pointerFilter: 'none' }} />
              <Label value="HP" color={muted} fontSize={9.5 * s} textAlign="middle-center" textWrap="nowrap"
                uiTransform={{ width: '100%', height: 14 * s, pointerFilter: 'none' }} />
            </UiEntity>
            <UiEntity uiTransform={{ width: 70 * s, flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>
              <Label value={`−${defPct}%`} color={gold} fontSize={15 * s} textAlign="middle-center" textWrap="nowrap"
                uiTransform={{ width: '100%', height: 20 * s, pointerFilter: 'none' }} />
              <Label value="DMG TAKEN" color={muted} fontSize={9.5 * s} textAlign="middle-center" textWrap="nowrap"
                uiTransform={{ width: '100%', height: 14 * s, pointerFilter: 'none' }} />
            </UiEntity>
          </UiEntity>
        </UiEntity>

        {/* Right Panel: 5x3 Click-to-Equip Grid + Hover Strip + Footer */}
        <UiEntity uiTransform={{ width: 500 * s, height: '100%', flexDirection: 'column', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
          <UiEntity uiTransform={{ width: '100%', height: 306 * s, flexDirection: 'column', pointerFilter: 'none' }}>
            {[0, 1, 2].map((row) => <UiEntity key={`r-${row}`} uiTransform={{ width: '100%', height: 92 * s, margin: { bottom: 10 * s }, flexDirection: 'row', pointerFilter: 'none' }}>
              {[0, 1, 2, 3, 4].map((col) => {
                const idx = row * 5 + col
                const entry = visibleItems[idx]
                return <GridTile key={entry ? `tile-${entry.uid}` : `empty-${idx}`} entry={entry} index={idx} scale={s} />
              })}
            </UiEntity>)}
            {!visibleItems.length && <Label value={t('Nothing here yet')} color={muted} fontSize={13 * s} textAlign="middle-center" textWrap="nowrap"
              uiTransform={{ positionType: 'absolute', position: { left: 0, top: 120 * s }, width: '100%', height: 30 * s, pointerFilter: 'none' }} />}
          </UiEntity>

          {/* Compact Hover Strip: shows what you're pointing at */}
          <UiEntity uiTransform={{ width: '100%', height: 60 * s, padding: { left: 12 * s, right: 12 * s, top: 6 * s }, borderRadius: 6 * s,
            borderWidth: s, borderColor: inspect && inspectRarity && inspectRarity.rank > 0 ? inspectRarity.color : line,
            flexDirection: 'column', justifyContent: 'flex-start', alignItems: 'center', pointerFilter: 'none' }}
            uiBackground={{ color: panel }}>
            {inspect ? <UiEntity uiTransform={{ width: '100%', height: 24 * s, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', pointerFilter: 'none' }}>
              <Label value={`${gearDisplayName(inspect.item, inspect.affix)}  ·  Lv ${inspect.level}`}
                color={inspectRarity?.color ?? white} fontSize={13 * s} textAlign="middle-left" textWrap="nowrap"
                uiTransform={{ width: 190 * s, height: 24 * s, pointerFilter: 'none' }} />
              <Label value={inspectStats?.text ?? ''} color={white} fontSize={12 * s} textAlign="middle-center" textWrap="nowrap"
                uiTransform={{ width: 150 * s, height: 24 * s, pointerFilter: 'none' }} />
              <Label value={inspectWornBy ? t('Worn by {name}', { name: t(inspectWornBy) }) : inspect?.virtual ? t('Starter') : ''}
                color={inspectWornBy ? gold : muted} fontSize={11 * s} textAlign="middle-right" textWrap="nowrap"
                uiTransform={{ width: 76 * s, height: 24 * s, pointerFilter: 'none' }} />
              <Label value={inspectStats?.deltaText ?? ''}
                color={inspectStats?.better === true ? green : inspectStats?.better === false ? coral : gold}
                fontSize={12 * s} textAlign="middle-right" textWrap="nowrap"
                uiTransform={{ width: 60 * s, height: 24 * s, pointerFilter: 'none' }} />
            </UiEntity>
              : null}
            {/* Second line: the base (unforged) numbers, and the worn piece's own, so upgrades don't hide which weapon is better. */}
            {inspect ? <Label value={inspectStats?.detail ?? ''} color={muted} fontSize={11 * s} textAlign="middle-left" textWrap="nowrap"
              uiTransform={{ width: '100%', height: 20 * s, pointerFilter: 'none' }} /> : null}
          </UiEntity>

          {/* Footer: Bag room · Sell · Pager */}
          <UiEntity uiTransform={{ width: '100%', height: 36 * s, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', pointerFilter: 'none' }}>
            <BagRoom kind={bagKind} coins={coins} scale={s} />
            {/* The button says why when the clicked tile cannot be sold, instead of sitting grey with no word. */}
            <Action id="inventory-sell" text={saleBlock ?? t('Sell')} coins={salePrice} onClick={() => { confirmSale = selected }}
              width={saleBlock ? 170 : 120} height={32} scale={s} fontSize={saleBlock ? 11.5 : 13} accent="gold" disabled={salePrice === undefined} />
            <UiEntity uiTransform={{ width: 136 * s, height: 32 * s, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', pointerFilter: 'none' }}>
              <Action id="inventory-previous" text="‹" onClick={() => setInventoryPage(page - 1)} width={32} height={32}
                scale={s} disabled={page === 0} fontSize={20} accent="gold" />
              <Label value={`${page + 1} / ${pages}`} color={muted} fontSize={13 * s} textAlign="middle-center" textWrap="nowrap"
                uiTransform={{ width: 64 * s, height: 32 * s, pointerFilter: 'none' }} />
              <Action id="inventory-next" text="›" onClick={() => setInventoryPage(page + 1)} width={32} height={32}
                scale={s} disabled={page >= pages - 1} fontSize={20} accent="gold" />
            </UiEntity>
          </UiEntity>
        </UiEntity>

      </UiEntity>

      {/* Sale card over the sheet: the copy, its price, Sell or Cancel. The dim behind it is a sibling so a click on the card stays on the card. */}
      {confirmSale && <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width: '100%', height: '100%',
        alignItems: 'center', justifyContent: 'center', pointerFilter: 'none' }}>
        <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width: '100%', height: '100%', pointerFilter: 'block' }}
          uiBackground={{ color: veil }} onMouseDown={() => { confirmSale = undefined }} />
        <SaleCard entry={confirmSale} scale={s} />
      </UiEntity>}
    </UiEntity>
  </UiEntity>
}

function SaleCard({ entry, scale: s }: { entry: InventoryEntry; scale: number }) {
  const rarity = RARITIES[rarityOf(entry.item.id, entry.rank)]
  const price = sellPrice(entry.item.id, entry.rank, entry.level)
  return <UiEntity uiTransform={{ width: 320 * s, padding: 18 * s, borderRadius: 10 * s, borderWidth: s, borderColor: rarity.rank > 0 ? rarity.color : goldLine,
    flexDirection: 'column', alignItems: 'center', pointerFilter: 'block' }}
    uiBackground={{ color: sheet }}>
    <ItemIcon item={entry.item} size={64} scale={s} />
    <Label value={`${gearDisplayName(entry.item, entry.affix)}  ·  Lv ${entry.level}`} color={rarity.color} fontSize={14 * s}
      textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: 24 * s, margin: { top: 8 * s }, pointerFilter: 'none' }} />
    <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', height: 30 * s, margin: { bottom: 14 * s }, pointerFilter: 'none' }}>
      <Label value={t('Sell for')} color={white} fontSize={15 * s} textAlign="middle-right" textWrap="nowrap"
        uiTransform={{ width: 120 * s, height: '100%', margin: { right: 8 * s }, pointerFilter: 'none' }} />
      <CoinAmount value={price} scale={s} fontSize={17} height={30} align="left" />
      <Label value="?" color={white} fontSize={15 * s} textAlign="middle-left" textWrap="nowrap"
        uiTransform={{ width: 120 * s, height: '100%', pointerFilter: 'none' }} />
    </UiEntity>
    <UiEntity uiTransform={{ flexDirection: 'row', justifyContent: 'center', pointerFilter: 'none' }}>
      <Action id="sale-cancel" text={t('Cancel')} onClick={() => { confirmSale = undefined }} width={120} height={38} scale={s} fontSize={14} accent="gold" />
      <UiEntity uiTransform={{ width: 12 * s, pointerFilter: 'none' }} />
      <Action id="sale-confirm" text={t('Sell')} onClick={confirmSell} width={120} height={38} scale={s} fontSize={14} accent="gold" primary />
    </UiEntity>
  </UiEntity>
}
