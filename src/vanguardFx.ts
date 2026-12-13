import { engine, Entity, Material, MeshRenderer, Transform } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { classBurst, classLance, classPillar, classShock, classSlash, GOLD, HEAL, STEEL } from './classFx'

// The Vanguard's strikes, drawn with the shared class effects (src/classFx.ts):
// a ring is a shock racing out, a sweep a layered crescent, a thrust a spear of
// light, a blow a burst of streaks. Visual only.
type Shape='ring'|'sweep'|'thrust'|'impact'|'heal'|'shards'
const gold=Color4.create(1,.72,.24,1),pale=Color4.create(1,.95,.75,1),blue=Color4.create(.4,.78,1,1)
function segment(parent:Entity,color:Color4,glow=2){
 const e=engine.addEntity();Transform.create(e,{parent});MeshRenderer.setBox(e)
 Material.setPbrMaterial(e,{albedoColor:color,emissiveColor:Color3.create(color.r,color.g,color.b),emissiveIntensity:glow,castShadows:false})
 return e
}
function line(e:Entity,a:Vector3,b:Vector3,width:number){
 const t=Transform.getMutable(e);t.position=Vector3.scale(Vector3.add(a,b),.5)
 t.rotation=Quaternion.fromLookAt(a,b);t.scale=Vector3.create(width,width,Math.max(.001,Vector3.distance(a,b)))
}
/** `at` is the floor under the effect; `cool` draws it in Steel Tempest's blue. */
export function vanguardFx(shape:Shape,at:Vector3,size=1,yaw=0,life=.55,cool=false){
 const palette=cool?STEEL:GOLD
 if(shape==='ring')classShock(at,size,palette,life)
 else if(shape==='sweep')classSlash(at,yaw,size,180,palette)
 else if(shape==='thrust')classLance(at,yaw,size,palette,life)
 else if(shape==='heal')classPillar(at,HEAL,.65,2.6,Math.min(1,life))
 else{
  classBurst(Vector3.create(at.x,at.y+1,at.z),size*1.3,palette,life)
  if(shape==='shards')classShock(at,size,palette)
 }
}

/** A horizontal, forward-facing arc; attached to the pooled moving projectile. */
export function crescentMesh(parent:Entity){
 for(let i=0;i<18;i++){
  const a=-1.25+i/18*2.5,b=-1.25+(i+1)/18*2.5,taper=Math.sin((i+.5)/18*Math.PI)
  line(segment(parent,gold),Vector3.create(Math.sin(a)*1.05,0,Math.cos(a)*.7),Vector3.create(Math.sin(b)*1.05,0,Math.cos(b)*.7),.04+.09*taper)
  // The cutting edge: a hot pale line along the front of the gold.
  line(segment(parent,pale,3.4),Vector3.create(Math.sin(a)*1.12,0,Math.cos(a)*.78),Vector3.create(Math.sin(b)*1.12,0,Math.cos(b)*.78),.012+.03*taper)
 }
}

export function spectralSwordTrail(parent:Entity){
 for(let i=0;i<3;i++){
  const e=segment(parent,blue),x=(i-1)*.09
  line(e,Vector3.create(x,0,-1.6),Vector3.create(x,0,.2),i===1?.075:.025)
 }
}
