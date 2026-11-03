import { Animator, engine, Entity, GltfContainer, Transform } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { fxMagicBurst, fxSound } from './combatFx'
import { Color4 } from '@dcl/sdk/math'
import { isHeadless } from './multiplayer'
const birds=new Map<number,{entity:Entity;target:()=>Vector3|undefined;age:number;life:number;dive:number;pending:number;depart:boolean;clip:string;last:Vector3}>()
let started=false
export function clearHunterBirds(){for(const b of birds.values())engine.removeEntity(b.entity);birds.clear()}
export function hunterBird(key:number,target:()=>Vector3|undefined,seconds:number){
 if(isHeadless())return
 const previous=birds.get(key);if(previous)engine.removeEntity(previous.entity)
 if(birds.size>=16){const first=birds.keys().next().value;if(first!==undefined){engine.removeEntity(birds.get(first)!.entity);birds.delete(first)}}
 const at=target();if(!at)return
 const entity=engine.addEntity();Transform.create(entity,{position:Vector3.add(at,Vector3.create(0,2,0)),scale:Vector3.create(1.5,1.5,1.5)})
 GltfContainer.create(entity,{src:'models/kits/coast/coast_gull.glb',visibleMeshesCollisionMask:0,invisibleMeshesCollisionMask:0})
 Animator.create(entity,{states:[{clip:'flap',playing:false,loop:true,speed:1},{clip:'glide',playing:true,loop:true,speed:1}]})
 birds.set(key,{entity,target,age:0,life:seconds,dive:-1,pending:0,depart:false,clip:'glide',last:Vector3.clone(at)})
 if(!started){started=true;engine.addSystem(update)}
}
export function hunterDive(key:number,last:boolean){const b=birds.get(key);if(b){b.pending=Math.min(3,b.pending+1);b.depart=b.depart||last}}
function update(dt:number){
 if(!Number.isFinite(dt)||dt<=0)return
 for(const [key,b] of birds){b.age+=dt;const target=b.target();if(!target||b.age>=b.life){engine.removeEntity(b.entity);birds.delete(key);continue}
 if(b.dive<0&&b.pending>0){b.pending--;b.dive=0;fxSound('gull_cry',.25)}
 b.last=Vector3.clone(target);const a=b.age*3,offset=Vector3.create(Math.sin(a)*.85,2.3,Math.cos(a)*.85)
 if(b.dive>=0){const old=b.dive;b.dive+=dt;if(old<.225&&b.dive>=.225)fxMagicBurst(Vector3.add(target,Vector3.create(0,.7,0)),Color4.create(.3,1,.65,1),.35);const t=Math.min(1,b.dive/.45),down=Math.sin(t*Math.PI);offset.x*=1-down;offset.z*=1-down;offset.y-=down*1.7;if(t>=1){if(b.depart&&b.pending===0){engine.removeEntity(b.entity);birds.delete(key);continue}b.dive=-1}}
 const tr=Transform.getMutable(b.entity),next=Vector3.add(target,offset),delta=Vector3.subtract(next,tr.position),flat=Math.hypot(delta.x,delta.z);if(flat>.0001){const yaw=Math.atan2(delta.x,delta.z)*180/Math.PI,pitch=b.dive>=0?Math.max(-20,Math.min(20,-Math.atan2(delta.y,flat)*180/Math.PI)):0;tr.rotation=Quaternion.fromEulerDegrees(pitch,yaw,0)}tr.position=next
 const clip=b.dive>=0?'flap':'glide';if(clip!==b.clip){b.clip=clip;Animator.playSingleAnimation(b.entity,clip,true)}
 }
}
