// Focused unit checks. Does not start a preview or connect to live storage.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),ts=require('typescript')
const root=path.resolve(__dirname,'..')
function fixture(seed={}){
 const records=new Map(Object.entries(seed)),handlers={},messages=[],systems=new Set(),modules=new Map()
 let failRead=false,failWrite=false
 const storage={player:{
 get:async(id,key)=>{if(failRead)throw Error('read unavailable');return structuredClone(records.get(id+':'+key))},
 set:async(id,key,value)=>{if(failWrite)throw Error('write unavailable');records.set(id+':'+key,structuredClone(value))}
 }}
 function load(file){
 file=path.resolve(root,'src',file)
 if(!file.endsWith('.ts'))file+='.ts'
 if(modules.has(file))return modules.get(file).exports
 const m={exports:{}};modules.set(file,m)
 const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText
 const req=id=>{
 if(id==='@dcl/sdk/server')return {Storage:storage}
 if(id==='@dcl/sdk/ecs')return {engine:{addSystem:s=>systems.add(s),removeSystem:s=>systems.delete(s)}}
 if(id.endsWith('/multiplayer'))return {isHeadless:()=>true}
 if(id.endsWith('/net'))return {onNet:(k,f)=>handlers[k]=f,sendNet:(k,v,o)=>messages.push({k,v,o})}
 if(id.endsWith('/heroNameTag'))return {playerDisplayName:()=> 'Tester'}
 if(id.startsWith('.'))return load(path.resolve(path.dirname(file),id))
 throw Error(id)
 }
 new Function('require','module','exports',code)(req,m,m.exports)
 return m.exports
 }
 const shared=load('shared/playerProfile'),server=load('playerProfileServer')
 server.initializePlayerProfileServer()
 return {shared,server,handlers,messages,records,systems,setFailRead:v=>failRead=v,setFailWrite:v=>failWrite=v}
}
const flush=async()=>{for(let i=0;i<20;i++)await new Promise(setImmediate)}
const A='0x'+'a'.repeat(40),B='0x'+'b'.repeat(40)
const event={ranked:true,run:'run-1',level:0,diff:0,seconds:100,cid:'vanguard',rescues:1,group:true,allAlive:true,flawless:false}
;(async()=>{
 const f=fixture()
 assert.deepEqual(f.shared.LIVE_REALMS,['fortress','pass','bog','crypt','coast'])
 assert.equal(f.shared.ACHIEVEMENTS.length,34)
 const blank=f.shared.blankProfile()
 assert.equal(f.shared.allowed(blank,'frame','guardian'),false)
 assert.equal(f.shared.allowed(blank,'frame','plain'),true)
 f.server.recordProfileClear(A,event);await flush()
 let p=f.records.get(A+':antrom-profile-v2')
 assert.equal(p.clears,1);assert.equal(p.rescues,1);assert.equal(p.together,1)
 assert(p.earned.first&&p.earned.help&&p.earned.together)
 assert(!p.earned.flawless&&!p.earned.angel)
 f.server.recordProfileClear(A,event);await flush()
 assert.equal(f.records.get(A+':antrom-profile-v2').clears,1,'Duplicate run awarded twice')
 f.handlers.profileEquip({token:1,frame:'guardian',title:'',background:'hall',featured:[],tracked:'first'},{from:A});await flush()
 assert(f.messages.at(-1).v.error)
 assert.equal(f.records.get(A+':antrom-profile-v2').frame,'plain')
 await new Promise(r=>setTimeout(r,310))
 f.handlers.profileEquip({token:2,frame:'adventurer',title:'',background:'hall',featured:['first'],tracked:'veteran'},{from:A});await flush()
 assert.equal(f.records.get(A+':antrom-profile-v2').frame,'adventurer')
 f.server.recordProfileClear(A,{...event,run:'run-2',seconds:90,flawless:true,rescues:0});await flush()
 p=f.records.get(A+':antrom-profile-v2')
 assert.equal(p.personalBests,1);assert(p.earned.flawless)
 const reload=fixture(Object.fromEntries(f.records))
 reload.handlers.profileRequest({id:A,token:3},{from:B});await flush()
 const publicData=JSON.parse(reload.messages.at(-1).v.data)
 assert.equal(publicData.frame,'adventurer')
 assert.deepEqual(publicData.best,{})
 assert.deepEqual(publicData.processed,[])
 const fail=fixture()
 fail.setFailRead(true);fail.handlers.profileRequest({id:A,token:1},{from:A});await flush()
 assert(fail.messages.at(-1).v.error);assert.equal(fail.records.size,0,'Failed load must not overwrite saves')
 fail.server.recordProfileClear(A,event);await flush()
 assert(fail.systems.size>1,'Failed clear save must schedule retry')
 fail.setFailRead(false);for(const tick of [...fail.systems])tick(6);await flush()
 assert.equal(fail.records.get(A+':antrom-profile-v2').clears,1)
 const unranked=fixture()
 unranked.server.recordProfileClear(A,{...event,ranked:false});await flush()
 const casual=unranked.records.get(A+':antrom-profile-v2')
 assert.equal(casual.clears,1);assert(casual.earned.first)
 assert.equal(casual.ranked,0);assert.equal(casual.personalBests,0);assert.deepEqual(casual.best,{})
 assert(!casual.earned.board)
 const legacy={...blank,clears:100,earned:{first:'2026-10-01'},frame:'adventurer',featured:['first']}
 const oldRecords={'0:0':{t:100},'1:4':{t:200}}
 const history=fixture({[A+':records']:oldRecords,[A+':antrom-profile-v1']:legacy})
 history.handlers.profileRequest({id:A,token:1},{from:A});await flush()
 const old=JSON.parse(history.messages.at(-1).v.data)
 assert.equal(old.clears,0,'Historical runs must not count toward fresh achievements')
 assert.deepEqual(old.earned,{});assert.equal(old.frame,'plain');assert.deepEqual(old.featured,[])
 assert.equal(history.records.has(A+':antrom-profile-v2'),false,'Inspection should not create arbitrary saves')
 history.server.recordProfileClear(A,{...event,history:oldRecords});await flush()
 assert.equal(history.records.get(A+':antrom-profile-v2').clears,1,'Only the new clear should count')
 assert.deepEqual(history.records.get(A+':antrom-profile-v1'),legacy,'Archived achievements must remain intact')
 assert.deepEqual(history.records.get(A+':records'),oldRecords,'Dungeon records must remain intact')
 console.log('PASS: 34 achievements; active dungeons; locked cosmetics; deduplicated awards; completed-run revival credit; public privacy; persistence; fresh progression without historical backfill; read failure and retry.')
})().catch(e=>{console.error(e);process.exitCode=1})
