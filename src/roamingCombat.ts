import { armGroundTarget, needsGroundTarget, hasGroundTarget, cancelGroundTarget } from './skillTargeting'
import { pvpActive } from './pvp'
import { Entity } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import {
  advanceAttack, attackRecovery, canStartAttack, COMBO_WINDOW, createSwing, HeroAttackMotion, isMeleeSwing,
  INPUT_BUFFER, isHeavyMotion, MAX_COMBAT_HEALTH, STAMINA, Swing
} from './combatActions'
import { COMBAT_CLIPS, EquipmentMotion, JumpMotion, NATIVE_JUMP_CLIPS } from './combatAnimations'
import { CombatControlAction, createCombatControls, readCombatControls, resetCombatControls } from './combatControls'
import { getEquipmentJumpMotion, setEquipmentMotion } from './equipmentAvatar'
import { HERO_CLASSES, heroClassOf, HeroClassDefinition } from './heroClasses'
import { skillById, SkillDef } from './shared/skills'

/** Stamina the hero's level adds to the bar (src/heroXp.ts keeps it current). */
let staminaBonus = 0
/** Stamina the hero's boots add (src/playerCharacter.ts keeps it current with what is worn). */
let gearStamina = 0

let levelHealth = 0
let gearHealth = 0
/** Activity-specific local health ceiling (PvP); undefined uses progression and armor. */
let healthOverride: number | undefined

/** The local hero's combat, so a bar that grows (new armor, a level) fills by the difference the moment it does. */
let local: RoamingCombat | undefined

export function trackLocalCombat(combat: RoamingCombat) {
  local = combat
}

/** Run a change to the bars' size. A bigger bar fills by the difference so a full hero stays full; a smaller one only clamps. */
function resize(change: () => void) {
  const healthBefore = maxHealth()
  const staminaBefore = maxStamina()
  change()
  if (!local) return
  if (local.health > 0) local.health = Math.min(maxHealth(), local.health + Math.max(0, maxHealth() - healthBefore))
  local.stamina = Math.min(maxStamina(), local.stamina + Math.max(0, maxStamina() - staminaBefore))
}

export function setStaminaBonus(amount: number) {
  resize(() => { staminaBonus = Math.max(0, Math.round(amount)) })
}

/** Health the hero's level adds (src/heroXp.ts keeps it current). */
export function setHealthBonus(amount: number) {
  resize(() => { levelHealth = Math.max(0, Math.round(amount)) })
}

/** Health the armor on the body adds (src/playerCharacter.ts sets it with the loadout). */
export function setGearHealth(amount: number) {
  resize(() => { gearHealth = Math.max(0, Math.round(amount)) })
}

export function setHealthOverride(amount: number | undefined) {
  resize(() => { healthOverride = amount === undefined ? undefined : Math.max(1, Math.round(amount)) })
}

/** The local hero's health bar: the base, the level's share and the armor's. The host computes the same in src/heroVitals.ts. */
export function maxHealth(): number {
  return healthOverride ?? MAX_COMBAT_HEALTH + levelHealth + gearHealth
}

export function setGearStamina(amount: number) {
  resize(() => { gearStamina = Math.max(0, Math.round(amount)) })
}

export function maxStamina(): number {
  return pvpActive() ? STAMINA.max : STAMINA.max + staminaBonus + gearStamina
}

type NativeJump = {
  motion: JumpMotion
  phase: 'air' | 'land'
  elapsed: number
  descending: boolean
  stillSeconds: number
  poseOverride?: EquipmentMotion
}

type Dodge = {
  elapsed: number
  /** Unit direction on the ground. */
  direction: Vector3
  travelling: boolean
  pose: EquipmentMotion
}

export type AttackContext = { finisher: boolean; skill?: SkillDef }

export type RoamingCombatHooks = {
  /** The skill in this slot (0..3) if the hero's level has opened it; undefined keeps the key dead. */
  skillInSlot?: (slot: number) => SkillDef | undefined
  /** A skill key was tapped but nothing came out: still locked, cooling down, or no stamina. */
  onSkillRefused?: (slot: number, why: 'locked' | 'cooldown' | 'stamina') => void
  /** A swing has just been selected; a good moment to lock on and step in. */
  onAttackStart?: (motion: HeroAttackMotion, context: AttackContext) => void
  /** A ground swing's wind-up is under way: carry the body forward into the
   *  hit over `seconds` (the step the swing clips are animated with). */
  onAttackLunge?: (motion: HeroAttackMotion, seconds: number) => void
  /** The swing reached its contact frame. */
  onAttackContact?: (motion: HeroAttackMotion, context: AttackContext) => void
  /** An enemy stands within `range` metres in front: a ranged class strikes instead of shooting. */
  enemyWithin?: (range: number) => boolean
  /** The swing (and its recovery) is over, or was interrupted. */
  onAttackEnd?: () => void
  /** The roll's tuck has begun: carry the body along `direction` for `distance`
   *  metres over `seconds`. Fired once per dodge. */
  onDodgeTravel?: (direction: Vector3, distance: number, seconds: number) => void
  onDodgeStart?: (direction: Vector3) => void
  /** Heavy or dodge attempted without stamina. */
  onExhausted?: () => void
  /** Movement input on the ground plane (camera-relative), or undefined when idle. */
  moveDirection?: () => Vector3 | undefined
  /** Where to hop when dodging without movement input (a backstep). */
  retreatDirection?: () => Vector3 | undefined
}

/** The dodge is Synty's forward combat roll (`dodge_roll`) played hurried. */
const ROLL_SECONDS = COMBAT_CLIPS.dodge_roll.duration / (COMBAT_CLIPS.dodge_roll.rate ?? 1)
export const DODGE = {
  /** Real-time length of the roll, plus a beat of recovery before the next action. */
  duration: ROLL_SECONDS,
  /** Damage is ignored for this long from the start of the dodge; the rise at the end is punishable. */
  invulnerable: 0.55,
  /** Ground the roll covers, and the window of the clip it covers it in: the
   *  tuck through the roll. The first frames are the crouch, the last the rise. */
  distance: 2.8,
  travelStart: 0.08,
  travelEnd: ROLL_SECONDS * 0.86
} as const

/**
 * Ground swings are a commitment, as in Diablo or Hades: the host roots the
 * native controller for the swing, the wind-up carries the body forward instead
 * of free steering, and once the blow has landed a movement input may cut the
 * follow-through short. Swings started in the air are left alone.
 */
export const SWING = {
  /** The lunge is issued a beat after the pose so the host's input freeze is up first. */
  lungeDelay: 0.06,
  /** Follow-through that must play after contact before movement may cancel the swing. */
  cancelAfterContact: 0.08
} as const

export function createRoamingCombat() {
  return {
    controls: createCombatControls(),
    /** The move set: what light/heavy/guard come out as (src/heroClasses.ts). */
    cls: HERO_CLASSES.blade as HeroClassDefinition,
    health: maxHealth(), stagger: 0,
    stamina: maxStamina(), staminaDelay: 0,
    elapsed: 0, recovery: 0,
    /** Index of the next light in the string (0..2); the third is the finisher. */
    comboStep: 0, comboWindow: 0,
    buffered: undefined as { action: CombatControlAction; slot?: number; ttl: number } | undefined,
    swing: undefined as Swing | undefined,
    /** Seconds until each skill slot (0..3) may fire again. */
    cooldowns: [0, 0, 0, 0] as number[],
    /** Space held with the guard up. */
    blocking: false,
    jump: undefined as NativeJump | undefined,
    dodge: undefined as Dodge | undefined,
    jumpRequest: 0,
    positionSampleElapsed: 0,
    previousPosition: undefined as Vector3 | undefined
  }
}

type RoamingCombat = ReturnType<typeof createRoamingCombat>

/** The character changed: fight with its class's move set from now on. */
export function setRoamingClass(combat: RoamingCombat, characterId: string | undefined) {
  combat.cls = heroClassOf(characterId)
}

export function setRoamingDefinition(combat: RoamingCombat, definition: HeroClassDefinition) {
  combat.cls = definition
}

export function resetRoamingCombat(combat: RoamingCombat) {
  resetCombatControls(combat.controls)
  combat.elapsed = 0
  combat.recovery = 0
  combat.stagger = 0
  combat.comboStep = 0
  combat.comboWindow = 0
  combat.buffered = undefined
  combat.swing = undefined
  combat.blocking = false
  combat.jump = undefined
  combat.dodge = undefined
  combat.jumpRequest = 0
  combat.positionSampleElapsed = 0
  combat.previousPosition = undefined
}

export function restoreRoamingHealth(combat: RoamingCombat) {
  resetRoamingCombat(combat)
  combat.health = maxHealth()
  combat.stamina = maxStamina()
  combat.staminaDelay = 0
}

export function isRoamingInvulnerable(combat: RoamingCombat): boolean {
  return !!combat.dodge && combat.dodge.elapsed < DODGE.invulnerable
}

export function isRoamingBlocking(combat: RoamingCombat): boolean {
  return combat.blocking
}

/** Mid hand-weapon swing (not a skill, not a shot): the commit guard applies. */
export function isRoamingSwinging(combat: RoamingCombat): boolean {
  return !!combat.swing && !combat.swing.skill && isMeleeSwing(combat.swing.motion)
}

/**
 * Returns true when this blow was the killing one. `health` is the host's
 * value after the blow; the local number only ever follows it.
 */
export function hitRoamingCharacter(combat: RoamingCombat, health: number, stagger: number): boolean {
  if (combat.health <= 0) return false
  combat.health = Math.max(0, Math.min(maxHealth(), health))
  combat.stagger = Math.max(combat.stagger, stagger)
  // Damage still lands during a crowd-control immunity window, but a zero-stagger
  // blow must not repeatedly cancel the victim's attack.
  if (stagger > 0 || combat.health <= 0) {
    combat.swing = undefined
    combat.buffered = undefined
    combat.comboStep = 0
    combat.comboWindow = 0
  }
  if (combat.health > 0) {
    if (combat.jump) combat.jump.poseOverride = 'hit'
    return false
  }
  // Dead: the body falls and stays down until the world restores it.
  combat.stagger = 0
  combat.recovery = 0
  combat.dodge = undefined
  combat.blocking = false
  if (combat.jump) combat.jump.poseOverride = 'death'
  return true
}

export function isRoamingDead(combat: RoamingCombat): boolean {
  return combat.health <= 0
}

/** Adopt the host's number after a heal; returns how much it rose locally. */
export function healRoamingCharacter(combat: RoamingCombat, health: number): number {
  const before = combat.health
  combat.health = Math.max(0, Math.min(maxHealth(), health))
  return combat.health - before
}

/** Silent correction from the host's echo of our own packet (a lost message). */
export function setRoamingHealth(combat: RoamingCombat, health: number) {
  combat.health = Math.max(0, Math.min(maxHealth(), health))
}

/** Only owns the outfit's action pose. Explorer owns movement, jump and camera. */
export function updateRoamingCombat(
  combat: RoamingCombat, root: Entity, position: Vector3, dt: number, armed: boolean, moving: boolean,
  hooks: RoamingCombatHooks = {}
): EquipmentMotion | undefined {
  if (!Number.isFinite(dt) || dt <= 0) return currentMotion(combat)
  if(!armed||combat.health<=0)cancelGroundTarget()
  const previous = combat.previousPosition
  // A teleport is neither a jump nor a new attack input. Dodge hops are our own teleports.
  if (previous && !combat.dodge && Vector3.distance(position, previous) > Math.max(1.5, dt * 16)) {
    resetRoamingCombat(combat)
    combat.previousPosition = { ...position }
    return undefined
  }
  combat.previousPosition = { ...position }
  combat.elapsed += dt
  const hadSwingOrRecovery = !!combat.swing || combat.recovery > 0
  combat.recovery = Math.max(0, combat.recovery - dt)
  combat.stagger = Math.max(0, combat.stagger - dt)
  combat.jumpRequest = Math.max(0, combat.jumpRequest - dt)
  combat.comboWindow = Math.max(0, combat.comboWindow - dt)
  if (combat.comboWindow === 0 && !combat.swing) combat.comboStep = 0
  if (combat.buffered) {
    combat.buffered.ttl -= dt
    if (combat.buffered.ttl <= 0) combat.buffered = undefined
  }
  for (let i = 0; i < combat.cooldowns.length; i++) combat.cooldowns[i] = Math.max(0, combat.cooldowns[i] - dt)

  // Stamina regenerates after a short pause following any spend.
  combat.staminaDelay = Math.max(0, combat.staminaDelay - dt)
  if (combat.staminaDelay === 0 && combat.stamina < maxStamina()) {
    combat.stamina = Math.min(maxStamina(), combat.stamina + STAMINA.regenPerSecond * dt)
  }

  const { action, slot, blockHeld, dodgePressed } = readCombatControls(combat.controls, dt)

  const dy = previous ? position.y - previous.y : 0
  const dx = previous ? position.x - previous.x : 0
  const dz = previous ? position.z - previous.z : 0
  // Horizontal travel proves this is a fresh movement sample. Identical snapshots
  // between native updates must not be mistaken for an airborne player landing.
  const horizontalSample = dx * dx + dz * dz > 0.00000001
  combat.positionSampleElapsed += dt
  const verticalSpeed = dy / combat.positionSampleElapsed
  if (horizontalSample || Math.abs(dy) > 0.0001) combat.positionSampleElapsed = 0

  // --- dodge -----------------------------------------------------------------
  if (combat.dodge) {
    const dodge = combat.dodge
    dodge.elapsed += dt
    // The travel is issued a tick or two after the pose so the input freeze the
    // host puts up on dodge start is in place before the body starts moving.
    if (!dodge.travelling && dodge.elapsed >= DODGE.travelStart) {
      dodge.travelling = true
      hooks.onDodgeTravel?.(dodge.direction, DODGE.distance, DODGE.travelEnd - DODGE.travelStart)
    }
    if (dodge.elapsed >= DODGE.duration) {
      combat.dodge = undefined
      combat.recovery = Math.max(combat.recovery, 0.05)
    }
  } else if (dodgePressed && combat.stagger <= 0 && combat.health > 0 && !combat.jump) {
    // Ctrl (the SDK's IA_WALK) is the dodge: it cancels recovery, the guard and un-started swings.
    if (combat.stamina < STAMINA.dodgeCost) {
      hooks.onExhausted?.()
    } else {
      const input = hooks.moveDirection?.() ?? hooks.retreatDirection?.()
      const direction = input && Vector3.lengthSquared(input) > 0.01
        ? Vector3.normalize(Vector3.create(input.x, 0, input.z))
        : undefined
      if (direction) {
        combat.stamina -= STAMINA.dodgeCost
        combat.staminaDelay = STAMINA.regenDelay
        if (combat.swing) hooks.onAttackEnd?.()
        combat.swing = undefined
        combat.blocking = false
        combat.buffered = undefined
        combat.recovery = 0
        const pose: EquipmentMotion = 'dodge_roll'
        combat.dodge = { elapsed: 0, direction, travelling: false, pose }
        hooks.onDodgeStart?.(direction)
        setEquipmentMotion(root, pose, true)
        return currentMotion(combat)
      }
    }
  }

  // --- native jump (kept for scenes that still allow it) ----------------------
  const takingOff = combat.jump?.phase !== 'air' && combat.jumpRequest > 0 && dy > 0.003 && dy / dt > 0.3 && !combat.dodge
  if (takingOff) {
    const motion = getEquipmentJumpMotion(root)
    combat.jumpRequest = 0
    combat.jump = { motion, phase: 'air', elapsed: 0, descending: false, stillSeconds: 0,
      poseOverride: combat.stagger > 0 ? 'hit' : combat.swing?.motion }
    if (!combat.swing && combat.stagger <= 0) setEquipmentMotion(root, NATIVE_JUMP_CLIPS[motion].air, true)
  } else if (combat.jump) {
    const jump = combat.jump
    jump.elapsed += dt
    if (jump.phase === 'air') {
      if (dy < -0.003) jump.descending = true
      jump.stillSeconds = Math.abs(dy) < 0.003 ? jump.stillSeconds + dt : 0
      const movingTouchdown = horizontalSample && Math.abs(verticalSpeed) <= 0.03
      const landed = jump.descending && (movingTouchdown || jump.stillSeconds >= 0.08)
      if (landed || (jump.elapsed > 0.4 && jump.stillSeconds >= 0.25)) {
        jump.phase = 'land'
        jump.elapsed = 0
      }
    }
    if (jump.phase === 'land' && (moving || jump.poseOverride || jump.elapsed >= COMBAT_CLIPS[NATIVE_JUMP_CLIPS[jump.motion].land].duration)) {
      combat.jump = undefined
    }
  }

  // --- attacks ---------------------------------------------------------------
  // Inputs that cannot start right now are buffered so a tap during a swing's
  // recovery still comes out, and a heavy tapped mid-string fires as its ender.
  // A skill key that cannot fire at all (locked, cooling, out of breath) is
  // answered now and not buffered: the bar shows why and the tap is spent.
  let wantedAction = action === 'light' || action === 'heavy' || action === 'skill' ? action : undefined
  let wantedSlot = action === 'skill' ? slot : undefined
  if (wantedAction === 'skill' && armed && wantedSlot !== undefined) {
    const refused = skillRefusal(combat, wantedSlot, hooks)
    if (refused) {
      cancelGroundTarget()
      hooks.onSkillRefused?.(wantedSlot, refused)
      wantedAction = undefined
      wantedSlot = undefined
    } else {
      const def=hooks.skillInSlot?.(wantedSlot)
      if(def&&!needsGroundTarget(def))cancelGroundTarget()
      if(def&&!pvpActive()&&needsGroundTarget(def)&&!hasGroundTarget(def.id)){if(!armGroundTarget(def,wantedSlot)){wantedAction=undefined;wantedSlot=undefined}}
    }
  }
  // Space holds the guard up whenever the fighter is otherwise free. An attack
  // input always wins over a held guard so E/F stay responsive.
  combat.blocking = armed && blockHeld && !wantedAction && !combat.swing && !combat.dodge &&
    combat.stagger <= 0 && combat.health > 0
  if (combat.blocking) {
    combat.comboStep = 0
    combat.comboWindow = 0
    combat.buffered = undefined
  }
  if (wantedAction && armed && !canStartAttack(combat)) {
    combat.buffered = { action: wantedAction, slot: wantedSlot, ttl: INPUT_BUFFER }
  }
  if (armed && !combat.dodge && canStartAttack(combat)) {
    const chosen = wantedAction ?? combat.buffered?.action
    const chosenSlot = wantedAction ? wantedSlot : combat.buffered?.slot
    if (chosen === 'skill') {
      combat.buffered = undefined
      const def = chosenSlot !== undefined ? hooks.skillInSlot?.(chosenSlot) : undefined
      // Re-checked here: the buffer may have outlived the stamina or the cooldown may have been spent.
      if (def && chosenSlot !== undefined && !skillRefusal(combat, chosenSlot, hooks)) {
        combat.stamina -= def.stamina
        if (def.stamina > 0) combat.staminaDelay = STAMINA.regenDelay
        combat.cooldowns[chosenSlot] = def.cooldown
        combat.comboStep = 0
        combat.comboWindow = 0
        combat.swing = createSwing(def.motion, combat.elapsed, false, { contact: def.contact, skill: def.id })
        if (combat.jump) combat.jump.poseOverride = def.motion
        setEquipmentMotion(root, def.motion, true)
        hooks.onAttackStart?.(def.motion as HeroAttackMotion, { finisher: false, skill: def })
      }
    } else if (chosen) {
      combat.buffered = undefined
      let motion: HeroAttackMotion | undefined
      let finisher = false
      const steps = combat.cls.light.length
      if (chosen === 'heavy') {
        if (combat.stamina >= STAMINA.heavyCost) {
          combat.stamina -= STAMINA.heavyCost
          combat.staminaDelay = STAMINA.regenDelay
          motion = combat.cls.heavy
          combat.comboStep = 0
        } else {
          hooks.onExhausted?.()
          // Fall back to a light so a held F never leaves the player standing still.
          motion = lightMotion(combat, hooks)
          finisher = combat.comboStep === steps - 1
          combat.comboStep = (combat.comboStep + 1) % steps
        }
      } else {
        motion = lightMotion(combat, hooks)
        finisher = combat.comboStep === steps - 1
        combat.comboStep = (combat.comboStep + 1) % steps
      }
      combat.comboWindow = 0
      combat.swing = createSwing(motion, combat.elapsed, finisher)
      if (combat.jump) combat.jump.poseOverride = motion
      setEquipmentMotion(root, motion, true)
      hooks.onAttackStart?.(motion, { finisher })
    }
  }
  const swing = combat.swing
  if (swing && advanceAttack(swing, combat.elapsed, dt, () => hooks.onAttackContact?.(swing.motion as HeroAttackMotion, { finisher: !!swing.finisher, skill: skillOf(swing) }))) {
    combat.swing = undefined
    // The berserker's smash and leap already run 1.6 s inside the enemy's reach: the hero gets back on guard fast.
    const bigSwing = swing.motion === 'heavy_combo_c' || swing.motion === 'leap'
    combat.recovery = swing.skill || bigSwing ? 0.2 : attackRecovery(swing.motion, !!swing.finisher)
    // The string may continue for a moment after the recovery; a finisher (or a skill) ends it.
    const ender = isHeavyMotion(swing.motion) || !!swing.finisher || !!swing.skill
    combat.comboWindow = ender ? 0 : combat.recovery + COMBO_WINDOW
    if (ender) combat.comboStep = 0
  } else if (swing && !combat.jump) {
    if (!swing.lunged && swing.elapsed >= SWING.lungeDelay) {
      swing.lunged = true
      // A swing that touched down late in its wind-up (started in the air) has no time left to travel.
      if (!swing.contacted && swing.contact - swing.elapsed >= 0.1) {
        hooks.onAttackLunge?.(swing.motion as HeroAttackMotion, swing.contact - swing.elapsed)
      }
    }
    // Move-cancel: once the blow has landed, WASD ends the follow-through and the
    // hero is walking again. A buffered attack means the player wants the string
    // to continue, so it is left to play out.
    const wantsToMove = swing.contacted && swing.elapsed >= swing.contact + SWING.cancelAfterContact &&
      !combat.buffered && !!hooks.moveDirection?.()
    if (wantsToMove) {
      combat.swing = undefined
      combat.recovery = 0
      const ender = isHeavyMotion(swing.motion) || !!swing.finisher || !!swing.skill
      combat.comboWindow = ender ? 0 : COMBO_WINDOW
      if (ender) combat.comboStep = 0
    }
  }
  if (hadSwingOrRecovery && !combat.swing && combat.recovery === 0) hooks.onAttackEnd?.()
  return currentMotion(combat)
}

/** The swing's skill, when it casts one. */
function skillOf(swing: Swing): SkillDef | undefined {
  return swing.skill ? skillById(swing.skill) : undefined
}

/**
 * Why a skill key does nothing right now, or undefined when it may fire: the
 * slot is still locked at this level, it is cooling down, or the bar is short.
 */
function skillRefusal(combat: RoamingCombat, slot: number, hooks: RoamingCombatHooks): 'locked' | 'cooldown' | 'stamina' | undefined {
  const def = hooks.skillInSlot?.(slot)
  if (!def) return 'locked'
  if (combat.cooldowns[slot] > 0) return 'cooldown'
  if (combat.stamina < def.stamina) return 'stamina'
  return undefined
}

/** The native controller is held still: rolling, rooted in a ground swing, holding the guard up, or dead. */
export function isRoamingRooted(combat: RoamingCombat): boolean {
  return combat.health <= 0 || !!combat.dodge || combat.blocking || (!!combat.swing && !combat.jump)
}

/** The next light of the string; a ranged class with an enemy at arm's length strikes with the weapon instead. */
function lightMotion(combat: RoamingCombat, hooks: RoamingCombatHooks): HeroAttackMotion {
  const pointBlank = combat.cls.pointBlank
  if (pointBlank && hooks.enemyWithin?.(pointBlank.range)) return pointBlank.motion
  return combat.cls.light[Math.min(combat.comboStep, combat.cls.light.length - 1)]
}

function currentMotion(combat: RoamingCombat): EquipmentMotion | undefined {
  if (combat.health <= 0) return 'death'
  if (combat.stagger > 0) return 'hit'
  if (combat.swing) return combat.swing.motion
  if (combat.blocking) return combat.cls.block
  if (combat.dodge) return combat.dodge.pose
  // If a swing ends in the air, hold its final pose until landing. Re-selecting
  // the jump clip here would rewind the body to takeoff partway through flight.
  if (combat.jump) return combat.jump.poseOverride ?? NATIVE_JUMP_CLIPS[combat.jump.motion][combat.jump.phase]
  return undefined
}
