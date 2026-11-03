import { engine, Entity, Transform, MeshRenderer, Material, GltfContainer, Billboard, BillboardMode, TextShape } from '@dcl/sdk/ecs'
import { Vector3, Quaternion, Color3, Color4 } from '@dcl/sdk/math'

type Effect = { root: Entity; parts: Entity[]; age: number; life: number; kind: string; radius: number; tier: number; key?: string; follow?:()=>Vector3|undefined; trail?:Vector3[]; timer?:Entity; symbol?:Entity; sample:number }
type Weapon = { entity:Entity; left:number; duration:number; size:number }
const effects:Effect[]=[]
const weapons:Weapon[]=[]
const RED=Color3.create(1,.12,.025), GOLD=Color3.create(1,.55,.12), GREEN=Color3.create(.2,1,.4)
let installed=false,weaponCursor=0
export function berserkerTier(level:number){return level>=45?3:level>=28?2:level>=12?1:0}
export function initializeBerserkerFx(){
 if(installed)return;installed=true
 // Preload a fixed weapon pool before combat; no model loading on the impact frame.
 for(let i=0;i<8;i++){const entity=engine.addEntity();Transform.create(entity,{scale:Vector3.Zero()});GltfContainer.create(entity,{src:i%2?'models/roaming/weapons/vk-largeaxe-01.glb':'models/roaming/weapons/vk-hammer-02.glb',visibleMeshesCollisionMask:0,invisibleMeshesCollisionMask:0});weapons.push({entity,left:0,duration:0,size:0})}
 engine.addSystem(tick)
}
function remove(i:number){const f=effects[i];for(let j=f.parts.length-1;j>=0;j--)engine.removeEntity(f.parts[j]);engine.removeEntity(f.root);effects.splice(i,1)}
export function clearBerserkerFx(){while(effects.length)remove(effects.length-1);for(const w of weapons){w.left=0;Transform.getMutable(w.entity).scale=Vector3.Zero()}}
function start(kind:string,at:Vector3,radius:number,tier:number,life:number,follow?:()=>Vector3|undefined){
 initializeBerserkerFx()
 if(effects.length>=32){const transient=effects.findIndex(f=>!f.follow);remove(transient>=0?transient:0)}
 const root=engine.addEntity();Transform.create(root,{position:Vector3.clone(at)})
 const f:Effect={root,parts:[],age:0,life,kind,radius,tier,follow,sample:0};effects.push(f);return f
}
function segment(e:Entity,a:Vector3,b:Vector3,width:number){const d=Vector3.subtract(b,a),t=Transform.getMutable(e);t.position=Vector3.scale(Vector3.add(a,b),.5);t.rotation=Quaternion.fromLookAt(Vector3.Zero(),d);t.scale=Vector3.create(width,width,Vector3.length(d))}
function line(f:Effect,a:Vector3,b:Vector3,width:number,color=RED){const e=engine.addEntity();f.parts.push(e);Transform.create(e,{parent:f.root});MeshRenderer.setBox(e);Material.setPbrMaterial(e,{albedoColor:Color4.create(color.r,color.g,color.b,1),emissiveColor:color,emissiveIntensity:1.3,castShadows:false});segment(e,a,b,width);return e}
function circle(f:Effect,r:number,y:number,color:Color3){for(let i=0;i<32;i++){const a=i/32*Math.PI*2,b=(i+1)/32*Math.PI*2;line(f,Vector3.create(Math.cos(a)*r,y,Math.sin(a)*r),Vector3.create(Math.cos(b)*r,y,Math.sin(b)*r),.045,color)}}
export function berserkerCleave(at:Vector3,yaw:number,radius:number,tier:number,arc=75){
 const f=start('cleave',at,radius,tier,.38+tier*.04);Transform.getMutable(f.root).rotation=Quaternion.fromEulerDegrees(0,yaw*180/Math.PI,0)
 const bands=tier===0?1:2,half=arc*Math.PI/180
 for(let band=0;band<bands;band++)for(let i=0;i<24;i++){
  const a=-half+i/24*half*2,b=a+half*2/24
  const point=(angle:number)=>Vector3.create(Math.sin(angle)*radius,.9+(tier===2?(band===0?1:-1)*Math.sin(angle)*.65:tier===3?Math.sin(angle)*.8:band*.17),Math.cos(angle)*radius)
  line(f,point(a),point(b),.065,band?GOLD:RED)
 }
 // Executioner's vertical finishing cut is a broad physical blade trail, not another spell circle.
 if(tier===3)for(let i=0;i<12;i++)line(f,Vector3.create(0,.1+i*.16,radius*.75),Vector3.create(0,.26+i*.16,radius*.75),.09,GOLD)
}
export function berserkerWeapon(at:Vector3,tier:number,_seconds:number){
 initializeBerserkerFx();const index=(weaponCursor++%4)*2+(tier===1||tier===3?1:0),w=weapons[index]
 w.duration=w.left=tier===3?1.6:.7;w.size=[1.1,1.4,1.8,2.6][tier]
 const tr=Transform.getMutable(w.entity);tr.position=Vector3.create(at.x,at.y-.12,at.z);tr.rotation=Quaternion.fromEulerDegrees(0,45,0);tr.scale=Vector3.create(w.size,w.size,w.size)
}
export function berserkerSlam(at:Vector3,radius:number,tier:number){
 const f=start('slam',at,radius,tier,tier===3?1.2:.8)
 circle(f,1,.07,tier>=2?GOLD:RED)
 // Faultbreaker has four fissures; Seismic Crash has eight; Worldbreaker has twelve branching faults.
 const faults=tier===0?0:tier===1?4:tier===2?8:12
 for(let i=0;i<faults;i++){const a=i/faults*Math.PI*2;for(let k=0;k<3;k++){const r=.16+k*.24,n=r+.24,turn=a+(k%2?.09:-.09);line(f,Vector3.create(Math.cos(a)*r,.075,Math.sin(a)*r),Vector3.create(Math.cos(turn)*n,.075,Math.sin(turn)*n),.035,GOLD)}}
 if(tier>=2)circle(f,.7,.11,RED)
}
export function berserkerSupport(at:Vector3,tier:number){
 const f=start('support',at,1,tier,1.1);circle(f,1,.12,GREEN)
 if(tier>=1)circle(f,.75,.2,GOLD)
 if(tier>=2){ // A rising geometric war banner, built from solid geometry.
  line(f,Vector3.create(0,.2,0),Vector3.create(0,2.2,0),.055,GOLD)
  for(let i=0;i<6;i++)line(f,Vector3.create(-.4,1.3+i*.12,0),Vector3.create(.4,1.3+i*.12,0),.09,RED)
 }
}
export function berserkerBuff(at:Vector3,tier:number,life:number,follow:()=>Vector3|undefined,support:boolean,key=''){
 // Refresh the same skill instead of stacking its visual. Different buffs retain separate timers.
 for(let i=effects.length-1;i>=0;i--)if(key&&effects[i].key===key)remove(i)
 const f=start(support?'support-buff':'rage',at,1,tier,life,follow);f.key=key
 const symbol=engine.addEntity();f.parts.push(symbol);f.symbol=symbol
 Transform.create(symbol,{parent:f.root,position:Vector3.create(0,2.6,0)});Billboard.create(symbol,{billboardMode:BillboardMode.BM_ALL})
 const stroke=(a:Vector3,b:Vector3,c:Color3)=>{const e=line(f,a,b,.045,c);Transform.getMutable(e).parent=symbol}
 if(support){stroke(Vector3.create(-.17,0,0),Vector3.create(.17,0,0),GREEN);stroke(Vector3.create(0,-.17,0),Vector3.create(0,.17,0),GREEN)}
 else for(let row=0;row<2;row++){const y=row*.16;stroke(Vector3.create(-.16,y-.1,0),Vector3.create(0,y+.06,0),RED);stroke(Vector3.create(0,y+.06,0),Vector3.create(.16,y-.1,0),RED)}
 const timer=engine.addEntity();f.parts.push(timer);f.timer=timer;Transform.create(timer,{parent:symbol,position:Vector3.create(0,-.3,0)});TextShape.create(timer,{text:Math.ceil(life)+'s',fontSize:1.1,textColor:Color4.White(),outlineColor:Color4.Black(),outlineWidth:.15})
 if(!support){
  // A continuous ribbon around the torso, with more height and a second ribbon at higher tiers.
  for(let i=0;i<24*(tier>=2?2:1);i++)line(f,Vector3.Zero(),Vector3.Zero(),0,i>=24?GOLD:RED)
  f.trail=[]
  // Fixed-length world-space trail, only visible while the character actually travels.
  if(tier>=1)for(let i=0;i<12;i++)line(f,Vector3.Zero(),Vector3.Zero(),0,RED)
 }
}
function tick(dt:number){
 for(const w of weapons)if(w.left>0){w.left=Math.max(0,w.left-dt);const size=w.size*Math.min(1,w.left/.25);Transform.getMutable(w.entity).scale=Vector3.create(size,size,size)}
 for(let i=effects.length-1;i>=0;i--){const f=effects[i];f.age+=dt;const pos=f.follow?.();if(f.age>=f.life||(f.follow&&!pos)){remove(i);continue}if(pos)Transform.getMutable(f.root).position=Vector3.clone(pos)
  const t=f.age/f.life
  if(f.kind==='cleave'){
   for(let j=0;j<f.parts.length;j++){const tr=Transform.getMutable(f.parts[j]),band=Math.floor(j/24),n=j%24,head=t*35;const index=f.tier===2&&band===1?23-n:n;const active=f.tier===3&&j>=48?t<.65:index<=head&&index>=head-12;tr.scale.x=tr.scale.y=active?.07*(1-t):0}
  }else if(f.kind==='slam'){
   const r=f.radius*Math.min(1,Math.sqrt(t*3));Transform.getMutable(f.root).scale=Vector3.create(r,1,r)
   for(const e of f.parts){const tr=Transform.getMutable(e);tr.scale.x=tr.scale.y=.045*(1-t)}
  }else if(f.kind==='support'){
   for(let j=0;j<Math.min(f.parts.length,f.tier?64:32);j++){const tr=Transform.getMutable(f.parts[j]);tr.position=Vector3.scale(tr.position,1+dt*1.3);tr.scale.z*=1+dt*1.3;tr.scale.x=tr.scale.y=.045*(1-t)}
  }else if(f.follow&&pos){
   if(f.timer)TextShape.getMutable(f.timer).text=Math.ceil(f.life-f.age)+'s'
   const peers=effects.filter(e=>e.follow&&e.key?.split('|')[0]===f.key?.split('|')[0]),index=peers.indexOf(f),offset=(index-(peers.length-1)/2)*.48
   const q=Transform.getOrNull(engine.CameraEntity)?.rotation
   if(f.symbol)Transform.getMutable(f.symbol).position=Vector3.create(offset*(q?1-2*(q.y*q.y+q.z*q.z):1),2.6,offset*(q?2*(q.x*q.z-q.w*q.y):0))
   if(f.kind==='rage'){
    const ribbons=f.tier>=2?48:24,start=6,fade=Math.min(1,(f.life-f.age)*3)
    for(let j=0;j<ribbons;j++){const band=Math.floor(j/24),a=(j%24)/24*Math.PI*2+f.age*(band?-2.4:2.4),b=a+Math.PI/12,r=.6+f.tier*.08;const point=(angle:number)=>Vector3.create(Math.cos(angle)*r,.65+band*.35+Math.sin(angle*2)*.12,Math.sin(angle)*r);segment(f.parts[start+j],point(a),point(b),.025*fade)}
    if(f.tier>=1&&f.trail){f.sample+=dt;if(f.sample>=.05){f.sample=0;f.trail.unshift(Vector3.clone(pos));if(f.trail.length>13)f.trail.pop()}
     for(let j=0;j<12;j++){const a=f.trail[j],b=f.trail[j+1],e=f.parts[start+ribbons+j];if(a&&b&&Vector3.distance(a,b)>.025){const from=Vector3.subtract(a,pos),to=Vector3.subtract(b,pos);from.y+=.3;to.y+=.3;segment(e,from,to,.06*(1-j/12)*fade)}else Transform.getMutable(e).scale=Vector3.Zero()}
    }
   }
  }
 }
}
