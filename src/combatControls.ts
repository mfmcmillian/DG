import { targeting, cancelGroundTarget, setTargetInputKeyboard } from './skillTargeting'
import { engine, InputAction, inputSystem, PointerEventType, PointerLock } from '@dcl/sdk/ecs'

export type CombatControlAction = 'light' | 'heavy' | 'jump' | 'skill'

/** Keys 1–4: the skill bar. */
const SKILL_KEYS = [InputAction.IA_ACTION_3, InputAction.IA_ACTION_4, InputAction.IA_ACTION_5, InputAction.IA_ACTION_6] as const

/** A skill slot tapped on the HUD bar (the phone's pad has no 1-4); cast on the next read, as the key would. */
let tappedSlot: number | undefined
let hudPointerBlockedUntil = 0
export function tapSkillSlot(slot: number) {
  setTargetInputKeyboard(false)
  tappedSlot = slot
  // Scene-wide pointer input also sees this click. Keep click-to-move from
  // treating the skill press as a point on the floor behind the HUD.
  hudPointerBlockedUntil = Date.now() + 250
}

/** A click on a panel over the dungeon is also a pointer press to the scene; it must not double as a click on the floor behind it. */
export function consumeWorldPointer() {
  hudPointerBlockedUntil = Date.now() + 250
}

export function hudConsumedWorldPointer(): boolean {
  return Date.now() < hudPointerBlockedUntil
}
let tappedAction: 'light' | 'heavy' | undefined
let heldTouchAction: 'light' | 'heavy' | undefined
let touchGuardHeld = false
let touchDodgeTapped = false

/** World pointer interactions use the same buffered combat path as E/F. */
export function tapCombatAction(action: 'light' | 'heavy') {
  tappedAction = action
}

/** A touch on a combat button is also a pointer press to the explorer; it must not double as a tap on the world. */
function touchConsumesPointer() {
  hudPointerBlockedUntil = Date.now() + 250
}

/** Mobile HUD: hold an attack button to keep chaining it, as holding E/F does. */
export function holdTouchCombatAction(action: 'light' | 'heavy' | undefined) {
  heldTouchAction = action
  touchConsumesPointer()
}

/** Mobile HUD: Guard is held rather than toggled. */
export function holdTouchGuard(held: boolean) {
  touchGuardHeld = held
  touchConsumesPointer()
}

/** Mobile HUD: one tap requests one dodge. */
export function tapTouchDodge() {
  touchDodgeTapped = true
  touchConsumesPointer()
}

/** Menus and mode changes must never leave a held touch action stuck down. */
export function releaseTouchCombatControls() {
  heldTouchAction = undefined
  touchGuardHeld = false
  touchDodgeTapped = false
}

export type CombatControls = {
  armed: boolean
  delay: number
  pointerArmed: boolean
  pointerDelay: number
  previousPointerLock: boolean
}

export function createCombatControls(): CombatControls {
  const controls: CombatControls = {
    armed: false, delay: 0, pointerArmed: false, pointerDelay: 0, previousPointerLock: false
  }
  resetCombatControls(controls)
  return controls
}

export function resetCombatControls(controls: CombatControls, delay = 0.2) {
  cancelGroundTarget()
  releaseTouchCombatControls()
  controls.armed = false
  controls.delay = delay
  controls.pointerArmed = false
  controls.pointerDelay = 0.18
  controls.previousPointerLock = false
}

export function readCombatControls(controls: CombatControls, dt: number): {
  acceptsKeys: boolean
  jumpPressed: boolean
  /** Space held: raise the guard (dungeon). */
  blockHeld: boolean
  /** IA_WALK tapped (Ctrl in the Unity Explorer): dodge roll (dungeon). */
  dodgePressed: boolean
  action?: CombatControlAction
  /** With action 'skill': which slot (0..3) was tapped. */
  slot?: number
} {
  const locked = PointerLock.getOrNull(engine.CameraEntity)?.isPointerLocked ?? false
  if (locked !== controls.previousPointerLock) {
    controls.pointerArmed = false
    controls.pointerDelay = 0.18
    controls.previousPointerLock = locked
  }
  controls.delay = Math.max(0, controls.delay - dt)
  if (!controls.armed && controls.delay === 0 && keyboardActionButtonsReleased()) controls.armed = true
  controls.pointerDelay = Math.max(0, controls.pointerDelay - dt)
  if (locked && controls.pointerDelay === 0 && !inputSystem.isPressed(InputAction.IA_POINTER)) controls.pointerArmed = true
  if (!locked) controls.pointerArmed = false

  // Explorer disables its Player input map when chat or menus have focus.
  // Mouse capture must not gate keyboard movement or E/F/Space.
  const acceptsKeys = controls.armed
  // The native controller can jump while scene attack controls are rearming.
  const jumpPressed = inputSystem.isTriggered(InputAction.IA_JUMP, PointerEventType.PET_DOWN)
  const blockHeld = acceptsKeys && (inputSystem.isPressed(InputAction.IA_JUMP) || touchGuardHeld)
  const dodgePressed = acceptsKeys && (inputSystem.isTriggered(InputAction.IA_WALK, PointerEventType.PET_DOWN) || touchDodgeTapped)
  touchDodgeTapped = false
  if (!acceptsKeys) {
    tappedSlot = undefined
    tappedAction = undefined
    return { acceptsKeys, jumpPressed, blockHeld, dodgePressed }
  }
  if (jumpPressed) return { acceptsKeys, jumpPressed, blockHeld, dodgePressed, action: 'jump' }
  // A skill key is a tap, never a hold: one press, one cast.
  for (let slot = 0; slot < SKILL_KEYS.length; slot++) {
    if (inputSystem.isTriggered(SKILL_KEYS[slot], PointerEventType.PET_DOWN)){setTargetInputKeyboard(true);return { acceptsKeys, jumpPressed, blockHeld, dodgePressed, action: 'skill', slot }}
  }
  if (tappedSlot !== undefined) {
    const slot = tappedSlot
    tappedSlot = undefined
    return { acceptsKeys, jumpPressed, blockHeld, dodgePressed, action: 'skill', slot }
  }
  if(targeting){
    if(inputSystem.isTriggered(InputAction.IA_SECONDARY,PointerEventType.PET_DOWN))cancelGroundTarget()
    return {acceptsKeys,jumpPressed,blockHeld:false,dodgePressed}
  }
  if (tappedAction !== undefined) {
    const action = tappedAction
    tappedAction = undefined
    return { acceptsKeys, jumpPressed, blockHeld, dodgePressed, action }
  }
  if (heldTouchAction) return { acceptsKeys, jumpPressed, blockHeld, dodgePressed, action: heldTouchAction }
  // The pointer button attacks only when it is not a finger on the touch pad:
  // a held GUARD or a fresh touch on any pad button is not a swing.
  const pointerAttacks = locked && controls.pointerArmed && !touchGuardHeld && !hudConsumedWorldPointer()
  // Holding an attack key keeps requesting the attack; the fighter only accepts
  // it once the current swing and its recovery are over, so a held key chains
  // strikes back to back. A fresh press still wins over a key that was held.
  if (inputSystem.isTriggered(InputAction.IA_SECONDARY, PointerEventType.PET_DOWN)) return { acceptsKeys, jumpPressed, blockHeld, dodgePressed, action: 'heavy' }
  if (
    inputSystem.isTriggered(InputAction.IA_PRIMARY, PointerEventType.PET_DOWN) ||
    (pointerAttacks && inputSystem.isTriggered(InputAction.IA_POINTER, PointerEventType.PET_DOWN))
  ) return { acceptsKeys, jumpPressed, blockHeld, dodgePressed, action: 'light' }
  if (inputSystem.isPressed(InputAction.IA_SECONDARY)) return { acceptsKeys, jumpPressed, blockHeld, dodgePressed, action: 'heavy' }
  if (
    inputSystem.isPressed(InputAction.IA_PRIMARY) ||
    (pointerAttacks && inputSystem.isPressed(InputAction.IA_POINTER))
  ) return { acceptsKeys, jumpPressed, blockHeld, dodgePressed, action: 'light' }
  return { acceptsKeys, jumpPressed, blockHeld, dodgePressed }
}

export function actionButtonsReleased() {
  return !inputSystem.isPressed(InputAction.IA_POINTER) && keyboardActionButtonsReleased()
}

function keyboardActionButtonsReleased() {
  return !inputSystem.isPressed(InputAction.IA_PRIMARY) &&
    !inputSystem.isPressed(InputAction.IA_SECONDARY) &&
    !inputSystem.isPressed(InputAction.IA_JUMP)
}
