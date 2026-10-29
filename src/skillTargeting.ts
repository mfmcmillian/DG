import { SkillDef } from './shared/skills'
export let targeting: {def:SkillDef;slot:number;since:number;keyboard:boolean}|undefined
let confirmed:{skill:string;x?:number;z?:number}|undefined
let keyboard=true
export function setTargetInputKeyboard(value:boolean){keyboard=value}
export function needsGroundTarget(def:SkillDef){return (def.effect.kind==='zone'&&def.effect.at==='aim')||def.effect.kind==='drain'}
export function armGroundTarget(def:SkillDef,slot:number){if(targeting?.slot===slot){confirmed={skill:def.id};targeting=undefined;return true}targeting={def,slot,since:Date.now(),keyboard};confirmed=undefined;return false}
export function cancelGroundTarget(){targeting=undefined;confirmed=undefined}
export function confirmGroundTarget(x:number,z:number){if(!targeting)return;confirmed={skill:targeting.def.id,x,z};const slot=targeting.slot;targeting=undefined;return slot}
export function hasGroundTarget(id:string){return confirmed?.skill===id}
export function consumeGroundTarget(id:string){if(confirmed?.skill!==id)return;const at=confirmed;confirmed=undefined;return at.x!==undefined&&at.z!==undefined?{x:at.x,z:at.z}:undefined}
