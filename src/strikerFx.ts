import { Vector3 } from '@dcl/sdk/math'
import { classBurst, classPillar, classShock, paletteOf } from './classFx'
import { skillById } from './shared/skills'

/**
 * A Striker spell reaching a body, in the spell's own colour: streaks thrown
 * out of the hit and, for one that bursts, the ring of the blast. With
 * `follow` it is a spell settling on a hero instead. The big spells have their
 * own effects (src/strikerCoreFx.ts). Visual only.
 */
export function strikerFx(id:string,at:Vector3,radius=1,life=.7,follow?:()=>Vector3|undefined){
 const c=skillById(id)?.color??[.6,.5,1],palette=paletteOf(c[0],c[1],c[2])
 if(follow){classPillar(at,palette,.6,2.8,Math.min(1.2,life));return}
 classBurst(at,Math.max(.9,radius*1.5),palette,Math.min(.5,life))
 if(radius>1)classShock(Vector3.create(at.x,at.y-1,at.z),radius,palette,.45)
}
