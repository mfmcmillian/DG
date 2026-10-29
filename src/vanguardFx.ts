import { Billboard, BillboardMode, engine, Entity, Material, MaterialTransparencyMode, MeshRenderer, Transform } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { isHeadless } from './multiplayer'

type Shape='ring'|'sweep'|'thrust'|'impact'|'chevron'|'heal'|'shield'|'sword'|'lion'|'shards'
type Fx={root:Entity;parts:Entity[];shape:Shape;at:Vector3;age:number;life:number;size:number;yaw:number}
const active:Fx[]=[]
let started=false
const gold=Color4.create(1,.72,.24,1),blue=Color4.create(.4,.78,1,1),green=Color4.create(.45,1,.55,1)
function segment(parent:Entity,color:Color4){
 const e=engine.addEntity();Transform.create(e,{parent});MeshRenderer.setBox(e)
 Material.setPbrMaterial(e,{albedoColor:color,emissiveColor:Color3.create(color.r,color.g,color.b),emissiveIntensity:2,castShadows:false})
 return e
}
function line(e:Entity,a:Vector3,b:Vector3,width:number){
 const t=Transform.getMutable(e);t.position=Vector3.scale(Vector3.add(a,b),.5)
 t.rotation=Quaternion.fromLookAt(a,b);t.scale=Vector3.create(width,width,Math.max(.001,Vector3.distance(a,b)))
}
export function vanguardFx(shape:Shape,at:Vector3,size=1,yaw=0,life=.55,cool=false){
 if(isHeadless())return
 if(!started){started=true;engine.addSystem(tick)}
 if(active.length>=16)remove(0)
 const root=engine.addEntity();Transform.create(root,{position:Vector3.clone(at),rotation:Quaternion.fromEulerDegrees(0,yaw*180/Math.PI,0)})
 const symbol=shape==='shield'||shape==='sword'||shape==='lion'
 const parts:Entity[]=[]
 if(symbol){
  const tile=shape==='shield'?0:shape==='sword'?1:2,u=(tile%2)/2,v=1-Math.floor(tile/2)/2,p=.006
  const e=engine.addEntity();Transform.create(e,{parent:root,position:Vector3.create(0,shape==='shield'?1.1:2.3,0),scale:Vector3.create(size,size,size)})
  MeshRenderer.setPlane(e,[u+p,v-.5+p,u+p,v-p,u+.5-p,v-p,u+.5-p,v-.5+p])
  Billboard.create(e,{billboardMode:BillboardMode.BM_ALL})
  Material.setPbrMaterial(e,{texture:Material.Texture.Common({src:'https://antrom-profile-assets.vercel.app/vanguard-symbols-v1.png'}),emissiveTexture:Material.Texture.Common({src:'https://antrom-profile-assets.vercel.app/vanguard-symbols-v1.png'}),emissiveColor:Color3.create(1,.8,.4),emissiveIntensity:1.6,transparencyMode:MaterialTransparencyMode.MTM_ALPHA_BLEND,castShadows:false})
  parts.push(e)
 }else for(let n=0;n<(shape==='chevron'?2:shape==='thrust'?3:18);n++)parts.push(segment(root,shape==='heal'?green:cool?blue:gold))
 active.push({root,parts,shape,at:Vector3.clone(at),age:0,life,size,yaw})
}
function remove(i:number){const f=active[i];for(const e of f.parts)engine.removeEntity(e);engine.removeEntity(f.root);active.splice(i,1)}
export function clearVanguardFx(){while(active.length)remove(active.length-1)}
function tick(dt:number){
 if(!Number.isFinite(dt)||dt<=0)return
 for(let k=active.length-1;k>=0;k--){const f=active[k];f.age+=dt;if(f.age>=f.life){remove(k);continue}
 const t=f.age/f.life,fade=Math.min(1,(1-t)*5),n=f.parts.length
 if(f.shape==='shield'||f.shape==='sword'||f.shape==='lion'){
  const tr=Transform.getMutable(f.parts[0]),s=f.size*(.85+.15*Math.min(1,t*5))*fade;tr.scale=Vector3.create(s,s,s);continue
 }
 for(let i=0;i<n;i++){
  let a=Vector3.Zero(),b=Vector3.Zero(),width=.06*fade
  if(f.shape==='ring'||f.shape==='sweep'){
   const sweep=f.shape==='sweep',span=sweep?Math.PI*1.55:Math.PI*2,start=sweep?t*4:0,r=f.size*(sweep?1:.2+.8*t)
   const q=start+i/n*span,q2=start+(i+1)/n*span,y=sweep?.8:.12
   a=Vector3.create(Math.sin(q)*r,y,Math.cos(q)*r);b=Vector3.create(Math.sin(q2)*r,y,Math.cos(q2)*r);width=(sweep?.12:.065)*fade
  }else if(f.shape==='chevron'){
   a=Vector3.create(i===0?-f.size:f.size,.12,0);b=Vector3.create(0,.15+t*.6,f.size*.7)
  }else if(f.shape==='thrust'){
   a=Vector3.create((i-1)*.08,1,0);b=Vector3.create((i-1)*.08,1,f.size*(.4+.6*t))
  }else if(f.shape==='heal'){
   const q=i/n*Math.PI*6+t*5,y=(i/n*2+t)%2.4
   a=Vector3.create(Math.sin(q)*.65,y,Math.cos(q)*.65);b=Vector3.create(Math.sin(q+.4)*.65,y+.2,Math.cos(q+.4)*.65)
  }else{
   const q=i/n*Math.PI*2,r=f.size*(.15+t),y=f.shape==='shards'?Math.sin(q*3)*r*.4:0
   a=Vector3.create(Math.sin(q)*r*.3,1+y,Math.cos(q)*r*.3);b=Vector3.create(Math.sin(q)*r,1+y+.15,Math.cos(q)*r);width=.09*fade
  }
  line(f.parts[i],a,b,Math.max(.001,width))
 }
 }
}

/** A horizontal, forward-facing arc; attached to the pooled moving projectile. */
export function crescentMesh(parent:Entity){
 for(let i=0;i<18;i++){
  const a=-1.25+i/18*2.5,b=-1.25+(i+1)/18*2.5,e=segment(parent,gold)
  line(e,Vector3.create(Math.sin(a)*1.05,0,Math.cos(a)*.7),Vector3.create(Math.sin(b)*1.05,0,Math.cos(b)*.7),.04+.09*Math.sin((i+.5)/18*Math.PI))
 }
}

export function spectralSwordTrail(parent:Entity){
 for(let i=0;i<3;i++){
  const e=segment(parent,blue),x=(i-1)*.09
  line(e,Vector3.create(x,0,-1.6),Vector3.create(x,0,.2),i===1?.075:.025)
 }
}
