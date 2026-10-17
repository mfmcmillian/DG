// The Rising's dressing on the client, Chapter II: the sky falls to dead of
// night while a hero stands in the arena; the Gargoyle's landing shakes the
// yard; his stone skin heats through three phases as he is worn down (a green
// glow through the body's own texture, so the cracks and seams read); each
// raise erupts out of the ritual circle. Nothing here touches the sim: it reads
// what dungeonEnemies already knows and draws more of it.

import { engine, Entity, GltfContainer, GltfNodeModifiers, Material, MaterialTransparencyMode, SkyboxTime } from '@dcl/sdk/ecs'
import { Color3, Color4, Vector3 } from '@dcl/sdk/math'
import { fxGlitter, fxMagicBurst, fxSlam, fxSound } from './combatFx'
import { getEquipmentEntities } from './equipmentAvatar'
import { myPhase } from './party'
import { hitStopPlayer } from './playerCharacter'
import { RISING_PARTY } from './shared/levels'

/** Dead of night, in the skybox's seconds (0 = midnight, 36000 = noon). */
const RISING_SKY_TIME = 3600
const GREEN = Color4.create(0.3, 1, 0.5, 1)
const EMBER = Color4.create(0.5, 1, 0.45, 1)
/** The Dark Fantasy pack's atlas: the Gargoyle's own texture, reused as the glow mask. */
const DK_ATLAS = 'models/enemies/crypt/atlas-dk-1024.png'
/** Emissive strength per stone phase: cold stone, heating, about to split. */
const STONE_GLOW = [0.25, 1.1, 2.4]
const STONE_TINT = [Color3.create(0.2, 0.6, 0.3), Color3.create(0.25, 0.9, 0.4), Color3.create(0.4, 1, 0.45)]

let skyDark = false
let initialized = false

export function initializeRisingFx() {
  if (initialized) return
  initialized = true
  engine.addSystem(tickSky)
}

/** In the arena the night is total; back in the hall the world's own clock returns. */
function tickSky() {
  const inArena = myPhase() === RISING_PARTY
  if (inArena === skyDark) return
  skyDark = inArena
  if (inArena) SkyboxTime.createOrReplace(engine.RootEntity, { fixedTime: RISING_SKY_TIME })
  else if (SkyboxTime.has(engine.RootEntity)) SkyboxTime.deleteFrom(engine.RootEntity)
}

/** Which third of his health the raid boss is in: 0 whole, 1 cracking, 2 burning. */
export function stonePhaseOf(health: number, maxHealth: number): number {
  const share = maxHealth > 0 ? health / maxHealth : 1
  return share > 2 / 3 ? 0 : share > 1 / 3 ? 1 : 2
}

/** The body's parts take the glow for `phase`; the first call also proves the override on the still-cold stone. */
export function setStoneSkin(body: Entity, phase: number) {
  const glow = STONE_GLOW[Math.min(phase, STONE_GLOW.length - 1)]
  const tint = STONE_TINT[Math.min(phase, STONE_TINT.length - 1)]
  for (const part of getEquipmentEntities(body)) {
    // The body only: the hammer in his hand is a native weapon with its own texture.
    const src = GltfContainer.getOrNull(part)?.src ?? ''
    if (!src.includes('/enemies/')) continue
    GltfNodeModifiers.createOrReplace(part, {
      modifiers: [{
        path: '',
        material: {
          material: {
            $case: 'pbr',
            pbr: {
              texture: Material.Texture.Common({ src: DK_ATLAS }),
              emissiveTexture: Material.Texture.Common({ src: DK_ATLAS }),
              emissiveColor: tint,
              emissiveIntensity: glow,
              metallic: 0,
              roughness: 0.85,
              transparencyMode: MaterialTransparencyMode.MTM_OPAQUE
            }
          }
        }
      }]
    })
  }
}

/** The stone splits a little further: dust off the body, green fire out of the seams, a crack of stone. */
export function stonePhaseFx(at: Vector3, scale: number, phase: number) {
  const chest = Vector3.create(at.x, at.y + 1.1 * scale, at.z)
  fxSlam(at, 1.2 * scale)
  fxMagicBurst(chest, GREEN, 0.9 * scale * (phase === 2 ? 1.4 : 1))
  for (let n = 0; n < 6 + phase * 4; n++) {
    const a = Math.random() * Math.PI * 2
    const r = (0.3 + Math.random() * 0.7) * scale
    fxGlitter(Vector3.create(at.x + Math.sin(a) * r, at.y + (0.4 + Math.random() * 1.6) * scale, at.z + Math.cos(a) * r), EMBER)
  }
  fxSound('thunk_wood', 1)
  fxSound('fire_flare', phase === 2 ? 1 : 0.7)
}

/** The statue lands on the sigil: the floor jumps, a ring of grave-fire, every hero feels it. */
export function raidBossWakeFx(at: Vector3, scale: number) {
  fxSlam(at, 1.6 * scale)
  fxMagicBurst(Vector3.create(at.x, at.y + 0.6, at.z), GREEN, 2.2)
  fireRing(at, 2.2 * scale, 12)
  fxSound('slam', 1)
  fxSound('roar', 0.8)
  hitStopPlayer(0.18)
}

/** A raise: the circle erupts, not just glows. */
export function raidRaiseFx(at: Vector3) {
  fxSlam(at, 2.4)
  fireRing(at, 3, 8)
  fireRing(at, 1.6, 6)
}

function fireRing(at: Vector3, radius: number, count: number) {
  for (let n = 0; n < count; n++) {
    const a = (n / count) * Math.PI * 2 + Math.random() * 0.3
    const p = Vector3.create(at.x + Math.sin(a) * radius, at.y + 0.25, at.z + Math.cos(a) * radius)
    fxMagicBurst(p, GREEN, 0.7)
    fxGlitter(p, EMBER)
  }
}
