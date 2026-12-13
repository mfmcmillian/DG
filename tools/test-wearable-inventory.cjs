const assert = require('node:assert/strict')
const esbuild = require('esbuild')
const fs = require('node:fs')
function load(path, mock = {}) {
 const result = esbuild.buildSync({ entryPoints: [path], bundle: true, platform: 'node', format: 'cjs', write: false, external: ['@dcl/sdk/ecs'] })
 const mod = { exports: {} }
 new Function('require', 'module', 'exports', result.outputFiles[0].text)(id => mock[id] ?? require(id), mod, mod.exports)
 return mod.exports
}
const rules = load('src/shared/wearables.ts')
const { WEARABLES, emptyWearableLoadout, cleanWearableLoadout, normalizeWearableUrn, wearableCombat, wearableSetSize } = rules
assert.equal(WEARABLES.length, 115)
assert.equal(new Set(WEARABLES.map(w=>w.urn)).size, 115)
assert(WEARABLES.every(w=>w.icon.startsWith('https://peer.decentraland.org/content/contents/')))
const sword = WEARABLES.find(w=>w.id==='nft:RoyalSword')
const shield = WEARABLES.find(w=>w.id==='nft:RoyalShield')
const bow = WEARABLES.find(w=>w.id==='nft:RangerBow_level_3')
assert.equal(bow.dclCategory, 'helmet'); assert.equal(bow.slot,'weapon'); assert.deepEqual(bow.classes,['scout'])
assert.equal(shield.slot,'offhand')
assert.equal(normalizeWearableUrn(sword.urn.toUpperCase()+':123'),sword.urn)
assert.equal(normalizeWearableUrn(sword.urn+':oops'),undefined)
assert.equal(normalizeWearableUrn('https://evil.invalid'),undefined)
const offered={...emptyWearableLoadout(),weapon:sword.id,offhand:shield.id,head:sword.id}
assert.deepEqual(cleanWearableLoadout(offered,'vanguard',{}),emptyWearableLoadout())
const clean=cleanWearableLoadout(offered,'vanguard',{[sword.id]:1,[shield.id]:2})
assert.equal(clean.weapon,sword.id); assert.equal(clean.offhand,shield.id); assert.equal(clean.head,'none-head')
assert.equal(cleanWearableLoadout(offered,'scout',{[sword.id]:1}).weapon,'none-weapon')
assert.equal(cleanWearableLoadout(offered,'vanguard',{[sword.id]:-1}).weapon,'none-weapon')
assert.equal(cleanWearableLoadout(offered,'vanguard',{[sword.id]:1.5}).weapon,'none-weapon')
assert.equal(cleanWearableLoadout({...offered,weapon:'fk-sword-03'},'vanguard',{'fk-sword-03':1}).weapon,'none-weapon')
assert.equal(wearableSetSize('royal_mage'),4)
for(const w of WEARABLES){ const s=wearableCombat(w); assert(s.might>=0&&s.might<=20); assert(s.toughness>=0&&s.toughness<=12); assert(s.health>=0&&s.health<=50) }
const systems=new Set()
const engine={addSystem:fn=>systems.add(fn),removeSystem:fn=>systems.delete(fn)}
const ownership=load('src/wearableOwnership.ts',{'@dcl/sdk/ecs':{engine}})
const wallet=n=>'0x'+n.toString(16).padStart(40,'0')
;(async()=>{
 let urls=[]
 global.fetch=async url=>{urls.push(url);const page=Number(new URL(url).searchParams.get('pageNum')); return {ok:true,json:async()=>({pageNum:page,totalAmount:2,elements:page===1?[{urn:sword.urn,amount:2}]:[{urn:bow.urn,amount:1}]})}}
 const result=await ownership.verifyWearableOwnership(wallet(1))
 assert.equal(urls.length,2);assert.equal(result.counts[sword.id],2);assert.equal(result.counts[bow.id],1)
 await ownership.verifyWearableOwnership(wallet(1));assert.equal(urls.length,2,'fresh verification is cached')
 global.fetch=async()=>({ok:true,json:async()=>({pageNum:1,totalAmount:0,elements:[]})})
 assert.deepEqual((await ownership.verifyWearableOwnership(wallet(2))).counts,{})
 global.fetch=async url=>({ok:true,json:async()=>({pageNum:Number(new URL(url).searchParams.get('pageNum')),totalAmount:2,elements:[{urn:sword.urn,amount:1}]})})
 await assert.rejects(()=>ownership.verifyWearableOwnership(wallet(3)),/could not be verified/)
 assert.equal(ownership.ownershipCached(wallet(3)),undefined,'partial/duplicate pages must never be cached')
 global.fetch=async()=>({ok:false,status:503})
 await assert.rejects(()=>ownership.verifyWearableOwnership(wallet(4)),/could not be verified/)
 assert.equal(ownership.ownershipCached(wallet(4)),undefined,'an outage must not be reported as an empty wallet')
 await assert.rejects(()=>ownership.verifyWearableOwnership('guest'),/Connect a wallet/)
 assert.equal(systems.size,0,'timeouts are cleaned up')
 console.log('PASS: catalog, name-based slots, ownership gates, class/slot validation, pagination, caching, API failure, legacy gear rejection, bounded stats.')
})().catch(e=>{console.error(e);process.exitCode=1})
