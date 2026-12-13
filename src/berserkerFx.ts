import { engine, Entity, Transform, MeshRenderer, Material, GltfContainer, Billboard, BillboardMode, TextShape } from '@dcl/sdk/ecs'
import { Vector3, Quaternion, Color3, Color4 } from '@dcl/sdk/math'
import { classAxes, classBurst, classPillar, classSlash, CRIMSON, FIRE } from './classFx'

// The Berserker's skills. Cleaves, and the axes that wheel round a rage, are
// drawn with the shared class effects (src/classFx.ts); what stays here is the
// weapon driven into the floor by a slam and the buff markers with their timers.
type Effect = { root: Entity; parts: Entity[]; age: number; life: number; kind: 'rage'|'support-buff'; tier: number; key?: string; follow?:()=>Vector3|undefined; trail?:Vector3[]; timer?:Entity; symbol?:Entity; sample:number }
type Weapon = { entity:Entity; left:number; duration:number; size:number }
const effects:Effect[]=[]
const weapons:Weapon[]=[]
const RED=Color3.create(1,.12,.025), GREEN=Color3.create(.2,1,.4)
const AXE='models/roaming/weapons/vk-largeaxe-01.glb'
let installed=false,weaponCursor=0
export function berserkerTier(level:number){return level>=45?3:level>=28?2:level>=12?1:0}
export function initializeBerserkerFx(){
 if(installed)return;installed=true
 // Preload a fixed weapon pool before combat; no model loading on the impact frame.
 for(let i=0;i<8;i++){const entity=engine.addEntity();Transform.create(entity,{scale:Vector3.Zero()});GltfContainer.create(entity,{src:i%2?AXE:'models/roaming/weapons/vk-hammer-02.glb',visibleMeshesCollisionMask:0,invisibleMeshesCollisionMask:0});weapons.push({entity,left:0,duration:0,size:0})}
 engine.addSystem(tick)
}
function remove(i:number){const f=effects[i];for(let j=f.parts.length-1;j>=0;j--)engine.removeEntity(f.parts[j]);engine.removeEntity(f.root);effects.splice(i,1)}
export function clearBerserkerFx(){while(effects.length)remove(effects.length-1);for(const w of weapons){w.left=0;Transform.getMutable(w.entity).scale=Vector3.Zero()}}
function start(kind:Effect['kind'],at:Vector3,tier:number,life:number,follow:()=>Vector3|undefined){
 initializeBerserkerFx()
 if(effects.length>=32)remove(0)
 const root=engine.addEntity();Transform.create(root,{position:Vector3.clone(at)})
 const f:Effect={root,parts:[],age:0,life,kind,tier,follow,sample:0};effects.push(f);return f
}
function segment(e:Entity,a:Vector3,b:Vector3,width:number){const d=Vector3.subtract(b,a),t=Transform.getMutable(e);t.position=Vector3.scale(Vector3.add(a,b),.5);t.rotation=Quaternion.fromLookAt(Vector3.Zero(),d);t.scale=Vector3.create(width,width,Vector3.length(d))}
function line(f:Effect,a:Vector3,b:Vector3,width:number,color=RED){const e=engine.addEntity();f.parts.push(e);Transform.create(e,{parent:f.root});MeshRenderer.setBox(e);Material.setPbrMaterial(e,{albedoColor:Color4.create(color.r,color.g,color.b,1),emissiveColor:color,emissiveIntensity:1.3,castShadows:false});segment(e,a,b,width);return e}
/**
 * A cleave across the front. One cut at first; Double Cleave's second edge
 * rides inside the first, Crosscut's two cross, and the Executioner's comes
 * down from overhead onto whatever stands in front.
 */
export function berserkerCleave(at:Vector3,yaw:number,radius:number,tier:number,arc=75){
 classSlash(at,yaw,radius,arc,CRIMSON,tier===2?.65:tier===3?.8:.3)
 if(tier===1)classSlash(at,yaw,radius*.8,arc,FIRE)
 if(tier===2)classSlash(at,yaw,radius,arc,FIRE,-.65)
 if(tier===3){
  const tip=Vector3.create(at.x+Math.sin(yaw)*radius*.75,at.y,at.z+Math.cos(yaw)*radius*.75)
  classPillar(tip,FIRE,.35,3.2,.5)
  classBurst(Vector3.create(tip.x,tip.y+.3,tip.z),1.6,CRIMSON)
 }
}
export function berserkerWeapon(at:Vector3,tier:number,_seconds:number){
 initializeBerserkerFx();const index=(weaponCursor++%4)*2+(tier===1||tier===3?1:0),w=weapons[index]
 w.duration=w.left=tier===3?1.6:.7;w.size=[1.1,1.4,1.8,2.6][tier]
 const tr=Transform.getMutable(w.entity);tr.position=Vector3.create(at.x,at.y-.12,at.z);tr.rotation=Quaternion.fromEulerDegrees(0,45,0);tr.scale=Vector3.create(w.size,w.size,w.size)
}
export function berserkerBuff(at:Vector3,tier:number,life:number,follow:()=>Vector3|undefined,support:boolean,key=''){
 // Refresh the same skill instead of stacking its visual. Different buffs retain separate timers.
 for(let i=effects.length-1;i>=0;i--)if(key&&effects[i].key===key)remove(i)
 const f=start(support?'support-buff':'rage',at,tier,life,follow);f.key=key
 const symbol=engine.addEntity();f.parts.push(symbol);f.symbol=symbol
 Transform.create(symbol,{parent:f.root,position:Vector3.create(0,2.6,0)});Billboard.create(symbol,{billboardMode:BillboardMode.BM_ALL})
 const stroke=(a:Vector3,b:Vector3,c:Color3)=>{const e=line(f,a,b,.045,c);Transform.getMutable(e).parent=symbol}
 if(support){stroke(Vector3.create(-.17,0,0),Vector3.create(.17,0,0),GREEN);stroke(Vector3.create(0,-.17,0),Vector3.create(0,.17,0),GREEN)}
 else for(let row=0;row<2;row++){const y=row*.16;stroke(Vector3.create(-.16,y-.1,0),Vector3.create(0,y+.06,0),RED);stroke(Vector3.create(0,y+.06,0),Vector3.create(.16,y-.1,0),RED)}
 const timer=engine.addEntity();f.parts.push(timer);f.timer=timer;Transform.create(timer,{parent:symbol,position:Vector3.create(0,-.3,0)});TextShape.create(timer,{text:Math.ceil(life)+'s',fontSize:1.1,textColor:Color4.White(),outlineColor:Color4.Black(),outlineWidth:.15})
 if(!support){
  // Axes wheel round the berserker for as long as this rage holds (and go with it if it is recast): one more at the higher tiers.
  classAxes(at,life,()=>effects.includes(f)?follow():undefined,AXE,tier>=2?3:2)
  f.trail=[]
  // Fixed-length world-space trail, only visible while the character actually travels.
  if(tier>=1)for(let i=0;i<12;i++)line(f,Vector3.Zero(),Vector3.Zero(),0,RED)
 }
}
function tick(dt:number){
 for(const w of weapons)if(w.left>0){w.left=Math.max(0,w.left-dt);const size=w.size*Math.min(1,w.left/.25);Transform.getMutable(w.entity).scale=Vector3.create(size,size,size)}
 for(let i=effects.length-1;i>=0;i--){const f=effects[i];f.age+=dt;const pos=f.follow?.();if(f.age>=f.life||!pos){remove(i);continue}
  Transform.getMutable(f.root).position=Vector3.clone(pos)
  if(f.timer)TextShape.getMutable(f.timer).text=Math.ceil(f.life-f.age)+'s'
  const peers=effects.filter(e=>e.key?.split('|')[0]===f.key?.split('|')[0]),index=peers.indexOf(f),offset=(index-(peers.length-1)/2)*.48
  const q=Transform.getOrNull(engine.CameraEntity)?.rotation
  if(f.symbol)Transform.getMutable(f.symbol).position=Vector3.create(offset*(q?1-2*(q.y*q.y+q.z*q.z):1),2.6,offset*(q?2*(q.x*q.z-q.w*q.y):0))
  if(f.kind==='rage'&&f.tier>=1&&f.trail){
   // parts: the marker, its four strokes and the timer, then the twelve trail pieces.
   const first=6,fade=Math.min(1,(f.life-f.age)*3)
   f.sample+=dt;if(f.sample>=.05){f.sample=0;f.trail.unshift(Vector3.clone(pos));if(f.trail.length>13)f.trail.pop()}
   for(let j=0;j<12;j++){const a=f.trail[j],b=f.trail[j+1],e=f.parts[first+j];if(a&&b&&Vector3.distance(a,b)>.025){const from=Vector3.subtract(a,pos),to=Vector3.subtract(b,pos);from.y+=.3;to.y+=.3;segment(e,from,to,.06*(1-j/12)*fade)}else Transform.getMutable(e).scale=Vector3.Zero()}
  }
 }
}
