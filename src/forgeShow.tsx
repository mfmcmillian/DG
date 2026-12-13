// The pit's 2D show: a screen-wide moment when a weapon gains a star, and a
// much bigger one when it turns Mythic. Played as the hero takes the result
// from over the fire (src/pitCinematic.ts), drawn over everything else by the
// UI root (src/characterPickerUi.tsx). Nothing here changes the hero: it is
// picture and sound only, and a click ends it early.

import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { engine } from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import { fxSound, FxSound } from './combatFx'
import { getEquipmentItemOrNull } from './equipmentCatalog'
import { t, tn } from './i18n'
import { TOME_COSTS } from './shared/gearBag'
import { MYTHIC_STEP, SPECIAL_INFO, SPECIAL_STEPS, specialsAt } from './shared/specials'
import { uiViewport } from './uiScale'
import { RARITIES } from './weapons'

const STAR = 'images/ui/forge-star.png'
const GLOW = 'images/ui/forge-glow.png'
const RAYS = 'images/ui/forge-rays.png'
const RING = 'images/ui/forge-ring.png'
const BACKDROP = 'images/ui/forge-mythic.jpg'
const BACKDROP_SIZE = { width: 1024, height: 576 }

/** The star show: when the new star starts down, when it lands, how long the whole thing runs, and when a click may end it. */
const STAR_FALL = 0.45
const STAR_LAND = 0.75
const STAR_SECONDS = 4.2
const STAR_SKIP = 1.2
/** The Mythic show: the first star, the gap between stars, the blast that names it, its length, and when a click may end it. */
const MYTHIC_FIRST_STAR = 1.4
const MYTHIC_STAR_GAP = 0.22
const MYTHIC_BLAST = 2.9
const MYTHIC_SECONDS = 7
const MYTHIC_SKIP = 3.8

type Beat = { at: number; sound: FxSound; volume: number }
const STAR_BEATS: Beat[] = [
  { at: 0, sound: 'rare', volume: 0.8 },
  { at: STAR_LAND, sound: 'slam', volume: 0.7 },
  { at: STAR_LAND + 0.02, sound: 'coin', volume: 0.8 },
  { at: 1.0, sound: 'level_up', volume: 0.9 }
]
const MYTHIC_BEATS: Beat[] = [
  { at: 0, sound: 'thunder', volume: 0.9 },
  { at: 0.05, sound: 'fire_flare', volume: 1 },
  { at: 0.6, sound: 'roar', volume: 0.7 },
  ...TOME_COSTS.map((_, i): Beat => ({ at: MYTHIC_FIRST_STAR + (i + 1) * MYTHIC_STAR_GAP, sound: 'bell', volume: 0.5 + i * 0.1 })),
  { at: MYTHIC_BLAST, sound: 'explosion', volume: 0.9 },
  { at: MYTHIC_BLAST + 0.02, sound: 'slam', volume: 1 },
  { at: MYTHIC_BLAST + 0.04, sound: 'legendary', volume: 1 },
  { at: MYTHIC_BLAST + 0.6, sound: 'reveal', volume: 1 },
  { at: MYTHIC_BLAST + 1.2, sound: 'victory', volume: 0.8 }
]

type Show = { id: string; stars: number; mythic: boolean; t: number; beat: number }
let show: Show | undefined
let ticking = false

/** Play the show for the weapon `id`: its `stars` as they now stand, or the Mythic one. */
export function playForgeShow(id: string, stars: number, mythic: boolean) {
  show = { id, stars, mythic, t: 0, beat: 0 }
  if (!ticking) {
    ticking = true
    engine.addSystem(update)
  }
}

export function isForgeShowOpen(): boolean {
  return !!show
}

function update(dt: number) {
  if (!show) return
  show.t += Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0
  const beats = show.mythic ? MYTHIC_BEATS : STAR_BEATS
  while (show.beat < beats.length && show.t >= beats[show.beat].at) {
    const beat = beats[show.beat++]
    fxSound(beat.sound, beat.volume)
  }
  if (show.t >= (show.mythic ? MYTHIC_SECONDS : STAR_SECONDS)) show = undefined
}

/** A click, once the big moment has been seen: straight to the fade. */
function skip() {
  if (!show) return
  const length = show.mythic ? MYTHIC_SECONDS : STAR_SECONDS
  const fade = show.mythic ? 0.6 : 0.4
  if (show.t >= (show.mythic ? MYTHIC_SKIP : STAR_SKIP) && show.t < length - fade) show.t = length - fade
}

function unit(x: number): number {
  return Math.max(0, Math.min(1, x))
}

function easeOut(x: number): number {
  const k = unit(x)
  return 1 - Math.pow(1 - k, 3)
}

/** Out past the mark and back: a pop. */
function pop(x: number): number {
  const k = unit(x)
  const c = 1.70158
  return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2)
}

function tint(color: { r: number; g: number; b: number }, alpha: number): Color4 {
  return Color4.create(color.r, color.g, color.b, unit(alpha))
}

const WHITE = { r: 1, g: 1, b: 1 }
const GOLD = { r: 1, g: 0.8, b: 0.3 }
const EMBER = { r: 1, g: 0.45, b: 0.16 }
const UNLIT = { r: 0.22, g: 0.22, b: 0.28 }

/** A picture centred on (x, y). */
function sprite(key: string, src: string, x: number, y: number, w: number, color: Color4, h = w) {
  return <UiEntity key={key} uiTransform={{ positionType: 'absolute', position: { left: x - w / 2, top: y - h / 2 }, width: w, height: h, pointerFilter: 'none' }}
    uiBackground={{ textureMode: 'stretch', texture: { src }, color }} />
}

/** A line of words centred on the screen at height y. */
function words(key: string, value: string, x: number, y: number, width: number, size: number, color: Color4, serif = false) {
  return <Label key={key} value={value} color={color} font={serif ? 'serif' : 'sans-serif'} fontSize={size} textAlign="middle-center" textWrap="nowrap"
    uiTransform={{ positionType: 'absolute', position: { left: x - width / 2, top: y - size }, width, height: size * 2, pointerFilter: 'none' }} />
}

/** A star dropping in from large, with the flash and the ring it lands in. `since` is the time since it started down; `fall` how long the drop takes. */
function fallingStar(key: string, x: number, y: number, size: number, since: number, fall: number, fade: number, flash: { r: number; g: number; b: number }) {
  if (since < 0) return []
  const k = easeOut(since / fall)
  const landed = unit((since - fall) / 0.45)
  const parts = [sprite(key, STAR, x, y, size * (1 + (1 - k) * 3.2), tint(WHITE, k * fade))]
  if (since >= fall && landed < 1) {
    parts.push(sprite(key + '-flash', GLOW, x, y, size * (1.5 + landed * 3), tint(flash, (1 - landed) * fade)))
    parts.push(sprite(key + '-ring', RING, x, y, size * (1 + landed * 6), tint(flash, (1 - landed) * 0.9 * fade)))
  }
  return parts
}

export function ForgeShowUi() {
  if (!show) return null
  const { width: W, height: H } = uiViewport()
  const u = Math.min(W / 1600, H / 900)
  const item = getEquipmentItemOrNull(show.id)
  const name = item ? t(item.name) : show.id
  // The special this very step unlocked (src/shared/specials.ts), named under the item.
  const at = show.mythic ? MYTHIC_STEP : show.stars
  const special = SPECIAL_STEPS.includes(at) ? specialsAt(!!item?.weapon, at).pop() : undefined
  const unlocked = special ? t('{special} unlocked: {about}', { special: t(SPECIAL_INFO[special].name), about: t(SPECIAL_INFO[special].about) }) : ''
  return show.mythic ? mythicShow(show, W, H, u, item?.icon, name, unlocked) : starShow(show, W, H, u, item?.icon, name, unlocked)
}

function starShow(s: Show, W: number, H: number, u: number, icon: string | undefined, name: string, unlocked: string) {
  const t0 = s.t
  const fade = unit(t0 / 0.2) * unit((STAR_SECONDS - t0) / 0.4)
  const cx = W / 2
  const cy = H / 2
  const lit = unit((t0 - STAR_LAND) / 0.3)
  const slot = 64 * u
  const step = slot + 14 * u
  const rowY = cy + 70 * u
  const stars: ReactEcs.JSX.Element[] = []
  for (let i = 0; i < TOME_COSTS.length; i++) {
    const x = cx + (i - (TOME_COSTS.length - 1) / 2) * step
    if (i < s.stars - 1) stars.push(sprite('star-' + i, STAR, x, rowY, slot, tint(WHITE, fade)))
    else if (i > s.stars - 1) stars.push(sprite('star-' + i, STAR, x, rowY, slot, tint(UNLIT, 0.5 * fade)))
    else {
      // The slot waits dark, then the new star comes down into it.
      if (t0 < STAR_LAND) stars.push(sprite('star-slot', STAR, x, rowY, slot, tint(UNLIT, 0.5 * fade)))
      stars.push(...fallingStar('star-new', x, rowY, slot, t0 - STAR_FALL, STAR_LAND - STAR_FALL, fade, GOLD))
    }
  }
  const said = unit((t0 - 0.95) / 0.25)
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width: W, height: H, pointerFilter: 'block' }}
    uiBackground={{ color: Color4.create(0, 0, 0, 0.8 * fade) }} onMouseDown={skip}>
    {sprite('rays', RAYS, cx, cy - 80 * u, (640 + 30 * Math.sin(t0 * 3)) * u, tint(GOLD, (0.18 + 0.32 * lit) * fade))}
    {sprite('glow', GLOW, cx, cy - 80 * u, 520 * u, tint(GOLD, 0.45 * fade))}
    {icon && sprite('icon', icon, cx, cy - 80 * u, 190 * u * pop(t0 / 0.35) * (1 + 0.08 * (1 - unit((t0 - STAR_LAND) / 0.3)) * (t0 >= STAR_LAND ? 1 : 0)), tint(WHITE, fade))}
    {stars}
    {t0 >= 0.95 && words('said', tn(s.stars, '1 star', '{n} stars').toUpperCase(), cx, cy + 160 * u, W, (56 + (1 - easeOut(said)) * 30) * u, tint(GOLD, said * fade), true)}
    {t0 >= 1.15 && words('name', name, cx, cy + 222 * u, W, 26 * u, tint(WHITE, unit((t0 - 1.15) / 0.3) * fade))}
    {unlocked && t0 >= 1.4 && words('unlocked', unlocked, cx, cy + 272 * u, W, 24 * u, tint(GOLD, unit((t0 - 1.4) / 0.3) * fade))}
  </UiEntity>
}

function mythicShow(s: Show, W: number, H: number, u: number, icon: string | undefined, name: string, unlocked: string) {
  const t0 = s.t
  const mythic = RARITIES.mythic.color
  const fade = unit((MYTHIC_SECONDS - t0) / 0.6)
  const since = t0 - MYTHIC_BLAST
  // The screen shakes as it opens and again, harder, at the blast.
  const amp = (12 * Math.max(0, 1 - t0 / 0.4) + (since >= 0 ? 24 * Math.max(0, 1 - since / 0.7) : 0)) * u
  const cx = W / 2 + Math.sin(t0 * 83) * amp
  const cy = H / 2 + Math.cos(t0 * 97) * amp
  const iconY = cy - 90 * u
  // The picture covers the screen and creeps in the whole time.
  const cover = Math.max(W / BACKDROP_SIZE.width, H / BACKDROP_SIZE.height) * (1.04 + 0.1 * (t0 / MYTHIC_SECONDS))
  const blast = since >= 0 ? Math.max(0, 1 - since / 0.5) : 0
  const flash = Math.max(Math.max(0, 1 - t0 / 0.45), blast * 0.9)
  const slot = 60 * u
  const step = slot + 14 * u
  const rowY = cy + 85 * u
  const stars: ReactEcs.JSX.Element[] = []
  for (let i = 0; i < TOME_COSTS.length; i++) {
    const x = cx + (i - (TOME_COSTS.length - 1) / 2) * step
    stars.push(...fallingStar('star-' + i, x, rowY, slot * (1 + 0.25 * blast), t0 - MYTHIC_FIRST_STAR - i * MYTHIC_STAR_GAP, MYTHIC_STAR_GAP, fade, EMBER))
  }
  const rings: ReactEcs.JSX.Element[] = []
  for (let i = 0; i < 3; i++) {
    const k = (since - i * 0.25) / 0.9
    if (k >= 0 && k < 1) rings.push(sprite('ring-' + i, RING, cx, iconY, (220 + k * 1900) * u, tint(i === 1 ? WHITE : mythic, (1 - k) * 0.9 * fade)))
  }
  const said = unit(since / 0.35)
  const size = (124 + (1 - easeOut(said)) * 170) * u
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width: W, height: H, pointerFilter: 'block' }}
    uiBackground={{ color: Color4.create(0, 0, 0, 0.92 * fade) }} onMouseDown={skip}>
    {sprite('backdrop', BACKDROP, cx, cy, BACKDROP_SIZE.width * cover, tint(WHITE, unit(t0 / 0.5) * fade), BACKDROP_SIZE.height * cover)}
    {sprite('rays-far', RAYS, cx, iconY, (1250 - 70 * Math.sin(t0 * 1.9)) * u * easeOut(t0 / 0.8), tint(mythic, 0.4 * fade))}
    {sprite('rays', RAYS, cx, iconY, (900 + 60 * Math.sin(t0 * 2.6)) * u * easeOut(t0 / 0.8), tint(GOLD, (0.5 + 0.3 * blast) * fade))}
    {sprite('glow', GLOW, cx, iconY, (700 + 300 * blast) * u, tint(EMBER, 0.6 * fade))}
    {rings}
    {icon && t0 >= 0.5 && sprite('icon', icon, cx, iconY, 250 * u * pop((t0 - 0.5) / 0.7) * (1 + 0.14 * blast), tint(WHITE, fade))}
    {stars}
    {since >= 0 && words('said-shadow', t('MYTHIC'), cx + 5 * u, cy + 205 * u + 5 * u, W, size, Color4.create(0, 0, 0, 0.7 * said * fade), true)}
    {since >= 0 && words('said', t('MYTHIC'), cx, cy + 205 * u, W, size, tint(mythic, said * fade), true)}
    {since >= 0.6 && words('name', t('{name} is now Mythic.', { name }), cx, cy + 305 * u, W, 30 * u, tint(WHITE, unit((since - 0.6) / 0.4) * fade))}
    {unlocked && since >= 1 && words('unlocked', unlocked, cx, cy + 350 * u, W, 26 * u, tint(GOLD, unit((since - 1) / 0.4) * fade))}
    {flash > 0 && <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width: W, height: H, pointerFilter: 'none' }}
      uiBackground={{ color: Color4.create(1, 0.96, 0.88, flash * fade) }} />}
  </UiEntity>
}
