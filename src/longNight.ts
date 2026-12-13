// The Long Night on the client (src/shared/longNight.ts): who stands where in
// the chapter the party is walking, what they say, what the chapter asks for
// (the tracker in the dungeon, and the mark that leads to the next of it),
// the captives caged in the raiders' camps, the chapter's own errand (stolen
// gifts to bring back, or Krampus's charms to break), the word that comes up
// when something is done, the shots that open and close the chapter, and the
// lines the hall's tracker and the dungeon menu show. The host keeps the
// hero's place and pays (src/gravewatchServer.ts); this reads the sheet it
// sends and tells it when one of the chapter's deeds is done.

import { AudioSource, engine, Entity, GltfContainer, Transform } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { cinematicPlaying, playChapterClose, playChapterOpening, playQuestEnding } from './cinematics'
import { createDecal, Decal, destroyDecal, fxMagicBurst, fxSound, FxSound, updateDecal } from './combatFx'
import { floorY } from './courtyard'
import { isDungeonFloor, onDungeonLoaded } from './dungeon'
import { cellCenter, DungeonStyle, floorLift } from './dungeon/config'
import { Dungeon, Room, tileHash } from './dungeon/generator'
import { rosterFor } from './dungeon/rosters'
import { getWorldRivalState, livingEnemiesIn } from './dungeonEnemies'
import { setEquipmentAvatar, setEquipmentMotion, setEquipmentVisible } from './equipmentAvatar'
import { DEFAULT_LOADOUTS } from './equipmentCatalog'
import folkBodies from './folkBodies.json'
import { frostAmbushes, frostTrapCount, frostTrapKills } from './frostTraps'
import { getGravewatch, gravewatchQuestTalk } from './gravewatch'
import { registerHallPromptTarget } from './hallPrompt'
import type { TalkOpen } from './hallTalk'
import { isHeadless } from './multiplayer'
import { getPlayerCharacterState } from './playerCharacter'
import { sceneTransitionActive } from './sceneTransitionUi'
import { myParty } from './party'
import { FROST_LEVEL } from './shared/levels'
import { QUEST_BIT, QUEST_CHAPTERS, QUEST_TRAP_KILLS, questCamps, QuestChapter, QuestTalk } from './shared/longNight'
import { t } from './i18n'

type Body = keyof typeof folkBodies
type Run = { map: number; chapter: QuestChapter }

/** The cage a captive stands in until they are freed, and how far in from their corner's two walls they stand (metres). */
const CAGE = 'models/kits/coast/coast_prisoner_cage.gltf'
const CAPTIVE_INSET = 2.6
/** What the errand's things look like: a pile of the hall's stolen gifts, or one of Krampus's charms on its pole. */
const GIFTS = 'models/frostwatch/gifts.glb'
const CHARM = 'models/kits/vik/vik_skull_pole.gltf'
/** How near the hero must stand to take one (metres). */
const ITEM_REACH = 3
const GOLD = Color3.create(1, 0.82, 0.35)
const BLOOD = Color3.create(1, 0.18, 0.12)

/** The chapter the party is walking right now, when its run is on one of the quest's maps. */
function runChapter(): Run | undefined {
  const party = myParty()
  if (!party || party.level !== FROST_LEVEL.id || party.state !== 'running') return undefined
  const chapter = QUEST_CHAPTERS[party.chapter - 1]
  return chapter ? { map: party.chapter, chapter } : undefined
}

/** In a chapter's run: its characters are there to be talked to. */
export function questRunActive(): boolean {
  return !!runChapter()
}

/** A room's middle, in world metres. */
function middle(style: DungeonStyle, room: Room): { x: number; z: number } {
  return cellCenter(style, room.x + (room.w - 1) / 2, room.y + (room.h - 1) / 2)
}

/** The room off the trail where the chapter's second character waits: the first dead end with a hoard in it, else the first empty room. */
function findRoom(dungeon: Dungeon): Room | undefined {
  return dungeon.rooms.find((r) => r.kind === 'treasure') ?? dungeon.rooms.find((r) => r.kind === 'quiet')
}

/** The guide stands a few strides up the trail from where the party arrives, turned back toward them. */
function guideSpot(style: DungeonStyle, dungeon: Dungeon): [number, number] {
  const door = middle(style, dungeon.entrance)
  return [door.x + 3, door.z - 3.5]
}

// --- who stands where --------------------------------------------------------------------

/** One of the chapter's characters in this gorge: which deed they are (QUEST_BIT), where they stand, and for a captive the floor of the camp that holds them. */
type Placed = {
  bit: number
  talk: QuestTalk
  title: string
  x: number
  z: number
  yaw: number
  camp?: { x0: number; z0: number; x1: number; z1: number }
  /** A captive whose guards have been seen to fall: said once. */
  open?: boolean
}

let placed: Placed[] = []
let placedFor: Dungeon | undefined
let placedMap = 0
/** The cages standing in this gorge, by their captive's deed. */
const cages = new Map<number, Entity>()

function titleOf(talk: QuestTalk): string {
  return talk.name ?? folkBodies[talk.body as Body]?.title ?? ''
}

/** Work out where the chapter's characters stand in this gorge; the same answer for as long as the gorge and the chapter are the same. */
function lay(dungeon: Dungeon, style: DungeonStyle): Placed[] {
  const run = runChapter()
  if (!run) return []
  if (placedFor === dungeon && placedMap === run.map) return placed
  const out: Placed[] = []
  const guide = guideSpot(style, dungeon)
  out.push({ bit: QUEST_BIT.guide, talk: run.chapter.guide, title: titleOf(run.chapter.guide), x: guide[0], z: guide[1], yaw: Math.atan2(-3, 3.5) })
  const off = findRoom(dungeon)
  if (off) {
    const c = middle(style, off)
    out.push({ bit: QUEST_BIT.find, talk: run.chapter.find, title: titleOf(run.chapter.find), x: c.x, z: c.z, yaw: 0 })
  }
  // The captives, one to a camp, spread along the gorge (the host hides its ambushes in the same camps): each in the
  // north corner its camp's dress leaves empty (src/frostDress.ts), turned toward the room.
  const half = style.tile / 2
  questCamps(dungeon.rooms.filter((r) => r.kind === 'combat'), run.chapter.captives.length).forEach((room, i) => {
    const east = tileHash(room.x, room.y, 25) >= 0.5
    const corner = cellCenter(style, east ? room.x + room.w - 1 : room.x, room.y)
    const x = corner.x + (east ? half - CAPTIVE_INSET : CAPTIVE_INSET - half)
    const z = corner.z - half + CAPTIVE_INSET
    const mid = middle(style, room)
    const first = cellCenter(style, room.x, room.y)
    const last = cellCenter(style, room.x + room.w - 1, room.y + room.h - 1)
    const talk = run.chapter.captives[i]
    out.push({
      bit: QUEST_BIT.captive + i, talk, title: titleOf(talk), x, z, yaw: Math.atan2(mid.x - x, mid.z - z),
      camp: { x0: first.x - half, z0: first.z - half, x1: last.x + half, z1: last.z + half }
    })
  })
  placed = out
  placedFor = dungeon
  placedMap = run.map
  return out
}

/** Who stands in this dungeon for the chapter being walked: their body, who they are, where (world metres), and which way they face (radians, 0 = +Z). */
export function questFolk(dungeon: Dungeon, style: DungeonStyle): Array<{ body: Body; title: string; at: [number, number]; yaw: number }> {
  return lay(dungeon, style).map((p) => ({ body: p.talk.body as Body, title: p.title, at: [p.x, p.z], yaw: p.yaw }))
}

// --- the errand's things: stolen gifts, or Krampus's charms ----------------------------------

/** One of the things the chapter's errand is about: which deed it is, where it lies, and what stands there until it is taken. */
type Item = { bit: number; x: number; z: number; entity?: Entity; glow?: Decal }

let items: Item[] = []

/** Where the errand's things lie in this gorge: spread over its rooms (not where the party arrives, the boss's, or the one off the trail), each by its room's south wall. */
function layItems(dungeon: Dungeon, style: DungeonStyle, run: Run): Item[] {
  const off = findRoom(dungeon)
  const rooms = dungeon.rooms.filter((r) => r !== dungeon.entrance && r.kind !== 'entrance' && r.kind !== 'boss' && r !== off)
  return questCamps(rooms, run.chapter.items).map((room, i) => {
    const mid = middle(style, room)
    const x = mid.x + (tileHash(room.x, room.y, 31) - 0.5) * 3
    const z = mid.z + (room.h * style.tile) / 2 - 2.4
    const on = isDungeonFloor(x, z)
    return { bit: QUEST_BIT.item + i, x: on ? x : mid.x + 1.5, z: on ? z : mid.z + 1.5 }
  })
}

function raiseItem(item: Item, charm: boolean) {
  const e = engine.addEntity()
  Transform.create(e, {
    position: Vector3.create(item.x, floorY(), item.z),
    rotation: Quaternion.fromEulerDegrees(0, tileHash(Math.round(item.x), Math.round(item.z), 7) * 360, 0),
    scale: charm ? Vector3.create(1.25, 1.25, 1.25) : Vector3.create(0.8, 0.8, 0.8)
  })
  GltfContainer.create(e, { src: charm ? CHARM : GIFTS, invisibleMeshesCollisionMask: 0, visibleMeshesCollisionMask: 0 })
  item.entity = e
  item.glow = createDecal(charm ? 'ritual' : 'ring')
}

function dropItem(item: Item) {
  if (item.entity !== undefined) engine.removeEntity(item.entity)
  if (item.glow) destroyDecal(item.glow)
  item.entity = undefined
  item.glow = undefined
}

function clearItems() {
  for (const item of items) dropItem(item)
  items = []
}

/** The hero took a pile of gifts, or broke a charm. */
function takeItem(item: Item) {
  const run = runChapter()
  if (!run || has(run, item.bit)) return
  const charm = run.chapter.mission === 'charms'
  dropItem(item)
  const at = Vector3.create(item.x, floorY() + 1, item.z)
  if (charm) {
    fxMagicBurst(at, Color4.create(1, 0.25, 0.15, 1), 1.4)
    fxSound('ghost_wail', 0.6)
  } else {
    fxMagicBurst(at, Color4.create(1, 0.85, 0.4, 1), 1.1)
    fxSound('pickup', 0.9)
  }
  did(run, item.bit)
}

// --- what has been done ------------------------------------------------------------------

/** The deeds done in this run (QUEST_BIT), whoever's chapter it is, with the host's ledger folded in while the chapter is the hero's own. */
let heard = 0
/** The chapter was the hero's own at some point in this run: the one the host pays them for. */
let own = false
/** The trap bonus has been claimed from the host for this run. */
let trapsClaimed = false
/** Where the boss's room is in this gorge, for the mark. */
let lair: { x: number; z: number } | undefined

/** Whether this is the hero's own chapter: the one the host pays them for. */
function mine(run: Run): boolean {
  const sheet = getGravewatch()
  return sheet.known && !sheet.over && !sheet.guest && sheet.quest + 1 === run.map
}

/** The chapter's deeds done so far: this run's, and for the hero's own chapter the ones the host has on its ledger. */
function deeds(run: Run): number {
  return heard | (mine(run) ? getGravewatch().questTalks : 0)
}

function has(run: Run, bit: number): boolean {
  return !!(deeds(run) & (1 << bit))
}

function captives(): Placed[] {
  return placed.filter((p) => p.bit >= QUEST_BIT.captive)
}

/** How far along the chapter's errand is: captives freed, gifts brought back, or charms broken. */
function errand(run: Run): { done: number; total: number } {
  if (run.chapter.mission === 'rescue') {
    const held = captives()
    return { done: held.filter((p) => has(run, p.bit)).length, total: held.length }
  }
  return { done: items.filter((i) => has(run, i.bit)).length, total: items.length }
}

function bossLine(run: Run): string {
  return run.chapter.finale ? t('Face Krampus on the hoard, and ring the bell') : t('Fight through to the {boss} and bring him down', { boss: t(rosterFor('frost').boss.name) })
}

function errandLine(run: Run, done: number, total: number): string {
  const count = { a: done, b: total }
  return run.chapter.mission === 'recover' ? t('Bring back the stolen gifts  ({a}/{b})', count)
    : run.chapter.mission === 'charms' ? t('Break the charms Krampus watches through  ({a}/{b})', count)
    : t('Free the captives from the camps  ({a}/{b})', count)
}

/** The hero did one of the chapter's deeds: kept for this run, told to the host when it is theirs to be paid for (a captive's freeing always, since it springs that camp's ambush), and called out on screen. */
function did(run: Run, bit: number) {
  const owed = mine(run) && !(getGravewatch().questTalks & (1 << bit))
  heard |= 1 << bit
  const captive = bit >= QUEST_BIT.captive && bit < QUEST_BIT.item
  if (owed || captive) gravewatchQuestTalk(run.map, bit)
  const { done, total } = errand(run)
  const mission = run.chapter.mission
  if (bit === QUEST_BIT.guide) {
    announce(t('NEW OBJECTIVE'), total > 0 ? errandLine(run, done, total) : bossLine(run), 'notify')
  } else if (bit === QUEST_BIT.find) {
    announce(t('BONUS COMPLETE'), t('You found the {who}', { who: t(titleOf(run.chapter.find)) }), 'rare')
  } else if (bit === QUEST_BIT.traps) {
    announce(t('BONUS COMPLETE'), t('{n} raiders finished on the rune traps', { n: QUEST_TRAP_KILLS }), 'rare')
  } else if (captive) {
    const held = captives()
    const freed = held.filter((p) => has(run, p.bit)).length
    const who = placed.find((p) => p.bit === bit)
    announce(t('CAPTIVE FREED  ({a}/{b})', { a: freed, b: held.length }), t('The {who} is free', { who: t(who?.title ?? '') }), mission === 'rescue' ? 'notify' : 'rare')
    if (mission === 'rescue' && freed >= held.length) announce(t('NEW OBJECTIVE'), bossLine(run))
  } else {
    const left = total - done
    if (mission === 'charms') announce(t('CHARM BROKEN  ({a}/{b})', { a: done, b: total }), left > 0 ? t('{n} still watching', { n: left }) : t('He is blind here now'), 'notify')
    else announce(t('GIFTS RECOVERED  ({a}/{b})', { a: done, b: total }), left > 0 ? t('{n} still to find', { n: left }) : t('Every one of them is back'), 'notify')
    if (left <= 0) announce(t('NEW OBJECTIVE'), bossLine(run))
  }
}

/** The guards of a captive's camp still standing. */
function guards(p: Placed): number {
  return p.camp ? livingEnemiesIn(p.camp.x0, p.camp.z0, p.camp.x1, p.camp.z1) : 0
}

export type QuestObjective = { text: string; done: boolean; bonus?: boolean }

function objectives(run: Run, bossDown: boolean): QuestObjective[] {
  const held = captives()
  const freed = held.filter((p) => has(run, p.bit)).length
  const { done, total } = errand(run)
  const rescue = run.chapter.mission === 'rescue'
  const list: QuestObjective[] = [{ text: t('Speak with the {who}', { who: t(titleOf(run.chapter.guide)) }), done: has(run, QUEST_BIT.guide) }]
  if (total > 0) list.push({ text: errandLine(run, done, total), done: done >= total })
  list.push({ text: bossLine(run), done: bossDown })
  if (!rescue && held.length) list.push({ text: t('Free the captives from the camps  ({a}/{b})', { a: freed, b: held.length }), done: freed >= held.length, bonus: true })
  if (placed.some((p) => p.bit === QUEST_BIT.find)) {
    list.push({ text: t('Find the {who} off the trail', { who: t(titleOf(run.chapter.find)) }), done: has(run, QUEST_BIT.find), bonus: true })
  }
  if (frostTrapCount() > 0) {
    const kills = Math.min(QUEST_TRAP_KILLS, frostTrapKills())
    list.push({
      text: t('Finish {n} raiders on the rune traps  ({a}/{n})', { n: QUEST_TRAP_KILLS, a: has(run, QUEST_BIT.traps) ? QUEST_TRAP_KILLS : kills }),
      done: has(run, QUEST_BIT.traps), bonus: true
    })
  }
  return list
}

function rewardLine(chapter: QuestChapter): string {
  return chapter.prize === 'legendary'
    ? t('Reward: {n} snowflakes and a legendary piece of armor', { n: chapter.flakes })
    : t('Reward: {n} snowflakes and an epic piece of armor', { n: chapter.flakes })
}

function chapterLine(run: Run): string {
  return t('Chapter {n}: {title}', { n: run.map, title: t(run.chapter.title) })
}

/** What the chapter being walked asks of the party, for the tracker in the dungeon. `bossDown`: the one who holds the gorge has fallen. */
export function questObjectives(bossDown: boolean): { title: string; items: QuestObjective[]; reward: string } | undefined {
  const run = runChapter()
  if (!run) return undefined
  return { title: chapterLine(run), items: objectives(run, bossDown), reward: rewardLine(run.chapter) }
}

/** Where the mark leads right now (src/questTrail.ts): the one waiting to be spoken to, then what the errand asks for (each captive still caged; the nearest gift or charm), then the boss's room; nowhere once he is down. */
export function questTarget(bossDown: boolean): { x: number; z: number } | undefined {
  const run = runChapter()
  if (!run || !placed.length) return undefined
  if (!has(run, QUEST_BIT.guide)) return placed.find((p) => p.bit === QUEST_BIT.guide)
  if (run.chapter.mission === 'rescue') {
    const next = captives().find((p) => !has(run, p.bit))
    if (next) return next
  } else {
    const hero = Transform.getOrNull(engine.PlayerEntity)?.position
    const left = items.filter((i) => !has(run, i.bit))
    if (left.length) return hero ? left.reduce((a, b) => (Math.hypot(a.x - hero.x, a.z - hero.z) <= Math.hypot(b.x - hero.x, b.z - hero.z) ? a : b)) : left[0]
  }
  return bossDown ? undefined : lair
}

/** What the hold-to-talk ring says over one of the chapter's captives, and whether they can be freed yet; undefined for anyone else. */
export function questPrompt(title: string): { hint: string; locked: boolean } | undefined {
  const run = runChapter()
  if (!run) return undefined
  const p = placed.find((x) => x.title === title)
  if (!p || p.bit < QUEST_BIT.captive || has(run, p.bit)) return undefined
  return guards(p) > 0 ? { hint: 'defeat their guards first', locked: true } : { hint: 'hold to free', locked: false }
}

/** The chapter's word from this character, played as a scene. Hearing them out (freeing them, for a captive) pays once, and only a hero whose own chapter this is. `close` ends the talk. */
export function questTalk(title: string, close: () => void): TalkOpen | undefined {
  const run = runChapter()
  if (!run) return undefined
  const p = placed.find((x) => x.title === title)
  if (!p) return undefined
  const captive = p.bit >= QUEST_BIT.captive
  const done = has(run, p.bit)
  const owed = !done && mine(run)
  // A captive already freed has only their thanks left.
  const lines = captive && done ? p.talk.lines.slice(-1) : p.talk.lines
  const word = captive ? (done ? 'Farewell' : 'Free them') : 'Understood'
  return {
    title, lines: lines.map((line) => t(line)), index: 0, scene: true,
    action: {
      label: owed ? `${t(word)}  (+${t('{n} snowflakes', { n: p.talk.flakes })})` : t(word),
      run: () => {
        close()
        if (done) return
        did(run, p.bit)
        if (captive) openCage(p)
      }
    }
  }
}

// --- the cages ---------------------------------------------------------------------------

function raiseCage(p: Placed) {
  const cage = engine.addEntity()
  Transform.create(cage, {
    position: Vector3.create(p.x, floorY(), p.z),
    rotation: Quaternion.fromEulerDegrees(0, (p.yaw * 180) / Math.PI, 0),
    scale: Vector3.create(1.35, 1.05, 1.35)
  })
  GltfContainer.create(cage, { src: CAGE, invisibleMeshesCollisionMask: 0, visibleMeshesCollisionMask: 0 })
  cages.set(p.bit, cage)
}

/** The bars come off in a burst of ice. */
function openCage(p: Placed) {
  const cage = cages.get(p.bit)
  if (cage === undefined) return
  cages.delete(p.bit)
  engine.removeEntity(cage)
  fxMagicBurst(Vector3.create(p.x, floorY() + 1.1, p.z), Color4.create(0.6, 0.92, 1, 1), 1.3)
  fxSound('ice_shatter', 0.8)
}

function clearCages() {
  for (const cage of cages.values()) engine.removeEntity(cage)
  cages.clear()
}

// --- the word that comes up when something is done ---------------------------------------------

type Banner = { kicker: string; text: string; sound?: FxSound }

/** How long one stays up, and how long it takes to come and go (seconds). */
const BANNER_SECONDS = 3.4
const BANNER_FADE = 0.35

const banners: Banner[] = []
let bannerAge = 0

function announce(kicker: string, text: string, sound?: FxSound) {
  banners.push({ kicker, text, sound })
}

/** The line across the top of the screen right now, and how lit it is (0 to 1). */
export function questBanner(): { kicker: string; text: string; alpha: number } | undefined {
  const b = banners[0]
  if (!b || bannerAge <= 0) return undefined
  return { kicker: b.kicker, text: b.text, alpha: Math.max(0, Math.min(1, bannerAge / BANNER_FADE, (BANNER_SECONDS - bannerAge) / BANNER_FADE)) }
}

function tickBanners(dt: number) {
  // A shot has the screen; what there is to say waits for it.
  if (!banners.length || cinematicPlaying()) return
  if (bannerAge <= 0 && banners[0].sound) fxSound(banners[0].sound, 0.7)
  bannerAge += Math.max(dt, 0.001)
  if (bannerAge >= BANNER_SECONDS) {
    banners.shift()
    bannerAge = 0
  }
}

// --- the voices ------------------------------------------------------------------------------

let voice: Entity | undefined

/** A spoken line (sounds/voice/<name>.mp3, tools/generate-voice.mjs), heard at the same level wherever the camera is. */
function say(name: string) {
  if (voice === undefined) {
    voice = engine.addEntity()
    Transform.create(voice)
  }
  AudioSource.createOrReplace(voice, { audioClipUrl: `sounds/voice/${name}.mp3`, playing: true, loop: false, volume: 1, global: true })
}

function hush() {
  if (voice !== undefined && AudioSource.has(voice)) AudioSource.getMutable(voice).playing = false
}

// --- the chapter closes: Krampus is seen -------------------------------------------------------

/** How large he stands beside the heroes, and how high that puts his head (metres). */
const DEMON_SCALE = 2.4
const DEMON_TALL = 4.6

let demon: Entity | undefined

/** His body, built out of sight when a chapter's gorge is raised so it is in by the time he is wanted. */
function raiseDemon() {
  if (demon !== undefined) return
  demon = engine.addEntity()
  Transform.create(demon, { position: Vector3.create(0, -60, 0), scale: Vector3.create(DEMON_SCALE, DEMON_SCALE, DEMON_SCALE) })
  setEquipmentAvatar(demon, 'dk-demon', { ...DEFAULT_LOADOUTS.vanguard, weapon: 'dk-halberd-01' }, false)
  setEquipmentVisible(demon, false)
  setEquipmentMotion(demon, 'menace', true)
}

function hideDemon() {
  if (demon === undefined) return
  setEquipmentVisible(demon, false)
  Transform.getMutable(demon).position = Vector3.create(0, -60, 0)
}

/** What a chapter came to, kept from the moment its boss fell for the results screen. */
export type QuestSummary = { title: string; items: QuestObjective[]; reward: string; own: boolean }

let summary: QuestSummary | undefined
/** The chapter being walked, as last seen running: the closing shot and the summary outlive the run. */
let last: Run | undefined
/** The boss has been seen alive in this gorge, and then seen to fall. */
let bossSeen = false
let closed = false
/** Seconds left in which the closing shot may still begin (another shot may have the camera for a moment). */
let closing = 0

/** The results screen's account of the chapter just won; undefined for any other run. */
export function questSummary(): QuestSummary | undefined {
  const party = myParty()
  return party && party.level === FROST_LEVEL.id && party.state === 'done' ? summary : undefined
}

/** The closing shot: the chapter called done over the hero, then Krampus across the boss's room, speaking. True once it has begun or cannot. */
function startClose(run: Run): boolean {
  const hero = Transform.getOrNull(engine.PlayerEntity)?.position
  if (!hero) return true
  // The last chapter: he was the boss, and the narrator has the last word.
  if (run.chapter.finale) {
    return playQuestEnding(
      Vector3.create(hero.x, floorY(), hero.z), t('THE LONG NIGHT'), t('THE NIGHT IS OVER'), t(run.chapter.ending ?? ''),
      () => { fxSound('bell', 0.8); say('night_end') }, hush
    )
  }
  if (!lair || demon === undefined) return true
  // He stands on the far side of the boss's room from the hero, on floor.
  let dx = lair.x - hero.x
  let dz = lair.z - hero.z
  let d = Math.hypot(dx, dz)
  if (d < 1) { dx = 0; dz = -1; d = 1 }
  dx /= d
  dz /= d
  const reach = [d + 6, d + 3, d, 10, 8].filter((k) => k >= 8).find((k) => isDungeonFloor(hero.x + dx * k, hero.z + dz * k)) ?? 8
  const y = floorY()
  const spot = Vector3.create(hero.x + dx * reach, y, hero.z + dz * reach)
  const body = demon
  return playChapterClose(
    Vector3.create(hero.x, y, hero.z), spot, DEMON_TALL,
    t('THE LONG NIGHT  ·  CHAPTER {n}', { n: run.map }), t('CHAPTER COMPLETE'), t(run.chapter.krampus),
    {
      appear: () => {
        const tr = Transform.getMutable(body)
        tr.position = spot
        tr.rotation = Quaternion.fromEulerDegrees(0, (Math.atan2(-dx, -dz) * 180) / Math.PI, 0)
        setEquipmentVisible(body, true)
        setEquipmentMotion(body, 'menace', true)
        fxMagicBurst(Vector3.create(spot.x, y + 2.2, spot.z), Color4.create(1, 0.2, 0.1, 1), 2.2)
        fxSound('roar', 0.6)
        fxSound('dark_chant', 0.5)
        say(`krampus_${run.map}`)
      },
      vanish: () => {
        fxMagicBurst(Vector3.create(spot.x, y + 2.2, spot.z), Color4.create(0.85, 0.93, 1, 1), 2.2)
        fxSound('wind_gust', 0.7)
        hideDemon()
      },
      end: () => {
        hideDemon()
        hush()
      }
    }
  )
}

// --- the hall and the menu ---------------------------------------------------------------

/** The hero's own next chapter; undefined for a guest, after the event, or before the host has answered. `chapter` is unset once every one written is done. */
function place(): { n: number; chapter: QuestChapter | undefined } | undefined {
  const sheet = getGravewatch()
  if (!sheet.known || sheet.over || sheet.guest) return undefined
  return { n: sheet.quest + 1, chapter: QUEST_CHAPTERS[sheet.quest] }
}

/** Under the Long Night on the dungeon menu: the chapter a run from here walks (`here`), or that the story waits. */
export function questLobbyNote(): { text: string; here: boolean } | undefined {
  const q = place()
  if (!q) return undefined
  if (!q.chapter) return { text: t('Every chapter so far is done. More open soon.'), here: false }
  return { text: t('Chapter {n} of {m}: {title}', { n: q.n, m: QUEST_CHAPTERS.length, title: t(q.chapter.title) }), here: true }
}

/** The tracker's line in the hall; undefined when the hero has no part in the quest. */
export function questGoal(): string | undefined {
  const q = place()
  if (!q) return undefined
  if (!q.chapter) return t('The trail has gone cold for now. More chapters open soon.')
  return t('Chapter {n}: {title}. Press Play and choose The Long Night.', { n: q.n, title: t(q.chapter.title) })
}

// --- the chapter opens, and is watched -------------------------------------------------------

/** A gorge has just been raised: its opening shot waits here until the run is on and the hero stands in it. */
let opening: { door: Vector3; guide: Vector3; wait: number } | undefined
/** Ambushes already called out, and seconds until the camps and the things on the floor are looked at again. */
let ambushesSeen = 0
let watchIn = 0
let clock = 0

function watch(run: Run) {
  const rival = getWorldRivalState()
  // A captive's guards have fallen: say so once, to whoever has not freed them yet.
  if (rival.total > 0) {
    for (const p of captives()) {
      if (p.open || has(run, p.bit) || guards(p) > 0) continue
      p.open = true
      announce(t('THE GUARDS ARE DOWN'), t('Free the {who}', { who: t(p.title) }), 'notify')
    }
  }
  // What lies on the floor glows, and goes once another hero's ledger says it is taken.
  const charm = run.chapter.mission === 'charms'
  for (const item of items) {
    if (!item.glow) continue
    if (has(run, item.bit)) { dropItem(item); continue }
    updateDecal(item.glow, true, Vector3.create(item.x, floorY(), item.z), charm ? 1.5 : 1.1, 0.55 + 0.35 * Math.abs(Math.sin(clock * 2)), charm ? BLOOD : GOLD)
  }
}

function update(dt: number) {
  const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0
  clock += step
  tickBanners(step)
  const run = runChapter()
  const rival = getWorldRivalState()
  if (run) {
    last = run
    if (mine(run)) {
      own = true
      heard |= getGravewatch().questTalks
    }
    if (rival.total > 0 && rival.bossAlive) bossSeen = true
    // The trap bonus is the one deed nobody is spoken to for: it is claimed when the host's tally reaches it.
    if (!trapsClaimed && frostTrapKills() >= QUEST_TRAP_KILLS) {
      trapsClaimed = true
      did(run, QUEST_BIT.traps)
    }
    if (frostAmbushes() > ambushesSeen) {
      ambushesSeen = frostAmbushes()
      announce(t('AMBUSH'), t('Raiders were lying in wait'))
    }
    watchIn -= step
    if (watchIn <= 0) {
      watchIn = 0.1
      watch(run)
    }
  }
  // The one who holds the gorge has fallen: the chapter's account is taken now, and its closing shot begins.
  if (last && bossSeen && !closed && rival.total > 0 && !rival.bossAlive) {
    closed = true
    summary = { title: chapterLine(last), items: objectives(last, true), reward: rewardLine(last.chapter), own }
    banners.length = 0
    bannerAge = 0
    closing = 5
  }
  if (closing > 0 && last) {
    closing -= step
    if (startClose(last)) closing = 0
  }
  if (!opening) return
  opening.wait -= step
  if (opening.wait <= 0) { opening = undefined; return }
  const sheet = getGravewatch()
  if (!run || !sheet.known || sceneTransitionActive() || !getPlayerCharacterState().visible) return
  // Shown once: to a hero whose own chapter this is, until they have done anything in it.
  if (!mine(run) || sheet.questTalks) { opening = undefined; return }
  const began = playChapterOpening(
    opening.door, opening.guide, t('THE LONG NIGHT  ·  CHAPTER {n}', { n: run.map }), t(run.chapter.title),
    { text: t(run.chapter.narration), say: () => say(`night_open_${run.map}`) }
  )
  if (began) opening = undefined
}

export function initializeLongNight() {
  if (isHeadless()) return
  onDungeonLoaded((state) => {
    opening = undefined
    heard = 0
    own = false
    trapsClaimed = false
    lair = undefined
    placed = []
    placedFor = undefined
    last = undefined
    bossSeen = false
    closed = false
    closing = 0
    summary = undefined
    ambushesSeen = 0
    banners.length = 0
    bannerAge = 0
    clearCages()
    clearItems()
    hideDemon()
    if (state.style.id !== 'frost' || !state.dungeon) return
    const run = runChapter()
    const laid = lay(state.dungeon, state.style)
    const boss = state.dungeon.rooms.find((r) => r.kind === 'boss')
    lair = boss ? middle(state.style, boss) : undefined
    if (!run) return
    // Whoever is still held (a hero back for another try has the ones they freed on the host's ledger) stands caged.
    for (const p of laid) if (p.bit >= QUEST_BIT.captive && !has(run, p.bit)) raiseCage(p)
    // ...and what the errand asks for lies where it was left.
    items = layItems(state.dungeon, state.style, run)
    for (const item of items) if (!has(run, item.bit)) raiseItem(item, run.chapter.mission === 'charms')
    if (!run.chapter.finale) raiseDemon()
    const door = middle(state.style, state.dungeon.entrance)
    const guide = guideSpot(state.style, state.dungeon)
    const y = floorLift(state.style)
    opening = { door: Vector3.create(door.x, y, door.z), guide: Vector3.create(guide[0], y, guide[1]), wait: 20 }
  })
  // A pile of gifts or a charm within reach takes the same hold-E ring as the folk (src/hallPrompt.ts).
  registerHallPromptTarget(() => {
    const run = runChapter()
    const hero = Transform.getOrNull(engine.PlayerEntity)?.position
    if (!run || !hero || !items.length) return undefined
    const near = items.find((i) => i.entity !== undefined && !has(run, i.bit) && Math.hypot(i.x - hero.x, i.z - hero.z) <= ITEM_REACH)
    if (!near) return undefined
    const charm = run.chapter.mission === 'charms'
    return {
      key: `quest-item:${near.bit}`, x: near.x, z: near.z, at: Vector3.create(0.9, 1.4, 0),
      title: charm ? t('Krampus\'s charm') : t('Stolen gifts'), hint: charm ? t('hold to break') : t('hold to take'), run: () => takeItem(near)
    }
  })
  engine.addSystem(update)
}
