import { engine } from '@dcl/sdk/ecs'
import { Storage } from '@dcl/sdk/server'
import { AUTH_SERVER_PEER_ID } from '@dcl/sdk/network/message-bus-sync'
import { onNet, sendNet, isSolo } from './net'
import { heroCharacters, isHeadless, localAddress } from './multiplayer'
import { heroClassOf } from './heroClasses'
import { heroLevel } from './heroXp'
import { isPreview } from './devAccess'
import { HUB, partyOf } from './partyLookup'
import { skillById, skillsFor, SkillDef, SKILL_LEVELS } from './shared/skills'
const cache=new Map<string,string[]>(), pending=new Set<string>(), requested=new Map<string,number>(),errors=new Map<string,string>()
const queues=new Map<string,Promise<unknown>>()
let initialized=false
export function requiredSkillLevel(def:SkillDef){return isPreview()&&(def.cls==='blade'||def.cls==='bow'||def.cls==='magic'||def.cls==='heavy'||def.cls==='grave')?1:def.level}
export function requiredSlotLevel(slot:number,cid?:string){return (isPreview()||cid==='striker'||cid==='brute')?1:(SKILL_LEVELS[slot]??Infinity)}
function defaults(cid:string){return skillsFor(heroClassOf(cid).id).map(d=>d.id)}
function key(id:string,cid:string){return id.toLowerCase()+':'+cid}
export function equippedSkills(cid:string,id=localAddress()):SkillDef[]{return (cache.get(key(id,cid))??defaults(cid)).map((s,slot)=>({...skillById(s)!,slot})).filter(d=>!!d.id)}
export function loadoutError(cid:string){return errors.get(cid)??''}
export function loadoutBusy(cid:string){return pending.has(cid)}
export function requestSkillLoadout(cid:string){
 if(!localAddress()||(cache.has(key(localAddress(),cid))&&!errors.get(cid))||pending.has(cid)||Date.now()-(requested.get(cid)??0)<10000)return
 pending.add(cid);requested.set(cid,Date.now());sendNet('skillLoadoutRequest',{cid})
}
export function equipSkillInSlot(cid:string,skill:string,slot:number){
 if(pending.has(cid)||slot<0||slot>3||heroLevel(localAddress(),cid)<requiredSlotLevel(slot,cid))return
 const ids=equippedSkills(cid).map(d=>d.id),other=ids.indexOf(skill as any)
 if(other>=0)ids[other]=ids[slot]
 ids[slot]=skill as any
 pending.add(cid);requested.set(cid,Date.now());errors.delete(cid);sendNet('skillLoadoutSet',{cid,skills:ids})
}
export function serverSkillEquipped(id:string,cid:string,skill:string){const slot=(cache.get(key(id,cid))??defaults(cid)).indexOf(skill);return slot>=0&&heroLevel(id,cid)>=requiredSlotLevel(slot,cid)}
export function initializeSkillLoadouts(){
 if(initialized)return;initialized=true;isPreview()
 const reply=(id:string,cid:string,error='')=>sendNet('skillLoadoutState',{cid,skills:cache.get(key(id,cid))??defaults(cid),error},{to:[id]})
 const run=(id:string,fn:()=>Promise<void>)=>{const job=(queues.get(id)??Promise.resolve()).catch(()=>{}).then(fn);queues.set(id,job);void job.catch(()=>{}).finally(()=>{if(queues.get(id)===job)queues.delete(id)})}
 const valid=(cid:string)=>(cid==='vanguard'||cid==='scout'||cid==='striker'||cid==='brute'||cid==='gravecaller')
 const load=async(id:string,cid:string)=>{const k=key(id,cid);if(cache.has(k))return
 const raw=isSolo()?null:await Storage.player.get<string[]>(id,'skills-v1-'+cid)
 const ids=Array.isArray(raw)&&raw.length===4&&new Set(raw).size===4&&raw.every(s=>skillById(s)?.cls===heroClassOf(cid).id)?raw:defaults(cid)
 cache.set(k,ids)
 }
 onNet('skillLoadoutRequest',(msg,ctx)=>{if((!isHeadless()&&!isSolo())||!ctx||!valid(msg.cid))return
 run(ctx.from,async()=>{try{await load(ctx.from,msg.cid);reply(ctx.from,msg.cid)}catch{reply(ctx.from,msg.cid,'Could not load skills. Retry.')}})
 })
 onNet('skillLoadoutSet',(msg,ctx)=>{if((!isHeadless()&&!isSolo())||!ctx||!valid(msg.cid))return
 run(ctx.from,async()=>{try{
 await load(ctx.from,msg.cid)
 if(partyOf(ctx.from)!==HUB)throw Error('Change skills in the hall.')
 const level=heroLevel(ctx.from,msg.cid)
 if(msg.skills.length!==4||new Set(msg.skills).size!==4||msg.skills.some((s,slot)=>{const d=skillById(s),previous=(cache.get(key(ctx.from,msg.cid))??defaults(msg.cid))[slot];return !d||d.cls!==heroClassOf(msg.cid).id||(s!==previous&&(requiredSlotLevel(slot,msg.cid)>level||requiredSkillLevel(d)>level))}))throw Error('A selected skill is locked.')
 if(!isSolo())await Storage.player.set(ctx.from,'skills-v1-'+msg.cid,msg.skills)
 cache.set(key(ctx.from,msg.cid),[...msg.skills]);reply(ctx.from,msg.cid)
 }catch(e){reply(ctx.from,msg.cid,e instanceof Error?e.message:'Could not save skills.')}})
 })
 onNet('skillLoadoutState',(msg,ctx)=>{if(isHeadless()||(ctx&&ctx.from!==AUTH_SERVER_PEER_ID&&!isSolo()))return
 if(!valid(msg.cid)||msg.skills.length!==4||msg.skills.some(s=>skillById(s)?.cls!==heroClassOf(msg.cid).id))return
 cache.set(key(localAddress(),msg.cid),msg.skills);pending.delete(msg.cid);errors.set(msg.cid,msg.error)
 })
 engine.addSystem(()=>{for(const cid of pending)if(Date.now()-(requested.get(cid)??0)>15000){pending.delete(cid);errors.set(cid,'Skills connection timed out. Retry.')}})
}
