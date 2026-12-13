import { engine, InputModifier, PointerLock } from '@dcl/sdk/ecs'
import {
  adoptSavedCharacter,
  CHARACTERS,
  CharacterDefinition,
  CharacterId,
  closePicker,
  getPickerState,
  openPicker,
  getEquippedCharacter,
  isCharacterUnlocked
} from './characterPicker'
import { onDungeonLoaded } from './dungeon'
import {
  DEFAULT_LOADOUTS,
  EQUIPMENT_ITEMS,
  EQUIPMENT_SLOTS,
  EquipmentItem,
  EquipmentLoadout,
  EquipmentSlot,
  getEquipmentItemOrNull,
  getUnequippedItem
} from './equipmentCatalog'
import {
  copyCommittedBy,
  getCommittedCopy,
  getCommittedLoadout as readCommittedLoadout,
  isCopyCommitted,
  setCommittedCopy,
  setCommittedLoadout
} from './equipmentState'
import { classAllowsArmor, classAllowsWeapon, HERO_CLASSES, heroClassOf } from './heroClasses'
import { isGearNew, markGearSeen } from './newGear'
import { askAfterGearChange } from './playtestFeedback'
import { RARITIES, rarityOf, Rarity, weaponStats } from './weapons'
import { armorPieceStats } from './armor'
import { HeroAttackMotion, resolveCombatHit } from './combatActions'
import { addGear, bagRow, bagRowsOf, clearBag, ownsGear, setGearProbes } from './shared/gearBag'

export type InventoryFilter = 'all' | 'other' | EquipmentSlot
export type InventoryRarityFilter = 'all' | Rarity

/**
 * One card in the backpack: a copy the hero owns, or the free copy of a
 * starter piece (`virtual`, not in the bag, shown until a real one is found).
 */
export type InventoryEntry = { uid: string; item: EquipmentItem; rank: number; level: number; affix: number; virtual: boolean }

export interface InventoryState {
  open: boolean
  characterId: string
  selectedSlot: EquipmentSlot
  selectedItemId: string
  /** The copy the selected card stands for ('s:<item>' for a starter's free copy). */
  selectedUid: string
  filter: InventoryFilter
  rarity: InventoryRarityFilter
  page: number
}

const state: InventoryState = {
  open: false,
  characterId: 'vanguard',
  selectedSlot: 'weapon',
  selectedItemId: '',
  selectedUid: '',
  filter: 'weapon',
  rarity: 'all',
  page: 0
}

export const INVENTORY_PAGE_SIZE = 15

let initialized = false
let onApply: (character: CharacterDefinition) => void = () => {}

export function initializeInventory(
  applyEquipment: (character: CharacterDefinition) => void
) {
  onApply = applyEquipment
  if (initialized) return
  initialized = true
  setGearProbes((id) => (getEquipmentItemOrNull(id)?.slot === 'weapon' ? 'weapon' : 'armor'), isCopyCommitted)
  onDungeonLoaded(() => closeInventory(false))
}

export function getInventoryState(): Readonly<InventoryState> {
  return state
}

export function getInventoryCharacter(): CharacterDefinition {
  return CHARACTERS.find((character) => character.id === state.characterId) ?? getEquippedCharacter()
}

export function getCommittedLoadout(characterId = state.characterId): EquipmentLoadout {
  return readCommittedLoadout(characterId)
}

// Loot-gated gear: locked until the dungeon hands it over. Every loot weapon
// but the class starters (sword, axe, bow, staff) is earned, and so is every
// armor piece but the starter outfit every new hero wears (DEFAULT_LOADOUTS):
// a set's pieces drop in its realm. What is owned lives in the bag
// (src/shared/gearBag.ts), one row per copy; a starter has a free copy besides.
export const STARTER_WEAPON = HERO_CLASSES.blade.starterWeapon
const STARTER_WEAPONS = new Set<string>(Object.values(HERO_CLASSES).map((c) => c.starterWeapon))
const STARTER_ARMOR = new Set<string>(Object.values(DEFAULT_LOADOUTS).flatMap((l) => EQUIPMENT_SLOTS.filter((s) => s.id !== 'weapon').map((s) => l[s.id])))
const GATED_ITEMS = EQUIPMENT_ITEMS.filter((item) => item.weapon ? !STARTER_WEAPONS.has(item.id) : !!item.realm && !STARTER_ARMOR.has(item.id)).map((item) => item.id)
const GATED = new Set<string>(GATED_ITEMS)

/** The uid a starter's free copy goes by in the backpack. */
export const FREE_COPY = 's:'

/** Gear the hero's class can use: a weapon of its classes (the enemies' own excluded), armor cut for it (empty slots always pass). */
function usableByHero(item: EquipmentItem, characterId: string = getEquippedCharacter().id): boolean {
  if (item.weapon) return !item.weapon.npc && classAllowsWeapon(characterId, item.weapon.class)
  return classAllowsArmor(characterId, item.hero)
}

/** Whether this hero's class could ever wear or wield the item (locked or not). */
export function isUsableByHero(id: string, characterId: string = getEquippedCharacter().id): boolean {
  const item = getEquipmentItemOrNull(id)
  return !!item && usableByHero(item, characterId)
}

/** A slot that holds gear the hero has not earned (a save from before armor was, or a copy since sold) goes back to the class default. */
export function enforceOwnedLoadout(characterId: string): boolean {
  const committed = readCommittedLoadout(characterId)
  const defaults = DEFAULT_LOADOUTS[characterId] ?? DEFAULT_LOADOUTS.vanguard
  let changed = false
  for (const slot of EQUIPMENT_SLOTS) {
    if (isInventoryItemLocked(committed[slot.id])) {
      committed[slot.id] = defaults[slot.id]
      changed = true
    }
  }
  if (changed) setCommittedLoadout(characterId, committed)
  return changed
}

/** Gear that must be earned and has not been: no copy in the bag. */
export function isInventoryItemLocked(id: string): boolean {
  return GATED.has(id) && !ownsGear(id)
}

/** Developer: hand over one copy of every loot weapon and armor piece so they can be inspected on the hero. Saved with the hero like any find. */
export function unlockAllWeapons(): number {
  let granted = 0
  for (const id of GATED_ITEMS) if (!getEquipmentItemOrNull(id)?.weapon?.npc && !ownsGear(id) && addGear(id, 0, 1, `d-${id}`, true)) granted++
  return granted
}

/** Developer: back to the starter gear only. The bag is emptied; anything worn from it comes off. */
export function relockAllWeapons() {
  clearBag()
  const character = getEquippedCharacter()
  if (enforceOwnedLoadout(character.id)) onApply(character)
}

/** Gated items the hero owns at least one copy of. */
export function getUnlockedItems(): string[] {
  return GATED_ITEMS.filter((id) => ownsGear(id))
}

/** Weapons this hero can equip right now: the class starter plus everything looted for the class. */
export function ownedWeaponIds(characterId: string = getEquippedCharacter().id): string[] {
  return EQUIPMENT_ITEMS.filter((item) => item.slot === 'weapon' && !isInventoryItemLocked(item.id) && usableByHero(item, characterId)).map((item) => item.id)
}

/** Armor this hero owns: the starter outfit and every piece the dungeons handed over (empty slots excluded). */
export function ownedArmorIds(): string[] {
  return EQUIPMENT_ITEMS.filter((item) => !item.weapon && item.slot !== 'weapon' && !!item.set && !isInventoryItemLocked(item.id)).map((item) => item.id)
}

/** The cards for one catalog item: its free copy when it is a starter the hero owns no copy of, then every copy in the bag. */
function entriesFor(item: EquipmentItem): InventoryEntry[] {
  const rows = bagRowsOf(item.id)
  const out: InventoryEntry[] = []
  if (!GATED.has(item.id) && !rows.length) out.push({ uid: FREE_COPY + item.id, item, rank: 0, level: 1, affix: 0, virtual: true })
  for (const row of rows) out.push({ uid: row.uid, item, rank: row.rank, level: row.level, affix: row.affix, virtual: false })
  return out
}

/** The card `uid` stands for, if the hero still has it. */
export function inventoryEntry(uid: string): InventoryEntry | undefined {
  if (uid.startsWith(FREE_COPY)) {
    const item = getEquipmentItemOrNull(uid.slice(FREE_COPY.length))
    return item && !GATED.has(item.id) ? { uid, item, rank: 0, level: 1, affix: 0, virtual: true } : undefined
  }
  const row = bagRow(uid)
  const item = row ? getEquipmentItemOrNull(row.item) : undefined
  return row && item ? { uid, item, rank: row.rank, level: row.level, affix: row.affix, virtual: false } : undefined
}

/** Numeric power score of a copy for the current hero class (used for sorting & Auto Equip). */
export function entryPowerScore(entry: InventoryEntry, characterId = state.characterId): number {
  const item = entry.item
  if (item.weapon) {
    const cls = heroClassOf(characterId)
    const w = weaponStats(item.id, true, entry.rank, entry.level, entry.affix)
    const hit = (motion: HeroAttackMotion, finisher: boolean) => resolveCombatHit(motion, false, finisher, w).damage
    const light = hit(cls.light[0], false)
    const finisher = hit(cls.light[cls.light.length - 1], true)
    const heavy = hit(cls.heavy, false) * (cls.ranged[cls.heavy]?.count ?? 1)
    return light + finisher * 0.5 + heavy + RARITIES[rarityOf(item.id, entry.rank)].rank * 5 + entry.level * 2
  }
  const s = armorPieceStats(item, () => entry.rank, () => entry.level, () => entry.affix)
  return s.toughness * 2.5 + s.might * 2.5 + s.health * 1.2 + s.stamina * 1.2 + RARITIES[rarityOf(item.id, entry.rank)].rank * 3 + entry.level
}

/**
 * The backpack: every copy the hero owns that its class can use, under the current filter, best gear first.
 * Power is the only sort key so tiles stay put when the player equips one: only the ✓ moves.
 */
export function getInventoryItems(): InventoryEntry[] {
  const entries = filtered(wardrobe()).flatMap(entriesFor)
  const byRarity = state.rarity === 'all' ? entries : entries.filter((entry) => rarityOf(entry.item.id, entry.rank) === state.rarity)
  return byRarity.sort((a, b) => entryPowerScore(b) - entryPowerScore(a))
}

/** Owned gear not yet looked at, whatever the filter (the backpack's NEW tags and tab dots). */
export function getInventoryNewItems(): InventoryEntry[] {
  return wardrobe().flatMap(entriesFor).filter((entry) => isGearNew(entry.uid))
}

/** Everything the class could ever own under the current filter, for the "N of M found" count. */
export function getInventoryTotalCount(): number {
  return filtered(wardrobe()).length
}

/** How many different items of the class's gear the hero has found (the starters count). */
export function getInventoryFoundCount(): number {
  return filtered(wardrobe()).filter((item) => !isInventoryItemLocked(item.id)).length
}

/** The class's gear, the empty slots left out: taking a piece off is Unequip, not a card. */
function wardrobe(): EquipmentItem[] {
  const characterId = getInventoryCharacter().id
  return EQUIPMENT_ITEMS.filter((item) => usableByHero(item, characterId) && item.id !== getUnequippedItem(item.slot).id)
}

function filtered(items: EquipmentItem[]): EquipmentItem[] {
  if (state.filter === 'all') return items
  if (state.filter === 'other') return items.filter((item) => item.slot !== 'weapon')
  return items.filter((item) => item.slot === state.filter)
}

/** The copy of an item the hero uses, as a card uid: the active row, or the free copy. */
function activeUidOf(itemId: string, slot: EquipmentSlot = state.selectedSlot): string {
  return getCommittedCopy(state.characterId, slot) ?? FREE_COPY + itemId
}

/** Runs once when the inventory closes (the lobby uses it to come back). */
let onCloseOnce: (() => void) | undefined

/** Returns true when the inventory is now open (the character creator may take over instead). */
export function openInventory(options: { onClose?: () => void } = {}): boolean {
  if (!initialized || state.open) return false
  if (!getPickerState().hasCreatedCharacter) {
    openPicker()
    return false
  }
  closePicker()
  onCloseOnce = options.onClose
  state.open = true
  state.characterId = getEquippedCharacter().id
  state.selectedSlot = 'weapon'
  state.filter = 'weapon'
  state.rarity = 'all'
  state.page = 0
  wornBefore.clear()
  gearChanged = false

  // If there is new gear, open directly to its tab & page
  const fresh = getInventoryNewItems()[0]
  if (fresh) {
    state.filter = fresh.item.slot === 'weapon' ? 'weapon' : 'other'
    state.selectedSlot = fresh.item.slot
    state.selectedItemId = fresh.item.id
    state.selectedUid = fresh.uid
    const idx = getInventoryItems().findIndex((e) => e.uid === fresh.uid)
    if (idx >= 0) state.page = Math.floor(idx / INVENTORY_PAGE_SIZE)
  } else {
    const committed = getCommittedLoadout()
    state.selectedItemId = committed[state.selectedSlot]
    state.selectedUid = activeUidOf(state.selectedItemId)
  }

  InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableAll: true }) })
  PointerLock.createOrReplace(engine.CameraEntity, { isPointerLocked: false })
  return true
}

let resetDialogs: (() => void) | undefined
export function onInventoryClosed(callback: () => void) { resetDialogs = callback }
export function closeInventory(returnToPrevious = true) {
  if (!state.open) return
  state.open = false
  resetDialogs?.()
  const after = onCloseOnce
  onCloseOnce = undefined
  const current = InputModifier.getOrNull(engine.PlayerEntity)
  if (current?.mode?.$case === 'standard' && current.mode.standard.disableAll) InputModifier.deleteFrom(engine.PlayerEntity)
  if (gearChanged && returnToPrevious) askAfterGearChange()
  gearChanged = false
  if (returnToPrevious) after?.()
}

/** Switch class directly from the Inventory header without opening the 3D Character menu. */
export function switchInventoryClass(id: CharacterId) {
  if (!state.open || id === state.characterId || !isCharacterUnlocked(id)) return
  if (!adoptSavedCharacter(id)) return
  state.characterId = id
  state.page = 0
  wornBefore.clear()
  const committed = getCommittedLoadout(id)
  const slot: EquipmentSlot = state.filter === 'weapon' ? 'weapon' : 'chest'
  state.selectedSlot = slot
  state.selectedItemId = committed[slot]
  state.selectedUid = activeUidOf(state.selectedItemId, slot)
}

/** Equip the highest-scoring weapon and armor pieces owned for the current class across all 7 slots. */
export function autoEquipBest() {
  if (!state.open) return
  const all = wardrobe().flatMap(entriesFor)
  const committed = getCommittedLoadout(state.characterId)
  const chosenCopies = new Map<EquipmentSlot, string | undefined>()
  let changed = false

  for (const { id: slot } of EQUIPMENT_SLOTS) {
    const candidates = all.filter((e) => e.item.slot === slot && !isInventoryItemLocked(e.item.id))
    if (!candidates.length) continue
    candidates.sort((a, b) => entryPowerScore(b, state.characterId) - entryPowerScore(a, state.characterId))
    const best = candidates[0]
    const bestCopy = best.uid.startsWith(FREE_COPY) || bagRow(best.uid)?.item === best.item.id ? best.uid : undefined
    const sameItem = committed[slot] === best.item.id
    const sameCopy = getCommittedCopy(state.characterId, slot) === bestCopy
    if (sameItem && sameCopy) continue

    markGearSeen(best.uid)
    committed[slot] = best.item.id
    chosenCopies.set(slot, bestCopy)
    changed = true
  }

  if (changed) {
    setCommittedLoadout(state.characterId, committed)
    for (const [slot, copy] of chosenCopies) {
      setCommittedCopy(state.characterId, slot, copy)
    }
    gearChanged = true
    onApply(getInventoryCharacter())
    const list = getInventoryItems()
    if (list.length) {
      state.selectedSlot = list[0].item.slot
      state.selectedItemId = list[0].item.id
      state.selectedUid = list[0].uid
    }
  }
}

export function selectInventorySlot(slot: EquipmentSlot) {
  if (!state.open || !EQUIPMENT_SLOTS.some((entry) => entry.id === slot)) return
  state.selectedSlot = slot
  state.selectedItemId = getCommittedLoadout()[slot]
  state.selectedUid = activeUidOf(state.selectedItemId, slot)
  state.filter = slot
  state.page = 0
}

export function selectInventoryItem(uid: string) {
  if (!state.open) return
  const entry = inventoryEntry(uid)
  if (!entry) return
  markGearSeen(uid)
  state.selectedSlot = entry.item.slot
  state.selectedItemId = entry.item.id
  state.selectedUid = uid
}

export function setInventoryFilter(filter: InventoryFilter) {
  if (!state.open) return
  if (filter !== 'all' && filter !== 'other' && !EQUIPMENT_SLOTS.some((slot) => slot.id === filter)) return
  state.filter = filter
  state.page = 0
  const list = getInventoryItems()
  if (list.length) {
    state.selectedSlot = list[0].item.slot
    state.selectedItemId = list[0].item.id
    state.selectedUid = list[0].uid
  }
}

export function setInventoryRarity(filter: InventoryRarityFilter) {
  if (!state.open || (filter !== 'all' && !['common', 'uncommon', 'rare', 'epic', 'legendary'].includes(filter))) return
  state.rarity = filter
  state.page = 0
}

export function setInventoryPage(page: number) {
  if (!state.open || !Number.isFinite(page)) return
  const lastPage = Math.max(0, Math.ceil(getInventoryItems().length / INVENTORY_PAGE_SIZE) - 1)
  state.page = Math.max(0, Math.min(Math.floor(page), lastPage))
}

/**
 * Per slot, the copy that was on before a click put something else there ('' when the
 * slot was bare): what goes back on if that something is sold straight after. Only the
 * first swap since the sheet opened is kept, so a run of clicks still returns to the start.
 */
const wornBefore = new Map<EquipmentSlot, string>()
/** Gear on the hero changed while the Inventory was open: the playtest asks about it on close. */
let gearChanged = false

/**
 * Take a copy off the current hero so it can be sold: the slot goes back to what it had
 * before the click that put this on, or failing that to the best remaining piece. True
 * when the copy is no longer on anyone of ours (also when it never was).
 */
export function releaseWornCopy(uid: string): boolean {
  if (!state.open) return false
  const worn = copyCommittedBy(uid)
  if (!worn) return true
  if (worn.characterId !== state.characterId) return false
  const slot = worn.slot
  const before = wornBefore.get(slot)
  const previous = before ? inventoryEntry(before) : undefined
  if (previous && previous.uid !== uid && !isInventoryItemLocked(previous.item.id)) {
    equipInventoryEntry(previous.uid)
  } else if (before === '' && slot !== 'weapon') {
    unequipInventorySlot(slot)
  } else {
    const next = wardrobe().flatMap(entriesFor)
      .filter((e) => e.item.slot === slot && e.uid !== uid && !isInventoryItemLocked(e.item.id))
      .sort((a, b) => entryPowerScore(b) - entryPowerScore(a))[0]
    if (next) equipInventoryEntry(next.uid)
    else if (slot !== 'weapon') unequipInventorySlot(slot)
  }
  wornBefore.delete(slot)
  return !copyCommittedBy(uid)
}

export function equipInventoryEntry(uid: string) {
  if (!state.open) return
  const entry = inventoryEntry(uid)
  if (!entry || isInventoryItemLocked(entry.item.id)) return
  markGearSeen(uid)
  const item = entry.item
  state.selectedSlot = item.slot
  state.selectedItemId = item.id
  state.selectedUid = uid
  const selectedCopy = uid.startsWith(FREE_COPY) || bagRow(uid)?.item === item.id ? uid : undefined
  const committed = getCommittedLoadout()
  const sameItem = committed[item.slot] === item.id
  const sameCopy = getCommittedCopy(state.characterId, item.slot) === selectedCopy
  if (sameItem && sameCopy) return

  if (!wornBefore.has(item.slot)) {
    const bare = committed[item.slot] === getUnequippedItem(item.slot).id
    wornBefore.set(item.slot, bare ? '' : activeUidOf(committed[item.slot], item.slot))
  }
  committed[item.slot] = item.id
  setCommittedLoadout(state.characterId, committed)
  setCommittedCopy(state.characterId, item.slot, selectedCopy)
  gearChanged = true
  onApply(getInventoryCharacter())
}

export function unequipInventorySlot(slot: EquipmentSlot) {
  if (!state.open || slot === 'weapon') return
  const item = getUnequippedItem(slot)
  const committed = getCommittedLoadout()
  if (committed[slot] === item.id) return
  committed[slot] = item.id
  setCommittedLoadout(state.characterId, committed)
  setCommittedCopy(state.characterId, slot, undefined)
  state.selectedSlot = slot
  state.selectedItemId = item.id
  state.selectedUid = FREE_COPY + item.id
  gearChanged = true
  onApply(getInventoryCharacter())
}

export function equipSelectedItem() {
  equipInventoryEntry(state.selectedUid)
}

export function unequipSelectedSlot() {
  unequipInventorySlot(state.selectedSlot)
}
