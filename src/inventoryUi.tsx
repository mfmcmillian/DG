import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import {
  getInventoryState, getInventoryItems, getInventoryNewItems, isInventoryItemLocked,
  getCommittedLoadout, inventoryEntry, InventoryEntry, FREE_COPY, INVENTORY_PAGE_SIZE,
  selectInventoryItem, setInventoryFilter, setInventoryPage,
  equipSelectedItem, unequipSelectedSlot, switchInventoryClass, autoEquipBest, closeInventory
} from './inventory'
import { CHARACTERS, isCharacterUnlocked } from './characterPicker'
import { EquipmentItem, EquipmentSlot, EQUIPMENT_SLOTS, getEquipmentItem, getUnequippedItem } from './equipmentCatalog'
import { menuColors, MenuAction as Action } from './menuUi'
import { gearDisplayName, RARITIES, rarityOf, weaponStats } from './weapons'
import { armorPieceStats } from './armor'
import { HeroAttackMotion, resolveCombatHit } from './combatActions'
import { heroClassOf } from './heroClasses'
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
const FRAME = { width: 820, height: 590 }

let hovered = ''
let transferConfirmUid = ''
let lastSelectedUid = ''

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

type Copy = Pick<InventoryEntry, 'item' | 'rank' | 'level' | 'affix'>
type StatLine = { label: string; value: string; delta?: string; better?: boolean }

const signed = (n: number, suffix = '') => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(Math.round(n * 10) / 10)}${suffix}`

function weaponHits(characterId: string, copy: Copy) {
  const cls = heroClassOf(characterId)
  const w = weaponStats(copy.item.id, true, copy.rank, copy.level, copy.affix)
  const hit = (motion: HeroAttackMotion, finisher: boolean) => resolveCombatHit(motion, false, finisher, w).damage
  return {
    light: hit(cls.light[0], false),
    heavy: hit(cls.heavy, false),
    shots: cls.ranged[cls.heavy]?.count ?? 1
  }
}

function itemStats(characterId: string, copy: Copy, worn?: Copy): StatLine[] {
  if (copy.item.weapon) {
    const a = weaponHits(characterId, copy)
    const b = worn && weaponHits(characterId, worn)
    const line = (label: string, v: number, w: number | undefined, shots = 1): StatLine => ({
      label,
      value: shots > 1 ? `${shots}×${v}` : `${v}`,
      ...(w !== undefined && w !== v ? { delta: signed(v - w), better: v > w } : {})
    })
    return [
      line(t('Light hit'), a.light, b?.light),
      line(t('Heavy hit'), a.heavy, b?.heavy, a.shots)
    ]
  }
  const a = armorPieceStats(copy.item, () => copy.rank, () => copy.level, () => copy.affix)
  const b = worn && !isEmptyItem(worn.item)
    ? armorPieceStats(worn.item, () => worn.rank, () => worn.level, () => worn.affix)
    : undefined
  const out: StatLine[] = []
  const push = (label: string, v: number, w: number | undefined, sign: 1 | -1, suffix: string) => {
    if (!v && !w) return
    out.push({
      label,
      value: v ? signed(sign * v, suffix) : '0',
      ...(w !== undefined && Math.round((v - w) * 10) ? { delta: signed(sign * (v - w), suffix), better: v > w } : {})
    })
  }
  push(t('Damage taken'), a.toughness, b?.toughness, -1, '%')
  push(t('Damage dealt'), a.might, b?.might, 1, '%')
  push(t('Health'), a.health, b?.health, 1, '')
  push(t('Stamina'), a.stamina, b?.stamina, 1, '')
  return out.slice(0, 3)
}

function ItemIcon({ item, size, scale: s }: { item?: EquipmentItem; size: number; scale: number }) {
  return item?.icon && !isEmptyItem(item) ? <UiEntity
    uiTransform={{ width: size * s, height: size * s, flexShrink: 0, pointerFilter: 'none' }}
    uiBackground={{ textureMode: 'stretch', texture: { src: item.icon } }} /> :
    <Label value="—" fontSize={20 * s} color={muted} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: size * s, height: size * s, flexShrink: 0, pointerFilter: 'none' }} />
}

/** Dungeon Quest-style square icon tile in the 5x3 grid. */
function GridTile({ entry, index, scale: s }: { key?: string; entry?: InventoryEntry; index: number; scale: number }) {
  const state = getInventoryState()
  const item = entry?.item
  const selected = !!entry && entry.uid === state.selectedUid
  const committed = getCommittedLoadout(state.characterId)
  const equipped = !!entry && committed[entry.item.slot] === entry.item.id && activeUid(entry.item.id, entry.item.slot) === entry.uid
  const id = entry ? `tile-${entry.uid}` : `empty-${index}`
  const hover = hovered === id && !!entry
  const fresh = !!entry && isGearNew(entry.uid)
  const rarity = entry && !isEmptyItem(item) ? RARITIES[rarityOf(entry.item.id, entry.rank)] : undefined

  return <UiEntity uiTransform={{ width: 92 * s, height: 92 * s, margin: { right: index % 5 === 4 ? 0 : 10 * s, bottom: 10 * s },
    borderRadius: 8 * s, borderWidth: (selected || equipped ? 2.5 : 1) * s,
    borderColor: selected ? white : equipped ? gold : hover ? goldLine : rarity && rarity.rank > 0 ? rarity.color : line,
    alignItems: 'center', justifyContent: 'center', opacity: entry ? 1 : 0.22, flexShrink: 0,
    pointerFilter: entry ? 'block' : 'none' }}
    uiBackground={{ color: selected ? selectedGold : hover ? card : panel }}
    onMouseEnter={entry ? () => { hovered = id } : undefined}
    onMouseLeave={entry ? () => { if (hovered === id) hovered = '' } : undefined}
    onMouseDown={entry ? () => selectInventoryItem(entry.uid) : undefined}>
    {item && <ItemIcon item={item} size={68} scale={s} />}

    {/* Bottom-left: Lv N */}
    {entry && entry.level > 1 && <Label value={`Lv ${entry.level}`} color={rarity?.color ?? white} fontSize={10 * s}
      textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ positionType: 'absolute', position: { left: 6 * s, bottom: 3 * s }, width: 48 * s, height: 15 * s, pointerFilter: 'none' }} />}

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
  if (!state.open) return null
  if (state.selectedUid !== lastSelectedUid) {
    lastSelectedUid = state.selectedUid
    transferConfirmUid = ''
  }
  const { scale: s, x, y, width, height } = layout()
  const items = getInventoryItems()
  const pages = Math.max(1, Math.ceil(items.length / INVENTORY_PAGE_SIZE))
  const page = Math.min(state.page, pages - 1)
  const visibleItems = items.slice(page * INVENTORY_PAGE_SIZE, page * INVENTORY_PAGE_SIZE + INVENTORY_PAGE_SIZE)

  const selectedItem = getEquipmentItem(state.selectedItemId)
  const chosen: InventoryEntry = inventoryEntry(state.selectedUid) ?? {
    uid: state.selectedUid,
    item: selectedItem,
    rank: upgradeRankOf(selectedItem.id),
    level: upgradeLevelOf(selectedItem.id),
    affix: upgradeAffixOf(selectedItem.id),
    virtual: true
  }
  const selected = chosen.item
  const committed = getCommittedLoadout(state.characterId)
  const equipped = committed[selected.slot] === selected.id && activeUid(selected.id, selected.slot) === chosen.uid
  const canUnequip = equipped && !selected.weapon && !isEmptyItem(selected)
  const locked = isInventoryItemLocked(selected.id)
  const rarity = RARITIES[rarityOf(selected.id, chosen.rank)]
  const coins = getLootState().coins
  const freshItems = getInventoryNewItems()
  const freshWeapons = freshItems.some((e) => e.item.slot === 'weapon')
  const freshArmor = freshItems.some((e) => e.item.slot !== 'weapon')

  const assigned = copyCommittedBy(chosen.uid)
  const assignedElsewhere = assigned && assigned.characterId !== state.characterId
  const confirmingTransfer = !!assignedElsewhere && transferConfirmUid === chosen.uid

  const wornItem = getEquipmentItem(committed[selected.slot])
  const wornUid = activeUid(wornItem.id, selected.slot)
  const wornEntry = inventoryEntry(wornUid)
  const worn: Copy | undefined = equipped ? undefined : {
    item: wornItem,
    rank: wornEntry?.rank ?? upgradeRankOf(wornItem.id),
    level: wornEntry?.level ?? upgradeLevelOf(wornItem.id),
    affix: wornEntry?.affix ?? upgradeAffixOf(wornItem.id)
  }
  const stats = isEmptyItem(selected) ? [] : itemStats(state.characterId, chosen, worn)

  const showButton = !locked && !isEmptyItem(selected) && (!equipped || canUnequip)
  const buttonText = equipped ? t('Unequip') : confirmingTransfer ? t('Confirm') : t('Equip')
  const onAction = equipped ? unequipSelectedSlot
    : assignedElsewhere && !confirmingTransfer ? () => { transferConfirmUid = chosen.uid }
      : () => { transferConfirmUid = ''; equipSelectedItem() }

  const onWeaponTab = state.filter === 'weapon'
  const bagKind = onWeaponTab ? 'weapon' : 'armor'

  return <UiEntity uiTransform={{ ...wholeCanvas(), pointerFilter: 'block' }} uiBackground={{ color: veil }}>
    <UiEntity uiTransform={{ positionType: 'absolute', position: { left: x, top: y }, width, height,
      padding: 24 * s, borderRadius: 10 * s, borderWidth: s, borderColor: goldLine,
      flexDirection: 'column', pointerFilter: 'block' }}
      uiBackground={{ color: sheet }}>

      {/* Top Row: Class Switcher + Coins + Close */}
      <UiEntity uiTransform={{ width: '100%', height: 38 * s, margin: { bottom: 12 * s }, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
        <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
          {CHARACTERS.map((ch) => {
            const unlocked = isCharacterUnlocked(ch.id)
            if (!unlocked && ch.id === 'gravecaller') return null
            return <UiEntity key={ch.id} uiTransform={{ margin: { right: 8 * s }, pointerFilter: 'none' }}>
              <Action id={`cls-${ch.id}`} text={t(ch.name)} onClick={() => switchInventoryClass(ch.id)}
                width={106} height={34} scale={s} fontSize={12.5} accent="gold"
                active={state.characterId === ch.id} disabled={!unlocked} />
            </UiEntity>
          })}
        </UiEntity>

        <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
          <Label value={`◆ ${coins}`} color={gold} fontSize={16 * s} textAlign="middle-right" textWrap="nowrap"
            uiTransform={{ width: 100 * s, height: 36 * s, margin: { right: 10 * s }, pointerFilter: 'none' }} />
          <Action id="inventory-close" text="×" onClick={closeInventory} width={36} height={36} scale={s} fontSize={22} accent="gold" />
        </UiEntity>
      </UiEntity>

      {/* Second Row: Weapons / Armor tabs + Auto Equip */}
      <UiEntity uiTransform={{ width: '100%', height: 40 * s, margin: { bottom: 14 * s }, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
        <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
          <UiEntity uiTransform={{ margin: { right: 10 * s }, pointerFilter: 'none' }}>
            <Action id="tab-weapons" text={t('Weapons')} onClick={() => setInventoryFilter('weapon')}
              width={126} height={38} scale={s} fontSize={14} accent="gold" active={onWeaponTab} />
            {freshWeapons && <UiEntity uiTransform={{ positionType: 'absolute', position: { right: 6 * s, top: 6 * s }, width: 8 * s, height: 8 * s, borderRadius: 4 * s, pointerFilter: 'none' }} uiBackground={{ color: gold }} />}
          </UiEntity>
          <UiEntity uiTransform={{ pointerFilter: 'none' }}>
            <Action id="tab-armor" text={t('Armor')} onClick={() => setInventoryFilter('other')}
              width={126} height={38} scale={s} fontSize={14} accent="gold" active={!onWeaponTab} />
            {freshArmor && <UiEntity uiTransform={{ positionType: 'absolute', position: { right: 6 * s, top: 6 * s }, width: 8 * s, height: 8 * s, borderRadius: 4 * s, pointerFilter: 'none' }} uiBackground={{ color: gold }} />}
          </UiEntity>
        </UiEntity>

        <Action id="inventory-auto-equip" text={t('Auto Equip')} onClick={autoEquipBest}
          width={148} height={38} scale={s} fontSize={13.5} accent="green" primary />
      </UiEntity>

      {/* Main Content: Left Selected Item Card + Right 5x3 Icon Grid */}
      <UiEntity uiTransform={{ width: '100%', height: 432 * s, flexDirection: 'row', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>

        {/* Left Side: Dungeon Quest Selected Item Card */}
        <UiEntity uiTransform={{ width: 252 * s, height: '100%', padding: 18 * s, borderRadius: 8 * s,
          borderWidth: s, borderColor: !isEmptyItem(selected) && rarity.rank > 0 ? rarity.color : line,
          flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}
          uiBackground={{ color: panel }}>

          <UiEntity uiTransform={{ width: '100%', flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>
            {/* Big Icon */}
            <UiEntity uiTransform={{ width: 116 * s, height: 116 * s, borderRadius: 8 * s, borderWidth: s,
              borderColor: !isEmptyItem(selected) && rarity.rank > 0 ? rarity.color : line,
              alignItems: 'center', justifyContent: 'center', margin: { bottom: 12 * s }, pointerFilter: 'none' }}
              uiBackground={{ color: sheet }}>
              <ItemIcon item={selected} size={96} scale={s} />
            </UiEntity>

            {/* Item Name */}
            <Label value={isEmptyItem(selected) ? t('Empty') : gearDisplayName(selected, chosen.affix)}
              font="serif" color={white} fontSize={18 * s} textAlign="middle-center" textWrap="wrap"
              uiTransform={{ width: '100%', height: 44 * s, pointerFilter: 'none' }} />

            {/* Rarity · Slot · Lv */}
            <Label value={isEmptyItem(selected) ? slotLabel(selected.slot) : `${t(rarity.label)} · ${slotLabel(selected.slot)} · Lv ${chosen.level}`}
              color={isEmptyItem(selected) ? muted : rarity.color} fontSize={12 * s} textAlign="middle-center" textWrap="nowrap"
              uiTransform={{ width: '100%', height: 20 * s, margin: { bottom: 14 * s }, pointerFilter: 'none' }} />

            {/* Big Clean Stat Numbers */}
            <UiEntity uiTransform={{ width: '100%', flexDirection: 'column', pointerFilter: 'none' }}>
              {stats.map((st) => <UiEntity key={st.label} uiTransform={{ width: '100%', height: 28 * s, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', pointerFilter: 'none' }}>
                <Label value={st.label} color={muted} fontSize={12.5 * s} textAlign="middle-left" textWrap="nowrap"
                  uiTransform={{ width: 116 * s, height: '100%', pointerFilter: 'none' }} />
                <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
                  <Label value={st.value} color={white} fontSize={14 * s} textAlign="middle-right" textWrap="nowrap"
                    uiTransform={{ width: 52 * s, height: '100%', pointerFilter: 'none' }} />
                  {st.delta && <Label value={st.delta} color={st.better ? green : coral} fontSize={12 * s} textAlign="middle-right" textWrap="nowrap"
                    uiTransform={{ width: 44 * s, height: '100%', pointerFilter: 'none' }} />}
                </UiEntity>
              </UiEntity>)}
            </UiEntity>
          </UiEntity>

          {/* Big Equip / Unequip / Equipped button */}
          {showButton ? <Action id="inventory-apply" text={buttonText} onClick={onAction}
            width={216} height={46} scale={s} accent="gold" primary={!equipped} fontSize={16} />
            : <UiEntity uiTransform={{ width: 216 * s, height: 46 * s, borderRadius: 6 * s, borderWidth: s, borderColor: line, alignItems: 'center', justifyContent: 'center', pointerFilter: 'none' }}>
                <Label value={equipped ? t('EQUIPPED') : ''} color={gold} fontSize={13 * s} textAlign="middle-center" textWrap="nowrap"
                  uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }} />
              </UiEntity>}
        </UiEntity>

        {/* Right Side: 5x3 Icon Grid + Pager */}
        <UiEntity uiTransform={{ width: 500 * s, height: '100%', flexDirection: 'column', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>
          <UiEntity uiTransform={{ width: '100%', height: 306 * s, flexDirection: 'column', pointerFilter: 'none' }}>
            {[0, 1, 2].map((row) => <UiEntity key={`r-${row}`} uiTransform={{ width: '100%', height: 92 * s, margin: { bottom: 10 * s }, flexDirection: 'row', pointerFilter: 'none' }}>
              {[0, 1, 2, 3, 4].map((col) => {
                const idx = row * 5 + col
                const entry = visibleItems[idx]
                return <GridTile key={entry ? `tile-${entry.uid}` : `empty-${idx}`} entry={entry} index={idx} scale={s} />
              })}
            </UiEntity>)}
          </UiEntity>

          {/* Footer: Bag count/expand for current tab + Pager */}
          <UiEntity uiTransform={{ width: '100%', height: 36 * s, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', pointerFilter: 'none' }}>
            <BagRoom kind={bagKind} coins={coins} scale={s} />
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
    </UiEntity>
  </UiEntity>
}
