import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import {
  getInventoryState, getInventoryCharacter, getInventoryItems, getInventoryNewItems, isInventoryItemLocked,
  getCommittedLoadout, inventoryEntry, InventoryEntry, FREE_COPY, INVENTORY_PAGE_SIZE,
  selectInventorySlot, selectInventoryItem, setInventoryFilter, setInventoryRarity, setInventoryPage,
  equipSelectedItem, unequipSelectedSlot, closeInventory
} from './inventory'
import { EquipmentItem, EquipmentSlot, EQUIPMENT_SLOTS, getEquipmentItem, getUnequippedItem } from './equipmentCatalog'
import { menuColors, MenuAction as Action } from './menuUi'
import { gearDisplayName, RARITIES, rarityOf, WEAPON_CLASSES, weaponStats } from './weapons'
import { armorPieceStats } from './armor'
import { HeroAttackMotion, resolveCombatHit } from './combatActions'
import { heroClassOf } from './heroClasses'
import { CHARACTERS } from './characterPicker'
import { upgradeAffixOf, upgradeLevelOf, upgradeRankOf } from './shared/upgradeRanks'
import { t } from './i18n'
import { isGearNew } from './newGear'
import { copyCommittedBy, getCommittedCopy } from './equipmentState'
import { getLootState } from './loot'
import { BagRoom } from './sellUi'
import { sheetLayout, uiViewport, wholeCanvas } from './uiScale'

const { white, muted, gold, green, line, panel, card, selectedGold, goldLine, coral } = menuColors
const veil = Color4.create(0.01, 0.02, 0.03, 0.62)
const sheet = Color4.create(0.025, 0.045, 0.07, 0.97)
const ink = Color4.create(0.12, 0.08, 0.02, 1)
const FRAME = { width: 780, height: 640 }

let hovered = ''
let rarityMenuOpen = false
let transferConfirmUid = ''
let lastSelectedUid = ''

function layout() {
  const { width: screenWidth, reserved, mobile } = uiViewport()
  const left = mobile ? 24 : Math.max(screenWidth * 0.25, reserved.left) + 24
  return sheetLayout(FRAME, { left, right: 24, top: 48, bottom: 24 })
}

function slotLabel(slot: EquipmentSlot) {
  return t(EQUIPMENT_SLOTS.find((entry) => entry.id === slot)?.label || slot)
}

function isEmptyItem(item?: EquipmentItem) {
  return !!item && item.id === getUnequippedItem(item.slot).id
}

function itemSubtitle(entry: InventoryEntry): string {
  const item = entry.item
  if (isEmptyItem(item)) return slotLabel(item.slot)
  const rarity = t(RARITIES[rarityOf(item.id, entry.rank)].label)
  const what = item.weapon ? t(WEAPON_CLASSES[item.weapon.class].label) : item.setLabel ? t('{set} set', { set: item.setLabel }) : slotLabel(item.slot)
  const forged = entry.level > 1 ? ` · ${t('Lv {n}', { n: entry.level })}` : ''
  return `${rarity} · ${what}${forged}`
}

type StatCell = { label: string; value: string; delta?: string; better?: boolean }
type Copy = Pick<InventoryEntry, 'item' | 'rank' | 'level' | 'affix'>

const signed = (n: number, suffix = '') => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(Math.round(n * 10) / 10)}${suffix}`

function weaponHits(characterId: string, copy: Copy): { light: number; finisher: number; heavy: number; shots: number } {
  const cls = heroClassOf(characterId)
  const w = weaponStats(copy.item.id, true, copy.rank, copy.level, copy.affix)
  const hit = (motion: HeroAttackMotion, finisher: boolean) => resolveCombatHit(motion, false, finisher, w).damage
  return {
    light: hit(cls.light[0], false),
    finisher: hit(cls.light[cls.light.length - 1], true),
    heavy: hit(cls.heavy, false),
    shots: cls.ranged[cls.heavy]?.count ?? 1
  }
}

function weaponCells(characterId: string, copy: Copy, worn?: Copy): StatCell[] {
  const a = weaponHits(characterId, copy)
  const b = worn && weaponHits(characterId, worn)
  const cell = (label: string, v: number, w: number | undefined, shots = 1): StatCell => ({
    label, value: shots > 1 ? `${shots} × ${v}` : `${v}`,
    ...(w !== undefined && w !== v ? { delta: signed(v - w), better: v > w } : {})
  })
  return [
    cell(t('Light hit'), a.light, b?.light),
    cell(t('Finisher'), a.finisher, b?.finisher),
    cell(t('Heavy hit'), a.heavy, b?.heavy, a.shots)
  ]
}

function armorCells(copy: Copy, worn?: Copy): StatCell[] {
  const a = armorPieceStats(copy.item, () => copy.rank, () => copy.level, () => copy.affix)
  const b = worn ? armorPieceStats(worn.item, () => worn.rank, () => worn.level, () => worn.affix) : undefined
  const cells: StatCell[] = []
  const cell = (label: string, v: number, w: number | undefined, sign: 1 | -1, suffix: string) => {
    if (!v && !w) return
    const shown = (n: number) => n ? signed(sign * n, suffix) : '0'
    cells.push({
      label,
      value: shown(v),
      ...(w !== undefined && Math.round((v - w) * 10) ? { delta: signed(sign * (v - w), suffix), better: v > w } : {})
    })
  }
  cell(t('Damage taken'), a.toughness, b?.toughness, -1, '%')
  cell(t('Damage dealt'), a.might, b?.might, 1, '%')
  cell(t('Health'), a.health, b?.health, 1, '')
  cell(t('Stamina'), a.stamina, b?.stamina, 1, '')
  return cells
}

function textWidth(text: string, px: number): number {
  let n = 0
  for (const ch of text) n += ch.charCodeAt(0) > 0x2e7f ? 2 : 1
  return n * px * 0.58 + 6
}

function activeUid(itemId: string, slot: EquipmentSlot): string {
  const state = getInventoryState()
  return getCommittedCopy(state.characterId, slot) ?? FREE_COPY + itemId
}

function ItemIcon({ item, size, scale: s }: { item?: EquipmentItem, size: number, scale: number }) {
  return item?.icon && !isEmptyItem(item) ? <UiEntity
    uiTransform={{ width: size * s, height: size * s, flexShrink: 0, pointerFilter: 'none' }}
    uiBackground={{ textureMode: 'stretch', texture: { src: item.icon } }} /> :
    <Label value="—" fontSize={22 * s} color={muted} textWrap="nowrap"
      uiTransform={{ width: size * s, height: size * s, flexShrink: 0, pointerFilter: 'none' }} />
}

const SLOTS: EquipmentSlot[] = ['weapon', 'head', 'chest', 'shoulders', 'hands', 'legs', 'boots']

function EquippedSocket({ slot, scale: s }: { key?: string; slot: EquipmentSlot; scale: number }) {
  const state = getInventoryState()
  const loadout = getCommittedLoadout(state.characterId)
  const item = getEquipmentItem(loadout[slot])
  const uid = activeUid(item.id, slot)
  const entry = inventoryEntry(uid)
  const rank = entry ? entry.rank : upgradeRankOf(item.id)
  const level = entry ? entry.level : upgradeLevelOf(item.id)
  const active = state.selectedSlot === slot
  const id = `socket-${slot}`
  const rarity = item && !isEmptyItem(item) ? RARITIES[rarityOf(item.id, rank)] : undefined
  return <UiEntity uiTransform={{ width: 96 * s, height: 92 * s, flexDirection: 'column', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
    <UiEntity uiTransform={{ width: 72 * s, height: 72 * s, borderRadius: 6 * s,
      borderWidth: (active ? 2 : 1) * s, borderColor: active ? gold : rarity && rarity.rank > 0 ? rarity.color : line,
      alignItems: 'center', justifyContent: 'center', pointerFilter: 'block' }}
      uiBackground={{ color: active ? selectedGold : hovered === id ? card : panel }}
      onMouseEnter={() => { hovered = id }} onMouseLeave={() => { if (hovered === id) hovered = '' }}
      onMouseDown={() => selectInventorySlot(slot)}>
      <ItemIcon item={item} size={60} scale={s} />
      {level > 1 && <Label value={t('Lv {n}', { n: level })} color={gold} fontSize={10 * s} textAlign="middle-right" textWrap="nowrap"
        uiTransform={{ positionType: 'absolute', position: { right: 4 * s, bottom: 2 * s }, width: 42 * s, height: 16 * s, pointerFilter: 'none' }} />}
    </UiEntity>
    <Label value={slotLabel(slot).toUpperCase()} color={active ? gold : muted} fontSize={10 * s} textWrap="nowrap"
      uiTransform={{ width: 96 * s, height: 18 * s, margin: { top: 2 * s }, pointerFilter: 'none' }} />
  </UiEntity>
}

function BackpackCard({ entry, index, scale: s }: { key?: string; entry?: InventoryEntry; index: number; scale: number }) {
  const state = getInventoryState()
  const item = entry?.item
  const selected = !!entry && entry.uid === state.selectedUid
  const equipped = !!entry && getCommittedLoadout(state.characterId)[entry.item.slot] === entry.item.id && activeUid(entry.item.id, entry.item.slot) === entry.uid
  const id = entry ? `item-${entry.uid}` : `empty-${index}`
  const hover = hovered === id && !!entry
  const fresh = !!entry && isGearNew(entry.uid)
  const rarity = entry && !isEmptyItem(item) ? RARITIES[rarityOf(entry.item.id, entry.rank)] : undefined
  const assigned = entry ? copyCommittedBy(entry.uid) : undefined
  const assignedName = assigned ? CHARACTERS.find((c) => c.id === assigned.characterId)?.name ?? assigned.characterId : ''
  return <UiEntity uiTransform={{ width: 112 * s, height: 96 * s, margin: { right: index % 6 === 5 ? 0 : 10 * s, bottom: 10 * s },
    borderRadius: 6 * s, borderWidth: (selected || fresh ? 2 : 1) * s,
    borderColor: selected || fresh ? gold : hover ? goldLine : rarity && rarity.rank > 0 ? rarity.color : line,
    alignItems: 'center', justifyContent: 'center', opacity: !entry ? 0.25 : 1, flexShrink: 0,
    pointerFilter: entry ? 'block' : 'none' }}
    uiBackground={{ color: selected ? selectedGold : hover ? card : panel }}
    onMouseEnter={entry ? () => { hovered = id } : undefined}
    onMouseLeave={entry ? () => { if (hovered === id) hovered = '' } : undefined}
    onMouseDown={entry ? () => selectInventoryItem(entry.uid) : undefined}>
    {item && <ItemIcon item={item} size={76} scale={s} />}
    {entry && entry.level > 1 && <Label value={t('Lv {n}', { n: entry.level })} color={rarity?.color ?? muted} fontSize={11 * s} textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ positionType: 'absolute', position: { left: 6 * s, bottom: 3 * s }, width: 54 * s, height: 16 * s, pointerFilter: 'none' }} />}
    {assigned && !isEmptyItem(item) && <UiEntity uiTransform={{ positionType: 'absolute', position: { right: 4 * s, top: 4 * s },
      width: 76 * s, height: 16 * s, borderRadius: 8 * s, alignItems: 'center', justifyContent: 'center', pointerFilter: 'none' }}
      uiBackground={{ color: equipped ? gold : panel }}>
      <Label value={equipped ? t('EQUIPPED') : t(assignedName)} color={equipped ? ink : gold} fontSize={8.5 * s} textWrap="nowrap"
        uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }} />
    </UiEntity>}
    {fresh && <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 4 * s, top: 4 * s },
      width: 38 * s, height: 16 * s, borderRadius: 8 * s, alignItems: 'center', justifyContent: 'center', pointerFilter: 'none' }}
      uiBackground={{ color: gold }}>
      <Label value={t('NEW')} color={ink} font="sans-serif" fontSize={9 * s} textWrap="nowrap"
        uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }} />
    </UiEntity>}
  </UiEntity>
}

const FILTER_NAMES = { all: 'All', weapon: 'Weapons', head: 'Head', chest: 'Chest', other: 'Other' } as const
const RARITY_NAMES = { all: 'All rarities', common: 'Common', uncommon: 'Uncommon', rare: 'Rare', epic: 'Epic', legendary: 'Legendary' } as const
const RARITY_FILTERS = ['all', 'common', 'uncommon', 'rare', 'epic', 'legendary'] as const

export function InventoryUi() {
  const state = getInventoryState()
  if (!state.open) return null
  if (state.selectedUid !== lastSelectedUid) {
    lastSelectedUid = state.selectedUid
    transferConfirmUid = ''
  }
  const { scale: s, x, y, width, height } = layout()
  const character = getInventoryCharacter()
  const items = getInventoryItems()
  const pages = Math.max(1, Math.ceil(items.length / INVENTORY_PAGE_SIZE))
  const page = Math.min(state.page, pages - 1)
  const visibleItems = items.slice(page * INVENTORY_PAGE_SIZE, page * INVENTORY_PAGE_SIZE + INVENTORY_PAGE_SIZE)
  const selectedItem = getEquipmentItem(state.selectedItemId)
  const chosen: InventoryEntry = inventoryEntry(state.selectedUid)
    ?? { uid: state.selectedUid, item: selectedItem, rank: upgradeRankOf(selectedItem.id), level: upgradeLevelOf(selectedItem.id), affix: upgradeAffixOf(selectedItem.id), virtual: true }
  const selected = chosen.item
  const committed = getCommittedLoadout(state.characterId)
  const equipped = committed[selected.slot] === selected.id && activeUid(selected.id, selected.slot) === chosen.uid
  const canUnequip = committed[state.selectedSlot] !== getUnequippedItem(state.selectedSlot).id
  const locked = isInventoryItemLocked(selected.id)
  const coins = getLootState().coins
  const freshItems = getInventoryNewItems()
  const freshIn = (filter: 'weapon' | 'head' | 'chest' | 'other') => freshItems.some(({ item }) =>
    filter === 'other' ? item.slot !== 'head' && item.slot !== 'chest' && item.slot !== 'weapon' : item.slot === filter)
  const otherActive = state.filter !== 'all' && state.filter !== 'head' && state.filter !== 'chest' && state.filter !== 'weapon'
  const assigned = copyCommittedBy(chosen.uid)
  const assignedElsewhere = assigned && assigned.characterId !== state.characterId
  const assignedName = assignedElsewhere ? CHARACTERS.find((c) => c.id === assigned.characterId)?.name ?? assigned.characterId : ''
  const confirmingTransfer = !!assignedElsewhere && transferConfirmUid === chosen.uid

  const showAction = !locked && (!equipped || (canUnequip && !selected.weapon))
  const actionText = equipped ? t('Unequip') : confirmingTransfer ? t('Confirm transfer') : t('Equip')
  const action = equipped ? unequipSelectedSlot
    : assignedElsewhere && !confirmingTransfer ? () => { transferConfirmUid = chosen.uid }
      : () => { transferConfirmUid = ''; equipSelectedItem() }

  const wornItem = getEquipmentItem(committed[selected.slot])
  const wornUid = activeUid(wornItem.id, selected.slot)
  const wornEntry = inventoryEntry(wornUid)
  const worn: Copy | undefined = equipped ? undefined
    : { item: wornItem, rank: wornEntry?.rank ?? upgradeRankOf(wornItem.id), level: wornEntry?.level ?? upgradeLevelOf(wornItem.id), affix: wornEntry?.affix ?? upgradeAffixOf(wornItem.id) }
  const cells = (selected.weapon ? weaponCells(state.characterId, chosen, worn) : armorCells(chosen, worn)).slice(0, 3)

  return <UiEntity uiTransform={{ ...wholeCanvas(), pointerFilter: 'block' }} uiBackground={{ color: veil }}>
    <UiEntity uiTransform={{ positionType: 'absolute', position: { left: x, top: y }, width, height,
      padding: 24 * s, borderRadius: 8 * s, borderWidth: s, borderColor: goldLine, flexDirection: 'column', pointerFilter: 'block' }}
      uiBackground={{ color: sheet }}>

      {/* Top header */}
      <UiEntity uiTransform={{ width: '100%', height: 44 * s, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', margin: { bottom: 12 * s }, flexShrink: 0, pointerFilter: 'none' }}>
        <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
          <Label value={t('Equipment')} font="serif" color={white} fontSize={28 * s} textAlign="middle-left" textWrap="nowrap"
            uiTransform={{ width: 170 * s, height: 36 * s, pointerFilter: 'none' }} />
          <Label value={`·  ${t(character.name)}`} color={gold} fontSize={16 * s} textAlign="middle-left" textWrap="nowrap"
            uiTransform={{ width: 220 * s, height: 28 * s, pointerFilter: 'none' }} />
        </UiEntity>
        <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
          <Label value={`◆ ${coins}`} color={gold} fontSize={16 * s} textAlign="middle-right" textWrap="nowrap"
            uiTransform={{ width: 110 * s, height: 36 * s, margin: { right: 12 * s }, pointerFilter: 'none' }} />
          <Action id="inventory-close" text="×" onClick={closeInventory} width={36} height={36} scale={s} fontSize={22} accent="gold" />
        </UiEntity>
      </UiEntity>

      {/* Equipped row: 7 slots */}
      <UiEntity uiTransform={{ width: '100%', height: 96 * s, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', margin: { bottom: 12 * s }, flexShrink: 0, pointerFilter: 'none' }}>
        {SLOTS.map((slot) => <EquippedSocket key={slot} slot={slot} scale={s} />)}
      </UiEntity>

      <UiEntity uiTransform={{ width: '100%', height: s, margin: { bottom: 12 * s }, flexShrink: 0, pointerFilter: 'none' }} uiBackground={{ color: line }} />

      {/* Filter tabs + Rarity dropdown */}
      <UiEntity uiTransform={{ width: '100%', height: 34 * s, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', margin: { bottom: 12 * s }, flexShrink: 0, pointerFilter: 'none' }}>
        <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
          {(['all', 'weapon', 'head', 'chest', 'other'] as const).map((filter) => <UiEntity key={filter} uiTransform={{ margin: { right: 6 * s }, pointerFilter: 'none' }}>
            <Action id={`filter-${filter}`} text={t(FILTER_NAMES[filter])}
              onClick={() => setInventoryFilter(filter)} width={96} height={32} scale={s} accent="gold"
              active={filter === 'other' ? otherActive : state.filter === filter} fontSize={12} />
            { filter !== 'all' && freshIn(filter) && <UiEntity uiTransform={{ positionType: 'absolute', position: { right: 4 * s, top: 4 * s }, width: 6 * s, height: 6 * s, borderRadius: 3 * s, pointerFilter: 'none' }} uiBackground={{ color: gold }} /> }
          </UiEntity>)}
        </UiEntity>
        <Action id="inventory-rarity" text={`${t(RARITY_NAMES[state.rarity])}  ▾`} onClick={() => { rarityMenuOpen = !rarityMenuOpen }}
          width={160} height={32} scale={s} accent="gold" active={state.rarity !== 'all'} fontSize={12} />
      </UiEntity>

      {/* Backpack 6x2 grid */}
      <UiEntity uiTransform={{ width: '100%', height: 204 * s, flexDirection: 'column', flexShrink: 0, pointerFilter: 'none' }}>
        {[0, 1].map((row) => <UiEntity key={`row-${row}`} uiTransform={{ width: '100%', height: 96 * s, margin: { bottom: 10 * s }, flexDirection: 'row', pointerFilter: 'none' }}>
          {[0, 1, 2, 3, 4, 5].map((col) => {
            const idx = row * 6 + col
            const entry = visibleItems[idx]
            return <BackpackCard key={entry ? `cell-${entry.uid}` : `empty-${idx}`} entry={entry} index={idx} scale={s} />
          })}
        </UiEntity>)}
      </UiEntity>

      {/* Bag room + Pager */}
      <UiEntity uiTransform={{ width: '100%', height: 32 * s, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', margin: { bottom: 12 * s }, flexShrink: 0, pointerFilter: 'none' }}>
        <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
          <BagRoom kind="weapon" coins={coins} scale={s} compact />
          <UiEntity uiTransform={{ width: 16 * s, pointerFilter: 'none' }} />
          <BagRoom kind="armor" coins={coins} scale={s} compact />
        </UiEntity>
        <UiEntity uiTransform={{ width: 140 * s, height: 30 * s, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', pointerFilter: 'none' }}>
          <Action id="inventory-previous" text="‹" onClick={() => setInventoryPage(page - 1)} width={30} height={30}
            scale={s} disabled={page === 0} fontSize={20} accent="gold" />
          <Label value={`${page + 1} / ${pages}`} color={muted} fontSize={13 * s} textWrap="nowrap"
            uiTransform={{ width: 68 * s, height: 30 * s, pointerFilter: 'none' }} />
          <Action id="inventory-next" text="›" onClick={() => setInventoryPage(page + 1)} width={30} height={30}
            scale={s} disabled={page >= pages - 1} fontSize={20} accent="gold" />
        </UiEntity>
      </UiEntity>

      <UiEntity uiTransform={{ width: '100%', height: s, margin: { bottom: 12 * s }, flexShrink: 0, pointerFilter: 'none' }} uiBackground={{ color: gold }} />

      {/* Selected item strip */}
      <UiEntity uiTransform={{ width: '100%', height: 84 * s, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
        <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
          <UiEntity uiTransform={{ width: 68 * s, height: 68 * s, borderRadius: 6 * s, borderWidth: s, borderColor: line, alignItems: 'center', justifyContent: 'center', margin: { right: 14 * s }, pointerFilter: 'none' }}
            uiBackground={{ color: panel }}>
            <ItemIcon item={selected} size={58} scale={s} />
          </UiEntity>
          <UiEntity uiTransform={{ width: 450 * s, flexDirection: 'column', pointerFilter: 'none' }}>
            <Label value={itemSubtitle(chosen).toUpperCase()}
              color={selected.weapon || selected.realm ? RARITIES[rarityOf(selected.id, chosen.rank)].color : gold} fontSize={11 * s}
              textAlign="middle-left" textWrap="nowrap" uiTransform={{ width: '100%', height: 18 * s, pointerFilter: 'none' }} />
            <Label value={gearDisplayName(selected, chosen.affix)} font="serif" color={white} fontSize={22 * s} textAlign="middle-left" textWrap="nowrap"
              uiTransform={{ width: '100%', height: 28 * s, pointerFilter: 'none' }} />
            <UiEntity uiTransform={{ width: '100%', height: 22 * s, flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
              {cells.map((c) => <UiEntity key={c.label} uiTransform={{ height: '100%', flexDirection: 'row', alignItems: 'center', margin: { right: 18 * s }, flexShrink: 0, pointerFilter: 'none' }}>
                <Label value={c.label} color={muted} fontSize={12 * s} textAlign="middle-left" textWrap="nowrap"
                  uiTransform={{ width: textWidth(c.label, 12) * s, height: '100%', pointerFilter: 'none' }} />
                <Label value={c.value} color={white} fontSize={15 * s} textAlign="middle-left" textWrap="nowrap"
                  uiTransform={{ width: textWidth(c.value, 15) * s, height: '100%', pointerFilter: 'none' }} />
                {c.delta && <Label value={c.delta} color={c.better ? green : coral} fontSize={12 * s} textAlign="middle-left" textWrap="nowrap"
                  uiTransform={{ width: textWidth(c.delta, 12) * s, height: '100%', pointerFilter: 'none' }} />}
              </UiEntity>)}
            </UiEntity>
          </UiEntity>
        </UiEntity>

        {showAction ? <Action id="inventory-apply" text={actionText} onClick={action} width={160} height={46} scale={s} accent="gold"
          primary={!equipped} fontSize={16} />
          : <Label value={equipped ? t('Equipped') : ''} color={muted} fontSize={14 * s} textAlign="middle-right" textWrap="nowrap"
              uiTransform={{ width: 160 * s, height: 46 * s, pointerFilter: 'none' }} />}
      </UiEntity>

      {rarityMenuOpen && <UiEntity uiTransform={{ positionType: 'absolute', position: { right: 24 * s, top: 204 * s }, width: 160 * s, height: 204 * s,
        flexDirection: 'column', padding: 4 * s, borderRadius: 6 * s, borderWidth: s, borderColor: goldLine, pointerFilter: 'block' }}
        uiBackground={{ color: sheet }}>
        {RARITY_FILTERS.map((rarity) => <Action key={rarity} id={`rarity-${rarity}`} text={t(RARITY_NAMES[rarity])}
          onClick={() => { setInventoryRarity(rarity); rarityMenuOpen = false }} width={150} height={31} scale={s}
          accent="gold" active={state.rarity === rarity} fontSize={12} />)}
      </UiEntity>}
    </UiEntity>
  </UiEntity>
}
