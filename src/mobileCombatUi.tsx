import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { holdTouchCombatAction } from './combatControls'
import { uiViewport } from './uiScale'

type ButtonProps = {
  id: string
  actionText: string
  size: number
  right: number
  bottom: number
  primary?: boolean
  onDown: () => void
  onUp?: () => void
}

const face = Color4.create(0.035, 0.03, 0.07, 0.86)
const facePressed = Color4.create(0.18, 0.12, 0.28, 0.96)
const rim = Color4.create(0.55, 0.38, 0.82, 0.92)
const white = Color4.create(0.94, 0.92, 1, 1)
let pressed = ''

function CombatButton({ id, actionText, size, right, bottom, primary, onDown, onUp }: ButtonProps) {
  const down = pressed === id
  const release = () => {
    if (pressed === id) pressed = ''
    onUp?.()
  }
  return <UiEntity
    uiTransform={{
      positionType: 'absolute', position: { right, bottom }, width: size, height: size,
      borderRadius: size / 2, borderWidth: primary ? 3 : 2, borderColor: rim,
      flexDirection: 'column', alignItems: 'center', justifyContent: 'center', pointerFilter: 'block'
    }}
    uiBackground={{ color: down ? facePressed : face }}
    onMouseDown={() => { pressed = id; onDown() }}
    onMouseUp={release}
    onMouseLeave={release}>
    <Label value={actionText} color={white} font="sans-serif" fontSize={primary ? 28 : 20}
      textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }} />
  </UiEntity>
}

/** Mobile-only right-thumb controls: Light and Heavy. Guard and Dodge are PC only. Native mobile action buttons stay hidden. */
export function MobileCombatUi() {
  const viewport = uiViewport()
  if (!viewport.mobile) return null
  return <UiEntity uiTransform={{
    positionType: 'absolute', position: { right: Math.max(18, viewport.reserved.right), bottom: 18 },
    width: 232, height: 136, pointerFilter: 'none'
  }}>
    <CombatButton id="touch-light" actionText="LIGHT" size={112} right={0} bottom={0} primary
      onDown={() => holdTouchCombatAction('light')} onUp={() => holdTouchCombatAction(undefined)} />
    <CombatButton id="touch-heavy" actionText="HEAVY" size={80} right={132} bottom={44}
      onDown={() => holdTouchCombatAction('heavy')} onUp={() => holdTouchCombatAction(undefined)} />
  </UiEntity>
}
