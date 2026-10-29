import {engine,Entity,MeshRenderer,Transform,Material,VisibilityComponent} from '@dcl/sdk/ecs'
import {Vector3,Quaternion,Color3,Color4} from '@dcl/sdk/math'
// Reusable short-lived bolt segments: bounded even with overlapping party ultimates.
const pool:Array<{entity:Entity;left:number}>=[]
let started=false,cursor=0
export function clearHeavenbreakerLightning(){for(const p of pool){p.left=0;VisibilityComponent.getMutable(p.entity).visible=false}}
function segment(a:Vector3,b:Vector3){
 let p=pool.find(p=>p.left<=0)
 if(!p&&pool.length<384){const entity=engine.addEntity();MeshRenderer.setBox(entity);Transform.create(entity);VisibilityComponent.create(entity,{visible:false});Material.setPbrMaterial(entity,{albedoColor:Color4.create(1,.94,.65,1),emissiveColor:Color3.create(1,.8,.3),emissiveIntensity:6,roughness:1,castShadows:false});p={entity,left:0};pool.push(p)}
 if(!p)p=pool[cursor++%pool.length]
 const t=Transform.getMutable(p.entity);t.position=Vector3.scale(Vector3.add(a,b),.5);t.rotation=Quaternion.lookRotation(Vector3.subtract(b,a),Vector3.Up());t.scale=Vector3.create(.045,.045,Math.max(.01,Vector3.distance(a,b)));p.left=.22;VisibilityComponent.getMutable(p.entity).visible=true
}
export function heavenbreakerLightning(from:Vector3,to:Vector3){
 if(!started){started=true;engine.addSystem((dt:number)=>{for(const p of pool)if(p.left>0){p.left-=dt;if(p.left<=0)VisibilityComponent.getMutable(p.entity).visible=false}})}
 let previous=from
 for(let i=1;i<=6;i++){const k=i/6;const point=Vector3.lerp(from,to,k);if(i<6){point.x+=(Math.random()-.5)*.65;point.y+=(Math.random()-.5)*.7;point.z+=(Math.random()-.5)*.65}segment(previous,point);previous=point}
}
