// Deterministic rules/host tests. No preview, network, assets or saved heroes are touched.
const assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm')
const ts = require('typescript')
const root = path.resolve(__dirname, '..')
const cache = new Map(), handlers = new Map(), output = [], hp = new Map(), down = new Map(), positions = new Map()
let sceneLeave
let activityGroup
let testMight = 1
let policy = () => undefined, partyOverride = () => undefined
const ids = Array.from({length: 8}, (_, i) => `p${i}`)
ids.forEach((id, i) => { positions.set(id, {x: 46 + i * 0.3, y: 0.3, z: 43}); hp.set(id, 120) })
const fighter = id => ({address: id, position: positions.get(id), facing: Math.PI / 2, health: hp.get(id), blocking:false, invulnerable:false, swinging:false, local:false})
const mocks = {
  '@dcl/sdk/ecs': {engine:{addSystem(){}}},
  '@dcl/sdk/math': {Vector3:{create:(x,y,z)=>({x,y,z}),clone:p=>({...p})}},
  './combatActions': {STAMINA:{max:100,regenPerSecond:26,heavyCost:30},createSwing:()=>({duration:1.4,contact:.6}),attackCanReach:(a,b)=>Math.hypot(a.position.x-b.position.x,a.position.z-b.position.z)<3,facesCombatant:()=>true,isHeavyMotion:motion=>motion==="attack_heavy",isRangedAttack:()=>false,resolveCombatHit:()=>({damage:20,stagger:0,interrupt:false}),resolveSkillHit:()=>({damage:20,stagger:0})},
  './heroVitals': {applyBuff(){},buffMight:()=>testMight,healHero(id,n){const before=hp.get(id);hp.set(id,Math.min(policy(id)||120,before+n));return hp.get(id)-before},heroDownFor:id=>down.get(id),heroHealth:id=>hp.get(id)||0,heroMaxHealth:id=>policy(id)||120,reviveHero(id){hp.set(id,policy(id)||120);down.delete(id)},setDeathMetricsPolicy(){},setMaxHealthPolicy(fn){policy=fn},strikeHero(id,n,_stagger,_yaw,opts){if(down.has(id))return 0;const dealt=opts?.blocked||opts?.dodged?0:n;hp.set(id,Math.max(0,hp.get(id)-dealt));if(hp.get(id)===0)down.set(id,0);return dealt}},
  './multiplayer': {onHeroLeave:fn=>{sceneLeave=fn},allFighters:()=>ids.filter(id=>positions.has(id)).map(fighter),heroCharacters:()=>['vanguard'],heroPosition:id=>positions.get(id)},
  './net': {onNet:(name,fn)=>handlers.set(name,fn),sendNet:(name,payload)=>output.push({name,payload})},
  './partyServer': {leavePartyForActivity(){},openActivityGroup:()=>activityGroup},
  './partyLookup': {HUB:'hub',partyOf:id=>partyOverride(id)||'hub',setPartyOverride(fn){partyOverride=fn}},
  './weapons': {weaponStats:()=>({damage:1,stagger:1,knockback:1,bonus:0})},
  './heroClasses': {heroClassOf:()=>({id:'blade',starterWeapon:'starter',light:['attack_light'],heavy:'attack_heavy'}),DEMON_FORM_CLASS:{light:['attack_light'],heavy:'attack_heavy'}},
  './dungeon/pit': {PIT_ARENA:{minX:18,maxX:78,minZ:13,maxZ:73}},
  './metrics': new Proxy({}, {get:()=>()=>{}})
}
function load(relative) {
  if(cache.has(relative))return cache.get(relative)
  const filename=path.join(root,relative)
  let source=fs.readFileSync(filename,'utf8')
  if(relative==='src/pvpServer.ts')source+='\nexport const testApi = { startMatch, matches, membership, queues, premade, matchedTeams, takeQueuedMatch, updateMatch, applyHit, applySkill, battleStrike, claimChest, payload, action, finishMatch, resetRound, makeMatches, applySkillDamage, damageScale, skillReady, skillStamina, setClock: (n:number) => {elapsed=n} }'
  const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText
  const mod={exports:{}};cache.set(relative,mod.exports)
  vm.runInNewContext(compiled,{module:mod,exports:mod.exports,require: spec=>mocks[spec]||load(path.relative(root,path.resolve(path.dirname(filename),spec))+'.ts'),console:{log(){}},Map,Set,Math,JSON},{filename})
  return mod.exports
}
const rules=load('src/shared/pvpBattle.ts'), server=load('src/pvpServer.ts')
server.initializePvpServer()
const api=server.testApi
assert.equal(rules.matchLevel(0),1);assert.equal(rules.matchLevel(1300),14);assert.equal(rules.matchLevel(99999),14)
const field=rules.createBattlefield()
assert.equal(field.filter(o=>o.kind==='outer').length,4)
assert.equal(field.filter(o=>o.kind==='core').length,2)
for(const a of field.filter(o=>o.team===1)) {const b=field.find(o=>o.id===a.id.replace(':1',':2'));assert.equal(a.x+b.x,96);assert.equal(a.z,b.z);assert.equal(a.max,b.max);assert.equal(a.boost,b.boost)}
api.startMatch(ids,4,{teamA:ids.slice(0,4),teamB:ids.slice(4)})
const match=[...api.matches.values()][0]
ids.forEach(id=>api.action(id,'ready'));api.updateMatch(match,8)
assert.equal(match.phase,'fight');assert.equal(match.left,300)
api.setClock(10)
const core=match.objects.find(o=>o.id==='core:2')
positions.set('p0',{x:66,y:0.3,z:43})
assert.equal(api.battleStrike(match,'p0',core.id,99999,0,0),0)
const outer=match.objects.filter(o=>o.kind==='outer'&&o.team===2)
api.battleStrike(match,'p0',outer[0].id,99999,0,0);assert.equal(core.locked,true)
api.battleStrike(match,'p0',outer[1].id,99999,0,0);assert.equal(core.locked,false)
api.battleStrike(match,'p0',core.id,99999,0,0);assert.equal(match.scoreA,300);assert.equal(match.phase,'fight')
api.battleStrike(match,'p0',core.id,99999,0,0);assert.equal(match.scoreA,300)
positions.set('p0',{x:46,y:0.3,z:43})
api.battleStrike(match,'p0','p4',9999,0,0);assert.equal(match.scoreA,310)
api.battleStrike(match,'p0','p4',9999,0,0);assert.equal(match.scoreA,310)
down.set('p4',8);api.updateMatch(match,0);assert.equal(down.has('p4'),false);assert.equal(match.progress.get('p4').respawn,1)
assert.equal(api.battleStrike(match,'p0','p4',30,0,0),0)
const monster=match.objects.find(o=>o.kind==='monster')
positions.set('p0',{x:monster.x,y:.3,z:monster.z+1});positions.set('p1',{x:monster.x+1,y:.3,z:monster.z+1})
api.battleStrike(match,'p1',monster.id,10,0,0);api.battleStrike(match,'p0',monster.id,999,0,0)
assert.equal(match.progress.get('p0').xp,100);assert.equal(match.progress.get('p1').xp,100);assert.equal(match.progress.get('p2').xp,60);assert.equal(match.progress.get('p4').xp,0)
api.applySkill('p2','whirlwind','p4',45,43);assert.equal(output.filter(e=>e.name==='skillCast').length,0)
const chest=match.objects.find(o=>o.id==='chest:1:0')
positions.set('p4',{x:chest.x,y:.3,z:chest.z})
api.claimChest(match,'p4',chest.id);assert.equal(chest.hp,1)
match.objects.filter(o=>o.id.startsWith('monster:1:0:')).forEach(o=>o.hp=0)
api.claimChest(match,'p4',chest.id);assert.equal(chest.hp,0);assert.equal(match.progress.get('p4').boost,'might');assert.equal(match.progress.get('p5').boost,'')
const until=match.progress.get('p4').boostUntil;api.claimChest(match,'p4',chest.id);assert.equal(match.progress.get('p4').boostUntil,until)
match.left=.1;api.updateMatch(match,.2);assert.equal(match.phase,'done');assert.equal(match.winner,1)
ids.forEach(id=>api.action(id,'rematch'));assert.equal(match.phase,'countdown');assert.equal(match.round,2);assert.equal(match.scoreA,0);assert.equal(match.progress.get('p0').xp,0);assert.equal(match.objects.find(o=>o.id==='core:2').locked,true)
ids.forEach(id=>api.action(id,'ready'));api.updateMatch(match,8);match.left=0;api.updateMatch(match,0);assert.equal(match.winner,0)
api.finishMatch(match);assert.equal(api.membership.size,0)
api.queues[4].push(...ids);ids.slice(0,3).forEach(id=>api.premade.set(id,'trio'));ids.slice(4).forEach(id=>api.premade.set(id,'quad'))
const chosen=api.takeQueuedMatch(4);assert.equal(chosen.length,8);const teams=api.matchedTeams(chosen,4)
assert.equal(teams.teamA.length,4);assert.equal(teams.teamB.length,4);assert.ok([teams.teamA,teams.teamB].some(t=>ids.slice(0,3).every(id=>t.includes(id))))
console.log('PASS: mirrored objectives/chests, level cap, protected cores, single kill/objective credit, respawn shield, participation XP, skill locks, enemy chest theft, timer scoring, draw, rematch reset, cleanup, premade team packing')

const guide = load('src/pvpGuidance.ts')
const guideInput = {key:'guide:1',phase:'countdown',clock:0,left:8,team:1,scoreA:0,scoreB:0,objects:rules.createBattlefield(),player:{level:1,xp:0,boost:'',boostLeft:0,respawn:0},position:{x:23,z:37}}
const snapshot = input => JSON.parse(JSON.stringify(input))
assert.equal(guide.observePvpGuide(snapshot(guideInput),['Lunge','Whirlwind','Ward','Rally']),false)
guideInput.phase='fight';guideInput.clock=8;guideInput.left=300
assert.equal(guide.observePvpGuide(snapshot(guideInput),['Lunge']),true)
assert.equal(guide.pvpGuide(guideInput).kind,'farm')
guideInput.player.level=2;guideInput.clock=9
guide.observePvpGuide(snapshot(guideInput),['Lunge'])
assert.equal(guide.guideNotice(9).title,'Lunge UNLOCKED')
assert.equal(guide.observePvpGuide(snapshot(guideInput),['Lunge']),false)
assert.equal(guide.guideNotice(14),undefined)
const own=guideInput.objects.find(o=>o.kind==='outer'&&o.team===1);own.hp-=20;guideInput.clock=10
guide.observePvpGuide(snapshot(guideInput),['Lunge'])
assert.equal(guide.pvpGuide(guideInput).kind,'defend')
guideInput.clock=16;assert.equal(guide.pvpGuide(guideInput).kind,'farm')
guideInput.position={x:68,z:43}
assert.equal(guide.pvpGuide(guideInput).title,'CORE PROTECTED')
const enemyOuters=guideInput.objects.filter(o=>o.kind==='outer'&&o.team===2);enemyOuters.forEach(o=>o.hp=0);rules.unlockCores(guideInput.objects)
guide.observePvpGuide(snapshot(guideInput),['Lunge']);assert.equal(guide.guideNotice(16).title,'ENEMY CORE EXPOSED')
guideInput.player.boost='might';guideInput.player.boostLeft=20
assert.equal(guide.pvpGuide(guideInput).kind,'attack')
guideInput.player.respawn=8;assert.equal(guide.pvpGuide(guideInput).kind,'info')
guideInput.key='guide:2';guide.observePvpGuide(snapshot(guideInput),[]);assert.equal(guide.guideNotice(16),undefined)
// Cardinal rotations and a straight-down camera must agree with screen axes.
assert.equal(guide.guideBearing(0,10,{x:0,z:1},{x:1,z:0}),'AHEAD')
assert.equal(guide.guideBearing(0,10,{x:0,z:-1},{x:-1,z:0}),'BEHIND')
assert.equal(guide.guideBearing(10,0,{x:1,z:0},{x:0,z:-1}),'AHEAD')
assert.equal(guide.guideBearing(0,10,{x:1,z:0},{x:0,z:-1}),'LEFT')
assert.equal(guide.guideBearing(0,10,{x:0,z:0},{x:1,z:0}),'AHEAD')
assert.equal(guide.guideBearing(10,0,{x:0,z:0},{x:1,z:0}),'RIGHT')
console.log('PASS: contextual guidance, unlock notice deduplication, danger expiry, exposed core, respawn guidance, rematch reset, camera headings including vertical pitch')

const map=load('src/shared/pvpMap.ts')
assert.ok(map.PVP_COVER.every(a=>map.PVP_COVER.some(b=>a.x+b.x===96&&a.z===b.z&&a.width===b.width&&a.depth===b.depth)))
assert.equal(map.pvpPathClear({x:38,z:43},{x:44,z:43}),false)
assert.equal(map.pvpPathClear({x:33,z:28},{x:63,z:28}),true)
assert.equal(map.pvpPathClear({x:48,z:20},{x:48,z:66}),true)
assert.equal(map.pvpWalkable(41,43),false)
// Flood the walkable arena at 0.5 m resolution, including player radius.
const visited=new Set(), todo=[[23,37]], step=.5
while(todo.length){const [x,z]=todo.pop(),key=x+','+z;if(visited.has(key)||!map.pvpWalkable(x,z))continue;visited.add(key);for(const [dx,dz] of [[step,0],[-step,0],[0,step],[0,-step]])todo.push([x+dx,z+dz])}
for(const obj of rules.createBattlefield())assert.ok(visited.has(obj.x+','+obj.z),`${obj.id} must be reachable`)
for(const team of [1,2])for(let slot=0;slot<4;slot++){const p=rules.spawnPoint(team,slot);assert.ok(visited.has(p.x+','+p.z))}
assert.equal(guide.pvpGuide({...guideInput,key:'new',clock:99,left:220,position:{x:48,z:43},player:{level:5,xp:400,boost:'',boostLeft:0,respawn:0},objects:rules.createBattlefield()}).kind,'attack')
console.log('PASS: symmetric cover, blocked firing lines, open attack lanes/crossing, all objectives/camps/spawns reachable, early push guidance')

// Readiness regressions: actual host paths, including repeated network actions.
api.queues[4].length=0
positions.clear();ids.forEach((id,i)=>{positions.set(id,{x:46+i*.3,y:.3,z:43});hp.set(id,120);down.delete(id)})
api.startMatch(ids,4,{teamA:ids.slice(0,4),teamB:ids.slice(4)})
const readyMatch=[...api.matches.values()][0]
ids.forEach(id=>api.action(id,'ready'))
positions.delete('p7');api.updateMatch(readyMatch,1)
assert.equal(readyMatch.ready.has('p7'),false)
assert.equal(readyMatch.phase,'countdown')
positions.set('p7',{x:48,y:.3,z:43});api.action('p7','ready');api.updateMatch(readyMatch,8)
api.setClock(50)
const firstRevision=api.payload('p0').revision
assert.ok(api.payload('p0').revision>firstRevision)
api.applyHit('p0','p4','attack_heavy')
const afterHeavy=hp.get('p4')
api.setClock(50.5);api.applyHit('p0','p4','attack_heavy')
assert.equal(hp.get('p4'),afterHeavy,'rapid duplicate heavy must not deal damage')
api.setClock(52);api.skillStamina.set('p0',{value:0,at:52});api.applyHit('p0','p4','attack_heavy')
assert.equal(hp.get('p4'),afterHeavy,'heavy attack needs server stamina')
api.setClock(54);api.applyHit('p0','p4','attack_light')
assert.ok(hp.get('p4')<afterHeavy,'normal light remains available')
readyMatch.progress.get('p0').xp=1300
assert.ok(rules.matchHealth(14)/rules.matchHealth(1)<1.22)
assert.ok(rules.matchMight(14)<1.2)
testMight=10;assert.equal(api.damageScale(readyMatch,'p0'),1.65);testMight=1
// A delayed zone hits from its center, even if its owner has since moved behind cover.
positions.set('p0',{x:38,y:.3,z:43});positions.set('p4',{x:44,y:.3,z:43})
const target=[fighter('p4')]
const beforeZone=hp.get('p4')
api.applySkillDamage(readyMatch,'p0',{id:'test-zone'},target,1,0,{x:43,y:.3,z:43})
assert.ok(hp.get('p4')<beforeZone)
const afterZone=hp.get('p4')
api.applySkillDamage(readyMatch,'p0',{id:'test-zone'},target,1,0,{x:38,y:.3,z:43})
assert.equal(hp.get('p4'),afterZone,'zone cannot reach through cover')
positions.delete('p1');api.updateMatch(readyMatch,2.1)
positions.set('p1',{x:48,y:.3,z:43});api.updateMatch(readyMatch,.1)
assert.equal(readyMatch.progress.get('p1').respawn,1)
assert.ok(readyMatch.progress.get('p1').shieldUntil>54)
assert.equal(hp.get('p1'),120,'reconnect does not grant a heal')
positions.set('p0',{x:46,y:.3,z:43});positions.set('p4',{x:47,y:.3,z:43})
api.battleStrike(readyMatch,'p0','p4',999,0,0)
assert.equal(readyMatch.events.length,1)
assert.equal(readyMatch.events[0].points,10)
api.battleStrike(readyMatch,'p0','p4',999,0,0)
assert.equal(readyMatch.events.length,1,'duplicate kills do not duplicate the feed')
api.setClock(61)
assert.equal(JSON.parse(api.payload('p0').battle).events.length,0)
api.resetRound(readyMatch);assert.equal(readyMatch.events.length,0);assert.equal(readyMatch.missing.size,0)
api.finishMatch(readyMatch)
const farmInput={...guideInput,key:'farm',clock:100,left:180,scoreA:0,scoreB:100,objects:rules.createBattlefield(),player:{level:8,xp:720,boost:'',boostLeft:0,respawn:0},position:{x:41,z:20}}
guide.resetPvpGuide()
assert.equal(guide.pvpGuide(farmInput).title,'ONE GUARDIAN FROM YOUR NEXT SKILL')
assert.equal(guide.pvpGuide({...farmInput,left:50}).kind,'attack')
console.log('PASS: loading disconnect, ordered snapshot revisions, heavy cadence/stamina, bounded level advantage, zone-origin cover, protected reconnect, kill-feed deduplication/expiry, contextual farming')

// Both queue sizes coexist and private lobbies infer their team size.
api.queues[2].length=0;api.queues[4].length=0;api.premade.clear()
ids.forEach((id,i)=>{positions.set(id,{x:46+i*.3,y:.3,z:43});hp.set(id,120);down.delete(id)})
api.action('p7','queue4')
api.action('p0','queue2');api.action('p1','queue2');api.action('p2','queue2')
assert.equal(api.matches.size,0)
assert.equal(api.payload('p0').queuedMode,2)
assert.equal(api.payload('p0').queue2,3)
api.action('p3','queue2')
const duoMatch=[...api.matches.values()][0]
assert.equal(duoMatch.mode,2);assert.equal(duoMatch.teamA.length,2);assert.equal(duoMatch.teamB.length,2)
assert.equal(api.payload('p7').queuedMode,4)
duoMatch.members.forEach(id=>api.action(id,'ready'));api.updateMatch(duoMatch,8)
assert.equal(duoMatch.phase,'fight')
duoMatch.left=0;api.updateMatch(duoMatch,0)
duoMatch.members.forEach(id=>api.action(id,'rematch'))
assert.equal(duoMatch.round,2);assert.equal(duoMatch.mode,2)
api.finishMatch(duoMatch);api.action('p7','leave')
activityGroup={leader:'p0',members:ids.slice(0,3)}
api.action('p0','queue2');assert.equal(api.queues[2].length,0,'oversized parties cannot queue 2v2')
activityGroup={leader:'p0',members:ids.slice(0,2)}
api.action('p0','queue2');api.action('p2','queue2');api.action('p3','queue2')
assert.equal(api.queues[2].length,2,'nonleaders cannot enroll another party')
activityGroup=undefined;api.action('p2','queue2');api.action('p3','queue2')
const premadeMatch=[...api.matches.values()][0]
assert.ok([premadeMatch.teamA,premadeMatch.teamB].some(team=>team.includes('p0')&&team.includes('p1')))
api.finishMatch(premadeMatch)
activityGroup={leader:'p0',members:ids.slice(0,4)}
api.action('p0','custom:p0');assert.equal(api.matches.size,0)
api.action('p0','custom:p0,p1')
const privateMatch=[...api.matches.values()][0]
assert.equal(privateMatch.mode,2);assert.equal(privateMatch.teamA.join(','),'p0,p1')
api.finishMatch(privateMatch);activityGroup=undefined
console.log('PASS: independent 2v2/4v4 queues, four-player start/rematch, duo preservation, oversized-party rejection and private 2v2')

// Lifecycle regressions: old matches must never erase a newer membership.
ids.forEach((id,i)=>{positions.set(id,{x:46+i*.3,y:.3,z:43});hp.set(id,120);down.delete(id)})
api.startMatch(ids.slice(0,4),2,{teamA:ids.slice(0,2),teamB:ids.slice(2,4)})
const oldMatch=[...api.matches.values()][0]
ids.slice(0,4).forEach(id=>api.action(id,'ready'));api.updateMatch(oldMatch,8)
oldMatch.left=0;api.updateMatch(oldMatch,0)
api.action('p0','return')
api.startMatch(['p0','p4','p5','p6'],2,{teamA:['p0','p4'],teamB:['p5','p6']})
const newMatch=api.membership.get('p0')
api.finishMatch(oldMatch)
assert.equal(api.membership.get('p0'),newMatch)
api.updateMatch(newMatch,21)
assert.equal(newMatch.phase,'done');assert.equal(newMatch.endReason,'loading')
assert.equal(JSON.parse(api.payload('p0').battle).endReason,'loading')
api.action('p4','return')
assert.equal(JSON.parse(api.payload('p0').battle).canRematch,false)
api.finishMatch(newMatch)
// Removing a whole missing premade while scanning cannot access an undefined queue member.
api.queues[2].push('p0','p1','p2');api.premade.set('p0','missing-duo');api.premade.set('p1','missing-duo')
positions.delete('p1')
api.makeMatches()
assert.equal(api.queues[2].join(','),'p2')
api.action('p2','queue4');assert.equal(api.payload('p2').queuedMode,2,'queued players cannot silently change mode')
api.action('p2','leave')
positions.set('p1',{x:47,y:.3,z:43})
api.startMatch(ids.slice(0,4),2,{teamA:ids.slice(0,2),teamB:ids.slice(2,4)})
const edgeMatch=api.membership.get('p0')
ids.slice(0,4).forEach(id=>api.action(id,'ready'));api.updateMatch(edgeMatch,8);api.setClock(100)
assert.equal(api.battleStrike(edgeMatch,'p0','p1',30,0,0),0,'friendly fire is rejected')
const edgeChest=edgeMatch.objects.find(o=>o.id==='chest:1:0')
edgeMatch.objects.filter(o=>o.id.startsWith('monster:1:0:')).forEach(o=>o.hp=0)
positions.set('p0',{x:edgeChest.x,y:.3,z:edgeChest.z})
positions.set('p2',{x:edgeChest.x,y:.3,z:edgeChest.z})
api.claimChest(edgeMatch,'p0',edgeChest.id);api.claimChest(edgeMatch,'p2',edgeChest.id)
assert.equal(edgeMatch.progress.get('p0').boost,'might');assert.equal(edgeMatch.progress.get('p2').boost,'')
positions.delete('p0');api.updateMatch(edgeMatch,9);assert.equal(edgeMatch.phase,'fight','one teammate disconnect is not a forfeit')
positions.delete('p1');api.updateMatch(edgeMatch,9);assert.equal(edgeMatch.phase,'done');assert.equal(edgeMatch.winner,2);assert.equal(edgeMatch.endReason,'disconnect')
api.finishMatch(edgeMatch)
guide.resetPvpGuide()
const nearChest={...farmInput,position:{x:35,z:20},player:{level:5,xp:400,boost:'might',boostLeft:15,respawn:0}}
assert.equal(guide.pvpGuide(nearChest).kind,'attack','active boost should send players to use it')
assert.equal(guide.pvpGuide({...nearChest,left:30,player:{...nearChest.player,boost:''}}).kind,'attack','last minute should not send players to farm chest guards')
console.log('PASS: old-match cleanup isolation, loading cancellation, unavailable rematch, disconnected premade cleanup, queue-switch rejection, friendly fire, contested chest, partial/full disconnect and late-game guidance')

// Ground casts must stop before cover/bounds, even when the requested center is beyond it.
const stopped=map.pvpAimPoint({x:38,z:43},{x:45,z:43})
assert.ok(stopped.x<40 && stopped.x>=38)
assert.equal(map.pvpPathClear({x:38,z:43},stopped),true)
const openAim=map.pvpAimPoint({x:33,z:28},{x:63,z:28})
assert.equal(openAim.x,63);assert.equal(openAim.z,28)
assert.ok(map.pvpAimPoint({x:75,z:28},{x:90,z:28}).x<78)
assert.equal(map.pvpAimPoint({x:48,z:43},{x:NaN,z:43}).x,48)
ids.forEach((id,i)=>{positions.set(id,{x:46+i*.3,y:.3,z:43});hp.set(id,120);down.delete(id)})
api.startMatch(ids.slice(0,4),2,{teamA:ids.slice(0,2),teamB:ids.slice(2,4)})
const vanished=api.membership.get('p0')
ids.slice(0,4).forEach(id=>api.action(id,'ready'));api.updateMatch(vanished,8)
ids.slice(0,4).forEach(id=>positions.delete(id))
api.updateMatch(vanished,9)
assert.equal(vanished.phase,'done');assert.equal(vanished.winner,0);assert.equal(vanished.endReason,'disconnect')
api.finishMatch(vanished)
console.log('PASS: ground-targeted attacks stop at cover/arena edges and simultaneous team disconnects have no winner')

// Map-specific audit: symmetric starts, no objectives in safety zones, physical gate and reachable approaches.
for (const size of [2,4]) {
  for (let slot=0;slot<size;slot++) {
    const blue=rules.spawnPoint(1,slot,size),red=rules.spawnPoint(2,slot,size)
    assert.equal(blue.x+red.x,96);assert.equal(blue.z,red.z)
    assert.equal(blue.z+rules.spawnPoint(1,size-1-slot,size).z,86)
    assert.ok(map.pvpWalkable(blue.x,blue.z,.6));assert.ok(map.inPvpBase(blue,1));assert.ok(map.inPvpBase(red,2))
    assert.ok(visited.has(blue.x+','+blue.z));assert.ok(visited.has(red.x+','+red.z))
  }
}
for (const object of rules.createBattlefield()) {
  assert.ok(!map.inPvpBase(object,1)&&!map.inPvpBase(object,2),object.id+' cannot be protected by a base')
  assert.ok(map.pvpWalkable(object.x,object.z,.6),object.id+' has a clear approach')
}
assert.equal(map.pvpWalkable(48,73,0),false,'raid gate must be physically blocked')
assert.equal(map.pvpPathClear({x:48,z:71},{x:48,z:76}),false)
assert.equal(map.inPvpBase({x:10,z:43},1),false,'protection cannot extend outside the map')
assert.equal(map.inPvpBase({x:26,z:43},1),true)
assert.equal(map.inPvpBase({x:26.01,z:43},1),false)
// Validate the actual glTF bounds used to fit the visible cover against its collision boxes.
const wallDoc=JSON.parse(fs.readFileSync(path.join(root,'models/kits/forge/forge_wall_a.gltf'),'utf8'))
const wallBounds=wallDoc.accessors[wallDoc.meshes[0].primitives[0].attributes.POSITION]
assert.ok(Math.abs(wallBounds.min[0]+2.5)<.001 && Math.abs(wallBounds.max[0]-2.5)<.001)
assert.ok(Math.abs(wallBounds.min[1])<.001 && Math.abs(wallBounds.max[1]-5)<.001)
assert.ok(Math.abs(wallBounds.max[2]-wallBounds.min[2]-.564)<.001)
// Full routes must have the same grid distance for mirrored teams, not merely be connected.
function distances(sx,sz) {
 const queue=[[sx,sz]],result=new Map([[sx+','+sz,0]])
 for(let i=0;i<queue.length;i++){
  const [x,z]=queue[i],d=result.get(x+','+z)
  for(const [dx,dz] of [[.5,0],[-.5,0],[0,.5],[0,-.5]]){
   const nx=x+dx,nz=z+dz,key=nx+','+nz
   if(!result.has(key)&&map.pvpWalkable(nx,nz,.6)){result.set(key,d+1);queue.push([nx,nz])}
  }
 }
 return result
}
const leftPaths=distances(23,43),rightPaths=distances(73,43)
for(const o of rules.createBattlefield()){
 assert.ok(leftPaths.has(o.x+','+o.z),o.id+' is reachable with player clearance')
 assert.equal(leftPaths.get(o.x+','+o.z),rightPaths.get((96-o.x)+','+o.z),o.id+' has equal mirrored travel')
}
console.log('PASS: centered 2v2/4v4 spawns, protected-base edges, no protected objectives/resources, sealed raid exit, actual cover mesh bounds and equal mirrored route lengths')

// Exercise the real client receiver using the SDK's context-free authoritative callback.
const clientHandlers=new Map(), localShots=[]
const noop=()=>{}
const clientMocks={
 './net':{onNet:(type,fn)=>clientHandlers.set(type,fn),sendNet:noop,isSolo:()=>false},
 '@dcl/sdk/network/message-bus-sync':{AUTH_SERVER_PEER_ID:'server'},
 '@dcl/sdk/ecs':{engine:{addSystem:noop}},
 './partyLookup':{setPartyOverride:noop},
 './multiplayer':{localAddress:()=> 'p0',remoteHeroes:()=>[],heroPosition:()=>undefined},
 './playerCharacter':{getPlayerCombatPose:()=>({position:{x:48,y:.05,z:43},facing:0}),getPlayerVitals:()=>({health:120})},
 './combatActions':{isRangedAttack:()=>true,attackRange:()=>16},
 './remotePlayers':{presentRemoteShot:p=>localShots.push(p)}
}
const clientModule={exports:{}}
const clientCode=ts.transpileModule(fs.readFileSync(path.join(root,'src/pvp.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText
vm.runInNewContext(clientCode,{module:clientModule,exports:clientModule.exports,require:specifier=>clientMocks[specifier]||new Proxy({},{get:()=>noop}),console,Map,Set,Math,JSON})
clientModule.exports.initializePvp()
const receivePvp=clientHandlers.get('pvpState')
const queueReply={...api.payload('p0'),revision:100,queue2:1,queuedMode:2}
receivePvp(queueReply)
assert.equal(clientModule.exports.getPvpState().queuedMode,2)
assert.equal(clientModule.exports.getPvpState().queue2,1)
receivePvp({...queueReply,revision:101,queue2:4},{from:'untrusted-player'})
assert.equal(clientModule.exports.getPvpState().queue2,1,'untrusted contextual messages are rejected')
receivePvp({...queueReply,revision:99,queue2:0})
assert.equal(clientModule.exports.getPvpState().queue2,1,'older authoritative snapshots remain rejected')
console.log('PASS: actual PvP client accepts SDK server replies without context, updates queue UI and rejects spoofed/older replies')

// A local PvP ranged attack must render even when it misses every opponent.
Object.assign(clientModule.exports.getPvpState(),{id:'pvp:visual-test',phase:'fight',members:['p0'],teamA:['p0'],teamB:[]})
assert.equal(clientModule.exports.pvpAttackContact('bow_shoot',{finisher:false}),true)
assert.equal(localShots.length,1)
assert.equal(localShots[0].motion,'bow_shoot')
assert.equal(localShots[0].id,'p0')
console.log('PASS: local PvP ranged miss produces its projectile without waiting for a server hit')

// Confirmed scene departures release membership even if a stale body remains visible.
for (const old of [...api.matches.values()]) api.finishMatch(old)
api.queues[2].length=0;api.queues[4].length=0
ids.forEach(id=>{positions.set(id,{x:48,y:.3,z:43});hp.set(id,120);down.delete(id)})
api.action('p0','queue2')
sceneLeave('p0')
assert.equal(api.queues[2].includes('p0'),false)
api.startMatch(ids.slice(0,4),2,{teamA:['p0','p1'],teamB:['p2','p3']})
const departureMatch=api.membership.get('p0')
ids.slice(0,4).forEach(id=>api.action(id,'ready'));api.updateMatch(departureMatch,8)
sceneLeave('p0')
assert.equal(api.membership.has('p0'),false)
assert.equal(api.payload('p0').id,'')
assert.equal(JSON.parse(api.payload('p1').battle).players.find(p=>p.id==='p0').connected,false)
assert.equal(JSON.parse(api.payload('p1').battle).canRematch,false)
const departureSerial=departureMatch.progress.get('p0').respawn
positions.set('p0',{x:1,y:.3,z:1});down.set('p0',10);hp.set('p0',0)
api.updateMatch(departureMatch,9)
assert.equal(departureMatch.phase,'fight','remaining teammate keeps playing')
assert.equal(departureMatch.progress.get('p0').respawn,departureSerial)
assert.equal(hp.get('p0'),0,'old match cannot revive a departed player')
departureMatch.left=0;api.updateMatch(departureMatch,0)
assert.equal(hp.get('p0'),0,'old match result cannot heal a departed player')
api.finishMatch(departureMatch)
console.log('PASS: scene departure clears queue/membership; returning body stays out of old match; no old respawn, heal or rematch')
