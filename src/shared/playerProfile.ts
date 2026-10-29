import { LEVELS, REALMS } from './levels'
export type PlayerProfile = {
 version: 1; clears: number; rescues: number; together: number; flawless: number; impossible: number;
 realms: string[]; classes: string[]; bosses: Record<string, number>; hardBosses: string[]; flawlessBosses: string[];
 ranked: number; personalBests: number; best: Record<string, number>; processed: string[];
 earned: Record<string, string>; frame: string; title: string; background: string; featured: string[]; tracked: string;
}
export type Achievement = { id: string; name: string; goal: string; target: number; badge: number; frame?: string; title?: string; background?: string; value: (p: PlayerProfile) => number }
export const LIVE_REALMS = [...new Set(LEVELS.filter(l => !l.hidden && !l.shelved).map(l => l.realm))]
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
 ]})
]
export const FRAMES = [{id:'plain',name:'Unadorned',tile:-1},{id:'adventurer',name:'Adventurer',tile:0},{id:'veteran',name:'Veteran',tile:1},{id:'guardian',name:'Guardian',tile:2},{id:'unbroken',name:'Unbroken',tile:3},
 ...LIVE_REALMS.flatMap(r=>[{id:r,name:(REALMS.find(x=>x.id===r)?.name??r)+' frame',tile:4},{id:r+'-prestige',name:(REALMS.find(x=>x.id===r)?.name??r)+' Ascendant',tile:3}])]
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
