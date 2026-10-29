import { engine, Entity, Transform, MeshRenderer, Material, MaterialTransparencyMode } from '@dcl/sdk/ecs'
import { Vector3, Quaternion, Color3, Color4 } from '@dcl/sdk/math'
// One transparent atlas plane per impact. Bounded concurrency, no colliders or camera movement.
const active:Array<{entity:Entity;age:number;frame:number;duration:number}>=[]
let initialized=false
function uv(frame:number){const inset=.002,u=frame%4/4+inset,v=1-Math.floor(frame/4)/4-inset,r=u+.25-2*inset,b=v-.25+2*inset;return [u,b,r,b,r,v,u,v,u,b,r,b,r,v,u,v]}
export function clearGroundFractures(){for(const a of active)engine.removeEntity(a.entity);active.length=0}
export function groundFracture(at:Vector3,radius:number,duration=3.2){
 if(active.length>=4)engine.removeEntity(active.shift()!.entity)
 const entity=engine.addEntity()
 Transform.create(entity,{position:Vector3.create(at.x,at.y+.09,at.z),rotation:Quaternion.fromEulerDegrees(90,0,0),scale:Vector3.create(radius*2,radius*2,1)})
 MeshRenderer.setPlane(entity,uv(0))
 const texture=Material.Texture.Common({src:'images/fx/heavenbreaker-sigil-v2.png'})
 Material.setPbrMaterial(entity,{texture,emissiveTexture:texture,albedoColor:Color4.White(),emissiveColor:Color3.create(1,.75,.35),emissiveIntensity:1.2,roughness:1,metallic:0,transparencyMode:MaterialTransparencyMode.MTM_ALPHA_BLEND,castShadows:false})
 active.push({entity,age:0,frame:0,duration})
 if(initialized)return
 initialized=true
 engine.addSystem((dt:number)=>{
  for(let i=active.length-1;i>=0;i--){const a=active[i];a.age+=dt;const duration=a.duration
   if(a.age>=duration){engine.removeEntity(a.entity);active.splice(i,1);continue}
   // Sigil illumination, sustained glow, then fading rune strokes.
   const frame=a.age<.65?Math.min(7,Math.floor(a.age*12)):a.age<duration-1.2?8+Math.floor(a.age*3)%4:Math.min(15,12+Math.floor((a.age-(duration-1.2))/.3))
   if(frame!==a.frame){MeshRenderer.setPlane(a.entity,uv(frame));a.frame=frame}
   const material=Material.getMutable(a.entity).material
   if(material?.$case==='pbr'){material.pbr.albedoColor=Color4.create(1,1,1,Math.min(1,(duration-a.age)/.6));material.pbr.emissiveIntensity=Math.max(.05,1.2*Math.min(1,(duration-a.age)/1.2))}
  }
 })
}
