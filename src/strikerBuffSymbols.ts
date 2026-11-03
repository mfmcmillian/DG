import { engine, Entity, Transform, MeshRenderer, Material, Billboard, BillboardMode, TextShape, MaterialTransparencyMode } from '@dcl/sdk/ecs'
import { Vector3, Color3, Color4 } from '@dcl/sdk/math'
import { activeBuffs } from './heroVitals'
import { heroPosition, localAddress } from './multiplayer'
import { getPlayerCombatPose } from './playerCharacter'
const tiles:Record<string,number>={arcane_shield:0,spellweave:0,cinder_orb:1,winterfall:2,cataclysm:2,crystal_ward:3}
const texture='https://antrom-profile-assets.vercel.app/striker-symbols-v1.png'
type SymbolFx={owner:string;skill:string;root:Entity;icon:Entity;timer:Entity}
const symbols:SymbolFx[]=[]
function remove(i:number){const s=symbols[i];engine.removeEntity(s.icon);engine.removeEntity(s.timer);engine.removeEntity(s.root);symbols.splice(i,1)}
export function clearStrikerBuffSymbols(){while(symbols.length)remove(symbols.length-1)}
export function showStrikerBuffSymbol(owner:string,skill:string){
 if(tiles[skill]===undefined||symbols.some(s=>s.owner===owner&&s.skill===skill))return
 if(symbols.length>=96)remove(0)
 const root=engine.addEntity();Transform.create(root);Billboard.create(root,{billboardMode:BillboardMode.BM_ALL})
 const icon=engine.addEntity();Transform.create(icon,{parent:root,scale:Vector3.create(.42,.42,.42)})
 const tile=tiles[skill],u=tile%2*.5,v=1-Math.floor(tile/2)*.5,p=.005
 MeshRenderer.setPlane(icon,[u+p,v-.5+p,u+p,v-p,u+.5-p,v-p,u+.5-p,v-.5+p])
 Material.setPbrMaterial(icon,{texture:Material.Texture.Common({src:texture}),emissiveTexture:Material.Texture.Common({src:texture}),emissiveColor:Color3.White(),emissiveIntensity:1,transparencyMode:MaterialTransparencyMode.MTM_ALPHA_BLEND,castShadows:false})
 const timer=engine.addEntity();Transform.create(timer,{parent:root,position:Vector3.create(0,-.27,0)})
 TextShape.create(timer,{text:'',fontSize:1.4,textColor:Color4.White(),outlineColor:Color4.Black(),outlineWidth:.15})
 symbols.push({owner,skill,root,icon,timer})
}
export function tickStrikerBuffSymbols(){
 for(let i=symbols.length-1;i>=0;i--){const s=symbols[i],buff=activeBuffs(s.owner).find(b=>b.skill===s.skill)
 const at=s.owner===localAddress()?getPlayerCombatPose()?.position:heroPosition(s.owner)
 if(!buff||!at){remove(i);continue}
 const peers=symbols.filter(x=>x.owner===s.owner),index=peers.indexOf(s)
 // Camera-right offsets keep simultaneous buffs in one compact readable row.
 const q=Transform.getOrNull(engine.CameraEntity)?.rotation
 const offset=(index-(peers.length-1)/2)*.48
 const rx=q?1-2*(q.y*q.y+q.z*q.z):1,ry=q?2*(q.x*q.y+q.w*q.z):0,rz=q?2*(q.x*q.z-q.w*q.y):0
 Transform.getMutable(s.root).position=Vector3.create(at.x+rx*offset,at.y+2.6+ry*offset,at.z+rz*offset)
 TextShape.getMutable(s.timer).text=Math.ceil(buff.left)+'s'
 }
}
