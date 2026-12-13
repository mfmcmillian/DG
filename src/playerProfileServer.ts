import { engine } from '@dcl/sdk/ecs'
import { Storage } from '@dcl/sdk/server'
import { isHeadless } from './multiplayer'
import { onNet, sendNet } from './net'
import { playerDisplayName } from './heroNameTag'
import { ACHIEVEMENTS, allowed, blankProfile, PlayerProfile, publicProfile, SWIFT_DIFF, SWIFT_SHARE, unlock } from './shared/playerProfile'
import { LEVELS, DIFFICULTIES } from './shared/levels'
// Fresh achievement progression. Keep the prior profile archived; never backfill old runs.
const KEY='antrom-profile-v2'
const cache=new Map<string,PlayerProfile>(), queues=new Map<string,Promise<unknown>>()
const limits=new Map<string,number>()
function serial<T>(id:string,fn:()=>Promise<T>):Promise<T>{
 const job=(queues.get(id)??Promise.resolve()).catch(()=>undefined).then(fn);queues.set(id,job)
 void job.then(()=>{if(queues.get(id)===job)queues.delete(id)},()=>{if(queues.get(id)===job)queues.delete(id)})
 return job
}
function readWithin<T>(fn:()=>Promise<T>):Promise<T>{
 return new Promise((resolve,reject)=>{let age=0;const tick=(dt:number)=>{age+=dt;if(age>=12){engine.removeSystem(tick);reject(Error('Profile storage timeout'))}}
 engine.addSystem(tick);fn().then(resolve,reject).finally(()=>engine.removeSystem(tick))})
}
async function load(id:string):Promise<PlayerProfile>{
 const held=cache.get(id);if(held)return held
 const raw=await readWithin(()=>Storage.player.get<PlayerProfile>(id,KEY))
 if(raw && (raw.version!==1||!raw.earned||!Array.isArray(raw.processed)))throw Error('Invalid profile')
 const p=raw??blankProfile()
 // A new achievement whose count a hero already holds is theirs now, not at their next clear.
 if(raw&&unlock(p).length)await Storage.player.set(id,KEY,p).catch(()=>undefined)
 if(cache.size>=300)cache.delete(cache.keys().next().value!);cache.set(id,p);return p
}
async function persist(id:string,p:PlayerProfile){
 try{await Storage.player.set(id,KEY,p);cache.set(id,p)}
 catch(error){cache.delete(id);throw error}
}
export function primePlayerProfile(id:string){if(isHeadless())void serial(id,()=>load(id)).catch(()=>undefined)}
function reply(to:string,id:string,token:number,p?:PlayerProfile,error='',newIds:string[]=[]){
 sendNet('profileState',{id,token,data:p?JSON.stringify(publicProfile(p)):'',name:playerDisplayName(id).replace(/[<>\r\n]/g,'').slice(0,32),error,newIds},{to:[to]})
}
export function initializePlayerProfileServer(){
 onNet('profileRequest',(msg,ctx)=>{
 if(!isHeadless()||!ctx)return
 const id=msg.id.toLowerCase();if(!/^0x[a-f0-9]{40}$/.test(id))return
 const now=Date.now();if(now-(limits.get(ctx.from)??0)<250)return;limits.set(ctx.from,now)
 void serial(id,async()=>reply(ctx.from,id,msg.token,await load(id))).catch(()=>reply(ctx.from,id,msg.token,undefined,'Profile unavailable. Please retry.'))
 })
 onNet('profileEquip',(msg,ctx)=>{
 if(!isHeadless()||!ctx)return
 const id=ctx.from.toLowerCase()
 if(Date.now()-(limits.get(id+':equip')??0)<300)return
 limits.set(id+':equip',Date.now())
 void serial(id,async()=>{
 const p=JSON.parse(JSON.stringify(await load(id))) as PlayerProfile
 if(!allowed(p,'frame',msg.frame)||!allowed(p,'title',msg.title)||!allowed(p,'background',msg.background)||msg.featured.length>3||
 new Set(msg.featured).size!==msg.featured.length||msg.featured.some(x=>!ACHIEVEMENTS.some(a=>a.id===x)||!Object.prototype.hasOwnProperty.call(p.earned,x))||
 (msg.tracked&&!ACHIEVEMENTS.some(a=>a.id===msg.tracked)))throw Error('Locked cosmetic')
 Object.assign(p,{frame:msg.frame,title:msg.title,background:msg.background,featured:msg.featured,tracked:msg.tracked})
 await persist(id,p);reply(ctx.from,id,msg.token,p)
 }).catch(()=>reply(ctx.from,id,msg.token,undefined,'Could not save appearance. Retry.'))
 })
 engine.addSystem(()=>{const now=Date.now();for(const [id,at] of limits)if(now-at>60000)limits.delete(id)})
}
export type ProfileClear={ranked:boolean;run:string;level:number;diff:number;seconds:number;cid:string;rescues:number;group:boolean;allAlive:boolean;flawless:boolean;history?:Record<string,{t:number}>}
export function recordProfileClear(id:string,event:ProfileClear,attempt=0){
 if(!isHeadless())return
 void serial(id,async()=>{
 const p=JSON.parse(JSON.stringify(await load(id))) as PlayerProfile
 if(p.processed.includes(event.run))return
 const l=LEVELS.find(x=>x.id===event.level&&!x.hidden&&!x.shelved);if(!l)return
 p.processed=[...p.processed,event.run].slice(-100);p.clears++;p.rescues+=event.rescues;if(event.ranked)p.ranked++
 if(event.group&&event.allAlive)p.together++
 if(event.group&&event.flawless)p.flawless++
 if(!p.realms.includes(l.realm))p.realms.push(l.realm)
 if(!p.classes.includes(event.cid))p.classes.push(event.cid)
 p.bosses[l.realm]=(p.bosses[l.realm]??0)+1
 if(event.diff===DIFFICULTIES.length-1){p.impossible++;if(!p.hardBosses.includes(l.realm))p.hardBosses.push(l.realm);if(event.flawless&&!p.flawlessBosses.includes(l.realm))p.flawlessBosses.push(l.realm)
 if(!event.group&&!p.soloRealms?.includes(l.realm))p.soloRealms=[...(p.soloRealms??[]),l.realm]}
 if(event.diff>=SWIFT_DIFF&&l.seconds>0&&event.seconds<l.seconds*SWIFT_SHARE&&!p.swiftRealms?.includes(l.realm))p.swiftRealms=[...(p.swiftRealms??[]),l.realm]
 if(event.ranked){
 const k=event.level+':'+event.diff,old=p.best[k]
 if(old&&event.seconds<old)p.personalBests++
 p.best[k]=Math.min(old??Infinity,event.seconds)
 }
 const fresh=unlock(p)
 await persist(id,p);reply(id,id,0,p,'',fresh)
 }).catch(()=>{
 console.log('[Profile] clear save retry',id,attempt)
 if(attempt<5){let age=0;const retry=(dt:number)=>{age+=dt;if(age>=Math.min(60,5*Math.pow(2,attempt))){engine.removeSystem(retry);recordProfileClear(id,event,attempt+1)}};engine.addSystem(retry)}
 else reply(id,id,0,undefined,'Achievement save unavailable. Please contact support.')
 })
}
/** The week's Rising won (src/raid/risingServer.ts): its master is written to the hero's profile; the finale fells all four. */
export function recordProfileRising(id:string,chapter:number,attempt=0){
 if(!isHeadless())return
 void serial(id,async()=>{
 const p=JSON.parse(JSON.stringify(await load(id))) as PlayerProfile
 const fell=(chapter>=4?[1,2,3,4]:[chapter]).filter(c=>!p.masters?.includes(c))
 if(!fell.length)return
 p.masters=[...(p.masters??[]),...fell]
 const fresh=unlock(p)
 await persist(id,p);reply(id,id,0,p,'',fresh)
 }).catch(()=>{
 console.log('[Profile] rising save retry',id,attempt)
 if(attempt<5){let age=0;const retry=(dt:number)=>{age+=dt;if(age>=Math.min(60,5*Math.pow(2,attempt))){engine.removeSystem(retry);recordProfileRising(id,chapter,attempt+1)}};engine.addSystem(retry)}
 })
}
