import { engine, Entity, Transform, MeshRenderer, Material, GltfContainer } from '@dcl/sdk/ecs'
import { Vector3, Quaternion, Color3, Color4 } from '@dcl/sdk/math'
import { isHeadless } from './multiplayer'
import { skillById } from './shared/skills'
// Bounded visual-only effects. Shared combat code owns all damage and timing.
type Effect={root:Entity;parts:Entity[];id:string;age:number;life:number;radius:number;follow?:()=>Vector3|undefined}
const active:Effect[]=[]
let installed=false
function remove(i:number){const f=active[i];for(const p of f.parts)engine.removeEntity(p);engine.removeEntity(f.root);active.splice(i,1)}
export function clearStrikerFx(){while(active.length)remove(active.length-1)}
export function strikerFx(id:string,at:Vector3,radius=1,life=.7,follow?:()=>Vector3|undefined){
 if(isHeadless())return
 if(!installed){installed=true;engine.addSystem(update)}
 if(active.length>=16)remove(0)
 const root=engine.addEntity();Transform.create(root,{position:Vector3.clone(at)})
 const parts:Entity[]=[],c=skillById(id==='meteor_impact'?'meteor_strike':id)?.color??[.6,.5,1]
 const crystal=['frost_nova','crystal_ward'].includes(id)
 const count=id==='meteor_strike'?9:id==='cataclysm'?16:id==='aurora'?12:8
 for(let i=0;i<count;i++){
  const p=engine.addEntity();parts.push(p);Transform.create(p,{parent:root,scale:Vector3.Zero()})
  if(id==='meteor_strike'&&i===0||crystal&&i%2===0)GltfContainer.create(p,{src:id==='meteor_strike'?'models/fx/striker/meteor.glb':'models/fx/striker/ice-shard.glb',visibleMeshesCollisionMask:0,invisibleMeshesCollisionMask:0})
  else {
   if(id==='meteor_strike'&&i===0||id==='cinder_orb')MeshRenderer.setSphere(p);else MeshRenderer.setBox(p)
   Material.setPbrMaterial(p,{albedoColor:Color4.create(c[0],c[1],c[2],1),emissiveColor:Color3.create(c[0],c[1],c[2]),emissiveIntensity:2,castShadows:false})
  }
 }
 active.push({root,parts,id,age:0,life,radius,follow})
}
function update(dt:number){
 for(let j=active.length-1;j>=0;j--){const f=active[j];f.age+=dt;if(f.age>=f.life){remove(j);continue}
 const pos=f.follow?.();if(pos)Transform.getMutable(f.root).position=Vector3.clone(pos)
 const t=f.age/f.life,fade=Math.min(1,(1-t)*5),n=f.parts.length
 for(let i=0;i<n;i++){
  const tr=Transform.getMutable(f.parts[i]),a=i/n*Math.PI*2,spin=a+f.age*2,r=f.radius
  let x=Math.sin(a)*r*t,z=Math.cos(a)*r*t,y=.2,sx=.08,sy=.7,sz=.08
  switch(f.id){
   case 'frost_nova':x=Math.sin(a)*r*Math.sqrt((i+1)/n);z=Math.cos(a)*r*Math.sqrt((i+1)/n);y=4*(1-t);sx=sz=.9;sy=1.5;break
   case 'meteor_strike':
    if(i===0){x=z=0;y=5*Math.pow(1-t,3);sx=sy=sz=1.1*(1-t*.6)}else{y=.15+Math.sin(t*Math.PI)*.9;sx=sz=.15;sy=.5}break
   case 'cataclysm':x=Math.sin(a)*r*Math.sqrt((i+1)/n);z=Math.cos(a)*r*Math.sqrt((i+1)/n);y=2.5*(1-t)+.15;sx=sz=.07;sy=2.5;tr.rotation=Quaternion.fromEulerDegrees(i%2?30:-30,0,i%2?20:-20);break
   case 'fire_circle':x=Math.sin(a)*r*.8;z=Math.cos(a)*r*.8;y=.25+t*.9;sx=sz=.15;sy=.8*(1-t);break
   case 'crystal_ward':case 'arcane_shield':
    x=Math.sin(spin)*1.1;z=Math.cos(spin)*1.1;y=1+Math.sin(spin*2)*.3;sx=sz=.18;sy=f.id==='crystal_ward'?.55:.8;break
   case 'mend':case 'renewal':case 'aurora':
    x=Math.sin(spin)*(.6+t*.4);z=Math.cos(spin)*(.6+t*.4);y=t*2.4;sx=sz=.1;sy=f.id==='aurora'?.6:.25;break
   case 'cinder_orb':case 'winterfall':case 'spellweave': x=Math.sin(spin)*.7;z=Math.cos(spin)*.7;y=1.7+Math.sin(a*2)*.25;sx=sz=.12;sy=.35;break
   case 'arcane_lance':case 'star_lance':y=.1+Math.sin(a)*t;sy=.12;sz=f.id==='star_lance'?.9:.5;break
   default:y=Math.sin(t*Math.PI)*.6;sx=sz=.12;sy=.35
  }
  tr.position=Vector3.create(x,y,z);tr.scale=Vector3.create(sx*fade,sy*fade,sz*fade)
 }
 }
}
