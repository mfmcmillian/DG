import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { isMobile } from '@dcl/sdk/platform'
import { kitSliced, UI_KIT } from './uiKit'
import { markupOverTapsOk } from './explorerAgent'
import { fxSound } from './combatFx'
import { t, tn } from './i18n'
import { starsOf } from './shared/gearBag'

/** A button caption in bold, except on clients whose rich text would swallow the tap (see clientInfo). */
export function boldCaption(text: string): string {
  return markupOverTapsOk() ? `<b>${text}</b>` : text
}

export const menuColors = {
  white: Color4.create(0.96, 0.955, 0.91, 1),
  muted: Color4.create(0.64, 0.70, 0.77, 1),
  gold: Color4.create(0.78, 0.65, 0.40, 1),
  goldHover: Color4.create(0.89, 0.78, 0.53, 1),
  cyan: Color4.create(0.40, 0.84, 0.83, 1),
  green: Color4.create(0.36, 0.72, 0.40, 1),
  greenHover: Color4.create(0.48, 0.82, 0.50, 1),
  selectedGreen: Color4.create(0.07, 0.16, 0.09, 0.95),
  ink: Color4.create(0.025, 0.045, 0.07, 1),
  panel: Color4.create(0.025, 0.045, 0.07, 0.94),
  card: Color4.create(0.075, 0.105, 0.14, 0.90),
  selectedCard: Color4.create(0.07, 0.18, 0.21, 0.95),
  selectedGold: Color4.create(0.16, 0.12, 0.06, 0.96),
  line: Color4.create(0.32, 0.39, 0.44, 0.50),
  goldLine: Color4.create(0.78, 0.65, 0.40, 0.85),
  coral: Color4.create(1, 0.60, 0.50, 1)
}

export type MenuActionProps = {
  key?: string
  id: string
  text: string
  onClick: () => void
  width: number
  height?: number
  scale: number
  active?: boolean
  primary?: boolean
  disabled?: boolean
  fontSize?: number
  /** Active highlight. Gold matches the hall banners; cyan is the inventory accent; green points somewhere aside. */
  accent?: 'gold' | 'cyan' | 'green'
  /** A price: the coin and the amount drawn after the caption. */
  coins?: number
}

let hoveredAction = ''

export const COIN_ICON = 'images/hud/coin.png'

/** Rough width of `text` at `px`, for laying out a caption beside an icon. */
function captionWidth(text: string, px: number): number {
  let n = 0
  for (const ch of text) n += ch.charCodeAt(0) > 0x2e7f ? 2 : 1
  return n * px * 0.56 + 4
}

/**
 * A coin amount: the coin from the loot pile, then the number. `width` is the
 * box it right- or left-aligns in; left out, it hugs its content.
 */
const STAR_ICON = 'images/gravewatch/star.png'

/** A copy's standing in words: its level, or its stars once tomes have taken it past the coin levels. */
export function levelLabel(level: number): string {
  const stars = starsOf(level)
  return stars ? tn(stars, '1 star', '{n} stars') : t('Lv {n}', { n: level })
}

/** A row of `n` stars, each `size` across. */
export function Stars({ n, size, scale: s, color }: { n: number; size: number; scale: number; color?: Color4 }) {
  return <UiEntity uiTransform={{ height: size * s, flexDirection: 'row', flexShrink: 0, pointerFilter: 'none' }}>
    {Array.from({ length: n }, (_, i) => <UiEntity key={'star-' + i} uiTransform={{ width: size * s, height: size * s, flexShrink: 0, pointerFilter: 'none' }}
      uiBackground={{ textureMode: 'stretch', texture: { src: STAR_ICON }, color }} />)}
  </UiEntity>
}

export function CoinAmount({ value, scale: s, fontSize = 14, color = menuColors.gold, align = 'right', width, height, font }: {
  value: number | string; scale: number; fontSize?: number; color?: Color4; align?: 'left' | 'right'
  width?: number; height?: number; font?: 'sans-serif' | 'serif' | 'monospace'
}) {
  const text = `${value}`
  const icon = fontSize * 1.15
  const h = (height ?? fontSize * 1.6) * s
  return <UiEntity uiTransform={{ width: width !== undefined ? width * s : undefined, height: h, flexDirection: 'row', alignItems: 'center',
    justifyContent: align === 'right' ? 'flex-end' : 'flex-start', flexShrink: 0, pointerFilter: 'none' }}>
    <UiEntity uiTransform={{ width: icon * s, height: icon * s, margin: { right: fontSize * 0.3 * s }, flexShrink: 0, pointerFilter: 'none' }}
      uiBackground={{ textureMode: 'stretch', texture: { src: COIN_ICON } }} />
    <Label value={text} color={color} font={font} fontSize={fontSize * s} textAlign="middle-left" textWrap="nowrap"
      uiTransform={{ width: captionWidth(text, fontSize) * s, height: '100%', flexShrink: 0, pointerFilter: 'none' }} />
  </UiEntity>
}

/** The × (or Back) in a sheet's corner: 36 on PC, twice that on a touch screen so a thumb finds it. */
export function sheetCloseSize(): number {
  return isMobile() ? 72 : 36
}

export function SheetClose({ id, text = '×', onClick, scale }: { id: string; text?: string; onClick: () => void; scale: number }) {
  const size = sheetCloseSize()
  const cross = text.length === 1
  return <MenuAction id={id} text={text} onClick={onClick} width={cross ? size : size * 2.5} height={size} scale={scale}
    fontSize={cross ? size * 0.6 : size * 0.4} accent="gold" />
}

/** Shared menu control styling and interaction; scene actions stay with each menu. */
export function MenuAction({ id, text, onClick, width, height = 42, scale: s,
  active, primary, disabled, fontSize = 16, accent = 'cyan', coins }: MenuActionProps) {
  const hover = hoveredAction === id && !disabled
  const { white, muted, gold, goldHover, cyan, green, greenHover, ink, panel, card, selectedCard, selectedGold, selectedGreen, line } = menuColors
  const mark = accent === 'gold' ? gold : accent === 'green' ? green : cyan
  const fill = accent === 'gold' ? selectedGold : accent === 'green' ? selectedGreen : selectedCard
  const lit = accent === 'green' ? (hover ? greenHover : green) : (hover ? goldHover : gold)
  const color = primary ? ink : active ? mark : hover ? white : muted
  return <UiEntity key={id}
    uiTransform={{ width: width * s, minWidth: width * s, height: height * s, flexShrink: 0,
      borderRadius: 4 * s, borderWidth: s, borderColor: primary ? mark : active ? mark : hover ? mark : line,
      alignItems: 'center', justifyContent: 'center', flexDirection: 'row', opacity: disabled ? 0.42 : 1,
      pointerFilter: disabled ? 'none' : 'block' }}
    uiBackground={{ color: primary ? lit : active ? fill : hover ? card : panel }}
    onMouseEnter={disabled ? undefined : () => { hoveredAction = id }}
    onMouseLeave={() => { if (hoveredAction === id) hoveredAction = '' }}
    onMouseDown={disabled ? undefined : () => { fxSound(/close|cancel|back|leave/.test(id) ? 'cancel' : 'click', 0.5); onClick() }}>
    {coins === undefined
      ? <Label value={primary ? boldCaption(text) : text} color={color}
        fontSize={fontSize * s} textWrap="nowrap"
        uiTransform={{ width: '100%', height: '100%', flexShrink: 0, pointerFilter: 'none' }} />
      : <UiEntity uiTransform={{ height: '100%', flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
        <Label value={primary ? boldCaption(text) : text} color={color} fontSize={fontSize * s} textAlign="middle-left" textWrap="nowrap"
          uiTransform={{ width: captionWidth(text, fontSize) * s, height: '100%', margin: { right: fontSize * 0.5 * s }, flexShrink: 0, pointerFilter: 'none' }} />
        <CoinAmount value={coins} scale={s} fontSize={fontSize} color={primary ? ink : gold} align="left" height={height} />
      </UiEntity>}
  </UiEntity>
}

/**
 * Ornate Synty menu button: the gold-framed hex, nine-sliced so its arrow ends
 * keep their shape at any width. `primary` lights the fill gold; otherwise the
 * fill is dark and lights up on hover.
 */
export function KitButton({ id, text, onClick, width, height = 64, scale: s,
  disabled, fontSize = 20, primary }: {
  id: string; text: string; onClick: () => void; width: number; height?: number
  scale: number; disabled?: boolean; fontSize?: number; primary?: boolean
}) {
  const hover = hoveredAction === id && !disabled
  const { white, ink } = menuColors
  const lit = primary || hover
  const fillColor = primary
    ? (hover ? Color4.create(1, 0.96, 0.8, 1) : Color4.create(0.96, 0.84, 0.55, 1))
    : (hover ? Color4.create(1, 0.94, 0.72, 1) : Color4.create(0.2, 0.18, 0.15, 0.94))
  return <UiEntity key={id}
    uiTransform={{ width: width * s, minWidth: width * s, height: height * s, flexShrink: 0,
      alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.45 : 1,
      pointerFilter: disabled ? 'none' : 'block' }}
    onMouseEnter={disabled ? undefined : () => { hoveredAction = id }}
    onMouseLeave={() => { if (hoveredAction === id) hoveredAction = '' }}
    onMouseDown={disabled ? undefined : () => { fxSound(/close|cancel|back|leave/.test(id) ? 'cancel' : 'click', 0.5); onClick() }}>
    <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width: '100%', height: '100%', pointerFilter: 'none' }}
      uiBackground={{ ...kitSliced(UI_KIT.btnGoldFill), color: fillColor }} />
    <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width: '100%', height: '100%', pointerFilter: 'none' }}
      uiBackground={kitSliced(UI_KIT.btnGoldFrame)} />
    <Label value={boldCaption(text)} color={lit ? ink : white} fontSize={fontSize * s} textWrap="nowrap"
      uiTransform={{ width: '76%', height: '100%', flexShrink: 0, pointerFilter: 'none' }} />
  </UiEntity>
}
