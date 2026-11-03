// Original implementation informed by Titans of Genesis effect pooling techniques.
// No source or assets from that repository are included.
import { engine, Entity, Transform, MeshRenderer, Material, Billboard, BillboardMode, MaterialTransparencyMode } from '@dcl/sdk/ecs'
import { Vector3, Quaternion, Color3, Color4 } from '@dcl/sdk/math'

type Bolt = { parts: Entity[]; age: number; life: number }
type Particle = { entity: Entity; age: number; life: number; origin: Vector3; velocity: Vector3; smoke: boolean }
const bolts: Bolt[] = []
const particles: Particle[] = []
let ready = false, cursor = 0, sparkCursor = 0, smokeCursor = 0, materialClock = 0
function hide(e: Entity) { Transform.getMutable(e).scale = Vector3.Zero() }
function mesh(smoke = false): Entity {
  const e = engine.addEntity()
  Transform.create(e, { scale: Vector3.Zero() })
  if (smoke) { MeshRenderer.setPlane(e); Billboard.create(e, { billboardMode: BillboardMode.BM_ALL }) }
  else MeshRenderer.setBox(e)
  Material.setPbrMaterial(e, smoke ? {
    texture: Material.Texture.Common({ src: 'images/fx/smoke_01.png' }),
    albedoColor: Color4.create(.22,.26,.32,0), transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false
  } : { albedoColor: Color4.create(.65,.85,1,1), emissiveColor: Color3.create(.45,.7,1), emissiveIntensity: 3, castShadows: false })
  return e
}
export function initializeStormFx() {
  if (ready) return
  ready = true
  for (let b=0;b<12;b++) bolts.push({ parts: Array.from({length:20},()=>mesh()), age:0, life:0 })
  for (let i=0;i<66;i++) particles.push({entity:mesh(i>=48), age:0, life:0, origin:Vector3.Zero(), velocity:Vector3.Zero(), smoke:i>=48})
  engine.addSystem(update)
}
function segment(e: Entity, a: Vector3, b: Vector3, width: number) {
  const t=Transform.getMutable(e), d=Vector3.subtract(b,a)
  t.position=Vector3.scale(Vector3.add(a,b),.5)
  t.rotation=Quaternion.fromLookAt(Vector3.Zero(),d)
  t.scale=Vector3.create(width,width,Vector3.length(d))
}
export function pooledLightning(from: Vector3, to: Vector3, life=.3) {
  initializeStormFx()
  const bolt=bolts[cursor++%bolts.length]; bolt.age=0; bolt.life=life
  let last=from
  for(let i=0;i<10;i++) {
    const f=(i+1)/10, jitter=i===9?0:.32
    const next=Vector3.create(from.x+(to.x-from.x)*f+(Math.random()-.5)*jitter,from.y+(to.y-from.y)*f+(Math.random()-.5)*jitter,from.z+(to.z-from.z)*f+(Math.random()-.5)*jitter)
    segment(bolt.parts[i],last,next,.045)
    // Fine offshoots, with no flat billboard covering the impact.
    const tip=Vector3.add(next,Vector3.create((Math.random()-.5)*.65,-.3,(Math.random()-.5)*.65))
    segment(bolt.parts[i+10],next,tip,i%3===0?.018:0)
    last=next
  }
}
export function stormStrike(at: Vector3) {
  pooledLightning(Vector3.add(at,Vector3.create(.35,4.2,0)),at,.32)
  for(let i=0;i<8;i++) {
    const p=particles[sparkCursor++%48], a=Math.random()*Math.PI*2, speed=1.4+Math.random()*2.5
    p.age=0;p.life=.45+Math.random()*.25;p.origin=Vector3.clone(at)
    p.velocity=Vector3.create(Math.cos(a)*speed,2+Math.random()*2,Math.sin(a)*speed)
  }
  for(let i=0;i<3;i++) {
    const p=particles[48+smokeCursor++%18]
    p.age=0;p.life=.9+Math.random()*.3;p.origin=Vector3.clone(at)
    p.velocity=Vector3.create((Math.random()-.5)*.7,.6,(Math.random()-.5)*.7)
  }
}
export function resetStormFx() {
  for(const b of bolts){b.life=0;b.parts.forEach(hide)}
  for(const p of particles){p.life=0;hide(p.entity)}
}
function update(dt:number) {
  materialClock+=dt;const paint=materialClock>=1/15;if(paint)materialClock=0
  for(const b of bolts) if(b.life>0) {
    b.age+=dt
    if(b.age>=b.life){b.life=0;b.parts.forEach(hide);continue}
    const fade=Math.max(0,1-b.age/b.life)
    b.parts.forEach((e,i)=>{const t=Transform.getMutable(e);t.scale.x=t.scale.y=(i<10?.045:i%3===1?.018:0)*fade})
  }
  for(const p of particles) if(p.life>0) {
    p.age+=dt;if(p.age>=p.life){p.life=0;hide(p.entity);continue}
    const t=Transform.getMutable(p.entity),a=p.age,fade=1-a/p.life
    t.position=Vector3.add(p.origin,Vector3.scale(p.velocity,a))
    if(!p.smoke)t.position.y-=4*a*a
    const size=p.smoke?.35+a*.9:.04*fade
    t.scale=Vector3.create(size,size,p.smoke?1:size*2.5)
    if(p.smoke&&paint){const m=Material.getMutable(p.entity);if(m.material?.$case==='pbr')m.material.pbr.albedoColor=Color4.create(.22,.26,.32,Math.min(1,a*10)*fade*.4)}
  }
}
