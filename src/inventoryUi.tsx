import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import {
  getInventoryState, getInventoryItems, getInventoryNewItems,
  getCommittedLoadout, inventoryEntry, InventoryEntry, FREE_COPY, INVENTORY_PAGE_SIZE,
  setInventoryFilter, setInventoryPage, entryPowerScore,
  equipInventoryEntry, unequipInventorySlot, switchInventoryClass, autoEquipBest, closeInventory
} from './inventory'
import { CHARACTERS, isCharacterUnlocked } from './characterPicker'
import { EquipmentItem, EquipmentSlot, EQUIPMENT_SLOTS, getEquipmentItem, getUnequippedItem } from './equipmentCatalog'
import { menuColors, MenuAction as Action } from './menuUi'
import { gearDisplayName, RARITIES, rarityOf, weaponStats } from './weapons'
import { armorBonuses, armorPieceStats } from './armor'
import { HeroAttackMotion, resolveCombatHit } from './combatActions'
import { heroClassOf } from './heroClasses'
import { upgradeAffixOf, upgradeLevelOf, upgradeRankOf } from './shared/upgradeRanks'
import { t } from './i18n'
import { isGearNew } from './newGear'
import { getCommittedCopy } from './equipmentState'
import { getLootState } from './loot'
import { BagRoom } from './sellUi'
import { sheetLayout, uiViewport, wholeCanvas } from './uiScale'

const { white, muted, gold, green, line, panel, card, selectedGold, goldLine, coral } = menuColors
const veil = Color4.create(0.01, 0.02, 0.03, 0.62)
const sheet = Color4.create(0.025, 0.045, 0.07, 0.97)
const ink = Color4.create(0.12, 0.08, 0.02, 1)
const FRAME = { width: 820, height: 590 }

let hovered = ''
let hoveredEntry: InventoryEntry | undefined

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

function compareScore(characterId: string, entry: InventoryEntry, worn: InventoryEntry): number {
  if (isEmptyItem(worn.item)) return 1
  return Math.round((entryPowerScore(entry, characterId) - entryPowerScore(worn, characterId)) * 10) / 10
}

function hoverStatLine(characterId: string, entry: InventoryEntry): { text: string; deltaText: string; better?: boolean } {
  const worn = wornCopy(entry.item.slot)
  const sameWorn = worn.uid === entry.uid && worn.item.id === entry.item.id
  const diff = sameWorn ? 0 : compareScore(characterId, entry, worn)
  if (entry.item.weapon) {
    const a = weaponHits(characterId, entry)
    const text = `${t('Light hit')} ${a.light}  ·  ${t('Heavy hit')} ${a.shots > 1 ? `${a.shots}×${a.heavy}` : a.heavy}`
    return {
      text,
      deltaText: sameWorn ? t('Equipped') : diff > 0 ? '▲ Better' : diff < 0 ? '▼ Worse' : t('Same'),
      better: diff > 0 ? true : diff < 0 ? false : undefined
    }
  }
  const a = armorPieceStats(entry.item, () => entry.rank, () => entry.level, () => entry.affix)
  const parts: string[] = []
  if (a.toughness) parts.push(`${signed(-a.toughness, '%')} ${t('Damage taken').toLowerCase()}`)
  if (a.might) parts.push(`${signed(a.might, '%')} ${t('Damage dealt').toLowerCase()}`)
  if (a.health) parts.push(`${signed(a.health)} ${t('Health').toLowerCase()}`)
  if (a.stamina) parts.push(`${signed(a.stamina)} ${t('Stamina').toLowerCase()}`)
  return {
    text: parts.join(' · '),
    deltaText: sameWorn ? t('Equipped') : diff > 0 ? '▲ Better' : diff < 0 ? '▼ Worse' : t('Same'),
    better: diff > 0 ? true : diff < 0 ? false : undefined
  }
}

function ItemIcon({ item, size, scale: s }: { item?: EquipmentItem; size: number; scale: number }) {
  return item?.icon && !isEmptyItem(item) ? <UiEntity
    uiTransform={{ width: size * s, height: size * s, flexShrink: 0, pointerFilter: 'none' }}
    uiBackground={{ textureMode: 'stretch', texture: { src: item.icon } }} /> :
    <Label value="—" fontSize={18 * s} color={muted} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: size * s, height: size * s, flexShrink: 0, pointerFilter: 'none' }} />
}

/** Left Panel: One of the 7 equipped slot icon boxes. Click an armor slot to unequip it. */
function EquippedTile({ slot, size = 66, scale: s }: { key?: string; slot: EquipmentSlot; size?: number; scale: number }) {
  const worn = wornCopy(slot)
  const item = worn.item
  const empty = isEmptyItem(item)
  const id = `eq-${slot}`
  const hover = hovered === id
  const rarity = !empty ? RARITIES[rarityOf(item.id, worn.rank)] : undefined
  const canUnequip = !empty && slot !== 'weapon'

  return <UiEntity uiTransform={{ width: (size + 6) * s, height: (size + 20) * s, flexDirection: 'column', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
    <UiEntity uiTransform={{ width: size * s, height: size * s, borderRadius: 8 * s,
      borderWidth: (hover ? 2 : 1.5) * s,
      borderColor: hover ? gold : rarity && rarity.rank > 0 ? rarity.color : line,
      alignItems: 'center', justifyContent: 'center', pointerFilter: 'block' }}
      uiBackground={{ color: hover ? card : sheet }}
      onMouseEnter={() => { hovered = id; hoveredEntry = empty ? undefined : worn }}
      onMouseLeave={() => { if (hovered === id) { hovered = ''; hoveredEntry = undefined } }}
      onMouseDown={canUnequip ? () => unequipInventorySlot(slot) : undefined}>
      <ItemIcon item={item} size={size - 14} scale={s} />
      {!empty && worn.level > 1 && <Label value={`Lv ${worn.level}`} color={rarity?.color ?? white} fontSize={9.5 * s}
        textAlign="middle-left" textWrap="nowrap"
        uiTransform={{ positionType: 'absolute', position: { left: 4 * s, bottom: 2 * s }, width: 42 * s, height: 14 * s, pointerFilter: 'none' }} />}
    </UiEntity>
    <Label value={slotLabel(slot).toUpperCase()} color={muted} fontSize={9 * s} textAlign="middle-center" textWrap="nowrap"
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

  const onClick = entry ? () => {
    if (equipped && entry.item.slot !== 'weapon') {
      unequipInventorySlot(entry.item.slot)
    } else {
      equipInventoryEntry(entry.uid)
    }
  } : undefined

  return <UiEntity uiTransform={{ width: 92 * s, height: 92 * s, margin: { right: index % 5 === 4 ? 0 : 10 * s, bottom: 10 * s },
    borderRadius: 8 * s, borderWidth: (equipped || hover ? 2.5 : 1) * s,
    borderColor: equipped ? gold : hover ? white : rarity && rarity.rank > 0 ? rarity.color : line,
    alignItems: 'center', justifyContent: 'center', opacity: entry ? 1 : 0.22, flexShrink: 0,
    pointerFilter: entry ? 'block' : 'none' }}
    uiBackground={{ color: equipped ? selectedGold : hover ? card : panel }}
    onMouseEnter={entry ? () => { hovered = id; hoveredEntry = entry } : undefined}
    onMouseLeave={entry ? () => { if (hovered === id) { hovered = ''; hoveredEntry = undefined } } : undefined}
    onMouseDown={onClick}>
    {item && <ItemIcon item={item} size={68} scale={s} />}

    {/* Bottom-left: Lv N */}
    {entry && entry.level > 1 && <Label value={`Lv ${entry.level}`} color={rarity?.color ?? white} fontSize={10 * s}
      textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ positionType: 'absolute', position: { left: 6 * s, bottom: 3 * s }, width: 48 * s, height: 15 * s, pointerFilter: 'none' }} />}

    {/* Bottom-right: ▲ / ▼ comparison arrow on unequipped items */}
    {entry && !equipped && (() => {
      const diff = compareScore(state.characterId, entry, wornCopy(entry.item.slot))
      if (!diff) return null
      return <Label value={diff > 0 ? '▲' : '▼'} color={diff > 0 ? green : coral} fontSize={11 * s}
        textAlign="middle-right" textWrap="nowrap"
        uiTransform={{ positionType: 'absolute', position: { right: 5 * s, bottom: 3 * s }, width: 20 * s, height: 15 * s, pointerFilter: 'none' }} />
    })()}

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

  // Hovered item preview in bottom bar
  const inspect = hoveredEntry
  const inspectRarity = inspect ? RARITIES[rarityOf(inspect.item.id, inspect.rank)] : undefined
  const inspectStats = inspect ? hoverStatLine(state.characterId, inspect) : undefined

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

      {/* Second Row: EQUIPPED header on left, Weapons / Armor tabs + Auto Equip on right */}
      <UiEntity uiTransform={{ width: '100%', height: 40 * s, margin: { bottom: 12 * s }, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0, pointerFilter: 'none' }}>
        <Label value={t('EQUIPPED')} color={gold} fontSize={13 * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: 252 * s, height: 38 * s, pointerFilter: 'none' }} />

        <UiEntity uiTransform={{ width: 500 * s, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', pointerFilter: 'none' }}>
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
              <Label value={`${defPct}%`} color={gold} fontSize={15 * s} textAlign="middle-center" textWrap="nowrap"
                uiTransform={{ width: '100%', height: 20 * s, pointerFilter: 'none' }} />
              <Label value="DEF" color={muted} fontSize={9.5 * s} textAlign="middle-center" textWrap="nowrap"
                uiTransform={{ width: '100%', height: 14 * s, pointerFilter: 'none' }} />
            </UiEntity>
          </UiEntity>
        </UiEntity>

        {/* Right Panel: 5x3 Click-to-Equip Grid + Hover Strip + Pager */}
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

          {/* Compact Hover Strip: shows what you're pointing at */}
          <UiEntity uiTransform={{ width: '100%', height: 42 * s, padding: { left: 12 * s, right: 12 * s }, borderRadius: 6 * s,
            borderWidth: s, borderColor: inspect && inspectRarity && inspectRarity.rank > 0 ? inspectRarity.color : line,
            flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', pointerFilter: 'none' }}
            uiBackground={{ color: panel }}>
            {inspect ? <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', pointerFilter: 'none' }}>
              <Label value={`${gearDisplayName(inspect.item, inspect.affix)}  ·  Lv ${inspect.level}`}
                color={inspectRarity?.color ?? white} fontSize={13 * s} textAlign="middle-left" textWrap="nowrap"
                uiTransform={{ width: 220 * s, height: 24 * s, pointerFilter: 'none' }} />
              <Label value={inspectStats?.text ?? ''} color={white} fontSize={12 * s} textAlign="middle-center" textWrap="nowrap"
                uiTransform={{ width: 170 * s, height: 24 * s, pointerFilter: 'none' }} />
              <Label value={inspectStats?.deltaText ?? ''}
                color={inspectStats?.better === true ? green : inspectStats?.better === false ? coral : gold}
                fontSize={12 * s} textAlign="middle-right" textWrap="nowrap"
                uiTransform={{ width: 84 * s, height: 24 * s, pointerFilter: 'none' }} />
            </UiEntity>
              : <Label value={t('Click any item to equip it')} color={muted} fontSize={12 * s} textAlign="middle-center" textWrap="nowrap"
                  uiTransform={{ width: '100%', height: 24 * s, pointerFilter: 'none' }} />}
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
