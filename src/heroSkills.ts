import { initializeSkillLoadouts, equippedSkills, requiredSkillLevel, requiredSlotLevel, requestSkillLoadout } from './skillLoadouts'
// The local hero's skill bar: what keys 1–4 hold for this champion at this
// level, how the last refused tap should be explained, and the buff on us.
// The fight itself lives in roamingCombat (the cast) and dungeonEnemies (the
// blows); this is the client's view of it for the HUD.

import { AvatarLocomotionSettings, engine } from '@dcl/sdk/ecs'
import { getEquippedCharacter } from './characterPicker'
import { fxSound } from './combatFx'
import { heroClassOf } from './heroClasses'
import { activeBuff, buffMovement, Buff } from './heroVitals'
import { localXp } from './heroXp'
import { localAddress } from './multiplayer'
import { getPlayerCharacterState, getPlayerVitals, isPlayerDemonForm, setPlayerSkillHandlers } from './playerCharacter'
import { SkillDef, SKILL_LEVELS, skillInSlot, skillsFor } from './shared/skills'
import { t } from './i18n'
import { getPvpState, pvpActive, pvpLevel } from './pvp'

export type SkillSlotView = {
  slot: number
  def: SkillDef
  /** The hero's level has reached it. */
  unlocked: boolean
  /** Seconds left before it may fire again (0 = ready). */
  cooldownLeft: number
  /** Being cast right now. */
  casting: boolean
}

export type SkillRefusal = { slot: number; why: 'locked' | 'cooldown' | 'stamina'; age: number }

const REFUSAL_SECONDS = 1.1
let refusal: SkillRefusal | undefined
let initialized = false
let lastMovement = 1

function heroClassId() {
  return heroClassOf(getPlayerCharacterState().characterId ?? getEquippedCharacter().id).id
}

export function initializeHeroSkills() {
  if (initialized) return
  initialized = true
  initializeSkillLoadouts()
  setPlayerSkillHandlers(
    (slot) => {const def=(pvpActive()?skillsFor(heroClassId()):equippedSkills(getEquippedCharacter().id))[slot];return !isPlayerDemonForm()&&def&&(pvpActive()?pvpLevel()>=def.level:localXp().level>=Math.max(requiredSkillLevel(def),requiredSlotLevel(slot,getEquippedCharacter().id)))?def:undefined},
    (slot, why) => {
      refusal = { slot, why, age: 0 }
      if (why !== 'cooldown') fxSound('block', 0.25)
    }
  )
  engine.addSystem((dt: number) => {
    const state=getPlayerCharacterState()
    const movement=state.active&&state.visible&&(state.characterId==='striker'||state.characterId==='brute')&&getPlayerVitals().health>0&&!pvpActive()?buffMovement(localAddress()):1
    if(movement!==lastMovement&&AvatarLocomotionSettings.has(engine.PlayerEntity)){
      const settings=AvatarLocomotionSettings.getMutable(engine.PlayerEntity)
      settings.walkSpeed=1.5*movement;settings.jogSpeed=5.5*movement;settings.runSpeed=6.5*movement
      lastMovement=movement
    }
    if (!refusal) return
    refusal.age += Number.isFinite(dt) ? dt : 0
    if (refusal.age >= REFUSAL_SECONDS) refusal = undefined
  })
}

/** The four slots of the current champion's kit, for the bar. */
export function skillBar(): SkillSlotView[] {
  const level = pvpActive() ? pvpLevel() : localXp().level
  const vitals = getPlayerVitals()
  if(['vanguard','scout','striker','brute','gravecaller'].includes(getEquippedCharacter().id))requestSkillLoadout(getEquippedCharacter().id)
  return (pvpActive()?skillsFor(heroClassId()):equippedSkills(getEquippedCharacter().id)).map((def) => ({
    slot: def.slot, def, unlocked: level >= (pvpActive() ? def.level : Math.max(requiredSkillLevel(def),requiredSlotLevel(def.slot,getEquippedCharacter().id))),
    cooldownLeft: vitals.cooldowns[def.slot] ?? 0, casting: vitals.casting === def.id
  }))
}

/** The last tap that did nothing, while its explanation is still worth showing. */
export function skillRefusal(): Readonly<SkillRefusal> | undefined {
  return refusal
}

/** The buff on the local hero, if one is up. */
export function myBuff(): Readonly<Buff> | undefined {
  return activeBuff(localAddress())
}

/** How the bar and the tooltips describe what a skill does, in the player's language. */
export function skillSummaryText(def: SkillDef): string {
  const e = def.effect
  if (pvpActive()) {
    switch (e.kind) {
      case 'strike': return `PvP · ${e.all ? 'all targets' : 'one target'} · ${Math.round(e.mult * 72)}% heavy damage`
      case 'zone': return `PvP · ${e.radius} m area · ${e.ticks} × ${Math.round(e.mult * 72)}% heavy damage`
      case 'shot': return `PvP · ${e.variant} shot · ${Math.round(e.mult * 72)}% heavy damage${e.variant === 'chain' ? ' · jumps deal 60%' : ''}`
      case 'aura': {
        const parts: string[] = ['PvP']
        const healingScale = def.id === 'mend' && getPvpState().mode === 2 ? 0.4 : 0.6
        if (e.heal) parts.push(`+${Math.round(e.heal * healingScale)} health`)
        if (e.might !== 1) parts.push(`+${Math.round((e.might - 1) * 65)}% damage`)
        if (e.toughness !== 1) parts.push(`${def.id === 'arcane_shield' ? -15 : Math.round((e.toughness - 1) * 65)}% damage taken`)
        if (e.seconds) parts.push(`${e.seconds} s`)
        return parts.join(' · ')
      }
      case 'line': return `PvP · ${e.range} m line · ${Math.round(e.mult * 72)}% heavy damage`
      case 'summon': return 'PvP · Spectral Guard · +15% damage · 5% damage reduction · 12 s'
      case 'drain': return `PvP · ${e.ticks} draining pulses · up to ${Math.round(e.healCap * 0.6)} health`
      case 'transform': return 'PvP · Demon form · +30% damage · 10% damage reduction · 12 s'
    }
  }
  switch (e.kind) {
    case 'strike': return `${e.all ? t('Everyone') : t('One enemy')} ${t('within {n} m', { n: e.range })} · ${t('{pct}% heavy damage', { pct: Math.round(e.mult * 100) })}`
    case 'zone': return `${t('{n} m circle', { n: e.radius })}${e.at === 'aim' ? ` ${t('where you aim')}` : ` ${t('around you')}`} · ${e.ticks > 1 ? t('{hits} hits over {seconds} s', { hits: e.ticks, seconds: e.seconds }) : t('one hit')}`
    case 'shot': return e.variant === 'single' ? (def.id==='scatterburst'?'Five-arrow fan; one hit per enemy':'Hits the first enemy') : e.variant === 'pierce' ? t('Passes through every body in line')
      : e.variant === 'chain' ? t('Jumps to {n} more enemies', { n: e.chain ?? 0 }) : t('Bursts {n} m around the hit', { n: e.radius ?? 0 })
    case 'aura': {
      const parts: string[] = []
      if (e.revive) parts.push('Revive downed party members at full HP across the map')
      if (e.heal) parts.push(e.healPercent ? `${Math.round(e.healPercent*100)}% max HP (minimum ${e.heal} HP)` : t('+{n} health', { n: e.heal }))
      if (e.might !== 1) parts.push(t('{pct}% damage dealt', { pct: `${e.might > 1 ? '+' : ''}${Math.round((e.might - 1) * 100)}` }))
      if (e.toughness !== 1) parts.push(t('{pct}% damage taken', { pct: `${e.toughness > 1 ? '+' : ''}${Math.round((e.toughness - 1) * 100)}` }))
      if (e.movement) parts.push(`+${Math.round((e.movement-1)*100)}% movement speed`)
      if (e.seconds) parts.push(`${e.seconds} s`)
      return `${e.target === 'party' ? t('Party') : t('You')} · ${parts.join(' · ')}`
    }
    case 'line': return `${t('{n} m line', { n: e.range })} · ${t('{pct}% heavy damage', { pct: Math.round(e.mult * 100) })}`
    case 'summon': return `${e.count} ${t('spectral warriors')} · ${e.seconds} s`
    case 'drain': return `${t('{n} m circle', { n: e.radius })} ${t('where you aim')} · ${t('{hits} hits over {seconds} s', { hits: e.ticks, seconds: e.seconds })}`
    case 'transform': return `${e.seconds} s · ${t('+{pct}% melee damage', { pct: Math.round((e.meleeMight - 1) * 100) })}`
  }
}
