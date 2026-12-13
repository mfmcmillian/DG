import { berserkerTier, berserkerCleave, berserkerWeapon, berserkerBuff, clearBerserkerFx } from './berserkerFx'
import { frozenGround, sanctuary, stormRush, cataclysmStorm, cataclysmPulse } from './strikerCoreFx'
import { thunderArc, auroraHeal, emberRushAura, winterVolley, winterImpact, chainLightning, healingPlus, mendPulse, renewalAura, spellweaveAura, meteorFall, meteorExplosion, surgeDome, fireRing, clearStrikerCoreFx } from './strikerCoreFx'
import { showStrikerBuffSymbol, tickStrikerBuffSymbols, clearStrikerBuffSymbols } from './strikerBuffSymbols'
import { strikerFx } from './strikerFx'
import { classBanner, classEruption, classPalette, classPillar, classRock, classShields, classShock, classSigil, classWolf, CRIMSON, FIRE, FROST, GOLD, GREEN, HEAL, isFxClass, VIOLET, WIND } from './classFx'
import { clearGraveFx, graveCage, graveChain, graveOrbit, gravePillar, graveRequiem, graveRequiemPulse, graveShock, graveShroud, graveSigil, graveSlash, graveSouls, graveSoulStream, graveSpikes, graveTombFall, graveTombImpact, GRAVE_TEAL } from './graveFx'
import { hunterBird, hunterDive, clearHunterBirds } from './hunterBird'
import { HUNTER_MARK } from './shared/skills'
import { scoutFx, clearScoutFx } from './scoutFx'
import { vanguardFx } from './vanguardFx'
import { heavenbreakerLightning,clearHeavenbreakerLightning } from './heavenbreakerLightning'
import { groundFracture,clearGroundFractures } from './groundFractureFx'
import { targeting, confirmGroundTarget, consumeGroundTarget, cancelGroundTarget } from './skillTargeting'
import { tapSkillSlot } from './combatControls'
import { requiredSkillLevel, serverSkillEquipped } from './skillLoadouts'
// Roaming enemies and the boss, one per dungeon spawn point. This generalises
// the old single courtyard rival: the same brain, swings, hit rules, health bars
// and equipment avatars, but many actors, each leashed to its own room, and
// movement that respects the dungeon's walls and doorways.
//
// Presentation (particles, numbers, sounds, telegraph decals, camera kicks,
// hit-stop) lives in combatFx; loot in loot.ts.

import { isMobile } from '@dcl/sdk/platform'
import { countPerformance, gaugePerformance, peakPerformance } from './performance'
import { beginSceneTransition, sceneTransitionActive } from './sceneTransitionUi'
import { risingFilm, RISING_STAGE_TITLES } from './raid/risingFilms'
import {
  ColliderLayer, EasingFunction, engine, Entity, GltfContainer, InputAction, InputModifier, inputSystem, LightSource, Material, MaterialTransparencyMode, MeshCollider,
  MeshRenderer, ParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_PlaybackState, pointerEventsSystem, PointerEventType, PointerLock,
  PrimaryPointerInfo, Transform, Tween, UiCanvasInformation
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'
import { COURTYARD, floorY } from './courtyard'
import { ArmorRealm, DEFAULT_LOADOUTS, EquipmentLoadout, getEquipmentItemOrNull } from './equipmentCatalog'
import { CharacterAppearance } from './appearance'
import {
  destroyEquipmentAvatar, equipmentModelPaths, getEquipmentLoading, setEquipmentAvatar,
  setEquipmentMotion, setEquipmentStride, setEquipmentTimeScale, setEquipmentVisible
} from './equipmentAvatar'
import { EquipmentMotion } from './combatAnimations'
import {
  advanceAttack, attackCanReach, attackRange, attackRecovery, AttackMotion, canStartAttack,
  combatDistance, CombatPose, COMBAT_RULES, createSwing, facesCombatant, HeroAttackMotion, isHeavyMotion, isRangedAttack,
  MAX_COMBAT_HEALTH, MELEE, resolveCombatHit, resolveSkillHit, Swing, WeaponModifiers, WeaponMotion
} from './combatActions'
import { classAllowsArmor, classOfCharacter, DEMON_FORM_CLASS, heroClassOf, shotProfile, skillShotProfile, weaponPoolFor } from './heroClasses'
import { SkillDef, skillById } from './shared/skills'
import { clearProjectiles, launchShot, ProjectileTarget, setProjectileTargets, SHOT_HEIGHT } from './projectiles'
import { BOG_GONG } from './dungeon/bogmaw'
import { CRYPT_CIRCLE, LICH_NAME } from './dungeon/crypt'
import { risingStages, streamerRaidStages, trialStages, YARD_CIRCLE } from './dungeon/barrowYard'
import { STREAMER_RAID_CHAPTER, STREAMER_RAID_DAMAGE, streamerRaidBossHealth } from './shared/streamerRaid'
import { risingCryptStages } from './dungeon/risingCrypt'
import { risingAddsPerRaise, risingAt, risingChapter, TRIAL_BOSS_HEALTH } from './shared/gravewatch'
import { FROST_TRAP, presentFrostAmbush, presentFrostTrap } from './frostTraps'
import { QUEST_AMBUSH, QUEST_CHAPTERS, questCamps } from './shared/longNight'
import { BogTrapHost, buildBogTraps, clearBogTraps, createBogTrapHost, presentBogTrapFx, tickBogTraps, tickBogTrapsHost } from './bogTraps'
import { buildCoastTraps, clearCoastTraps, CoastTrapHost, createCoastTrapHost, presentCoastTrapFx, tickCoastTraps, tickCoastTrapsHost } from './coastTraps'
import { buildBogFx, clearBogFx, syncTotemAura, tickBogFx } from './bogFx'
import { buildCryptFx, clearCryptFx, tickCryptFx } from './cryptFx'
import { createRivalBrain, resetRivalBrain, RivalBrain, updateRivalBrain } from './rivalBrain'
import {
  BossAttack, BossBrain, bossPhaseLabel, createBossBrain, resetBossBrain, updateBossBrain
} from './bossBrain'
import { COMBAT_CLIPS } from './combatAnimations'
import {
  createEnemyHealthBar, destroyEnemyHealthBar, EnemyHealthBar, updateEnemyHealthBar
} from './enemyHealthBar'
import {
  beginPlayerDemonForm, beginPlayerPublishedTravel, clearPlayerPublishedTravel, endPlayerDemonForm, getPlayerCharacterState, getPlayerCombatPose, getPlayerVitals, getPlayerWeapon, healPlayer, hitStopPlayer, isPlayerDemonForm, isPlayerDown, playerBlockedHit, playerDodgedHit,
  receivePlayerCombatHit, reconcilePlayerHealth, restorePlayerCombatHealth,
  setPlayerAttackContactHandler, setPlayerAttackStartHandler, setPlayerEnemyWithinHandler, setPlayerFacingOverride, setPlayerStepIn
} from './playerCharacter'
import { clearRemoteDemonForms, presentRemoteDemonForm, presentRemoteHeal, presentRemoteHit, presentRemoteRevive, presentRemoteShot } from './remotePlayers'
import { activeBuffs, heroHealth, applyBuff, buffMight, healHero, reviveHero, heroMaxHealth, noteBuff, DUNGEON_RECOVER_SECONDS, RAID_RECOVER_SECONDS, RECOVER_SECONDS, strikeHero } from './heroVitals'
import { isDungeonFloor } from './dungeon'
import { sendNet } from './net'
import { movePlayerToSpawn } from './playerPlacement'
import { DungeonState, getDungeonState, onDungeonLoaded } from './dungeon'
import { cellCenter, DungeonStyle, gridOrigin, StyleId, STYLES, styleGeneratorOptions } from './dungeon/config'
import { chestTag, DOOR_OPENINGS, KIT, openedChestId } from './dungeon/kit'
import { edgeMidpoint, sideInward, sideYaw } from './dungeon/layout'
import { Archetype, QUEST_KRAMPUS, RISING_BOSSES, risingRoster, Roster, rosterFor } from './dungeon/rosters'
import { Dungeon, generateDungeon, RoomKind, Side } from './dungeon/generator'
import { authoredLayout, isCryptKit, stagesFor } from './dungeon/layouts'
import { Stage, stageAtCell, StageGun, WAVE_GAP_SECONDS, wavePlaces, WaveUnit } from './dungeon/stages'
import {
  ARMOR_DROP_REALMS, DifficultyDefinition, difficultyById, HUB_LEVEL, LevelDefinition, levelById, partyScaling, RAID_PARTY, RISING_PARTY, runSeed, TRIAL_LEVEL
} from './shared/levels'
import { HUB, partyOf } from './partyLookup'
import { armorBonuses, armorSpecialPieces } from './armor'
import { BLOODTHIRST, ECHO, EXECUTIONER, GIANTSLAYER, MYTHIC_STEP, SPECIAL_STEPS, specialStep, WRATH_RADIUS } from './shared/specials'
import { heroBonusesFor, heroLevel } from './heroXp'
import {
  createDecal, Decal, destroyDecal, fxDeathPuff, fxExplosion, fxGlitter, fxImpact, fxMagicBurst, fxNumber, fxSlam, fxSlash, fxSound, FxSound, fxWoodHit, updateDecal
} from './combatFx'
import { raidBossWakeFx, raidRaiseFx, setStoneSkin, stonePhaseFx, stonePhaseOf } from './risingFx'
import { kickCrawlerCamera } from './dungeon/crawlerCamera'
import { cinematicPlaying, playBatteryIntro, playBossIntro, playDeckIntro, playKrakenIntro, playWardenIntro } from './cinematics'
import { SEA_BELOW } from './sea'
import { presentDeckTentacle } from './coastSet'
import { COAST_UNGATED_FOR_TESTING } from './dungeon/coast'
import { hudConsumedWorldPointer, tapCombatAction } from './combatControls'
import { clearLoot, grantLootDirect, grantTomes, lootKindOf, spawnLoot } from './loot'
import { rollArmorDrop, rollArmorRank, rollTomes, rollWeaponLoot, weaponStats } from './weapons'
import { MYTHIC_TOME_ITEM, newGearUid, TOME_ITEM } from './shared/gearBag'
import { AttackContext, maxHealth } from './roamingCombat'
import { tapWorldControlsEnabled } from './settings'
import { noteAllyHealth } from './allyVitals'
import { respawnInPvp, pvpActive, pvpAttackContact, pvpAttackStart, pvpEnemyWithin } from './pvp'
import {
  allFighters, EnemyFxNet, EnemySnap, heroArmorAffixOf, heroArmorLevelOf, heroArmorRankOf, heroCharacters, HeroHit, heroMembers, heroLoadout, heroPosition, heroWeapon, heroWeaponAffix, heroWeaponLevel, heroWeaponRank, ImpactNet, isHeadless, isHost, localAddress, NetFighter, publishEnemies,
  publishEnemyFx, publishHitEnemy, publishHitSkill, publishImpact, publishLoot, publishRespawn, publishShot, publishSkillCast, setMultiplayerHandlers
} from './multiplayer'

type WorldPhase = 'loading' | 'idle' | 'fighting' | 'victory' | 'defeat' | 'error'
/** Shape kept from the courtyard rival so the world HUD keeps working unchanged. */
type WorldRivalState = {
  visible: boolean; phase: WorldPhase; name: string; health: number; playerHealth: number
  maxHealth: number; message: string; respawnSeconds: number; telegraph: string
  /** Dungeon extras. */
  alive: number; total: number; bossAlive: boolean; party: number
  bossPhase: number; bossLabel: string
}

type Enemy = CombatPose & {
  /** Position only; glided by the renderer between ticks. Never written while gliding. */
  root: Entity
  /** Child carrying rotation, scale, the outfit and the health bar. */
  body: Entity
  /** Invisible pointer hull used by desktop clicks and mobile taps. */
  pointer?: Entity
  pointerActive: boolean
  archetype: Archetype; boss: boolean
  /** Full health for this run: the archetype's, scaled by level and difficulty. */
  maxHealth: number
  home: CombatPose; health: number; recovery: number; stagger: number; blocking: boolean
  motion: EquipmentMotion; visible: boolean; healthBar: EnemyHealthBar; swing?: Swing
  /** The current swing is the boss's area slam rather than a sword strike. */
  slamming: boolean
  brain: RivalBrain; engaged: boolean; returningHome: boolean; dead: boolean; deadSeconds: number
  /** `deferred`: spawned without a body yet; dressAhead gives it one as the party nears (then `loading` until its pieces are in). */
  loading: 'deferred' | 'loading' | 'ready' | 'error'; loadSeconds: number
  ring: Decal; ritual?: Decal
  /** Persistent hostile marker, separate from attack telegraphs. */
  hostile: Decal
  hitStop: number
  /** Set once per wind-up so its sound plays a single time. */
  announced: boolean
  /** Velocity last handed to the renderer for the glide; undefined = snapped, no tween. */
  glide?: Vector3
  /** Logical position at the previous sync, for the glide's slope. */
  lastSynced?: Vector3
  lastFacing: number
  /** Seconds since the brain last asked to advance. */
  stillSeconds: number
  /** Wallet the host AI is currently chasing. */
  targetId?: string
  bossBrain?: BossBrain
  hyperArmor: boolean
  /** The public raid boss may only be interrupted once in this window. */
  interruptReady: number
  /** Client: which third of his health the raid boss's stone skin last showed (src/risingFx.ts). */
  stonePhase?: number
  rollSeconds: number
  rollDir: number
  /** Seconds left of answering a blow from outside the leash: face it, close to the edge, do not chase. */
  provoked: number
  provokedFrom?: CombatPose
  /** Left home during this engagement; only then does the walk back restore health. */
  strayed: boolean
  /** Cached grid route toward whatever the enemy last walked to. */
  path?: EnemyPath
  /** Gauntlet: not arrived yet. Unseen, untargetable, and takes no part until its wave is called. */
  asleep: boolean
  /** The Long Night: which captive's camp this raider lies in wait at (asleep until that captive is freed); -1 for everyone else. */
  ambush: number
  /** Gauntlet: which stage and wave the enemy belongs to (-1 elsewhere). */
  stage: number
  wave: number
  /** Goblin specialists (Bogmaw): shots in the air the host still has to land, the cast clock, the bomber's fuse (-1 unlit) and whether it has gone off. */
  shots: PendingShot[]
  castTimer: number
  fuse: number
  exploded: boolean
  /** Anchored boss: seconds to the next hellfire, and the one marked and burning down. */
  risingPhase?: number
  risingBarrage?: Array<{ at: Vector3; age: number; announced: boolean }>
  hellfireIn: number
  hellfire?: { at: Vector3; age: number }
  /** Coast: the stage gun this gunner mans (an index into the stage's `guns`; -1 for everyone else). */
  gun: number
  /** Coast: falls left before the boss stays down (Blackbeard's three); while `holdsPost` he fights from where he stands. */
  lives: number
  holdsPost: boolean
  /** A stage's warden (its `warden` unit): the mini-boss, with an intro of his own. */
  warden: boolean
  /** Host, a boss: when he may next answer one of his own falling (bossAvenges). */
  avengeAt: number
  /** Host: until when this one stands through an intro instead of fighting (a captain's, or its own as the warden), and its next beat (a captain's: when it began). */
  cheerUntil: number
  cheerNext: number
  /** Coast, host: what the Kraken's tentacle is doing, for how long, how long since a hero was in reach, and the slam it has marked. */
  tent?: { phase: 'rising' | 'up' | 'diving'; t: number; idle: number; slam?: { at: Vector3; age: number } }
  /** Coast, client: how far up the tentacle stands (0 under the ground, 1 up) and where it is going; host: when its one-shot clip has played out. */
  tentUp: number
  tentTarget: number
  tentClipUntil: number
}

/** A goblin's arrow or venom bolt in flight: where it was aimed and when it arrives. The hero dodges it by not being there. */
type PendingShot = { at: number; target: string; from: Vector3; aim: Vector3; damage: number; stagger: number }

/** A sealed doorway in the gauntlet (client only): the way on out of a stage, lifted once the stage is cleared. */
type Gate = { stage: number; entity: Entity; parts: Entity[]; visual?: Entity; open: boolean }

type EnemyPath = { key: string; cells: Array<{ cx: number; cy: number }>; age: number }

const BOSS_APPEARANCE: CharacterAppearance = { bodyType: 'male', hairStyle: 'short', hairColor: 'brown', skinTone: 'warm' }

function archetypeLoadout(archetype: Archetype): EquipmentLoadout {
  // One-piece realm bodies have no Sidekick defaults; the armor slots are unused for them anyway.
  return { ...(DEFAULT_LOADOUTS[archetype.characterId] ?? DEFAULT_LOADOUTS.vanguard), ...archetype.armor, weapon: archetype.weapon }
}

/** GLBs one realm's roster will request. Defaults to the fortress so the title does not wait on later realms. */
export function enemyPreloadAssets(styleId: StyleId = 'open'): string[] {
  const roster = rosterFor(styleId)
  const archetypes = [roster.striker, roster.scout, roster.guard, roster.boss]
  for (const extra of [roster.posted, roster.archer, roster.bomber, roster.shaman, roster.totem, roster.beast, roster.gunner, roster.tentacle, roster.mate]) if (extra) archetypes.push(extra)
  // The yard is the Rising's arena too: this chapter's master downloads with it.
  if (styleId === 'yard' || styleId === 'crypt') archetypes.push(...RISING_BOSSES)
  const paths: string[] = []
  for (const archetype of archetypes) {
    paths.push(...equipmentModelPaths(archetype.characterId, archetypeLoadout(archetype), archetype.role === 'boss' ? BOSS_APPEARANCE : undefined))
  }
  return paths
}

const SLAM_RADIUS = 3.2
const SLAM_DAMAGE = 32
/** The public raid boss's hellfire: a circle marked under a hero, which burns after the wind-up. */
const HELLFIRE_EVERY = 7
const HELLFIRE_CHARGE = 0.9
const HELLFIRE_FLIGHT = 0.45
const HELLFIRE_GROUND_WARN = 0.9
const HELLFIRE_WINDUP = HELLFIRE_CHARGE + HELLFIRE_FLIGHT + HELLFIRE_GROUND_WARN
const HELLFIRE_RADIUS = 3
const HELLFIRE_DAMAGE = 30
/** A crowd may interrupt the Demon, but cannot chain hit reactions forever. */
const RISING_INTERRUPT_COOLDOWN = 4
/** The Rising's Demon raises his next wave by this clock when his health has not called it sooner. */
const RISING_RAISE_SECONDS = 20
/** Minimum breathing room between the Demon's raises, even if a geared crowd crosses several health thresholds at once. */
const RISING_RAISE_GAP_SECONDS = 4
const CORPSE_SECONDS = 4
const BODY_RADIUS = 0.42
/** Soft lock-on only engages once a target is just about in reach, within this half-angle. */
const LOCK_MARGIN = 0.35
const LOCK_COS = 0.1
/** The swing's lunge closes to this distance from a locked-on enemy. */
const STEP_TO = 1.2
/** How long a blow from beyond the leash keeps an enemy facing the shooter at its edge. */
const PROVOKED_SECONDS = 5
/** How far the sound of a blow carries to idle enemies (a death half as far again): the next room, not the whole level. */
const HEAR_RANGE = 16
/** A boss answers a man of his going down at most this often. */
const AVENGE_EVERY = 7

/**
 * Host: a noise at `from` (a blow landing, a death). Every idle enemy within earshot
 * that is not sworn to a post turns toward it and goes to look, the way a blow from
 * beyond the leash provokes one (updateProvoked walks it to its territory's edge and
 * holds it there, blade out); if the party is in its territory by then, it engages.
 * So a fight in one room brings the next room's idlers to the door.
 */
function hearNoise(from: CombatPose, range: number, except?: Enemy) {
  if (!sim || !isHost()) return
  for (const o of sim.enemies) {
    if (o === except || o.dead || o.asleep || o.engaged || o.provoked > 0 || o.boss || o.archetype.anchored || o.cheerUntil > 0) continue
    if (o.archetype.kind === 'totem' || o.archetype.kind === 'tentacle') continue
    if (combatDistance(o, from) > range) continue
    o.provoked = PROVOKED_SECONDS
    o.provokedFrom = { position: Vector3.clone(from.position), facing: from.facing }
    o.returningHome = false
  }
}

/**
 * Host: one of the boss's own has fallen in front of him. He roars over it (a flourish,
 * replicated) and comes on: his next attack is the leap if the hero is off, the heavy if
 * close; on the Coast he calls his guns too, and the whole battery answers at once. The
 * clients are told so they can shout it. Not more than every few seconds.
 */
function bossAvenges(fallen: Enemy) {
  if (!sim || !isHost()) return
  const boss = sim.enemies.find((o) => o.boss && !o.dead && !o.asleep && o.engaged && o.cheerUntil <= 0 &&
    (fallen.stage >= 0 ? o.stage === fallen.stage : combatDistance(o, fallen) <= 30))
  if (!boss || elapsed < boss.avengeAt) return
  boss.avengeAt = elapsed + AVENGE_EVERY
  if (!boss.swing && boss.stagger <= 0 && boss.rollSeconds <= 0) playMotion(boss, 'flourish', true)
  if (boss.bossBrain) {
    const target = boss.targetId ? currentFighters().find((f) => f.address === boss.targetId) : undefined
    boss.bossBrain.queue.unshift(target && combatDistance(boss, target) > 3.6 ? 'leap' : 'attack_heavy')
  }
  const g = sim.gauntlet
  const stage = g && boss.stage >= 0 ? g.stages[boss.stage] : undefined
  if (g && stage?.guns) for (let k = 0; k < stage.guns.length; k++) g.gunCool[`${boss.stage}:${k}`] = 0.3 + k * 0.4
  emitEnemyFx({ kind: 'avenge', i: enemyIndex(boss), j: enemyIndex(fallen), x: boss.position.x, y: boss.position.y, z: boss.position.z, tx: 0, ty: 0, tz: 0, r: stage?.guns ? 1 : 0 })
}
/** Wandering this far from home during a fight counts as having left it (heals on the way back). */
const STRAY_DISTANCE = 1.5
/** Grid routes are re-solved this often while walking. */
const PATH_REPLAN_SECONDS = 0.4

const state: WorldRivalState = {
  visible: false, phase: 'loading', name: '', health: 0, playerHealth: maxHealth(),
  maxHealth: MAX_COMBAT_HEALTH, message: '', respawnSeconds: 0, telegraph: '',
  alive: 0, total: 0, bossAlive: false, party: 1, bossPhase: 0, bossLabel: ''
}

/**
 * One party's fight: its layout (for the enemies' pathing), its enemies and
 * the run's bookkeeping. The client has exactly one, for the party it is in
 * (or the empty hub). The headless server has one per running party; they all
 * occupy the same 96 m, each invisible to the others' members.
 */
type Sim = {
  party: string
  level: LevelDefinition
  diff: DifficultyDefinition
  dungeon: Dungeon
  style: DungeonStyle
  enemies: Enemy[]
  /** Edges that block or gate movement between floor cells, keyed from both sides. */
  blockedEdges: Set<string>
  doorEdges: Set<string>
  graceSeconds: number
  paused: boolean
  bossDropGiven: boolean
  snapshotAge: number
  fullSnapshotAge: number
  lastSnapshots: Map<number, EnemySnap>
  damageScale: number
  coinScale: number
  slain: number
  /** Verdict: the Warlord fell, or every hero was down at once. */
  won: boolean
  lost: boolean
  /** Host: every point of damage the heroes have put on a boss (the Trial's score, src/gravewatchServer.ts). */
  dealt: number
  /** Host-owned floor traps (forge). Visuals come from the layout. */
  traps: Array<{ x: number; z: number; radius: number; damage: number; cool: number; snare?: boolean }>
  /** Enemies finished by the Long Night's rune traps (`snare` above), for that chapter's bonus. */
  trapKills: number
  /** Host-owned Bogmaw traps (src/bogTraps.ts); the clients draw them from its messages. */
  bogTraps?: BogTrapHost
  /** Host-owned Coast obstacles (src/coastTraps.ts): the breakers, the lamp, the kegs, the Hoard's roof, the bow chaser. */
  coastTraps?: CoastTrapHost
  /** Host-owned skill zones (a slam's ring, burning ground, falling arrows) still delivering blows. */
  zones: Zone[]
  /** Host-owned Gravecaller warriors; clients reconstruct their bodies from the relayed cast. */
  summons: Summon[]
  /** The staged fights' bookkeeping when the level is hand-drawn (src/dungeon/stages.ts): its stages, the wave clock, the sealed doors. */
  gauntlet?: {
    stages: readonly Stage[]; waveTimer: number; gates: Gate[]; hold?: number
    /** Testing a map without its gates: every stage wakes when a hero steps in, not just the first uncleared one; each then keeps its own wave clock. */
    freeRoam?: boolean; waveTimers: Record<number, number>
    /** Coast, host: each stage gun's clock to its next shot (`stage:gun`), the deck hazard's clock; client: stages whose arrival has been announced. */
    gunCool: Record<string, number>; burstIn: number; introShown: Set<number>
    /** Host: when a stage whose show runs before its first wave (`intro: 'kraken'`) lets that wave come. */
    introAt: Record<number, number>
  }
  /** Coast, host: cannonballs in the air and tentacles about to burst through the deck, each resolved when its clock runs out. */
  shells: Array<{ at: Vector3; age: number; flight: number; radius: number; damage: number }>
  bursts: Array<{ at: Vector3; age: number; windup: number; radius: number; damage: number }>
  /** The level's treasure chests (furniture with an opened twin in its kit), where they stand and whether a hero has had the lid up. */
  chests: Array<{ tag: string; openSrc: string; x: number; z: number; opened: boolean }>
}

/** A zone skill the host is resolving: the ground it covers and the blows it has left. */
type Zone = {
  def: SkillDef
  x: number
  z: number
  ticksLeft: number
  interval: number
  timer: number
  caster: string
  weapon: WeaponModifiers
  might: number
  healed: number
}

type Summon = {
  owner: string
  left: number
  attackIn: number
  def: SkillDef
  weapon: WeaponModifiers
  might: number
}

/** A skill a hero cast, as the host remembers it: when, and how many blows it has claimed since. */
type CastRecord = { at: number; hits: number }
const casts = new Map<string, CastRecord>()
const transformedUntil = new Map<string, number>()
/** A blow may be claimed this long after the cast that threw it (a shot's flight, a chain's jumps). */
const CAST_CLAIM_SECONDS = 4
/** Clients report cooldowns a little early at times (their clock, the wire): this much is forgiven. */
const COOLDOWN_SLACK = 1.5

export type RunStatus = { slain: number; total: number; won: boolean; lost: boolean }

let initialized = false
/** The simulation the code below is working on; switched per party on the server. */
let sim: Sim | undefined
/** Client: the one simulation, for our party (or the hub). */
let clientSim: Sim | undefined
/** Client: the run our party is in; the next dungeon load populates for it (none = hub, no enemies). */
let clientRun: { party: string; level: number; diff: number; crowd?: number; chapter?: number } | undefined
/** Headless server: one simulation per running party. */
const sims = new Map<string, Sim>()
let elapsed = 0

/** Feet height on the floor of the simulation in hand (a client's loaded dungeon when there is none). */
function simFloorY(): number {
  return floorY(sim?.style)
}
let noticeSeconds = 0
let defeated = false
/** The local countdown ran out and a `respawn` was sent; cleared by the revive. */
let respawnAsked = false
/** Local target chosen by clicking/tapping an enemy; never sent to the host. */
let selectedEnemy: Enemy | undefined
let heldEnemy: Enemy | undefined
let selectedMarker: Decal | undefined
let aimingMarkerVisible=false
let groundMarker: Decal | undefined
type PlayerApproach = { target: Enemy; moving: boolean; routeKey: string; cells: Array<{ cx: number; cy: number }> }
let playerApproach: PlayerApproach | undefined
/** Half-second glides stay smooth while letting a newer click redirect promptly. */
const PLAYER_APPROACH_STEP = 2.5
const PLAYER_GROUND_STEP = 2.5
const PLAYER_APPROACH_SPEED = 5
type GroundMove = { destination: Vector3; moving: boolean; routeKey: string; cells: Array<{ cx: number; cy: number }> }
let groundMove: GroundMove | undefined
/** Shared by ground movement and enemy approach: never queue competing timed move RPCs. */
let clickMoveInFlight = false
let pendingGroundClick: { at: Vector3; delay: number } | undefined
let lastEnemyPointerAt = -Infinity

export function initializeDungeonEnemies() {
  if (initialized) return
  initialized = true
  setPlayerAttackStartHandler(lockOn)
  setPlayerAttackContactHandler(hitEnemies)
  setPlayerEnemyWithinHandler(enemyWithin)
  if (!isHeadless()) {
    selectedMarker = createDecal('ring')
    groundMarker = createDecal('ring')
  }
  setProjectileTargets(projectileTargets)
  setMultiplayerHandlers({
    hitEnemy: applyRemoteHit,
    shot: (p) => {
      if (samePhase(p.id)) presentRemoteShot(p)
    },
    hitPlayer: (hit) => {
      if (hit.id !== localAddress() && !hit.blocked && !hit.dodged) noteAllyHealth(hit.id, hit.health)
      applyHeroHit(hit)
    },
    heal: (id, amount, health) => {
      if(!isHeadless()&&amount>0&&samePhase(id)){const follow=()=>id===localAddress()?getPlayerCombatPose()?.position:heroPosition(id);const pos=follow();if(pos)healingPlus(pos,follow)}
      if (id === localAddress()) healPlayer(amount, health)
      else {
        noteAllyHealth(id, health)
        if (samePhase(id)) presentRemoteHeal(id, amount)
      }
    },
    revive: (id, health, inPlace) => {
      if (id === localAddress()) recoverPlayer(inPlace)
      else {
        // Back on their feet at full: the health is the ceiling until the next vitals says otherwise.
        noteAllyHealth(id, health, health)
        if (samePhase(id)) presentRemoteRevive(id)
      }
    },
    vitals: (id, health, max) => {
      if (id !== localAddress()) {
        noteAllyHealth(id, health, max)
        return
      }
      const change = reconcilePlayerHealth(health)
      if (change === 'died') onLocalDefeated()
      else if (change === 'revived') recoverPlayer()
    },
    // Another party's blows, landed in these same metres but in their own run, stay unseen and unheard.
    impact: (p, from) => { if (samePhase(from)) presentImpact(p) },
    hitSkill: applyRemoteSkillHit,
    skillCast: (id, skill, x, z, yaw) => {
      const def = skillById(skill)
      if (!def) return
      if (isHost()) hostSkillCast(id, def, x, z, yaw)
      // Our own cast was played as it happened; another hero's plays now, if they fight beside us.
      if (!isHeadless() && (id !== localAddress() || pvpActive()) && samePhase(id)) {
        presentSkillCast(id, def, Vector3.create(x, simFloorY(), z), yaw)
      }
    },
    buff: (id, skill, might, toughness, seconds) => {
      noteBuff(id, skill, might, toughness, seconds)
      if (!isHeadless() && seconds > 0 && samePhase(id)) presentBuff(id, skill, seconds)
    },
    enemies: applyEnemySnapshots,
    enemyFx: (fx) => {
      if (clientSim && fx.party === clientSim.party) presentEnemyFx(fx)
    },
    loot: grantLoot,
    join: (id) => {
      for (const s of sims.values()) {
        sim = s
        publishEnemies(s.party, enemySnaps(true), id)
      }
    }
  })
  engine.addSystem(updateEnemies)
  onDungeonLoaded(populate)
}

export function getWorldRivalState(): Readonly<WorldRivalState> {
  return state
}

/** Client: another hero is in our party (or with us in the hub), so their fight is ours to show. */
function samePhase(id: string): boolean {
  const phase = partyOf(localAddress())
  const mine = phase.startsWith('pvp:') ? phase : clientSim?.party ?? HUB
  // The host's own blows (a zone's ticks) are stamped with the party they fell in.
  if (id.startsWith('zone:')) return id.slice(5) === mine
  return partyOf(id) === mine
}

/** Re-spawn any enemy whose avatar failed to load. */
export function retryWorldRival() {
  if (state.phase !== 'error' || !clientSim) return
  sim = clientSim
  const failed = sim.enemies.filter((e) => e.loading === 'error')
  for (const e of failed) {
    const fresh = spawnEnemy(e.home, e.archetype, e.boss)
    despawn(e)
    sim.enemies[sim.enemies.indexOf(e)] = fresh
  }
  state.phase = 'loading'
}

// --- runs (server) -------------------------------------------------------------

/**
 * Server: start simulating a party's run. The layout is generated here from the
 * level's seed, the same way every member's client builds it. A client hosting
 * its own fight (solo fallback) simulates through its one client sim instead.
 */
export function createRunSim(party: string, levelId: number, diffId: number, crowd = 0, chapter = 0) {
  if (!isHeadless()) return
  destroyRunSim(party)
  const level = levelById(levelId)
  const style = STYLES[level.style]
  const dungeon = authoredLayout(style) ?? generateDungeon(runSeed(level, chapter), styleGeneratorOptions(style))
  const s = createSim(party, level, difficultyById(diffId), dungeon, style, true, crowd, chapter)
  sims.set(party, s)
  console.log(`[Server] run ${party}: level ${level.id + 1} "${level.name}" (${s.diff.name}), ${s.enemies.length} enemies`)
}

export function destroyRunSim(party: string) {
  const s = sims.get(party)
  if (!s) return
  for (const e of s.enemies) despawn(e)
  destroyGates(s)
  sims.delete(party)
  simFaults.delete(party)
  if (sim === s) sim = undefined
}

/**
 * Host: retune a run's boss to the crowd (the Rising's Demon grows as heroes
 * arrive): a new ceiling, keeping the share of health he has left, and a
 * multiplier on every blow the run's enemies land.
 */
export function tuneRunBoss(party: string, maxHealth: number, damageMul: number) {
  const s = simFor(party)
  if (!s) return
  s.damageScale = s.level.damage * s.diff.damage * damageMul
  for (const e of s.enemies) {
    if (!e.boss || e.dead) continue
    const share = e.maxHealth > 0 ? e.health / e.maxHealth : 1
    e.maxHealth = Math.max(1, Math.round(maxHealth * (s.gauntlet?.stages[e.stage]?.risingHealthShare ?? 1)))
    e.health = Math.max(1, Math.round(e.maxHealth * share))
  }
}

/** Host: hold a run's first wave back this long after a hero steps in (the Rising's Demon wakes a moment after the move). */
export function holdRun(party: string, seconds: number) {
  const s = simFor(party)
  if (s?.gauntlet) s.gauntlet.hold = Math.max(0, seconds)
}

/** Host: the damage the run's heroes have put on its boss so far. */
export function runDealt(party: string): number {
  return Math.round(simFor(party)?.dealt ?? 0)
}

/** Host: the run's boss, for the raid HUD and the logs. */
export function runBoss(party: string): { name: string; health: number; max: number; awake: boolean; dead: boolean } | undefined {
  const s = simFor(party)
  const boss = s?.enemies.find((e) => e.boss && !e.dead && !e.asleep) ?? s?.enemies.find((e) => e.boss && !e.dead) ?? s?.enemies.filter((e) => e.boss).pop()
  if (!boss) return undefined
  return { name: boss.archetype.name, health: boss.health, max: boss.maxHealth, awake: !boss.asleep, dead: boss.dead }
}

/** Where a party's run stands; undefined when nothing is simulated for it here. */
export function runStatus(party: string): RunStatus | undefined {
  const s = sims.get(party) ?? (clientSim?.party === party ? clientSim : undefined)
  if (!s) return undefined
  return { slain: s.slain, total: s.enemies.length, won: s.won, lost: s.lost }
}

/** Client: the run the next dungeon load is for. Undefined means the hub: the layout, no enemies. */
export function setClientRun(run: { party: string; level: number; diff: number; crowd?: number; chapter?: number } | undefined) {
  clientRun = run
}

function simFor(party: string): Sim | undefined {
  return sims.get(party) ?? (clientSim?.party === party ? clientSim : undefined)
}

// --- population --------------------------------------------------------------

function archetypesFor(roster: Roster, kind: RoomKind | undefined, index: number, extra: number): Archetype[] {
  switch (kind) {
    case 'boss': return [roster.boss]
    case 'combat': {
      const pair = index % 2 === 0 ? [roster.striker, roster.scout] : [roster.scout, roster.striker]
      if (roster.posted && index === 0) pair[0] = roster.posted
      for (let i = 0; i < extra; i++) pair.push(i % 2 === 0 ? roster.guard : roster.striker)
      return pair
    }
    case 'treasure': return [roster.guard]
    default: return [index % 2 === 0 ? roster.scout : roster.striker]
  }
}

/** Just inside the room's first doorway, facing out — the posted knight's post. */
function postedDoorHome(dungeon: Dungeon, room: { x: number; y: number; w: number; h: number }, style: DungeonStyle): CombatPose | undefined {
  const door = dungeon.doors.find((d) => d.x >= room.x && d.x < room.x + room.w && d.y >= room.y && d.y < room.y + room.h)
  if (!door) return undefined
  const m = edgeMidpoint(style, door)
  const inward = sideInward(door.side)
  return {
    position: Vector3.create(m.x + inward.x * (style.tile * 0.38), simFloorY(), m.z + inward.z * (style.tile * 0.38)),
    facing: (sideYaw(door.side) * Math.PI) / 180
  }
}

/** Client: a dungeon was (re)built; the one client sim follows it. */
function populate(dungeon: Readonly<DungeonState>) {
  cancelGroundMove()
  clearSelectedEnemy()
  if (clientSim) {
    for (const e of clientSim.enemies) despawn(e)
    destroyGates(clientSim)
    clientSim = undefined
  }
  clearLoot()
  clearProjectiles()
  clearZoneFx()
  clearBogTraps()
  clearCoastTraps()
  clearBogFx()
  clearCryptFx()
  defeated = false
  respawnAsked = false
  state.respawnSeconds = 0
  if (!dungeon.dungeon) return
  const run = clientRun
  clientSim = run
    ? createSim(run.party, levelById(run.level), difficultyById(run.diff), dungeon.dungeon, dungeon.style, true, run.crowd ?? 0, run.chapter ?? 0)
    : createSim(HUB, HUB_LEVEL, difficultyById(0), dungeon.dungeon, dungeon.style, false)
  sim = clientSim
  state.total = sim.enemies.length
  state.phase = sim.enemies.length ? 'loading' : 'idle'
  state.message = ''
  if (run && dungeon.style.id === 'bog') {
    buildBogTraps()
    buildBogFx()
  }
  if (run && dungeon.style.id === 'coast') buildCoastTraps(simFloorY())
  if (run && isCryptKit(dungeon.style.id)) buildCryptFx(dungeon.style.id === 'yard' ? 'yard' : 'crypt')
}

function createSim(
  party: string, level: LevelDefinition, diff: DifficultyDefinition, dungeon: Dungeon, style: DungeonStyle, withEnemies: boolean, crowd = 0, chapter = 0
): Sim {
  // A ladder run's `crowd` is the party that walked in; the Rising's is the server's crowd, sized its own way below.
  const rising = party === RISING_PARTY
  const streamerRaid = rising && chapter === STREAMER_RAID_CHAPTER
  const band = rising || party === RAID_PARTY ? { extra: 0, health: 1, damage: 1 } : partyScaling(crowd)
  // The first Easy dungeon is an onboarding run, including its Warden and Warlord.
  // Apply on both host and client; never change global Easy or event balance.
  const beginner = !rising && party !== RAID_PARTY && level.id === 0 && diff.id === 0
  const soloHelp = beginner && crowd <= 1 ? 0.8 : 1
  const beginnerHealth = beginner ? 0.45 * soloHelp : 1
  const beginnerDamage = beginner ? 0.25 * soloHelp : 1
  const s: Sim = {
    party, level, diff, dungeon, style, enemies: [],
    blockedEdges: new Set(), doorEdges: new Set(),
    graceSeconds: 1.2, paused: true, bossDropGiven: false, snapshotAge: 0, fullSnapshotAge: 3, lastSnapshots: new Map(),
    damageScale: level.damage * diff.damage * band.damage * beginnerDamage * (streamerRaid ? STREAMER_RAID_DAMAGE : 1), coinScale: level.coins * diff.coins,
    slain: 0, won: false, lost: false, dealt: 0, traps: [], trapKills: 0, zones: [], summons: [], shells: [], bursts: [], chests: []
  }
  indexEdges(s)
  if (!withEnemies) return s
  ;(dungeon.furniture ?? []).forEach((f, i) => {
    const open = openedChestId(f.id)
    if (!open) return
    const c = cellCenter(style, f.x, f.y)
    s.chests.push({ tag: f.tag ?? chestTag(i), openSrc: KIT[open].src, x: c.x, z: c.z, opened: false })
  })
  if (style.id === 'bog') s.bogTraps = createBogTrapHost()
  if (style.id === 'coast') s.coastTraps = createCoastTrapHost()
  const previous = sim
  sim = s
  const healthScale = level.health * diff.health * band.health * beginnerHealth * (streamerRaid ? 0.55 : 1)
  // Chapter IV reuses the Crypt map with event-only waves; earlier chapters retain the yard.
  // The Trial is the yard with the first chapter's master alone in it (src/shared/levels.ts TRIAL_LEVEL).
  const trial = !rising && level.id === TRIAL_LEVEL.id
  // The Long Night's chapter, when this is one of its maps; in its last, Krampus himself holds the gorge.
  const quest = !rising && style.floorTraps ? QUEST_CHAPTERS[chapter - 1] : undefined
  const roster = rising ? risingRoster(chapter) : trial ? risingRoster(1) : quest?.finale ? { ...rosterFor(style.id), boss: QUEST_KRAMPUS } : rosterFor(style.id)
  const stages = streamerRaid ? streamerRaidStages(crowd) : rising ? (chapter >= 4 ? risingCryptStages(crowd) : risingStages(risingAddsPerRaise(crowd))) : trial ? trialStages() : sizedStages(stagesFor(style.id), crowd)
  if (stages) {
    spawnGauntlet(s, stages, roster, healthScale, diff.extra + band.extra)
    if (streamerRaid) for (const enemy of s.enemies) {
      if (enemy.boss) enemy.health = enemy.maxHealth = streamerRaidBossHealth(crowd)
    }
    if (trial) for (const enemy of s.enemies) {
      if (enemy.boss) enemy.health = enemy.maxHealth = TRIAL_BOSS_HEALTH
    }
    sim = previous ?? s
    return s
  }
  // Spawn points come straight from the rooms, so the server and every member
  // enumerate the same enemies in the same order (the snapshot index).
  let index = 0
  for (const room of dungeon.rooms) {
    for (const [ex, ey] of room.enemies) {
      const c = cellCenter(style, ex, ey)
      const boss = room.kind === 'boss'
      archetypesFor(roster, room.kind, index, diff.extra + band.extra).forEach((archetype, j) => {
        // Pairs stand a stride apart, still on floor; face the entrance (+Z) so patrols greet the player.
        const offset = j === 0 ? 0 : j === 1 ? 1.6 : -1.6
        const x = simFloor(c.x + offset, c.z) ? c.x + offset : c.x
        let home: CombatPose = { position: Vector3.create(x, simFloorY(), c.z), facing: 0 }
        if (archetype.posted) {
          const posted = postedDoorHome(dungeon, room, style)
          if (posted) home = posted
        }
        const e = spawnEnemy(home, archetype, boss)
        e.maxHealth = Math.round(archetype.health * healthScale)
        e.health = e.maxHealth
        s.enemies.push(e)
      })
      index++
    }
    if (style.trap) {
      for (const [tx, ty] of room.traps) {
        const c = cellCenter(style, tx, ty)
        s.traps.push({ x: c.x, z: c.z, radius: 1.15, damage: Math.round(18 * s.damageScale), cool: 0 })
      }
    } else if (style.floorTraps) {
      // The Long Night's rune traps, in the order the clients build them (src/frostTraps.ts).
      for (const [tx, ty] of room.traps) {
        const c = cellCenter(style, tx, ty)
        s.traps.push({ x: c.x, z: c.z, radius: FROST_TRAP.radius, damage: Math.round(FROST_TRAP.damage * s.damageScale), cool: 0, snare: true })
      }
    }
  }
  // The Long Night: raiders lying in wait at each captive's camp, asleep and unseen until that captive is freed
  // (questAmbush). Last in the list, so everyone else keeps their index.
  if (quest) {
    questCamps(dungeon.rooms.filter((r) => r.kind === 'combat'), quest.captives.length).forEach((room, captive) => {
      const c = cellCenter(style, room.x + (room.w - 1) / 2, room.y + (room.h - 1) / 2)
      ;[roster.striker, roster.scout, roster.guard].slice(0, QUEST_AMBUSH).forEach((archetype, j) => {
        const x = c.x + (j % 2 === 0 ? -2.4 : 2.4)
        const z = c.z + 2.6
        const on = simFloor(x, z)
        const e = spawnEnemy({ position: Vector3.create(on ? x : c.x, simFloorY(), on ? z : c.z), facing: Math.PI }, archetype, false)
        e.maxHealth = Math.round(archetype.health * healthScale)
        e.health = e.maxHealth
        e.asleep = true
        e.ambush = captive
        s.enemies.push(e)
      })
    })
  }
  sim = previous ?? s
  return s
}

// --- the gauntlet -----------------------------------------------------------------

/** The roster's guard grown into a room's sole occupant. */
function wardenOf(roster: Roster, name: string): Archetype {
  const g = roster.guard
  return {
    ...g, name, health: Math.round(g.health * 4.5), scale: g.scale * 1.2, damageScale: g.damageScale * 1.3, aggro: 9, speed: g.speed * 1.05,
    profile: { ...g.profile, blockChance: 0.3, pace: 1.0 }
  }
}

function unitArchetype(unit: WaveUnit, roster: Roster, stage: Stage): Archetype {
  switch (unit) {
    case 'boss': return stage.risingChapter ? risingRoster(stage.risingChapter).boss : roster.boss
    case 'warden': return wardenOf(roster, stage.name.replace(/^The /, ''))
    case 'guard': return roster.guard
    case 'scout': return roster.scout
    case 'archer': return roster.archer ?? roster.scout
    case 'bomber': return roster.bomber ?? roster.scout
    case 'shaman': return roster.shaman ?? roster.striker
    case 'totem': return roster.totem ?? roster.scout
    case 'beast': return roster.beast ?? wardenOf(roster, stage.name.replace(/^The /, ''))
    case 'gunner': return roster.gunner ?? roster.scout
    case 'tentacle': return roster.tentacle ?? wardenOf(roster, stage.name.replace(/^The /, ''))
    case 'mate': return roster.mate ?? wardenOf(roster, 'First Mate')
    default: return roster.striker
  }
}

/** Where a stage gun's gunner stands (behind the breech) and which way he faces (down the barrel); yaw 0 points north, -Z. */
function gunnerPost(gun: StageGun): CombatPose {
  const yaw = (gun.yaw * Math.PI) / 180
  return { position: Vector3.create(gun.x + Math.sin(yaw) * 1.5, simFloorY(), gun.z + Math.cos(yaw) * 1.5), facing: yaw + Math.PI }
}

/** A stage gun's muzzle, a little up the barrel from where the piece stands. */
function gunMuzzle(gun: StageGun): Vector3 {
  const yaw = (gun.yaw * Math.PI) / 180
  return Vector3.create(gun.x - Math.sin(yaw) * 1.2, simFloorY() + 1.0, gun.z - Math.cos(yaw) * 1.2)
}

/** A stage sized to the party (`swarm`) gets its one wave written out for this crowd; the host and every member size it from the same run record. */
function sizedStages(stages: readonly Stage[] | undefined, crowd: number): readonly Stage[] | undefined {
  if (!stages) return undefined
  return stages.map((stage) => {
    if (!stage.swarm) return stage
    const n = Math.max(stage.swarm.min, stage.swarm.perHero * Math.max(1, crowd))
    return { ...stage, waves: [Array.from({ length: n }, () => stage.swarm!.unit)] }
  })
}

/** How far a gauntlet enemy will chase from where it arrived: the whole room and the corridor beyond. */
const GAUNTLET_LEASH = 30

/**
 * Every enemy of every wave is spawned up front, asleep, so the snapshot index
 * is the same on the host and every member; a wave is woken when its turn comes.
 */
function spawnGauntlet(s: Sim, stages: readonly Stage[], roster: Roster, healthScale: number, extra: number) {
  s.gauntlet = {
    stages, waveTimer: 0, gates: [], gunCool: {}, burstIn: 4, introShown: new Set(), introAt: {},
    freeRoam: s.style.id === 'coast' && COAST_UNGATED_FOR_TESTING, waveTimers: {}
  }
  // The bodies of the first two fights on the path are loaded now, the rest as the party nears them (dressAhead).
  const early = new Set<number>()
  stages.forEach((stage, si) => { if (!stage.optional && early.size < 2) early.add(si) })
  stages.forEach((stage, si) => {
    // The stage's gunners take its guns in order, across its waves; its tentacles the rails the same way.
    let nextGun = 0
    let nextRail = 0
    stage.waves.forEach((wave, wi) => {
      const units: WaveUnit[] = wave.filter((unit) => unit !== 'totem' || roster.totem)
      // Harder settings add to every wave of grunts, never to a warden or the Warlord alone, unless the stage is `crewed`.
      if (stage.kind === 'combat' || stage.crewed) for (let i = 0; i < extra; i++) units.push(i % 2 === 0 ? 'striker' : 'scout')
      const places = wavePlaces(stage, units.length)
      units.forEach((unit, k) => {
        // A tentacle's leash is the whole room: it cannot walk, so the dive has to be allowed to find anyone in it.
        const archetype = { ...unitArchetype(unit, roster, stage), leash: Math.max(GAUNTLET_LEASH, roster.boss.leash, unit === 'tentacle' ? 70 : 0) }
        const rail = unit === 'tentacle' && stage.rails ? stage.rails[nextRail++ % stage.rails.length] : undefined
        const at = unit === 'boss' && stage.bossAt ? stage.bossAt : rail ?? stage.spots?.[wi]?.[k] ?? places[k]
        const c = cellCenter(s.style, at[0], at[1])
        // Face the door the party comes in by (facing 0 looks along +Z, south; PI/2 along +X).
        const entryYaw = stage.entry === 's' ? 0 : stage.entry === 'n' ? Math.PI : stage.entry === 'w' ? -Math.PI / 2 : Math.PI / 2
        let home: CombatPose = { position: Vector3.create(c.x, simFloorY(), c.z), facing: entryYaw }
        const gun = unit === 'gunner' && stage.guns && nextGun < stage.guns.length ? nextGun++ : -1
        if (gun >= 0) home = gunnerPost(stage.guns![gun])
        const e = spawnEnemy(home, archetype, unit === 'boss', !early.has(si) || (isMobile() && (wi > 0 || si !== Math.min(...early))))
        e.maxHealth = Math.round(archetype.health * healthScale)
        e.health = e.maxHealth
        if (s.party === RISING_PARTY && stage.risingChapter && unit === 'totem') {
          e.archetype = { ...e.archetype, name: 'Soul Anchor' }
        }
        e.asleep = true
        e.stage = si
        e.wave = wi
        e.gun = gun
        e.warden = unit === 'warden'
        if (unit === 'boss' && stage.lives) e.lives = stage.lives
        s.enemies.push(e)
      })
    })
    if (!isHeadless()) {
      const gates = stage.gates ?? (stage.gate ? [stage.gate] : [])
      for (const gate of gates) s.gauntlet!.gates.push(buildGate(s, si, gate))
    }
  })
}

/** A portcullis of dark iron across a doorway, with a collider, until the stage is cleared. */
function buildGate(s: Sim, stage: number, gate: [[number, number], [number, number]]): Gate {
  const [[x, y], [bx, by]] = gate
  const side: Side = by < y ? 'n' : by > y ? 's' : bx < x ? 'w' : 'e'
  const m = edgeMidpoint(s.style, { x, y, side })
  const opening = DOOR_OPENINGS[s.style.door] ?? { width: 3.8, height: 4.5 }
  const crypt = isCryptKit(s.style.id)
  // The authored crypt arches flare outside the nominal gameplay opening.
  const width = opening.width * (crypt ? 2 : 1)
  const height = opening.height * (crypt ? 1.08 : 1)
  const entity = engine.addEntity()
  Transform.create(entity, {
    position: Vector3.create(m.x, simFloorY() + height / 2, m.z),
    rotation: Quaternion.fromEulerDegrees(0, sideYaw(side), 0),
    scale: Vector3.create(width, height, 0.3)
  })
  MeshCollider.setBox(entity, ColliderLayer.CL_PHYSICS | ColliderLayer.CL_POINTER)
  if (crypt) {
    const ward = buildSpectralGate(entity)
    return { stage, entity, parts: ward.parts, visual: ward.visual, open: false }
  }

  MeshRenderer.setBox(entity)
  // The fortress bars its doors with dark iron; the pass seals its arches with ice; the goblins drop a spiked log gate; the crypt's are warded with grave-light.
  Material.setPbrMaterial(entity, s.style.id === 'pass'
    ? { albedoColor: Color4.create(0.62, 0.8, 0.95, 0.82), emissiveColor: Color3.create(0.25, 0.45, 0.7), emissiveIntensity: 0.9, metallic: 0.1, roughness: 0.15, transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND }
    : s.style.id === 'bog'
      ? { albedoColor: Color4.create(0.3, 0.22, 0.12, 1), emissiveColor: Color3.create(0.25, 0.6, 0.12), emissiveIntensity: 0.8, metallic: 0.05, roughness: 0.9 }
      : s.style.id === 'coast'
        ? { albedoColor: Color4.create(0.34, 0.26, 0.16, 1), emissiveColor: Color3.create(0.1, 0.5, 0.45), emissiveIntensity: 0.7, metallic: 0.05, roughness: 0.85 }
        : { albedoColor: Color4.create(0.16, 0.14, 0.15, 1), emissiveColor: Color3.create(0.6, 0.08, 0.03), emissiveIntensity: 1.4, metallic: 0.7, roughness: 0.55 })
  return { stage, entity, parts: [], open: false }
}

/** Layered grave-light, iron ribs and rising motes: the Rising's ward from the film, built cheaply from primitives. */
function buildSpectralGate(root: Entity): { parts: Entity[]; visual: Entity } {
  const parts: Entity[] = []
  const visual = engine.addEntity()
  parts.push(visual)
  Transform.create(visual, { parent: root })
  const addBox = (x: number, y: number, w: number, h: number, glow: boolean, roll = 0) => {
    const e = engine.addEntity()
    parts.push(e)
    Transform.create(e, {
      parent: visual, position: Vector3.create(x, y, glow ? -0.18 : 0),
      rotation: Quaternion.fromEulerDegrees(0, 0, roll), scale: Vector3.create(w, h, glow ? 0.35 : 0.58)
    })
    MeshRenderer.setBox(e)
    Material.setPbrMaterial(e, glow ? {
      albedoColor: Color4.create(0.08, 0.75, 0.34, 0.82),
      emissiveColor: Color3.create(0.18, 1, 0.42), emissiveIntensity: 4.2,
      metallic: 0, roughness: 0.22, transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false
    } : {
      albedoColor: Color4.create(0.025, 0.055, 0.038, 1),
      emissiveColor: Color3.create(0.04, 0.36, 0.14), emissiveIntensity: 1.8,
      metallic: 0.82, roughness: 0.3, castShadows: false
    })
  }

  const veil = engine.addEntity()
  parts.push(veil)
  Transform.create(veil, { parent: visual, position: Vector3.create(0, 0, -0.42), scale: Vector3.create(1.02, 1.02, 1) })
  MeshRenderer.setPlane(veil)
  Material.setPbrMaterial(veil, {
    texture: Material.Texture.Common({ src: 'images/fx/smoke_01.png' }),
    emissiveTexture: Material.Texture.Common({ src: 'images/fx/smoke_01.png' }),
    albedoColor: Color4.create(0.12, 0.9, 0.42, 0.34),
    emissiveColor: Color3.create(0.08, 1, 0.35), emissiveIntensity: 3.2,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false
  })

  // Heavy outer frame and uneven prison ribs keep the ward readable against the pale crypt.
  addBox(-0.49, 0, 0.045, 1.04, false)
  addBox(0.49, 0, 0.045, 1.04, false)
  addBox(0, 0.49, 1.02, 0.035, false)
  addBox(0, -0.49, 1.02, 0.035, false)
  for (let i = -4; i <= 4; i++) addBox(i * 0.105, 0, 0.018, 0.97, false, i % 2 === 0 ? -2 : 2)
  addBox(0, 0.27, 0.94, 0.015, false, -1.5)
  addBox(0, -0.25, 0.94, 0.015, false, 1.5)

  // A broken rune sigil and diagonal currents make it magical rather than a tinted wall.
  addBox(-0.1, 0.03, 0.018, 0.36, true, 42)
  addBox(0.1, 0.03, 0.018, 0.36, true, -42)
  addBox(-0.23, -0.08, 0.012, 0.48, true, -24)
  addBox(0.24, 0.12, 0.012, 0.43, true, 27)

  // Two heavy chains hang from the arch. Alternating links catch the green light as the ward shudders.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const y = 0.4 - i * 0.12
      const x = side * (0.39 - Math.sin(i * 1.7) * 0.018)
      const roll = (i % 2 === 0 ? 28 : -28) * side
      addBox(x, y, 0.026, 0.105, false, roll)
      addBox(x + side * 0.018, y - 0.055, 0.012, 0.055, true, -roll)
    }
  }

  const motes = engine.addEntity()
  parts.push(motes)
  Transform.create(motes, { parent: visual, position: Vector3.create(0, -0.42, -0.7) })
  ParticleSystem.create(motes, {
    texture: { src: 'images/fx/sparkle.png' },
    blendMode: 1 as PBParticleSystem_BlendMode,
    rate: 28, maxParticles: 60, lifetime: 2.8, gravity: 0,
    initialSize: { start: 0.025, end: 0.065 },
    sizeOverTime: { start: 0.3, end: 1.1 },
    initialColor: { start: Color4.create(0.35, 1, 0.5, 1), end: Color4.create(0.08, 0.7, 0.3, 0.85) },
    colorOverTime: { start: Color4.create(1, 1, 1, 0), end: Color4.create(1, 1, 1, 0) },
    initialVelocitySpeed: { start: 0.08, end: 0.22 },
    additionalForce: Vector3.create(0, 0.24, 0),
    shape: ParticleSystem.Shape.Box({ size: Vector3.create(0.9, 0.7, 0.3) }),
    active: true, loop: true, prewarm: true, playbackState: 0 as PBParticleSystem_PlaybackState
  })

  const smoke = engine.addEntity()
  parts.push(smoke)
  Transform.create(smoke, { parent: visual, position: Vector3.create(0, -0.32, -0.55) })
  ParticleSystem.create(smoke, {
    texture: { src: 'images/fx/smoke_01.png' },
    blendMode: 0 as PBParticleSystem_BlendMode,
    rate: 5, maxParticles: 14, lifetime: 3.5, gravity: 0,
    initialSize: { start: 0.08, end: 0.18 },
    sizeOverTime: { start: 0.5, end: 1.4 },
    initialColor: { start: Color4.create(0.08, 0.75, 0.28, 0.28), end: Color4.create(0.22, 1, 0.45, 0.18) },
    colorOverTime: { start: Color4.create(1, 1, 1, 0), end: Color4.create(1, 1, 1, 0) },
    initialVelocitySpeed: { start: 0.02, end: 0.09 },
    additionalForce: Vector3.create(0.025, 0.12, 0),
    shape: ParticleSystem.Shape.Box({ size: Vector3.create(0.95, 0.75, 0.2) }),
    active: true, loop: true, prewarm: true, playbackState: 0 as PBParticleSystem_PlaybackState
  })

  const light = engine.addEntity()
  parts.push(light)
  Transform.create(light, { parent: visual, position: Vector3.create(0, 0, -1.2) })
  LightSource.create(light, {
    type: LightSource.Type.Point({}), color: Color3.create(0.22, 1, 0.42),
    intensity: 3.5, range: 9, shadow: false, active: true
  })
  return { parts, visual }
}

function tickSpectralGates(s: Sim) {
  for (let i = 0; i < (s.gauntlet?.gates.length ?? 0); i++) {
    const gate = s.gauntlet!.gates[i]
    if (!gate.visual || gate.open) continue
    const t = Transform.getMutable(gate.visual)
    const seed = i * 1.73
    // Uneven high-frequency movement reads as restrained supernatural force, not a swaying prop.
    t.position.x = Math.sin(elapsed * 15 + seed) * 0.004 + Math.sin(elapsed * 31 + seed) * 0.0015
    t.position.y = Math.sin(elapsed * 19 + seed * 2) * 0.0025
    t.rotation = Quaternion.fromEulerDegrees(0, 0, Math.sin(elapsed * 13 + seed) * 0.32)
  }
}

function openGate(g: Gate) {
  if (g.open) return
  g.open = true
  MeshCollider.deleteFrom(g.entity)
  const t = Transform.get(g.entity)
  const from = { ...t.position }
  // Iron lifts; ice and the crypt's ward drop into the ground.
  const crypt = !!sim && isCryptKit(sim.style.id)
  const sinks = sim?.style.id === 'pass' || crypt
  Tween.setMove(g.entity, from, Vector3.create(from.x, from.y + (sinks ? -(t.scale.y + 0.2) : 4.8), from.z), 1400, EasingFunction.EF_EASEINQUAD)
  fxSound(sim?.style.id === 'pass' ? 'hit_heavy' : crypt ? 'heal' : 'thunk_wood', 0.7)
}

function destroyGates(s: Sim) {
  if (!s.gauntlet) return
  for (const g of s.gauntlet.gates) {
    for (const part of g.parts) engine.removeEntity(part)
    engine.removeEntity(g.entity)
  }
  s.gauntlet.gates = []
}

/** Everything of a stage that has arrived is down, and nothing is left to arrive. */
function stageCleared(s: Sim, stage: number): boolean {
  return s.enemies.every((e) => e.stage !== stage || e.dead)
}

/** The stage the party is on: the first on the path not yet cleared (an optional islet's fight never holds it). */
function currentStage(s: Sim): number {
  const stages = s.gauntlet?.stages ?? []
  for (let i = 0; i < stages.length; i++) if (!stages[i].optional && !stageCleared(s, i)) return i
  return stages.length
}

/** The stages the host is running: the one on the path plus any optional fight still standing; roaming a map under test, every uncleared one. */
function liveStages(s: Sim): number[] {
  const g = s.gauntlet
  if (!g) return []
  const live: number[] = []
  const si = currentStage(s)
  for (let i = 0; i < g.stages.length; i++) {
    if (stageCleared(s, i)) continue
    if (g.freeRoam || i === si || g.stages[i].optional) live.push(i)
  }
  return live
}

/** Host: call the waves. The first when a hero steps into the room, each next one a breath after the last falls. */
function tickGauntlet(s: Sim, dt: number, fighters: NetFighter[]) {
  const g = s.gauntlet
  if (!g) return
  for (const si of liveStages(s)) tickStage(s, si, dt, fighters)
}

function tickStage(s: Sim, si: number, dt: number, fighters: NetFighter[]) {
  const g = s.gauntlet!
  const mine = s.enemies.filter((e) => e.stage === si)
  const awake = mine.filter((e) => !e.asleep)
  if (awake.length === 0) {
    // Nobody called yet: the first wave arrives when a living hero stands in the room (after any hold the host asked for).
    if (g.hold && g.hold > 0) {
      g.hold -= dt
      return
    }
    const rect = g.stages[si].rect
    const inside = fighters.some((f) => {
      const { cx, cy } = simCell(f.position.x, f.position.z)
      return f.health > 0 && cx >= rect.x && cx < rect.x + rect.w && cy >= rect.y && cy < rect.y + rect.h
    })
    if (!inside) return
    const stage = g.stages[si]
    if (s.party === RISING_PARTY && (stage.risingChapter ?? 0) > 1) {
      if (g.introAt[si] === undefined) {
        // Eight-second film plus bounded loading and title card; no enemies wake during it.
        g.introAt[si] = elapsed + 30
        emitEnemyFx({ kind: 'rising_stage', i: -1, j: stage.risingChapter!, x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, r: 0 })
        return
      }
      if (elapsed < g.introAt[si]) return
    }
    if (stage.intro === 'kraken') {
      // The Kraken shows itself first: its arms come up all over the islet for the party to see, and only then does it fight.
      if (g.introAt[si] === undefined) {
        g.introAt[si] = elapsed + KRAKEN_INTRO_SECONDS
        const c = cellCenter(s.style, stage.rect.x + (stage.rect.w - 1) / 2, stage.rect.y + (stage.rect.h - 1) / 2)
        emitEnemyFx({ kind: 'kraken_intro', i: -1, j: -1, x: c.x, y: simFloorY(), z: c.z, tx: 0, ty: 0, tz: 0, r: KRAKEN_SHOW_RADIUS })
        return
      }
      if (elapsed < g.introAt[si]) return
    }
    wakeWave(s, si, 0)
    g.waveTimers[si] = 0
    return
  }
  // Bogmaw's King calls his later waves himself, by the gong, as he is worn down; the Lich raises his.
  if ((s.style.id === 'bog' || isCryptKit(s.style.id)) && g.stages[si].kind === 'boss') {
    tickGong(s, si, mine, awake, dt)
    return
  }
  if (awake.some((e) => !e.dead)) {
    g.waveTimers[si] = 0
    return
  }
  const nextWave = Math.max(...awake.map((e) => e.wave)) + 1
  if (nextWave >= g.stages[si].waves.length) return
  g.waveTimers[si] = (g.waveTimers[si] ?? 0) + dt
  if (g.waveTimers[si] >= WAVE_GAP_SECONDS) {
    wakeWave(s, si, nextWave)
    g.waveTimers[si] = 0
  }
}

function wakeWave(s: Sim, stage: number, wave: number) {
  for (const e of s.enemies) if (e.stage === stage && e.wave === wave && e.asleep) wake(e)
  const st = s.gauntlet?.stages[stage]
  if (isHost() && st) console.log(`[Server] run ${s.party}: ${st.name}, wave ${wave + 1}/${st.waves.length}`)
  if (!isHost() || !st) return
  if (wave === 0 && st.intro === 'deck') beginCrewIntro(s, stage, DECK_INTRO_SECONDS, wave)
  else if (wave === 0 && st.intro === 'cave') beginCrewIntro(s, stage, CAVE_INTRO_SECONDS, wave)
  // A warden's wave stands behind him for his intro (not in the Rising, whose crowd is not held for anyone).
  else if (st.waves[wave]?.includes('warden') && s.party !== RISING_PARTY) beginCrewIntro(s, stage, WARDEN_INTRO_SECONDS, wave)
}

/** How long a warden's intro holds his wave (src/cinematics.ts playWardenIntro runs as long). */
const WARDEN_INTRO_SECONDS = 4.2

/** How long the deck's captain and crew hold their intro before the fight (src/cinematics.ts playDeckIntro runs as long). */
const DECK_INTRO_SECONDS = 6.2
/** How long the battery's gun captain holds his crew while the party is shown the guns (src/cinematics.ts playBatteryIntro); the first gun fires as it ends. */
const CAVE_INTRO_SECONDS = 6.4
/** How long the Kraken's show runs before its arms come up to fight (src/cinematics.ts playKrakenIntro), and how far from the islet's middle its arms stand in it. */
const KRAKEN_INTRO_SECONDS = 7.5
const KRAKEN_SHOW_RADIUS = 8
/** The crew's cheer: the blade swung up over the head (the sword pack's heavy flourish, 2.03 s, or the idle flourish, 1.77 s), then the gap before the next. */
const CHEER_GAP = 0.4

/**
 * Host: a crew's intro. Every blade of the stage's first wave stands where it is for the shot (the gunners stay at their
 * guns, which hold their fire; the Kraken's arms are not held): a captain draws himself up and flourishes, the rest
 * swing their swords up and roar, twice; the deck's hazard waits too. All of it goes out through the motion snapshots,
 * so the party sees the same cheer whoever hosts.
 */
function beginCrewIntro(s: Sim, si: number, seconds: number, wave: number) {
  const g = s.gauntlet!
  for (const e of s.enemies) {
    if (e.stage !== si || e.wave !== wave || e.dead || e.gun >= 0 || e.archetype.kind === 'tentacle') continue
    e.cheerUntil = elapsed + seconds
    e.cheerNext = elapsed + (e.boss || e.warden ? 0 : 0.9)
  }
  g.burstIn = Math.max(g.burstIn, seconds + 2)
}

/** Host: one standing through the captain's intro. The crew cheer on their beats; the captain rises, flourishes, and holds his menace. */
function tickCheer(e: Enemy, dt: number) {
  if (e.boss || e.warden) {
    // The captain: up (menace_enter, 1.33 s), the blade flourished (1.77 s), then held menacing through his crew's second cheer.
    const t = elapsed - e.cheerNext
    if (t < 1.35) playMotion(e, 'menace_enter')
    else if (t < 3.15) playMotion(e, 'flourish', e.motion !== 'flourish')
    else playMotion(e, 'menace')
  } else if (e.cheerNext <= elapsed) {
    // Every other man swings the big flourish, the rest the quick one, so the line's blades go up in a ragged cheer.
    const cheer: EquipmentMotion = enemyIndex(e) % 2 === 0 ? 'flourish_heavy' : 'flourish'
    const seconds = COMBAT_CLIPS[cheer].duration
    if (e.motion === cheer) {
      playMotion(e, 'combat_idle')
      e.cheerNext = elapsed + CHEER_GAP
    } else if (elapsed + seconds <= e.cheerUntil) {
      playMotion(e, cheer, true)
      e.cheerNext = elapsed + seconds
    } else {
      playMotion(e, 'combat_idle')
      e.cheerNext = Infinity
    }
  }
  if (elapsed >= e.cheerUntil) {
    e.cheerUntil = 0
    // The captain has had his flourish on camera: his brain skips the one it would strike as he engages.
    if (e.bossBrain) {
      e.bossBrain.mode = 'approach'
      e.bossBrain.introStep = 4
    }
  }
  hideDecals(e)
  syncTransform(e, dt)
}

/** An enemy arrives: seen, armed, and looking for the party. */
function wake(e: Enemy) {
  if (!e.asleep) return
  e.asleep = false
  if (isHeadless()) return
  if (e.ambush >= 0) {
    // Out of the drifts where they lay.
    fxMagicBurst(Vector3.create(e.position.x, e.position.y + 0.8, e.position.z), Color4.create(0.85, 0.93, 1, 1), 1.2)
    fxSound('snow_thud', 0.6)
  }
  if (e.loading === 'ready') {
    show(e, true)
    playMotion(e, e.boss || e.archetype.kind === 'tentacle' ? 'menace_enter' : 'combat_idle', true)
    syncTransform(e)
  }
  const stage = e.stage >= 0 ? sim?.gauntlet?.stages[e.stage] : undefined
  const announced = sim?.gauntlet?.introShown
  if (e.archetype.raidBoss) raidBossWakeFx(e.position, e.archetype.scale)
  else if (e.archetype.kind === 'tentacle') {
    // The arm comes up through the rock in a burst of spray (tickTentacleBodies raises the body).
    e.tentTarget = 1
    fxSlam(e.position, 1.6)
    fxMagicBurst(Vector3.create(e.position.x, e.position.y + 0.5, e.position.z), Color4.create(0.6, 0.95, 0.9, 1), 0.9)
    fxSound('slam', 0.55)
    if (e.wave === 0 && announced && !announced.has(e.stage)) {
      announced.add(e.stage)
      // (Its show, `intro: 'kraken'`, has already announced it.)
      if (stage?.intro !== 'kraken') showNotice('The Kraken rises!', 2.5)
      fxSound('roar', 0.8)
    }
  } else {
    fxMagicBurst(Vector3.create(e.position.x, e.position.y + 0.9, e.position.z), Color4.create(0.85, 0.2, 0.1, 1), e.boss ? 1.1 : 0.55)
    if (e.boss || e.archetype.role === 'elite') fxSound('roar', 0.5)
  }
  if (e.boss) showNotice(`${e.archetype.name}!`, 2)
  // The boss takes the room: a few seconds on him as he rises, then back to the party (the deck's captain with his crew cheering behind him).
  if (e.boss) stage?.intro === 'deck' ? playDeckIntro(e.position, e.facing, DECK_INTRO_SECONDS) : playBossIntro(e.position, e.facing)
  else if (e.warden && sim?.party !== RISING_PARTY) {
    // The warden takes his room the same way, his wave held behind him (wakeWave beginCrewIntro).
    showNotice(`${e.archetype.name}!`, 2)
    playWardenIntro(e.position, e.facing, WARDEN_INTRO_SECONDS)
  }
  else if (e.archetype.role === 'elite' && stage?.kind === 'warden' && e.archetype.kind !== 'tentacle') showNotice(`${e.archetype.name}!`, 2)
  // The battery spots the party: one shot along the guns as their crews come up, the first time its wave arrives.
  if (e.wave === 0 && stage?.intro === 'cave' && stage.guns && announced && !announced.has(e.stage)) {
    announced.add(e.stage)
    const local = getPlayerCombatPose()
    const captain = sim?.enemies.find((o) => o.stage === e.stage && o.wave === 0 && o.gun < 0 && o.archetype.role === 'elite')
    playBatteryIntro(stage.guns.map(gunMuzzle), local?.position ?? e.position, captain?.position, CAVE_INTRO_SECONDS)
    showNotice('The battery has spotted you! Take the guns!', 3.5)
  }
}

/** Client: lift the gates of cleared stages. */
function tickGates(s: Sim) {
  const g = s.gauntlet
  if (!g) return
  for (const gate of g.gates) {
    if (gate.open || !stageCleared(s, gate.stage)) continue
    openGate(gate)
    showNotice(`${g.stages[gate.stage].name} cleared. ${s.style.id === 'pass' ? 'The ice breaks.' : s.style.id === 'bog' ? 'The gate is hauled up.' : isCryptKit(s.style.id) ? 'The ward fades.' : 'The door opens.'}`, 2.5)
  }
}

export type GauntletProgress = { stage: number; stages: number; name: string; wave: number; waves: number; alive: number; kind: Stage['kind'] }

/** Client: where our run stands in the gauntlet, for the HUD; undefined outside one or once the Warlord is down. */
export function gauntletProgress(): GauntletProgress | undefined {
  const s = clientSim
  if (!s?.gauntlet) return undefined
  // Roaming a map under test, the HUD follows whichever fight is up (the first awake uncleared stage), else the next one.
  const live = liveStages(s)
  const si = live.find((i) => s.enemies.some((e) => e.stage === i && !e.asleep && !e.dead)) ?? live[0] ?? s.gauntlet.stages.length
  if (si >= s.gauntlet.stages.length) return undefined
  const stage = s.gauntlet.stages[si]
  const mine = s.enemies.filter((e) => e.stage === si && !e.asleep)
  const wave = mine.length ? Math.max(...mine.map((e) => e.wave)) + 1 : 0
  return { stage: si, stages: s.gauntlet.stages.length, name: stage.name, wave, waves: stage.waves.length, alive: mine.filter((e) => !e.dead).length, kind: stage.kind }
}

function indexEdges(s: Sim) {
  const d = s.dungeon
  const opposite: Record<Side, Side> = { n: 's', s: 'n', w: 'e', e: 'w' }
  const step: Record<Side, [number, number]> = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }
  const both = (set: Set<string>, x: number, y: number, side: Side) => {
    set.add(`${x},${y},${side}`)
    const [dx, dy] = step[side]
    set.add(`${x + dx},${y + dy},${opposite[side]}`)
  }
  for (const w of d.walls) both(s.blockedEdges, w.x, w.y, w.side)
  for (const o of d.doors) both(s.doorEdges, o.x, o.y, o.side)
}

/** Floor test against the current sim's layout (not the client's built dungeon, which may be another party's). */
function simFloor(x: number, z: number): boolean {
  if (!sim) return false
  const d = sim.dungeon
  const o = gridOrigin(sim.style)
  const cx = Math.floor((x - o.x) / sim.style.tile)
  const cy = Math.floor((z - o.z) / sim.style.tile)
  if (cx < 0 || cy < 0 || cx >= d.size || cy >= d.size) return false
  return d.cells[cy * d.size + cx] !== 0
}

function simCell(x: number, z: number): { cx: number; cy: number } {
  const style = sim?.style ?? STYLES.open
  const o = gridOrigin(style)
  return { cx: Math.floor((x - o.x) / style.tile), cy: Math.floor((z - o.z) / style.tile) }
}

/** Client: give an enemy its body, the Sidekick pieces and the blade, hidden until they are in and it is awake. */
function dressEnemy(e: Enemy) {
  const { body, archetype, boss } = e
  setEquipmentAvatar(body, archetype.characterId, archetypeLoadout(archetype), false, boss ? { appearance: BOSS_APPEARANCE } : undefined)
  setEquipmentVisible(body, false)
  setEquipmentMotion(body, boss ? 'menace' : 'combat_idle', true)
  // Enemies advance at a fixed pace; play the walk cycle (authored for ~1.5 m/s) to match it.
  setEquipmentStride(body, Math.min(1.35, Math.max(0.7, (COMBAT_RULES.rivalSpeed * archetype.speed) / 1.5)))
  e.loading = 'loading'
  e.loadSeconds = 0
}

/** How far ahead of the party a sleeping enemy is given its body (metres from any hero to where it stands). */
const DRESS_RANGE = 55
/** At most this many bodies begin loading in one pass, so a stage's whole crew does not land as one hitch. */
const DRESS_PER_PASS = 4
/** Seconds between passes. */
const DRESS_EVERY = 0.25
let dressIn = 0

/**
 * Client: give sleeping enemies their bodies as the party nears them. Every wave of every stage is spawned up front
 * (spawnGauntlet, so the snapshot index agrees everywhere), but on a map the size of the Coast that is hundreds of
 * Sidekick bodies, so the pieces are only loaded for the stage the party is on and the next along the path, for
 * anything a hero is within DRESS_RANGE of (an optional islet, a map roamed under test), and at once for anything
 * already awake.
 */
function dressAhead(s: Sim, dt: number, fighters: NetFighter[]) {
  if (isHeadless() || !s.gauntlet) return
  dressIn -= dt
  if (dressIn > 0) return
  dressIn = DRESS_EVERY
  const ahead = new Set<number>()
  for (let i = currentStage(s); i < s.gauntlet.stages.length && ahead.size < 2; i++) if (!s.gauntlet.stages[i].optional) ahead.add(i)
  let begun = 0
  for (const e of s.enemies) {
    if (e.loading !== 'deferred') continue
    const near = !e.asleep || (ahead.has(e.stage) && (!isMobile() || e.wave === 0)) ||
      fighters.some((f) => (f.position.x - e.home.position.x) ** 2 + (f.position.z - e.home.position.z) ** 2 < DRESS_RANGE * DRESS_RANGE)
    if (!near) continue
    dressEnemy(e)
    if (++begun >= (isMobile() ? 2 : DRESS_PER_PASS)) return
  }
}

/** `deferred`: no body yet; dressAhead gives it one as the party nears (a gauntlet's later stages). */
function spawnEnemy(home: CombatPose, archetype: Archetype, boss: boolean, deferred = false): Enemy {
  const root = engine.addEntity()
  Transform.create(root, { position: { ...home.position } })
  const body = engine.addEntity()
  Transform.create(body, {
    parent: root,
    rotation: Quaternion.fromEulerDegrees(0, (home.facing * 180) / Math.PI, 0),
    scale: Vector3.create(archetype.scale, archetype.scale, archetype.scale)
  })
  const enemy: Enemy = {
    root, body, pointerActive: false, archetype, boss, maxHealth: archetype.health, home, position: { ...home.position }, facing: home.facing, lastFacing: home.facing,
    health: archetype.health, recovery: 0, stagger: 0, blocking: false, visible: false,
    motion: 'combat_idle', healthBar: createEnemyHealthBar(body), brain: createRivalBrain(), slamming: false,
    engaged: false, returningHome: false, dead: false, deadSeconds: 0, loading: isHeadless() ? 'ready' : 'deferred', loadSeconds: 0,
    ring: createDecal('ring'), ritual: boss ? createDecal('ritual') : undefined, hostile: createDecal('ring'),
    hitStop: 0, announced: false, stillSeconds: 0,
    bossBrain: boss ? createBossBrain() : undefined, hyperArmor: false, interruptReady: 0, rollSeconds: 0, rollDir: 1,
    provoked: 0, strayed: false, asleep: false, ambush: -1, stage: -1, wave: -1,
    shots: [], castTimer: 0, fuse: -1, exploded: false, hellfireIn: HELLFIRE_EVERY * 0.6,
    gun: -1, lives: 1, holdsPost: false, warden: false, avengeAt: 0, cheerUntil: 0, cheerNext: 0, tentUp: 0, tentTarget: 0, tentClipUntil: 0
  }
  if (!isHeadless()) {
    Transform.getMutable(enemy.hostile.entity).parent = root
    const pointer = engine.addEntity()
    enemy.pointer = pointer
    Transform.create(pointer, {
      parent: root,
      position: Vector3.create(0, 0.95 * archetype.scale, 0),
      scale: Vector3.create(0.95 * archetype.scale, 1.9 * archetype.scale, 0.95 * archetype.scale)
    })
    pointerEventsSystem.onPointerDown({
      entity: pointer,
      opts: { button: InputAction.IA_POINTER, hoverText: `Attack ${archetype.name}`, maxDistance: 30 }
    }, () => {
      if (!tapWorldControlsEnabled()) return
      heldEnemy = enemy
      selectEnemy(enemy)
    })
    pointerEventsSystem.onPointerUp({
      entity: pointer,
      opts: { button: InputAction.IA_POINTER, maxDistance: 30 }
    }, () => {
      if (heldEnemy === enemy) heldEnemy = undefined
    })
    if (!deferred) dressEnemy(enemy)
  }
  return enemy
}

function despawn(e: Enemy) {
  if (selectedEnemy === e) clearSelectedEnemy()
  if (heldEnemy === e) heldEnemy = undefined
  if (e.pointer !== undefined) {
    pointerEventsSystem.removeOnPointerDown(e.pointer)
    pointerEventsSystem.removeOnPointerUp(e.pointer)
  }
  destroyEnemyHealthBar(e.healthBar)
  destroyEquipmentAvatar(e.body)
  destroyDecal(e.ring)
  if (e.ritual) destroyDecal(e.ritual)
  destroyDecal(e.hostile)
  if (e.pointer !== undefined) engine.removeEntity(e.pointer)
  engine.removeEntity(e.body)
  engine.removeEntity(e.root)
}

// --- per-frame ---------------------------------------------------------------

/** Faults per party since the last line was printed; one line a second at most, so a stuck sim cannot flood the log. */
const simFaults = new Map<string, number>()
let simFaultLoggedAt = 0
function reportSimFault(party: string, error: unknown) {
  simFaults.set(party, (simFaults.get(party) ?? 0) + 1)
  const now = Date.now()
  if (now - simFaultLoggedAt < 1000) return
  simFaultLoggedAt = now
  const counts = [...simFaults].map(([p, n]) => `${p.slice(0, 8)}×${n}`).join(', ')
  console.log(`[Enemies] sim fault (${counts}): ${error instanceof Error ? error.stack ?? error.message : String(error)}`)
  simFaults.clear()
}

function updateEnemies(deltaTime: number) {
  if (!isHeadless() && sceneTransitionActive()) return
  const dt = Number.isFinite(deltaTime) ? Math.max(0, deltaTime) : 0
  elapsed += dt
  noticeSeconds = Math.max(0, noticeSeconds - dt)
  if (isHeadless()) {
    // One pass per party; each sees only its own members. A party's step is
    // fenced: the engine runs systems with no guard of its own, so an error
    // left to escape here would skip every later system this tick (runs, hero
    // tracking, the raid) and, if the bad state persisted, every tick after.
    const started = Date.now()
    const everyone = allFighters()
    for (const s of [...sims.values()]) {
      sim = s
      try {
        stepSim(dt, everyone.filter((f) => partyOf(f.address) === s.party), undefined)
      } catch (error) {
        reportSimFault(s.party, error)
      }
    }
    peakPerformance('serverSimMaxMs', Date.now() - started)
    gaugePerformance('activeRuns', sims.size)
    sim = undefined
    return
  }
  if (!clientSim) {
    cancelGroundTarget()
    clearSelectedEnemy()
    return
  }
  sim = clientSim
  tickSpectralGates(clientSim)
  const local = getPlayerCombatPose()
  const fighters = allFighters(local).filter((f) => f.local || partyOf(f.address) === clientSim!.party)
  state.visible = !!local
  state.party = fighters.length
  if (local) state.playerHealth = local.health
  tickZoneFx(dt) // Visual lifetimes continue when combat pauses or finishes.
  stepSim(dt, fighters, local)
  if (tapWorldControlsEnabled() || targeting || aimingMarkerVisible) {
    readGroundClick(dt)
    updateGroundMove()
    updatePlayerApproach()
    updateHeldEnemyAttack()
  } else {
    if (groundMove || pendingGroundClick) cancelGroundMove()
    if (playerApproach) cancelPlayerApproach()
    if (selectedEnemy) clearSelectedEnemy()
    heldEnemy = undefined
  }
  updateSelectedEnemy()
}

/** Advance the current sim by one tick against the heroes in its party. */
function stepSim(dt: number, fighters: NetFighter[], local: ReturnType<typeof getPlayerCombatPose>) {
  if (!sim) return
  lastDt = dt
  const enemies = sim.enemies
  sim.graceSeconds = Math.max(0, sim.graceSeconds - dt)
  // The camp's machines and weather keep moving whether or not anyone is in the fight.
  if (!isHeadless() && sim.bogTraps) {
    tickBogTraps(dt)
    tickBogFx(dt)
  }
  if (!isHeadless() && sim.coastTraps) tickCoastTraps(dt)
  if (!isHeadless()) {
    tickCryptFx(dt)
    if (sim.style.id === 'bog' || isCryptKit(sim.style.id)) {
      for (const e of enemies) if (e.archetype.kind === 'totem') syncTotemAura(e.root, e.loading === 'ready' && !e.dead && !e.asleep && e.visible)
    }
  }

  if (defeated) {
    // The host stands us back up (`revive`); the countdown is for the HUD, and
    // when it runs out we remind the host in case that message was lost.
    state.respawnSeconds = Math.max(0, state.respawnSeconds - dt)
    if (state.respawnSeconds === 0 && !respawnAsked) {
      respawnAsked = true
      publishRespawn()
    }
  }

  if (fighters.length === 0) {
    if (!sim.paused && isHost()) {
      for (const e of enemies) {
        e.swing = undefined
        e.slamming = false
        e.blocking = false
        e.targetId = undefined
        resetRivalBrain(e.brain)
        if (!e.dead) playMotion(e, 'combat_idle')
        hideDecals(e)
        stopGlide(e)
      }
    }
    state.telegraph = ''
    if (!sim.paused && isHost()) console.log(`[Server] run ${sim.party} paused: no heroes in the fight`)
    sim.paused = true
    for (const e of enemies) {
      tickEnemyPresentation(e, dt)
      updateBar(e)
    }
    return
  }
  if (sim.paused) {
    sim.graceSeconds = 1.2
    sim.paused = false
    if (isHost()) {
      const f = fighters[0]
      console.log(`[Server] run ${sim.party} live: ${fighters.length} hero(es); first at ${f.position.x.toFixed(1)}, ${f.position.z.toFixed(1)} health ${f.health}`)
    }
  }

  if (isHost() && sim.zones.length) tickZones(dt)
  if (isHost() && sim.summons.length) tickSummons(sim, dt)
  if (isHost() && sim.gauntlet) {
    tickGauntlet(sim, dt, fighters)
    if (sim.style.id === 'coast') tickCoastHost(sim, dt, fighters)
  }
  if (isHost() && sim.chests.length) tickChests(sim, fighters)
  if (!isHeadless()) {
    tickHellfireFx(dt)
    tickAuraRings(dt)
    tickBuffAuras(dt)
    if (sim.gauntlet) tickGates(sim)
    if (sim.style.id === 'coast') tickCoastFx(dt)
  }

  if (isHost() && sim.traps.length && sim.graceSeconds === 0) {
    for (const [index, trap] of sim.traps.entries()) {
      trap.cool = Math.max(0, trap.cool - dt)
      if (trap.cool > 0) continue
      if (trap.snare) {
        // A rune trap: an enemy stepping onto it springs it, and it takes whoever stands in its reach, heroes included.
        const within = (p: Vector3, reach: number) => (p.x - trap.x) ** 2 + (p.z - trap.z) ** 2 <= reach * reach
        if (!enemies.some((e) => !e.dead && !e.asleep && within(e.position, FROST_TRAP.trigger))) continue
        trap.cool = FROST_TRAP.cool
        for (const e of [...enemies]) {
          if (e.dead || e.asleep || !within(e.position, trap.radius)) continue
          hurtEnemy(e, Math.max(1, Math.round(e.maxHealth * (e.boss ? FROST_TRAP.bossShare : FROST_TRAP.share))))
          if (e.dead) sim.trapKills++
        }
        for (const fighter of fighters) {
          if (fighter.health > 0 && within(fighter.position, trap.radius)) strikeFighter(fighter, trap.damage, 0.35, fighter.facing)
        }
        emitEnemyFx({ kind: 'snare', i: -1, j: index, x: trap.x, y: simFloorY(), z: trap.z, tx: 0, ty: 0, tz: 0, r: sim.trapKills })
        continue
      }
      for (const fighter of fighters) {
        if (fighter.health <= 0) continue
        const dx = fighter.position.x - trap.x
        const dz = fighter.position.z - trap.z
        if (dx * dx + dz * dz > trap.radius * trap.radius) continue
        if (Math.abs(fighter.position.y - simFloorY()) > 1.2) continue
        strikeFighter(fighter, trap.damage, 0.35, fighter.facing)
        trap.cool = 1.6
        break
      }
    }
  }

  if (isHost() && sim.bogTraps && sim.graceSeconds === 0) {
    const si = currentStage(sim)
    tickBogTrapsHost(sim.bogTraps, {
      dt, elapsed, fighters, stage: si, damageScale: sim.damageScale,
      kingLive: si === (sim.gauntlet?.stages.length ?? 0) - 1 && enemies.some((e) => e.boss && !e.dead && !e.asleep),
      strike: strikeFighter, block: blockFighter,
      faces: (f, from) => facesCombatant(f, { position: from, facing: 0 }, 0.1),
      emit: emitEnemyFx
    })
  }

  if (isHost() && sim.coastTraps && sim.graceSeconds === 0) {
    const s = sim
    const stages = s.gauntlet?.stages ?? []
    const live = new Set(liveStages(s).map((i) => stages[i].name))
    tickCoastTrapsHost(sim.coastTraps, {
      dt, elapsed, fighters, damageScale: s.damageScale, floorY: simFloorY(),
      stageLive: (name) => live.has(name),
      strike: strikeFighter,
      strikeAround: (at, radius, damage, stagger) => strikeAround(at, radius, damage, stagger, fighters),
      hurtAround: (at, radius, share) => {
        for (const e of s.enemies) {
          if (e.dead || e.asleep || e.boss) continue
          if (Math.hypot(e.position.x - at.x, e.position.z - at.z) > radius) continue
          hurtEnemy(e, Math.max(1, Math.round(e.maxHealth * share)))
        }
      },
      // The same ball as a stage gun's (tickCannons), with nobody at the gun: the clients draw it from the muzzle given.
      shell: (at, muzzle, flight, radius, damage, gun) => {
        s.shells.push({ at, age: 0, flight, radius, damage })
        emitEnemyFx({ kind: 'cannon', i: -1, j: gun, x: at.x, y: at.y, z: at.z, tx: muzzle.x, ty: muzzle.y, tz: muzzle.z, r: radius })
      },
      emit: emitEnemyFx
    })
  }

  dressAhead(sim, dt, fighters)
  let anyLoading = false
  let anyError = false
  let engagedEnemy: Enemy | undefined
  let engagedDistance = Infinity
  for (const e of enemies) {
    tickEnemyPresentation(e, dt)
    if (e.loading === 'deferred') {
      // No body yet (dressAhead brings one as the party nears); nothing to load or show.
      updateBar(e)
      continue
    }
    if (e.loading !== 'ready') {
      e.loadSeconds += dt
      const loading = getEquipmentLoading(e.body)
      if (loading === 'error' || e.loadSeconds > 35) {
        e.loading = 'error'
        anyError = true
      } else if (loading === 'ready') {
        e.loading = 'ready'
        show(e, !e.asleep)
        playMotion(e, e.boss ? 'menace' : 'combat_idle', true)
        syncTransform(e)
      } else anyLoading = true
      continue
    }
    if (e.asleep) {
      updateBar(e)
      continue
    }
    if (e.dead) {
      e.deadSeconds += dt
      if (e.deadSeconds > CORPSE_SECONDS) show(e, false)
      updateBar(e)
      continue
    }
    if (isHost()) {
      landShots(e, fighters)
      if (e.archetype.kind === 'totem') {
        updateTotem(e, fighters)
        updateBar(e)
        continue
      }
      if (e.cheerUntil > 0) {
        // Standing through the captain's intro: no target, no step; a blow still lands and still staggers.
        e.stagger = Math.max(0, e.stagger - dt)
        tickCheer(e, dt)
        updateBar(e)
        continue
      }
      const target = pickTarget(e, fighters)
      if (target) {
        if (e.boss) updateBoss(e, dt, target, fighters)
        else updateEnemy(e, dt, target, fighters)
      }
      else {
        if (e.engaged) {
          e.engaged = false
          e.returningHome = true
          e.swing = undefined
          e.slamming = false
          e.blocking = false
          e.targetId = undefined
          resetRivalBrain(e.brain)
          if (e.bossBrain) resetBossBrain(e.bossBrain)
          hideDecals(e)
        }
        const stride = COMBAT_RULES.rivalSpeed * e.archetype.speed * Math.min(dt, 0.05)
        if (e.returningHome) {
          e.provoked = 0
          e.blocking = false
          walkHome(e, dt, stride)
        } else if (e.provoked > 0) {
          updateProvoked(e, dt, stride)
        }
      }
    }
    updateBar(e)
    if (e.engaged) {
      const focus = local ?? fighters[0]
      const d = combatDistance(e, focus)
      if (d < engagedDistance) {
        engagedDistance = d
        engagedEnemy = e
      }
    }
  }

  // After the enemies' own transforms: the tentacles' bodies rise, sway and sink over the yaw the sim set.
  if (!isHeadless() && sim.style.id === 'coast') tickTentacleBodies(sim, dt)

  if (isHost()) {
    sim.snapshotAge += dt
    sim.fullSnapshotAge += dt
    if (sim.snapshotAge >= 0.12) {
      sim.snapshotAge = 0
      // To this party's members only: a client throws away every other party's snapshot anyway.
      const full = sim.fullSnapshotAge >= 3
      if (full) sim.fullSnapshotAge = 0
      const snapshots = enemySnaps(full)
      const changed = snapshots.filter((next) => {
        const old = sim!.lastSnapshots.get(next.i)
        const dirty = full || !old || next.x !== old.x || next.z !== old.z || next.f !== old.f || next.h !== old.h || next.m !== old.m || next.dead !== old.dead || next.engaged !== old.engaged || next.a !== old.a
        if (dirty) sim!.lastSnapshots.set(next.i, next)
        return dirty
      })
      countPerformance('enemyRowsSent', changed.length)
      countPerformance('enemyRowsSkipped', snapshots.length - changed.length)
      if (changed.length) publishEnemies(sim.party, changed)
    }
    // The verdict: the Warlord fell, or nobody in the party is left standing.
    if (!sim.won && !sim.lost && enemies.length > 0) {
      if (enemies.some((e) => e.boss) && (sim.party === RISING_PARTY ? enemies.filter((e) => e.boss).every((e) => e.dead) : enemies.some((e) => e.boss && e.dead))) sim.won = true
      // An arena with nobody in it yet (the Rising's, before the move) is not a wipe.
      else if (sim.party !== HUB && fighters.length > 0 && fighters.every((f) => f.health <= 0)) sim.lost = true
    }
  }

  state.alive = enemies.filter((e) => !e.dead && !e.asleep).length
  state.bossAlive = enemies.some((e) => e.boss && !e.dead)
  if (defeated) state.phase = 'defeat'
  else if (anyError) state.phase = 'error'
  else if (anyLoading && !engagedEnemy) state.phase = 'loading'
  else state.phase = engagedEnemy ? 'fighting' : 'idle'
  if (engagedEnemy && !defeated) {
    // Adds may stand closer to the local hero, but a live engaged boss owns the
    // encounter HUD so its health bar and phase never disappear during a raise.
    const hudEnemy = enemies.find((e) => e.boss && e.engaged && !e.dead && !e.asleep) ?? engagedEnemy
    state.name = hudEnemy.archetype.name
    state.health = hudEnemy.health
    state.maxHealth = hudEnemy.maxHealth
    if (hudEnemy.boss && hudEnemy.bossBrain) {
      state.bossPhase = hudEnemy.bossBrain.phase
      // A boss with falls left to him shows them: Blackbeard's three lives.
      const lives = hudEnemy.lives > 1 ? `${hudEnemy.lives} lives` : hudEnemy.stage >= 0 && (sim.gauntlet?.stages[hudEnemy.stage]?.lives ?? 1) > 1 ? 'last stand' : ''
      const phase = bossPhaseLabel(hudEnemy.bossBrain.phase)
      state.bossLabel = lives && phase ? `${lives} · ${phase}` : lives || phase
    } else {
      state.bossPhase = 0
      state.bossLabel = ''
    }
    if (noticeSeconds === 0) {
      state.message = hudEnemy.blocking
        ? `${hudEnemy.archetype.name} guarding — heavies and the third light break through`
        : 'E light (x3 combo) · F heavy · Space block · Ctrl roll'
    }
  } else if (!defeated) {
    state.telegraph = ''
    if (noticeSeconds === 0) {
      state.message = state.alive === 0 && enemies.length > 0 && enemies.every((e) => e.dead) ? 'The dungeon is cleared' : ''
    }
  }
}

function tickEnemyPresentation(e: Enemy, dt: number) {
  const marked = state.visible && e.visible && !e.dead && !e.asleep
  const pulse = 0.78 + 0.08 * Math.sin(elapsed * 4 + e.stage)
  updateDecal(e.hostile, marked, Vector3.Zero(), (e.boss ? 1.05 : 0.72) * e.archetype.scale, pulse,
    e.boss ? Color3.create(1, 0.25, 0.05) : Color3.create(0.9, 0.08, 0.12))
  if (e.pointer !== undefined) {
    const active = tapWorldControlsEnabled() && e.loading === 'ready' && e.visible && !e.dead && !e.asleep && !e.returningHome
    if (active !== e.pointerActive) {
      e.pointerActive = active
      if (active) MeshCollider.setBox(e.pointer, ColliderLayer.CL_POINTER)
      else MeshCollider.deleteFrom(e.pointer)
    }
  }
  if (e.hitStop > 0) {
    e.hitStop -= dt
    if (e.hitStop <= 0) {
      e.hitStop = 0
      setEquipmentTimeScale(e.body, 1)
    }
  }
  // The raid boss's stone skin heats as he is worn down; the first pass sets the cold stone once his parts are in.
  if (e.archetype.raidBoss && e.loading === 'ready' && !e.dead && !e.asleep) {
    const phase = stonePhaseOf(e.health, e.maxHealth)
    if (phase !== e.stonePhase) {
      const first = e.stonePhase === undefined
      e.stonePhase = phase
      setStoneSkin(e.body, phase)
      if (!first) {
        stonePhaseFx(e.position, e.archetype.scale, phase)
        showNotice(`${e.archetype.name} ${phase === 2 ? 'burns from within!' : 'is cracking!'}`, 2.5)
      }
    }
  }
}

function pickTarget(e: Enemy, fighters: NetFighter[]): NetFighter | undefined {
  if (e.asleep) return undefined
  const living = fighters.filter((f) => f.health > 0 && simFloor(f.position.x, f.position.z) &&
    combatDistance(e.home, f) <= e.archetype.leash &&
    Math.abs(f.position.y - e.position.y) <= COMBAT_RULES.maximumVerticalReach + 1)
  if (living.length === 0) return undefined
  // A roaming enemy commits to its target. A genuinely anchored enemy cannot
  // chase, so it reconsiders every tick instead of staring at a distant hero.
  const current = !e.archetype.anchored && e.targetId ? living.find((f) => f.address === e.targetId) : undefined
  if (current && combatDistance(e, current) <= e.archetype.leash) return current
  let best = living[0]
  let bestDistance = combatDistance(e, best)
  for (const f of living) {
    const d = combatDistance(e, f)
    if (d < bestDistance) {
      best = f
      bestDistance = d
    }
  }
  e.targetId = best.address
  return best
}

function updateBoss(e: Enemy, dt: number, target: NetFighter, fighters: NetFighter[]) {
  const brain = e.bossBrain
  if (!brain) return
  e.recovery = Math.max(0, e.recovery - dt)
  e.stagger = Math.max(0, e.stagger - dt)
  const movementDt = Math.min(dt, 0.05)
  const stride = COMBAT_RULES.rivalSpeed * e.archetype.speed * movementDt
  const inTerritory = simFloor(target.position.x, target.position.z) && combatDistance(e.home, target) <= e.archetype.leash &&
    Math.abs(target.position.y - e.position.y) <= COMBAT_RULES.maximumVerticalReach + 1
  if (!inTerritory && e.engaged) {
    e.engaged = false
    e.returningHome = true
    e.swing = undefined
    e.slamming = false
    e.blocking = false
    e.rollSeconds = 0
    resetBossBrain(brain)
    hideDecals(e)
  }
  if (e.returningHome) {
    walkHome(e, dt, stride)
    return
  }
  const grace = sim?.graceSeconds ?? 0
  if (!e.engaged && inTerritory && (combatDistance(e, target) <= e.archetype.aggro || e.provoked > 0) && grace === 0) {
    e.engaged = true
    e.provoked = 0
    showNotice(`${e.archetype.name} answers`)
    fxSound('roar', 1)
    kickCrawlerCamera(Vector3.create(0, -0.35, 0.2))
  }
  if (!e.engaged || grace > 0) {
    if (e.provoked > 0 && grace === 0) {
      updateProvoked(e, dt, stride)
      return
    }
    if (!e.swing && e.stagger <= 0 && e.rollSeconds <= 0) playMotion(e, 'menace')
    hideDecals(e)
    syncTransform(e, dt)
    return
  }
  if (combatDistance(e, e.home) > STRAY_DISTANCE) e.strayed = true

  if (e.rollSeconds > 0) {
    e.rollSeconds = Math.max(0, e.rollSeconds - dt)
    const side = Vector3.create(Math.cos(e.facing) * e.rollDir, 0, -Math.sin(e.facing) * e.rollDir)
    move(e, side.x * stride * 3.4, side.z * stride * 3.4)
    playMotion(e, 'roll')
    advanceSwing(e, dt, target, fighters)
    syncTransform(e, dt)
    return
  }

  const decision = updateBossBrain(brain, dt, combatDistance(e, target), canStartAttack(e) && e.rollSeconds <= 0, e.health, e.maxHealth, e.archetype.name)
  e.hyperArmor = decision.hyperArmor
  e.blocking = decision.block
  if (decision.notice) showNotice(decision.notice, 1.6)
  if (decision.telegraph) state.telegraph = decision.telegraph
  state.bossPhase = brain.phase
  state.bossLabel = bossPhaseLabel(brain.phase)
  if (decision.pose && !e.swing) {
    playMotion(e, decision.pose, decision.pose !== e.motion)
    if (decision.pose === 'flourish' || decision.pose === 'menace_enter') {
      fxSound('roar', decision.pose === 'flourish' ? 1 : 0.75)
      kickCrawlerCamera(Vector3.create(0, -0.22, 0.12))
    }
  }
  // Holding his post (Blackbeard at the helm while his guns fire), he does not come to the party; they come to him.
  if (decision.advance && !e.swing && e.stagger <= 0 && !e.holdsPost) {
    const pace = (brain.phase === 3 ? 1.25 : 1) * (e.recovery > 0 ? 0.5 : 1)
    walkToward(e, dt, target, stride * pace, COMBAT_RULES.approachStop)
  }
  if (e.archetype.raidBoss && isHost()) tickHellfire(e, dt, fighters)

  if (decision.telegraphAttack) {
    const slam = decision.telegraphAttack === 'slam'
    const wide = slam || decision.telegraphAttack === 'flourish_heavy' || decision.telegraphAttack === 'leap'
    if (!e.announced) {
      e.announced = true
      if (wide) fxSound('roar', 0.85)
    }
    const radius = slam ? slamRadiusOf(e) :
      attackRange(weaponOf(decision.telegraphAttack)) * 0.55
    const centre = slam
      ? e.position
      : Vector3.create(e.position.x + Math.sin(e.facing) * radius, e.position.y, e.position.z + Math.cos(e.facing) * radius)
    if (slam && e.ritual) {
      updateDecal(e.ring, false)
      updateDecal(e.ritual, true, centre, radius, decision.telegraphProgress, Color3.create(1, 0.12, 0.08))
    } else {
      updateDecal(e.ritual ? e.ritual : e.ring, false)
      updateDecal(e.ring, true, centre, radius, decision.telegraphProgress,
        wide ? Color3.create(1, 0.4, 0.05) : Color3.create(1, 0.2, 0.15))
    }
  } else {
    e.announced = false
    hideDecals(e)
  }

  if (decision.attack) {
    if (decision.attack === 'roll') {
      e.rollSeconds = COMBAT_CLIPS.roll.duration
      e.rollDir = Math.random() < 0.5 ? 1 : -1
      e.blocking = false
      playMotion(e, 'roll', true)
      fxSound('dodge', 0.7)
    } else {
      const slam = decision.attack === 'slam'
      const motion = weaponOf(decision.attack)
      e.swing = createSwing(motion, elapsed)
      e.slamming = slam
      e.blocking = false
      playMotion(e, motion, true)
      if (!slam) {
        fxSlash(e.body, motion, e.archetype.weapon)
        fxSound(isHeavyMotion(motion) ? 'swing_heavy' : 'swing_light', 0.55)
      }
    }
  }

  if (e.swing?.motion === 'leap' && !e.holdsPost) moveToward(e, target, stride * 3.6, 1.1)
  if (!e.swing && e.stagger <= 0) faceTarget(e, target)
  separate(e, target)
  advanceSwing(e, dt, target, fighters)
  if (e.health > 0 && !e.swing && e.rollSeconds <= 0 && e.stagger <= 0 && !decision.pose) {
    const advancing = decision.advance && !e.holdsPost
    e.stillSeconds = advancing ? 0 : e.stillSeconds + dt
    const walking = advancing || (e.motion === 'walk' && e.stillSeconds < 0.15)
    playMotion(e, e.blocking ? 'block' : walking ? 'walk' : e.holdsPost ? 'menace' : 'combat_idle')
  }
  syncTransform(e, dt)
}

function weaponOf(attack: BossAttack): WeaponMotion {
  if (attack === 'slam') return 'flourish_heavy'
  if (attack === 'roll') return 'fencing'
  return attack
}

function updateEnemy(e: Enemy, dt: number, target: NetFighter, fighters: NetFighter[]) {
  e.recovery = Math.max(0, e.recovery - dt)
  e.stagger = Math.max(0, e.stagger - dt)
  const movementDt = Math.min(dt, 0.05)
  const stride = COMBAT_RULES.rivalSpeed * e.archetype.speed * movementDt

  const inTerritory = simFloor(target.position.x, target.position.z) && combatDistance(e.home, target) <= e.archetype.leash &&
    Math.abs(target.position.y - e.position.y) <= COMBAT_RULES.maximumVerticalReach + 1
  if (!inTerritory && e.engaged) {
    e.engaged = false
    e.returningHome = true
    e.swing = undefined
    e.slamming = false
    e.blocking = false
    resetRivalBrain(e.brain)
    if (e.bossBrain) resetBossBrain(e.bossBrain)
    hideDecals(e)
  }
  if (e.returningHome) {
    walkHome(e, dt, stride)
    return
  }
  const grace = sim?.graceSeconds ?? 0
  if (!e.engaged && inTerritory && (combatDistance(e, target) <= e.archetype.aggro || e.provoked > 0) && grace === 0) {
    e.engaged = true
    e.provoked = 0
    if (e.boss) {
      showNotice(`${e.archetype.name} has noticed the party`)
      fxSound('roar', 0.9)
    }
  }
  if (!e.engaged || grace > 0) {
    if (e.provoked > 0 && grace === 0) {
      updateProvoked(e, dt, stride)
      return
    }
    if (!e.swing && e.stagger <= 0) playMotion(e, 'combat_idle')
    advanceSwing(e, dt, target, fighters)
    hideDecals(e)
    return
  }
  if (combatDistance(e, e.home) > STRAY_DISTANCE) e.strayed = true

  const kind = e.archetype.kind
  if (kind === 'archer' || kind === 'shaman') {
    updateRangedGoblin(e, dt, target, fighters, stride)
    return
  }
  if (kind === 'bomber') {
    updateBomber(e, dt, target, fighters, stride)
    return
  }
  if (kind === 'gunner') {
    updateGunner(e, dt, target, fighters)
    return
  }
  if (kind === 'tentacle') {
    updateTentacle(e, dt, target, fighters)
    return
  }

  if (!e.swing && e.stagger <= 0) faceTarget(e, target)
  const decision = updateRivalBrain(e.brain, dt, combatDistance(e, target), canStartAttack(e), e.archetype.profile)
  e.blocking = decision.block
  if (decision.telegraph) state.telegraph = decision.telegraph
  if (decision.advance) walkToward(e, dt, target, stride, COMBAT_RULES.approachStop)
  meleeDecision(e, decision)
  separate(e, target)
  advanceSwing(e, dt, target, fighters)
  if (e.health > 0 && !e.swing && e.stagger <= 0) {
    // At the edge of reach the advance flag can flip every tick as the player
    // shuffles; hold the walk briefly so the gait does not pop in and out.
    e.stillSeconds = decision.advance ? 0 : e.stillSeconds + dt
    const walking = decision.advance || (e.motion === 'walk' && e.stillSeconds < 0.15)
    playMotion(e, e.blocking ? 'block' : walking ? 'walk' : 'combat_idle')
  }
  syncTransform(e, dt)
}

/** The melee brain's verdict made visible and acted on: the telegraph ring for the coming blow, then the swing itself. */
function meleeDecision(e: Enemy, decision: ReturnType<typeof updateRivalBrain>) {
  // Telegraph decals: a red ring the size of the coming swing, or the boss's slam circle.
  if (decision.telegraphAttack) {
    const slam = decision.telegraphAttack === 'slam'
    const heavy = decision.telegraphAttack === 'attack_heavy'
    if (!e.announced) {
      e.announced = true
      if (slam) fxSound('roar', 1)
    }
    if (slam && e.ritual) {
      updateDecal(e.ring, false)
      updateDecal(e.ritual, true, e.position, SLAM_RADIUS, decision.telegraphProgress, Color3.create(1, 0.15, 0.1))
    } else {
      // Rings are centred a stride ahead of the enemy, where the blade lands.
      const reach = heavy ? 2.15 : 1.9
      const centre = Vector3.create(e.position.x + Math.sin(e.facing) * reach * 0.5, e.position.y, e.position.z + Math.cos(e.facing) * reach * 0.5)
      updateDecal(e.ring, true, centre, reach * 0.55, decision.telegraphProgress,
        heavy ? Color3.create(1, 0.45, 0.05) : Color3.create(1, 0.2, 0.15))
    }
  } else {
    e.announced = false
    hideDecals(e)
  }

  if (decision.attack) {
    const slam = decision.attack === 'slam'
    const motion: AttackMotion = decision.attack === 'slam' ? 'attack_heavy' : decision.attack
    e.swing = createSwing(motion, elapsed)
    e.slamming = slam
    e.blocking = false
    playMotion(e, motion, true)
    if (!slam) {
      fxSlash(e.body, motion, e.archetype.weapon)
      fxSound(motion === 'attack_heavy' ? 'swing_heavy' : 'swing_light', 0.45)
    }
  }
}

// --- Bogmaw's goblins ----------------------------------------------------------------
//
// The specialists share the melee enemy's engagement, leash and walk-home rules
// (updateEnemy hands off to them once engaged) and differ in what they do with
// the target. All of it runs on the host; what the clients need to see that the
// snapshot cannot carry (a shot in the air, a blast, a mending, the gong) goes
// out as `enemyFx` and is presented by presentEnemyFx.

/** How the archer and the shaman keep their distance and how often they act. */
const ARCHER_BAND = { near: 5, far: 12, every: 2.6, action: 'shoot' as const, idle: 'aim' as const }
const SHAMAN_BAND = { near: 4.5, far: 9, every: 3.4, action: 'cast' as const, idle: 'combat_idle' as const }
const ARROW_SPEED = 24
const VENOM_SPEED = 13
const ARROW_DAMAGE = 13
const VENOM_DAMAGE = 16
/** A shot lands if the hero is still within this of where it was aimed when it arrives. */
const SHOT_TOLERANCE = 1.05
/** The bomber's fuse, its blast, and what the blast does to whoever stands in it. */
const FUSE_SECONDS = 1.0
const BOMB_RADIUS = 3.0
const BOMB_DAMAGE = 30
/** Goblins within reach of a standing totem take this fraction of a hero's blow; its shaman casts faster. */
const TOTEM_WARD = 0.7
const TOTEM_REACH = 10
const TOTEM_HASTE = 1.7
const SHAMAN_HEAL = 0.2
const SHAMAN_HEAL_REACH = 9

function currentFighters(): NetFighter[] {
  if (!sim) return []
  if (isHeadless()) return allFighters().filter((f) => partyOf(f.address) === sim!.party)
  const local = getPlayerCombatPose()
  return allFighters(local).filter((f) => f.local || partyOf(f.address) === sim!.party)
}

/** Host: tell the room what a goblin did. Solo hosts are their own room and present it at once. */
function emitEnemyFx(fx: Omit<EnemyFxNet, 'party'>) {
  if (!sim) return
  const full = { ...fx, party: sim.party }
  if (isHeadless()) publishEnemyFx(full)
  else presentEnemyFx(full)
}

function enemyIndex(e: Enemy): number {
  return sim ? sim.enemies.indexOf(e) : -1
}

/** A living, awake totem of this enemy's stage within reach, if any. */
function nearestTotem(e: Enemy): Enemy | undefined {
  if (!sim || (sim.style.id !== 'bog' && !isCryptKit(sim.style.id))) return undefined
  let best: Enemy | undefined
  let bestD = TOTEM_REACH
  for (const t of sim.enemies) {
    if (t.archetype.kind !== 'totem' || t.dead || t.asleep || t === e || (t.stage >= 0 && t.stage !== e.stage)) continue
    const d = combatDistance(t, e)
    if (d <= bestD) {
      bestD = d
      best = t
    }
  }
  return best
}

/** The totem stands where it was put; it is "engaged" (bar shown, HUD named) while a hero is near. */
function updateTotem(e: Enemy, fighters: NetFighter[]) {
  e.stagger = Math.max(0, e.stagger - dtOf())
  e.engaged = fighters.some((f) => f.health > 0 && combatDistance(e, f) <= 12)
}

let lastDt = 0
function dtOf(): number {
  return lastDt
}

/** Archer and shaman: hold the band, act on the clock, walk when out of it. */
function updateRangedGoblin(e: Enemy, dt: number, target: NetFighter, fighters: NetFighter[], stride: number) {
  const shaman = e.archetype.kind === 'shaman'
  const band = shaman ? SHAMAN_BAND : ARCHER_BAND
  const d = combatDistance(e, target)
  const free = !e.swing && e.stagger <= 0
  if (free) faceTarget(e, target)
  let moving = false
  if (free) {
    if (d < band.near) {
      retreatFrom(e, dt, target, stride)
      moving = true
    } else if (d > band.far) {
      walkToward(e, dt, target, stride, band.far - 1)
      moving = true
    }
  }
  const hasted = shaman && nearestTotem(e) !== undefined
  e.castTimer += dt * (hasted ? TOTEM_HASTE : 1)
  if (!moving && e.castTimer >= band.every && canStartAttack(e) && d <= band.far + 2.5 && facesCombatant(e, target, 0.5)) {
    e.castTimer = 0
    e.swing = createSwing(band.action, elapsed)
    e.blocking = false
    playMotion(e, band.action, true)
  }
  // The archer's warning: a ring at the target's feet while the bow is drawn and the string not yet loosed.
  if (e.swing && !e.swing.contacted && e.archetype.kind === 'archer') {
    updateDecal(e.ring, true, target.position, 0.7, Math.min(1, e.swing.elapsed / e.swing.contact), Color3.create(1, 0.75, 0.2))
  } else hideDecals(e)
  separate(e, target)
  advanceSwing(e, dt, target, fighters)
  if (e.health > 0 && !e.swing && e.stagger <= 0) playMotion(e, moving ? 'walk' : band.idle)
  syncTransform(e, dt)
}

/** Back away from the target along the line between them (the pathing slides along walls). */
function retreatFrom(e: Enemy, dt: number, target: CombatPose, stride: number) {
  const dx = e.position.x - target.position.x
  const dz = e.position.z - target.position.z
  const len = Math.max(0.001, Math.sqrt(dx * dx + dz * dz))
  const away: CombatPose = { position: Vector3.create(e.position.x + (dx / len) * 3, e.position.y, e.position.z + (dz / len) * 3), facing: e.facing }
  const before = { ...e.position }
  walkToward(e, dt, away, stride * 0.9, 0.2)
  // Backed into a wall: hold ground and shoot from here instead of jittering.
  if (Vector3.distance(before, e.position) < stride * 0.2) e.castTimer += dt
  faceTarget(e, target)
}

/** The bomber: run at the target, light the fuse at arm's length, go off a breath later. */
function updateBomber(e: Enemy, dt: number, target: NetFighter, fighters: NetFighter[], stride: number) {
  const d = combatDistance(e, target)
  if (e.stagger > 0) {
    if (e.fuse >= 0) tickFuse(e, dt, fighters)
    syncTransform(e, dt)
    return
  }
  faceTarget(e, target)
  if (e.fuse < 0) {
    walkToward(e, dt, target, stride, 1.1)
    if (d <= 2.6) {
      e.fuse = 0
      playMotion(e, 'menace_enter', true)
      emitEnemyFx({ kind: 'fuse', i: enemyIndex(e), j: -1, x: e.position.x, y: e.position.y + 1.2, z: e.position.z, tx: 0, ty: 0, tz: 0, r: 0 })
    } else if (e.health > 0) playMotion(e, 'run')
  } else {
    if (d > 1.5) walkToward(e, dt, target, stride * 0.6, 1.1)
    tickFuse(e, dt, fighters)
  }
  separate(e, target)
  syncTransform(e, dt)
}

function tickFuse(e: Enemy, dt: number, fighters: NetFighter[]) {
  e.fuse += dt
  updateDecal(e.ring, true, e.position, BOMB_RADIUS, Math.min(1, e.fuse / FUSE_SECONDS), Color3.create(1, 0.5, 0.1))
  if (e.fuse >= FUSE_SECONDS) detonate(e, BOMB_RADIUS, fighters)
}

/** The bomb goes off: heroes and goblins alike within the radius are hurt; the bomber is spent. */
function detonate(e: Enemy, radius: number, fighters: NetFighter[]) {
  if (e.exploded || !sim) return
  e.exploded = true
  hideDecals(e)
  const damage = Math.round(BOMB_DAMAGE * e.archetype.damageScale * sim.damageScale)
  for (const fighter of fighters) {
    if (fighter.health <= 0) continue
    const d = combatDistance(e, fighter)
    if (d > radius || Math.abs(fighter.position.y - e.position.y) > COMBAT_RULES.maximumVerticalReach) continue
    const towards = Math.atan2(fighter.position.x - e.position.x, fighter.position.z - e.position.z)
    strikeFighter(fighter, Math.round(damage * (1 - 0.4 * (d / radius))), 0.9, towards)
  }
  for (const other of sim.enemies) {
    if (other === e || other.dead || other.asleep || other.boss) continue
    if (combatDistance(e, other) > radius) continue
    hurtEnemy(other, Math.round(damage * 1.2))
  }
  emitEnemyFx({ kind: 'blast', i: enemyIndex(e), j: -1, x: e.position.x, y: e.position.y, z: e.position.z, tx: 0, ty: 0, tz: 0, r: radius })
  if (!e.dead) {
    e.health = 0
    kill(e)
  }
}

/** Host: a blow on an enemy from something other than a hero (a goblin's bomb). */
function hurtEnemy(e: Enemy, damage: number) {
  e.health = Math.max(0, e.health - risingDamage(e, damage))
  if (e.health === 0) {
    e.swing = undefined
    e.slamming = false
    hideDecals(e)
    kill(e)
    return
  }
  if (e.archetype.kind === 'totem' || e.archetype.kind === 'tentacle' || e.boss) return
  e.swing = undefined
  e.slamming = false
  e.blocking = false
  hideDecals(e)
  resetRivalBrain(e.brain, 0.1, false)
  e.stagger = 0.6
  playMotion(e, 'hit', true)
}

/** The string is loosed (or the venom spat): the shot is in the air; it lands where the hero was aimed at. */
function looseShot(e: Enemy, target: NetFighter, venom: boolean) {
  if (!sim) return
  const from = Vector3.create(e.position.x, e.position.y + SHOT_HEIGHT * e.archetype.scale, e.position.z)
  const aim = Vector3.create(target.position.x, target.position.y + 1.1, target.position.z)
  const flight = Vector3.distance(from, aim) / (venom ? VENOM_SPEED : ARROW_SPEED)
  const damage = Math.round((venom ? VENOM_DAMAGE : ARROW_DAMAGE) * e.archetype.damageScale * sim.damageScale)
  e.shots.push({ at: elapsed + flight, target: target.address, from, aim, damage, stagger: venom ? 0.45 : 0.3 })
  emitEnemyFx({ kind: venom ? 'venom' : 'arrow', i: enemyIndex(e), j: -1, x: from.x, y: from.y, z: from.z, tx: aim.x, ty: aim.y, tz: aim.z, r: 0 })
}

/** Host: shots that have arrived land on the hero if they are still where they were aimed, or are turned by a raised guard. */
function landShots(e: Enemy, fighters: NetFighter[]) {
  if (e.shots.length === 0) return
  const due = e.shots.filter((shot) => shot.at <= elapsed)
  if (due.length === 0) return
  e.shots = e.shots.filter((shot) => shot.at > elapsed)
  for (const shot of due) {
    const fighter = fighters.find((f) => f.address === shot.target)
    if (!fighter || fighter.health <= 0) continue
    const dx = fighter.position.x - shot.aim.x
    const dz = fighter.position.z - shot.aim.z
    if (Math.sqrt(dx * dx + dz * dz) > SHOT_TOLERANCE || Math.abs(fighter.position.y + 1.1 - shot.aim.y) > 1.5) continue
    const yaw = Math.atan2(fighter.position.x - shot.from.x, fighter.position.z - shot.from.z)
    if (fighter.blocking && facesCombatant(fighter, { position: shot.from, facing: 0 }, 0.1)) {
      blockFighter(fighter, yaw)
      continue
    }
    strikeFighter(fighter, shot.damage, shot.stagger, yaw)
  }
}

/** The shaman's cast: mend the wounded goblins around it, or, with none to mend, spit venom at the target. */
function castSpell(e: Enemy, target: NetFighter) {
  if (!sim) return
  const hasted = nearestTotem(e) !== undefined
  const wounded = sim.enemies.filter((other) => other !== e && !other.dead && !other.asleep && other.archetype.kind !== 'totem' &&
    other.health < other.maxHealth * 0.9 && combatDistance(e, other) <= SHAMAN_HEAL_REACH)
  if (wounded.length === 0) {
    looseShot(e, target, true)
    return
  }
  const i = enemyIndex(e)
  for (const other of wounded) {
    other.health = Math.min(other.maxHealth, other.health + Math.round(other.maxHealth * SHAMAN_HEAL * (hasted ? 1.25 : 1)))
    emitEnemyFx({ kind: 'heal', i, j: enemyIndex(other), x: e.position.x, y: e.position.y + 1.3, z: e.position.z,
      tx: other.position.x, ty: other.position.y + 1, tz: other.position.z, r: 0 })
  }
}

/**
 * Host: a boss's later waves answer him, called as his health falls past each
 * wave's share: the Goblin King strikes his gong, the Lich raises the dead
 * from his circle.
 */
function tickGong(s: Sim, si: number, mine: Enemy[], awake: Enemy[], dt: number) {
  const g = s.gauntlet
  if (!g) return
  const king = mine.find((e) => e.boss)
  if (!king || king.dead || king.asleep) return
  const waves = g.stages[si].waves.length
  const nextWave = Math.max(...awake.map((e) => e.wave)) + 1
  if (nextWave >= waves) return
  // The public raid boss also raises by the clock, once engaged, so the crowd never gets to settle on him.
  g.waveTimer += king.engaged ? dt : 0
  // A bursty crowd can cross several health thresholds in one second. A
  // negative timer is the Rising's short raise lock; normal dungeon bosses
  // retain their existing threshold behavior.
  if (king.archetype.raidBoss && g.waveTimer < 0) return
  const byClock = !!king.archetype.raidBoss && g.waveTimer >= RISING_RAISE_SECONDS
  if (!byClock && king.health / king.maxHealth > 1 - nextWave / waves) return
  g.waveTimer = king.archetype.raidBoss ? -RISING_RAISE_GAP_SECONDS : 0
  wakeWave(s, si, nextWave)
  if (king.health > 0 && !king.swing) {
    king.swing = createSwing('roar', elapsed)
    king.slamming = false
    king.blocking = false
    king.rollSeconds = 0
    playMotion(king, 'roar', true)
  }
  if (isCryptKit(s.style.id)) {
    // The Lich raises from his circle in the Vault; the yard's wardens and the Demon from the circle in the barrow.
    const circle = s.style.id === 'yard' ? YARD_CIRCLE : CRYPT_CIRCLE
    showNotice(`${king.archetype.name} raises the dead!`, 2.5)
    emitEnemyFx({ kind: 'raise', i: enemyIndex(king), j: -1, x: circle.x, y: simFloorY() + 0.2, z: circle.z, tx: 0, ty: 0, tz: 0, r: 3 })
    return
  }
  showNotice('The Goblin King sounds the gong!', 2.5)
  emitEnemyFx({ kind: 'gong', i: enemyIndex(king), j: -1, x: BOG_GONG.x, y: simFloorY() + 1.6, z: BOG_GONG.z, tx: 0, ty: 0, tz: 0, r: 0 })
}

/** Client (and solo host): show what a goblin did. */
function presentEnemyFx(fx: EnemyFxNet) {
  if (isHeadless()) return
  const at = Vector3.create(fx.x, fx.y, fx.z)
  switch (fx.kind) {
    case 'rising_phase': {
      const boss = sim?.enemies[fx.i]
      const messages: Record<number, string> = {
        2: 'SOUL SHIELD: destroy both Soul Anchors!',
        3: 'SHIELD BROKEN: strike now!',
        4: 'THE LAST SEAL BREAKS! Dodge the final storm!'
      }
      showNotice(messages[fx.j] ?? '', 5)
      if (boss) raidRaiseFx(boss.position)
      fxSound(fx.j === 4 ? 'roar' : 'gong', 0.8)
      return
    }
    case 'rising_stage': {
      const film = ({ 2: 'gargoyle', 3: 'lich', 4: 'gravekeeper' } as Record<number, string>)[fx.j]
      if (film) beginSceneTransition('', () => undefined, {
        videoUrl: risingFilm(film), videoSeconds: 8,
        chapter: { eyebrow: 'THE RISING / ' + fx.j + ' OF 4', title: RISING_STAGE_TITLES[fx.j] ?? 'The Rising',
          lines: ['Your party has recovered. Prepare for the next master.'], seconds: 3 }
      })
      return
    }

    case 'hunter_mark': {
      const scene=clientSim
      hunterBird(fx.tx,()=>{const enemy=scene?.enemies[fx.i];return scene===clientSim&&enemy&&!enemy.dead&&!enemy.returningHome?Vector3.clone(enemy.position):undefined},fx.r)
      return
    }
    case 'hunter_dive': hunterDive(fx.tx,fx.j===0); return
    case 'arrow':
    case 'venom': {
      const to = Vector3.create(fx.tx, fx.ty, fx.tz)
      const dx = to.x - at.x
      const dy = to.y - at.y
      const dz = to.z - at.z
      const flat = Math.sqrt(dx * dx + dz * dz)
      const venom = fx.kind === 'venom'
      launchShot({
        origin: at, yaw: Math.atan2(dx, dz), pitch: Math.atan2(dy, flat), motion: 'bow_shoot', finisher: false, hostile: true,
        profile: { kind: venom ? 'venom' : 'arrow', speed: venom ? VENOM_SPEED : ARROW_SPEED, range: Math.sqrt(flat * flat + dy * dy), radius: 0.3, count: 1, spread: 0 }
      })
      return
    }
    case 'blast': {
      const floor = Vector3.create(fx.x, simFloorY(), fx.z)
      fxSlam(floor, fx.r)
      fxExplosion(floor, fx.r)
      fxSound('explosion', 0.9)
      const local = getPlayerCombatPose()
      if (local) {
        const d = Vector3.distance(local.position, floor)
        if (d < 10) kickCrawlerCamera(Vector3.create(0, -Math.max(0.15, 0.5 - d * 0.04), 0.2))
      }
      return
    }
    // What a forged copy's stars unlock (src/shared/specials.ts): Echo's second number (and what
    // Wrath took from each body it reached), Wrath's blast, and the moment Undying kept a hero up.
    case 'echo':
      fxNumber(at, `${fx.j}`, 'heavy')
      if (fx.r > 0) fxSound('hit_heavy', 0.6)
      return
    case 'wrath': {
      const floor = Vector3.create(fx.x, simFloorY(), fx.z)
      fxSlam(floor, fx.r)
      fxMagicBurst(Vector3.create(fx.x, fx.y + 1, fx.z), Color4.create(1, 0.27, 0.3, 1), 1.6)
      fxSound('explosion', 0.6)
      return
    }
    case 'undying':
      fxMagicBurst(at, Color4.create(1, 0.85, 0.3, 1), 1.6)
      fxNumber(Vector3.create(at.x, at.y + 0.9, at.z), 'Undying', 'note')
      fxSound('reveal', 0.9)
      return
    case 'fuse':
      fxMagicBurst(at, Color4.create(1, 0.6, 0.2, 1), 0.35)
      fxSound('fire_flare', 0.45)
      return
    case 'heal': {
      const to = Vector3.create(fx.tx, fx.ty, fx.tz)
      fxMagicBurst(at, Color4.create(0.45, 1, 0.3, 1), 0.4)
      fxMagicBurst(to, Color4.create(0.45, 1, 0.3, 1), 0.6)
      fxGlitter(to, Color4.create(0.6, 1, 0.4, 1))
      fxSound('heal', 0.45)
      return
    }
    case 'gong':
      fxMagicBurst(at, Color4.create(1, 0.85, 0.3, 1), 1.4)
      fxSound('gong', 1)
      if (noticeSeconds === 0) showNotice('The Goblin King sounds the gong!', 2.5)
      return
    case 'hellfire': {
      const caster = sim?.enemies[fx.i]
      const from = caster
        ? Vector3.create(caster.position.x, caster.position.y + 2.15 * caster.archetype.scale, caster.position.z)
        : Vector3.create(fx.x, simFloorY() + 3, fx.z)
      hellfires.push(createHellfireFx(from, Vector3.create(fx.x, simFloorY(), fx.z)))
      fxSound('roar', 0.5)
      return
    }
    case 'raise': {
      // Grave-light out of the circle, and over every skeleton that just stood up. The raid boss's circle erupts.
      fxMagicBurst(at, Color4.create(0.3, 1, 0.5, 1), 1.6)
      fxGlitter(at, Color4.create(0.5, 1, 0.6, 1))
      if (fx.i >= 0 && sim?.enemies[fx.i]?.archetype.raidBoss) raidRaiseFx(at)
      fxSound('raise_dead', 1)
      if (sim) for (const e of sim.enemies) if (!e.asleep && !e.dead && !e.boss && e.stage >= 0 && sim.gauntlet?.stages[e.stage]?.kind === 'boss' && Vector3.distance(e.position, at) < 40) fxMagicBurst(Vector3.create(e.position.x, e.position.y + 0.6, e.position.z), Color4.create(0.3, 1, 0.5, 1), 0.6)
      if (noticeSeconds === 0) showNotice(`${(fx.i >= 0 && sim?.enemies[fx.i]?.archetype.name) || LICH_NAME} raises the dead!`, 2.5)
      return
    }
    case 'cannon': {
      // A gun fires: its report and smoke at the muzzle, the ball in the air, the ring where it will land.
      const muzzle = Vector3.create(fx.tx, fx.ty, fx.tz)
      fxExplosion(muzzle, 0.5)
      fxMagicBurst(muzzle, Color4.create(1, 0.75, 0.35, 1), 0.5)
      fxSound('thunder', 0.6)
      shells.push({ from: muzzle, at: Vector3.create(fx.x, simFloorY(), fx.z), radius: fx.r, age: 0, ball: ironBall(muzzle), decal: createDecal('ring') })
      const gunner = sim?.enemies[fx.i]
      if (gunner && gunner.loading === 'ready' && !gunner.dead) playMotion(gunner, 'menace_enter', true)
      return
    }
    case 'tentacle_slam': {
      slams.push({ at: Vector3.create(fx.x, simFloorY(), fx.z), radius: fx.r, age: 0, decal: createDecal('ring') })
      return
    }
    case 'tentacle_dive': {
      const arm = sim?.enemies[fx.i]
      if (arm) arm.tentTarget = 0
      fxSlam(Vector3.create(fx.x, simFloorY(), fx.z), 1.4)
      fxSound('dodge', 0.6)
      return
    }
    case 'tentacle_rise': {
      const arm = sim?.enemies[fx.i]
      if (arm) {
        // The snapshot carries the new spot a beat later; the arm is put there now so it comes up where the spray is.
        arm.position = Vector3.create(fx.x, simFloorY(), fx.z)
        arm.home = { position: Vector3.create(fx.x, simFloorY(), fx.z), facing: arm.facing }
        if (arm.loading === 'ready') syncTransform(arm)
        arm.tentTarget = 1
      }
      fxSlam(Vector3.create(fx.x, simFloorY(), fx.z), 1.6)
      fxMagicBurst(Vector3.create(fx.x, simFloorY() + 0.5, fx.z), Color4.create(0.6, 0.95, 0.9, 1), 0.9)
      fxSound('slam', 0.55)
      return
    }
    case 'rally': {
      // The boss is back on his feet with a fall to spare: a notice for which, a roar, and the camera jolted.
      const boss = sim?.enemies[fx.i]
      if (boss) boss.lives = fx.j
      const name = boss?.archetype.name ?? 'The captain'
      // Smoke where he went down, and the flare where he stands again (his post).
      fxDeathPuff(Vector3.create(fx.tx, fx.ty, fx.tz))
      fxMagicBurst(Vector3.create(fx.x, fx.y + 1.2, fx.z), Color4.create(1, 0.78, 0.3, 1), 1.4)
      fxGlitter(Vector3.create(fx.x, fx.y + 1.6, fx.z), Color4.create(1, 0.85, 0.4, 1))
      fxSound('roar', 1)
      kickCrawlerCamera(Vector3.create(0, -0.3, 0.15))
      showNotice(fx.j === 2 ? `${name} rallies! "Run out the guns!"` : fx.j === 1 ? `${name} calls his first mates!` : `${name} rallies!`, 3)
      return
    }
    case 'chest':
      presentChestOpen(fx.i, at)
      return
    case 'ambush':
      presentFrostAmbush()
      return
    case 'snare':
      // One of the Long Night's rune traps sprang (src/frostTraps.ts); `r` is the run's tally of what they have finished.
      presentFrostTrap(fx.j, fx.r)
      return
    case 'avenge': {
      // The boss over one of his own: a roar, an ember burst, and the word (with the guns, on the Coast).
      const boss = sim?.enemies[fx.i]
      if (boss) showNotice(fx.r ? `${boss.archetype.name}: "Give them the guns!"` : `${boss.archetype.name} roars over the fallen!`, 2.2)
      fxMagicBurst(Vector3.create(fx.x, fx.y + 1.2, fx.z), Color4.create(0.85, 0.2, 0.1, 1), 0.9)
      fxSound('roar', 0.9)
      return
    }
    case 'kraken_intro':
      // The Kraken shows itself: its arms up all over the islet, smashing the wreckage, before the ones it fights with come.
      showNotice('The Kraken rises!', 2.5)
      playKrakenIntro(at, fx.r, KRAKEN_INTRO_SECONDS)
      return
    case 'burst':
      // The Kraken under the deck: the planks marked where its arm will come through (src/coastSet.ts).
      presentDeckTentacle(at, fx.r, BURST_WINDUP)
      return
    default:
      if (!presentCoastTrapFx(fx)) presentBogTrapFx(fx)
      return
  }
}

// --- training targets ----------------------------------------------------------

/**
 * Something in the hall a hero can hit that is not an enemy: the training
 * dummies. They take every blow a hero can land (sword, arrow, bolt), show the
 * same numbers and impacts, and report each hit back; they have no health and
 * no host authority, so the hits stay on the client that threw them.
 */
export type TrainingTarget = {
  /** The hull's base: on the floor for a dummy, up the body for the Colossus's head. */
  position: Vector3
  /** Body size relative to a hero, for the projectile hull and the aim point. */
  scale: number
  /** What the blow lands on, for the chips it throws and the sound it makes. */
  material: 'wood' | 'straw' | 'stone'
  /** Hull radius and height in metres when not a hero-shaped body (the Colossus's parts). */
  radius?: number
  height?: number
  /** Only a shot reaches it (the head): never the sword's fallback, never the vertical-reach test. */
  rangedOnly?: boolean
  /** Multiplier on the number shown (weak points); the host applies its own. */
  damageScale?: number
  onHit: (damage: number, attacker: CombatPose, motion: HeroAttackMotion, heavy: boolean, finisher: boolean) => void
}
const trainingProviders: Array<() => TrainingTarget[]> = []

/** Add a source of hittable things (the hall's dummies, the raid's Colossus). */
export function setTrainingTargets(provider: () => TrainingTarget[]) {
  trainingProviders.push(provider)
}

function trainingTargets(): TrainingTarget[] {
  if (trainingProviders.length === 1) return trainingProviders[0]()
  const out: TrainingTarget[] = []
  for (const p of trainingProviders) out.push(...p())
  return out
}

/** What a hero's blow needs of whatever it lands on; enemies and training targets both fit. */
type StrikeTarget = CombatPose & { blocking: boolean; archetype: { scale: number }; aerial?: boolean }

/**
 * A training target as a body. Wide hulls (a leg of stone) present their
 * surface to the attacker: the reach tests are centre-to-centre for a hero-sized
 * body, so the centre is brought in by the hull's extra radius.
 */
function trainingBody(t: TrainingTarget, attacker?: CombatPose): StrikeTarget {
  const scale = t.height !== undefined ? t.height / 1.85 : t.scale
  const extra = (t.radius ?? 0.45 * t.scale) - 0.45
  let position = t.position
  if (attacker && extra > 0) {
    const dx = attacker.position.x - t.position.x
    const dz = attacker.position.z - t.position.z
    const d = Math.sqrt(dx * dx + dz * dz)
    const pull = Math.min(extra, Math.max(0, d - 0.3))
    if (d > 0.0001) position = Vector3.create(t.position.x + (dx / d) * pull, t.position.y, t.position.z + (dz / d) * pull)
  }
  return { position, facing: 0, blocking: false, archetype: { scale }, aerial: t.rangedOnly }
}

/** Indices below zero in the shared target space are training targets. */
function trainingIndex(i: number) {
  return -1 - i
}

function strikeTraining(attacker: CombatPose, t: TrainingTarget, motion: HeroAttackMotion, context: { finisher: boolean; skill?: SkillDef }, at?: Vector3) {
  const heavy = isHeavyMotion(motion) || context.finisher || !!context.skill
  const hit = context.skill ? skillHit(context.skill, false, localWeapon()) : resolveCombatHit(motion, false, context.finisher, localWeapon())
  hit.damage = withMight(hit.damage, localMight())
  if (t.damageScale) hit.damage = Math.max(1, Math.round(hit.damage * t.damageScale))
  const stone = t.material === 'stone'
  const hullRadius = t.radius ?? 0.45 * t.scale
  const dx = attacker.position.x - t.position.x
  const dz = attacker.position.z - t.position.z
  const d = Math.sqrt(dx * dx + dz * dz)
  // A sword meets a dummy between the two; a wide hull at its surface; a projectile where it landed.
  const contact = at ? Vector3.clone(at) : stone && d > 0.0001
    ? Vector3.create(t.position.x + (dx / d) * hullRadius, t.position.y + Math.min(1.3, (t.height ?? 1.85 * t.scale) * 0.4), t.position.z + (dz / d) * hullRadius)
    : Vector3.create((attacker.position.x + t.position.x) / 2, t.position.y + 1.15 * t.scale, (attacker.position.z + t.position.z) / 2)
  // Wood and straw, not flesh: chips and dust, a knock instead of a wet hit. Stone throws sparks.
  if (stone) fxImpact(contact, heavy, false)
  else fxWoodHit(contact, heavy, t.material === 'straw')
  const label = `${hit.damage}`
  const kind = context.finisher ? 'finisher' : heavy ? 'heavy' : 'damage'
  fxNumber(Vector3.create(contact.x, contact.y + 0.6, contact.z), label, kind)
  const sound: FxSound = stone ? (heavy ? 'hit_heavy' : 'hit_light') : t.material === 'straw' ? 'thud_straw' : 'thunk_wood'
  const vol = heavy ? 1 : 0.85
  fxSound(sound, vol)
  const weight = heavy ? 0.26 : 0.14
  kickCrawlerCamera(Vector3.create(Math.sin(attacker.facing) * weight, -weight * 0.3, Math.cos(attacker.facing) * weight))
  hitStopPlayer(heavy ? 0.08 : 0.05)
  publishImpact({ x: contact.x, y: contact.y, z: contact.z, heavy, blocked: false, label, kind, sound, vol, material: t.material })
  t.onHit(hit.damage, attacker, motion, heavy, context.finisher)
}

// --- player attacks ----------------------------------------------------------

/**
 * The best enemy (or training target) in front within `range` and the cone
 * `minDot`: near and centred wins. Training targets share the index space
 * below zero.
 */
function pickHeroTarget(attacker: CombatPose, range: number, minDot: number, verticalSlack = 0, shot = false): { e: StrikeTarget; index: number } | undefined {
  if (!sim) return undefined
  let best: { e: StrikeTarget; index: number } | undefined
  let bestScore = Infinity
  const consider = (e: StrikeTarget, index: number) => {
    // Hulls up a body (the Colossus's head) are for shots only, and the shot's own hull test judges the height.
    if (e.aerial && !shot) return
    const d = combatDistance(attacker, e)
    if (d > range || !facesCombatant(attacker, e, minDot)) return
    if (!e.aerial && Math.abs(attacker.position.y - e.position.y) > COMBAT_RULES.maximumVerticalReach + verticalSlack) return
    // Prefer near and centred targets.
    const dx = e.position.x - attacker.position.x
    const dz = e.position.z - attacker.position.z
    const dot = d > 0.0001 ? (Math.sin(attacker.facing) * dx + Math.cos(attacker.facing) * dz) / d : 1
    const score = d + (1 - dot) * 1.5
    if (score < bestScore) {
      bestScore = score
      best = { e, index }
    }
  }
  sim.enemies.forEach((e, index) => {
    if (e.loading !== 'ready' || e.dead || e.asleep) return
    consider(e, index)
  })
  trainingTargets().forEach((t, i) => consider(trainingBody(t, attacker), trainingIndex(i)))
  return best
}

/** Half-angle of the ranged classes' soft lock, as the dot product `facesCombatant` wants. */
function aimCos(): number {
  return Math.cos((heroClassOf(getPlayerCharacterState().characterId).aimCone * Math.PI) / 180)
}

function selectable(e: Enemy): boolean {
  return !!clientSim && clientSim.enemies.includes(e) && e.loading === 'ready' && e.visible &&
    !e.dead && !e.asleep && !e.returningHome && !clientSim.paused && !defeated
}

function selectedInRange(attacker: CombatPose, range: number): { e: Enemy; index: number } | undefined {
  const e = selectedEnemy
  if (!e || !selectable(e) || combatDistance(attacker, e) > range ||
    Math.abs(attacker.position.y - e.position.y) > COMBAT_RULES.maximumVerticalReach + 1) return undefined
  const index = clientSim!.enemies.indexOf(e)
  return index >= 0 ? { e, index } : undefined
}

function selectEnemy(e: Enemy) {
  if (targeting || !selectable(e) || hudConsumedWorldPointer()) return
  lastEnemyPointerAt = elapsed
  cancelGroundMove()
  selectedEnemy = e
  updateSelectedEnemy()
  const attacker = getPlayerCombatPose()
  const cid = getPlayerCharacterState().characterId
  if (!attacker || !cid) return
  const motion = heroClassOf(cid).light[0]
  const shot = shotProfile(cid, motion)
  const reach = (shot?.range ?? attackRange(motion)) + LOCK_MARGIN
  // A tap in range attacks now. Out of range it only locks the target, leaving
  // WASD/the mobile joystick able to cancel the automatic approach at once.
  const pointerLocked = PointerLock.getOrNull(engine.CameraEntity)?.isPointerLocked ?? false
  if (combatDistance(attacker, e) <= reach) {
    cancelPlayerApproach()
    if (!pointerLocked) tapCombatAction('light')
  } else {
    playerApproach = { target: e, moving: false, routeKey: '', cells: [] }
  }
}

function updateSelectedEnemy() {
  const e = selectedEnemy
  if (!e || !selectable(e)) {
    clearSelectedEnemy()
    return
  }
  if (selectedMarker) {
    const pulse = 0.65 + 0.35 * (0.5 + 0.5 * Math.sin(elapsed * 5))
    // The enemy root carries the renderer's snapshot glide. Parenting the ring
    // to it keeps both on the same smoothed path instead of following raw snaps.
    const marker = Transform.getMutable(selectedMarker.entity)
    marker.parent = e.root
    updateDecal(selectedMarker, true, Vector3.Zero(), 0.72 * e.archetype.scale, pulse, Color3.create(1, 0.78, 0.18))
  }
}

function manualMovementPressed(): boolean {
  return inputSystem.isPressed(InputAction.IA_FORWARD) || inputSystem.isPressed(InputAction.IA_BACKWARD) ||
    inputSystem.isPressed(InputAction.IA_LEFT) || inputSystem.isPressed(InputAction.IA_RIGHT) ||
    inputSystem.isPressed(InputAction.IA_WALK)
}

function readGroundClick(dt: number) {
  if(!targeting&&aimingMarkerVisible){if(groundMarker)updateDecal(groundMarker,false);aimingMarkerVisible=false;return}
  if(targeting){
    aimingMarkerVisible=true;heldEnemy=undefined
    pendingGroundClick=undefined;cancelGroundMove();cancelPlayerApproach()
    if(clientSim?.paused||defeated||!getPlayerCombatPose()||getPlayerCombatPose()!.health<=0){cancelGroundTarget();return}
    const e=targeting.def.effect
    if(e.kind!=='zone'&&e.kind!=='drain')return
    if(targeting.keyboard){
      const pose=getPlayerCombatPose()
      if(pose&&groundMarker){const at=zoneAim(pose,e.aimRange,'');updateDecal(groundMarker,true,at,e.radius,1,Color3.create(.3,1,.65))}
      return
    }
    const ray=PrimaryPointerInfo.getOrNull(engine.RootEntity)?.worldRayDirection
    const origin=Transform.getOrNull(engine.CameraEntity)?.position
    const pose=getPlayerCombatPose()
    if(!ray||!origin||!pose||ray.y>=-.001)return
    const distance=(simFloorY()-origin.y)/ray.y
    if(distance<=0)return
    const at=Vector3.create(origin.x+ray.x*distance,simFloorY(),origin.z+ray.z*distance)
    const valid=isDungeonFloor(at.x,at.z)&&Math.hypot(at.x-pose.position.x,at.z-pose.position.z)<=e.aimRange
    if(groundMarker)updateDecal(groundMarker,true,at,e.radius,1,valid?Color3.create(.3,1,.65):Color3.create(1,.2,.2))
    if(valid&&Date.now()-targeting.since>250&&!hudConsumedWorldPointer()&&!pointerOverExplorerUi()&&inputSystem.isTriggered(InputAction.IA_POINTER,PointerEventType.PET_DOWN)){
      const slot=confirmGroundTarget(at.x,at.z);if(groundMarker)updateDecal(groundMarker,false);if(slot!==undefined)tapSkillSlot(slot)
    }
    return
  }

  if (pendingGroundClick) {
    pendingGroundClick.delay -= dt
    if (pendingGroundClick.delay <= 0) {
      const at = pendingGroundClick.at
      pendingGroundClick = undefined
      if (hudConsumedWorldPointer() || pointerOverExplorerUi() || elapsed - lastEnemyPointerAt < 0.12 || !canStand(at.x, at.z)) return
      clearSelectedEnemy()
      groundMove = { destination: at, moving: false, routeKey: '', cells: [] }
      if (groundMarker) updateDecal(groundMarker, true, at, 0.42, 1, Color3.create(0.3, 0.82, 1))
    }
  }
  if (!inputSystem.isTriggered(InputAction.IA_POINTER, PointerEventType.PET_DOWN)) return
  if (PointerLock.getOrNull(engine.CameraEntity)?.isPointerLocked !== false || !clientSim?.enemies.length) return
  if (hudConsumedWorldPointer() || pointerOverExplorerUi()) return
  const modifier = InputModifier.getOrNull(engine.PlayerEntity)
  if (modifier?.mode?.$case === 'standard' && modifier.mode.standard.disableAll) return
  const dir = PrimaryPointerInfo.getOrNull(engine.RootEntity)?.worldRayDirection
  const origin = Transform.getOrNull(engine.CameraEntity)?.position
  const player = Transform.getOrNull(engine.PlayerEntity)?.position
  if (!dir || !origin || !player || dir.y >= -0.001) return
  const t = (player.y - origin.y) / dir.y
  if (t <= 0) return
  const at = Vector3.create(origin.x + dir.x * t, player.y, origin.z + dir.z * t)
  pendingGroundClick = { at, delay: 0.06 }
}

/** Explorer shrinks this rect when chat or another native HUD panel owns an edge of the screen. */
function pointerOverExplorerUi(): boolean {
  const canvas = UiCanvasInformation.getOrNull(engine.RootEntity)
  const point = PrimaryPointerInfo.getOrNull(engine.RootEntity)?.screenCoordinates
  const area = canvas?.interactableArea
  if (!canvas || !point || !area) return false
  return point.x < area.left || point.x > canvas.width - area.right ||
    point.y < area.top || point.y > canvas.height - area.bottom
}

function updateGroundMove() {
  const move = groundMove
  if (!move) return
  const pose = getPlayerCombatPose()
  const player = Transform.getOrNull(engine.PlayerEntity)
  const vitals = getPlayerVitals()
  if (manualMovementPressed() || !pose || !player || pose.health <= 0 || pose.swinging || vitals.dodging || vitals.blocking) {
    cancelGroundMove()
    return
  }
  // A newer click may replace `groundMove` while the renderer is still
  // completing the prior segment. Keep the new destination, but do not issue
  // another timed move until that one settles.
  if (move.moving || clickMoveInFlight) return
  const distance = Math.hypot(move.destination.x - player.position.x, move.destination.z - player.position.z)
  if (distance <= 0.16) {
    cancelGroundMove()
    return
  }
  const here = simCell(player.position.x, player.position.z)
  const there = simCell(move.destination.x, move.destination.z)
  const key = `${here.cx},${here.cy}>${there.cx},${there.cy}`
  if (move.routeKey !== key) {
    move.routeKey = key
    move.cells = findRoute(here, there)
  }
  let waypoint = move.destination
  if (!clearLine(player.position, move.destination)) {
    if (move.cells.length < 2) {
      cancelGroundMove()
      return
    }
    for (let i = move.cells.length - 1; i >= 1; i--) {
      const c = cellCenter(sim?.style ?? STYLES.open, move.cells[i].cx, move.cells[i].cy)
      const candidate = Vector3.create(c.x, player.position.y, c.z)
      if (clearLine(player.position, candidate)) {
        waypoint = candidate
        break
      }
    }
  }
  const dx = waypoint.x - player.position.x
  const dz = waypoint.z - player.position.z
  const waypointDistance = Math.hypot(dx, dz)
  if (waypointDistance < 0.03) {
    cancelGroundMove()
    return
  }
  const travel = Math.min(PLAYER_GROUND_STEP, waypointDistance)
  const to = Vector3.create(
    player.position.x + (dx / waypointDistance) * travel,
    player.position.y,
    player.position.z + (dz / waypointDistance) * travel
  )
  if (!clearLine(player.position, to)) {
    cancelGroundMove()
    return
  }
  move.moving = true
  clickMoveInFlight = true
  const duration = travel / PLAYER_APPROACH_SPEED
  beginPlayerPublishedTravel(player.position, to, duration)
  movePlayerTo({
    newRelativePosition: to,
    duration
  }).then((result) => {
    if (groundMove === move && result.success === false) cancelGroundMove()
  }).catch((error: unknown) => {
    if (groundMove === move) {
      console.log('[DG] click movement failed', error)
      cancelGroundMove()
    }
  }).finally(() => {
    clickMoveInFlight = false
    if (groundMove === move) move.moving = false
  })
}

function cancelGroundMove() {
  const wasMoving = groundMove?.moving ?? false
  pendingGroundClick = undefined
  groundMove = undefined
  clearPlayerPublishedTravel()
  if (groundMarker) updateDecal(groundMarker, false)
  if (wasMoving) stopPlayerTimedMove()
}

function updateHeldEnemyAttack() {
  if (inputSystem.isTriggered(InputAction.IA_POINTER, PointerEventType.PET_UP)) heldEnemy = undefined
  const e = heldEnemy
  if (!e || !selectable(e) || playerApproach) return
  // Pointer-lock combat already treats a held mouse button exactly like held E.
  // This bridge is for free-cursor desktop play and mobile long presses.
  if (PointerLock.getOrNull(engine.CameraEntity)?.isPointerLocked) return
  const attacker = getPlayerCombatPose()
  const reach = selectedLightReach()
  if (attacker && reach > 0 && combatDistance(attacker, e) <= reach) tapCombatAction('light')
}

function selectedLightReach(): number {
  const cid = getPlayerCharacterState().characterId
  if (!cid) return 0
  const motion = heroClassOf(cid).light[0]
  return (shotProfile(cid, motion)?.range ?? attackRange(motion)) + LOCK_MARGIN
}

function updatePlayerApproach() {
  const approach = playerApproach
  if (!approach) return
  if (manualMovementPressed() || !selectable(approach.target)) {
    cancelPlayerApproach()
    return
  }
  const pose = getPlayerCombatPose()
  const player = Transform.getOrNull(engine.PlayerEntity)
  if (!pose || !player || pose.health <= 0) {
    cancelPlayerApproach()
    return
  }
  // Ground movement and enemy approach share one renderer move owner. A new
  // enemy selection is coalesced here and begins after the current segment.
  if (approach.moving || clickMoveInFlight || pose.swinging || getPlayerVitals().dodging || getPlayerVitals().blocking) return
  const reach = selectedLightReach()
  const target = approach.target.position
  const distance = Math.hypot(target.x - player.position.x, target.z - player.position.z)
  if (reach <= 0 || distance <= reach) {
    cancelPlayerApproach()
    if (reach > 0) tapCombatAction('light')
    return
  }

  const here = simCell(player.position.x, player.position.z)
  const there = simCell(target.x, target.z)
  const key = `${here.cx},${here.cy}>${there.cx},${there.cy}`
  if (approach.routeKey !== key) {
    approach.routeKey = key
    approach.cells = findRoute(here, there)
  }
  let waypoint = target
  if (!clearLine(player.position, target)) {
    if (approach.cells.length < 2) {
      cancelPlayerApproach()
      return
    }
    for (let i = approach.cells.length - 1; i >= 1; i--) {
      const c = cellCenter(sim?.style ?? STYLES.open, approach.cells[i].cx, approach.cells[i].cy)
      const candidate = Vector3.create(c.x, player.position.y, c.z)
      if (clearLine(player.position, candidate)) {
        waypoint = candidate
        break
      }
    }
  }
  const dx = waypoint.x - player.position.x
  const dz = waypoint.z - player.position.z
  const waypointDistance = Math.hypot(dx, dz)
  if (waypointDistance < 0.05) {
    cancelPlayerApproach()
    return
  }
  const directToTarget = waypoint === target
  const travel = Math.min(PLAYER_APPROACH_STEP, directToTarget ? Math.max(0, distance - (reach - 0.12)) : waypointDistance)
  if (travel < 0.03) return
  const to = Vector3.create(
    player.position.x + (dx / waypointDistance) * travel,
    player.position.y,
    player.position.z + (dz / waypointDistance) * travel
  )
  if (!clearLine(player.position, to)) {
    cancelPlayerApproach()
    return
  }
  approach.moving = true
  clickMoveInFlight = true
  const duration = travel / PLAYER_APPROACH_SPEED
  beginPlayerPublishedTravel(player.position, to, duration)
  movePlayerTo({
    newRelativePosition: to,
    duration
  }).then((result) => {
    if (playerApproach === approach && result.success === false) cancelPlayerApproach()
  }).catch((error: unknown) => {
    if (playerApproach === approach) {
      console.log('[DG] click approach failed', error)
      cancelPlayerApproach()
    }
  }).finally(() => {
    clickMoveInFlight = false
    if (playerApproach === approach) approach.moving = false
  })
}

function cancelPlayerApproach() {
  const wasMoving = playerApproach?.moving ?? false
  playerApproach = undefined
  clearPlayerPublishedTravel()
  if (wasMoving) stopPlayerTimedMove()
}

/** A fresh move request replaces an in-flight glide at its current rendered position. */
function stopPlayerTimedMove() {
  clearPlayerPublishedTravel()
  const p = Transform.getOrNull(engine.PlayerEntity)?.position
  if (!p) return
  movePlayerTo({ newRelativePosition: Vector3.create(p.x, p.y, p.z), duration: 0.01 })
    .catch(() => undefined)
}

function clearSelectedEnemy() {
  cancelPlayerApproach()
  heldEnemy = undefined
  selectedEnemy = undefined
  if (selectedMarker) {
    updateDecal(selectedMarker, false)
    const marker = Transform.getMutable(selectedMarker.entity)
    marker.parent = undefined
  }
}

/**
 * Soft lock-on: turn the body to the best enemy in front and step in if it is
 * just out of reach. A shot locks over the class's range and cone and never
 * steps: the archer stands and looses.
 */
function lockOn(motion: HeroAttackMotion, context: AttackContext) {
  if (pvpAttackStart(motion, context)) return
  const attacker = getPlayerCombatPose()
  if (!attacker || attacker.health <= 0 || !clientSim || clientSim.paused || defeated) return
  sim = clientSim
  if (context.skill) {
    lockOnSkill(attacker, context.skill)
    return
  }
  const shot = shotProfile(getPlayerCharacterState().characterId, motion)
  // A leap locks on from three metres: it is the one swing that travels to its mark.
  const reach = shot ? shot.range : attackRange(motion)
  // Only when the enemy is actually there: swinging while running through a room
  // must not yank the body around or teleport the player toward distant targets.
  const best = selectedInRange(attacker, reach + LOCK_MARGIN) ??
    pickHeroTarget(attacker, reach + LOCK_MARGIN, shot ? aimCos() : LOCK_COS, shot ? 1.5 : 0, !!shot)
  if (!best) return
  const dx = best.e.position.x - attacker.position.x
  const dz = best.e.position.z - attacker.position.z
  const distance = Math.sqrt(dx * dx + dz * dz)
  if (distance > 0.0001) setPlayerFacingOverride(Math.atan2(dx, dz))
  // The wind-up's lunge closes the last gap so the blow lands at sword reach;
  // an enemy already that close gets a swing from a standstill.
  setPlayerStepIn(shot ? 0 : distance - STEP_TO)
}

/** roamingCombat asks before a ranged light: is someone at arm's length in front? */
function enemyWithin(range: number): boolean {
  const pvp = pvpEnemyWithin(range)
  if (pvp !== undefined) return pvp
  const attacker = getPlayerCombatPose()
  if (!attacker || !clientSim || clientSim.paused || defeated) return false
  sim = clientSim
  return !!selectedInRange(attacker, range) || !!pickHeroTarget(attacker, range, LOCK_COS)
}

/** Something living and awake stands within `range` of the hero, any direction: no moment for a shot (src/cinematics.ts). */
export function liveEnemyNear(range: number): boolean {
  const p = Transform.getOrNull(engine.PlayerEntity)?.position
  const s = clientSim
  if (!p || !s) return false
  return s.enemies.some((e) => !e.dead && !e.asleep && (e.position.x - p.x) ** 2 + (e.position.z - p.z) ** 2 <= range * range)
}

/** Minimal immutable combat data for the dungeon minimap. */
export type MinimapEnemy = Readonly<{ x: number; z: number; boss: boolean }>

export function minimapEnemies(): MinimapEnemy[] {
  const s = clientSim
  if (!s) return []
  return s.enemies
    .filter((e) => e.loading === 'ready' && e.visible && !e.dead && !e.asleep)
    .map((e) => ({ x: e.position.x, z: e.position.z, boss: e.boss }))
}

/** The enemies a projectile can reach right now, as bodies. */
function projectileTargets(): ProjectileTarget[] {
  const out: ProjectileTarget[] = []
  if (!clientSim || clientSim.paused) return out
  clientSim.enemies.forEach((e, index) => {
    if (e.loading !== 'ready' || e.dead || e.asleep) return
    out.push({ index, position: e.position, height: 1.85 * e.archetype.scale, radius: 0.45 * e.archetype.scale })
  })
  trainingTargets().forEach((t, i) => out.push({
    index: trainingIndex(i), position: t.position, height: t.height ?? 1.85 * t.scale, radius: t.radius ?? 0.45 * t.scale
  }))
  return out
}

function hitEnemies(motion: HeroAttackMotion, context: AttackContext) {
  if (pvpAttackContact(motion, context)) return
  const attacker = getPlayerCombatPose()
  if (!attacker || attacker.health <= 0 || !clientSim || clientSim.paused || defeated) return
  sim = clientSim
  if (context.skill) {
    castSkill(context.skill, attacker)
    return
  }
  if (isRangedAttack(motion)) {
    shootEnemies(attacker, motion, context)
    return
  }
  if (isPlayerDemonForm() && motion === 'heavy_combo_c') {
    fxSlam(Vector3.create(attacker.position.x, simFloorY(), attacker.position.z), 2.8)
    kickCrawlerCamera(Vector3.create(0, -0.3, 0))
  }
  // Everyone the swing can reach, nearest first. The nearest takes the blow in
  // full; a light also catches the next body for part of it, a heavy or a
  // finisher lands on all of them (combatActions MELEE).
  const reached: Array<{ e: Enemy; i: number; d: number }> = []
  sim.enemies.forEach((e, i) => {
    if (e.loading !== 'ready' || e.dead || e.asleep || e.returningHome || !attackCanReach(attacker, e, motion)) return
    reached.push({ e, i, d: combatDistance(attacker, e) })
  })
  reached.sort((a, b) => a.d - b.d)
  const best = reached[0]?.e
  const bestIndex = reached[0]?.i ?? -1
  if (!best || bestIndex < 0) {
    // Nobody to fight: a training dummy in reach takes the blow instead.
    let dummy: TrainingTarget | undefined
    let dummyDistance = Infinity
    for (const t of trainingTargets()) {
      if (t.rangedOnly) continue
      const body = trainingBody(t, attacker)
      if (!attackCanReach(attacker, body, motion)) continue
      const d = combatDistance(attacker, body)
      if (d < dummyDistance) {
        dummyDistance = d
        dummy = t
      }
    }
    if (dummy) strikeTraining(attacker, dummy, motion, context)
    return
  }
  presentPlayerStrike(attacker, best, motion, context)
  const wide = isHeavyMotion(motion) || context.finisher
  const others = wide ? reached.slice(1) : reached.slice(1, 2)
  for (const { e } of others) presentPlayerStrike(attacker, e, motion, { ...context, share: wide ? 1 : MELEE.cleaveSecondary })
  if (isHost()) {
    const hit = { finisher: context.finisher, weapon: localWeapon(), might: localMight() }
    applyPlayerHit(attacker, best, motion, hit)
    for (const { e } of others) applyPlayerHit(attacker, e, motion, { ...hit, might: hit.might * (wide ? 1 : MELEE.cleaveSecondary) })
  } else {
    // One report, for the body the client chose; the host finds the rest of the cleave itself.
    publishHitEnemy(bestIndex, motion, context.finisher)
  }
}

/**
 * Host: the bodies a reported swing also catches. The client's facing is not
 * trusted here, so the cleave is bounded by reach from the attacker and by
 * closeness to the body the client did name: the same knot of enemies.
 */
function cleaveFrom(attacker: CombatPose, struck: Enemy, motion: HeroAttackMotion, wide: boolean): Enemy[] {
  const s = sim
  if (!s || isRangedAttack(motion) || motion === 'bow_bash') return []
  const range = attackRange(motion) + 0.5
  const list: Array<{ e: Enemy; d: number }> = []
  for (const e of s.enemies) {
    if (e === struck || e.loading !== 'ready' || e.dead || e.asleep || e.returningHome) continue
    if (Math.abs(attacker.position.y - e.position.y) > COMBAT_RULES.maximumVerticalReach) continue
    const d = combatDistance(attacker, e)
    if (d > range || combatDistance(struck, e) > MELEE.cleaveSpread) continue
    list.push({ e, d })
  }
  list.sort((a, b) => a.d - b.d)
  return (wide ? list : list.slice(0, 1)).map((x) => x.e)
}

/**
 * The contact frame of a shot: the projectile leaves toward the soft-lock
 * target (or straight ahead) and lands its blow on whatever body it reaches,
 * through the same host/client path as a sword.
 */
function shootEnemies(attacker: CombatPose, motion: HeroAttackMotion, context: AttackContext) {
  const profile = shotProfile(getPlayerCharacterState().characterId, motion)
  if (!profile || !sim) return
  const target = pickHeroTarget(attacker, profile.range + LOCK_MARGIN, aimCos(), 1.5, true)
  const origin = Vector3.create(
    attacker.position.x + Math.sin(attacker.facing) * 0.35, attacker.position.y + SHOT_HEIGHT, attacker.position.z + Math.cos(attacker.facing) * 0.35)
  let yaw = attacker.facing
  let pitch = 0
  if (target) {
    const aimAt = Vector3.create(target.e.position.x, target.e.position.y + 1.1 * target.e.archetype.scale, target.e.position.z)
    const dx = aimAt.x - origin.x
    const dz = aimAt.z - origin.z
    const flat = Math.sqrt(dx * dx + dz * dz)
    if (flat > 0.0001) yaw = Math.atan2(dx, dz)
    pitch = Math.atan2(aimAt.y - origin.y, Math.max(0.5, flat))
  }
  const simAtLaunch = sim
  launchShot({
    origin, yaw, pitch, profile, motion, finisher: context.finisher, weapon: getPlayerWeapon(),
    // Each arrow of a volley lands its own blow; a projectile stops at the first body it meets.
    onHit: (t, at) => {
      // The sim may have been rebuilt while the arrow flew; the index means nothing then.
      if (simAtLaunch !== clientSim || !clientSim || clientSim.paused || defeated) return
      sim = clientSim
      if (t.index < 0) {
        const dummy = trainingTargets()[trainingIndex(t.index)]
        if (!dummy) return
        const shooter = getPlayerCombatPose() ?? attacker
        const dx = dummy.position.x - shooter.position.x
        const dz = dummy.position.z - shooter.position.z
        strikeTraining({ position: shooter.position, facing: dx * dx + dz * dz > 0.0001 ? Math.atan2(dx, dz) : shooter.facing }, dummy, motion, context, at)
        return
      }
      const e = sim.enemies[t.index]
      if (!e || e.dead || e.asleep || e.loading !== 'ready') return
      const shooter = getPlayerCombatPose() ?? attacker
      // Knockback goes the way the shot went, not the way the body has turned since.
      const dx = e.position.x - shooter.position.x
      const dz = e.position.z - shooter.position.z
      const from: CombatPose = { position: shooter.position, facing: dx * dx + dz * dz > 0.0001 ? Math.atan2(dx, dz) : shooter.facing }
      presentPlayerStrike(from, e, motion, context, at)
      if (isHost()) applyPlayerHit(from, e, motion, { finisher: context.finisher, weapon: localWeapon(), might: localMight() })
      else publishHitEnemy(t.index, motion, context.finisher)
    }
  })
  publishShot({ motion, x: origin.x, y: origin.y, z: origin.z, yaw, pitch })
}

function applyRemoteHit(id: string, index: number, motion: string, finisher: boolean) {
  if (!isHost()) return
  const s = simFor(partyOf(id))
  if (!s) return
  sim = s
  const attack = asHeroAttack(motion)
  const e = s.enemies[index]
  if (!attack || !e || e.dead || e.asleep || e.loading !== 'ready') return
  const attacker = allFighters().find((f) => f.address === id)
  // Reach is checked on the server pose with slack for the lunge the client
  // already played; facing is not, because the body yaw is still client-owned.
  // A shot's reach is its range (attackRange knows), with the same slack.
  if (!attacker) return
  // A ranged blow was decided where the projectile landed; the hero may stand a step up from there.
  const shot = isRangedAttack(attack)
  if (Math.abs(attacker.position.y - e.position.y) > COMBAT_RULES.maximumVerticalReach + (shot ? 2 : 0.5)) return
  if (combatDistance(attacker, e) > attackRange(attack) + 1.5) return
  // Only the class that owns the motion may claim it: a blade cannot report a volley.
  const cid = heroCharacters((owner) => owner === id)[0]
  if (!heroClassMotionAllowed(id, cid, attack)) return
  // The weapon is read off the hero's synced body: the client never states its own damage.
  const hit = { finisher, owner:id, weapon: weaponStats(heroWeapon(id), true, heroWeaponRank(id), heroWeaponLevel(id), heroWeaponAffix(id)), might: hostMight(id, cid) }
  applyPlayerHit(attacker, e, attack, hit)
  const wide = isHeavyMotion(attack) || finisher
  for (const other of cleaveFrom(attacker, e, attack, wide)) {
    applyPlayerHit(attacker, other, attack, { ...hit, might: hit.might * (wide ? 1 : MELEE.cleaveSecondary) })
  }
}

/** A hero's multiplier on damage dealt as the host applies it: their level, any buff on them, and the armor their body wears. */
function hostMight(id: string, cid: string | undefined): number {
  const form = skillById('dread_ascension')?.effect
  const transformedMight = (transformedUntil.get(id) ?? 0) > elapsed && form?.kind === 'transform' ? form.meleeMight : 1
  return heroBonusesFor(id, cid ?? '').might * Math.max(buffMight(id), transformedMight) *
    armorBonuses(heroLoadout(id), heroArmorRankOf(id), heroArmorLevelOf(id), heroArmorAffixOf(id)).might
}

// --- what a forged copy's stars unlock (src/shared/specials.ts) --------------------------

/** How far the hero's weapon has climbed, as their synced body declares it. */
function weaponStep(id: string): number {
  return specialStep(heroWeaponRank(id), heroWeaponLevel(id))
}

/** What the weapon's specials add to a blow on this body: Executioner on the nearly dead, Giantslayer on elites and bosses. A training target earns neither. */
function specialMight(step: number, target: StrikeTarget): number {
  const e = target as Partial<Enemy>
  if (e.health === undefined || e.maxHealth === undefined) return 1
  let might = 1
  if (step >= SPECIAL_STEPS[0] && e.health < e.maxHealth * EXECUTIONER.below) might *= EXECUTIONER.might
  if (step >= SPECIAL_STEPS[1] && (e.boss || e.archetype?.role === 'elite')) might *= GIANTSLAYER
  return might
}

const echoCount = new Map<string, number>()

/** Echo: whether this is the hero's fifth blow since the last that struck twice. */
function echoLands(id: string): boolean {
  const n = (echoCount.get(id) ?? 0) + 1
  echoCount.set(id, n % ECHO.every)
  return n >= ECHO.every
}

/**
 * A hero's blow of `damage` killed this body. Their armor's Bloodthirst heals
 * them, and a Mythic weapon's Wrath carries the blow to everything near (those
 * it kills pay their loot, but set off no further blast).
 */
function slay(e: Enemy, owner: string, step: number, damage: number) {
  kill(e)
  // A boss with falls left in him rallied instead.
  if (!e.dead || !isHost() || !sim) return
  const thirst = armorSpecialPieces(heroLoadout(owner), heroArmorRankOf(owner), heroArmorLevelOf(owner)).bloodthirst
  if (thirst > 0) healHero(owner, heroMaxHealth(owner) * BLOODTHIRST * thirst)
  if (step < MYTHIC_STEP) return
  emitEnemyFx({ kind: 'wrath', i: enemyIndex(e), j: -1, x: e.position.x, y: e.position.y, z: e.position.z, tx: 0, ty: 0, tz: 0, r: WRATH_RADIUS })
  for (const other of sim.enemies) {
    if (other === e || other.dead || other.asleep || other.loading !== 'ready' || other.returningHome) continue
    if (combatDistance(e, other) > WRATH_RADIUS || Math.abs(other.position.y - e.position.y) > COMBAT_RULES.maximumVerticalReach) continue
    other.engaged = true
    other.health = Math.max(0, other.health - risingDamage(other, damage))
    emitEnemyFx({ kind: 'echo', i: enemyIndex(other), j: damage, x: other.position.x, y: other.position.y + 2.1 * other.archetype.scale, z: other.position.z, tx: 0, ty: 0, tz: 0, r: 0 })
    if (other.health === 0) kill(other)
  }
}

/** The local hero's weapon, for the numbers it shows and the hits it hosts. */
function localWeapon(): WeaponModifiers {
  return weaponStats(getPlayerWeapon())
}

/** The local hero's bonus on damage dealt: their level (src/heroXp.ts), buffs, and their armor (src/armor.ts). */
function localMight(): number {
  const me = localAddress()
  const form = skillById('dread_ascension')?.effect
  const transformedMight = isPlayerDemonForm() && form?.kind === 'transform' ? form.meleeMight : 1
  return heroBonusesFor(me, getPlayerCharacterState().characterId ?? '').might * Math.max(buffMight(me), transformedMight) *
    armorBonuses(heroLoadout(me), heroArmorRankOf(me), heroArmorLevelOf(me), heroArmorAffixOf(me)).might
}

/** A blow's damage after the hero's level; a blow that landed never rounds to nothing. */
function withMight(damage: number, might: number): number {
  return damage > 0 ? Math.max(1, Math.round(damage * might)) : 0
}

/**
 * The enemies as the stream carries them. `all` for a joiner's first picture;
 * the 0.12 s stream leaves out what has not changed in a while: sleepers (a
 * client's sleeper is told nothing until it wakes, and `a` wakes it) and the
 * long dead (their death went out for 3 s). The client applies by index, so a
 * missing entry is simply left as it was.
 */
function enemySnaps(all = false): EnemySnap[] {
  const out: EnemySnap[] = []
  const enemies = sim?.enemies ?? []
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i]
    if (!all && ((e.asleep && !e.dead) || (e.dead && e.deadSeconds > 3))) continue
    out.push({ i, x: e.position.x, z: e.position.z, f: e.facing, h: e.health, m: e.motion, dead: e.dead, engaged: e.engaged, a: !e.asleep })
  }
  return out
}

/** Whether the champion's class fights with this motion (the host trusts no client's word for it). */
function heroClassMotionAllowed(id: string, cid: string | undefined, motion: HeroAttackMotion): boolean {
  const cls = (transformedUntil.get(id) ?? 0) > elapsed ? DEMON_FORM_CLASS : heroClassOf(cid)
  return cls.light.includes(motion) || cls.heavy === motion || cls.pointBlank?.motion === motion
}

function applyPlayerHit(
  attacker: CombatPose, e: Enemy, motion: HeroAttackMotion, context: { finisher: boolean; weapon: WeaponModifiers; might: number; owner?: string }
) {
  // A blow from inside the territory starts the fight. One from beyond the leash (an
  // arrow from the next room) only provokes: the enemy answers at its edge, and the
  // damage stands, because it never left home to earn the walk-back heal.
  if (inTerritory(e, attacker)) e.engaged = true
  else if (!e.engaged) {
    e.provoked = PROVOKED_SECONDS
    e.provokedFrom = { position: Vector3.clone(attacker.position), facing: attacker.facing }
    e.returningHome = false
  }
  const heavy = isHeavyMotion(motion)
  const guarded = e.blocking && facesCombatant(e, attacker, 0.1)
  const hit = resolveCombatHit(motion, guarded, context.finisher, context.weapon)
  const armored = e.hyperArmor && !context.finisher && !heavy
  const owner = context.owner ?? localAddress()
  const step = weaponStep(owner)
  const dealt = withMight(hit.damage, context.might * specialMight(step, e))
  const warded = e.archetype.kind !== 'totem' && nearestTotem(e) !== undefined
  const damage = armored ? Math.max(1, Math.round(dealt * 0.55)) : warded ? Math.max(1, Math.round(dealt * TOTEM_WARD)) : dealt
  const birdDamage=motion==='bow_shoot'||motion==='bow_volley'?consumeHunterMark(owner,e,context.weapon,context.might):0
  // Echo: every fifth blow that lands strikes again for a share of itself.
  const echo = step >= SPECIAL_STEPS[2] && damage > 0 && echoLands(owner) ? Math.max(1, Math.round(damage * ECHO.share)) : 0
  e.health = Math.max(0, e.health - risingDamage(e, damage + birdDamage + echo))
  if (echo) emitEnemyFx({ kind: 'echo', i: enemyIndex(e), j: echo, x: e.position.x, y: e.position.y + 2.1 * e.archetype.scale, z: e.position.z, tx: 0, ty: 0, tz: 0, r: 1 })
  // The clash carries: anyone idle within earshot turns toward it (the heavy blows further).
  hearNoise(attacker, heavy || context.finisher ? HEAR_RANGE * 1.3 : HEAR_RANGE, e)
  if (e.health === 0) {
    slay(e, owner, step, damage)
    return
  }
  if (!e.archetype.raidBoss) {
    e.hitStop = heavy || context.finisher ? 0.09 : 0.06
    setEquipmentTimeScale(e.body, 0.02)
  }
  if (!hit.interrupt || armored) return
  // The Warlord's poise: a single arrow or bolt wounds him but does not stop him
  // (the third of a string still does), and nothing stops a leap or a roll once
  // it has begun. Without this an archer at ten paces cancels every leap and he
  // never reaches anyone.
  const rangedLight = (motion === 'bow_shoot' || motion === 'cast_bolt') && !context.finisher
  const committed = e.swing?.motion === 'leap' || e.rollSeconds > 0
  if (e.boss && (rangedLight || committed)) return
  if (e.archetype.raidBoss) {
    if (elapsed < e.interruptReady) return
    e.interruptReady = elapsed + RISING_INTERRUPT_COOLDOWN
    e.hitStop = heavy || context.finisher ? 0.09 : 0.06
    setEquipmentTimeScale(e.body, 0.02)
  }
  e.swing = undefined
  e.slamming = false
  e.blocking = false
  hideDecals(e)
  resetRivalBrain(e.brain, 0.1, false)
  // A totem neither reels nor gives ground; it only splinters a little. A tentacle is rooted the same, but shudders unless mid-slam.
  if (e.archetype.kind === 'totem') return
  if (e.archetype.kind === 'tentacle') {
    if (e.motion !== 'attack_heavy' && e.tent?.phase === 'up') {
      playMotion(e, 'hit', true)
      e.tentClipUntil = elapsed + 0.85
    }
    return
  }
  e.stagger = hit.stagger
  playMotion(e, 'hit', true)
  if (!e.archetype.raidBoss && !e.archetype.anchored) move(e, Math.sin(attacker.facing) * hit.knockback, Math.cos(attacker.facing) * hit.knockback)
  syncTransform(e)
}

function presentPlayerStrike(
  attacker: CombatPose, e: StrikeTarget, motion: HeroAttackMotion, context: { finisher: boolean; skill?: SkillDef; share?: number }, at?: Vector3
) {
  const heavy = isHeavyMotion(motion) || !!context.skill
  const guarded = e.blocking && facesCombatant(e, attacker, 0.1)
  const hit = context.skill ? skillHit(context.skill, guarded, localWeapon()) : resolveCombatHit(motion, guarded, context.finisher, localWeapon())
  // A cleave's second body takes its share of the blow (combatActions MELEE).
  hit.damage = withMight(hit.damage, localMight() * (context.share ?? 1) * specialMight(weaponStep(localAddress()), e))
  // A sword meets the body between the two; a projectile where it landed.
  const contact = at ? Vector3.clone(at) : Vector3.create(
    (attacker.position.x + e.position.x) / 2, e.position.y + 1.15 * e.archetype.scale, (attacker.position.z + e.position.z) / 2)
  fxImpact(contact, heavy || context.finisher, hit.damage === 0)
  const kind = hit.damage === 0 ? 'blocked' : context.finisher ? 'finisher' : heavy ? 'heavy' : guarded ? 'blocked' : 'damage'
  const label = hit.damage === 0 ? 'Blocked' : `${hit.damage}`
  fxNumber(Vector3.create(contact.x, contact.y + 0.6, contact.z), label, kind)
  const sound = hit.damage === 0 || guarded ? 'block' : heavy || context.finisher ? 'hit_heavy' : 'hit_light'
  const vol = hit.damage === 0 ? 0.7 : 0.9
  fxSound(sound, vol)
  const weight = heavy ? 0.3 : context.finisher ? 0.26 : 0.16
  kickCrawlerCamera(Vector3.create(Math.sin(attacker.facing) * weight, -weight * 0.3, Math.cos(attacker.facing) * weight))
  hitStopPlayer(heavy || context.finisher ? 0.09 : 0.06)
  publishImpact({
    x: contact.x, y: contact.y, z: contact.z, heavy: heavy || context.finisher,
    blocked: hit.damage === 0, label, kind, sound, vol, material: ''
  })
}

// --- skills (src/shared/skills.ts) -----------------------------------------------------
//
// A skill fires at its clip's contact frame like any swing. Strikes and shots
// find their bodies on the client and report each blow (`hitSkill`), which
// the host validates against the class, the level, the reach and the cast it
// belongs to. Zones and auras are the host's alone: the client says where
// (`skillCast`), the host delivers the ticks and the buffs, and every client
// in the party draws the ground and the glow from the same message.

/** The numbers a skill's blow is measured by; shots stagger and shove a little, like a heavy arrow. */
function skillBlow(def: SkillDef): { mult: number; stagger: number; knockback: number } {
  const e = def.effect
  if (e.kind === 'strike' || e.kind === 'zone' || e.kind === 'line') return { mult: e.mult, stagger: e.stagger, knockback: e.knockback }
  if (e.kind === 'drain') return { mult: e.mult, stagger: 0.35, knockback: 0 }
  if (e.kind === 'shot') return { mult: e.mult, stagger: 0.7, knockback: def.id==='crescent_slash'?0:0.2 }
  return { mult: 0, stagger: 0, knockback: 0 }
}

function skillHit(def: SkillDef, guarded: boolean, weapon: WeaponModifiers) {
  const blow = skillBlow(def)
  return resolveSkillHit(blow.mult, blow.stagger, blow.knockback, guarded, weapon)
}

/** A pose at `from` turned toward `to`: knockback goes the way the blow came. */
function poseToward(from: Vector3, to: Vector3): CombatPose {
  const dx = to.x - from.x
  const dz = to.z - from.z
  return { position: from, facing: dx * dx + dz * dz > 0.0001 ? Math.atan2(dx, dz) : 0 }
}

/** Skill lock-on: a strike turns to the best body in its arc and steps in by its carry; an aimed skill locks like a shot. */
function lockOnSkill(attacker: CombatPose, def: SkillDef) {
  const e = def.effect
  if (e.kind === 'strike') {
    const cos = Math.cos((Math.min(90, e.arc) * Math.PI) / 180)
    const best = pickHeroTarget(attacker, e.range + e.carry + LOCK_MARGIN, Math.min(LOCK_COS, cos))
    if (best) {
      const dx = best.e.position.x - attacker.position.x
      const dz = best.e.position.z - attacker.position.z
      const distance = Math.sqrt(dx * dx + dz * dz)
      if (distance > 0.0001 && e.arc < 180) setPlayerFacingOverride(Math.atan2(dx, dz))
      setPlayerStepIn(Math.min(e.carry, Math.max(0, distance - STEP_TO)))
    } else {
      // Nobody there: the lunge still covers its ground, a turning cut stays put.
      setPlayerStepIn(e.carry)
    }
    return
  }
  setPlayerStepIn(0)
  const range = e.kind === 'shot' || e.kind === 'line' ? e.range
    : e.kind === 'zone' && e.at === 'aim' || e.kind === 'drain' ? e.aimRange : 0
  if (range <= 0) return
  const best = pickHeroTarget(attacker, range + LOCK_MARGIN, aimCos(), 1.5, true)
  if (!best) return
  const dx = best.e.position.x - attacker.position.x
  const dz = best.e.position.z - attacker.position.z
  if (dx * dx + dz * dz > 0.0001) setPlayerFacingOverride(Math.atan2(dx, dz))
}

/** The contact frame of a skill: deliver what the client delivers, and tell the host where it went. */
function castSkill(def: SkillDef, attacker: CombatPose) {
  presentVanguardStrike(def,attacker.position,attacker.facing)
  const e = def.effect
  switch (e.kind) {
    case 'strike':
      // The cast goes first so the host has it on record when the blows arrive.
      publishSkillCast(def.id, attacker.position.x, attacker.position.z, attacker.facing)
      strikeWithSkill(def, e, attacker)
      break
    case 'zone': {
      const at = e.at === 'self' ? Vector3.create(attacker.position.x, simFloorY(), attacker.position.z) : zoneAim(attacker, e.aimRange, def.id)
      publishSkillCast(def.id, at.x, at.z, attacker.facing)
      presentZone(def, at, true)
      break
    }
    case 'shot':
      publishSkillCast(def.id, attacker.position.x, attacker.position.z, attacker.facing)
      shootWithSkill(def, e, attacker)
      break
    case 'aura':
      publishSkillCast(def.id, attacker.position.x, attacker.position.z, attacker.facing)
      presentAura(def, attacker.position,localAddress())
      break
    case 'line':
      publishSkillCast(def.id, attacker.position.x, attacker.position.z, attacker.facing)
      presentLine(def, attacker.position, attacker.facing)
      break
    case 'drain': {
      const at = zoneAim(attacker, e.aimRange, def.id)
      publishSkillCast(def.id, at.x, at.z, attacker.facing)
      presentDrain(def, at, true, localAddress())
      break
    }
    case 'summon':
      publishSkillCast(def.id, attacker.position.x, attacker.position.z, attacker.facing)
      presentSummons(def, localAddress())
      break
    case 'transform':
      publishSkillCast(def.id, attacker.position.x, attacker.position.z, attacker.facing)
      presentTransformation(def, localAddress(), attacker.position)
      break
  }
}

/** Where an aimed zone lands: on the locked target, else `range` ahead, pulled back onto the floor. */
function zoneAim(attacker: CombatPose, range: number, skill:string): Vector3 {
  const chosen=consumeGroundTarget(skill)
  if(chosen)return Vector3.create(chosen.x,simFloorY(),chosen.z)
  const target = pickHeroTarget(attacker, range + LOCK_MARGIN, aimCos(), 1.5, true)
  if (target) return Vector3.create(target.e.position.x, simFloorY(), target.e.position.z)
  const sx = Math.sin(attacker.facing)
  const sz = Math.cos(attacker.facing)
  let d = range
  while (d > 0.5 && !isDungeonFloor(attacker.position.x + sx * d, attacker.position.z + sz * d)) d -= 0.5
  return Vector3.create(attacker.position.x + sx * d, simFloorY(), attacker.position.z + sz * d)
}

/** A strike skill: every body in the arc (or the nearest), enemies and training targets alike. */
function strikeWithSkill(def: SkillDef, e: Extract<SkillDef['effect'], { kind: 'strike' }>, attacker: CombatPose) {
  if (!sim) return
  const cos = Math.cos((e.arc * Math.PI) / 180)
  const inArc = (body: CombatPose, scale: number) => {
    const d = combatDistance(attacker, body)
    if (d > e.range + 0.45 * scale) return undefined
    if (e.arc < 180 && !facesCombatant(attacker, body, cos)) return undefined
    if (Math.abs(attacker.position.y - body.position.y) > COMBAT_RULES.maximumVerticalReach) return undefined
    return d
  }
  const found: Array<{ d: number; enemy?: Enemy; index: number; dummy?: TrainingTarget }> = []
  sim.enemies.forEach((en, index) => {
    if (en.loading !== 'ready' || en.dead || en.asleep || en.returningHome) return
    const d = inArc(en, en.archetype.scale)
    if (d !== undefined) found.push({ d, enemy: en, index })
  })
  for (const t of trainingTargets()) {
    if (t.rangedOnly) continue
    const d = inArc(trainingBody(t, attacker), t.scale)
    if (d !== undefined) found.push({ d, index: -1, dummy: t })
  }
  found.sort((a, b) => a.d - b.d)
  const hits = e.all ? found : found.slice(0, 1)
  for (const h of hits) {
    if (h.dummy) {
      strikeTraining(poseToward(attacker.position, h.dummy.position), h.dummy, 'attack_heavy', { finisher: false, skill: def })
      continue
    }
    const en = h.enemy!
    const from = poseToward(attacker.position, en.position)
    presentPlayerStrike(from, en, def.motion as HeroAttackMotion, { finisher: false, skill: def })
    if (isHost()) applySkillHit(from, en, def, { weapon: localWeapon(), might: localMight() })
    else publishHitSkill(h.index, def.id)
  }
  if (e.all && hits.length) {
    fxSlam(Vector3.create(attacker.position.x, simFloorY(), attacker.position.z), e.range * 0.6)
  }
}

/** A shot skill: the class's missile with the skill's twist, landing through the same path as a sword. */
function shootWithSkill(def: SkillDef, e: Extract<SkillDef['effect'], { kind: 'shot' }>, attacker: CombatPose) {
  const profile = skillShotProfile(def)
  if (!profile || !sim) return
  const target = pickHeroTarget(attacker, profile.range + LOCK_MARGIN, aimCos(), 1.5, true)
  const origin = Vector3.create(
    attacker.position.x + Math.sin(attacker.facing) * 0.35, attacker.position.y + SHOT_HEIGHT, attacker.position.z + Math.cos(attacker.facing) * 0.35)
  let yaw = attacker.facing
  let pitch = 0
  if (target) {
    const aimAt = Vector3.create(target.e.position.x, target.e.position.y + 1.1 * target.e.archetype.scale, target.e.position.z)
    const dx = aimAt.x - origin.x
    const dz = aimAt.z - origin.z
    const flat = Math.sqrt(dx * dx + dz * dz)
    if (flat > 0.0001) yaw = Math.atan2(dx, dz)
    pitch = Math.atan2(aimAt.y - origin.y, Math.max(0.5, flat))
  }
  const simAtLaunch = sim
  const chained = new Set<number>()
  const fanHits = new Set<number>()
  launchShot({
    origin, yaw, pitch, profile, skillId: (def.cls==='bow'||def.cls==='magic'||def.cls==='grave')?def.id:undefined, motion: def.motion as HeroAttackMotion, finisher: false,
    onHit: (t, at) => {
      if (simAtLaunch !== clientSim || !clientSim || clientSim.paused || defeated) return
      sim = clientSim
      if(def.id==='scatterburst'){if(fanHits.has(t.index))return;fanHits.add(t.index)}
      landSkillShot(def, t, at, attacker)
      if (e.variant === 'chain' && !chained.size) {
        // The Wailing Host's skull flew here itself; the others draw the bolt that carried them.
        if(def.cls!=='grave'){def.id==='thunder_chain'?thunderArc(origin,at):chainLightning(origin,at);fxSound('lightning_zap',.45)}
        chained.add(t.index)
        chainFrom(def, e, t, at, attacker, chained)
      }
    }
  })
  publishShot({ motion: `skill:${def.id}`, x: origin.x, y: origin.y, z: origin.z, yaw, pitch })
}

/** A skill's projectile reached a body: present the blow and put it on the host's path. */
function landSkillShot(def: SkillDef, t: ProjectileTarget, at: Vector3, attacker: CombatPose) {
  if (!sim) return
  if(def.cls==='magic')strikerFx(def.id,at,def.effect.kind==='shot'?(def.effect.radius??.6):.6,.5)
  if(def.cls==='grave')graveSouls(Vector3.create(at.x,at.y-1,at.z),.9,3,'burst',.6,.36)
  const shooter = getPlayerCombatPose() ?? attacker
  if (t.index < 0) {
    const dummy = trainingTargets()[trainingIndex(t.index)]
    if (dummy) strikeTraining(poseToward(shooter.position, dummy.position), dummy, 'attack_heavy', { finisher: false, skill: def }, at)
    return
  }
  const en = sim.enemies[t.index]
  if (!en || en.dead || en.asleep || en.loading !== 'ready') return
  const from = poseToward(shooter.position, en.position)
  presentPlayerStrike(from, en, def.motion as HeroAttackMotion, { finisher: false, skill: def }, at)
  if (isHost()) applySkillHit(from, en, def, { weapon: localWeapon(), might: localMight() })
  else publishHitSkill(t.index, def.id)
}

/** The chain bolt: from the first body, arc to the nearest unhit body within reach, and again. */
function chainFrom(
  def: SkillDef, e: Extract<SkillDef['effect'], { kind: 'shot' }>, first: ProjectileTarget, at: Vector3, attacker: CombatPose, hit: Set<number>
) {
  let last = first
  let lastAt = at
  const reach = e.reach ?? 4
  for (let n = 0; n < (e.chain ?? 0); n++) {
    let best: ProjectileTarget | undefined
    let bestD = Infinity
    for (const t of projectileTargets()) {
      if (hit.has(t.index)) continue
      const dx = t.position.x - last.position.x
      const dz = t.position.z - last.position.z
      const d = Math.sqrt(dx * dx + dz * dz)
      if (d <= reach && d < bestD) {
        bestD = d
        best = t
      }
    }
    if (!best) break
    hit.add(best.index)
    const to = Vector3.create(best.position.x, best.position.y + Math.min(1.2, best.height * 0.6), best.position.z)
    if(def.cls==='grave'){graveChain(lastAt,to,n*.09);if(n%2===0)fxSound('ghost_wail',.3)}
    else{def.id==='thunder_chain'?thunderArc(lastAt,to,(n+1)*.07):fxChainArc(lastAt,to);if(n%2===1)fxSound('lightning_zap',.3)}
    landSkillShot(def, best, to, attacker)
    last = best
    lastAt = to
  }
}

/** The arc between two chained bodies: a run of sparks along the line. */
function fxChainArc(from: Vector3, to: Vector3) {
  chainLightning(from,to)
  fxSound('swing_heavy',.25)
}

// One mark per Scout. Enemy identity prevents marks leaking into another run.
const hunterMarks=new Map<string,{enemy:Enemy;until:number;charges:number}>()
function hunterKey(owner:string){let h=0;for(let i=0;i<owner.length;i++)h=(Math.imul(h,31)+owner.charCodeAt(i))|0;return h}
function setHunterMark(owner:string,enemy:Enemy){
 for(const [id,m] of hunterMarks)if(m.until<=elapsed||m.enemy.dead)hunterMarks.delete(id)
 hunterMarks.set(owner,{enemy,until:elapsed+HUNTER_MARK.seconds,charges:HUNTER_MARK.charges})
 emitEnemyFx({kind:'hunter_mark',i:enemyIndex(enemy),j:3,x:enemy.position.x,y:enemy.position.y,z:enemy.position.z,tx:hunterKey(owner),ty:0,tz:0,r:HUNTER_MARK.seconds})
}
function consumeHunterMark(owner:string,enemy:Enemy,weapon:WeaponModifiers,might:number){
 const mark=hunterMarks.get(owner)
 if(!mark)return 0
 if(mark.until<=elapsed||mark.enemy.dead||mark.enemy.returningHome){hunterMarks.delete(owner);return 0}
 if(mark.enemy!==enemy||mark.charges<=0)return 0
 mark.charges--
 emitEnemyFx({kind:'hunter_dive',i:enemyIndex(enemy),j:mark.charges,x:enemy.position.x,y:enemy.position.y,z:enemy.position.z,tx:hunterKey(owner),ty:0,tz:0,r:0})
 if(mark.charges===0)hunterMarks.delete(owner)
 return withMight(resolveSkillHit(HUNTER_MARK.diveMult,0,0,false,weapon).damage,might)
}

/** Host: a skill's blow on an enemy, from a strike's arc, a shot, or a zone's tick. */
function applySkillHit(attacker: CombatPose, e: Enemy, def: SkillDef, context: { weapon: WeaponModifiers; might: number; owner?: string }) {
  if (inTerritory(e, attacker)) e.engaged = true
  else if (!e.engaged) {
    e.provoked = PROVOKED_SECONDS
    e.provokedFrom = { position: Vector3.clone(attacker.position), facing: attacker.facing }
    e.returningHome = false
  }
  const guarded = e.blocking && facesCombatant(e, attacker, 0.1)
  const hit = skillHit(def, guarded, context.weapon)
  // Skills carry a heavy's weight: hyper armour does not blunt them.
  const owner=context.owner??localAddress()
  const birdDamage=def.cls==='bow'&&def.effect.kind==='shot'&&def.id!=='deadeye'?consumeHunterMark(owner,e,context.weapon,context.might):0
  const step = weaponStep(owner)
  const dealt = withMight(hit.damage, context.might * specialMight(step, e))
  e.health = Math.max(0, e.health - risingDamage(e, dealt + birdDamage))
  if(def.id==='deadeye'&&e.health>0)setHunterMark(owner,e)
  if (e.health === 0) {
    slay(e, owner, step, dealt)
    return
  }
  const committed = e.swing?.motion === 'leap' || e.rollSeconds > 0
  if (e.boss && committed) return
  if (e.archetype.raidBoss) {
    if (elapsed < e.interruptReady) return
    e.interruptReady = elapsed + RISING_INTERRUPT_COOLDOWN
  }
  e.hitStop = 0.09
  setEquipmentTimeScale(e.body, 0.02)
  e.swing = undefined
  e.slamming = false
  e.blocking = false
  hideDecals(e)
  resetRivalBrain(e.brain, 0.1, false)
  e.stagger = hit.stagger
  playMotion(e, 'hit', true)
  if (!e.archetype.raidBoss) move(e, Math.sin(attacker.facing) * hit.knockback, Math.cos(attacker.facing) * hit.knockback)
  syncTransform(e)
}

/** Whether this hero may use the skill at all: their class owns it and their level has reached it. */
function skillAllowed(id: string, cid: string | undefined, def: SkillDef): boolean {
  return (transformedUntil.get(id) ?? 0) <= elapsed && heroClassOf(cid).id === def.cls && heroLevel(id, cid ?? '') >= requiredSkillLevel(def) && serverSkillEquipped(id, cid ?? '', def.id)
}

/** Host: another client's report that a skill's blow landed on enemy `i`. */
function applyRemoteSkillHit(id: string, index: number, skill: string) {
  if (!isHost()) return
  const def = skillById(skill)
  const s = simFor(partyOf(id))
  if (!def || !s) return
  sim = s
  const e = s.enemies[index]
  if (!e || e.dead || e.asleep || e.loading !== 'ready') return
  const attacker = allFighters().find((f) => f.address === id)
  if (!attacker) return
  const cid = heroCharacters((owner) => owner === id)[0]
  if (!skillAllowed(id, cid, def)) return
  // Only strikes and shots report their blows; zones are the host's own, auras hurt no one.
  const eff = def.effect
  const reach = eff.kind === 'strike' ? eff.range + 1.5 : eff.kind === 'shot' ? eff.range + 1.5 : 0
  if (reach === 0 || combatDistance(attacker, e) > reach) return
  if (Math.abs(attacker.position.y - e.position.y) > COMBAT_RULES.maximumVerticalReach + (eff.kind === 'shot' ? 2 : 0.5)) return
  if (!claimSkillHit(id, def)) return
  applySkillHit(poseToward(attacker.position, e.position), e, def, { owner:id, weapon: weaponStats(heroWeapon(id), true, heroWeaponRank(id), heroWeaponLevel(id), heroWeaponAffix(id)), might: hostMight(id, cid) })
}

/** Host: a blow belongs to a cast the hero made recently, and that cast has blows left to give. */
function claimSkillHit(id: string, def: SkillDef): boolean {
  const rec = casts.get(`${id}|${def.id}`)
  if (!rec || elapsed - rec.at > CAST_CLAIM_SECONDS) return false
  const eff = def.effect
  const limit = def.id==='deadeye'?1:eff.kind === 'strike' ? (eff.all ? 16 : 2) : eff.kind === 'shot' ? (eff.variant === 'chain' ? (eff.chain ?? 0) + 1 : 16) : 0
  if (rec.hits >= limit) return false
  rec.hits++
  return true
}

/** Host: a hero's skill fired. Record the cast; deliver auras and zones. */
function hostSkillCast(id: string, def: SkillDef, x: number, z: number, yaw: number) {
  const cid = heroCharacters((owner) => owner === id)[0]
  if (!skillAllowed(id, cid, def)) return
  const key = `${id}|${def.id}`
  const prev = casts.get(key)
  if (prev && elapsed - prev.at < def.cooldown - COOLDOWN_SLACK) return
  casts.set(key, { at: elapsed, hits: 0 })
  const e = def.effect
  if (e.kind === 'aura') {
    const targets = e.target === 'self' ? [id] : e.wholeParty ? [id, ...allFighters().filter(f => f.address !== id && !!partyOf(id) && partyOf(f.address) === partyOf(id)).map(f => f.address)] : partyNear(id, e.radius)
    for (const t of targets) {
      if (e.revive) reviveHero(t, true)
      if (e.heal > 0) healHero(t, Math.max(e.heal, Math.round(heroMaxHealth(t)*(e.healPercent??0))))
      if (e.seconds > 0 && (e.might !== 1 || e.toughness !== 1)) applyBuff(t, def.id, e.might, e.toughness, e.seconds)
    }
  } else if (e.kind === 'zone') {
    const s = simFor(partyOf(id))
    if (!s) return
    const here = heroPosition(id)
    // The circle lands within the skill's aim of the caster, or not at all.
    if (here && Math.hypot(x - here.x, z - here.z) > e.aimRange + 3) return
    if (e.movement) applyBuff(id, def.id, 1, 1, e.seconds)
    s.zones.push({
      def, x, z, ticksLeft: e.ticks, interval: e.ticks > 1 ? e.seconds / (e.ticks - 1) : 0,
      // An aimed circle is a telegraph first; a slam lands with the blow.
      timer: e.at === 'aim' ? ZONE_TELEGRAPH : 0,
      caster: id, weapon: weaponStats(heroWeapon(id), true, heroWeaponRank(id), heroWeaponLevel(id), heroWeaponAffix(id)), might: hostMight(id, cid), healed: 0
    })
  } else if (e.kind === 'drain') {
    const s = simFor(partyOf(id))
    if (!s) return
    const here = heroPosition(id)
    if (here && Math.hypot(x - here.x, z - here.z) > e.aimRange + 3) return
    s.zones.push({
      def, x, z, ticksLeft: e.ticks, interval: e.ticks > 1 ? e.seconds / (e.ticks - 1) : 0,
      timer: ZONE_TELEGRAPH, caster: id,
      weapon: weaponStats(heroWeapon(id), true, heroWeaponRank(id), heroWeaponLevel(id), heroWeaponAffix(id)),
      might: hostMight(id, cid), healed: 0
    })
  } else if (e.kind === 'line') {
    hostLineCast(id, def, x, z, yaw, cid)
  } else if (e.kind === 'summon') {
    hostSummons(id, def, cid)
  } else if (e.kind === 'transform') {
    applyBuff(id, def.id, e.meleeMight, 1, e.seconds)
    transformedUntil.set(id, elapsed + e.seconds)
  }
}

/** Host: one Gravespike cast hits each body at most once along the aimed line. */
function hostLineCast(id: string, def: SkillDef, x: number, z: number, yaw: number, cid: string | undefined) {
  if (def.effect.kind !== 'line') return
  const s = simFor(partyOf(id))
  const here = heroPosition(id)
  if (!s || !here || Math.hypot(x - here.x, z - here.z) > 3) return
  sim = s
  const e = def.effect
  const origin = Vector3.create(here.x, simFloorY(), here.z)
  const sx = Math.sin(yaw)
  const sz = Math.cos(yaw)
  const weapon = weaponStats(heroWeapon(id), true, heroWeaponRank(id), heroWeaponLevel(id), heroWeaponAffix(id))
  for (const enemy of s.enemies) {
    if (enemy.loading !== 'ready' || enemy.dead || enemy.asleep) continue
    const dx = enemy.position.x - origin.x
    const dz = enemy.position.z - origin.z
    const along = dx * sx + dz * sz
    const across = Math.abs(dx * sz - dz * sx)
    if (along < -0.4 || along > e.range + 0.45 * enemy.archetype.scale || across > e.radius + 0.35 * enemy.archetype.scale) continue
    const before = enemy.health
    applySkillHit(poseToward(origin, enemy.position), enemy, def, { weapon, might: hostMight(id, cid) })
    presentHostHit(s.party, Vector3.create(enemy.position.x, enemy.position.y + 1.15 * enemy.archetype.scale, enemy.position.z), before - enemy.health)
  }
}

function hostSummons(id: string, def: SkillDef, cid: string | undefined) {
  if (def.effect.kind !== 'summon') return
  const s = simFor(partyOf(id))
  if (!s) return
  s.summons = s.summons.filter((summon) => summon.owner !== id)
  const weapon = weaponStats(heroWeapon(id), true, heroWeaponRank(id), heroWeaponLevel(id), heroWeaponAffix(id))
  for (let i = 0; i < def.effect.count; i++) {
    s.summons.push({ owner: id, left: def.effect.seconds, attackIn: 0.35 + i * 0.22, def, weapon, might: hostMight(id, cid) })
  }
}

/** Host: spectral warriors are untargetable timed damage sources that pursue the nearest living enemy. */
function tickSummons(s: Sim, dt: number) {
  for (let i = s.summons.length - 1; i >= 0; i--) {
    const summon = s.summons[i]
    summon.left -= dt
    summon.attackIn -= dt
    if (summon.left <= 0) {
      s.summons.splice(i, 1)
      continue
    }
    if (summon.attackIn > 0 || summon.def.effect.kind !== 'summon') continue
    const owner = heroPosition(summon.owner)
    if (!owner) continue
    let target: Enemy | undefined
    let distance = 10
    for (const enemy of s.enemies) {
      if (enemy.loading !== 'ready' || enemy.dead || enemy.asleep || enemy.returningHome) continue
      const d = Math.hypot(enemy.position.x - owner.x, enemy.position.z - owner.z)
      if (d < distance) {
        distance = d
        target = enemy
      }
    }
    summon.attackIn = 1.2
    if (!target) continue
    const hit = resolveSkillHit(summon.def.effect.damageShare * 0.75, 0.4, 0.08, false, summon.weapon)
    const before = target.health
    target.engaged = true
    target.health = Math.max(0, target.health - withMight(hit.damage, summon.might))
    target.hitStop = 0.05
    if (target.health === 0) kill(target)
    else {
      target.stagger = Math.max(target.stagger, hit.stagger)
      playMotion(target, 'hit', true)
    }
    presentHostHit(s.party, Vector3.create(target.position.x, target.position.y + 1.15 * target.archetype.scale, target.position.z), before - target.health)
  }
}

/** The caster and the standing members of their party within `radius` of them. */
function partyNear(id: string, radius: number): string[] {
  const here = heroPosition(id)
  const party = partyOf(id)
  const out = [id]
  if (!here) return out
  for (const f of allFighters()) {
    if (f.address === id || partyOf(f.address) !== party || f.health <= 0) continue
    if (Math.hypot(f.position.x - here.x, f.position.z - here.z) <= radius) out.push(f.address)
  }
  return out
}

/** Host: deliver the zones' blows as their timers come due. */
function tickZones(dt: number) {
  if (!sim) return
  for (let i = sim.zones.length - 1; i >= 0; i--) {
    const z = sim.zones[i]
    z.timer -= dt
    if (z.timer > 0) continue
    // Preserve elapsed remainder for Striker's timed fields, matching the
    // client timeline instead of adding one frame of delay to every pulse.
    if (z.def.cls === 'magic') {
      while (z.timer <= 0 && z.ticksLeft > 0) {
        zoneTick(z)
        z.ticksLeft--
        if (z.ticksLeft > 0) z.timer += z.interval
      }
      if (z.ticksLeft <= 0) sim.zones.splice(i, 1)
      continue
    }
    zoneTick(z)
    z.ticksLeft--
    if (z.ticksLeft <= 0) sim.zones.splice(i, 1)
    else z.timer = z.interval
  }
}

function zoneTick(z: Zone) {
  if (!sim || (z.def.effect.kind !== 'zone' && z.def.effect.kind !== 'drain')) return
  const effect = z.def.effect
  const radius = effect.radius
  const impactDef:SkillDef=effect.kind==='zone'&&z.ticksLeft===effect.ticks&&effect.firstMult!==undefined?{...z.def,effect:{...effect,mult:effect.firstMult,stagger:effect.firstStagger??effect.stagger}}:z.def
  let damage = 0
  for (const e of sim.enemies) {
    if (e.loading !== 'ready' || e.dead || e.asleep) continue
    const dx = e.position.x - z.x
    const dz = e.position.z - z.z
    if (Math.sqrt(dx * dx + dz * dz) > radius + 0.45 * e.archetype.scale) continue
    if (Math.abs(e.position.y - simFloorY()) > 1.5) continue
    const before = e.health
    applySkillHit(poseToward(Vector3.create(z.x, e.position.y, z.z), e.position), e, impactDef, { weapon: z.weapon, might: z.might })
    const dealt = before - e.health
    damage += dealt
    presentHostHit(sim.party, Vector3.create(e.position.x, e.position.y + 1.15 * e.archetype.scale, e.position.z), dealt)
  }
  if (effect.kind === 'drain' && damage > 0 && z.healed < effect.healCap) {
    const amount = Math.min(effect.healCap - z.healed, Math.max(1, Math.round(damage * effect.leech)))
    z.healed += amount
    healHero(z.caster, amount)
  }
}

/** A blow the host landed itself (a zone's tick): the number and the hit, for every client in the party. */
function presentHostHit(party: string, at: Vector3, damage: number) {
  const p = {
    id: `zone:${party}`, x: at.x, y: at.y, z: at.z, heavy: true, blocked: false,
    label: `${damage}`, kind: 'heavy', sound: 'hit_heavy' as FxSound, vol: 0.7, material: ''
  }
  if (isHeadless()) sendNet('impact', p)
  else if (samePhase(p.id)) presentImpact(p)
}

// --- skills: what the clients see -----------------------------------------------------------------

/** Seconds an aimed circle shows before its first blow. */
const ZONE_TELEGRAPH = 0.35

type ZoneFx = {
  winterLaunched?: number
  def: SkillDef
  at: Vector3
  decal: Decal
  age: number
  ticked: number
  /** Ours: the blows on training targets (the yard's dummies, the Colossus) are delivered here. */
  mine: boolean
  /** A drain's caster: the souls it takes are flown to them. */
  owner?: string
}
const zoneFx: ZoneFx[] = []

function clearZoneFx() {
  clearScoutFx()
  clearHunterBirds()
  clearGroundFractures()
  clearHeavenbreakerLightning()
  for (const z of zoneFx) destroyDecal(z.decal)
  zoneFx.length = 0
  for (const aura of buffAuras) destroyDecal(aura.decal)
  buffAuras.length = 0
  clearStrikerBuffSymbols()
  clearStrikerCoreFx(); clearBerserkerFx(); clearGraveFx()
  lineFx.length = 0
  for(const blade of vanguardBladeFx)engine.removeEntity(blade.entity)
  vanguardBladeFx.length=0
  clearSummonFx()
  clearTransformationFx()
  clearHellfireFx()
}

/** Another hero's cast, from the host's relay: the ground or the glow, where they put it. */
function presentSkillCast(id: string, def: SkillDef, at: Vector3, yaw: number) {
  presentVanguardStrike(def,heroPosition(id)??at,yaw)
  if (def.effect.kind === 'zone') presentZone(def, at, false)
  else if (def.effect.kind === 'aura') presentAura(def, heroPosition(id) ?? at,id)
  else if (def.effect.kind === 'drain') presentDrain(def, at, false, id)
  else if (def.effect.kind === 'line') {
    const from = heroPosition(id) ?? at
    presentLine(def, from, yaw)
  } else if (def.effect.kind === 'summon') presentSummons(def, id)
  else if (def.effect.kind === 'transform') presentTransformation(def, id, heroPosition(id) ?? at)
}

function presentVanguardStrike(def:SkillDef,at:Vector3,yaw:number){
 if(def.cls==='heavy'&&def.effect.kind==='strike')berserkerCleave(at,yaw,def.effect.range,berserkerTier(def.level),def.effect.arc)
 if(def.id==='lunge')vanguardFx('thrust',at,3,yaw,.3)
 if(def.id==='whirlwind')vanguardFx('sweep',at,2.7,yaw,.5)
 if(def.id==='crushing_blow')vanguardFx('impact',Vector3.create(at.x+Math.sin(yaw)*1.8,at.y,at.z+Math.cos(yaw)*1.8),1.2,yaw,.4)
 if(def.cls==='blade'&&def.effect.kind==='shot')fxSound('blade_ring',.5)
 if(def.id==='reaping_arc'&&def.effect.kind==='strike'){graveSlash(at,yaw,def.effect.range,def.effect.arc);fxSound('scythe_sweep',.65)}
 // The class's own sigil flares under whoever cast: wider and longer for a cry or a ward.
 if(isFxClass(def.cls))classSigil(def.cls,at,def.effect.kind==='aura'?1.7:1.25,def.effect.kind==='aura'?1.6:.7,def.effect.kind==='aura'?60:140)
 if(def.cls==='heavy'&&def.effect.kind==='strike')fxSound('axe_cleave',.55)
 if(def.id==='crushing_blow'){classEruption(Vector3.create(at.x+Math.sin(yaw)*1.8,at.y,at.z+Math.cos(yaw)*1.8),.8,4,1,GOLD,1);fxSound('earth_shatter',.6)}
}

function skillColor(def: SkillDef): Color4 {
  return Color4.create(def.color[0], def.color[1], def.color[2], 1)
}

function presentZone(def: SkillDef, at: Vector3, mine: boolean) {
  if (def.effect.kind !== 'zone') return
  if(def.id==='meteor_strike')meteorFall(at,ZONE_TELEGRAPH)
  if(def.id==='tombfall')graveTombFall(at,ZONE_TELEGRAPH)
  if(def.id==='bone_prison')graveSigil(at,def.effect.radius,ZONE_TELEGRAPH+def.effect.seconds+.5,-30)
  if(def.cls==='bow'||def.cls==='magic')classSigil(def.cls,at,def.effect.radius,ZONE_TELEGRAPH+def.effect.seconds+.5,def.cls==='bow'?18:-28,undefined,def.id==='meteor_strike'||def.id==='fire_circle'?FIRE:def.id==='frost_nova'?FROST:undefined)
  if(def.cls==='bow')fxSound('arrow_volley',.55)
  const decal = createDecal(def.id === 'fire_circle' ? 'crack' : def.effect.at === 'self' ? 'disc' : 'ring')
  zoneFx.push({ def, at: Vector3.clone(at), decal, age: 0, ticked: 0, mine })
  if(def.id==='heavenbreaker')spawnVanguardBlade(at,Math.PI/4,2.25,true,def.effect.seconds+0.6)
  if (def.effect.at === 'self') fxSound('slam', 0.8)
}

function presentDrain(def: SkillDef, at: Vector3, mine: boolean, owner: string) {
  if (def.effect.kind !== 'drain') return
  zoneFx.push({ def, at: Vector3.clone(at), decal: createDecal('ring'), age: 0, ticked: 0, mine, owner })
  graveSigil(at, def.effect.radius, ZONE_TELEGRAPH + def.effect.seconds + 0.6, -36)
}

const vanguardBladeFx: Array<{entity:Entity;at:Vector3;age:number;yaw:number;scale:number;fall:boolean;hold:number}>=[]
function spawnVanguardBlade(at:Vector3,yaw:number,scale:number,fall=false,hold=0){
 if(isHeadless()||vanguardBladeFx.length>=12)return
 const entity=engine.addEntity()
 Transform.create(entity,{position:Vector3.create(at.x,at.y+(fall?scale*.2+7:1),at.z),rotation:Quaternion.fromEulerDegrees(fall?180:75,yaw*180/Math.PI,0),scale:Vector3.create(scale,scale,scale)})
 GltfContainer.create(entity,{src:fall?'models/fx/heavenbreaker-broadsword-upright-v3.glb':'models/fx/vanguard-spectral-sword.glb',visibleMeshesCollisionMask:0,invisibleMeshesCollisionMask:0})
 vanguardBladeFx.push({entity,at:Vector3.clone(at),age:0,yaw,scale,fall,hold})
}
function tickVanguardBlades(dt:number){
 for(let i=vanguardBladeFx.length-1;i>=0;i--){const b=vanguardBladeFx[i];b.age+=dt
 const duration=b.fall?ZONE_TELEGRAPH+b.hold:.55
 if(b.age>=duration){engine.removeEntity(b.entity);vanguardBladeFx.splice(i,1);continue}
 const t=Transform.getMutable(b.entity)
 if(b.fall){t.position.y=b.at.y+b.scale*.2+7*(1-Math.min(1,b.age/ZONE_TELEGRAPH))}
 else {const a=b.yaw+b.age*8;t.position=Vector3.create(b.at.x+Math.sin(a)*1.7,b.at.y+1,b.at.z+Math.cos(a)*1.7);t.rotation=Quaternion.fromEulerDegrees(75,a*180/Math.PI,0)}
 if(b.age>duration-.2){const k=Math.max(.01,(duration-b.age)/.2)*b.scale;t.scale=Vector3.create(k,k,k)}
 }
}

type LineFx = { def: SkillDef; at: Vector3; yaw: number; age: number; next: number }
const lineFx: LineFx[] = []

function presentLine(def: SkillDef, at: Vector3, yaw: number) {
  if (def.effect.kind !== 'line') return
  lineFx.push({ def, at: Vector3.create(at.x, simFloorY(), at.z), yaw, age: 0, next: 0 })
}

function tickLineFx(dt: number) {
  for (let i = lineFx.length - 1; i >= 0; i--) {
    const line = lineFx[i]
    if (line.def.effect.kind !== 'line') {
      lineFx.splice(i, 1)
      continue
    }
    const e = line.def.effect
    line.age += dt
    const count = Math.max(1, Math.floor(e.range / e.spacing))
    while (line.next < count && line.age >= (line.next / Math.max(1, count - 1)) * e.seconds) {
      const distance = e.spacing * (line.next + 1)
      const at = Vector3.create(line.at.x + Math.sin(line.yaw) * distance, line.at.y, line.at.z + Math.cos(line.yaw) * distance)
      if(line.def.id==='earthsplitter'){classRock(at,e.radius*.85,line.yaw,GOLD);if(line.next%2===0)fxSound('earth_shatter',.45)}
      else if (line.def.cls === 'grave') {
        // Bone through the floor, each cluster leaning the way the row runs.
        const tall = line.def.id === 'ossuary_path'
        graveSpikes(at, e.radius * 1.8, line.yaw, tall ? 1.35 : 1.05, 14)
        fxMagicBurst(Vector3.add(at, Vector3.create(0, 0.3, 0)), GRAVE_TEAL, e.radius * 0.7)
        if (line.next % 2 === 0) {
          fxSound('bone_erupt', tall ? 0.5 : 0.4)
          if (tall) graveSouls(at, e.radius * 0.6, 2, 'rise', 0.9, 0.42)
        }
      } else {
        fxSlam(at, e.radius * 0.75)
        if (isFxClass(line.def.cls)) classRock(at, e.radius * 0.85, line.yaw, classPalette(line.def.cls))
      }
      if (line.def.cls !== 'grave') fxMagicBurst(Vector3.add(at, Vector3.create(0, 0.35, 0)), skillColor(line.def), e.radius * 0.6)
      line.next++
    }
    if (line.age >= e.seconds + 0.4) lineFx.splice(i, 1)
  }
}

type SummonFx = {
  owner: string
  entity: Entity
  left: number
  age: number
  slot: number
  /** How many rose with it: where it stands in the ring round its owner. */
  count: number
  attackIn: number
  motion: EquipmentMotion
}
const summonFx: SummonFx[] = []

function presentSummons(def: SkillDef, owner: string) {
  if (def.effect.kind !== 'summon') return
  for (let i = summonFx.length - 1; i >= 0; i--) {
    if (summonFx[i].owner === owner) destroySummonFx(i)
  }
  const at = heroPosition(owner) ?? (owner === localAddress() ? getPlayerCombatPose()?.position : undefined)
  if (!at) return
  for (let slot = 0; slot < def.effect.count; slot++) {
    const angle = (slot / def.effect.count) * Math.PI * 2
    const entity = engine.addEntity()
    Transform.create(entity, {
      position: Vector3.create(at.x + Math.sin(angle) * 1.2, simFloorY(), at.z + Math.cos(angle) * 1.2),
      rotation: Quaternion.fromEulerDegrees(0, angle * 180 / Math.PI, 0),
      scale: Vector3.create(0.05, 0.05, 0.05)
    })
    setEquipmentAvatar(entity, 'dk-skeleton', { ...DEFAULT_LOADOUTS.vanguard, weapon: 'dk-sword-03' }, false)
    setEquipmentMotion(entity, 'idle')
    summonFx.push({ owner, entity, left: def.effect.seconds, age: 0, slot, count: def.effect.count, attackIn: 0.5 + slot * 0.2, motion: 'idle' })
    // Each grave opens: the circle, the light out of it, and bone thrown up as the warrior climbs.
    const grave = Vector3.create(at.x + Math.sin(angle) * 1.2, simFloorY(), at.z + Math.cos(angle) * 1.2)
    graveSigil(grave, 0.95, 1.5, 70)
    gravePillar(grave, 0.5, 2.6, 0.85)
    graveSpikes(grave, 0.75, angle, 0.8)
    fxMagicBurst(Vector3.create(grave.x, grave.y + 0.2, grave.z), skillColor(def), 0.7)
  }
  fxSound('raise_dead', 0.7)
}

function destroySummonFx(index: number) {
  const summon = summonFx[index]
  if (!summon) return
  destroyEquipmentAvatar(summon.entity)
  engine.removeEntity(summon.entity)
  summonFx.splice(index, 1)
}

function clearSummonFx() {
  for (let i = summonFx.length - 1; i >= 0; i--) destroySummonFx(i)
}

function summonMotion(summon: SummonFx, motion: EquipmentMotion) {
  if (summon.motion === motion) return
  summon.motion = motion
  setEquipmentMotion(summon.entity, motion, motion.startsWith('attack'))
}

function tickSummonFx(dt: number) {
  for (let i = summonFx.length - 1; i >= 0; i--) {
    const summon = summonFx[i]
    summon.left -= dt
    summon.age += dt
    summon.attackIn -= dt
    if (summon.left <= 0) {
      destroySummonFx(i)
      continue
    }
    const owner = heroPosition(summon.owner) ?? (summon.owner === localAddress() ? getPlayerCombatPose()?.position : undefined)
    const transform = Transform.getMutable(summon.entity)
    const grow = Math.min(1, summon.age / 0.45) * Math.min(1, summon.left / 0.35)
    transform.scale = Vector3.create(0.98 * grow, 0.98 * grow, 0.98 * grow)
    if (!owner || !clientSim) continue
    let target: Enemy | undefined
    let best = 10
    for (const enemy of clientSim.enemies) {
      if (enemy.loading !== 'ready' || enemy.dead || enemy.asleep) continue
      const d = Math.hypot(enemy.position.x - owner.x, enemy.position.z - owner.z)
      if (d < best) {
        best = d
        target = enemy
      }
    }
    const angle = (summon.slot / summon.count) * Math.PI * 2
    const goal = target?.position ?? Vector3.create(owner.x + Math.sin(angle) * 1.4, simFloorY(), owner.z + Math.cos(angle) * 1.4)
    const dx = goal.x - transform.position.x
    const dz = goal.z - transform.position.z
    const distance = Math.hypot(dx, dz)
    if (distance > (target ? 1.45 : 0.3)) {
      const step = Math.min(distance, 3.4 * dt)
      transform.position = Vector3.create(transform.position.x + dx / distance * step, simFloorY(), transform.position.z + dz / distance * step)
      transform.rotation = Quaternion.fromEulerDegrees(0, Math.atan2(dx, dz) * 180 / Math.PI, 0)
      summonMotion(summon, 'run')
    } else if (target && summon.attackIn <= 0) {
      transform.rotation = Quaternion.fromEulerDegrees(0, Math.atan2(dx, dz) * 180 / Math.PI, 0)
      summonMotion(summon, 'attack_light')
      summon.attackIn = 1.2
    } else if (!target) summonMotion(summon, 'idle')
  }
}

function presentTransformation(def: SkillDef, id: string, at: Vector3) {
  if (def.effect.kind !== 'transform') return
  const e = def.effect
  const seconds = pvpActive() ? Math.min(12, e.seconds) : e.seconds
  fxMagicBurst(Vector3.create(at.x, at.y + 1, at.z), skillColor(def), 1.8)
  const floor = Vector3.create(at.x, simFloorY(), at.z)
  fxSlam(floor, 2.2)
  // The pact paid: every soul nearby is pulled in, and the Demon stands up out of the light.
  graveSigil(floor, 3, 1.9, 80)
  graveSouls(floor, 3.2, 10, 'inward', 1, 0.55)
  gravePillar(floor, 1.5, 5.5, 1.2)
  graveShock(floor, 4.5, 0.65)
  fxSound('roar', 0.9)
  fxSound('dark_chant', 0.7)
  if (id === localAddress()) beginPlayerDemonForm(seconds, e.scale)
  else presentRemoteDemonForm(id, seconds, e.scale)
}

function clearTransformationFx() {
  endPlayerDemonForm()
  clearRemoteDemonForms()
  transformedUntil.clear()
}

/** Draw the zones and play each tick as the host's clock would land it. */
function tickZoneFx(dt: number) {
  tickLineFx(dt)
  tickVanguardBlades(dt)
  tickSummonFx(dt)
  for (let i = zoneFx.length - 1; i >= 0; i--) {
    const z = zoneFx[i]
    const e = z.def.effect
    if (e.kind !== 'zone' && e.kind !== 'drain') continue
    z.age += dt
    const start = e.kind === 'drain' || e.at === 'aim' ? ZONE_TELEGRAPH : 0
    const interval = e.ticks > 1 ? e.seconds / (e.ticks - 1) : 0
    const total = start + interval * (e.ticks - 1) + 0.6
    if(z.def.id==='frost_nova'){while((z.winterLaunched??0)<e.ticks&&z.age>=interval*(z.winterLaunched??0)){const remaining=start+interval*(z.winterLaunched??0)-z.age;if(remaining>0)winterVolley(z.at,e.radius,remaining);z.winterLaunched=(z.winterLaunched??0)+1}}
    while (z.ticked < e.ticks && z.age >= start + interval * z.ticked) {
      zoneTickFx(z)
      z.ticked++
    }
    const c = skillColor(z.def)
    updateDecal(z.decal, ((z.def.cls!=='bow'&&z.def.cls!=='magic'&&z.def.cls!=='heavy') || z.age < start) && z.def.id!=='steel_tempest' && (z.def.id!=='heavenbreaker' || z.age < start) && z.age < total, z.at, e.radius, Math.min(1, z.age / Math.max(0.01, total - 0.6)), Color3.create(c.r, c.g, c.b))
    if (z.age >= total) {
      destroyDecal(z.decal)
      zoneFx.splice(i, 1)
    }
  }
}

function zoneTickFx(z: ZoneFx) {
  const e = z.def.effect
  if (e.kind !== 'zone' && e.kind !== 'drain') return
  const c = skillColor(z.def)
  if (e.kind === 'drain') {
    // Every pulse drags the circle's souls into its middle; what it took from the living flies to the caster.
    const wide = z.def.id === 'soul_harvest'
    graveSouls(z.at, e.radius, wide ? 9 : 6, 'inward', 1, wide ? 0.55 : 0.46)
    graveShock(z.at, e.radius, 0.4)
    fxMagicBurst(Vector3.add(z.at, Vector3.create(0, 0.9, 0)), c, e.radius * 0.3)
    const owner = z.owner
    const fed = !!clientSim && clientSim.enemies.some((enemy) => enemy.loading === 'ready' && !enemy.dead && !enemy.asleep &&
      Math.hypot(enemy.position.x - z.at.x, enemy.position.z - z.at.z) <= e.radius + 0.45 * enemy.archetype.scale)
    if (owner && fed) graveSoulStream(z.at, () => owner === localAddress() ? getPlayerCombatPose()?.position : heroPosition(owner), wide ? 5 : 3)
    fxSound('soul_drain', z.ticked === 0 ? 0.6 : 0.32)
  } else switch (z.def.id) {
    case 'bone_prison':
      if (z.ticked === 0) graveCage(z.at, e.radius, e.seconds + 0.7)
      graveShock(z.at, e.radius, 0.4)
      graveSpikes(z.at, e.radius * 0.6, undefined, 0.7)
      fxSound('bone_erupt', z.ticked === 0 ? 0.7 : 0.45)
      break
    case 'tombfall':
      graveTombImpact(z.at, e.radius)
      fxSound('tomb_slam', 0.95)
      break
    case 'requiem':
      if (z.ticked === 0) {
        graveRequiem(z.at, e.radius, e.seconds + 0.5)
        fxSound('tomb_slam', 1)
        fxSound('bell', 0.5)
      } else {
        fxSound('bone_erupt', 0.4)
        if (z.ticked % 3 === 0) fxSound('ghost_wail', 0.3)
      }
      graveRequiemPulse(z.at, e.radius, z.ticked === 0)
      break
    case 'steel_tempest':
      vanguardFx('sweep',z.at,e.radius,0,.7,true)
      for(let n=0;n<3;n++)spawnVanguardBlade(z.at,n*Math.PI*2/3,1.5)
      fxMagicBurst(Vector3.add(z.at,Vector3.create(0,1,0)),c,e.radius*.4)
      classShock(z.at,e.radius,GOLD,.4)
      fxSound('blade_ring',.5)
      break
    case 'heavenbreaker':
      if(z.ticked>0&&clientSim){
        const from=Vector3.add(z.at,Vector3.create(0,1.125,0))
        for(const enemy of clientSim.enemies){
          if(enemy.loading!=='ready'||enemy.dead||enemy.asleep||Math.abs(enemy.position.y-z.at.y)>1.5)continue
          if(Math.hypot(enemy.position.x-z.at.x,enemy.position.z-z.at.z)>e.radius+.45*enemy.archetype.scale)continue
          const to=Vector3.add(enemy.position,Vector3.create(0,1.1*enemy.archetype.scale,0))
          heavenbreakerLightning(from,to)
          fxMagicBurst(to,Color4.create(1,.9,.5,1),.3)
        }
      }
      if(z.ticked===0){
        groundFracture(z.at,e.radius*.25,e.seconds+.6)
        fxMagicBurst(Vector3.add(z.at,Vector3.create(0,.7,0)),c,2.8)
        classShock(z.at,e.radius,GOLD,.7)
        classEruption(z.at,e.radius*.4,7,1.8,GOLD,1.6)
        fxSound('earth_shatter',.8)
        fxSound('slam',1)
      }else{
        fxMagicBurst(Vector3.add(z.at,Vector3.create(0,.3,0)),c,.9)
        fxSound('slam',.4)
      }
      break
    case 'thunderous_strike':
      vanguardFx('ring',z.at,e.radius,0,.55)
      vanguardFx('impact',z.at,1.4,0,.35)
      fxMagicBurst(Vector3.add(z.at,Vector3.create(0,.4,0)),c,1.2)
      classEruption(z.at,e.radius*.6,6,1.3,GOLD)
      fxSound('earth_shatter',.7)
      fxSound('lightning_zap',.45)
      fxSound('slam',.75)
      break
    case 'ground_slam':
    case 'faultbreaker':
    case 'seismic_crash':
    case 'worldbreaker':
      berserkerWeapon(z.at,berserkerTier(z.def.level),.7)
      classShock(z.at,e.radius,CRIMSON)
      classEruption(z.at,e.radius*.6,5+berserkerTier(z.def.level),1.1+berserkerTier(z.def.level)*.25,CRIMSON)
      fxSound('earth_shatter',.75)
      fxSound('slam',.75)
      break
    case 'pinning_volley':
    case 'starfall_volley':
    case 'skybreaker':
    case 'arrow_rain': {
      scoutFx(z.def.id,z.at,e.radius,z.def.id==='pinning_volley'?1.1:.75,z.ticked)
      if(z.def.id==='skybreaker'&&z.ticked===0)scoutFx('skybow',z.at,1,e.seconds+.1)
      if(z.ticked===0||z.def.id==='skybreaker')classShock(z.at,e.radius,GREEN,.45)
      fxSound(z.def.id==='skybreaker'&&z.ticked===0?'slam':'bow',z.def.id==='skybreaker'?.65:.3)
      break
    }
    case 'meteor_strike':
      meteorExplosion(z.at,e.radius)
      classShock(z.at,e.radius,FIRE,.55)
      classEruption(z.at,e.radius*.55,6,1.4,FIRE)
      fxSound('earth_shatter',.6)
      fxSound('explosion',.9)
      break
    case 'frost_nova':
      if(z.ticked===0)frozenGround(z.at,e.radius,e.seconds)
      winterImpact(z.at,e.radius)
      classShock(z.at,e.radius,FROST,.45)
      fxSound('ice_shatter',.5)
      break
    case 'winterfall':
    case 'cataclysm':
      if(z.ticked===0)cataclysmStorm(z.at,e.radius,e.seconds)
      cataclysmPulse(z.at,e.radius,z.ticked===0)
      classShock(z.at,e.radius,VIOLET,z.ticked===0?.7:.45)
      if(z.ticked===0)classEruption(z.at,e.radius*.5,6,1.7,VIOLET,1.8,true)
      fxSound(z.ticked===0?'explosion':'slam',z.ticked===0?.85:.6)
      break
    case 'fire_circle':
      if(z.ticked===0){fireRing(z.at,e.radius,e.seconds);classShock(z.at,e.radius,FIRE)}
      for (let n = 0; n < 6; n++) {
        const a = Math.random() * Math.PI * 2
        const r = Math.random() * e.radius
        fxMagicBurst(Vector3.create(z.at.x + Math.sin(a) * r, z.at.y + 0.2, z.at.z + Math.cos(a) * r), Color4.create(1, 0.45, 0.1, 1), 0.7)
      }
      fxSound('slam', 0.35)
      break
    default:
      fxMagicBurst(Vector3.add(z.at, Vector3.create(0, 0.3, 0)), c, e.radius * 0.5)
  }
  if (!z.mine) return
  // Our own circle strikes the yard's dummies and the Colossus's parts where the host has no enemies to hit.
  for (const t of trainingTargets()) {
    if (t.rangedOnly && z.def.id === 'ground_slam') continue
    const hull = t.radius ?? 0.45 * t.scale
    const dx = t.position.x - z.at.x
    const dz = t.position.z - z.at.z
    if (Math.sqrt(dx * dx + dz * dz) > e.radius + hull) continue
    const from = poseToward(z.at, t.position)
    const at = Vector3.create(t.position.x - (dx / Math.max(0.01, Math.hypot(dx, dz))) * hull, t.position.y + Math.min(1.2, (t.height ?? 1.85 * t.scale) * 0.4), t.position.z - (dz / Math.max(0.01, Math.hypot(dx, dz))) * hull)
    strikeTraining(from, t, 'attack_heavy', { finisher: false, skill: z.def }, at)
  }
}

/** An aura going up: a burst of light on the caster (and a ring for a party-wide one). */
function presentAura(def: SkillDef, at: Vector3,owner=localAddress()) {
  if (def.effect.kind !== 'aura') return
  const c = skillColor(def)
  const floor=Vector3.create(at.x,simFloorY(),at.z)
  if(def.cls==='heavy'){
    if(def.effect.target==='party'){
      classBanner(floor,CRIMSON)
      classShock(floor,def.effect.radius,CRIMSON,.7)
      for(const id of partyNear(owner,def.effect.radius)){
        const follow=()=>id===localAddress()?getPlayerCombatPose()?.position:heroPosition(id)
        const pos=follow();if(pos&&def.effect.heal>0)healingPlus(pos,follow)
      }
    }
    if(def.effect.target!=='party')classPillar(floor,CRIMSON)
    fxSound(def.effect.heal>0?'heal':'rage_roar',.65)
    return
  }
  if(def.cls==='blade'){
    const ward=def.id==='iron_ward'||def.id==='stand_together'
    const targets=def.effect.target==='party'?partyNear(owner,def.effect.radius):[owner]
    for(const id of targets){const pos=heroPosition(id)??(id===owner?at:undefined);if(!pos)continue
      if(def.id==='rallying_cry')vanguardFx('heal',pos,1,0,1.5)
      else if(ward){const follow=()=>heroHealth(id)<=0?undefined:id===localAddress()?getPlayerCombatPose()?.position:heroPosition(id);classShields(pos,Math.max(1.6,def.effect.seconds),follow)}
      else classPillar(pos,GOLD)
    }
    if(!ward)classBanner(floor,GOLD,def.id==='champions_rally'?4.2:3.4)
    if(def.effect.target==='party')classShock(floor,def.effect.radius,GOLD,.7)
    if(def.effect.target!=='party'&&!ward)classShock(floor,2.5,GOLD,.6)
    fxSound(def.effect.heal>0?'heal':ward?'shield_raise':'war_horn',.65)
    return
  }
  if(def.cls==='bow'){
    const pack=def.id==='pack_rally',wind=def.id==='sheltering_wind'
    const targets=def.effect.target==='party'?partyNear(owner,def.effect.radius):[owner]
    for(const id of targets){const pos=heroPosition(id)??(id===owner?at:undefined);if(!pos)continue
      if(pack){const follow=()=>heroHealth(id)<=0?undefined:id===localAddress()?getPlayerCombatPose()?.position:heroPosition(id);classWolf(pos,follow)}
      else classPillar(pos,def.effect.heal>0?HEAL:wind?WIND:GREEN,wind?1.1:.6,2.8,wind?1.4:.8)
    }
    if(def.effect.target==='party')classShock(floor,def.effect.radius,GREEN,.7)
    fxSound(def.effect.heal>0?'heal':pack?'wolf_howl':wind?'wind_gust':def.effect.target==='party'||def.id==='hunters_call'?'war_horn':'roar',pack?.65:.5)
    return
  }
  if(def.cls==='grave'){
    // A pact on the caster, or the dead sent to stand with everyone in reach.
    const targets=def.effect.target==='party'?partyNear(owner,def.effect.radius):[owner]
    const seconds=Math.max(1.6,def.effect.seconds)
    for(const id of targets){
      const follow=()=>heroHealth(id)<=0?undefined:id===localAddress()?getPlayerCombatPose()?.position:heroPosition(id)
      const pos=follow()??(id===owner?at:undefined);if(!pos)continue
      if(def.id==='grave_shroud')graveShroud(pos,seconds,follow)
      else graveOrbit(pos,seconds,follow,def.id==='dark_communion'?2:3)
      gravePillar(pos,.6,2.8,.75)
    }
    const floor=Vector3.create(at.x,simFloorY(),at.z)
    graveSigil(floor,def.effect.target==='party'?def.effect.radius*.45:1.7,1.7,def.id==='grave_shroud'?-40:50)
    if(def.effect.target==='party')graveShock(floor,def.effect.radius,.7)
    fxSound('dark_chant',.7)
    return
  }
  if(def.cls==='magic'){
    if(def.id==='mend'){mendPulse(at);fxSound('heal',.6);return}
    if(def.id==='renewal'){renewalAura(at,def.effect.radius);fxSound('heal',.65);return}
    if(def.id==='aurora'){for(const id of partyNear(owner,def.effect.radius)){const follow=()=>id===localAddress()?getPlayerCombatPose()?.position:heroPosition(id);const pos=follow();if(pos)auroraHeal(pos,follow)}fxSound('heal',.7);return}
    if(def.id==='arcane_shield'||def.id==='spellweave'||def.id==='cinder_orb'||def.id==='winterfall'||def.id==='crystal_ward'){
      if(def.id==='crystal_ward')classEruption(floor,1.5,6,1.2,VIOLET,2.6,true)
      else classPillar(floor,def.id==='winterfall'?FROST:def.id==='cinder_orb'?FIRE:VIOLET)
      fxSound(def.effect.heal>0?'heal':'arcane_cast',.55);return
    }
    const targets=def.effect.target==='party'?(def.effect.wholeParty?[owner,...allFighters().filter(f=>f.address!==owner&&!!partyOf(owner)&&partyOf(f.address)===partyOf(owner)).map(f=>f.address)]:partyNear(owner,def.effect.radius)):[owner]
    for(const id of targets){const pos=heroPosition(id)??(id===owner?at:undefined);if(pos)strikerFx(def.id,pos,1,Math.max(1.6,def.effect.seconds),()=>heroPosition(id))}
    if(def.effect.target==='party'&&def.effect.radius>0)classShock(floor,def.effect.radius,VIOLET,.7)
    fxSound(def.effect.heal>0?'heal':'arcane_cast',.6);return
  }
  const chest = Vector3.create(at.x, at.y + 1.2, at.z)
  fxGlitter(chest, c)
  fxMagicBurst(chest, c, def.effect.target === 'party' ? 1.2 : 0.7)
  fxSound(def.effect.heal > 0 ? 'heal' : 'roar', def.effect.heal > 0 ? 0.8 : 0.5)
  if (def.effect.target === 'party') {
    const ring = createDecal('ring')
    const z: ZoneFx = { def, at: Vector3.create(at.x, simFloorY(), at.z), decal: ring, age: 0, ticked: 1, mine: false }
    auraRings.push(z)
  }
}

/** Party auras' rings: shown for a moment, then gone. */
const auraRings: ZoneFx[] = []
const AURA_RING_SECONDS = 0.9

function tickAuraRings(dt: number) {
  for (let i = auraRings.length - 1; i >= 0; i--) {
    const r = auraRings[i]
    r.age += dt
    if (r.def.effect.kind !== 'aura' || r.age >= AURA_RING_SECONDS) {
      destroyDecal(r.decal)
      auraRings.splice(i, 1)
      continue
    }
    const c = skillColor(r.def)
    const t = r.age / AURA_RING_SECONDS
    updateDecal(r.decal, true, r.at, r.def.effect.radius * (0.3 + 0.7 * t), 1, Color3.create(c.r, c.g, c.b))
  }
}

type BuffAuraFx = { id: string; decal: Decal; left: number }
const buffAuras: BuffAuraFx[] = []

/** A buff landed on a hero in our phase: a glint, plus Berserk's active ground aura. */
function presentBuff(id: string, skill: string, seconds: number) {
  showStrikerBuffSymbol(id, skill)
  if(skill==='winterfall'||skill==='crystal_ward'){const follow=()=>id===localAddress()?getPlayerCombatPose()?.position:heroPosition(id);const pos=follow();if(pos){if(skill==='crystal_ward')sanctuary(pos,seconds,follow);else stormRush(pos,seconds,follow)}}
  if(skill==='arcane_shield'){const follow=()=>id===localAddress()?getPlayerCombatPose()?.position:heroPosition(id);const pos=follow();if(pos)surgeDome(pos,seconds,follow)}
  if(skill==='spellweave'){const follow=()=>id===localAddress()?getPlayerCombatPose()?.position:heroPosition(id);const pos=follow();if(pos)spellweaveAura(pos,seconds,follow)}
  if(skill==='cinder_orb'){const follow=()=>id===localAddress()?getPlayerCombatPose()?.position:heroPosition(id);const pos=follow();if(pos)emberRushAura(pos,seconds,follow)}
  const def = skillById(skill)
  const at = id === localAddress() ? getPlayerCombatPose()?.position : heroPosition(id)
  if (!def || !at) return
  fxGlitter(Vector3.create(at.x, at.y + 1.3, at.z), skillColor(def))
  if(def.cls==='heavy'&&def.effect.kind==='aura'){const follow=()=>{if(heroHealth(id)<=0||!activeBuffs(id).some(b=>b.skill===skill))return undefined;return id===localAddress()?getPlayerCombatPose()?.position:heroPosition(id)};berserkerBuff(at,berserkerTier(def.level),seconds,follow,def.effect.target==='party',id+'|'+skill);return}
  if (skill !== 'berserk') return
  const previous = buffAuras.findIndex((aura) => aura.id === id)
  if (previous >= 0) {
    destroyDecal(buffAuras[previous].decal)
    buffAuras.splice(previous, 1)
  }
  buffAuras.push({ id, decal: createDecal('ring'), left: seconds })
}

function tickBuffAuras(dt: number) {
  tickStrikerBuffSymbols()
  for (let i = buffAuras.length - 1; i >= 0; i--) {
    const aura = buffAuras[i]
    aura.left -= dt
    const at = aura.id === localAddress() ? getPlayerCombatPose()?.position : heroPosition(aura.id)
    if (aura.left <= 0 || !at) {
      destroyDecal(aura.decal)
      buffAuras.splice(i, 1)
      continue
    }
    const pulse = 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(elapsed * 7))
    updateDecal(aura.decal, true, Vector3.create(at.x, simFloorY(), at.z), 1.15, pulse, Color3.create(1, 0.18, 0.04))
  }
}

function presentImpact(p: ImpactNet) {
  const contact = Vector3.create(p.x, p.y, p.z)
  if (p.material && p.material !== 'stone') fxWoodHit(contact, p.heavy, p.material === 'straw')
  else fxImpact(contact, p.heavy, p.blocked)
  fxNumber(Vector3.create(p.x, p.y + 0.6, p.z), p.label, p.kind as 'damage' | 'heavy' | 'finisher' | 'blocked')
  fxSound(p.sound as FxSound, p.vol)
}

function asAttack(motion: string): AttackMotion | undefined {
  if (motion === 'attack_light' || motion === 'attack_light2' || motion === 'attack_heavy') return motion
}

/** A hero's blow as reported over the wire: the sword set or one of the class actions. */
function asHeroAttack(motion: string): HeroAttackMotion | undefined {
  if (asAttack(motion)) return motion as AttackMotion
  if (motion === 'bow_shoot' || motion === 'bow_volley' || motion === 'bow_bash' || motion === 'cast_bolt' || motion === 'cast_nova') return motion
  if (motion === 'attack_light3' || motion === 'heavy_combo_a' || motion === 'heavy_combo_c' || motion === 'leap') return motion
}

function kill(e: Enemy) {
  // A boss with falls left in him (Blackbeard) is not slain: he rallies, and his next wave answers.
  if (e.boss && e.lives > 1 && isHost()) {
    rally(e)
    return
  }
  // A bomber that dies with its bomb still in hand drops it: a smaller blast, everyone near included.
  if (e.archetype.kind === 'bomber' && !e.exploded && isHost()) detonate(e, BOMB_RADIUS * 0.75, currentFighters())
  presentDeath(e)
  if (!isHost() || !sim) return
  sim.slain++
  if (sim.party === RISING_PARTY && e.boss && sim.gauntlet?.stages[e.stage]?.risingChapter) {
    // Clear this master's summons without awarding kill loot or touching later masters.
    for (const add of sim.enemies) if (add.stage === e.stage && add !== e && !add.dead) {
      if (add.asleep) { add.dead = true; add.health = 0; add.deadSeconds = 0 }
      else presentDeath(add)
      sim.slain++
    }
    sim.zones = []; sim.shells = []; sim.bursts = []
    // Only the final master pays boss loot and the Rising's victory reward.
    if (sim.enemies.some((other) => other.boss && !other.dead)) {
      for (const member of heroMembers((id) => partyOf(id) === RISING_PARTY)) {
        reviveHero(member.id, true)
        healHero(member.id, heroMaxHealth(member.id))
      }
      return
    }
  }
  // A death is heard further than a blow; and a boss who sees one of his own go down answers it.
  hearNoise(e, HEAR_RANGE * 1.5, e)
  if (!e.boss) bossAvenges(e)
  const coin = Math.round((e.boss ? 10 : 2 + Math.floor(Math.random() * 3)) * sim.coinScale)
  const heart = e.boss ? 2 : Math.random() < 0.35 ? 1 : 0
  const source = e.boss ? 'boss' : e.archetype.role === 'elite' ? 'elite' : 'grunt'
  // Coins and hearts are the party's; everyone sees the same.
  publishLoot(sim.party, e.position.x, e.position.z, coin, heart, '', e.boss, 0)
  // Gear is rolled for each hero in turn, from what their own class can wield
  // or wear, so two heroes over one kill find different things. The Warlord
  // always drops a weapon, once; guards often, the rest rarely.
  if (e.boss && sim.bossDropGiven) return
  const party = sim.party
  const members = heroMembers((id) => partyOf(id) === party)
  if (!isHeadless() && partyOf(localAddress()) === party && !members.some((m) => m.id === localAddress())) {
    const mine = getPlayerCharacterState().characterId
    if (mine) members.push({ id: localAddress(), cid: mine })
  }
  for (const member of members) {
    // A weapon falls as rare as the roll made it: `up` steps above the page.
    const loot = rollWeaponLoot(source, sim.level.id, sim.diff.id, Math.random, weaponPoolFor([member.cid]))
    if (loot.id) publishLoot(party, e.position.x, e.position.z, 0, 0, loot.id, e.boss, loot.up, member.id, newGearUid())
    // Armor: a piece of one of this realm's sets, cut for this hero. The boss
    // always leaves one; the rest only when they left no weapon.
    if (e.boss || !loot.id) {
      const armor = rollArmorDrop(source, ARMOR_DROP_REALMS[sim.level.realm] as ArmorRealm[], Math.random, (piece) => classAllowsArmor(member.cid, piece.hero))
      // How rare the piece is follows the difficulty it fell on, not the map.
      if (armor) publishLoot(party, e.position.x + 0.4, e.position.z - 0.4, 0, 0, armor, e.boss, rollArmorRank(source, sim.diff.id), member.id, newGearUid())
    }
    // Tomes, on Nightmare and Impossible: each hero's own, counted in `up`.
    if (e.boss) {
      const tomes = rollTomes(sim.diff.id)
      if (tomes.tomes) publishLoot(party, e.position.x, e.position.z, 0, 0, TOME_ITEM, true, tomes.tomes, member.id)
      if (tomes.mythic) publishLoot(party, e.position.x, e.position.z, 0, 0, MYTHIC_TOME_ITEM, true, tomes.mythic, member.id)
    }
  }
  if (e.boss) sim.bossDropGiven = true
}

function grantLoot(party: string, x: number, z: number, coin: number, heart: number, item: string, boss: boolean, up: number, uid: string) {
  if (!clientSim || party !== clientSim.party) return
  const origin = Vector3.create(x, simFloorY(), z)
  if (heart > 0) spawnLoot(origin, 'heart', heart)
  if (item === TOME_ITEM || item === MYTHIC_TOME_ITEM) {
    grantTomes(up, item === MYTHIC_TOME_ITEM)
    return
  }
  const gear = item ? getEquipmentItemOrNull(item) : undefined
  if (boss) {
    // The boss's reward is the run's prize: it goes straight to the hero where they stand.
    grantLootDirect(coin, gear?.id, up, uid)
    return
  }
  if (coin > 0) spawnLoot(origin, 'coin', coin)
  if (gear) spawnLoot(origin, lootKindOf(gear), 1, item, boss, up, uid)
}

function presentDeath(e: Enemy) {
  if (e.dead) return
  e.dead = true
  e.risingBarrage = undefined
  e.hellfire = undefined
  if (e.boss && sim?.party === RISING_PARTY && !isHeadless()) clearHellfireFx()
  e.deadSeconds = 0
  e.engaged = false
  e.targetId = undefined
  stopGlide(e)
  if (e.archetype.kind === 'totem') {
    // No death clip to play: the idol sinks into the mud and the goblins lose its ward.
    fxSound('thunk_wood', 0.9)
    fxDeathPuff(e.position)
    fxMagicBurst(Vector3.create(e.position.x, e.position.y + 1.2, e.position.z), Color4.create(0.4, 1, 0.3, 1), 1.1)
    Tween.setMove(e.root, { ...e.position }, Vector3.create(e.position.x, e.position.y - 2.6, e.position.z), CORPSE_SECONDS * 900, EasingFunction.EF_EASEINQUAD)
    showNotice(`${e.archetype.name} smashed`)
    return
  }
  if (e.archetype.kind === 'tentacle') {
    // The arm slumps and sinks back into the rock (tickTentacleBodies) in a last burst of spray.
    playMotion(e, 'death', true)
    e.tentTarget = 0
    fxSound('slam', 0.7)
    fxMagicBurst(Vector3.create(e.position.x, e.position.y + 1.2, e.position.z), Color4.create(0.6, 0.95, 0.9, 1), 1.1)
    fxDeathPuff(e.position)
    showNotice('A tentacle is cut down')
    return
  }
  playMotion(e, 'death', true)
  fxSound('death', 0.8)
  fxDeathPuff(e.position)
  showNotice(e.boss ? `${e.archetype.name} is slain!` : `${e.archetype.name} down`)
}

// --- enemy attacks -----------------------------------------------------------

function advanceSwing(e: Enemy, dt: number, target: NetFighter, fighters: NetFighter[]) {
  if (!e.swing) return
  const swing = e.swing
  const finished = advanceAttack(swing, elapsed, dt, () => {
    if (e.slamming) {
      slam(e, fighters)
      return
    }
    if (swing.motion === 'shoot') {
      looseShot(e, target, false)
      return
    }
    if (swing.motion === 'cast') {
      castSpell(e, target)
      return
    }
    if (swing.motion === 'roar') return
    if (!attackCanReach(e, target, swing.motion)) return
    const guarded = target.blocking && facesCombatant(target, e, 0.1)
    // Enemies get their weapon's class, not its rarity bonus: the archetype's damageScale is their tuning.
    const hit = resolveCombatHit(swing.motion, guarded, false, weaponStats(e.archetype.weapon, false))
    if (hit.damage === 0) {
      blockFighter(target, e.facing)
      // A vanguard's guard turns the blow: the attacker is left open for a moment.
      if (isHost() && !e.boss && classOfCharacter(heroCharacters((owner) => owner === target.address)[0]) === 'blade') {
        parried(e)
      }
      return
    }
    const damage = Math.round(hit.damage * e.archetype.damageScale * (sim?.damageScale ?? 1))
    strikeFighter(target, damage, hit.stagger, e.facing, e)
  })
  if (e.swing === swing && finished) {
    e.swing = undefined
    e.slamming = false
    e.recovery = attackRecovery(swing.motion)
  }
}

/** The slam's reach: the public raid boss uses his whole arm's length. */
function slamRadiusOf(e: Enemy): number {
  if (e.archetype.raidBoss) return (e.archetype.profile.slamRange ?? 6) * 0.9
  return e.bossBrain?.phase === 3 ? 4.1 : SLAM_RADIUS
}

/** Event-only shields cannot be bypassed by a large burst; anchors spawn once. */
function risingDamage(e: Enemy, amount: number): number {
  if (sim && e.boss && !e.asleep) sim.dealt += Math.min(amount, e.health)
  const stage = sim?.gauntlet?.stages[e.stage]
  if (!sim || sim.party !== RISING_PARTY || sim.style.id !== 'crypt' || !e.boss || (stage?.risingChapter ?? 0) < 3) return amount
  const anchors = sim.enemies.filter((other) => other.stage === e.stage && other.archetype.kind === 'totem')
  if (!anchors.length) return amount
  const threshold = Math.ceil(e.maxHealth * 0.65)
  if (!e.risingPhase && e.health - amount <= threshold) {
    e.risingPhase = 2
    e.risingBarrage = undefined
    for (const anchor of anchors) wake(anchor)
    emitEnemyFx({ kind: 'rising_phase', i: enemyIndex(e), j: 2, x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, r: 0 })
    return Math.max(0, e.health - threshold)
  }
  if (e.risingPhase === 2 && anchors.some((anchor) => !anchor.dead)) return 0
  return amount
}

/** Reuses the pirate-style fixed ground warning: never follows a player after being marked. */
function tickRisingFinale(e: Enemy, dt: number, fighters: NetFighter[]) {
  if (!sim) return
  const stage = sim.gauntlet?.stages[e.stage]
  if (!stage?.risingChapter) return
  if (e.risingPhase === 2) {
    if (sim.enemies.some((other) => other.stage === e.stage && other.archetype.kind === 'totem' && !other.dead)) return
    e.risingPhase = 3
    e.hellfireIn = 7
    emitEnemyFx({ kind: 'rising_phase', i: enemyIndex(e), j: 3, x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, r: 0 })
  }
  if (stage.risingChapter === 4 && e.risingPhase === 3 && e.health / e.maxHealth <= 0.3) {
    e.risingPhase = 4
    e.hellfireIn = 4
    emitEnemyFx({ kind: 'rising_phase', i: enemyIndex(e), j: 4, x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, r: 0 })
  }
  const pending = e.risingBarrage ?? []
  for (const blast of pending) {
    blast.age += dt
    if (blast.age < 0) continue
    if (!blast.announced) {
      blast.announced = true
      blast.age = 0
      emitEnemyFx({ kind: 'hellfire', i: enemyIndex(e), j: -1, x: blast.at.x, y: blast.at.y, z: blast.at.z, tx: 0, ty: 0, tz: 0, r: HELLFIRE_RADIUS })
    }
    if (blast.age >= HELLFIRE_WINDUP) {
      strikeAround(blast.at, HELLFIRE_RADIUS, Math.round(22 * sim.damageScale), 0.35, fighters)
    }
  }
  e.risingBarrage = pending.filter((blast) => blast.age < HELLFIRE_WINDUP)
  if (e.risingBarrage.length || !e.engaged) return
  e.hellfireIn -= dt
  if (e.hellfireIn > 0) return
  const rect = stage.rect
  const candidates = fighters.filter((f) => f.health > 0 &&
    f.position.x >= rect.x * 10 + 3 && f.position.x <= (rect.x + rect.w) * 10 - 3 &&
    f.position.z >= rect.y * 10 + 3 && f.position.z <= (rect.y + rect.h) * 10 - 3)
  const marks: Vector3[] = []
  const limit = stage.risingChapter === 1 || e.risingPhase === 4 ? 3 : 2
  // Separated circles leave safe ground, including the narrow Catacombs.
  for (const f of candidates.sort(() => Math.random() - 0.5)) {
    if (marks.every((at) => Vector3.distance(at, f.position) >= 8)) marks.push(Vector3.create(f.position.x, e.position.y, f.position.z))
    if (marks.length >= limit) break
  }
  e.risingBarrage = marks.map((at, i) => ({ at, age: -i * 0.7, announced: false }))
  e.hellfireIn = e.risingPhase === 4 ? 5 : 8
}

/**
 * Host: the public raid boss marks hellfire under a hero who stands off beyond his
 * slam (anyone, if all are close), and it burns after the wind-up. Clients get
 * the mark once and run the same clock on their own decal.
 */
function tickHellfire(e: Enemy, dt: number, fighters: NetFighter[]) {
  if (e.dead || e.health <= 0) return
  if (sim?.party === RISING_PARTY && sim.style.id === 'crypt') {
    tickRisingFinale(e, dt, fighters)
    return
  }
  if (e.hellfire) {
    e.hellfire.age += dt
    if (e.hellfire.age < HELLFIRE_WINDUP) return
    const at = e.hellfire.at
    const damage = Math.round(HELLFIRE_DAMAGE * (sim?.damageScale ?? 1))
    for (const fighter of fighters) {
      if (fighter.health <= 0) continue
      const dx = fighter.position.x - at.x
      const dz = fighter.position.z - at.z
      if (Math.sqrt(dx * dx + dz * dz) > HELLFIRE_RADIUS || Math.abs(fighter.position.y - at.y) > COMBAT_RULES.maximumVerticalReach) continue
      strikeFighter(fighter, damage, 0.9, Math.atan2(dx, dz), e)
    }
    e.hellfire = undefined
    e.hellfireIn = HELLFIRE_EVERY
    return
  }
  e.hellfireIn -= dt
  if (e.hellfireIn > 0) return
  const slamReach = slamRadiusOf(e)
  const alive = fighters.filter((f) => f.health > 0 && simFloor(f.position.x, f.position.z) && combatDistance(e.home, f) <= e.archetype.leash)
  const far = alive.filter((f) => combatDistance(e, f) > slamReach)
  const pool = far.length ? far : alive
  if (!pool.length) {
    e.hellfireIn = 1
    return
  }
  const mark = pool[Math.floor(Math.random() * pool.length)]
  e.hellfire = { at: Vector3.create(mark.position.x, e.position.y, mark.position.z), age: 0 }
  emitEnemyFx({ kind: 'hellfire', i: enemyIndex(e), j: -1, x: mark.position.x, y: e.position.y, z: mark.position.z, tx: 0, ty: 0, tz: 0, r: HELLFIRE_RADIUS })
}

/** Client: the Demon gathers an orb, throws it, then the marked ground erupts. */
type HellfireFx = {
  at: Vector3
  from: Vector3
  age: number
  decal: Decal
  orb: Entity
  motes: Entity[]
  trailAt: number
  launched: boolean
  impacted: boolean
}
const hellfires: HellfireFx[] = []
/** Where hellfire has burned: the mark lingers this long. */
const SCORCH_SECONDS = 8
type Scorch = { at: Vector3; decal: Decal; age: number; emberAt: number }
const scorches: Scorch[] = []

function fireSphere(position: Vector3, scale: number): Entity {
  const entity = engine.addEntity()
  Transform.create(entity, { position, scale: Vector3.create(scale, scale, scale) })
  MeshRenderer.setSphere(entity)
  Material.setPbrMaterial(entity, {
    albedoColor: Color4.create(0.35, 0.025, 0.005, 1),
    emissiveColor: Color3.create(1, 0.12, 0.015),
    emissiveIntensity: 5,
    roughness: 0.25,
    metallic: 0,
    castShadows: false
  })
  return entity
}

function createHellfireFx(from: Vector3, at: Vector3): HellfireFx {
  const orb = fireSphere(from, 0.08)
  const motes: Entity[] = []
  for (let i = 0; i < 8; i++) motes.push(fireSphere(from, 0.055))
  fxSound('fire_flare', 0.7)
  return { at, from, age: 0, decal: createDecal('crack'), orb, motes, trailAt: 0, launched: false, impacted: false }
}

function tickHellfireFx(dt: number) {
  for (let i = hellfires.length - 1; i >= 0; i--) {
    const h = hellfires[i]
    h.age += dt
    const orbTransform = Transform.getMutable(h.orb)
    if (h.age < HELLFIRE_CHARGE) {
      const charge = Math.min(1, h.age / HELLFIRE_CHARGE)
      const size = 0.08 + 0.48 * charge
      orbTransform.position = h.from
      orbTransform.scale = Vector3.create(size, size, size)
      for (let n = 0; n < h.motes.length; n++) {
        const angle = (n / h.motes.length) * Math.PI * 2 + h.age * (4 + (n % 2))
        const radius = 1.7 * (1 - charge) + 0.12
        const mote = Transform.getMutable(h.motes[n])
        mote.position = Vector3.create(
          h.from.x + Math.cos(angle) * radius,
          h.from.y + Math.sin(angle * 1.7) * radius * 0.55,
          h.from.z + Math.sin(angle) * radius
        )
        const moteSize = 0.035 + charge * 0.055
        mote.scale = Vector3.create(moteSize, moteSize, moteSize)
      }
      if (h.age >= h.trailAt) {
        h.trailAt = h.age + 0.16
        fxGlitter(h.from, Color4.create(1, 0.22, 0.04, 1))
      }
      continue
    }
    if (!h.launched) {
      h.launched = true
      for (const mote of h.motes) Transform.getMutable(mote).scale = Vector3.Zero()
      fxSound('swing_heavy', 0.65)
    }
    const flight = Math.min(1, (h.age - HELLFIRE_CHARGE) / HELLFIRE_FLIGHT)
    const target = Vector3.create(h.at.x, h.at.y + 0.35, h.at.z)
    orbTransform.position = Vector3.lerp(h.from, target, flight)
    const shotSize = 0.56 - 0.12 * flight
    orbTransform.scale = Vector3.create(shotSize, shotSize, shotSize)
    updateDecal(h.decal, true, h.at, HELLFIRE_RADIUS,
      Math.min(1, (h.age - HELLFIRE_CHARGE) / (HELLFIRE_FLIGHT + HELLFIRE_GROUND_WARN)), Color3.create(1, 0.4, 0.05))
    if (h.age >= h.trailAt && flight < 1) {
      h.trailAt = h.age + 0.08
      fxMagicBurst(orbTransform.position, Color4.create(1, 0.18, 0.025, 1), 0.18)
    }
    if (flight >= 1 && !h.impacted) {
      h.impacted = true
      orbTransform.scale = Vector3.Zero()
      fxMagicBurst(target, Color4.create(1, 0.2, 0.03, 1), 0.9)
      fxSound('fire_flare', 0.9)
    }
    if (h.age < HELLFIRE_WINDUP) {
      continue
    }
    fxSlam(h.at, HELLFIRE_RADIUS)
    for (let n = 0; n < 6; n++) {
      const a = Math.random() * Math.PI * 2
      const r = Math.random() * HELLFIRE_RADIUS
      fxMagicBurst(Vector3.create(h.at.x + Math.sin(a) * r, h.at.y + 0.2, h.at.z + Math.cos(a) * r), Color4.create(1, 0.45, 0.1, 1), 0.8)
    }
    fxSound('fire_flare', 0.8)
    engine.removeEntity(h.orb)
    for (const mote of h.motes) engine.removeEntity(mote)
    // The ground stays scorched a while: the ring dims and shrinks, embers lift off it.
    scorches.push({ at: h.at, decal: h.decal, age: 0, emberAt: 0 })
    hellfires.splice(i, 1)
  }
  for (let i = scorches.length - 1; i >= 0; i--) {
    const s = scorches[i]
    s.age += dt
    const left = 1 - s.age / SCORCH_SECONDS
    if (left <= 0) {
      destroyDecal(s.decal)
      scorches.splice(i, 1)
      continue
    }
    updateDecal(s.decal, true, s.at, HELLFIRE_RADIUS, 0.3 + 0.7 * left, Color3.create(0.7, 0.2, 0.03))
    if (s.age >= s.emberAt) {
      s.emberAt = s.age + 0.35 + (1 - left) * 0.6
      const a = Math.random() * Math.PI * 2
      const r = Math.random() * HELLFIRE_RADIUS * 0.9
      fxGlitter(Vector3.create(s.at.x + Math.sin(a) * r, s.at.y + 0.2, s.at.z + Math.cos(a) * r), Color4.create(1, 0.4, 0.08, 1))
    }
  }
}

function clearHellfireFx() {
  for (const h of hellfires) {
    engine.removeEntity(h.orb)
    for (const mote of h.motes) engine.removeEntity(mote)
    destroyDecal(h.decal)
  }
  hellfires.length = 0
  for (const s of scorches) destroyDecal(s.decal)
  scorches.length = 0
  clearCoastFx()
}

// --- the Drowned Coast ---------------------------------------------------------------------
//
// Three set-piece fights (src/dungeon/coast.ts COAST_STAGES), all on the host,
// relayed to the clients as `enemyFx` like the goblins' deeds:
//   the battery   a stage's `guns` fire while their gunners live (tickCannons):
//                 a ball lobbed at a hero's feet, a ring where it will land,
//                 the blast a breath later (shells). A gunner stands to his gun
//                 and only draws his blade on whoever comes to him (updateGunner).
//   the Kraken    tentacles (updateTentacle): rooted where they rise, they slam
//                 the ground under a hero in reach after a marked wind-up, and
//                 when nobody has been in reach for a while they dive and come
//                 up again beside the nearest hero. Their bodies are the kit's
//                 sea prop with no clips: the client raises, sways and sinks
//                 them itself (tickTentacleBodies).
//   Blackbeard    a boss with `lives` (rally): each fall but the last stands
//                 him back up at his post and calls his next wave; the second
//                 round he holds the helm while his gunners work the guns, the
//                 last he fights beside his first mates. Under his deck the
//                 Kraken's arms burst up through the planks (tickDeckHazard;
//                 drawn by src/coastSet.ts).

/** A gun fires this often (plus a little), its ball flies this long, bursts this wide and hits this hard; the battery holds this long after spotting the party. */
const CANNON_EVERY = 5.5
const CANNON_FLIGHT = 1.25
const CANNON_RADIUS = 2.1
const CANNON_DAMAGE = 26
/** Boarders this close draw the gunner's blade. */
const GUNNER_DRAW = 2.5
/** The tentacle: how long it takes to rise, how far it reaches, its slam's ring, wind-up and clock, how long idle before it dives, and the dive. */
const TENT_RISE = 1.3
const TENT_REACH = 4.4
const TENT_RAIL_REACH = 6.5
const TENT_SLAM_RADIUS = 1.9
const TENT_SLAM_WINDUP = 0.9
const TENT_SLAM_EVERY = 2.6
const TENT_IDLE_DIVE = 4.5
const TENT_DIVE = 0.8
const TENT_DAMAGE = 24
/** The tentacle body's height at archetype scale 1: the kit prop (27.49 m) at the fit SOLID_BODIES gives it. */
const TENT_BODY_HEIGHT = 27.49 * 0.22
/** An arm over a rail (tickTentacleBodies): how much bigger than one on the ground, how far outboard of its spot its base stands in the sea, its lean in over the rail, and how far off straight-in it may turn toward its mark. */
const TENT_RAIL_SCALE = 1.5
const TENT_RAIL_OUT = 1.6
const TENT_RAIL_LEAN = 18
const TENT_RAIL_TURN = Math.PI * 0.3
/** The deck hazard: an arm through the planks this often, marked this long ahead, this wide, this hard. */
const BURST_EVERY = 7
const BURST_WINDUP = 1.1
const BURST_RADIUS = 1.8
const BURST_DAMAGE = 22

/** Host: the Coast's clocks for the stage the party is on, and the blows whose time has come. */
function tickCoastHost(s: Sim, dt: number, fighters: NetFighter[]) {
  const g = s.gauntlet
  if (!g || s.graceSeconds > 0) return
  for (const si of liveStages(s)) {
    const stage = g.stages[si]
    if (stage.guns) tickCannons(s, si, stage, dt, fighters)
    if (stage.hazard === 'tentacles') tickDeckHazard(s, si, dt, fighters)
  }
  for (let i = s.shells.length - 1; i >= 0; i--) {
    const shell = s.shells[i]
    shell.age += dt
    if (shell.age < shell.flight) continue
    strikeAround(shell.at, shell.radius, shell.damage, 0.9, fighters)
    s.shells.splice(i, 1)
  }
  for (let i = s.bursts.length - 1; i >= 0; i--) {
    const burst = s.bursts[i]
    burst.age += dt
    if (burst.age < burst.windup) continue
    strikeAround(burst.at, burst.radius, burst.damage, 0.9, fighters)
    s.bursts.splice(i, 1)
  }
}

/** How close a hero walks to a chest to throw its lid. */
const CHEST_REACH = 1.7

/**
 * Chests also roll gear for the opener as over an elite's body (a weapon their class wields, else a piece of the
 * realm's armor) when this is on. Off for now: chests pay coins and a heart only.
 */
const CHEST_GEAR = false

/** Host: a hero at a chest opens it, once: the party's coins and a heart spill at its foot, and everyone sees the lid go up. */
function tickChests(s: Sim, fighters: NetFighter[]) {
  for (let i = 0; i < s.chests.length; i++) {
    const chest = s.chests[i]
    if (chest.opened) continue
    const opener = fighters.find((f) => f.health > 0 && Math.hypot(f.position.x - chest.x, f.position.z - chest.z) <= CHEST_REACH)
    if (!opener) continue
    chest.opened = true
    // A chest is worth a handful of kills: twelve to twenty coins at the level's rate, and a heart.
    const coin = Math.round((12 + Math.floor(Math.random() * 9)) * s.coinScale)
    publishLoot(s.party, chest.x, chest.z, coin, 1, '', false, 0)
    const cid = CHEST_GEAR ? heroMembers((id) => id === opener.address)[0]?.cid ?? (opener.address === localAddress() ? getPlayerCharacterState().characterId : undefined) : undefined
    if (cid) {
      const loot = rollWeaponLoot('elite', s.level.id, s.diff.id, Math.random, weaponPoolFor([cid]))
      if (loot.id) publishLoot(s.party, chest.x, chest.z, 0, 0, loot.id, false, loot.up, opener.address, newGearUid())
      else {
        const armor = rollArmorDrop('elite', ARMOR_DROP_REALMS[s.level.realm] as ArmorRealm[], Math.random, (piece) => classAllowsArmor(cid, piece.hero))
        if (armor) publishLoot(s.party, chest.x + 0.4, chest.z - 0.4, 0, 0, armor, false, rollArmorRank('elite', s.diff.id), opener.address, newGearUid())
      }
    }
    emitEnemyFx({ kind: 'chest', i, j: -1, x: chest.x, y: simFloorY(), z: chest.z, tx: 0, ty: 0, tz: 0, r: 0 })
  }
}

/** Client (and solo host): the lid goes up: the closed chest is swapped for its opened twin, gold glitters out of it. */
function presentChestOpen(i: number, at: Vector3) {
  const chest = sim?.chests[i]
  if (chest) {
    chest.opened = true
    const entity = getDungeonState().instance?.tagged[chest.tag]
    if (entity !== undefined && GltfContainer.has(entity)) GltfContainer.getMutable(entity).src = chest.openSrc
  }
  fxMagicBurst(Vector3.create(at.x, at.y + 0.6, at.z), Color4.create(1, 0.85, 0.35, 1), 0.7)
  fxGlitter(Vector3.create(at.x, at.y + 0.8, at.z), Color4.create(1, 0.85, 0.4, 1))
  fxSound('chest', 0.9)
}

/** Everyone standing in the circle takes the blow, knocked away from its centre. */
function strikeAround(at: Vector3, radius: number, damage: number, stagger: number, fighters: NetFighter[]) {
  for (const fighter of fighters) {
    if (fighter.health <= 0) continue
    const dx = fighter.position.x - at.x
    const dz = fighter.position.z - at.z
    if (Math.sqrt(dx * dx + dz * dz) > radius || Math.abs(fighter.position.y - at.y) > COMBAT_RULES.maximumVerticalReach) continue
    strikeFighter(fighter, damage, stagger, Math.atan2(dx, dz))
  }
}

/** The heroes standing in a stage's room. */
function fightersInStage(s: Sim, si: number, fighters: NetFighter[]): NetFighter[] {
  const stages = s.gauntlet?.stages ?? []
  return fighters.filter((f) => {
    if (f.health <= 0) return false
    const c = simCell(f.position.x, f.position.z)
    return stageAtCell(stages, c.cx, c.cy) === si
  })
}

/** Host: each gun with a living gunner fires on its own clock at a hero in the room. */
function tickCannons(s: Sim, si: number, stage: Stage, dt: number, fighters: NetFighter[]) {
  const g = s.gauntlet!
  const guns = stage.guns!
  for (let k = 0; k < guns.length; k++) {
    const gunner = s.enemies.find((e) => e.stage === si && e.gun === k)
    if (!gunner || gunner.dead || gunner.asleep) continue
    const key = `${si}:${k}`
    // The first shot waits on the battery's reveal (or a beat), the guns staggered so they never fire as one.
    // The first shot waits on the stage's show (the battery's first gun fires as the camera comes back; the deck's a beat after), the guns staggered so they never fire as one.
    let cool = g.gunCool[key] ?? (stage.intro === 'deck' ? DECK_INTRO_SECONDS + 0.8 : stage.intro === 'cave' ? CAVE_INTRO_SECONDS - 0.5 : 1.5) + k * 1.2
    cool -= dt
    if (cool > 0) {
      g.gunCool[key] = cool
      continue
    }
    const pool = fightersInStage(s, si, fighters)
    if (pool.length === 0) {
      g.gunCool[key] = 1
      continue
    }
    const mark = pool[Math.floor(Math.random() * pool.length)]
    // Laid at the hero's feet, a little off: a hero who keeps moving is a hero the ball misses.
    const at = Vector3.create(mark.position.x + (Math.random() - 0.5) * 1.6, simFloorY(), mark.position.z + (Math.random() - 0.5) * 1.6)
    const muzzle = gunMuzzle(guns[k])
    s.shells.push({ at, age: 0, flight: CANNON_FLIGHT, radius: CANNON_RADIUS, damage: Math.round(CANNON_DAMAGE * s.damageScale) })
    emitEnemyFx({ kind: 'cannon', i: enemyIndex(gunner), j: k, x: at.x, y: at.y, z: at.z, tx: muzzle.x, ty: muzzle.y, tz: muzzle.z, r: CANNON_RADIUS })
    gunner.castTimer = elapsed
    if (!gunner.swing && gunner.stagger <= 0) playMotion(gunner, 'menace_enter', true)
    g.gunCool[key] = CANNON_EVERY + Math.random() * 1.5
  }
}

/** Host: while the deck's boss stands, the Kraken under the ship reaches up through the planks near a hero. */
function tickDeckHazard(s: Sim, si: number, dt: number, fighters: NetFighter[]) {
  const g = s.gauntlet!
  if (!s.enemies.some((e) => e.stage === si && e.boss && !e.asleep && !e.dead)) return
  g.burstIn -= dt
  if (g.burstIn > 0) return
  const pool = fightersInStage(s, si, fighters)
  if (pool.length === 0) {
    g.burstIn = 1
    return
  }
  const mark = pool[Math.floor(Math.random() * pool.length)]
  let at = Vector3.create(mark.position.x, simFloorY(), mark.position.z)
  for (let tries = 0; tries < 6; tries++) {
    const a = Math.random() * Math.PI * 2
    const r = 1.3 + Math.random() * 1.1
    const x = mark.position.x + Math.sin(a) * r
    const z = mark.position.z + Math.cos(a) * r
    if (canStand(x, z)) {
      at = Vector3.create(x, simFloorY(), z)
      break
    }
  }
  s.bursts.push({ at, age: 0, windup: BURST_WINDUP, radius: BURST_RADIUS, damage: Math.round(BURST_DAMAGE * s.damageScale) })
  emitEnemyFx({ kind: 'burst', i: -1, j: -1, x: at.x, y: at.y, z: at.z, tx: 0, ty: 0, tz: 0, r: BURST_RADIUS })
  g.burstIn = BURST_EVERY + Math.random() * 3
}

/** The gunner: stands to his gun (tickCannons fires it); boarders at arm's length get his blade. */
function updateGunner(e: Enemy, dt: number, target: NetFighter, fighters: NetFighter[]) {
  const d = combatDistance(e, target)
  if (!e.swing && e.stagger <= 0) faceTarget(e, target)
  if (d <= GUNNER_DRAW || e.swing) {
    const decision = updateRivalBrain(e.brain, dt, d, canStartAttack(e), e.archetype.profile)
    e.blocking = decision.block
    if (decision.telegraph) state.telegraph = decision.telegraph
    meleeDecision(e, decision)
    advanceSwing(e, dt, target, fighters)
    if (e.health > 0 && !e.swing && e.stagger <= 0) playMotion(e, e.blocking ? 'block' : 'combat_idle')
  } else {
    e.blocking = false
    e.announced = false
    hideDecals(e)
    resetRivalBrain(e.brain)
    // The firing gesture plays out before he settles back to his piece.
    if (e.health > 0 && e.stagger <= 0 && elapsed - e.castTimer > 1.2) playMotion(e, 'combat_idle')
  }
  syncTransform(e, dt)
}

/** The Kraken's arm: up, slamming whoever stands in reach; diving and coming up beside the nearest hero when nobody does. */
function updateTentacle(e: Enemy, dt: number, target: NetFighter, fighters: NetFighter[]) {
  const t = e.tent ?? (e.tent = { phase: 'rising', t: 0, idle: 0 })
  t.t += dt
  switch (t.phase) {
    case 'rising':
      // Uncurling as it comes up (menace_enter, set by wake or the rise fx).
      if (t.t >= TENT_RISE) {
        t.phase = 'up'
        t.t = 0
        t.idle = 0
        e.castTimer = TENT_SLAM_EVERY * 0.5
        playMotion(e, 'menace')
      }
      break
    case 'up': {
      faceTarget(e, target)
      if (t.slam) {
        t.slam.age += dt
        if (t.slam.age >= TENT_SLAM_WINDUP) {
          strikeAround(t.slam.at, TENT_SLAM_RADIUS, Math.round(TENT_DAMAGE * e.archetype.damageScale * (sim?.damageScale ?? 1)), 0.8, fighters)
          t.slam = undefined
          e.castTimer = 0
          // The whip clip (attack_heavy) lands at the wind-up and takes this long to recover.
          e.tentClipUntil = elapsed + 0.6
        }
        break
      }
      // Back to hunting once a slam's recovery or a shudder has played out.
      if (e.motion !== 'menace' && elapsed >= e.tentClipUntil) playMotion(e, 'menace')
      e.castTimer += dt
      // An arm over the ship's side leans in further than one standing on the rock.
      const reach = sim?.gauntlet?.stages[e.stage]?.rails ? TENT_RAIL_REACH : TENT_REACH
      const near = fighters.filter((f) => f.health > 0 && combatDistance(e, f) <= reach)
      if (near.length) {
        t.idle = 0
        if (e.castTimer >= TENT_SLAM_EVERY) {
          const mark = near[Math.floor(Math.random() * near.length)]
          const at = Vector3.create(mark.position.x, simFloorY(), mark.position.z)
          t.slam = { at, age: 0 }
          playMotion(e, 'attack_heavy', true)
          emitEnemyFx({ kind: 'tentacle_slam', i: enemyIndex(e), j: -1, x: at.x, y: at.y, z: at.z, tx: 0, ty: 0, tz: 0, r: TENT_SLAM_RADIUS })
        }
      } else {
        t.idle += dt
        if (t.idle >= TENT_IDLE_DIVE) {
          t.phase = 'diving'
          t.t = 0
          playMotion(e, 'stun', true)
          emitEnemyFx({ kind: 'tentacle_dive', i: enemyIndex(e), j: -1, x: e.position.x, y: e.position.y, z: e.position.z, tx: 0, ty: 0, tz: 0, r: 0 })
        }
      }
      break
    }
    case 'diving':
      if (t.t >= TENT_DIVE) {
        const spot = tentacleSpot(e, target)
        if (spot) {
          e.position = spot
          e.home = { position: Vector3.clone(spot), facing: e.facing }
        }
        t.phase = 'rising'
        t.t = 0
        playMotion(e, 'menace_enter', true)
        emitEnemyFx({ kind: 'tentacle_rise', i: enemyIndex(e), j: -1, x: e.position.x, y: e.position.y, z: e.position.z, tx: 0, ty: 0, tz: 0, r: 0 })
      }
      break
  }
  syncTransform(e, dt)
}

/** Ground beside the hero for the arm to come up through: in the stage's room, standable, clear of the other arms. */
function tentacleSpot(e: Enemy, target: NetFighter): Vector3 | undefined {
  if (!sim?.gauntlet) return undefined
  const stages = sim.gauntlet.stages
  const rails = stages[e.stage]?.rails
  if (rails) {
    // Over the side: the free rail nearest the mark on the arm's own side of the ship, so it works its way along after
    // the party but never crosses over; the arms laid on the far side stay there, and the deck is pressed from both.
    const stage = stages[e.stage]
    const own = simCell(e.position.x, e.position.z)
    const side = railInboardAt(stage, own.cx, own.cy)
    let best: Vector3 | undefined
    let bestD = Infinity
    for (const [cx, cy] of rails) {
      const there = railInboardAt(stage, cx, cy)
      if (side && there && (side.x !== there.x || side.z !== there.z)) continue
      const c = cellCenter(sim.style, cx, cy)
      const spot = Vector3.create(c.x, simFloorY(), c.z)
      if (Vector3.distance(spot, e.position) < 1) continue
      if (sim.enemies.some((o) => o !== e && !o.dead && !o.asleep && o.archetype.kind === 'tentacle' && Vector3.distance(o.position, spot) < 2)) continue
      const d = Math.hypot(target.position.x - spot.x, target.position.z - spot.z)
      if (d < bestD) {
        bestD = d
        best = spot
      }
    }
    return best
  }
  const start = Math.random() * Math.PI * 2
  for (let i = 0; i < 10; i++) {
    const a = start + (i / 10) * Math.PI * 2
    const r = 2.8 + (i % 3) * 0.4
    const x = target.position.x + Math.sin(a) * r
    const z = target.position.z + Math.cos(a) * r
    if (!canStand(x, z)) continue
    const c = simCell(x, z)
    if (stageAtCell(stages, c.cx, c.cy) !== e.stage) continue
    const spot = Vector3.create(x, simFloorY(), z)
    if (sim.enemies.some((o) => o !== e && !o.dead && !o.asleep && o.archetype.kind === 'tentacle' && Vector3.distance(o.position, spot) < 2)) continue
    return spot
  }
  return undefined
}

/** Host: the boss has a fall to spare. Back to his post at full health, his next wave called, the room told. */
function rally(e: Enemy) {
  if (!sim) return
  e.lives--
  e.health = e.maxHealth
  e.swing = undefined
  e.slamming = false
  e.blocking = false
  e.stagger = 0
  e.recovery = 0
  e.rollSeconds = 0
  e.hyperArmor = false
  hideDecals(e)
  if (e.bossBrain) resetBossBrain(e.bossBrain)
  const fell = Vector3.clone(e.position)
  e.position = Vector3.clone(e.home.position)
  e.facing = e.home.facing
  e.engaged = true
  e.returningHome = false
  e.strayed = false
  // The second round is fought from the helm with the guns doing the work; the last on his feet beside his mates.
  e.holdsPost = e.lives === 2
  const g = sim.gauntlet
  if (g && e.stage >= 0) {
    const awake = sim.enemies.filter((o) => o.stage === e.stage && !o.asleep)
    const nextWave = Math.max(...awake.map((o) => o.wave)) + 1
    if (nextWave < g.stages[e.stage].waves.length) wakeWave(sim, e.stage, nextWave)
  }
  e.swing = createSwing('roar', elapsed)
  playMotion(e, 'roar', true)
  emitEnemyFx({ kind: 'rally', i: enemyIndex(e), j: e.lives, x: e.position.x, y: e.position.y, z: e.position.z, tx: fell.x, ty: fell.y, tz: fell.z, r: 0 })
  syncTransform(e)
  console.log(`[Server] run ${sim.party}: ${e.archetype.name} rallies, ${e.lives} live(s) left`)
}

/** Client: a cannonball in the air and the ring where it lands; a tentacle's slam marked on the ground. */
type Shell = { from: Vector3; at: Vector3; radius: number; age: number; ball: Entity; decal: Decal }
type SlamMark = { at: Vector3; radius: number; age: number; decal: Decal }
const shells: Shell[] = []
const slams: SlamMark[] = []
const SEA_GREEN = Color3.create(0.25, 0.95, 0.8)

function ironBall(at: Vector3): Entity {
  const entity = engine.addEntity()
  Transform.create(entity, { position: at, scale: Vector3.create(0.34, 0.34, 0.34) })
  MeshRenderer.setSphere(entity)
  Material.setPbrMaterial(entity, { albedoColor: Color4.create(0.08, 0.08, 0.09, 1), metallic: 0.8, roughness: 0.45, castShadows: false })
  return entity
}

function tickCoastFx(dt: number) {
  for (let i = shells.length - 1; i >= 0; i--) {
    const sh = shells[i]
    sh.age += dt
    const k = Math.min(1, sh.age / CANNON_FLIGHT)
    // A lob: straight between the two in plan, an arc of a few metres in height.
    const p = Vector3.lerp(sh.from, sh.at, k)
    p.y += 4 * k * (1 - k) * 3.5
    Transform.getMutable(sh.ball).position = p
    updateDecal(sh.decal, true, sh.at, sh.radius, k, Color3.create(1, 0.45, 0.1))
    if (k < 1) continue
    fxSlam(sh.at, sh.radius)
    fxExplosion(sh.at, sh.radius)
    fxSound('explosion', 0.9)
    const local = getPlayerCombatPose()
    if (local) {
      const d = Vector3.distance(local.position, sh.at)
      if (d < 12) kickCrawlerCamera(Vector3.create(0, -Math.max(0.15, 0.5 - d * 0.035), 0.2))
    }
    engine.removeEntity(sh.ball)
    destroyDecal(sh.decal)
    shells.splice(i, 1)
  }
  for (let i = slams.length - 1; i >= 0; i--) {
    const sl = slams[i]
    sl.age += dt
    updateDecal(sl.decal, true, sl.at, sl.radius, Math.min(1, sl.age / TENT_SLAM_WINDUP), SEA_GREEN)
    if (sl.age < TENT_SLAM_WINDUP) continue
    fxSlam(sl.at, sl.radius)
    fxMagicBurst(Vector3.create(sl.at.x, sl.at.y + 0.3, sl.at.z), Color4.create(0.6, 0.95, 0.9, 1), 0.7)
    fxSound('slam', 0.8)
    const local = getPlayerCombatPose()
    if (local) {
      const d = Vector3.distance(local.position, sl.at)
      if (d < 10) kickCrawlerCamera(Vector3.create(0, -Math.max(0.12, 0.42 - d * 0.035), 0.15))
    }
    destroyDecal(sl.decal)
    slams.splice(i, 1)
  }
}

/** Client: the tentacles' bodies, up out of the ground or back into it. */
function tickTentacleBodies(s: Sim, dt: number) {
  for (const e of s.enemies) {
    if (e.archetype.kind !== 'tentacle' || e.loading !== 'ready') continue
    const step = dt / TENT_RISE
    e.tentUp = e.tentTarget > e.tentUp ? Math.min(e.tentTarget, e.tentUp + step) : Math.max(e.tentTarget, e.tentUp - step)
    const k = e.tentUp
    const up = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2
    // The arm's writhing, slam and coil are its clips (scripts/rig-tentacle.py); the root only rises and faces its mark.
    const body = Transform.getMutable(e.body)
    const inboard = railInboard(s, e)
    if (inboard) {
      // Over a rail the arm stands in the sea, not on the air at deck height: its base a little further out and the
      // water's drop down, bigger for the height it has to make up, leaning in over the rail toward its mark (within
      // reason: never along the ship). The sim's reach and slams are still judged from the rail spot on deck.
      const scale = e.archetype.scale * TENT_RAIL_SCALE
      const height = TENT_BODY_HEIGHT * scale
      const inYaw = Math.atan2(inboard.x, inboard.z)
      let turn = e.facing - inYaw
      while (turn > Math.PI) turn -= Math.PI * 2
      while (turn < -Math.PI) turn += Math.PI * 2
      const yaw = inYaw + Math.max(-TENT_RAIL_TURN, Math.min(TENT_RAIL_TURN, turn))
      body.position = Vector3.create(-inboard.x * TENT_RAIL_OUT, -SEA_BELOW - height * (1 - up), -inboard.z * TENT_RAIL_OUT)
      body.rotation = Quaternion.fromEulerDegrees(TENT_RAIL_LEAN, (yaw * 180) / Math.PI, 0)
      body.scale = Vector3.create(scale, scale, scale)
      // Its bar up where the fight is, over the rail, not down at its base in the water.
      Transform.getMutable(e.healthBar.root).position = Vector3.create(0, (SEA_BELOW + 2.4) / scale, 0)
      continue
    }
    const height = TENT_BODY_HEIGHT * e.archetype.scale
    body.position = Vector3.create(0, -height * (1 - up), 0)
    body.rotation = Quaternion.fromEulerDegrees(0, (e.facing * 180) / Math.PI, 0)
  }
}

/** A rail arm's way in over the side: the unit step from its spot (just outboard of the stage's deck) toward the deck, or nothing for an arm on the ground. */
function railInboard(s: Sim, e: Enemy): Vector3 | undefined {
  const stage = e.stage >= 0 ? s.gauntlet?.stages[e.stage] : undefined
  if (!stage?.rails) return undefined
  const { cx, cy } = simCell(e.position.x, e.position.z)
  return railInboardAt(stage, cx, cy)
}

function railInboardAt(stage: Stage, cx: number, cy: number): Vector3 | undefined {
  const r = stage.rect
  if (cy < r.y) return Vector3.create(0, 0, 1)
  if (cy >= r.y + r.h) return Vector3.create(0, 0, -1)
  if (cx < r.x) return Vector3.create(1, 0, 0)
  if (cx >= r.x + r.w) return Vector3.create(-1, 0, 0)
  return undefined
}

function clearCoastFx() {
  for (const sh of shells) {
    engine.removeEntity(sh.ball)
    destroyDecal(sh.decal)
  }
  shells.length = 0
  for (const sl of slams) destroyDecal(sl.decal)
  slams.length = 0
}

function slam(e: Enemy, fighters: NetFighter[]) {
  const radius = slamRadiusOf(e)
  const damage = Math.round((e.bossBrain?.phase === 3 ? 38 : SLAM_DAMAGE) * (sim?.damageScale ?? 1))
  hideDecals(e)
  fxSlam(e.position, radius)
  fxSound('slam', 1)
  const local = getPlayerCombatPose()
  if (local) {
    const d = combatDistance(e, local)
    const weight = Math.max(0.15, 0.5 - d * 0.06)
    kickCrawlerCamera(Vector3.create(0, -weight, weight * 0.4))
  }
  for (const fighter of fighters) {
    if (fighter.health <= 0) continue
    const d = combatDistance(e, fighter)
    if (d > radius || Math.abs(fighter.position.y - e.position.y) > COMBAT_RULES.maximumVerticalReach) continue
    const towards = Math.atan2(fighter.position.x - e.position.x, fighter.position.z - e.position.z)
    strikeFighter(fighter, damage, 0.9, towards, e)
  }
}

/**
 * Enemy blows only ever land on the host, which owns every hero's health. The
 * hero's roll (`invulnerable`) is read from their last pose; the host decides
 * the dodge so every screen agrees, and broadcasts the outcome as `hitPlayer`.
 */
function strikeFighter(target: NetFighter, damage: number, stagger: number, yaw: number, from?: Enemy) {
  if (!isHost()) return
  // Committed to a swing of a hand weapon: the blow lands softer (combatActions MELEE).
  const dealt = target.swinging ? Math.round(damage * MELEE.commitGuard) : damage
  // Whose blow it was matters to the armor's Warden (src/shared/specials.ts).
  strikeHero(target.address, dealt, stagger, yaw, { dodged: target.invulnerable, elite: !!from && (from.boss || from.archetype.role === 'elite') })
}

/** The enemy's blow was turned by a vanguard's guard: its swing is gone and it reels for a moment. */
function parried(e: Enemy) {
  if (e.dead || e.health <= 0 || e.rollSeconds > 0) return
  e.swing = undefined
  e.slamming = false
  e.blocking = false
  hideDecals(e)
  resetRivalBrain(e.brain, 0.1, false)
  e.stagger = 0.55
  playMotion(e, 'hit', true)
}

function blockFighter(target: NetFighter, yaw: number) {
  if (!isHost()) return
  strikeHero(target.address, 0, 0, yaw, { blocked: true })
}

/** Client: the host's verdict on an enemy blow against a hero, ours or another's. */
function applyHeroHit(hit: HeroHit) {
  if (hit.id !== localAddress()) {
    if (samePhase(hit.id)) presentRemoteHit(hit.id, hit.damage, hit.health, hit.stagger, hit.blocked, hit.dodged)
    return
  }
  if (hit.blocked) {
    playerBlockedHit(hit.yaw)
    return
  }
  if (hit.dodged) {
    // (A blow that passed through during a shot is nothing to show: the hero was held, not rolling.)
    if (!cinematicPlaying()) playerDodgedHit()
    return
  }
  const pose = getPlayerCombatPose()
  if (pose) fxImpact(Vector3.add(pose.position, Vector3.create(0, 1.2, 0)), hit.health <= 0, false)
  const down = receivePlayerCombatHit(hit.damage, hit.stagger, hit.health, hit.yaw)
  state.playerHealth = hit.health
  if (down) onLocalDefeated()
}

function onLocalDefeated() {
  if (defeated) return
  defeated = true
  respawnAsked = false
  state.phase = 'defeat'
  state.respawnSeconds = pvpActive() ? 8 : clientSim?.party === RAID_PARTY || clientSim?.party === RISING_PARTY ? RAID_RECOVER_SECONDS : clientSim && clientSim.party !== HUB ? DUNGEON_RECOVER_SECONDS : RECOVER_SECONDS
  state.telegraph = ''
  setPlayerFacingOverride(undefined)
}

/**
 * The host stood us back up: full health at the entrance, or where we fell when
 * an ally raised us. Living enemies keep fighting anyone still standing.
 */
function recoverPlayer(inPlace = false) {
  if (!defeated && !isPlayerDown()) return
  defeated = false
  respawnAsked = false
  restorePlayerCombatHealth()
  if (clientSim) clientSim.graceSeconds = 2
  state.phase = 'idle'
  state.respawnSeconds = 0
  state.playerHealth = maxHealth()
  state.message = ''
  if (!inPlace && !respawnInPvp()) movePlayerToSpawn()
}

function applyEnemySnapshots(party: string, list: EnemySnap[]) {
  if (!clientSim || party !== clientSim.party) return
  sim = clientSim
  for (const snap of list) {
    const e = clientSim.enemies[snap.i]
    if (!e) continue
    e.position = Vector3.create(snap.x, simFloorY(), snap.z)
    e.facing = snap.f
    e.health = snap.h
    e.engaged = snap.engaged
    // A defeated Rising master dismisses summons that never spawned.
    if (snap.dead && e.asleep) {
      if (!e.dead) clientSim.slain++
      e.dead = true
      e.health = 0
      continue
    }
    if (snap.a && e.asleep) wake(e)
    if (e.asleep) continue
    if (snap.dead && !e.dead) clientSim.slain++
    if (snap.dead) presentDeath(e)
    else if (!e.dead) {
      const reset = snap.m !== e.motion && (
        snap.m === 'attack_light' || snap.m === 'attack_light2' || snap.m === 'attack_light3' ||
        snap.m === 'attack_heavy' || snap.m === 'flourish_heavy' || snap.m === 'stab' ||
        snap.m === 'heavy_combo_a' || snap.m === 'heavy_combo_b' || snap.m === 'heavy_combo_c' ||
        snap.m === 'leap' || snap.m === 'fencing' || snap.m === 'flourish' || snap.m === 'menace_enter' ||
        snap.m === 'roll' || snap.m === 'stun' || snap.m === 'hit' ||
        snap.m === 'shoot' || snap.m === 'cast' || snap.m === 'roar'
      )
      playMotion(e, snap.m, reset)
      const attack = asAttack(snap.m)
      const style = attack ?? (snap.m === 'flourish_heavy' || snap.m === 'stab' || snap.m === 'heavy_combo_a' ||
        snap.m === 'heavy_combo_b' || snap.m === 'heavy_combo_c' || snap.m === 'leap' || snap.m === 'fencing' ||
        snap.m === 'attack_light3' ? snap.m : undefined)
      if (reset && style) {
        fxSlash(e.body, style, e.archetype.weapon)
        fxSound(isHeavyMotion(style) ? 'swing_heavy' : 'swing_light', 0.45)
      }
    }
    if (e.loading === 'ready') syncTransform(e, 0.12)
  }
}

// --- movement ----------------------------------------------------------------

function faceTarget(e: Enemy, target: CombatPose) {
  const x = target.position.x - e.position.x
  const z = target.position.z - e.position.z
  if (x * x + z * z > 0.0001) e.facing = Math.atan2(x, z)
}

/** Whether a fighter stands where this enemy may fight: on the floor, inside the leash, on its level. */
function inTerritory(e: Enemy, f: CombatPose): boolean {
  return simFloor(f.position.x, f.position.z) && combatDistance(e.home, f) <= e.archetype.leash &&
    Math.abs(f.position.y - e.position.y) <= COMBAT_RULES.maximumVerticalReach + 1
}

/**
 * Answering a blow from beyond the leash: face where it came from, close to the
 * edge of the territory on that side, and hold there (shields up for the ones
 * that block) until the provocation fades, then walk back to the post.
 */
function updateProvoked(e: Enemy, dt: number, stride: number) {
  e.provoked = Math.max(0, e.provoked - dt)
  e.recovery = Math.max(0, e.recovery - dt)
  e.stagger = Math.max(0, e.stagger - dt)
  const from = e.provokedFrom
  if (e.provoked <= 0 || !from) {
    e.provoked = 0
    e.blocking = false
    e.returningHome = combatDistance(e, e.home) > 0.05
    if (!e.returningHome) playMotion(e, e.boss ? 'menace' : 'combat_idle')
    syncTransform(e, dt)
    return
  }
  // The point of the leash circle nearest the shooter, a little inside it.
  const dx = from.position.x - e.home.position.x
  const dz = from.position.z - e.home.position.z
  const d = Math.sqrt(dx * dx + dz * dz)
  const reach = Math.max(0, Math.min(d, e.archetype.leash - 0.4))
  const edge: CombatPose = d > 0.0001
    ? { position: Vector3.create(e.home.position.x + (dx / d) * reach, e.home.position.y, e.home.position.z + (dz / d) * reach), facing: 0 }
    : e.home
  if (e.stagger <= 0) {
    const before = e.position
    if (combatDistance(e, edge) > 0.15) walkToward(e, dt, edge, stride, 0)
    // Arrived, or the edge sits in a wall and the walk went nowhere: hold here.
    if (combatDistance(e, edge) <= 0.15 || combatDistance({ position: before, facing: 0 }, e) < 0.001) {
      e.path = undefined
      faceTarget(e, from)
      e.blocking = e.archetype.profile.blockChance >= 0.3
      playMotion(e, e.blocking ? 'block' : e.boss ? 'menace' : 'combat_idle')
    }
  }
  syncTransform(e, dt)
}

/** Walk back to the post; health returns only if the fight actually pulled the enemy away from it. */
function walkHome(e: Enemy, dt: number, stride: number) {
  if (e.archetype.anchored) {
    // No walking speed to get back with: he is simply there.
    move(e, e.home.position.x - e.position.x, e.home.position.z - e.position.z)
  }
  if (combatDistance(e, e.home) > 0.05) walkToward(e, dt, e.home, stride, 0)
  if (combatDistance(e, e.home) < 0.05) {
    e.returningHome = false
    e.path = undefined
    if (e.strayed) e.health = e.maxHealth
    e.strayed = false
    e.stagger = 0
    e.recovery = 0
    e.facing = e.home.facing
    playMotion(e, e.boss ? 'menace' : 'combat_idle')
  }
  syncTransform(e, dt)
}

/**
 * Step toward a target through the dungeon rather than straight at it: a grid
 * route over open cells and doorways (re-solved every PATH_REPLAN_SECONDS),
 * string-pulled to the farthest route point the enemy can walk to directly.
 */
function walkToward(e: Enemy, dt: number, target: CombatPose, amount: number, stop: number) {
  const here = simCell(e.position.x, e.position.z)
  const there = simCell(target.position.x, target.position.z)
  if ((here.cx === there.cx && here.cy === there.cy) || clearLine(e.position, target.position)) {
    e.path = undefined
    moveToward(e, target, amount, stop)
    return
  }
  const key = `${here.cx},${here.cy}>${there.cx},${there.cy}`
  if (e.path) e.path.age += dt
  if (!e.path || e.path.key !== key || e.path.age > PATH_REPLAN_SECONDS) {
    e.path = { key, cells: findRoute(here, there, e), age: 0 }
  }
  const cells = e.path.cells
  if (cells.length < 2) {
    // No route inside the territory: press on directly and let `move` slide.
    moveToward(e, target, amount, stop)
    return
  }
  // Farthest route cell reachable in a straight walk; the target itself if that is clear.
  let waypoint: CombatPose | undefined
  for (let i = cells.length - 1; i >= 1; i--) {
    const c = cellCenter(sim?.style ?? STYLES.open, cells[i].cx, cells[i].cy)
    const p = Vector3.create(c.x, e.position.y, c.z)
    if (clearLine(e.position, p)) {
      waypoint = { position: p, facing: 0 }
      break
    }
  }
  if (!waypoint) {
    const c = cellCenter(sim?.style ?? STYLES.open, cells[1].cx, cells[1].cy)
    waypoint = { position: Vector3.create(c.x, e.position.y, c.z), facing: 0 }
  }
  moveToward(e, waypoint, amount, 0)
}

/** Whether a body can walk the straight segment: floor under every step and no wall or door-jamb crossed. */
function clearLine(from: Vector3, to: Vector3): boolean {
  const dx = to.x - from.x
  const dz = to.z - from.z
  const length = Math.sqrt(dx * dx + dz * dz)
  const steps = Math.max(1, Math.ceil(length / 0.25))
  let px = from.x
  let pz = from.z
  for (let i = 1; i <= steps; i++) {
    const nx = from.x + (dx * i) / steps
    const nz = from.z + (dz * i) / steps
    if (!canStand(nx, nz) || !canCross(px, pz, nx, nz)) return false
    px = nx
    pz = nz
  }
  return true
}

/** Breadth-first route over floor cells (through doorways, never through walls). Enemy AI stays near home; player approach may use the full floor. */
function findRoute(from: { cx: number; cy: number }, to: { cx: number; cy: number }, e?: Enemy): Array<{ cx: number; cy: number }> {
  if (!sim) return []
  const d = sim.dungeon
  const n = d.size
  const style = sim.style
  const limit = e ? e.archetype.leash + style.tile * 2 : Infinity
  const open = (cx: number, cy: number) => {
    if (cx < 0 || cy < 0 || cx >= n || cy >= n || d.cells[cy * n + cx] === 0) return false
    if (!e) return true
    const c = cellCenter(style, cx, cy)
    return combatDistance(e.home, { position: Vector3.create(c.x, e.home.position.y, c.z), facing: 0 }) <= limit
  }
  const sides: Array<[Side, number, number]> = [['n', 0, -1], ['s', 0, 1], ['w', -1, 0], ['e', 1, 0]]
  const prev = new Map<number, number>()
  const start = from.cy * n + from.cx
  const goal = to.cy * n + to.cx
  const queue = [start]
  prev.set(start, -1)
  let found = start === goal
  for (let head = 0; head < queue.length && !found && queue.length < 900; head++) {
    const cur = queue[head]
    const cx = cur % n
    const cy = Math.floor(cur / n)
    for (const [side, sx, sy] of sides) {
      const nx = cx + sx
      const ny = cy + sy
      const next = ny * n + nx
      if (prev.has(next) || !open(nx, ny) || sim.blockedEdges.has(`${cx},${cy},${side}`)) continue
      prev.set(next, cur)
      if (next === goal) {
        found = true
        break
      }
      queue.push(next)
    }
  }
  if (!found) return []
  const cells: Array<{ cx: number; cy: number }> = []
  for (let cur = goal; cur !== -1; cur = prev.get(cur) ?? -1) cells.push({ cx: cur % n, cy: Math.floor(cur / n) })
  return cells.reverse()
}

/** Client: how many enemies whose post is inside this patch of floor (world metres) are still alive. A captive of the Long Night is freed once their camp's guards are down (src/longNight.ts). */
export function livingEnemiesIn(x0: number, z0: number, x1: number, z1: number): number {
  if (!clientSim) return 0
  return clientSim.enemies.filter((e) => !e.dead && e.ambush < 0 && e.home.position.x >= x0 && e.home.position.x <= x1 && e.home.position.z >= z0 && e.home.position.z <= z1).length
}

/** Host: a captive of the Long Night was freed (src/gravewatchServer.ts): the raiders lying in wait at that camp come out. Once for each captive in a run. */
export function questAmbush(id: string, captive: number) {
  if (!isHeadless()) return
  const s = simFor(partyOf(id))
  if (!s) return
  const waiting = s.enemies.filter((e) => e.ambush === captive && e.asleep && !e.dead)
  if (!waiting.length) return
  const previous = sim
  sim = s
  for (const e of waiting) wake(e)
  emitEnemyFx({ kind: 'ambush', i: -1, j: captive, x: waiting[0].position.x, y: simFloorY(), z: waiting[0].position.z, tx: 0, ty: 0, tz: 0, r: waiting.length })
  sim = previous
  console.log(`[Server] run ${s.party}: ambush at camp ${captive + 1}, ${waiting.length} raider(s)`)
}

function moveToward(e: Enemy, target: CombatPose, amount: number, stop: number) {
  const distance = combatDistance(e, target)
  if (distance <= stop + 0.0001) return
  faceTarget(e, target)
  const step = Math.min(amount, distance - stop)
  move(e, ((target.position.x - e.position.x) / distance) * step, ((target.position.z - e.position.z) / distance) * step)
  playMotion(e, 'walk')
}

/** Move by (x, z) if the dungeon allows it; otherwise slide along whichever axis is free. */
function move(e: Enemy, x: number, z: number) {
  const from = e.position
  const attempt = (dx: number, dz: number) => {
    const nx = from.x + dx
    const nz = from.z + dz
    if (!canStand(nx, nz) || !canCross(from.x, from.z, nx, nz)) return false
    e.position = Vector3.create(nx, simFloorY(), nz)
    return true
  }
  if (attempt(x, z)) return
  if (Math.abs(x) > 0.0001 && attempt(x, 0)) return
  if (Math.abs(z) > 0.0001) attempt(0, z)
}

function canStand(x: number, z: number): boolean {
  const r = BODY_RADIUS
  return simFloor(x - r, z - r) && simFloor(x + r, z - r) &&
    simFloor(x - r, z + r) && simFloor(x + r, z + r)
}

/** Cell-to-cell crossings may not pass through a wall, and must go through the middle of a doorway. */
function canCross(x0: number, z0: number, x1: number, z1: number): boolean {
  if (!sim) return false
  const a = simCell(x0, z0)
  const b = simCell(x1, z1)
  if (a.cx === b.cx && a.cy === b.cy) return true
  const side: Side | undefined = b.cy < a.cy ? 'n' : b.cy > a.cy ? 's' : b.cx < a.cx ? 'w' : b.cx > a.cx ? 'e' : undefined
  if (!side) return true
  const key = `${a.cx},${a.cy},${side}`
  if (sim.blockedEdges.has(key)) return false
  if (sim.doorEdges.has(key)) {
    const style = sim.style
    const opening = DOOR_OPENINGS[style.door]
    const half = (opening?.width ?? style.tile) / 2 - BODY_RADIUS
    // Lateral offset from the door's centre line, which runs through the centre
    // of the cell being entered. The grid does not start at world 0, so the
    // centre comes from cellCenter (gridOrigin-aware), not from flooring x.
    const centre = cellCenter(style, b.cx, b.cy)
    const lateral = side === 'n' || side === 's' ? x1 - centre.x : z1 - centre.z
    return Math.abs(lateral) <= half
  }
  return true
}

function separate(e: Enemy, target: CombatPose) {
  // An anchored boss is not shoved: heroes make room round him, and he cannot walk back if he drifts.
  if (e.archetype.anchored) return
  if (Math.abs(target.position.y - e.position.y) <= COMBAT_RULES.maximumVerticalReach) {
    const distance = combatDistance(e, target)
    if (distance < COMBAT_RULES.bodySeparation) {
      const push = COMBAT_RULES.bodySeparation - distance
      move(e, (distance > 0.0001 ? (e.position.x - target.position.x) / distance : Math.sin(e.facing + Math.PI)) * push,
        (distance > 0.0001 ? (e.position.z - target.position.z) / distance : Math.cos(e.facing + Math.PI)) * push)
    }
  }
  // Bodies filing through a doorway are left to overlap for the moment it
  // takes: shoving them apart there pushes them out of the opening's band and
  // the whole queue jams against the jambs.
  if (nearDoor(e.position)) return
  for (const other of sim?.enemies ?? []) {
    if (other === e || other.dead || other.asleep || other.loading !== 'ready') continue
    const distance = combatDistance(e, other)
    if (distance >= COMBAT_RULES.bodySeparation || distance < 0.0001) continue
    const push = (COMBAT_RULES.bodySeparation - distance) / 2
    move(e, ((e.position.x - other.position.x) / distance) * push, ((e.position.z - other.position.z) / distance) * push)
  }
}

/** Whether a point stands within a body's reach of one of its cell's doorways. */
function nearDoor(p: Vector3): boolean {
  if (!sim) return false
  const style = sim.style
  const T = style.tile
  const o = gridOrigin(style)
  const { cx, cy } = simCell(p.x, p.z)
  const reach = BODY_RADIUS + 0.3
  const edges: Array<[Side, number]> = [
    ['n', p.z - (o.z + cy * T)], ['s', o.z + (cy + 1) * T - p.z],
    ['w', p.x - (o.x + cx * T)], ['e', o.x + (cx + 1) * T - p.x]
  ]
  for (const [side, gap] of edges) if (gap <= reach && sim.doorEdges.has(`${cx},${cy},${side}`)) return true
  return false
}

// --- presentation ------------------------------------------------------------

function showNotice(message: string, seconds = 0.85) {
  state.message = message
  noticeSeconds = seconds
}

function hideDecals(e: Enemy) {
  updateDecal(e.ring, false)
  if (e.ritual) updateDecal(e.ritual, false)
}

function playMotion(e: Enemy, motion: EquipmentMotion, reset = false) {
  if (e.motion === motion && !reset) return
  e.motion = motion
  setEquipmentMotion(e.body, motion, reset)
}

function show(e: Enemy, visible: boolean) {
  if (e.visible === visible) return
  e.visible = visible
  setEquipmentVisible(e.body, visible)
}

function updateBar(e: Enemy) {
  updateEnemyHealthBar(e.healthBar, e.health, e.maxHealth,
    state.visible && e.visible && !e.dead && e.engaged && !e.returningHome)
}

/** Glide the root to the logical position between ticks; rotation goes on the body. */
function syncTransform(e: Enemy, dt?: number) {
  if (e.facing !== e.lastFacing) {
    e.lastFacing = e.facing
    Transform.getMutable(e.body).rotation = Quaternion.fromEulerDegrees(0, (e.facing * 180) / Math.PI, 0)
  }
  const previous = e.lastSynced
  e.lastSynced = { ...e.position }
  if (dt === undefined || dt <= 0 || !previous || e.glide === undefined || Vector3.distance(e.position, previous) > 1.5) {
    // Spawn, respawn, teleport home, knockback: place directly and (re)start gliding.
    if (Tween.has(e.root)) Tween.deleteFrom(e.root)
    Transform.getMutable(e.root).position = { ...e.position }
    e.glide = Vector3.Zero()
    return
  }
  // Hand the renderer a short straight glide from the logical position along the
  // path's smoothed velocity; it interpolates every frame and we replace it next
  // tick. Both ends are ours, so the renderer's read-back never feeds back in.
  const pathVelocity = Vector3.scale(Vector3.subtract(e.position, previous), 1 / dt)
  e.glide = Vector3.lerp(e.glide, pathVelocity, 1 - Math.exp(-dt * 14))
  if (Vector3.length(e.glide) < 0.01 && Vector3.length(pathVelocity) < 0.01) {
    if (Tween.has(e.root)) {
      Tween.deleteFrom(e.root)
      Transform.getMutable(e.root).position = { ...e.position }
    }
    e.glide = Vector3.Zero()
    return
  }
  Tween.setMove(e.root, { ...e.position }, Vector3.add(e.position, Vector3.scale(e.glide, 0.12)), 120, EasingFunction.EF_LINEAR)
}

/** Stop the renderer-side glide and pin the root where the logic says it is. */
function stopGlide(e: Enemy) {
  if (Tween.has(e.root)) Tween.deleteFrom(e.root)
  Transform.getMutable(e.root).position = { ...e.position }
  e.glide = undefined
  e.lastSynced = undefined
}

/** Contextual rescue guidance for the ordinary dungeon HUD. */
export function dungeonRescueHint(): string {
  if (!clientSim || clientSim.party === HUB || clientSim.party === RAID_PARTY || clientSim.party === RISING_PARTY) return ''
  if (defeated) return `Downed: ${Math.ceil(state.respawnSeconds)}s to be rescued`
  const fighters = allFighters().filter(f => partyOf(f.address) === clientSim!.party)
  const me = fighters.find(f => f.address === localAddress())
  if (!me || me.health <= 0) return ''
  const down = fighters.filter(f => f.address !== me.address && f.health <= 0)
  if (down.some(f => Math.abs(f.position.y - me.position.y) < 2 && Math.hypot(f.position.x - me.position.x, f.position.z - me.position.z) < 2.4)) return 'Stay nearby for 3 seconds to revive your ally'
  return down.length ? 'Ally down! Stand beside them to revive' : ''
}
