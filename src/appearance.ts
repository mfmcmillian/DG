import { Color4 } from '@dcl/sdk/math'
import { SKIN_TONED_ARMOR } from './equipmentCatalog'

export type BodyType = 'male' | 'female'
export type CharacterAppearance = {
  bodyType: BodyType
  hairStyle: string
  hairColor: string
  skinTone: string
}

export const BODY_TYPES: Array<{ id: BodyType; name: string }> = [
  { id: 'male', name: 'Male' }, { id: 'female', name: 'Female' }
]
export const HAIR_STYLES = [
  { id: 'short', name: 'Short' }, { id: 'tied', name: 'Tied back' },
  { id: 'long', name: 'Long' }, { id: 'none', name: 'Bald' }
]
export const HAIR_COLORS = [
  { id: 'black', name: 'Black', color: '#25202b' },
  { id: 'brown', name: 'Brown', color: '#6b3c28' },
  { id: 'blonde', name: 'Blonde', color: '#e4bd6b' },
  { id: 'auburn', name: 'Auburn', color: '#a6432d' },
  { id: 'silver', name: 'Silver', color: '#cdd4e3' },
  { id: 'violet', name: 'Violet', color: '#8865bb' }
]
export const SKIN_TONES = [
  { id: 'light', name: 'Light', color: '#eac3a5' },
  { id: 'warm', name: 'Warm', color: '#cf946d' },
  { id: 'tan', name: 'Tan', color: '#a96b4d' },
  { id: 'deep', name: 'Deep', color: '#654334' }
]

const DEFAULT_APPEARANCE: CharacterAppearance = {
  bodyType: 'male', hairStyle: 'short', hairColor: 'brown', skinTone: 'warm'
}
const appearances = new Map<string, CharacterAppearance>()

export function normalizeAppearance(value: Partial<CharacterAppearance>): CharacterAppearance {
  return {
    bodyType: BODY_TYPES.find((entry) => entry.id === value.bodyType)?.id ?? DEFAULT_APPEARANCE.bodyType,
    hairStyle: HAIR_STYLES.find((entry) => entry.id === value.hairStyle)?.id ?? DEFAULT_APPEARANCE.hairStyle,
    hairColor: HAIR_COLORS.find((entry) => entry.id === value.hairColor)?.id ?? DEFAULT_APPEARANCE.hairColor,
    skinTone: SKIN_TONES.find((entry) => entry.id === value.skinTone)?.id ?? DEFAULT_APPEARANCE.skinTone
  }
}

export function getCommittedAppearance(characterId: string): CharacterAppearance {
  return { ...(appearances.get(characterId) ?? DEFAULT_APPEARANCE) }
}

export function setCommittedAppearance(characterId: string, appearance: CharacterAppearance) {
  appearances.set(characterId, normalizeAppearance(appearance))
}

/**
 * Skin-bearing pieces ship as one file, the skin on its own "Skin" node that
 * is retinted at load (src/equipmentAvatar.ts, src/skinNodes.json). The tone
 * rides on the path after a '#', so the part cache keeps one entry per tone.
 */
function tonedPath(file: string, tone: string): string {
  return `${file}#${tone}`
}

/** The file a part path names, and the skin tone to tint it with when it carries one. */
export function splitTonedPath(path: string): { file: string; tone?: string } {
  const at = path.indexOf('#')
  return at < 0 ? { file: path } : { file: path.slice(0, at), tone: path.slice(at + 1) }
}

/** The skin colour for a tone, as the material override uses it. */
export function skinTint(tone: string): Color4 {
  const hex = SKIN_TONES.find((entry) => entry.id === tone)?.color ?? SKIN_TONES[1].color
  return Color4.fromHexString(hex)
}

export function appearancePart(appearance: CharacterAppearance, part: 'core' | 'chest' | 'hands' | 'legs' | 'boots'): string {
  return tonedPath(`models/roaming/customization/${appearance.bodyType}/${part}.glb`, appearance.skinTone)
}

export function appearanceHair(appearance: CharacterAppearance, showHair: boolean): string {
  // The bald variant retains the brows, so hair color still applies under a helmet.
  return `models/customization/${appearance.bodyType}/hair/${showHair ? appearance.hairStyle : 'none'}-${appearance.hairColor}.glb`
}

/** Starter pieces with exposed skin, built before the outfit catalog listed skin variants. */
const STARTER_SKIN_ARMOR = new Set(['scout-chest', 'scout-hands', 'striker-hands'])

export function appearanceArmor(appearance: CharacterAppearance, itemId: string): string | undefined {
  // Armor pieces that contain exposed skin as well as fabric/metal: one file, skin retinted to the hero's tone.
  if (STARTER_SKIN_ARMOR.has(itemId) || SKIN_TONED_ARMOR.has(itemId)) {
    return tonedPath(`models/roaming/customization/armor/${itemId}.glb`, appearance.skinTone)
  }
  return undefined
}
