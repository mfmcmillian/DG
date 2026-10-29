// Client callback regression: SDK Room delivers authenticated responses with no context.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),ts=require('typescript')
const handlers={},systems=[],sent=[]
const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/playerProfile.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText
const m={exports:{}},id='0x'+'a'.repeat(40)
new Function('require','module','exports',code)(name=>{
 if(name==='~system/Players')return {getPlayerData:async()=>({})}
 if(name==='@dcl/sdk/ecs')return {engine:{addSystem:f=>systems.push(f)},InputModifier:{},PointerLock:{}}
 if(name==='@dcl/sdk/network/message-bus-sync')return {AUTH_SERVER_PEER_ID:'authoritative-server'}
 if(name==='./net')return {onNet:(key,f)=>handlers[key]=f,sendNet:(key,msg)=>sent.push({key,msg}),isSolo:()=>false}
 if(name==='./multiplayer')return {localAddress:()=>id}
 throw Error(name)
},m,m.exports)
const client=m.exports
client.initializePlayerProfiles()
client.requestProfile(id)
systems.forEach(tick=>tick(1))
const token=sent[0].msg.token
const payload={id,token,name:'Tester',error:'',newIds:[],data:JSON.stringify({version:1,frame:'adventurer'})}
handlers.profileState(payload,{from:'attacker'})
assert.equal(client.profileFor(id).data,undefined,'Explicit untrusted context must be rejected')
handlers.profileState(payload)
assert.equal(client.profileFor(id).data.frame,'adventurer','SDK authenticated callback without context must be accepted')
assert.equal(client.profileFor(id).busy,false)
client.requestProfile(id)
handlers.profileState({...payload,token:token-1})
assert.equal(client.profileFor(id).busy,true,'Stale response must not finish a new request')
handlers.profileState({...payload,token:client.profileFor(id).token,error:'Storage unavailable',data:''})
assert.equal(client.profileFor(id).error,'Storage unavailable')
assert.equal(client.profileFor(id).busy,false)
console.log('PASS: profile SDK callback shape, forged-context rejection, stale token and error response.')
