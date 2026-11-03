import { pooledLightning, stormStrike, resetStormFx } from './stormFx'
import { engine, Entity, Transform, MeshRenderer, GltfContainer, Material, Billboard, BillboardMode, MaterialTransparencyMode } from '@dcl/sdk/ecs'
import { Vector3, Quaternion, Color3, Color4 } from '@dcl/sdk/math'
type Fx={root:Entity;parts:Entity[];age:number;life:number;kind:string;radius?:number;trail?:Vector3[];sample?:number;follow?:()=>Vector3|undefined}
const effects:Fx[]=[]
let installed=false
function drop(i:number){const f=effects[i];for(const e of f.parts)engine.removeEntity(e);engine.removeEntity(f.root);effects.splice(i,1)}
export function clearStrikerCoreFx(){resetStormFx();thunderQueue.length=0;while(effects.length)drop(effects.length-1)}
function begin(kind:string,at:Vector3,life:number,follow?:()=>Vector3|undefined){if(!installed){installed=true;engine.addSystem(tick)}if(effects.length>=28){const transient=effects.findIndex(f=>f.life<=2.5);drop(transient>=0?transient:0)}const root=engine.addEntity();Transform.create(root,{position:at});const f:Fx={root,parts:[],age:0,life,kind,follow};effects.push(f);return f}
function part(f:Fx,pos:Vector3,scale:Vector3,color:Color3,alpha=1){const e=engine.addEntity();f.parts.push(e);Transform.create(e,{parent:f.root,position:pos,scale});MeshRenderer.setBox(e);Material.setPbrMaterial(e,{albedoColor:Color4.create(color.r,color.g,color.b,alpha),emissiveColor:color,emissiveIntensity:2,transparencyMode:alpha<1?MaterialTransparencyMode.MTM_ALPHA_BLEND:MaterialTransparencyMode.MTM_OPAQUE,castShadows:false});return e}
function line(f:Fx,a:Vector3,b:Vector3,width:number,color:Color3){const d=Vector3.subtract(b,a);const e=part(f,Vector3.scale(Vector3.add(a,b),.5),Vector3.create(width,width,Vector3.length(d)),color);Transform.getMutable(e).rotation=Quaternion.fromLookAt(Vector3.Zero(),d)}
export function chainLightning(from:Vector3,to:Vector3,life=.32){pooledLightning(from,to,life)}
export function healingPlus(at:Vector3,follow?:()=>Vector3|undefined){
 // Translate to head height in world space BEFORE the billboard rotates its children.
 const head=()=>{const p=follow?.()??at;return Vector3.create(p.x,p.y+2.5,p.z)}
 for(let i=effects.length-1;i>=0;i--){const old=effects[i];if(old.kind==='heal'&&Vector3.distance(Transform.get(old.root).position,head())<.7)drop(i)}
 const f=begin('heal',head(),2,head);Billboard.create(f.root,{billboardMode:BillboardMode.BM_ALL});part(f,Vector3.Zero(),Vector3.create(.6,.16,.04),Color3.create(.1,1,.3));part(f,Vector3.Zero(),Vector3.create(.16,.6,.04),Color3.create(.1,1,.3))
}
export function mendPulse(at:Vector3){const f=begin('mend',at,.9);for(let i=0;i<12;i++){const a=i*Math.PI/6;part(f,Vector3.create(Math.cos(a)*.6,.15,Math.sin(a)*.6),Vector3.create(.06,.15,.06),Color3.create(.1,1,.4))}}

export function surgeDome(at:Vector3,life:number,follow:()=>Vector3|undefined){const f=begin('dome',at,life,follow),r=1.15;const sphere=part(f,Vector3.create(0,.1,0),Vector3.create(r*2,r*2,r*2),Color3.create(.5,.08,.9),.1);MeshRenderer.setSphere(sphere)
 // Hexagonal cells curved onto the upper hemisphere.
 for(let row=0;row<3;row++){const phi=.25+row*.42,count=row===2?4:8;for(let col=0;col<count;col++){const theta=col/count*Math.PI*2+(row%2)*.3;const n=Vector3.create(Math.cos(theta)*Math.cos(phi),Math.sin(phi),Math.sin(theta)*Math.cos(phi));const tangent=Vector3.create(-Math.sin(theta),0,Math.cos(theta)),up=Vector3.cross(n,tangent);const center=Vector3.scale(n,r);let prev:Vector3|undefined,first:Vector3|undefined;for(let k=0;k<=6;k++){const a=k*Math.PI/3;const v=Vector3.normalize(Vector3.add(center,Vector3.add(Vector3.scale(tangent,Math.cos(a)*.25),Vector3.scale(up,Math.sin(a)*.25))));const p=Vector3.add(Vector3.scale(v,r),Vector3.create(0,.1,0));if(prev)line(f,prev,p,.018,Color3.create(.7,.2,1));else first=p;prev=p}}}}
function flameUvs(frame:number){const u=(frame%8)/8,v=1-Math.floor(frame/8)/8,p=.001;return [u+p,v-.125+p,u+p,v-p,u+.125-p,v-p,u+.125-p,v-.125+p]}
export function fireRing(at:Vector3,radius:number,life:number,connected=false){const f=begin('fire',at,life);const width=connected?Math.max(.9,2*Math.PI*radius/28*1.45):.9;for(let i=0;i<28;i++){const a=i/28*Math.PI*2,e=engine.addEntity();f.parts.push(e);Transform.create(e,{parent:f.root,position:Vector3.create(Math.cos(a)*radius,.65,Math.sin(a)*radius),scale:Vector3.create(width,1.3,1)});MeshRenderer.setPlane(e,flameUvs(i*2));Billboard.create(e,{billboardMode:BillboardMode.BM_Y});Material.setPbrMaterial(e,{texture:Material.Texture.Common({src:'images/fx/fire_sheet.png'}),emissiveTexture:Material.Texture.Common({src:'images/fx/fire_sheet.png'}),emissiveColor:Color3.White(),emissiveIntensity:1.5,albedoColor:Color4.White(),transparencyMode:MaterialTransparencyMode.MTM_ALPHA_BLEND,castShadows:false})}}

export function renewalAura(at:Vector3,radius:number){const f=begin('renewal',at,1.6);f.radius=radius;for(let i=0;i<40;i++){const a=i/40*Math.PI*2,b=(i+1)/40*Math.PI*2;line(f,Vector3.create(Math.cos(a),.08,Math.sin(a)),Vector3.create(Math.cos(b),.08,Math.sin(b)),.045,Color3.create(.05,1,.3))}}
export function spellweaveAura(at:Vector3,life:number,follow:()=>Vector3|undefined){const f=begin('spellweave',at,life,follow);for(let i=0;i<24;i++){const a=i/24*Math.PI*2;const e=part(f,Vector3.create(Math.cos(a)*.8,.15,Math.sin(a)*.8),Vector3.create(.06,.3,.06),Color3.create(.65,.1,1));MeshRenderer.setSphere(e)}}
function flamePart(f:Fx,pos:Vector3,size:number){const e=part(f,pos,Vector3.create(size,size*1.6,1),Color3.White());MeshRenderer.setPlane(e,flameUvs(0));Billboard.create(e,{billboardMode:BillboardMode.BM_ALL});Material.setPbrMaterial(e,{texture:Material.Texture.Common({src:'images/fx/fire_sheet.png'}),emissiveTexture:Material.Texture.Common({src:'images/fx/fire_sheet.png'}),emissiveColor:Color3.White(),emissiveIntensity:2,transparencyMode:MaterialTransparencyMode.MTM_ALPHA_BLEND,castShadows:false});return e}
export function meteorFall(at:Vector3,seconds:number){const f=begin('meteor',at,seconds);const rock=engine.addEntity();f.parts.push(rock);Transform.create(rock,{parent:f.root,scale:Vector3.create(2.6,2.6,2.6)});GltfContainer.create(rock,{src:'models/fx/striker/meteor.glb',visibleMeshesCollisionMask:0,invisibleMeshesCollisionMask:0});for(let i=0;i<7;i++)flamePart(f,Vector3.Zero(),2-i*.15)}
export function meteorExplosion(at:Vector3,radius:number){const f=begin('explosion',at,1.1);f.radius=radius;for(let i=0;i<20;i++)flamePart(f,Vector3.Zero(),1.5);const embers=begin('embers',at,2.5);embers.radius=radius;for(let i=0;i<32;i++)part(embers,Vector3.Zero(),Vector3.create(.07,.12,.07),Color3.create(1,.3,.03));fireRing(at,radius,1.5)}

// Short, bounded visual queue gives chained hits a readable travel order.
const thunderQueue:{from:Vector3;to:Vector3;delay:number}[]=[]
export function thunderArc(from:Vector3,to:Vector3,delay=0){
 if(delay>0){if(thunderQueue.length<48)thunderQueue.push({from:Vector3.clone(from),to:Vector3.clone(to),delay});return}
 chainLightning(from,to,.18)
 const f=begin('thunder-hit',to,.22)
 for(let i=0;i<6;i++){const a=i*Math.PI/3;line(f,Vector3.Zero(),Vector3.create(Math.cos(a)*.45,Math.sin(a)*.45,.05),.035,Color3.create(.65,.9,1))}
}
export function auroraHeal(at:Vector3,follow?:()=>Vector3|undefined){renewalAura(at,1.8);healingPlus(at,follow)}
export function emberRushAura(at:Vector3,life:number,follow:()=>Vector3|undefined){const f=begin('ember-rush',at,life,follow);f.trail=[Vector3.clone(at)];for(let i=0;i<16;i++)flamePart(f,Vector3.Zero(),.45)}
export function winterVolley(at:Vector3,radius:number,life:number){const warning=begin('winter-warning',at,life);warning.radius=radius;for(let i=0;i<12;i++){const a=i*2.4,r=radius*Math.sqrt((i+.5)/12)*.92;const e=part(warning,Vector3.create(Math.cos(a)*r,.04,Math.sin(a)*r),Vector3.create(.35,.025,.35),Color3.create(.15,.65,1),.45);MeshRenderer.setSphere(e)}const f=begin('winter-fall',at,life);f.radius=radius;for(let i=0;i<12;i++){const e=engine.addEntity();f.parts.push(e);Transform.create(e,{parent:f.root,scale:Vector3.create(1.5,2.8,1.5),rotation:Quaternion.fromEulerDegrees(180,0,0)});GltfContainer.create(e,{src:'models/fx/striker/ice-shard.glb',visibleMeshesCollisionMask:0,invisibleMeshesCollisionMask:0})}}
export function winterImpact(at:Vector3,radius:number){const f=begin('winter-impact',at,.5);f.radius=radius;for(let i=0;i<24;i++)part(f,Vector3.Zero(),Vector3.create(.09,.16,.09),Color3.create(.4,.9,1))}


export function frozenGround(at:Vector3,radius:number,life:number){
 const f=begin('frozen-ground',at,life);f.radius=radius;
 // Overlapping low, faceted ice patches follow the circular footprint.
 for(let i=0;i<19;i++){const a=i*2.4,r=i===0?0:radius*.7*Math.sqrt(i/18);const e=part(f,Vector3.create(Math.cos(a)*r,.025+i*.001,Math.sin(a)*r),Vector3.create(radius*.65,.035,radius*.65),Color3.create(.12,.5,.65),.42);MeshRenderer.setSphere(e)}
 for(let i=0;i<8;i++){const a=i*Math.PI/4,e=engine.addEntity();f.parts.push(e);Transform.create(e,{parent:f.root,position:Vector3.create(Math.cos(a)*radius*.9,.35,Math.sin(a)*radius*.9),scale:Vector3.create(.65,1.3,.65),rotation:Quaternion.fromEulerDegrees(0,i*45,15)});GltfContainer.create(e,{src:'models/fx/striker/ice-shard.glb',visibleMeshesCollisionMask:0,invisibleMeshesCollisionMask:0})}
}
export function sanctuary(at:Vector3,life:number,follow:()=>Vector3|undefined){
 healingPlus(at,follow);renewalAura(at,2);
 const f=begin('sanctuary',at,life,follow);
 for(let i=0;i<6;i++){const a=i*Math.PI/3,e=part(f,Vector3.create(Math.cos(a)*.9,1,Math.sin(a)*.9),Vector3.create(.35,1.6,.08),Color3.create(.25,1,.65),.3);Transform.getMutable(e).rotation=Quaternion.fromEulerDegrees(0,-i*60,0)}
}
function setArcSegment(entity:Entity,a:Vector3,b:Vector3,width:number){const tr=Transform.getMutable(entity),d=Vector3.subtract(b,a);tr.position=Vector3.scale(Vector3.add(a,b),.5);tr.rotation=Quaternion.fromLookAt(Vector3.Zero(),d);tr.scale=Vector3.create(width,width,Math.max(.001,Vector3.length(d)))}
export function stormRush(at:Vector3,life:number,follow:()=>Vector3|undefined){
 const f=begin('storm-rush',at,life,follow);f.trail=[Vector3.clone(at)];f.sample=0;
 // Three jagged arcs encircle the body; twelve dual-core links form the wake.
 for(let i=0;i<72;i++)part(f,Vector3.Zero(),Vector3.Zero(),i%2?Color3.create(.8,.95,1):Color3.create(.08,.35,1))
}
function cataclysmFire(at:Vector3,radius:number,life:number){
 const f=begin('cataclysm-fire',at,life);f.radius=radius;
 for(let i=0;i<64;i++){const a=i/64*Math.PI*2,b=(i+1)/64*Math.PI*2;line(f,Vector3.create(Math.cos(a)*radius,.1,Math.sin(a)*radius),Vector3.create(Math.cos(b)*radius,.1,Math.sin(b)*radius),.12,Color3.create(1,.16,.015))}
 // Keep the continuous perimeter; omit the sprite planes that appeared as dotted rows.
}
export function cataclysmStorm(at:Vector3,radius:number,life:number){
 const f=begin('storm-cloud',at,life);f.radius=radius;
 // A broken annulus leaves the center readable from the overhead game camera.
 for(let i=0;i<18;i++){const a=i/18*Math.PI*2,r=radius*(i%2?.85:1.05),e=part(f,Vector3.create(Math.cos(a)*r,3.6+(i%3)*.3,Math.sin(a)*r),Vector3.create(2.6, .65+(i%3)*.2,1.7),Color3.create(.08,.1,.17),.28);MeshRenderer.setSphere(e);Material.setPbrMaterial(e,{albedoColor:Color4.create(.2,.23,.3,.72),emissiveColor:Color3.create(.12,.16,.25),emissiveIntensity:.45,roughness:1,transparencyMode:MaterialTransparencyMode.MTM_ALPHA_BLEND,castShadows:false})}
 const sigil=begin('cataclysm-sigil',at,life),r=radius*.32,c=Color3.create(1,.65,.12);
 const point=(a:number,reach:number)=>Vector3.create(Math.cos(a)*reach,.055,Math.sin(a)*reach);
 for(let i=0;i<32;i++)line(sigil,point(i/32*Math.PI*2,r),point((i+1)/32*Math.PI*2,r),.035,c);
 // Interlocked triangles and six outward rune marks form the central seal.
 for(let i=0;i<6;i++){const a=i*Math.PI/3;line(sigil,point(a,r*.8),point(a+Math.PI*2/3,r*.8),.045,c);line(sigil,point(a,r*1.08),point(a,r*1.22),.05,c)}
 cataclysmFire(at,radius,life);
}
export function starTrail(from:Vector3,to:Vector3){const f=begin('star-trail',from,.25);const d=Vector3.subtract(to,from);line(f,Vector3.Zero(),d,.045,Color3.create(1,.8,.35));for(let i=0;i<3;i++){const p=Vector3.scale(d,i/3);line(f,Vector3.add(p,Vector3.create(-.12,0,0)),Vector3.add(p,Vector3.create(.12,0,0)),.025,Color3.create(1,1,.8));line(f,Vector3.add(p,Vector3.create(0,-.12,0)),Vector3.add(p,Vector3.create(0,.12,0)),.025,Color3.create(1,1,.8))}}
// Adapted from Synty FX_LightningStrike_01: bolt .2-.4s, sparks .5-.8s, dust .2-1s.
export function cataclysmPulse(at:Vector3,radius:number,opening:boolean){
 if(opening)meteorExplosion(at,radius)
 const f=begin('cataclysm-pulse',at,.55);f.radius=radius;
 for(let i=0;i<32;i++){const a=i/32*Math.PI*2,b=(i+1)/32*Math.PI*2;line(f,Vector3.create(Math.cos(a),.12,Math.sin(a)),Vector3.create(Math.cos(b),.12,Math.sin(b)),.018,Color3.create(1,.25,.05))}
 for(let i=0;i<3;i++){const a=Math.random()*Math.PI*2,r=Math.random()*radius;const p=Vector3.add(at,Vector3.create(Math.cos(a)*r,.2,Math.sin(a)*r));stormStrike(p)}
}

function tick(dt:number){for(let q=thunderQueue.length-1;q>=0;q--){const hit=thunderQueue[q];hit.delay-=dt;if(hit.delay<=0){thunderQueue.splice(q,1);thunderArc(hit.from,hit.to)}}for(let i=effects.length-1;i>=0;i--){const f=effects[i];f.age+=dt;if(f.age>=f.life){drop(i);continue}const at=f.follow?.();if(f.follow&&!at){drop(i);continue}if(at)Transform.getMutable(f.root).position=Vector3.clone(at);const fade=Math.min(1,(f.life-f.age)*5);if(f.kind==='synty-strike'){
 f.parts.forEach((e,j)=>{const tr=Transform.getMutable(e),t=f.age;
 if(j===0){const alpha=t<.3?Math.max(0,1-t/.3):0;tr.scale.x=.85*(1+.12*Math.sin(t*90));const m=Material.getMutable(e);if(m.material?.$case==='pbr')m.material.pbr.albedoColor=Color4.create(.6,.8,1,alpha)}
 else if(j===1){tr.scale=Vector3.Zero()}else if(j<10){const a=(j-2)*Math.PI/4,r=.4+t*1.5;setArcSegment(e,Vector3.create(Math.cos(a)*r*.3,.08,Math.sin(a)*r*.3),Vector3.create(Math.cos(a)*r,.08,Math.sin(a)*r),.025*Math.max(0,1-t/.2))}
 else if(j<22){const n=j-10,a=n*Math.PI/6,speed=1+(n%4)*1.4,life=.5+(n%4)*.1;tr.position=Vector3.create(Math.cos(a)*speed*t,.1+2*t-3*t*t,Math.sin(a)*speed*t);const size=t<life?.035*(1-t/life):0;tr.scale=Vector3.create(size,size,size*2.5)}
 else {const n=j-22,a=n*Math.PI/3,r=t*1.8;tr.position=Vector3.create(Math.cos(a)*r,.1+t*.25,Math.sin(a)*r);const size=.1+t*.45;tr.scale=Vector3.create(size,size*.5,size);const m=Material.getMutable(e);if(m.material?.$case==='pbr')m.material.pbr.albedoColor=Color4.create(.2,.23,.28,.3*(1-t))}
 })
 }else if(f.kind==='cataclysm-fire'){
 f.parts.forEach((e,j)=>{const tr=Transform.getMutable(e);if(j<64){tr.scale.x=.12*fade;tr.scale.y=(.12+.06*Math.sin(f.age*5+j*.4))*fade}else{const h=(.65+.35*Math.sin(f.age*4+j*.8)**2)*fade;tr.scale=Vector3.create(1.7*fade,h,1);tr.position.y=h*.5;MeshRenderer.setPlane(e,flameUvs((Math.floor(f.age*24)+j*3)%64))}})
 }else if(f.kind==='cataclysm-pulse'){const r=(f.radius??6)*Math.sqrt(f.age/f.life);Transform.getMutable(f.root).scale=Vector3.create(r,1,r)}else if(f.kind==='storm-cloud'){
 f.parts.forEach((e,j)=>{const tr=Transform.getMutable(e),a=j/18*Math.PI*2+f.age*.06,r=(f.radius??6)*(j%2?.85:1.05);tr.position=Vector3.create(Math.cos(a)*r,3.6+(j%3)*.3+Math.sin(f.age*1.4+j)*.08,Math.sin(a)*r);const m=Material.getMutable(e);if(m.material?.$case==='pbr'){const flash=Math.pow(Math.max(0,Math.sin(f.age*7+j*1.7)),16)*.12;m.material.pbr.albedoColor=Color4.create(.2+flash,.23+flash,.3+flash,.72*fade)}})
 }else if(f.kind==='strike-flash'){Transform.getMutable(f.root).scale=Vector3.create(fade,fade,fade)}else if(f.kind==='storm-rush'){
 const origin=Transform.get(f.root).position,trail=f.trail!;
 f.sample=(f.sample??0)+dt;
 if(f.sample>=.06){f.sample=0;trail.unshift(Vector3.clone(origin));if(trail.length>13)trail.pop()}
 // Rebuild endpoints at a restrained flicker rate, without allocating more entities.
 const phase=Math.floor(f.age*18);
 for(let arc=0;arc<3;arc++)for(let n=0;n<8;n++){
 const point=(k:number)=>{const a=k/8*Math.PI*2+arc*2.1+f.age*3,r=.72+.12*Math.sin(k*5+phase+arc);return Vector3.create(Math.cos(a)*r,.35+arc*.55+.18*Math.sin(k*3+phase),Math.sin(a)*r)};
 const j=(arc*8+n)*2;setArcSegment(f.parts[j],point(n),point(n+1),.045*fade);setArcSegment(f.parts[j+1],point(n),point(n+1),.014*fade)
 }
 for(let n=0;n<12;n++){const a=Vector3.subtract(trail[Math.min(n,trail.length-1)],origin),b=Vector3.subtract(trail[Math.min(n+1,trail.length-1)],origin),moving=Vector3.distance(a,b)>.02;a.y+=.25;b.y+=.25;if(moving){b.x+=Math.sin(n*7+phase)*.12;b.y+=Math.cos(n*3+phase)*.1}const w=moving?.055*(1-n/13)*fade:0;setArcSegment(f.parts[48+n*2],a,b,w);setArcSegment(f.parts[49+n*2],a,b,w*.3)}
 }else if(f.kind==='aurora-heal'){f.parts.forEach((e,j)=>{const a=j/16*Math.PI*2+f.age*.9,tr=Transform.getMutable(e);tr.position=Vector3.create(Math.cos(a)*(.7+f.age*.15),.5+f.age*.6,Math.sin(a)*(.7+f.age*.15));tr.scale.y=(.7+.4*Math.sin(f.age*3+j)**2)*fade}) }else if(f.kind==='ember-rush'){
 const origin=Transform.get(f.root).position,trail=f.trail!;
 // History stays in world space, so the fire remains behind a moving caster.
 if(Vector3.distance(origin,trail[0])>.16){trail.unshift(Vector3.clone(origin));if(trail.length>10)trail.pop()}
 const moving=trail.length>1&&Vector3.distance(origin,trail[trail.length-1])>.25;
 f.parts.forEach((e,j)=>{const tr=Transform.getMutable(e);if(j>=10){const a=(j-10)/6*Math.PI*2+f.age*2;tr.position=Vector3.create(Math.cos(a)*.65,.45,Math.sin(a)*.65);tr.scale=Vector3.create(.45*fade,.8*fade,1);MeshRenderer.setPlane(e,flameUvs((Math.floor(f.age*24)+j*5)%64));return}const pos=trail[Math.min(j,trail.length-1)];tr.position=Vector3.add(Vector3.subtract(pos,origin),Vector3.create(0,.25,0));const size=(moving?.55*(1-j/12):j===0?.35:0)*fade;tr.scale=Vector3.create(size,size*1.6,1);MeshRenderer.setPlane(e,flameUvs((Math.floor(f.age*24)+j*5)%64))});
 // Collapse old positions while standing still, avoiding a permanent fire trail.
 if(trail.length>1&&Math.floor(f.age*12)!==Math.floor((f.age-dt)*12))trail.pop()
}else if(f.kind==='winter-fall'||f.kind==='winter-impact'){const t=f.age/f.life,r=f.radius??4;f.parts.forEach((e,j)=>{const index=f.kind==='winter-impact'?Math.floor(j/2):j,a=index*2.4,reach=r*Math.sqrt((index+.5)/12)*.92+(f.kind==='winter-impact'?t*.5*(j%2?1:-1):0),tr=Transform.getMutable(e);tr.position=Vector3.create(Math.cos(a)*reach,f.kind==='winter-fall'?5*(1-t*t)+.3:.12+Math.sin(t*Math.PI)*.8,Math.sin(a)*reach);if(f.kind==='winter-impact')tr.scale=Vector3.create(.09*fade,.16*fade,.09*fade)})}else if(f.kind==='renewal'){const t=f.age/f.life,r=.5+(f.radius??4)*t;Transform.getMutable(f.root).scale=Vector3.create(r,1,r);for(const e of f.parts){const m=Material.getMutable(e);if(m.material?.$case==='pbr')m.material.pbr.albedoColor=Color4.create(.05,1,.3,1-t)}}else if(f.kind==='spellweave'){f.parts.forEach((e,j)=>{const a=j/24*Math.PI*2+f.age*2,tr=Transform.getMutable(e);tr.position=Vector3.create(Math.cos(a)*.85,.2+(j%6)/6*1.5+Math.sin(f.age*4+j)*.1,Math.sin(a)*.85);tr.scale.y=(.2+.15*Math.sin(f.age*5+j)**2)*fade})}else if(f.kind==='meteor'){const t=f.age/f.life,y=9*(1-t*t);f.parts.forEach((e,j)=>{const tr=Transform.getMutable(e);tr.position=Vector3.create(-2*(1-t),y+j*.55,0);if(j){MeshRenderer.setPlane(e,flameUvs((Math.floor(f.age*32)+j*5)%64));tr.scale.x=2-j*.15;tr.scale.y=(2-j*.15)*1.6}else tr.rotation=Quaternion.fromEulerDegrees(f.age*90,30,20)})}else if(f.kind==='explosion'||f.kind==='embers'){const t=f.age/f.life,r=f.radius??3;f.parts.forEach((e,j)=>{const a=j/f.parts.length*Math.PI*2,tr=Transform.getMutable(e),reach=r*Math.sqrt(t)*(.5+(j%5)*.1);tr.position=Vector3.create(Math.cos(a)*reach,f.kind==='embers'?.08+Math.sin(t*Math.PI)*(.2+(j%4)*.2):.4+Math.sin(t*Math.PI)*(1+(j%3)*.4),Math.sin(a)*reach);if(f.kind==='explosion'){MeshRenderer.setPlane(e,flameUvs((Math.floor(f.age*28)+j*3)%64));tr.scale=Vector3.create(1.8*fade,2.4*fade,1)}else tr.scale=Vector3.create(.07*fade,.12*fade,.07*fade)})}else if(f.kind==='fire'){f.parts.forEach((e,j)=>{const tr=Transform.getMutable(e),h=1.3*(1+.12*Math.sin(f.age*7+j*2));tr.scale.y=h*fade;tr.position.y=h*fade*.5;MeshRenderer.setPlane(e,flameUvs((Math.floor(f.age*24)+j*7)%64))})}else if(f.kind==='heal'){for(const e of f.parts)Transform.getMutable(e).position.y=f.age*.25}else if(f.kind==='mend'){for(const e of f.parts){const tr=Transform.getMutable(e);tr.position.y=.15+f.age*1.8;tr.scale.y=.15*fade}}else if(f.kind==='thunder-hit'){Transform.getMutable(f.root).scale=Vector3.create(fade,fade,fade)}else if(f.kind==='lightning'){Transform.getMutable(f.root).scale=Vector3.create(1,1,1)}}}
