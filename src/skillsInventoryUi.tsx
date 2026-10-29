import ReactEcs,{UiEntity,Label} from '@dcl/sdk/react-ecs'
import { uiViewport } from './uiScale'
import { menuColors as c,MenuAction } from './menuUi'
import { getInventoryState,closeInventory,switchInventoryClass } from './inventory'
import { sheetUvs,skillTexture } from './skillBarUi'
import { skillLibrary, SkillDef } from './shared/skills'
import { resolveSkillHit } from './combatActions'
import { weaponStats } from './weapons'
import { armorBonuses } from './armor'
import { buffMight } from './heroVitals'
import { getCommittedLoadout } from './inventory'
import { equippedSkills,equipSkillInSlot,requiredSkillLevel,requiredSlotLevel,requestSkillLoadout,loadoutBusy,loadoutError } from './skillLoadouts'
import { heroLevel, heroBonusesFor } from './heroXp'
import { localAddress } from './multiplayer'
import { myPhase } from './party'
import { HUB } from './partyLookup'
import { isPreview } from './devAccess'
// Use the combat resolver so weapon bonuses and per-hit rounding match combat.
function skillStatRows(def:SkillDef):{label:string;value:string}[] {
 const e=def.effect,me=localAddress(),loadout=getCommittedLoadout('vanguard')
 const weapon=weaponStats(loadout.weapon)
 const might=heroBonusesFor(me,'vanguard').might*armorBonuses(loadout).might*buffMight(me)
 const damage=(mult:number)=>Math.max(1,Math.round(resolveSkillHit(mult,0,0,false,weapon).damage*might))
 if(e.kind==='zone'){
  const first=damage(e.firstMult??e.mult),hit=damage(e.mult),total=first+hit*(e.ticks-1)
  if(e.ticks===1)return [{label:'Damage per enemy',value:String(first)}]
  return [
   {label:'Total damage per enemy',value:String(total)},
   ...(e.firstMult!==undefined?[{label:'Opening impact',value:String(first)}]:[]),
   {label:e.firstMult!==undefined?'Lightning hits':'Hits',value:`${e.ticks-(e.firstMult!==undefined?1:0)} x ${hit}`}
  ]
 }
 if(e.kind==='strike'||e.kind==='shot'||e.kind==='line')return [{label:'Damage per enemy',value:String(damage(e.mult))}]
 if(e.kind==='aura')return [
  ...(e.healPercent?[{label:'Healing per ally',value:`${Math.round(e.healPercent*100)}% HP`},{label:'Minimum heal',value:`${e.heal} HP`}]:e.heal?[{label:'Healing',value:`+${e.heal} HP`}]:[]),
  ...(e.might!==1?[{label:'Damage boost',value:`+${Math.round((e.might-1)*100)}%`}]:[]),
  ...(e.toughness!==1?[{label:'Damage reduction',value:`${Math.round((1-e.toughness)*100)}%`}]:[]),
  ...(e.seconds?[{label:'Duration',value:`${e.seconds} s`}]:[])
 ]
 return []
}
let selected='',page=0,chooseSlot=false
export let skillsInventoryOpen=false
export function openSkillsInventory(){skillsInventoryOpen=true;selected='';page=0;chooseSlot=false}
export function closeSkillsInventory(){skillsInventoryOpen=false;chooseSlot=false}
export function SkillsInventoryUi({bounds}:{bounds:{x:number;y:number;width:number;height:number}}){
 const v=uiViewport(),cid=getInventoryState().characterId,m=v.mobile,w=bounds.width,h=bounds.height
 const library=skillLibrary('blade'),def=library.find(d=>d.id===selected)??library[0],level=heroLevel(localAddress(),cid),equipped=equippedSkills('vanguard')
 const editable=cid==='vanguard'&&myPhase()===HUB,busy=loadoutBusy(cid),locked=level<requiredSkillLevel(def)
 if(cid==='vanguard')requestSkillLoadout(cid)
 const left=(w-48)*.64,right=w-48-left-18,bodyH=h-136,slotH=m?70:100,gridH=bodyH-slotH-105,cellH=(gridH-12)/2
 const btn=(id:string,text:string,fn:()=>void,width:number,disabled=false,primary=false)=><MenuAction id={'skills-'+id} text={text} onClick={fn} width={width} height={m?38:44} scale={1} fontSize={m?16:18} disabled={disabled} primary={primary}/>
 const text=(value:string,height=30,size=18)=><Label value={value} fontSize={size} color={c.white} uiTransform={{width:'100%',height,flexShrink:0}}/>
 const effect=def.effect,category=effect.kind==='aura'?(effect.heal?'PARTY HEAL':effect.target==='party'?'PARTY BUFF':'SELF BUFF'):effect.kind==='shot'?'PROJECTILE':effect.kind==='line'?'LINE ATTACK':effect.kind==='zone'?'AREA ATTACK':'MELEE ATTACK'
 return <UiEntity uiTransform={{positionType:'absolute',position:{left:bounds.x,top:bounds.y},width:w,height:h,padding:18,borderWidth:1,borderColor:c.goldLine,borderRadius:8,flexDirection:'column'}} uiBackground={{color:c.ink}}>
 <UiEntity uiTransform={{width:'100%',height:52,flexDirection:'row',justifyContent:'space-between',flexShrink:0}}><Label value={'Vanguard / Skills'+(isPreview()?' / Level 1 test unlocks':'')} fontSize={m?22:28} color={c.gold} uiTransform={{width:w-350,height:48}}/>{btn('gear','Weapons / Armor',closeSkillsInventory,190)}{btn('close','Close',()=>{closeSkillsInventory();closeInventory()},100)}</UiEntity>
 {<UiEntity uiTransform={{width:'100%',height:bodyH,flexDirection:'row',justifyContent:'space-between',flexShrink:0}}>
 <UiEntity uiTransform={{width:left,height:'100%',flexDirection:'column'}}>
 {text(chooseSlot?'Choose the slot to replace':'Equipped skills',30,20)}
 <UiEntity uiTransform={{width:'100%',height:slotH,flexDirection:'row',flexShrink:0}}>{equipped.map((d,i)=><UiEntity key={i} uiTransform={{width:left/4-8,height:slotH-6,margin:{right:8},padding:4,flexDirection:'column',alignItems:'center',justifyContent:'center',borderWidth:2,borderColor:chooseSlot&&level>=requiredSlotLevel(i)?c.gold:c.line,borderRadius:6}} uiBackground={{color:c.card}} onMouseDown={()=>{if(chooseSlot&&editable&&!busy&&!locked&&level>=requiredSlotLevel(i)){equipSkillInSlot(cid,def.id,i);chooseSlot=false}else if(!chooseSlot){selected=d.id}}}><Label value={level<requiredSlotLevel(i)?'Slot '+(i+1)+' / Locked':(i+1)+'. '+d.name} fontSize={m?16:18} color={c.white} uiTransform={{width:'100%',height:38}}/><Label value={level<requiredSlotLevel(i)?'Unlocks at level '+requiredSlotLevel(i):chooseSlot?'Replace':'Equipped'} fontSize={14} color={c.gold} uiTransform={{width:'100%',height:22}}/></UiEntity>)}</UiEntity>
 {text('Skill library',30,20)}
 <UiEntity uiTransform={{width:'100%',height:gridH,flexDirection:'column',flexShrink:0}}>{[0,1].map(row=><UiEntity key={row} uiTransform={{width:'100%',height:cellH+6,flexDirection:'row',flexShrink:0}}>{library.slice(page*8+row*4,page*8+row*4+4).map(d=><UiEntity key={d.id} uiTransform={{width:left/4-8,height:cellH,margin:{right:8},padding:4,flexDirection:'column',alignItems:'center',justifyContent:'center',flexShrink:0,borderWidth:2,borderColor:d.id===def.id?c.gold:c.line,borderRadius:6}} uiBackground={{color:d.id===def.id?c.selectedGold:c.card}} onMouseDown={()=>{selected=d.id;chooseSlot=editable&&!busy&&level>=requiredSkillLevel(d)}}>
 <UiEntity uiTransform={{width:Math.max(24,Math.min(80,cellH-76)),height:Math.max(24,Math.min(80,cellH-76)),flexShrink:0}} uiBackground={{textureMode:'stretch',texture:{src:skillTexture(d,level<requiredSkillLevel(d))},uvs:sheetUvs(d),color:c.white}}>
 {level<requiredSkillLevel(d)?<UiEntity uiTransform={{positionType:'absolute',position:{left:'30%',top:'30%'},width:'40%',height:'40%',pointerFilter:'none'}} uiBackground={{textureMode:'stretch',texture:{src:'images/hud/lock.png'},color:c.white}}/>:null}
 </UiEntity>
 <Label value={d.name} fontSize={m?16:20} color={c.white} uiTransform={{width:'100%',height:44,flexShrink:0}}/>
 <Label value={level<requiredSkillLevel(d)?'Locked / Lv. '+requiredSkillLevel(d):equipped.some(e=>e.id===d.id)?'Equipped':'Available'} fontSize={14} color={c.gold} uiTransform={{width:'100%',height:22,flexShrink:0}}/>
 </UiEntity>)}</UiEntity>)}</UiEntity>
 <UiEntity uiTransform={{width:'100%',height:44,flexDirection:'row',justifyContent:'space-between'}}>{btn('prev','Previous',()=>page--,120,page===0)}<Label value={(page+1)+' / 2'} fontSize={18} color={c.white}/>{btn('next','Next',()=>page++,120,page>=1)}</UiEntity>
 </UiEntity>
 <UiEntity uiTransform={{width:right,height:'100%',padding:12,borderWidth:1,borderColor:c.goldLine,flexDirection:'column'}} uiBackground={{color:c.card}}>
 {text(def.name,m?40:52,m?23:28)}<Label value={category} color={c.gold} fontSize={16} uiTransform={{width:'100%',height:28,flexShrink:0}}/>
 {text(def.blurb,m?64:88,m?16:18)}
 {skillStatRows(def).map(row=><UiEntity key={row.label} uiTransform={{width:'100%',height:m?28:36,flexDirection:'row',alignItems:'center',flexShrink:0}}>
 <Label value={row.label} fontSize={m?15:17} color={c.muted} textAlign="middle-left" uiTransform={{width:'66%',height:'100%'}}/>
 <Label value={row.value} fontSize={m?19:23} color={c.greenHover} textAlign="middle-right" uiTransform={{width:'34%',height:'100%'}}/>
 </UiEntity>)}
 {effect.kind==='zone'&&effect.ticks>1?<Label value={'All hits land over '+effect.seconds+' s'} fontSize={m?13:15} color={c.muted} uiTransform={{width:'100%',height:24,flexShrink:0}}/>:null}
 <UiEntity uiTransform={{width:'100%',height:m?36:44,margin:{top:8},flexDirection:'row',flexShrink:0,borderWidth:1,borderColor:c.line}}>
 <Label value={def.cooldown+' s cooldown'} fontSize={m?15:17} color={c.white} uiTransform={{width:'50%',height:'100%'}}/>
 <Label value={def.stamina+' stamina'} fontSize={m?15:17} color={c.white} uiTransform={{width:'50%',height:'100%'}}/>
 </UiEntity>
 <UiEntity uiTransform={{flexGrow:1}}/>
 {cid!=='vanguard'?btn('hero','Select Vanguard',()=>{switchInventoryClass('vanguard');chooseSlot=false},right-26):busy||locked?text(busy?'Saving...':'Unlocks at level '+requiredSkillLevel(def),32,18):null}
 </UiEntity></UiEntity>}
 <Label value={loadoutError(cid)||(cid!=='vanguard'?'Vanguard skills. Select Vanguard to equip and test.':!editable?'Change skills in the hall.':chooseSlot?'Select an unlocked slot.':'Select a skill, then choose its slot. Changes save automatically.')} color={loadoutError(cid)?c.coral:c.muted} fontSize={m?15:17} uiTransform={{width:'100%',height:44,flexShrink:0}}/>
 </UiEntity>
}
