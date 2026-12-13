import { localXp } from './heroXp'
import { myPhase } from './party'
import { HUB } from './partyLookup'
import { getPlayerData } from '~system/Players'
import { engine, InputModifier, PointerLock } from '@dcl/sdk/ecs'
import { AUTH_SERVER_PEER_ID } from '@dcl/sdk/network/message-bus-sync'
import { onNet, sendNet, isSolo } from './net'
import { localAddress } from './multiplayer'
import { PlayerProfile } from './shared/playerProfile'
export type ProfileState={data?:PlayerProfile;name:string;error:string;sent:number;token:number;busy:boolean}
const profiles=new Map<string,ProfileState>()
const portraits=new Map<string,string>()
const outbox=new Map<string,number>()
let lastSend=0,lockedByProfile=false
export function profilePortraitUrl(id:string){return portraits.get(id)}
let serial=0,initialized=false
export let profileTarget=''
export let profileTab:'Profile'|'Achievements'|'Appearance'='Profile'
export let rewardNotice:{ids:string[];until:number}|undefined
const pendingRewards:string[]=[]
const announcedRewards=new Set<string>()
let rewardRemaining=0
let rewardVisible: () => boolean = () => true
export function setRewardNoticeVisibility(check: () => boolean) { rewardVisible = check }
export function pauseRewardNotice() {
 if (rewardNotice) pendingRewards.unshift(...rewardNotice.ids)
 dismissRewardNotice()
}
export function dismissRewardNotice(){rewardNotice=undefined;rewardRemaining=0}

export function initializePlayerProfiles(){
 if(initialized)return;initialized=true
 onNet('profileState',(msg,ctx)=>{
 // SDK Room already accepts only authoritative-server messages on clients and omits context.
 if(ctx && ctx.from!==AUTH_SERVER_PEER_ID)return
 const id=msg.id.toLowerCase(),old=profiles.get(id)
 if(msg.token!==0&&old&&old.token!==msg.token)return
 try{
 const data=msg.data?JSON.parse(msg.data) as PlayerProfile:old?.data
 if(data?.version!==1&&!msg.error)return
 profiles.set(id,{data,name:msg.name||old?.name||'Adventurer',error:msg.error,sent:Date.now(),token:msg.token||old?.token||0,busy:msg.token===0&&!!old?.busy})
 if(id===localAddress())for(const reward of msg.newIds){if(!announcedRewards.has(reward)){announcedRewards.add(reward);pendingRewards.push(reward)}}
 }catch{if(old){old.error='Profile response unavailable. Retry.';old.busy=false}}
 })
 engine.addSystem((dt)=>{
 if(rewardNotice && (!rewardVisible() || myPhase()!==HUB || !!localXp().levelUp))pauseRewardNotice()
 if(rewardNotice && Date.now()>=rewardNotice.until)dismissRewardNotice()
 if(rewardVisible() && myPhase()===HUB && !profileTarget && !localXp().levelUp && !rewardNotice && pendingRewards.length){
   rewardNotice={ids:[pendingRewards.shift()!],until:Date.now()+7000}
 }

 if(outbox.size&&Date.now()-lastSend>400){
 const [id,token]=outbox.entries().next().value!
 outbox.delete(id);lastSend=Date.now()
 const state=profiles.get(id);if(state&&state.token===token){state.sent=Date.now();sendNet('profileRequest',{id,token})}
 }
 for(const p of profiles.values())if(p.busy&&Date.now()-p.sent>20000){p.busy=false;p.error='Connection timed out. Please retry.'}})
}
export function requestProfile(id:string){
 initializePlayerProfiles();id=id.toLowerCase()
 if(profiles.size>100){const first=profiles.keys().next().value!;if(first!==profileTarget)profiles.delete(first)}
 const previous=profiles.get(id)
 const state:ProfileState={data:previous?.data,name:previous?.name??'Adventurer',error:isSolo()?'Profiles require the World server.':'',sent:Date.now(),token:++serial,busy:!isSolo()}
 profiles.set(id,state)
 if(!isSolo())outbox.set(id,state.token)
 if(!portraits.has(id)){
 portraits.set(id,'')
 void getPlayerData({userId:id}).then(result=>{
 const url=result.data?.avatar?.snapshots?.face256
 if(url?.startsWith('https://'))portraits.set(id,url)
 const held=profiles.get(id)
 if(held&&result.data?.displayName)held.name=result.data.displayName.replace(/[<>\r\n]/g,'').slice(0,32)
 }).catch(()=>undefined)
 }
}
export function profileFor(id:string):ProfileState|undefined{return profiles.get(id.toLowerCase())}
export function ensureProfile(id:string){
 const state=profiles.get(id.toLowerCase())
 if(id&&(!state||!state.busy&&Date.now()-state.sent>60000))requestProfile(id)
}
export function profileTitle(id:string){return profiles.get(id.toLowerCase())?.data?.title??''}
export function showPlayerProfile(id=localAddress()){
 if(!profileTarget&&!InputModifier.has(engine.PlayerEntity)){
 InputModifier.createOrReplace(engine.PlayerEntity,{mode:InputModifier.Mode.Standard({disableAll:true})});lockedByProfile=true
 }
 PointerLock.createOrReplace(engine.CameraEntity,{isPointerLocked:false})
 profileTarget=id.toLowerCase();profileTab='Profile';requestProfile(profileTarget)
}
export function closePlayerProfile(){profileTarget='';if(lockedByProfile){InputModifier.deleteFrom(engine.PlayerEntity);lockedByProfile=false}}
export function setProfileTab(tab:typeof profileTab){profileTab=tab}
export function equipProfile(p:PlayerProfile){
 const id=localAddress(),state=profiles.get(id);if(!state||state.busy)return
 state.busy=true;state.error='';state.sent=Date.now();state.token=++serial
 sendNet('profileEquip',{token:state.token,frame:p.frame,title:p.title,background:p.background,featured:p.featured,tracked:p.tracked})
}
