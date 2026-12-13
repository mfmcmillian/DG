import { LEVELS, REALMS } from './levels'
export type PlayerProfile = {
 version: 1; clears: number; rescues: number; together: number; flawless: number; impossible: number;
 realms: string[]; classes: string[]; bosses: Record<string, number>; hardBosses: string[]; flawlessBosses: string[];
 ranked: number; personalBests: number; best: Record<string, number>; processed: string[];
 earned: Record<string, string>; frame: string; title: string; background: string; featured: string[]; tracked: string;
 /** Added with the advanced achievements, so absent on older saves: realms cleared alone on Impossible, realms cleared fast, the Rising's chapters won. */
 soloRealms?: string[]; swiftRealms?: string[]; masters?: number[];
}
/** A clear on Hard or higher in under this share of the level's clock is a swift one. */
export const SWIFT_SHARE = 0.5
export const SWIFT_DIFF = 2
export type Achievement = { id: string; name: string; goal: string; target: number; badge: number; frame?: string; title?: string; background?: string; value: (p: PlayerProfile) => number }
export const LIVE_REALMS = [...new Set(LEVELS.filter(l => !l.hidden && !l.shelved).map(l => l.realm))]
const realmsIn=(list:string[]|undefined)=>LIVE_REALMS.filter(r=>!!list&&list.includes(r)).length
const mastersIn=(p:PlayerProfile,chapters:number[])=>chapters.filter(c=>!!p.masters&&p.masters.includes(c)).length
export const ACHIEVEMENTS: Achievement[] = [
 {id:'first',name:'First Victory',goal:'Complete your first dungeon',target:1,badge:6,frame:'adventurer',value:p=>p.clears},
 {id:'return',name:'Back for More',goal:'Complete 5 dungeon runs',target:5,badge:6,title:'Adventurer',value:p=>p.clears},
 {id:'veteran',name:'Dungeon Veteran',goal:'Complete 25 dungeon runs',target:25,badge:6,frame:'veteran',value:p=>p.clears},
 {id:'champion',name:'Antrom Champion',goal:'Complete 100 dungeon runs',target:100,badge:6,title:'Antrom Champion',background:'champion',value:p=>p.clears},
 {id:'help',name:'Helping Hand',goal:'Revive a teammate and complete the run',target:1,badge:7,value:p=>p.rescues},
 {id:'oath',name:'Oathkeeper',goal:'Complete 10 qualifying teammate revivals',target:10,badge:7,title:'Oathkeeper',value:p=>p.rescues},
 {id:'angel',name:'Guardian Angel',goal:'Complete 50 qualifying teammate revivals',target:50,badge:7,frame:'guardian',value:p=>p.rescues},
 {id:'together',name:'Together We Rise',goal:'Finish a group run with everyone alive',target:1,badge:7,value:p=>p.together},
 {id:'explorer',name:'Realm Explorer',goal:'Complete a dungeon in every available realm',target:LIVE_REALMS.length,badge:8,title:'Realm Explorer',value:p=>LIVE_REALMS.filter(r=>p.realms.includes(r)).length},
 {id:'versatile',name:'Versatile',goal:'Clear with Vanguard, Scout, Striker and Berserker',target:4,badge:8,value:p=>['vanguard','scout','striker','brute'].filter(c=>p.classes.includes(c)).length},
 {id:'odds',name:'Against the Odds',goal:'Complete an Impossible dungeon',target:1,badge:6,title:'Unbroken',value:p=>p.impossible},
 {id:'flawless',name:'Flawless Company',goal:'Complete a group run with no knockdowns',target:1,badge:7,frame:'unbroken',value:p=>p.flawless},
 {id:'board',name:'On the Board',goal:'Record a ranked dungeon clear',target:1,badge:8,value:p=>p.ranked},
 {id:'best',name:'Personal Best',goal:'Improve your recorded ranked clear time',target:1,badge:8,title:'Pacesetter',value:p=>p.personalBests},
 ...LIVE_REALMS.flatMap(r=>{
 const name=REALMS.find(x=>x.id===r)?.name??r
 return [
 {id:'boss-'+r,name:name+' Victor',goal:'Complete a dungeon in '+name,target:1,badge:6,value:(p:PlayerProfile)=>p.bosses[r]??0},
 {id:'frame-'+r,name:name+' Veteran',goal:'Complete 5 dungeons in '+name,target:5,badge:6,frame:r,value:(p:PlayerProfile)=>p.bosses[r]??0},
 {id:'master-'+r,name:name+' Master',goal:'Complete an Impossible dungeon in '+name,target:1,badge:8,title:name+' Master',value:(p:PlayerProfile)=>+p.hardBosses.includes(r)},
 {id:'prestige-'+r,name:name+' Ascendant',goal:'Complete Impossible in '+name+' with no party knockdowns',target:1,badge:8,frame:r+'-prestige',value:(p:PlayerProfile)=>+p.flawlessBosses.includes(r)}
 ]}),
 // Advanced: higher tiers of the same counters, every realm mastered, solo and speed feats, the Rising's masters, all five classes.
 // Their pictures are images in this order (src/profileAssets.ts advancedIds); append, never reorder.
 {id:'legend',name:'Legend of Antrom',goal:'Complete 250 dungeon runs',target:250,badge:6,title:'Legend of Antrom',value:p=>p.clears},
 {id:'immortal',name:'Immortal',goal:'Complete 500 dungeon runs',target:500,badge:6,frame:'immortal',value:p=>p.clears},
 {id:'savior',name:'Savior',goal:'Complete 100 qualifying teammate revivals',target:100,badge:7,title:'Savior',value:p=>p.rescues},
 {id:'untouchable',name:'Untouchable',goal:'Complete 10 group runs with no knockdowns',target:10,badge:7,title:'Untouchable',value:p=>p.flawless},
 {id:'slayer',name:'Nightmare Slayer',goal:'Complete 10 Impossible dungeons',target:10,badge:6,title:'Nightmare Slayer',value:p=>p.impossible},
 {id:'nemesis',name:'Nemesis',goal:'Complete 50 Impossible dungeons',target:50,badge:6,frame:'nemesis',value:p=>p.impossible},
 {id:'record',name:'Record Breaker',goal:'Improve your recorded ranked clear time 10 times',target:10,badge:8,title:'Record Breaker',value:p=>p.personalBests},
 {id:'conqueror',name:'Conqueror of Antrom',goal:'Complete an Impossible dungeon in every realm',target:LIVE_REALMS.length,badge:8,title:'Conqueror of Antrom',value:p=>realmsIn(p.hardBosses)},
 {id:'paragon',name:'Paragon',goal:'Complete Impossible in every realm with no party knockdowns',target:LIVE_REALMS.length,badge:8,frame:'paragon',value:p=>realmsIn(p.flawlessBosses)},
 {id:'solo',name:'Lone Wolf',goal:'Complete an Impossible dungeon alone',target:1,badge:6,title:'Lone Wolf',value:p=>Math.min(1,realmsIn(p.soloRealms))},
 {id:'lone',name:'Army of One',goal:'Complete an Impossible dungeon alone in every realm',target:LIVE_REALMS.length,badge:8,frame:'lone',value:p=>realmsIn(p.soloRealms)},
 {id:'swift',name:'Swift',goal:'Clear a dungeon on Hard or higher in under half its time limit',target:1,badge:8,title:'Swift',value:p=>Math.min(1,realmsIn(p.swiftRealms))},
 {id:'storm',name:'Stormrunner',goal:'Clear every realm on Hard or higher in under half its time limit',target:LIVE_REALMS.length,badge:8,frame:'storm',value:p=>realmsIn(p.swiftRealms)},
 {id:'krampus',name:'Krampus Slayer',goal:'Defeat Krampus in the Rising',target:1,badge:6,frame:'krampus',value:p=>mastersIn(p,[1])},
 {id:'sealbreaker',name:'Sealbreaker',goal:'Defeat all four masters of the Rising',target:4,badge:8,title:'Sealbreaker',value:p=>mastersIn(p,[1,2,3,4])},
 {id:'arms',name:'Master of Arms',goal:'Clear with all five classes',target:5,badge:8,title:'Master of Arms',value:p=>['vanguard','scout','striker','brute','gravecaller'].filter(c=>p.classes.includes(c)).length}
]
export const FRAMES = [{id:'plain',name:'Unadorned',tile:-1},{id:'adventurer',name:'Adventurer',tile:0},{id:'veteran',name:'Veteran',tile:1},{id:'guardian',name:'Guardian',tile:2},{id:'unbroken',name:'Unbroken',tile:3},
 ...LIVE_REALMS.flatMap(r=>[{id:r,name:(REALMS.find(x=>x.id===r)?.name??r)+' frame',tile:4},{id:r+'-prestige',name:(REALMS.find(x=>x.id===r)?.name??r)+' Ascendant',tile:3}]),
 // Drawn from their own sheet by id (src/profileAssets.ts advancedFrameIds), not by tile.
 {id:'immortal',name:'Immortal',tile:-1},{id:'nemesis',name:'Nemesis',tile:-1},{id:'paragon',name:'Paragon',tile:-1},{id:'lone',name:'Army of One',tile:-1},{id:'storm',name:'Stormrunner',tile:-1},{id:'krampus',name:'Krampus',tile:-1}]
export function blankProfile(): PlayerProfile {return {version:1,clears:0,rescues:0,together:0,flawless:0,impossible:0,realms:[],classes:[],bosses:{},hardBosses:[],flawlessBosses:[],ranked:0,personalBests:0,best:{},processed:[],earned:{},frame:'plain',title:'',background:'hall',featured:[],tracked:'first'}}
export function unlock(p:PlayerProfile,now=new Date().toISOString()):string[] {
 const ids:string[]=[]
 for(const a of ACHIEVEMENTS) if(!p.earned[a.id]&&a.value(p)>=a.target){p.earned[a.id]=now;ids.push(a.id);if(p.featured.length<3)p.featured.push(a.id)}
 return ids
}
export function allowed(p:PlayerProfile,kind:'frame'|'title'|'background',value:string):boolean{
 return (kind==='frame'&&value==='plain')||(kind==='title'&&value==='')||(kind==='background'&&value==='hall')||
 ACHIEVEMENTS.some(a=>a[kind]===value&&!!p.earned[a.id])
}
export function reward(a:Achievement):string{return a.title && a.background ? a.title+' title + background' : a.frame ? (FRAMES.find(f=>f.id===a.frame)?.name??a.frame) : a.title ? a.title+' title' : a.background ? 'Champion title + background' : 'Achievement badge'}
export function publicProfile(p:PlayerProfile){const {processed,best,...visible}=p;return {...visible,processed:[],best:{}}}
