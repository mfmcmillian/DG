import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import {
  getInventoryState, getInventoryCharacter, getInventoryItems, getInventoryNewItems,
  getCommittedLoadout, inventoryEntry, InventoryEntry, FREE_COPY, INVENTORY_PAGE_SIZE,
  selectInventorySlot, setInventoryFilter, setInventoryPage,
  equipInventoryEntry, unequipInventorySlot, closeInventory
} from './inventory'
import { EquipmentItem, EquipmentSlot, EQUIPMENT_SLOTS, getEquipmentItem, getUnequippedItem } from './equipmentCatalog'
import { menuColors, MenuAction as Action } from './menuUi'
import { gearDisplayName, RARITIES, rarityOf, WEAPON_CLASSES, weaponStats } from './weapons'
import { armorBonuses, armorPieceStats, setSize, SET_PIECES } from './armor'
import { HeroAttackMotion, resolveCombatHit } from './combatActions'
import { heroClassOf } from './heroClasses'
import { CHARACTERS } from './characterPicker'
import { upgradeAffixOf, upgradeLevelOf, upgradeRankOf } from './shared/upgradeRanks'
import { t } from './i18n'
import { isGearNew, markGearSeen } from './newGear'
import { copyCommittedBy, getCommittedCopy } from './equipmentState'
import { getLootState } from './loot'
import { BagRoom } from './sellUi'
import { sheetLayout, uiViewport, wholeCanvas } from './uiScale'

const { white, muted, gold, green, line, panel, card, selectedGold, goldLine, coral } = menuColors
const veil = Color4.create(0.01, 0.02, 0.03, 0.62)
const sheet = Color4.create(0.025, 0.045, 0.07, 0.97)
const ink = Color4.create(0.12, 0.08, 0.02, 1)
const FRAME = { width: 920, height: 640 }

const SLOTS: EquipmentSlot[] = ['weapon', 'head', 'chest', 'shoulders', 'hands', 'legs', 'boots']

let hovered = ''
let transferConfirmUid = ''

function layout() {
  const { width: screenWidth, reserved, mobile } = uiViewport()
  const left = mobile ? 24 : Math.max(screenWidth * 0.25, reserved.left) + 24
  return sheetLayout(FRAME, { left, right: 24, top: 48, bottom: 24 }, { sidePadding: 28 })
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

function weaponHits(characterId: string, copy: Copy) {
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

/** Short stat summary for an equipped slot or bag row. */
function pieceStatSummary(characterId: string, copy: Copy): string {
  if (isEmptyItem(copy.item)) return t('No piece equipped')
  if (copy.item.weapon) {
    const h = weaponHits(characterId, copy)
    const heavyText = h.shots > 1 ? `${h.shots}×${h.heavy}` : `${h.heavy}`
    return `${t('Light hit')} ${h.light} · ${t('Heavy hit')} ${heavyText}`
  }
  const s = armorPieceStats(copy.item, () => copy.rank, () => copy.level, () => copy.affix)
  const parts: string[] = []
  if (s.toughness) parts.push(`${signed(-s.toughness, '%')} ${t('Damage taken').toLowerCase()}`)
  if (s.might) parts.push(`${signed(s.might, '%')} ${t('Damage dealt').toLowerCase()}`)
  if (s.health) parts.push(`${signed(s.health)} ${t('Health').toLowerCase()}`)
  if (s.stamina) parts.push(`${signed(s.stamina)} ${t('Stamina').toLowerCase()}`)
  return parts.join(' · ')
}

/** Delta comparison against currently worn item in that slot. */
function compareWithWorn(characterId: string, copy: Copy, worn: Copy): { text: string; better?: boolean } {
  if (copy.item.weapon) {
    const a = weaponHits(characterId, copy)
    const b = weaponHits(characterId, worn)
    const dLight = a.light - b.light
    const dHeavy = a.heavy * a.shots - b.heavy * b.shots
    if (!dLight && !dHeavy) return { text: t('Same damage as equipped') }
    const parts: string[] = []
    if (dLight) parts.push(`${signed(dLight)} ${t('Light hit').toLowerCase()}`)
    if (dHeavy) parts.push(`${signed(dHeavy)} ${t('Heavy hit').toLowerCase()}`)
    return { text: parts.join(' · '), better: dLight + dHeavy > 0 }
  }
  const a = armorPieceStats(copy.item, () => copy.rank, () => copy.level, () => copy.affix)
  const b = isEmptyItem(worn.item)
    ? { toughness: 0, might: 0, health: 0, stamina: 0 }
    : armorPieceStats(worn.item, () => worn.rank, () => worn.level, () => worn.affix)
  const dTough = Math.round((a.toughness - b.toughness) * 10) / 10
  const dMight = Math.round((a.might - b.might) * 10) / 10
  const dHp = Math.round((a.health - b.health) * 10) / 10
  const dStam = Math.round((a.stamina - b.stamina) * 10) / 10
  const parts: string[] = []
  if (dTough) parts.push(`${signed(-dTough, '%')} ${t('Damage taken').toLowerCase()}`)
  if (dMight) parts.push(`${signed(dMight, '%')} ${t('Damage dealt').toLowerCase()}`)
  if (dHp) parts.push(`${signed(dHp)} ${t('Health').toLowerCase()}`)
  if (dStam) parts.push(`${signed(dStam)} ${t('Stamina').toLowerCase()}`)
  if (!parts.length) return { text: t('Same stats as equipped') }
  const score = dTough * 2 + dMight * 2 + dHp + dStam
  return { text: parts.join(' · '), better: score >= 0 }
}

function outfitTotalsLine(characterId: string): string {
  const loadout = getCommittedLoadout(characterId)
  const b = armorBonuses(loadout)
  const w = wornCopy('weapon')
  const hits = weaponHits(characterId, w)
  const parts: string[] = [`${t('Light hit')} ${hits.light}`, `${t('Heavy hit')} ${hits.shots > 1 ? `${hits.shots}×${hits.heavy}` : hits.heavy}`]
  const taken = Math.round((1 - b.toughness) * 1000) / 10
  const dealt = Math.round((b.might - 1) * 1000) / 10
  if (taken) parts.push(`−${taken}% ${t('Damage taken').toLowerCase()}`)
  if (dealt) parts.push(`+${dealt}% ${t('Damage dealt').toLowerCase()}`)
  if (b.health) parts.push(`+${b.health} ${t('Health').toLowerCase()}`)
  if (b.stamina) parts.push(`+${b.stamina} ${t('Stamina').toLowerCase()}`)
  if (b.set && b.set.worn >= SET_PIECES) parts.push(t('{set} set {worn}/{of}', { set: b.set.label, worn: b.set.worn, of: setSize(b.set.id) }))
  return parts.join('  ·  ')
}

function ItemIcon({ item, size, scale: s }: { item?: EquipmentItem; size: number; scale: number }) {
  return item?.icon && !isEmptyItem(item) ? <UiEntity
    uiTransform={{ width: size * s, height: size * s, flexShrink: 0, pointerFilter: 'none' }}
    uiBackground={{ textureMode: 'stretch', texture: { src: item.icon } }} /> :
    <Label value="—" fontSize={18 * s} color={muted} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: size * s, height: size * s, flexShrink: 0, pointerFilter: 'none' }} />
}

/** Left column: one of the 7 equipped slots on the hero. Clicking filters the right bag to this slot. */
function EquippedSlotRow({ slot, scale: s }: { key?: string; slot: EquipmentSlot; scale: number }) {
  const state = getInventoryState()
  const worn = wornCopy(slot)
  const item = worn.item
  const empty = isEmptyItem(item)
  const active = state.filter === slot
  const id = `eq-${slot}`
  const hover = hovered === id
  const rarity = !empty ? RARITIES[rarityOf(item.id, worn.rank)] : undefined
  return <UiEntity uiTransform={{ width: '100%', height: 62 * s, margin: { bottom: 6 * s }, padding: { left: 8 * s, right: 8 * s },
    borderRadius: 5 * s, borderWidth: (active ? 2 : 1) * s,
    borderColor: active ? gold : hover ? goldLine : rarity && rarity.rank > 0 ? rarity.color : line,
    flexDirection: 'row', alignItems: 'center', flexShrink: 0, pointerFilter: 'block' }}
    uiBackground={{ color: active ? selectedGold : hover ? card : panel }}
    onMouseEnter={() => { hovered = id }} onMouseLeave={() => { if (hovered === id) hovered = '' }}
    onMouseDown={() => selectInventorySlot(slot)}>
    <UiEntity uiTransform={{ width: 46 * s, height: 46 * s, borderRadius: 4 * s, borderWidth: s,
      borderColor: rarity && rarity.rank > 0 ? rarity.color : line, alignItems: 'center', justifyContent: 'center', flexShrink: 0, pointerFilter: 'none' }}
      uiBackground={{ color: sheet }}>
      <ItemIcon item={item} size={40} scale={s} />
    </UiEntity>
    <UiEntity uiTransform={{ width: 206 * s, height: '100%', margin: { left: 10 * s }, flexDirection: 'column', justifyContent: 'center', pointerFilter: 'none' }}>
      <UiEntity uiTransform={{ width: '100%', height: 15 * s, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', pointerFilter: 'none' }}>
        <Label value={slotLabel(slot).toUpperCase()} color={active ? gold : muted} fontSize={9.5 * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: 120 * s, height: '100%', pointerFilter: 'none' }} />
        <Label value={!empty ? `${t(rarity!.label)}${worn.level > 1 ? ` · ${t('Lv {n}', { n: worn.level })}` : ''}` : ''}
          color={rarity?.color ?? muted} fontSize={9.5 * s} textAlign="middle-right" textWrap="nowrap"
          uiTransform={{ width: 84 * s, height: '100%', pointerFilter: 'none' }} />
      </UiEntity>
      <Label value={empty ? t('Empty') : gearDisplayName(item, worn.affix)} color={empty ? muted : white} fontSize={12.5 * s}
        textAlign="middle-left" textWrap="nowrap" uiTransform={{ width: '100%', height: 19 * s, pointerFilter: 'none' }} />
      <Label value={pieceStatSummary(state.characterId, worn)} color={muted} fontSize={10 * s}
        textAlign="middle-left" textWrap="nowrap" uiTransform={{ width: '100%', height: 15 * s, pointerFilter: 'none' }} />
    </UiEntity>
  </UiEntity>
}

/** Right column: one item row in the bag with stats, comparison vs equipped, and direct Equip/Unequip button. */
function BagItemRow({ entry, scale: s }: { key?: string; entry: InventoryEntry; scale: number }) {
  const state = getInventoryState()
  const item = entry.item
  const committed = getCommittedLoadout(state.characterId)
  const equipped = committed[item.slot] === item.id && activeUid(item.id, item.slot) === entry.uid
  const worn = wornCopy(item.slot)
  const rarity = RARITIES[rarityOf(item.id, entry.rank)]
  const fresh = isGearNew(entry.uid)
  const assigned = copyCommittedBy(entry.uid)
  const assignedElsewhere = assigned && assigned.characterId !== state.characterId
  const assignedName = assignedElsewhere ? CHARACTERS.find((c) => c.id === assigned.characterId)?.name ?? assigned.characterId : ''
  const confirming = !!assignedElsewhere && transferConfirmUid === entry.uid
  const id = `bag-${entry.uid}`
  const hover = hovered === id

  const what = item.weapon ? t(WEAPON_CLASSES[item.weapon.class].label)
    : `${item.setLabel ? `${t('{set} set', { set: item.setLabel })} · ` : ''}${slotLabel(item.slot)}`
  const subtitle = `${t(rarity.label)} · ${what}${entry.level > 1 ? ` · ${t('Lv {n}', { n: entry.level })}` : ''}`
  const cmp = equipped ? undefined : compareWithWorn(state.characterId, entry, worn)

  const canUnequip = equipped && !item.weapon
  const buttonText = equipped ? (canUnequip ? t('Unequip') : t('Equipped'))
    : confirming ? t('Confirm')
      : assignedElsewhere ? t('Transfer')
        : t('Equip')

  const onAction = () => {
    if (equipped) {
      if (canUnequip) unequipInventorySlot(item.slot)
      return
    }
    if (assignedElsewhere && !confirming) {
      transferConfirmUid = entry.uid
      return
    }
    transferConfirmUid = ''
    equipInventoryEntry(entry.uid)
  }

  return <UiEntity uiTransform={{ width: '100%', height: 64 * s, margin: { bottom: 6 * s }, padding: { left: 10 * s, right: 10 * s },
    borderRadius: 5 * s, borderWidth: (equipped || fresh ? 2 : 1) * s,
    borderColor: equipped || fresh ? gold : hover ? goldLine : rarity.rank > 0 ? rarity.color : line,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'block' }}
    uiBackground={{ color: equipped ? selectedGold : hover ? card : panel }}
    onMouseEnter={() => { hovered = id; if (fresh) markGearSeen(entry.uid) }}
    onMouseLeave={() => { if (hovered === id) hovered = '' }}>
    <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
      <UiEntity uiTransform={{ width: 48 * s, height: 48 * s, borderRadius: 4 * s, borderWidth: s,
        borderColor: rarity.rank > 0 ? rarity.color : line, alignItems: 'center', justifyContent: 'center', flexShrink: 0, pointerFilter: 'none' }}
        uiBackground={{ color: sheet }}>
        <ItemIcon item={item} size={42} scale={s} />
        {fresh && <UiEntity uiTransform={{ positionType: 'absolute', position: { left: -2 * s, top: -4 * s },
          width: 34 * s, height: 14 * s, borderRadius: 7 * s, alignItems: 'center', justifyContent: 'center', pointerFilter: 'none' }}
          uiBackground={{ color: gold }}>
          <Label value={t('NEW')} color={ink} font="sans-serif" fontSize={8.5 * s} textWrap="nowrap"
            uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }} />
        </UiEntity>}
      </UiEntity>
      <UiEntity uiTransform={{ width: 376 * s, height: '100%', margin: { left: 12 * s }, flexDirection: 'column', justifyContent: 'center', pointerFilter: 'none' }}>
        <UiEntity uiTransform={{ width: '100%', height: 19 * s, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', pointerFilter: 'none' }}>
          <Label value={gearDisplayName(item, entry.affix)} color={white} fontSize={13 * s} textAlign="middle-left" textWrap="nowrap"
            uiTransform={{ width: 230 * s, height: '100%', pointerFilter: 'none' }} />
          <Label value={subtitle} color={rarity.color} fontSize={10 * s} textAlign="middle-right" textWrap="nowrap"
            uiTransform={{ width: 144 * s, height: '100%', pointerFilter: 'none' }} />
        </UiEntity>
        <Label value={pieceStatSummary(state.characterId, entry)} color={white} fontSize={11 * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: '100%', height: 17 * s, pointerFilter: 'none' }} />
        <Label value={equipped ? t('Equipped now') : assignedElsewhere ? `${t('Worn by {name}', { name: t(assignedName) })}  ·  ${cmp?.text ?? ''}` : (cmp?.text ?? '')}
          color={equipped ? gold : cmp?.better === true ? green : cmp?.better === false ? coral : muted}
          fontSize={10 * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: '100%', height: 15 * s, pointerFilter: 'none' }} />
      </UiEntity>
    </UiEntity>

    <Action id={`act-${entry.uid}`} text={buttonText} onClick={onAction} width={96} height={34} scale={s}
      fontSize={12} accent="gold" primary={!equipped} disabled={equipped && !canUnequip} />
  </UiEntity>
}

const TAB_WIDTHS: Record<'all' | EquipmentSlot, number> = {
  all: 52,
  weapon: 72,
  head: 62,
  chest: 62,
  shoulders: 84,
  hands: 64,
  legs: 58,
  boots: 62
}

export function InventoryUi() {
  const state = getInventoryState()
  if (!state.open) return null
  const { scale: s, x, y, width, height } = layout()
  const character = getInventoryCharacter()
  const items = getInventoryItems()
  const pages = Math.max(1, Math.ceil(items.length / INVENTORY_PAGE_SIZE))
  const page = Math.min(state.page, pages - 1)
  const visibleItems = items.slice(page * INVENTORY_PAGE_SIZE, page * INVENTORY_PAGE_SIZE + INVENTORY_PAGE_SIZE)
  const coins = getLootState().coins
  const freshItems = getInventoryNewItems()
  const tabs: Array<'all' | EquipmentSlot> = ['all', ...SLOTS]

  return <UiEntity uiTransform={{ ...wholeCanvas(), pointerFilter: 'block' }} uiBackground={{ color: veil }}>
    <UiEntity uiTransform={{ positionType: 'absolute', position: { left: x, top: y }, width, height,
      padding: { left: 28 * s, right: 28 * s, top: 22 * s, bottom: 22 * s }, borderRadius: 8 * s, borderWidth: s, borderColor: goldLine,
      flexDirection: 'column', pointerFilter: 'block' }}
      uiBackground={{ color: sheet }}>

      {/* Top header */}
      <UiEntity uiTransform={{ width: '100%', height: 48 * s, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', margin: { bottom: 8 * s }, flexShrink: 0, pointerFilter: 'none' }}>
        <UiEntity uiTransform={{ flexDirection: 'column', pointerFilter: 'none' }}>
          <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', height: 28 * s, pointerFilter: 'none' }}>
            <Label value={t('Equipment')} font="serif" color={white} fontSize={26 * s} textAlign="middle-left" textWrap="nowrap"
              uiTransform={{ width: 155 * s, height: 28 * s, pointerFilter: 'none' }} />
            <Label value={`·  ${t(character.name)}`} color={gold} fontSize={15 * s} textAlign="middle-left" textWrap="nowrap"
              uiTransform={{ width: 220 * s, height: 28 * s, pointerFilter: 'none' }} />
          </UiEntity>
          <Label value={outfitTotalsLine(state.characterId)} color={muted} fontSize={11 * s} textAlign="middle-left" textWrap="nowrap"
            uiTransform={{ width: 640 * s, height: 18 * s, pointerFilter: 'none' }} />
        </UiEntity>
        <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
          <Label value={`◆ ${coins}`} color={gold} fontSize={16 * s} textAlign="middle-right" textWrap="nowrap"
            uiTransform={{ width: 110 * s, height: 36 * s, margin: { right: 12 * s }, pointerFilter: 'none' }} />
          <Action id="inventory-close" text="×" onClick={closeInventory} width={36} height={36} scale={s} fontSize={22} accent="gold" />
        </UiEntity>
      </UiEntity>

      <UiEntity uiTransform={{ width: '100%', height: s, margin: { bottom: 12 * s }, flexShrink: 0, pointerFilter: 'none' }} uiBackground={{ color: gold }} />

      {/* Main 2-column RPG body: Left = Equipped Slots, Right = Backpack List */}
      <UiEntity uiTransform={{ width: '100%', height: 526 * s, flexDirection: 'row', justifyContent: 'space-between', flexShrink: 0, pointerFilter: 'none' }}>

        {/* Left Column: Equipped Loadout (7 slots) */}
        <UiEntity uiTransform={{ width: 284 * s, height: '100%', flexDirection: 'column', flexShrink: 0, pointerFilter: 'none' }}>
          <UiEntity uiTransform={{ width: '100%', height: 32 * s, margin: { bottom: 8 * s }, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', pointerFilter: 'none' }}>
            <Label value={t('EQUIPPED')} color={gold} fontSize={12 * s} textAlign="middle-left" textWrap="nowrap"
              uiTransform={{ width: 120 * s, height: '100%', pointerFilter: 'none' }} />
            <Label value={t('Click a slot to filter')} color={muted} fontSize={10.5 * s} textAlign="middle-right" textWrap="nowrap"
              uiTransform={{ width: 156 * s, height: '100%', pointerFilter: 'none' }} />
          </UiEntity>
          {SLOTS.map((slot) => <EquippedSlotRow key={slot} slot={slot} scale={s} />)}
        </UiEntity>

        {/* Right Column: Backpack */}
        <UiEntity uiTransform={{ width: 560 * s, height: '100%', flexDirection: 'column', flexShrink: 0, pointerFilter: 'none' }}>
          {/* Slot filter tabs */}
          <UiEntity uiTransform={{ width: '100%', height: 32 * s, margin: { bottom: 8 * s }, flexDirection: 'row', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
            {tabs.map((tab, idx) => {
              const label = tab === 'all' ? t('All') : slotLabel(tab)
              const hasNew = tab !== 'all' && freshItems.some((e) => e.item.slot === tab)
              return <UiEntity key={tab} uiTransform={{ margin: { right: idx === tabs.length - 1 ? 0 : 6 * s }, pointerFilter: 'none' }}>
                <Action id={`tab-${tab}`} text={label} onClick={() => setInventoryFilter(tab)}
                  width={TAB_WIDTHS[tab]} height={30} scale={s} fontSize={11} accent="gold" active={state.filter === tab} />
                {hasNew && <UiEntity uiTransform={{ positionType: 'absolute', position: { right: 4 * s, top: 4 * s }, width: 6 * s, height: 6 * s, borderRadius: 3 * s, pointerFilter: 'none' }} uiBackground={{ color: gold }} />}
              </UiEntity>
            })}
          </UiEntity>

          {/* 6 item rows per page */}
          <UiEntity uiTransform={{ width: '100%', height: 426 * s, flexDirection: 'column', flexShrink: 0, pointerFilter: 'none' }}>
            {visibleItems.map((entry) => <BagItemRow key={entry.uid} entry={entry} scale={s} />)}
            {!visibleItems.length && <Label value={t('No gear in this slot yet.')} color={muted} fontSize={13 * s}
              textAlign="middle-center" textWrap="nowrap" uiTransform={{ width: '100%', height: 80 * s, pointerFilter: 'none' }} />}
          </UiEntity>

          {/* Footer: Bag capacity + Pager */}
          <UiEntity uiTransform={{ width: '100%', height: 36 * s, margin: { top: 8 * s }, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
            <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
              <BagRoom kind="weapon" coins={coins} scale={s} compact />
              <UiEntity uiTransform={{ width: 12 * s, pointerFilter: 'none' }} />
              <BagRoom kind="armor" coins={coins} scale={s} compact />
            </UiEntity>
            <UiEntity uiTransform={{ width: 132 * s, height: 30 * s, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', pointerFilter: 'none' }}>
              <Action id="inventory-previous" text="‹" onClick={() => setInventoryPage(page - 1)} width={30} height={30}
                scale={s} disabled={page === 0} fontSize={20} accent="gold" />
              <Label value={`${page + 1} / ${pages}`} color={muted} fontSize={12.5 * s} textAlign="middle-center" textWrap="nowrap"
                uiTransform={{ width: 64 * s, height: 30 * s, pointerFilter: 'none' }} />
              <Action id="inventory-next" text="›" onClick={() => setInventoryPage(page + 1)} width={30} height={30}
                scale={s} disabled={page >= pages - 1} fontSize={20} accent="gold" />
            </UiEntity>
          </UiEntity>
        </UiEntity>

      </UiEntity>
    </UiEntity>
  </UiEntity>
}
