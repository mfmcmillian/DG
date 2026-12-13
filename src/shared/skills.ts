// Skills: the four abilities each class earns by level and fires from keys

// 1–4. Shared by the headless server, which validates and applies them, and

// the clients, which play them and show the bar.

//

// Every skill is one of four mechanics the fight already knows how to

// resolve, so a class's kit is data, not code:

//   strike — a melee blow with its own arc, reach and step-in; can hit everyone in the arc

//   zone   — a circle of ground that hurts, at the hero's feet or where they aim, once or in ticks

//   shot   — a projectile with a twist: it pierces, chains, or bursts

//   aura   — a timed buff or a heal on the hero or the party around them

//

// A skill costs stamina like a heavy and then waits out its cooldown. Level

// gates are per slot: the first skill comes in the first run, the last takes

// a few clears.



import type { WeaponMotion } from '../combatActions'

import type { HeroClass } from '../heroClasses'



export type SkillId =

  | 'crescent_slash' | 'crushing_blow' | 'blade_wave' | 'war_cry' | 'earthsplitter' | 'stand_together' | 'steel_tempest' | 'rallying_cry' | 'thunderous_strike' | 'champions_rally' | 'shattering_blade' | 'heavenbreaker'

  | 'lunge' | 'whirlwind' | 'rally' | 'iron_ward'

  | 'double_cleave' | 'battle_roar' | 'bloodrush' | 'faultbreaker' | 'crosscut' | 'warband' | 'rampage' | 'seismic_crash' | 'executioner' | 'unbroken' | 'juggernaut' | 'worldbreaker'
  | 'ground_slam' | 'cleave' | 'berserk' | 'second_wind'

  | 'quickshot' | 'deadeye' | 'scatterburst' | 'hunters_call' | 'pinning_volley' | 'trail_medicine' | 'siege_arrow' | 'sheltering_wind' | 'starfall_volley' | 'pack_rally' | 'horizon_piercer' | 'skybreaker'

  | 'piercing_shot' | 'arrow_rain' | 'explosive_arrow' | 'focus'

  | 'arcane_lance' | 'frost_nova' | 'cinder_orb' | 'spellweave' | 'meteor_strike' | 'renewal' | 'thunder_chain' | 'crystal_ward' | 'winterfall' | 'aurora' | 'star_lance' | 'cataclysm'

  | 'chain_bolt' | 'fire_circle' | 'mend' | 'arcane_shield'

  | 'gravespike' | 'raise_legion' | 'soul_siphon' | 'dread_ascension'
  | 'reaping_arc' | 'soul_lance' | 'bone_prison' | 'death_pact' | 'ossuary_path' | 'grave_shroud' | 'wailing_host' | 'soul_harvest' | 'army_of_the_damned' | 'dark_communion' | 'tombfall' | 'requiem'



export type SkillEffect =

  | {

    kind: 'strike'

    /** Half-angle of the arc that counts, degrees (180 = all around). */

    arc: number

    range: number

    /** Ground the wind-up carries the hero, metres (capped at the target's distance). */

    carry: number

    /** Damage against a heavy blow (28). */

    mult: number

    /** Every enemy in the arc, or only the nearest. */

    all: boolean

    stagger: number

    knockback: number

  }

  | {

    kind: 'zone'

    at: 'self' | 'aim'

    /** How far ahead the aimed circle lands when nothing is locked on. */

    aimRange: number

    radius: number

    mult: number
    /** Optional stronger opening impact; subsequent ticks use mult. */
    firstMult?: number
    /** Caster movement bonus during this zone. */
    movement?: number
    firstStagger?: number

    /** Blows delivered, spread over `seconds` (1 = once, on impact). */

    ticks: number

    seconds: number

    stagger: number

    knockback: number

  }

  | {

    kind: 'shot'

    variant: 'pierce' | 'chain' | 'burst' | 'single'

    /** Damage against a heavy blow (28), per body hit. */

    mult: number

    /** Chain: bodies after the first, and how far the arc jumps. Burst: the blast radius. */

    chain?: number

    reach?: number

    radius?: number

    speed: number

    range: number

  }

  | {

    kind: 'aura'

    target: 'self' | 'party'

    /** Party: allies within this many metres of the caster. */

    radius: number

    seconds: number

    /** Multipliers on damage dealt / taken while it lasts (1 = unchanged). */

    might: number

    /** Native movement multiplier; never changes cast or animation speed. */
    movement?: number

    toughness: number

    /** Health restored on cast. */

    heal: number

    /** Fraction of each recipient's max HP; heal is the minimum when present. */
    healPercent?: number
    wholeParty?: boolean
    revive?: boolean

  }

  | {

    kind: 'line'

    /** Sequential eruptions from the caster toward the aim point. */

    range: number

    spacing: number

    radius: number

    mult: number

    seconds: number

    stagger: number

    knockback: number

  }

  | {

    kind: 'summon'

    count: number

    seconds: number

    /** Each warrior's sustained damage relative to its owner. */

    damageShare: number

  }

  | {

    kind: 'drain'

    aimRange: number

    radius: number

    mult: number

    ticks: number

    seconds: number

    /** Fraction of damage returned as health, with a per-cast ceiling. */

    leech: number

    healCap: number

  }

  | {

    kind: 'transform'

    seconds: number

    scale: number

    meleeMight: number

    body: string

  }



export type SkillDef = {

  id: SkillId

  name: string

  cls: HeroClass

  /** 0..3: the key (1–4) and the order the kit unlocks in. */

  slot: number

  /** Hero level that unlocks it. */

  level: number

  blurb: string

  cooldown: number

  stamina: number

  /** The clip the body plays, at its authored speed; `contact` (clip seconds) is when the effect fires, when the clip table has none. */

  motion: WeaponMotion

  contact?: number

  /** Bar tint. */

  color: [number, number, number]

  effect: SkillEffect

}



/** The levels the four slots open at, the same for every class. */

export const SKILL_LEVELS = [2, 5, 9, 14] as const



const BLADE: [number, number, number] = [0.85, 0.88, 1]

const HEAVY: [number, number, number] = [1, 0.55, 0.3]

const BOW: [number, number, number] = [0.55, 0.9, 0.5]

const MAGIC: [number, number, number] = [0.7, 0.55, 1]

const GRAVE: [number, number, number] = [0.2, 0.88, 0.82]



export const SKILLS: Record<SkillId, SkillDef> = {
  quickshot: {"id": "quickshot", "name": "Quickshot", "cls": "bow", "slot": 0, "level": 6, "blurb": "A quick, low-cost arrow that strikes the first enemy.", "cooldown": 3, "stamina": 10, "motion": "bow_shoot", "color": [0.35, 0.9, 0.65], "effect": {"kind": "shot", "variant": "single", "mult": 0.9, "speed": 42, "range": 14}},
  deadeye: {"id": "deadeye", "name": "Hunter's Mark", "cls": "bow", "slot": 0, "level": 10, "blurb": "Send a bird to mark an enemy for 6 seconds. Your next 3 arrow hits trigger bonus dives.", "cooldown": 12, "stamina": 20, "motion": "bow_shoot", "color": [0.35, 0.9, 0.65], "effect": {"kind": "shot", "variant": "single", "mult": 0.7, "speed": 18, "range": 20}},
  scatterburst: {"id": "scatterburst", "name": "Scatterburst", "cls": "bow", "slot": 0, "level": 16, "blurb": "Fire a wide fan of five arrows. Each enemy takes damage once.", "cooldown": 8, "stamina": 24, "motion": "bow_shoot", "color": [0.35, 0.9, 0.65], "effect": {"kind": "shot", "variant": "single", "mult": 1.8, "radius": 3, "speed": 32, "range": 18}},
  hunters_call: {"id": "hunters_call", "name": "Hunter's Call", "cls": "bow", "slot": 0, "level": 20, "blurb": "Nearby allies gain 35% damage for eight seconds.", "cooldown": 16, "stamina": 18, "motion": "flourish", "color": [0.35, 0.9, 0.65], "effect": {"kind": "aura", "target": "party", "radius": 8, "seconds": 8, "might": 1.35, "toughness": 1, "heal": 0}},
  pinning_volley: {"id": "pinning_volley", "name": "Pinning Volley", "cls": "bow", "slot": 0, "level": 25, "blurb": "Three aimed volleys stagger enemies caught in the area.", "cooldown": 10, "stamina": 26, "motion": "bow_volley", "color": [0.35, 0.9, 0.65], "effect": {"kind": "zone", "at": "aim", "aimRange": 12, "radius": 3.5, "mult": 0.7, "ticks": 3, "seconds": 2, "stagger": 0.8, "knockback": 0}},
  trail_medicine: {"id": "trail_medicine", "name": "Trail Medicine", "cls": "bow", "slot": 0, "level": 30, "blurb": "Restore 25% of nearby allies max HP, with a minimum of 25 HP.", "cooldown": 20, "stamina": 20, "motion": "flourish", "color": [0.35, 0.9, 0.65], "effect": {"kind": "aura", "target": "party", "radius": 8, "seconds": 0, "might": 1, "toughness": 1, "heal": 25, "healPercent": 0.25}},
  siege_arrow: {"id": "siege_arrow", "name": "Siege Arrow", "cls": "bow", "slot": 0, "level": 35, "blurb": "A heavy arrow explodes across a wide area.", "cooldown": 9, "stamina": 28, "motion": "bow_shoot", "color": [0.35, 0.9, 0.65], "effect": {"kind": "shot", "variant": "burst", "mult": 2.6, "radius": 3.6, "speed": 30, "range": 20}},
  sheltering_wind: {"id": "sheltering_wind", "name": "Sheltering Wind", "cls": "bow", "slot": 0, "level": 40, "blurb": "Nearby allies take 35% less damage for eight seconds.", "cooldown": 18, "stamina": 20, "motion": "flourish", "color": [0.35, 0.9, 0.65], "effect": {"kind": "aura", "target": "party", "radius": 8, "seconds": 8, "might": 1, "toughness": 0.65, "heal": 0}},
  starfall_volley: {"id": "starfall_volley", "name": "Starfall Volley", "cls": "bow", "slot": 0, "level": 45, "blurb": "Five volleys bombard your chosen area over four seconds.", "cooldown": 13, "stamina": 32, "motion": "bow_volley", "color": [0.35, 0.9, 0.65], "effect": {"kind": "zone", "at": "aim", "aimRange": 14, "radius": 4.5, "mult": 0.65, "ticks": 5, "seconds": 4, "stagger": 0.25, "knockback": 0}},
  pack_rally: {"id": "pack_rally", "name": "Pack Rally", "cls": "bow", "slot": 0, "level": 50, "blurb": "Nearby allies gain 60% damage for ten seconds.", "cooldown": 20, "stamina": 26, "motion": "flourish", "color": [0.35, 0.9, 0.65], "effect": {"kind": "aura", "target": "party", "radius": 9, "seconds": 10, "might": 1.6, "toughness": 1, "heal": 0}},
  horizon_piercer: {"id": "horizon_piercer", "name": "Horizon Piercer", "cls": "bow", "slot": 0, "level": 55, "blurb": "A devastating arrow pierces every enemy along its long path.", "cooldown": 10, "stamina": 30, "motion": "bow_shoot", "color": [0.35, 0.9, 0.65], "effect": {"kind": "shot", "variant": "pierce", "mult": 3.5, "speed": 44, "range": 24}},
  skybreaker: {"id": "skybreaker", "name": "Skybreaker", "cls": "bow", "slot": 0, "level": 60, "blurb": "An opening barrage followed by eight volleys rains down on your chosen area.", "cooldown": 25, "stamina": 40, "motion": "bow_volley", "color": [0.35, 0.9, 0.65], "effect": {"kind": "zone", "at": "aim", "aimRange": 14, "radius": 6, "mult": 0.4, "firstMult": 3.5, "firstStagger": 1, "ticks": 9, "seconds": 8, "stagger": 0.25, "knockback": 0}},

  crescent_slash: {id:'crescent_slash',name:'Crescent Slash',cls:'blade',slot:0,level:6,blurb:'Send a crescent of light forward through nearby enemies.',cooldown:4,stamina:16,motion:'flourish_heavy',contact:0.7,color:[1,.72,.25],effect:{kind:'shot',variant:'pierce',mult:1.05,speed:10,range:5}},

  crushing_blow: {id:'crushing_blow',name:'Crushing Blow',cls:'blade',slot:0,level:10,blurb:'A committed single-target blow with strong stagger.',cooldown:6,stamina:24,motion:'fencing',contact:0.7,color:[1,.72,.25],effect:{kind:'strike',arc:35,range:2.4,carry:0,mult:2.1,all:false,stagger:1.5,knockback:.25}},

  blade_wave: {id:'blade_wave',name:'Blade Wave',cls:'blade',slot:0,level:16,blurb:'A spectral sword pierces a line of enemies.',cooldown:6,stamina:22,motion:'flourish',contact:0.7,color:[1,.72,.25],effect:{kind:'shot',variant:'pierce',mult:1.35,speed:22,range:12}},

  war_cry: {id:'war_cry',name:'War Cry',cls:'blade',slot:0,level:20,blurb:'Gain 35% damage for eight seconds.',cooldown:16,stamina:15,motion:'menace_enter',contact:0.7,color:[1,.72,.25],effect:{kind:'aura',target:'self',radius:0,seconds:8,might:1.35,toughness:1,heal:0}},

  earthsplitter: {id:'earthsplitter',name:'Earthsplitter',cls:'blade',slot:0,level:25,blurb:'Golden eruptions sweep forward through enemies.',cooldown:10,stamina:28,motion:'flourish_heavy',contact:0.7,color:[1,.72,.25],effect:{kind:'line',range:9,spacing:1.2,radius:1.4,mult:1.85,seconds:.8,stagger:.8,knockback:.2}},

  stand_together: {id:'stand_together',name:'Stand Together',cls:'blade',slot:0,level:30,blurb:'Nearby allies take 35% less damage for ten seconds.',cooldown:18,stamina:18,motion:'menace_enter',contact:0.7,color:[1,.72,.25],effect:{kind:'aura',target:'party',radius:8,seconds:10,might:1,toughness:.65,heal:0}},

  steel_tempest: {id:'steel_tempest',name:'Steel Tempest',cls:'blade',slot:0,level:35,blurb:'Four waves of damage in a fixed circle around your cast.',cooldown:12,stamina:32,motion:'flourish_heavy',contact:0.7,color:[1,.72,.25],effect:{kind:'zone',at:'self',aimRange:0,radius:3.2,mult:.8,ticks:4,seconds:3,stagger:.3,knockback:0}},

  rallying_cry: {id:'rallying_cry',name:'Rallying Cry',cls:'blade',slot:0,level:40,blurb:'Restore 30% of each nearby ally\'s max HP, with a minimum of 30 HP.',cooldown:20,stamina:20,motion:'menace_enter',contact:0.7,color:[1,.72,.25],effect:{kind:'aura',target:'party',radius:8,seconds:0,might:1,toughness:1,heal:30,healPercent:.3}},

  thunderous_strike: {id:'thunderous_strike',name:'Thunderous Strike',cls:'blade',slot:0,level:45,blurb:'A heavy slam drives surrounding enemies back.',cooldown:12,stamina:30,motion:'flourish_heavy',contact:0.7,color:[1,.72,.25],effect:{kind:'zone',at:'self',aimRange:0,radius:3.8,mult:3.4,ticks:1,seconds:0,stagger:1,knockback:1.2}},

  champions_rally: {id:'champions_rally',name:"Champion's Rally",cls:'blade',slot:0,level:50,blurb:'Nearby allies gain 60% damage for ten seconds.',cooldown:20,stamina:25,motion:'menace_enter',contact:0.7,color:[1,.72,.25],effect:{kind:'aura',target:'party',radius:9,seconds:10,might:1.6,toughness:1,heal:0}},

  shattering_blade: {id:'shattering_blade',name:'Shattering Blade',cls:'blade',slot:0,level:55,blurb:'Launch a powerful blade that explodes on impact, hitting nearby enemies.',cooldown:10,stamina:30,motion:'flourish',contact:0.7,color:[1,.72,.25],effect:{kind:'shot',variant:'burst',radius:3.5,mult:3,speed:20,range:14}},

  heavenbreaker: {id:'heavenbreaker',name:'Heavenbreaker',cls:'blade',slot:0,level:60,blurb:'Summon a sword that strikes nearby enemies with lightning for 8 seconds.',cooldown:25,stamina:40,motion:'flourish_heavy',contact:0.7,color:[1,.72,.25],effect:{kind:'zone',at:'aim',aimRange:10,radius:7.5,mult:.3,firstMult:4.5,firstStagger:1.5,ticks:9,seconds:8,stagger:.3,knockback:0}},

  // --- Blade: the Vanguard --------------------------------------------------------

  lunge: {

    id: 'lunge', name: 'Lunge', cls: 'blade', slot: 0, level: SKILL_LEVELS[0],

    blurb: 'A fencer\'s thrust that covers three metres and breaks a guard.',

    cooldown: 6, stamina: 15, motion: 'fencing', contact: 0.42, color: BLADE,

    effect: { kind: 'strike', arc: 30, range: 2.3, carry: 3, mult: 1.25, all: false, stagger: 1, knockback: 0.4 }

  },

  whirlwind: {

    id: 'whirlwind', name: 'Whirlwind', cls: 'blade', slot: 1, level: SKILL_LEVELS[1],

    blurb: 'One turning cut that reaches everyone around you.',

    cooldown: 10, stamina: 25, motion: 'flourish_heavy', contact: 0.98, color: BLADE,

    effect: { kind: 'strike', arc: 180, range: 2.7, carry: 0, mult: 1.1, all: true, stagger: 1, knockback: 0.5 }

  },

  rally: {

    id: 'rally', name: 'Rally', cls: 'blade', slot: 3, level: SKILL_LEVELS[3],

    blurb: 'A cry that puts a fifth more weight behind every ally\'s blows for eight seconds.',

    cooldown: 20, stamina: 10, motion: 'menace_enter', contact: 0.6, color: BLADE,

    effect: { kind: 'aura', target: 'party', radius: 9, seconds: 8, might: 1.2, toughness: 1, heal: 0 }

  },

  iron_ward: {

    id: 'iron_ward', name: 'Iron Ward', cls: 'blade', slot: 2, level: SKILL_LEVELS[2],

    blurb: 'Set your feet: blows take two fifths less out of you for six seconds.',

    cooldown: 18, stamina: 15, motion: 'flourish', contact: 0.7, color: BLADE,

    effect: { kind: 'aura', target: 'self', radius: 0, seconds: 6, might: 1, toughness: 0.6, heal: 0 }

  },



  // --- Heavy: the Berserker ---------------------------------------------------------

  cleave: {"id": "cleave", "name": "Cleave", "cls": "heavy", "slot": 0, "level": 1, "color": [1, 0.22, 0.06], "contact": 0.72, "blurb": "Cut through enemies in front of you.", "cooldown": 7, "stamina": 16, "motion": "heavy_combo_a", "effect": {"kind": "strike", "arc": 65, "range": 2.9, "carry": 0, "mult": 1.4, "all": true, "stagger": 0.65, "knockback": 0.1}},
  second_wind: {"id": "second_wind", "name": "Second Wind", "cls": "heavy", "slot": 1, "level": 3, "color": [1, 0.22, 0.06], "contact": 0.72, "blurb": "Restore 10% maximum HP to nearby allies and grant 10% damage for 8 seconds.", "cooldown": 24, "stamina": 15, "motion": "menace_enter", "effect": {"kind": "aura", "target": "party", "radius": 10, "seconds": 8, "might": 1.1, "toughness": 1, "heal": 15, "healPercent": 0.1}},
  berserk: {"id": "berserk", "name": "Berserk", "cls": "heavy", "slot": 2, "level": 5, "color": [1, 0.22, 0.06], "contact": 0.72, "blurb": "Gain 20% damage and 25% movement speed for 8 seconds.", "cooldown": 20, "stamina": 15, "motion": "menace_enter", "effect": {"kind": "aura", "target": "self", "radius": 0, "seconds": 8, "might": 1.2, "toughness": 1, "heal": 0, "movement": 1.25}},
  ground_slam: {"id": "ground_slam", "name": "Ground Slam", "cls": "heavy", "slot": 3, "level": 8, "color": [1, 0.22, 0.06], "contact": 0.72, "blurb": "Smash the ground, striking every nearby enemy.", "cooldown": 14, "stamina": 25, "motion": "heavy_combo_c", "effect": {"kind": "zone", "at": "self", "aimRange": 0, "radius": 3.2, "mult": 2.3, "ticks": 1, "seconds": 0, "stagger": 1, "knockback": 0.25}},
  double_cleave: {"id": "double_cleave", "name": "Rending Cleave", "cls": "heavy", "slot": 0, "level": 12, "color": [1, 0.22, 0.06], "contact": 0.72, "blurb": "A wider, heavier cleave tears through nearby enemies.", "cooldown": 7, "stamina": 19, "motion": "heavy_combo_a", "effect": {"kind": "strike", "arc": 75, "range": 3.2, "carry": 0, "mult": 2, "all": true, "stagger": 0.8, "knockback": 0.1}},
  battle_roar: {"id": "battle_roar", "name": "Battle Roar", "cls": "heavy", "slot": 1, "level": 16, "color": [1, 0.22, 0.06], "contact": 0.72, "blurb": "Restore 15% maximum HP to nearby allies and grant 20% damage for 8 seconds.", "cooldown": 24, "stamina": 18, "motion": "menace_enter", "effect": {"kind": "aura", "target": "party", "radius": 10, "seconds": 8, "might": 1.2, "toughness": 1, "heal": 20, "healPercent": 0.15}},
  bloodrush: {"id": "bloodrush", "name": "Bloodrush", "cls": "heavy", "slot": 2, "level": 20, "color": [1, 0.22, 0.06], "contact": 0.72, "blurb": "Gain 30% damage and 50% movement speed for 8 seconds.", "cooldown": 20, "stamina": 18, "motion": "menace_enter", "effect": {"kind": "aura", "target": "self", "radius": 0, "seconds": 8, "might": 1.3, "toughness": 1, "heal": 0, "movement": 1.5}},
  faultbreaker: {"id": "faultbreaker", "name": "Faultbreaker", "cls": "heavy", "slot": 3, "level": 24, "color": [1, 0.22, 0.06], "contact": 0.72, "blurb": "Drive your weapon down and send a shockwave through nearby enemies.", "cooldown": 17, "stamina": 30, "motion": "heavy_combo_c", "effect": {"kind": "zone", "at": "self", "aimRange": 0, "radius": 4, "mult": 3.5, "ticks": 1, "seconds": 0, "stagger": 1.2, "knockback": 0.25}},
  crosscut: {"id": "crosscut", "name": "Crosscut", "cls": "heavy", "slot": 0, "level": 28, "color": [1, 0.22, 0.06], "contact": 0.72, "blurb": "Cross your weapon through a broad arc of enemies.", "cooldown": 8, "stamina": 22, "motion": "heavy_combo_a", "effect": {"kind": "strike", "arc": 85, "range": 3.5, "carry": 0, "mult": 2.7, "all": true, "stagger": 0.95, "knockback": 0.1}},
  warband: {"id": "warband", "name": "Warband", "cls": "heavy", "slot": 1, "level": 32, "color": [1, 0.22, 0.06], "contact": 0.72, "blurb": "Restore 20% maximum HP to nearby allies and grant 30% damage for 8 seconds.", "cooldown": 24, "stamina": 21, "motion": "menace_enter", "effect": {"kind": "aura", "target": "party", "radius": 10, "seconds": 8, "might": 1.3, "toughness": 1, "heal": 25, "healPercent": 0.2}},
  rampage: {"id": "rampage", "name": "Rampage", "cls": "heavy", "slot": 2, "level": 36, "color": [1, 0.22, 0.06], "contact": 0.72, "blurb": "Gain 40% damage and 75% movement speed for 8 seconds.", "cooldown": 20, "stamina": 21, "motion": "menace_enter", "effect": {"kind": "aura", "target": "self", "radius": 0, "seconds": 8, "might": 1.4, "toughness": 1, "heal": 0, "movement": 1.75}},
  seismic_crash: {"id": "seismic_crash", "name": "Seismic Crash", "cls": "heavy", "slot": 3, "level": 40, "color": [1, 0.22, 0.06], "contact": 0.72, "blurb": "Crush a wide area with a massive ground impact.", "cooldown": 20, "stamina": 35, "motion": "heavy_combo_c", "effect": {"kind": "zone", "at": "self", "aimRange": 0, "radius": 4.8, "mult": 5, "ticks": 1, "seconds": 0, "stagger": 1.4, "knockback": 0.25}},
  executioner: {"id": "executioner", "name": "Executioner", "cls": "heavy", "slot": 0, "level": 45, "color": [1, 0.22, 0.06], "contact": 0.72, "blurb": "Deliver a devastating execution strike through the entire group.", "cooldown": 8, "stamina": 25, "motion": "heavy_combo_a", "effect": {"kind": "strike", "arc": 95, "range": 3.8, "carry": 0, "mult": 3.5, "all": true, "stagger": 1.1, "knockback": 0.1}},
  unbroken: {"id": "unbroken", "name": "Unbroken", "cls": "heavy", "slot": 1, "level": 50, "color": [1, 0.22, 0.06], "contact": 0.72, "blurb": "Restore 30% maximum HP to nearby allies and grant 45% damage for 8 seconds.", "cooldown": 24, "stamina": 24, "motion": "menace_enter", "effect": {"kind": "aura", "target": "party", "radius": 10, "seconds": 8, "might": 1.45, "toughness": 1, "heal": 30, "healPercent": 0.3}},
  juggernaut: {"id": "juggernaut", "name": "Juggernaut", "cls": "heavy", "slot": 2, "level": 55, "color": [1, 0.22, 0.06], "contact": 0.72, "blurb": "Gain 50% damage and 100% movement speed for 8 seconds.", "cooldown": 20, "stamina": 24, "motion": "menace_enter", "effect": {"kind": "aura", "target": "self", "radius": 0, "seconds": 8, "might": 1.5, "toughness": 1, "heal": 0, "movement": 2}},
  worldbreaker: {"id": "worldbreaker", "name": "Worldbreaker", "cls": "heavy", "slot": 3, "level": 60, "color": [1, 0.22, 0.06], "contact": 0.72, "blurb": "Bring down a colossal axe, unleashing your strongest shockwave.", "cooldown": 24, "stamina": 40, "motion": "heavy_combo_c", "effect": {"kind": "zone", "at": "self", "aimRange": 0, "radius": 5.6, "mult": 7, "ticks": 1, "seconds": 0, "stagger": 1.6, "knockback": 0.25}},

  // --- Bow: the Scout -------------------------------------------------------------------

  piercing_shot: {

    id: 'piercing_shot', name: 'Piercing Shot', cls: 'bow', slot: 0, level: SKILL_LEVELS[0],

    blurb: 'An arrow that goes through every body in its line.',

    cooldown: 7, stamina: 15, motion: 'bow_shoot', color: BOW,

    effect: { kind: 'shot', variant: 'pierce', mult: 1.3, speed: 36, range: 18 }

  },

  arrow_rain: {

    id: 'arrow_rain', name: 'Arrow Rain', cls: 'bow', slot: 1, level: SKILL_LEVELS[1],

    blurb: 'Three volleys fall on the ground you aim at over two seconds.',

    cooldown: 12, stamina: 25, motion: 'bow_volley', color: BOW,

    effect: { kind: 'zone', at: 'aim', aimRange: 7, radius: 3, mult: 0.6, ticks: 3, seconds: 2, stagger: 0.5, knockback: 0.15 }

  },

  explosive_arrow: {

    id: 'explosive_arrow', name: 'Explosive Arrow', cls: 'bow', slot: 2, level: SKILL_LEVELS[2],

    blurb: 'An arrow that bursts where it lands, two metres around.',

    cooldown: 10, stamina: 20, motion: 'bow_shoot', color: BOW,

    effect: { kind: 'shot', variant: 'burst', mult: 1.7, radius: 2.2, speed: 30, range: 16 }

  },

  focus: {

    id: 'focus', name: 'Focus', cls: 'bow', slot: 3, level: SKILL_LEVELS[3],

    blurb: 'Breathe: for six seconds every arrow carries two fifths more.',

    cooldown: 20, stamina: 10, motion: 'menace_enter', contact: 0.6, color: BOW,

    effect: { kind: 'aura', target: 'self', radius: 0, seconds: 6, might: 1.4, toughness: 1, heal: 0 }

  },



  // --- Magic: the Striker --------------------------------------------------------------

  arcane_lance: {"id": "arcane_lance", "name": "Arcane Lance", "cls": "magic", "slot": 0, "level": 12, "blurb": "A piercing lance strikes every enemy along its path.", "cooldown": 6, "stamina": 14, "motion": "cast_bolt", "color": [0.7, 0.35, 1], "effect": {"kind": "shot", "variant": "pierce", "mult": 1.65, "speed": 24, "range": 16}},
  frost_nova: {"id": "frost_nova", "name": "Winterfall", "cls": "magic", "slot": 0, "level": 40, "blurb": "Rain ice on your chosen area: six damaging pulses over five seconds.", "cooldown": 18, "stamina": 30, "motion": "cast_nova", "color": [0.35, 0.85, 1], "effect": {"kind": "zone", "at": "aim", "aimRange": 12, "radius": 4.2, "mult": 0.85, "ticks": 6, "seconds": 5, "stagger": 0.5, "knockback": 0}},
  cinder_orb: {"id": "cinder_orb", "name": "Ember Rush", "cls": "magic", "slot": 0, "level": 36, "blurb": "Gain 35% damage and 50% movement speed for seven seconds.", "cooldown": 18, "stamina": 25, "motion": "cast_nova", "color": [1, 0.35, 0.08], "effect": {"kind": "aura", "target": "self", "radius": 0, "seconds": 7, "might": 1.35, "toughness": 1, "heal": 0, "movement": 1.5}},
  spellweave: {"id": "spellweave", "name": "Spellweave", "cls": "magic", "slot": 0, "level": 20, "blurb": "Gain 20% damage and 25% movement speed for six seconds.", "cooldown": 16, "stamina": 20, "motion": "cast_nova", "color": [0.8, 0.5, 1], "effect": {"kind": "aura", "target": "self", "radius": 0, "seconds": 6, "might": 1.2, "toughness": 1, "heal": 0, "movement": 1.25}},
  meteor_strike: {"id": "meteor_strike", "name": "Meteor Strike", "cls": "magic", "slot": 0, "level": 24, "blurb": "Call a meteor onto your chosen area for one powerful impact.", "cooldown": 13, "stamina": 28, "motion": "cast_nova", "color": [1, 0.5, 0.12], "effect": {"kind": "zone", "at": "aim", "aimRange": 12, "radius": 3.6, "mult": 3.5, "ticks": 1, "seconds": 0, "stagger": 0.5, "knockback": 0}},
  renewal: {"id": "renewal", "name": "Renewal", "cls": "magic", "slot": 0, "level": 16, "blurb": "Restore 25% of maximum health to you and nearby allies.", "cooldown": 18, "stamina": 18, "motion": "cast_nova", "color": [0.3, 1, 0.65], "effect": {"kind": "aura", "target": "party", "radius": 10, "seconds": 0, "might": 1, "toughness": 1, "heal": 30, "healPercent": 0.25}},
  thunder_chain: {"id": "thunder_chain", "name": "Thunder Chain", "cls": "magic", "slot": 0, "level": 28, "blurb": "A stronger bolt leaps through up to seven clustered enemies.", "cooldown": 11, "stamina": 26, "motion": "cast_bolt", "color": [0.4, 0.65, 1], "effect": {"kind": "shot", "variant": "chain", "mult": 2.4, "speed": 24, "range": 16, "chain": 6, "reach": 5}},
  crystal_ward: {"id": "crystal_ward", "name": "Crystal Sanctuary", "cls": "magic", "slot": 0, "level": 50, "blurb": "Revive downed party members across the map. Heal living allies for 50% max HP and protect the party for five seconds.", "cooldown": 28, "stamina": 32, "motion": "cast_nova", "color": [0.7, 0.4, 1], "effect": {"kind": "aura", "target": "party", "radius": 10, "seconds": 5, "might": 1, "toughness": 0.8, "heal": 45, "healPercent": 0.5, "wholeParty": true, "revive": true}},
  winterfall: {"id": "winterfall", "name": "Storm Rush", "cls": "magic", "slot": 0, "level": 55, "blurb": "Gain 50% damage and 75% movement speed for eight seconds.", "cooldown": 20, "stamina": 30, "motion": "cast_nova", "color": [0.55, 0.9, 1], "effect": {"kind": "aura", "target": "self", "radius": 0, "seconds": 8, "might": 1.5, "toughness": 1, "heal": 0, "movement": 1.75}},
  aurora: {"id": "aurora", "name": "Aurora", "cls": "magic", "slot": 0, "level": 32, "blurb": "Restore 35% of maximum health to you and nearby allies.", "cooldown": 20, "stamina": 25, "motion": "cast_nova", "color": [1, 0.85, 0.4], "effect": {"kind": "aura", "target": "party", "radius": 10, "seconds": 0, "might": 1, "toughness": 1, "heal": 35, "healPercent": 0.35}},
  star_lance: {"id": "star_lance", "name": "Star Lance", "cls": "magic", "slot": 0, "level": 45, "blurb": "A radiant spear pierces a line of enemies with devastating force.", "cooldown": 13, "stamina": 30, "motion": "cast_bolt", "color": [0.95, 0.6, 1], "effect": {"kind": "shot", "variant": "pierce", "mult": 4.2, "speed": 24, "range": 16}},
  cataclysm: {"id": "cataclysm", "name": "Cataclysm", "cls": "magic", "slot": 0, "level": 60, "blurb": "Unleash a celestial storm: a massive impact followed by eight pulses. Gain 100% movement speed for eight seconds.", "cooldown": 28, "stamina": 42, "motion": "cast_nova", "color": [0.8, 0.85, 1], "effect": {"kind": "zone", "at": "aim", "aimRange": 12, "radius": 6, "mult": 0.5, "ticks": 9, "seconds": 8, "stagger": 0.5, "knockback": 0, "firstMult": 4, "movement": 2}},

  chain_bolt: {

    id: 'chain_bolt', name: 'Chain Bolt', cls: 'magic', slot: 0, level: 1,

    blurb: 'A bolt that leaps to three more enemies near the first.',

    cooldown: 7, stamina: 15, motion: 'cast_bolt', color: MAGIC,

    effect: { kind: 'shot', variant: 'chain', mult: 1, chain: 3, reach: 4.5, speed: 22, range: 14 }

  },

  fire_circle: {

    id: 'fire_circle', name: 'Fire Circle', cls: 'magic', slot: 3, level: 8,

    blurb: 'Burning ground where you aim: four bites of flame over four seconds.',

    cooldown: 14, stamina: 25, motion: 'cast_nova', color: MAGIC,

    effect: { kind: 'zone', at: 'aim', aimRange: 7, radius: 2.8, mult: 0.55, ticks: 4, seconds: 4, stagger: 0.4, knockback: 0.1 }

  },

  mend: {

    id: 'mend', name: 'Mend', cls: 'magic', slot: 1, level: 3,

    blurb: 'Restore 15% of maximum health to nearby allies, minimum 20 HP, yourself included.',

    cooldown: 20, stamina: 15, motion: 'flourish', contact: 0.7, color: MAGIC,

    effect: { kind: 'aura', target: 'party', radius: 9, seconds: 0, might: 1, toughness: 1, heal: 20, healPercent: 0.15 }

  },

  arcane_shield: {

    id: 'arcane_shield', name: 'Arcane Surge', cls: 'magic', slot: 2, level: 5,

    blurb: 'Gain 25% damage and 15% movement speed for eight seconds.',

    cooldown: 18, stamina: 15, motion: 'cast_nova', color: MAGIC,

    effect: { kind: 'aura', target: 'self', radius: 0, seconds: 8, might: 1.25, toughness: 1, heal: 0, movement: 1.15 }

  },



  reaping_arc: {id:'reaping_arc',name:'Reaping Arc',cls:'grave',slot:0,level:6,blurb:'Sweep the scythe in a wide spectral arc through every enemy in front of you.',cooldown:5,stamina:16,motion:'heavy_combo_a',contact:0.72,color:GRAVE,effect:{kind:'strike',arc:100,range:3.3,carry:0,mult:1.2,all:true,stagger:.7,knockback:.15}},
  soul_lance: {id:'soul_lance',name:'Soul Lance',cls:'grave',slot:0,level:10,blurb:'Hurl a screaming skull that passes through every enemy in its path.',cooldown:6,stamina:18,motion:'cast_nova',contact:0.75,color:GRAVE,effect:{kind:'shot',variant:'pierce',mult:1.5,speed:20,range:15}},
  bone_prison: {id:'bone_prison',name:'Bone Prison',cls:'grave',slot:0,level:16,blurb:'A cage of bone closes on the ground you aim at, staggering everything inside three times.',cooldown:10,stamina:24,motion:'cast_nova',contact:0.75,color:GRAVE,effect:{kind:'zone',at:'aim',aimRange:10,radius:3,mult:.75,ticks:3,seconds:2,stagger:1.1,knockback:0}},
  death_pact: {id:'death_pact',name:'Death Pact',cls:'grave',slot:0,level:20,blurb:'Gain 35% damage for eight seconds.',cooldown:16,stamina:15,motion:'menace_enter',contact:0.6,color:GRAVE,effect:{kind:'aura',target:'self',radius:0,seconds:8,might:1.35,toughness:1,heal:0}},
  ossuary_path: {id:'ossuary_path',name:'Ossuary Path',cls:'grave',slot:0,level:25,blurb:'A long row of towering bone tears forward through every enemy in its way.',cooldown:10,stamina:28,motion:'cast_nova',contact:0.75,color:GRAVE,effect:{kind:'line',range:11,spacing:1.2,radius:1.4,mult:1.9,seconds:.8,stagger:.9,knockback:.2}},
  grave_shroud: {id:'grave_shroud',name:'Shroud of the Dead',cls:'grave',slot:0,level:30,blurb:'Nearby allies take 35% less damage for ten seconds.',cooldown:18,stamina:18,motion:'menace_enter',contact:0.6,color:GRAVE,effect:{kind:'aura',target:'party',radius:8,seconds:10,might:1,toughness:.65,heal:0}},
  wailing_host: {id:'wailing_host',name:'Wailing Host',cls:'grave',slot:0,level:35,blurb:'A wailing skull leaps through up to six clustered enemies.',cooldown:11,stamina:26,motion:'cast_nova',contact:0.75,color:GRAVE,effect:{kind:'shot',variant:'chain',mult:2.3,chain:5,reach:5,speed:20,range:15}},
  soul_harvest: {id:'soul_harvest',name:'Soul Harvest',cls:'grave',slot:0,level:40,blurb:'Reap a wide circle five times over four seconds, healing for a third of the damage dealt.',cooldown:16,stamina:26,motion:'cast_nova',contact:0.8,color:GRAVE,effect:{kind:'drain',aimRange:10,radius:4,mult:.75,ticks:5,seconds:4,leech:.35,healCap:90}},
  army_of_the_damned: {id:'army_of_the_damned',name:'Army of the Damned',cls:'grave',slot:0,level:45,blurb:'Five spectral warriors rise and fight beside you for twenty-four seconds.',cooldown:30,stamina:30,motion:'menace_enter',contact:0.6,color:GRAVE,effect:{kind:'summon',count:5,seconds:24,damageShare:.2}},
  dark_communion: {id:'dark_communion',name:'Dark Communion',cls:'grave',slot:0,level:50,blurb:'Nearby allies gain 60% damage for ten seconds.',cooldown:20,stamina:25,motion:'menace_enter',contact:0.6,color:GRAVE,effect:{kind:'aura',target:'party',radius:9,seconds:10,might:1.6,toughness:1,heal:0}},
  tombfall: {id:'tombfall',name:'Tombfall',cls:'grave',slot:0,level:55,blurb:'Drop a colossal tombstone on your chosen area for one crushing impact.',cooldown:13,stamina:32,motion:'cast_nova',contact:0.75,color:GRAVE,effect:{kind:'zone',at:'aim',aimRange:12,radius:4,mult:4.6,ticks:1,seconds:0,stagger:1.4,knockback:.3}},
  requiem: {id:'requiem',name:'Requiem',cls:'grave',slot:0,level:60,blurb:'Open a graveyard on your chosen area: a massive impact, then eight tolls of the dead over eight seconds.',cooldown:26,stamina:40,motion:'cast_nova',contact:0.75,color:GRAVE,effect:{kind:'zone',at:'aim',aimRange:12,radius:6.5,mult:.4,firstMult:4.2,firstStagger:1.5,ticks:9,seconds:8,stagger:.3,knockback:0}},

  // --- Grave: the Gravecaller ----------------------------------------------------------

  gravespike: {

    id: 'gravespike', name: 'Gravespike', cls: 'grave', slot: 0, level: SKILL_LEVELS[0],

    blurb: 'A line of bone erupts toward your aim, striking every enemy caught along it.',

    cooldown: 8, stamina: 18, motion: 'cast_nova', contact: 0.75, color: GRAVE,

    effect: { kind: 'line', range: 8, spacing: 1.15, radius: 0.85, mult: 0.95, seconds: 0.7, stagger: 0.75, knockback: 0.15 }

  },

  raise_legion: {

    id: 'raise_legion', name: 'Raise Legion', cls: 'grave', slot: 1, level: SKILL_LEVELS[1],

    blurb: 'Three spectral warriors crawl from the earth and fight beside you for twenty seconds.',

    cooldown: 24, stamina: 25, motion: 'menace_enter', contact: 0.6, color: GRAVE,

    effect: { kind: 'summon', count: 3, seconds: 20, damageShare: 0.2 }

  },

  soul_siphon: {

    id: 'soul_siphon', name: 'Soul Siphon', cls: 'grave', slot: 2, level: SKILL_LEVELS[2],

    blurb: 'Drain the ground you aim at, reclaiming some of the life torn from every enemy within.',

    cooldown: 16, stamina: 22, motion: 'cast_nova', contact: 0.8, color: GRAVE,

    effect: { kind: 'drain', aimRange: 7, radius: 2.8, mult: 0.45, ticks: 4, seconds: 4, leech: 0.3, healCap: 30 }

  },

  dread_ascension: {

    id: 'dread_ascension', name: 'Dread Ascension', cls: 'grave', slot: 3, level: SKILL_LEVELS[3],

    blurb: 'Take the Demon\'s shape for thirty seconds: scythe arts give way to a devastating halberd combo and ground slam.',

    cooldown: 45, stamina: 10, motion: 'menace_enter', contact: 0.6, color: GRAVE,

    effect: { kind: 'transform', seconds: 30, scale: 1.6, meleeMight: 2, body: 'dk-demon' }

  }

}



export const NEW_BERSERKER_IDS: string[] = ["double_cleave", "battle_roar", "bloodrush", "faultbreaker", "crosscut", "warband", "rampage", "seismic_crash", "executioner", "unbroken", "juggernaut", "worldbreaker"]

export const NEW_STRIKER_IDS: string[] = ["arcane_lance", "frost_nova", "cinder_orb", "spellweave", "meteor_strike", "renewal", "thunder_chain", "crystal_ward", "winterfall", "aurora", "star_lance", "cataclysm"]

export const NEW_SCOUT_IDS: string[] = ["quickshot", "deadeye", "scatterburst", "hunters_call", "pinning_volley", "trail_medicine", "siege_arrow", "sheltering_wind", "starfall_volley", "pack_rally", "horizon_piercer", "skybreaker"]

export const NEW_VANGUARD_IDS: string[] = ['crescent_slash','crushing_blow','blade_wave','war_cry','earthsplitter','stand_together','steel_tempest','rallying_cry','thunderous_strike','champions_rally','shattering_blade','heavenbreaker']

export const NEW_GRAVECALLER_IDS: string[] = ['reaping_arc', 'soul_lance', 'bone_prison', 'death_pact', 'ossuary_path', 'grave_shroud', 'wailing_host', 'soul_harvest', 'army_of_the_damned', 'dark_communion', 'tombfall', 'requiem']

export function skillLibrary(cls: HeroClass) { return Object.values(SKILLS).filter(d=>d.cls===cls).sort((a,b)=>a.level-b.level) }

const BY_CLASS: Record<HeroClass, SkillDef[]> = { blade: [], heavy: [], bow: [], magic: [], grave: [] }

for (const def of Object.values(SKILLS)) BY_CLASS[def.cls].push(def)

for (const kit of Object.values(BY_CLASS)) kit.sort((a, b) => a.slot - b.slot)



/** A class's four skills, in slot order. */

export function skillsFor(cls: HeroClass): SkillDef[] {

  return BY_CLASS[cls].filter(def => !NEW_BERSERKER_IDS.includes(def.id) && !NEW_VANGUARD_IDS.includes(def.id) && !NEW_SCOUT_IDS.includes(def.id) && !NEW_STRIKER_IDS.includes(def.id) && !NEW_GRAVECALLER_IDS.includes(def.id))

}



export function skillById(id: string): SkillDef | undefined {

  return (SKILLS as Record<string, SkillDef>)[id]

}



/** The skill of `cls` in `slot` if `level` has reached it. */

export function skillInSlot(cls: HeroClass, slot: number, level: number): SkillDef | undefined {

  const def = skillsFor(cls)[slot]

  return def && level >= def.level ? def : undefined

}



/** Skills a climb from `from` to `to` opened, for the level-up notice. */

export function skillsUnlockedBetween(cls: HeroClass, from: number, to: number): SkillDef[] {

  return BY_CLASS[cls].filter((def) => def.level > from && def.level <= to)

}


export const HUNTER_MARK = { seconds: 6, charges: 3, diveMult: .55 } as const
