// The short shots: a few seconds where the camera leaves the hero's shoulder
// for a rig of its own, and comes back. Two of them so far: the boss taking
// the room as he wakes, and a legendary coming up out of the bag as it is
// picked up. Both ride one runner, so the freeze, the skip and the hand-back
// are written once.
//
// A shot is a list of keys (seconds, where the camera stands, what it looks
// at). On desktop one rig eases between the keys every tick and looks at a
// focus entity that eases with it, the way the pit's offering plays
// (src/pitCinematic.ts). The phone (Godot) applies scene-written Transforms
// once per scene tick, so a rig moved that way steps; what it does glide every
// render frame is the transition between two virtual cameras. There each key
// is its own fixed mount and MainCamera is retargeted mount to mount with the
// leg's length as the transition, the same trick the overhead camera's relay
// uses (src/dungeon/crawlerCamera.ts). Mounts hold a fixed rotation toward
// the focus rather than a look-at, which that client turns into a tilt.
//
// The hero's own body stays in the shot, so none of this goes through
// src/sceneCamera.ts, which hides it for the menus. The HUD and the hall's
// prompt ask cinematicPlaying() and stand aside; a press of E, a click or a
// tap skips a shot that allows it.

import {
  Animator, ColliderLayer, engine, Entity, GltfContainer, InputAction, InputModifier, inputSystem, MainCamera, PointerEventType, Transform, VirtualCamera
} from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { fxGlitter, fxLootBeam, fxMagicBurst, fxNumber, fxSlam, fxSound, fxWoodHit } from './combatFx'
import { isDungeonFloor, resumeDungeonCamera, suspendDungeonCamera } from './dungeon'
import { isMobile } from '@dcl/sdk/platform'
import { isGodotClient } from './explorerAgent'
import { showGear } from './gearShow'
import { t } from './i18n'
import { heroPosition, isHeadless, publishPitEvent } from './multiplayer'
import { pitCinematicPlaying } from './pitCinematic'
import { getPlayerCombatPose, playScriptedMotion } from './playerCharacter'
import { isSceneCameraOpen } from './sceneCamera'
import { SEA_BELOW } from './sea'

/** Where the camera is and what it looks at, `at` seconds into the shot. */
type Key = { at: number; position: Vector3; focus: Vector3 }

type Shot = {
  keys: Key[]
  skippable: boolean
  /** Runs every tick with the seconds elapsed (the reveal's beats and the item's rise). */
  onTick?: (t: number, dt: number) => void
  onEnd?: () => void
  /** A story shot: black bars for its length, and a title that fades in at `from` and out by `to` (seconds). */
  card?: { kicker: string; title: string; from: number; to: number }
  /** A conversation's shot: it lasts while this says so, however long the keys run. */
  hold?: () => boolean
  /** Words spoken over the shot, shown as a subtitle from `from` to `to` (seconds); `who` is empty for a narrator. */
  line?: { who: string; text: string; from: number; to: number }
  /** A shot that comes on mid-fight is not skipped before this many seconds, so the last swings do not end it. */
  skipAfter?: number
}

/** The cut into the first key. */
const CUT_SECONDS = 0.4
/** A skip is not read before this, so the press that brought the shot on does not also end it. */
const SKIP_ARMED_AFTER = 0.35

const GOLD = Color4.create(1, 0.78, 0.3, 1)
const WHITE = Color4.create(1, 1, 1, 1)
const EMBER = Color4.create(0.85, 0.2, 0.1, 1)

let shot: Shot | undefined
let elapsed = 0
/** Desktop: the one rig and its focus. */
let rig: Entity | undefined
let focus: Entity | undefined
/** Phone: a mount per key, kept and reused; and which leg the camera is on. */
const mounts: Entity[] = []
let leg = 0
let systemAdded = false

/** The camera is a shot's: HUD, prompts and the hero's swings stand aside. */
export function cinematicPlaying(): boolean {
  return shot !== undefined
}

/** ...and a press ends it. */
export function cinematicSkippable(): boolean {
  return !!shot?.skippable && elapsed >= (shot.skipAfter ?? SKIP_ARMED_AFTER)
}

/** A story shot's title card: what it reads and how lit it is right now (0 to 1). The HUD draws the black bars while there is one. */
export function cinematicCard(): { kicker: string; title: string; alpha: number } | undefined {
  const card = shot?.card
  if (!card) return undefined
  const alpha = Math.max(0, Math.min(1, (elapsed - card.from) / 0.7, (card.to - elapsed) / 0.7))
  return { kicker: card.kicker, title: card.title, alpha }
}

/** What is being said over the shot right now, for the subtitle. */
export function cinematicLine(): { who: string; text: string } | undefined {
  const line = shot?.line
  return line && elapsed >= line.from && elapsed <= line.to ? { who: line.who, text: line.text } : undefined
}

/** A story shot (a chapter's opening, or someone being heard out): the HUD draws black bars over and under it. */
export function cinematicLetterbox(): boolean {
  return !!shot && (!!shot.card || !!shot.hold)
}

export function initializeCinematics() {
  if (systemAdded || isHeadless()) return
  systemAdded = true
  engine.addSystem(update)
}

/** Whether a shot may begin now: nothing else has the camera. */
function canStart(): boolean {
  return !isHeadless() && shot === undefined && !pitCinematicPlaying() && !isSceneCameraOpen()
}

function ease(x: number) {
  const k = Math.max(0, Math.min(1, x))
  return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2
}

function lookAt(from: Vector3, to: Vector3): Quaternion {
  const dir = Vector3.subtract(to, from)
  if (Vector3.lengthSquared(dir) < 1e-6) return Quaternion.Identity()
  return Quaternion.lookRotation(dir, Vector3.Up())
}

function start(next: Shot): boolean {
  if (!canStart() || next.keys.length < 2) return false
  shot = next
  elapsed = 0
  leg = 0
  // Mobile runs the event beats in the gameplay view without taking the camera.
  if (isMobile()) return true
  // The follow camera lets go first, then the rig takes MainCamera; the hero is held still.
  suspendDungeonCamera()
  InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableAll: true }) })
  const first = next.keys[0]
  if (isGodotClient()) {
    for (let i = 0; i < next.keys.length; i++) {
      const key = next.keys[i]
      const mount = mounts[i] ?? (mounts[i] = engine.addEntity())
      Transform.createOrReplace(mount, { position: Vector3.clone(key.position), rotation: lookAt(key.position, key.focus) })
      // Leg i glides from the moment the camera has reached mount i-1 until key i's time (the cut is over before the first leg is sent).
      const seconds = i === 0 ? CUT_SECONDS : key.at - next.keys[i - 1].at - (i === 1 ? CUT_SECONDS : 0)
      VirtualCamera.createOrReplace(mount, { defaultTransition: { transitionMode: VirtualCamera.Transition.Time(Math.max(0.05, seconds)) } })
    }
    MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: mounts[0] })
    return true
  }
  if (rig === undefined || focus === undefined) {
    rig = engine.addEntity()
    focus = engine.addEntity()
  }
  Transform.createOrReplace(focus, { position: Vector3.clone(first.focus) })
  Transform.createOrReplace(rig, { position: Vector3.clone(first.position), rotation: lookAt(first.position, first.focus) })
  VirtualCamera.createOrReplace(rig, { lookAtEntity: focus, defaultTransition: { transitionMode: VirtualCamera.Transition.Time(CUT_SECONDS) } })
  MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: rig })
  return true
}

/** The camera is handed back: the follow camera first, then the rig let go of only if nothing else took MainCamera. */
function release() {
  const ending = shot
  shot = undefined
  if (isMobile()) {
    ending?.onEnd?.()
    return
  }
  const current = InputModifier.getOrNull(engine.PlayerEntity)
  if (current?.mode?.$case === 'standard' && current.mode.standard.disableAll) InputModifier.deleteFrom(engine.PlayerEntity)
  resumeDungeonCamera()
  const mainCamera = MainCamera.getMutableOrNull(engine.CameraEntity)
  const held = mainCamera?.virtualCameraEntity
  if (mainCamera && held !== undefined && (held === rig || mounts.includes(held as Entity))) mainCamera.virtualCameraEntity = undefined
  ending?.onEnd?.()
}

function update(dt: number) {
  const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0
  if (!shot) return
  elapsed += step
  const keys = shot.keys
  const last = keys[keys.length - 1]
  if (cinematicSkippable() && (
    inputSystem.isTriggered(InputAction.IA_PRIMARY, PointerEventType.PET_DOWN) ||
    inputSystem.isTriggered(InputAction.IA_POINTER, PointerEventType.PET_DOWN) ||
    inputSystem.isTriggered(InputAction.IA_JUMP, PointerEventType.PET_DOWN))) {
    release()
    return
  }
  if (isMobile()) {
    shot.onTick?.(elapsed, step)
    if (shot.hold ? !shot.hold() : elapsed >= last.at) release()
    return
  }
  if (isGodotClient()) {
    // The camera is sent on to the next mount as it reaches this one (the first, once the cut has landed).
    while (leg + 1 < keys.length && elapsed >= keys[leg].at + (leg === 0 ? CUT_SECONDS : 0)) {
      leg++
      MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: mounts[leg] })
    }
  } else if (rig !== undefined && focus !== undefined) {
    let i = 0
    while (i + 1 < keys.length - 1 && elapsed >= keys[i + 1].at) i++
    const a = keys[i]
    const b = keys[Math.min(i + 1, keys.length - 1)]
    const k = b.at > a.at ? ease((elapsed - a.at) / (b.at - a.at)) : 1
    Transform.getMutable(rig).position = Vector3.lerp(a.position, b.position, k)
    Transform.getMutable(focus).position = Vector3.lerp(a.focus, b.focus, k)
  }
  shot.onTick?.(elapsed, step)
  if (shot.hold ? !shot.hold() : elapsed >= last.at) release()
}

/** Unit vectors for a facing: yaw 0 looks along +Z, PI/2 along +X; right is a quarter turn on. */
function facingAxes(yaw: number): { forward: Vector3; right: Vector3 } {
  return { forward: Vector3.create(Math.sin(yaw), 0, Math.cos(yaw)), right: Vector3.create(Math.cos(yaw), 0, -Math.sin(yaw)) }
}

/** A camera spot pulled in toward `toward` until it stands over dungeon floor (a wall or rock would swallow the shot). */
function onFloor(spot: Vector3, toward: Vector3): Vector3 {
  let p = spot
  for (let i = 0; i < 4 && !isDungeonFloor(p.x, p.z); i++) p = Vector3.lerp(p, toward, 0.3)
  return p
}

// --- the Long Night: a chapter opens ----------------------------------------------------

const CHAPTER_SECONDS = 8.4

/**
 * A chapter of the Long Night begins (src/longNight.ts): the camera hangs high
 * over where the party came in, looking up the trail into the snow while the
 * chapter's name comes up; drops across the party; and settles close on the
 * one who is waiting for them. `door` is the middle of the room they arrive
 * in, `guide` where that character stands (both at floor height). A narrator
 * speaks over it (`narration`; `say` starts the voice). A press skips it.
 */
export function playChapterOpening(door: Vector3, guide: Vector3, kicker: string, title: string, narration?: { text: string; say: () => void }): boolean {
  if (!canStart()) return false
  // From the guide toward the party, and a step to the side of that line.
  const dx = door.x - guide.x
  const dz = door.z - guide.z
  const d = Math.hypot(dx, dz) || 1
  const ux = dx / d
  const uz = dz / d
  const face = Vector3.create(guide.x, guide.y + 1.45, guide.z)
  const close = (back: number, side: number, up: number) =>
    Vector3.create(guide.x + ux * back - uz * side, guide.y + up, guide.z + uz * back + ux * side)
  let sounded = false
  let spoken = false
  return start({
    keys: [
      { at: 0, position: onFloor(Vector3.create(door.x - 6, door.y + 9, door.z + 7), door), focus: Vector3.create(door.x, door.y + 1, door.z - 16) },
      { at: 3.4, position: onFloor(Vector3.create(door.x - 5, door.y + 3.4, door.z + 3.5), door), focus: Vector3.create(door.x + 1, door.y + 1.2, door.z - 2) },
      { at: 6.2, position: close(2.6, 1.1, 1.6), focus: face },
      // The last second barely moves: the shot rests on them before the camera is handed back.
      { at: CHAPTER_SECONDS, position: close(2.3, 1, 1.55), focus: face }
    ],
    skippable: true,
    card: { kicker, title, from: 0.6, to: 5.4 },
    line: narration ? { who: '', text: narration.text, from: 1, to: CHAPTER_SECONDS - 0.2 } : undefined,
    onTick: (s) => {
      if (!sounded && s >= 0.5) { sounded = true; fxSound('wind_gust', 0.6); fxSound('sleigh_bells', 0.45) }
      if (narration && !spoken && s >= 1) { spoken = true; narration.say() }
    }
  })
}

// --- the Long Night: a chapter closes ----------------------------------------------------

/** When the closing shot cuts from the party to Krampus, and when he goes (seconds). */
const CLOSE_CUT = 3.3
const CLOSE_GONE = 9.9
const CLOSE_SECONDS = 10.5

/**
 * A chapter's boss has fallen (src/longNight.ts): the camera rises off the
 * hero while the chapter is called done, then cuts across the room to
 * Krampus, who has been watching, pushes in low on him as he speaks, and he
 * is gone. `hero` and `demon` are at floor height; `tall` is how high his
 * head stands. `appear` brings him on and starts his voice, `vanish` takes
 * him away, `end` runs whenever the shot is over (a press skips it).
 */
export function playChapterClose(
  hero: Vector3, demon: Vector3, tall: number, kicker: string, title: string, words: string,
  beats: { appear: () => void; vanish: () => void; end: () => void }
): boolean {
  if (!canStart()) return false
  // From Krampus toward the hero, and a step to the side of that line.
  const dx = hero.x - demon.x
  const dz = hero.z - demon.z
  const d = Math.hypot(dx, dz) || 1
  const ux = dx / d
  const uz = dz / d
  const chest = Vector3.create(hero.x, hero.y + 1.2, hero.z)
  const head = Vector3.create(demon.x, demon.y + tall * 0.8, demon.z)
  const byHero = (back: number, side: number, up: number) =>
    onFloor(Vector3.create(hero.x + ux * back - uz * side, hero.y + up, hero.z + uz * back + ux * side), hero)
  const byDemon = (back: number, side: number, up: number) =>
    onFloor(Vector3.create(demon.x + ux * back - uz * side, demon.y + up, demon.z + uz * back + ux * side), demon)
  let appeared = false
  let vanished = false
  return start({
    keys: [
      { at: 0, position: byHero(3, 1.4, 1.1), focus: chest },
      { at: CLOSE_CUT - 0.1, position: byHero(5.5, 2.2, 3.6), focus: chest },
      // The cut: one tenth of a second from the hero's side of the room to his.
      { at: CLOSE_CUT, position: byDemon(Math.min(9, d * 0.7), 1.6, 1.5), focus: head },
      { at: CLOSE_GONE, position: byDemon(Math.min(5.5, d * 0.45), 1, 1.1), focus: head },
      { at: CLOSE_SECONDS, position: byDemon(Math.min(5.5, d * 0.45), 1, 1.1), focus: head }
    ],
    skippable: true,
    skipAfter: 1.5,
    card: { kicker, title, from: 0.4, to: CLOSE_CUT - 0.2 },
    line: { who: 'Krampus', text: words, from: CLOSE_CUT + 0.5, to: CLOSE_GONE },
    onTick: (s) => {
      if (!appeared && s >= CLOSE_CUT) { appeared = true; beats.appear() }
      if (!vanished && s >= CLOSE_GONE) { vanished = true; beats.vanish() }
    },
    onEnd: beats.end
  })
}

/**
 * The last chapter's boss has fallen, and he was Krampus: the camera rises
 * slowly off the hero while the story is called done and the narrator has
 * the last word (`say` starts the voice, `end` runs whenever the shot is over).
 */
export function playQuestEnding(hero: Vector3, kicker: string, title: string, words: string, say: () => void, end: () => void): boolean {
  if (!canStart()) return false
  const chest = Vector3.create(hero.x, hero.y + 1.2, hero.z)
  const spot = (back: number, side: number, up: number) => onFloor(Vector3.create(hero.x + side, hero.y + up, hero.z + back), hero)
  let spoken = false
  return start({
    keys: [
      { at: 0, position: spot(3, 1.4, 1.1), focus: chest },
      { at: 5, position: spot(6, 2.6, 4.2), focus: chest },
      { at: CLOSE_SECONDS, position: spot(8.5, 3.4, 7), focus: chest }
    ],
    skippable: true,
    skipAfter: 1.5,
    card: { kicker, title, from: 0.4, to: 3.4 },
    line: { who: '', text: words, from: 1.5, to: CLOSE_SECONDS - 0.2 },
    onTick: (s) => {
      if (!spoken && s >= 1.5) { spoken = true; say() }
    },
    onEnd: end
  })
}

// --- the Long Night: someone is heard out ------------------------------------------------

/**
 * A chapter's character is spoken to (src/hallTalk.ts): the camera comes in
 * over the hero's shoulder and pushes slowly toward the one talking, and
 * stays on them until the conversation ends (`talking`). Their lines run as
 * subtitles under it (src/worldHudUi.tsx); a press turns the page rather
 * than skipping. Both spots are at floor height.
 */
export function playTalkShot(speaker: Vector3, listener: Vector3, talking: () => boolean): boolean {
  if (!canStart()) return false
  const dx = listener.x - speaker.x
  const dz = listener.z - speaker.z
  const d = Math.hypot(dx, dz) || 1
  const ux = dx / d
  const uz = dz / d
  const face = Vector3.create(speaker.x, speaker.y + 1.45, speaker.z)
  const spot = (back: number, side: number, up: number) =>
    onFloor(Vector3.create(speaker.x + ux * back - uz * side, speaker.y + up, speaker.z + uz * back + ux * side), speaker)
  return start({
    keys: [
      { at: 0, position: spot(3.4, 1.3, 1.8), focus: face },
      { at: 9, position: spot(2.3, 0.95, 1.6), focus: face }
    ],
    skippable: false,
    hold: talking
  })
}

// --- the boss wakes -------------------------------------------------------------------

const BOSS_SECONDS = 4

/**
 * The boss has been called (src/dungeonEnemies.ts wake): the camera drops in
 * low and close in front of him as he rises, then cranes up and back to take
 * in the room, and cuts back to the party. Every run; a press skips it. His
 * own brain spends longer than this posing before he comes on, so nobody is
 * hit while held.
 */
export function playBossIntro(at: Vector3, facing: number) {
  if (!canStart()) return
  const { forward, right } = facingAxes(facing)
  const feet = Vector3.create(at.x, at.y, at.z)
  const near = onFloor(Vector3.create(at.x + forward.x * 2.6 + right.x * 1.1, at.y + 1.2, at.z + forward.z * 2.6 + right.z * 1.1), feet)
  const wide = onFloor(Vector3.create(at.x + forward.x * 6.5 + right.x * 2.2, at.y + 4.2, at.z + forward.z * 6.5 + right.z * 2.2), feet)
  const started = start({
    keys: [
      { at: 0, position: near, focus: Vector3.create(at.x, at.y + 1.8, at.z) },
      { at: BOSS_SECONDS, position: wide, focus: Vector3.create(at.x, at.y + 1.2, at.z) }
    ],
    skippable: true
  })
  if (started) fxMagicBurst(Vector3.create(at.x, at.y + 0.3, at.z), EMBER, 1.6)
}

// --- the warden takes his room ----------------------------------------------------------------

/**
 * A stage's warden has arrived with his wave (src/dungeonEnemies.ts wake; the
 * host holds the wave behind him, cheering, for `seconds`): the camera drops
 * in low off his shoulder as he draws himself up, pulls back and across to
 * take in the men behind him as his blade goes up, and climbs out over the
 * room. Shorter than the boss's; a press skips it.
 */
export function playWardenIntro(at: Vector3, facing: number, seconds: number) {
  if (!canStart()) return
  const { forward, right } = facingAxes(facing)
  const feet = Vector3.create(at.x, at.y, at.z)
  const spot = (ahead: number, side: number, up: number) =>
    onFloor(Vector3.create(at.x + forward.x * ahead + right.x * side, at.y + up, at.z + forward.z * ahead + right.z * side), feet)
  const chest = Vector3.create(at.x, at.y + 1.5, at.z)
  // His men stand a few paces behind him: the pull-back looks past him at them.
  const crew = Vector3.create(at.x - forward.x * 2, at.y + 1.2, at.z - forward.z * 2)
  let roared = false
  const started = start({
    keys: [
      { at: 0, position: spot(3.2, 1.4, 1.1), focus: chest },
      { at: seconds * 0.55, position: spot(5.5, -2.4, 2.3), focus: crew },
      { at: seconds, position: spot(7.5, -0.8, 3.8), focus: Vector3.create(at.x, at.y + 1.2, at.z) }
    ],
    skippable: true,
    onTick: (s) => {
      // His blade goes up at 1.35 s (tickCheer): his roar, and his men's with it.
      if (!roared && s >= 1.45) { roared = true; fxSound('roar', 0.9); fxSound('roar', 0.6) }
    }
  })
  if (started) fxMagicBurst(Vector3.create(at.x, at.y + 0.3, at.z), EMBER, 1.2)
}

// --- the captain and his crew -----------------------------------------------------------------

/**
 * The Coast's flagship (src/dungeonEnemies.ts wake, a stage with `intro: 'deck'`):
 * the captain stands before his helm with the crew drawn up behind him. The
 * host holds them there for `seconds` (beginDeckIntro): he rises and
 * flourishes his blade, they throw their swords up and roar, twice. The camera
 * comes in low from the bow, pushes in on him as the blade goes up, swings
 * across to the cheering crew behind him, and cranes up and back over the
 * deck. The crew's shouts are laid here, on the beats the host cheers on.
 */
export function playDeckIntro(at: Vector3, facing: number, seconds: number) {
  if (!canStart()) return
  const { forward, right } = facingAxes(facing)
  const feet = Vector3.create(at.x, at.y, at.z)
  const spot = (ahead: number, side: number, up: number) =>
    onFloor(Vector3.create(at.x + forward.x * ahead + right.x * side, at.y + up, at.z + forward.z * ahead + right.z * side), feet)
  const chest = Vector3.create(at.x, at.y + 1.5, at.z)
  // The crew stand a few paces behind him: the swing looks past his shoulder at them.
  const crew = Vector3.create(at.x - forward.x * 2.6, at.y + 1.3, at.z - forward.z * 2.6)
  const beats = [false, false, false]
  const shout = (volume: number) => {
    fxSound('roar', volume)
    fxSound('roar', volume * 0.7)
  }
  // Behind it all, the Kraken: two arms out of the sea off the stern, over the crew's heads in frame, gone under again before the camera comes home.
  const arms = sternArms(at, forward, right, at.y - SEA_BELOW)
  const sinkAt = seconds - ARM_SINK - 0.3
  const started = start({
    keys: [
      { at: 0, position: spot(8.5, 1.8, 1.2), focus: chest },
      { at: seconds * 0.4, position: spot(4.4, 0.9, 1.6), focus: chest },
      { at: seconds * 0.68, position: spot(3.6, -2.7, 2.2), focus: crew },
      { at: seconds, position: spot(11, -0.6, 5.6), focus: Vector3.create(at.x, at.y + 1, at.z) }
    ],
    skippable: true,
    onTick: (s, dt) => {
      // The captain's blade goes up at 1.35 s; the crew's first cheer starts at 0.9 s and their second at 3.3 s (CHEER beats, dungeonEnemies).
      if (!beats[0] && s >= 1.0) { beats[0] = true; shout(0.8) }
      if (!beats[1] && s >= 1.5) { beats[1] = true; fxSound('roar', 1); fxMagicBurst(Vector3.create(at.x, at.y + 1.2, at.z), EMBER, 0.9) }
      if (!beats[2] && s >= 3.4) { beats[2] = true; shout(0.9) }
      tickSternArms(arms, s, dt, sinkAt)
    },
    onEnd: () => {
      for (const arm of arms) engine.removeEntityWithChildren(arm.root)
    }
  })
  if (started) fxMagicBurst(Vector3.create(at.x, at.y + 0.3, at.z), EMBER, 1.6)
  else for (const arm of arms) engine.removeEntityWithChildren(arm.root)
}

// --- the Kraken shows itself ------------------------------------------------------------------

/** The arm in the show: the kit's rigged tentacle (scripts/rig-tentacle.py) at the fighting arm's scale and a little over, and the crate it breaks. */
const SHOW_ARM_SRC = 'models/kits/coast/coast_tentacle_rig.gltf'
const SHOW_CRATE_SRC = 'models/kits/coast/coast_crate.gltf'
const SHOW_ARM_SCALE = 0.22 * 1.6
const SHOW_ARM_HEIGHT = 27.49 * SHOW_ARM_SCALE
const SHOW_ARMS = 8
/** The arm's clips: up out of the rock (1.33 s), the slam (1.37 s, landing at 0.55), the coil down (0.9 s). */
const ARM_RISE = 1.3
const ARM_SLAM_CONTACT = 0.55
const ARM_SLAM = 1.37
const ARM_SINK = 0.9
const SEA = Color4.create(0.6, 0.95, 0.9, 1)

type ShowArm = {
  root: Entity; body: Entity; crate: Entity | undefined
  at: Vector3; crateAt: Vector3
  riseAt: number; slamAt: number
  up: number; target: number
  rose: boolean; slammed: boolean; broke: boolean; coiled: boolean; sinking: boolean
}

/**
 * The Teeth (src/dungeonEnemies.ts tickStage, a stage with `intro: 'kraken'`):
 * before the Kraken's fighting arms come up, eight of them burst out of the
 * rock all round the islet, one after another, each slamming down on the
 * wreckage in front of it, and coil back under as the camera comes home. The
 * camera opens high over the party's shoulder, drops in low beside one arm
 * for its slam, swings across the islet past the others, and climbs back out.
 * Only a show: nothing here is an enemy, and every client stages its own.
 */
export function playKrakenIntro(center: Vector3, radius: number, seconds: number) {
  const player = Transform.getOrNull(engine.PlayerEntity)?.position
  if (!player || !canStart()) return
  const floor = center.y
  const toParty = Vector3.normalize(Vector3.create(player.x - center.x, 0, player.z - center.z))
  const bearing = Math.atan2(toParty.x, toParty.z)
  const arms: ShowArm[] = []
  for (let k = 0; k < SHOW_ARMS; k++) {
    // The ring starts half a step off the party's bearing, so the two nearest arms stand either side of them, not on them.
    const a = bearing + Math.PI / SHOW_ARMS + (k / SHOW_ARMS) * Math.PI * 2
    let at = Vector3.create(center.x + Math.sin(a) * radius, floor, center.z + Math.cos(a) * radius)
    at = onFloor(at, Vector3.create(center.x, floor, center.z))
    if (Vector3.distance(at, Vector3.create(player.x, floor, player.z)) < 3.5) continue
    // Facing the middle of the islet; the crate lies at arm's reach in front, where the slam lands.
    const facing = Math.atan2(center.x - at.x, center.z - at.z)
    const crateAt = Vector3.create(at.x + Math.sin(facing) * 3.2, floor, at.z + Math.cos(facing) * 3.2)
    const { root, body } = buildShowArm(at, facing, SHOW_ARM_SCALE)
    const crate = engine.addEntity()
    Transform.create(crate, { position: Vector3.clone(crateAt), rotation: Quaternion.fromEulerDegrees(0, (k * 47) % 360, 0) })
    GltfContainer.create(crate, { src: SHOW_CRATE_SRC, visibleMeshesCollisionMask: ColliderLayer.CL_NONE, invisibleMeshesCollisionMask: ColliderLayer.CL_NONE })
    const riseAt = 0.3 + arms.length * 0.28
    arms.push({
      root, body, crate, at, crateAt, riseAt, slamAt: riseAt + ARM_RISE + 0.5 + (arms.length % 3) * 0.35,
      up: 0, target: 0, rose: false, slammed: false, broke: false, coiled: false, sinking: false
    })
  }
  if (arms.length < 2) {
    for (const arm of arms) removeArm(arm)
    return
  }
  const sinkAt = seconds - ARM_SINK - 0.3
  // The arm the camera drops in on: the third up, whose slam lands as the camera reaches it.
  const star = arms[Math.min(2, arms.length - 1)]
  const starFacing = Math.atan2(center.x - star.at.x, center.z - star.at.z)
  const side = Vector3.create(Math.cos(starFacing), 0, -Math.sin(starFacing))
  const partyEye = onFloor(Vector3.create(player.x - toParty.x * 1.5, floor + 6.5, player.z - toParty.z * 1.5), Vector3.create(center.x, floor, center.z))
  const low = onFloor(Vector3.create(star.crateAt.x + side.x * 5.2 - Math.sin(starFacing) * 1.5, floor + 1.7, star.crateAt.z + side.z * 5.2 - Math.cos(starFacing) * 1.5), star.crateAt)
  const across = onFloor(Vector3.create(center.x - toParty.x * (radius + 4), floor + 4.5, center.z - toParty.z * (radius + 4)), Vector3.create(center.x, floor, center.z))
  const middle = Vector3.create(center.x, floor + 1.2, center.z)
  const started = start({
    keys: [
      { at: 0, position: partyEye, focus: middle },
      { at: seconds * 0.3, position: low, focus: Vector3.create(star.crateAt.x, floor + 1.4, star.crateAt.z) },
      { at: seconds * 0.5, position: Vector3.create(low.x + side.x * 0.6, low.y + 0.3, low.z + side.z * 0.6), focus: Vector3.create(star.at.x, floor + 3, star.at.z) },
      { at: seconds * 0.8, position: across, focus: middle },
      { at: seconds, position: Vector3.create(partyEye.x, partyEye.y - 1.5, partyEye.z), focus: Vector3.create(player.x, floor + 1, player.z) }
    ],
    skippable: true,
    onTick: (s, dt) => {
      for (const arm of arms) {
        if (!arm.rose && s >= arm.riseAt) {
          arm.rose = true
          arm.target = 1
          Animator.playSingleAnimation(arm.body, 'menace_enter', true)
          fxSlam(arm.at, 1.8)
          fxMagicBurst(Vector3.create(arm.at.x, floor + 0.5, arm.at.z), SEA, 1.0)
          fxSound('slam', 0.5)
        }
        if (arm.rose && !arm.slammed && s >= arm.slamAt) {
          arm.slammed = true
          Animator.playSingleAnimation(arm.body, 'attack_heavy', true)
        }
        if (arm.slammed && !arm.broke && s >= arm.slamAt + ARM_SLAM_CONTACT) {
          arm.broke = true
          if (arm.crate !== undefined) engine.removeEntity(arm.crate)
          arm.crate = undefined
          fxWoodHit(Vector3.create(arm.crateAt.x, floor + 0.6, arm.crateAt.z), true, false)
          fxSlam(arm.crateAt, 1.6)
          fxSound('thunk_wood', 0.9)
          fxSound('slam', 0.45)
        }
        if (arm.broke && !arm.coiled && s >= arm.slamAt + ARM_SLAM) {
          arm.coiled = true
          Animator.playSingleAnimation(arm.body, 'menace', false)
        }
        if (arm.rose && !arm.sinking && s >= sinkAt) {
          arm.sinking = true
          arm.target = 0
          Animator.playSingleAnimation(arm.body, 'stun', true)
          fxSlam(arm.at, 1.4)
        }
        // The root only rises and sinks (as src/dungeonEnemies.ts tickTentacleBodies does); the writhing is the clips'.
        const step = dt / ARM_RISE
        arm.up = arm.target > arm.up ? Math.min(arm.target, arm.up + step) : Math.max(arm.target, arm.up - step)
        Transform.getMutable(arm.body).position.y = -SHOW_ARM_HEIGHT * (1 - ease(arm.up))
      }
    },
    onEnd: () => {
      for (const arm of arms) removeArm(arm)
    }
  })
  if (!started) for (const arm of arms) removeArm(arm)
  else fxSound('roar', 0.8)
}

function removeArm(arm: ShowArm) {
  engine.removeEntityWithChildren(arm.root)
  if (arm.crate !== undefined) engine.removeEntity(arm.crate)
  arm.crate = undefined
}

/**
 * A show arm's entities: the root at `at` (the ground it comes up through), the rigged
 * body hung `height` under it so it starts out of sight, facing `facing`, leaning its
 * top `lean` degrees that way (an arm out of the sea leans in over a rail). Nothing collides.
 */
function buildShowArm(at: Vector3, facing: number, scale: number, lean = 0): { root: Entity; body: Entity; height: number } {
  const height = 27.49 * scale
  const root = engine.addEntity()
  Transform.create(root, { position: Vector3.clone(at) })
  const body = engine.addEntity()
  Transform.create(body, {
    parent: root, position: Vector3.create(0, -height, 0),
    rotation: Quaternion.fromEulerDegrees(lean, (facing * 180) / Math.PI, 0), scale: Vector3.create(scale, scale, scale)
  })
  GltfContainer.create(body, { src: SHOW_ARM_SRC, visibleMeshesCollisionMask: ColliderLayer.CL_NONE, invisibleMeshesCollisionMask: ColliderLayer.CL_NONE })
  Animator.create(body, {
    states: [
      { clip: 'menace_enter', playing: false, loop: false },
      { clip: 'menace', playing: false, loop: true },
      { clip: 'attack_heavy', playing: false, loop: false },
      { clip: 'stun', playing: false, loop: false }
    ]
  })
  return { root, body, height }
}

/** The stern arms of Blackbeard's intro: bigger than the fighting arms, out of the sea off the stern, leaning in over the quarterdeck. */
const STERN_ARM_SCALE = 0.22 * 2.3
const STERN_ARM_LEAN = 14

type SternArm = { root: Entity; body: Entity; height: number; riseAt: number; up: number; target: number; rose: boolean; writhing: boolean; sinking: boolean }

/**
 * Two of the Kraken's arms rising out of the sea behind the ship during the deck
 * intro, framed either side of the crew behind the captain, writhing over the
 * stern until they coil back under as the camera comes home. Only a show.
 */
function sternArms(at: Vector3, forward: Vector3, right: Vector3, sea: number): SternArm[] {
  const arms: SternArm[] = []
  const lays: Array<[number, number, number]> = [[16, 7.5, 0.5], [19, -6.5, 1.3]]
  for (const [back, side, riseAt] of lays) {
    const spot = Vector3.create(at.x - forward.x * back + right.x * side, sea, at.z - forward.z * back + right.z * side)
    // Facing the quarterdeck, so the lean brings the arm in over the stern.
    const facing = Math.atan2(at.x - spot.x, at.z - spot.z)
    const { root, body, height } = buildShowArm(spot, facing, STERN_ARM_SCALE, STERN_ARM_LEAN)
    arms.push({ root, body, height, riseAt, up: 0, target: 0, rose: false, writhing: false, sinking: false })
  }
  return arms
}

function tickSternArms(arms: SternArm[], s: number, dt: number, sinkAt: number) {
  for (const arm of arms) {
    if (!arm.rose && s >= arm.riseAt) {
      arm.rose = true
      arm.target = 1
      Animator.playSingleAnimation(arm.body, 'menace_enter', true)
      const at = Transform.get(arm.root).position
      fxMagicBurst(Vector3.create(at.x, at.y + 0.4, at.z), SEA, 1.6)
      fxSound('slam', 0.35)
    }
    if (arm.rose && !arm.writhing && s >= arm.riseAt + ARM_RISE + 0.05) {
      arm.writhing = true
      Animator.playSingleAnimation(arm.body, 'menace', false)
    }
    if (arm.rose && !arm.sinking && s >= sinkAt) {
      arm.sinking = true
      arm.target = 0
      Animator.playSingleAnimation(arm.body, 'stun', true)
    }
    const step = dt / ARM_RISE
    arm.up = arm.target > arm.up ? Math.min(arm.target, arm.up + step) : Math.max(arm.target, arm.up - step)
    Transform.getMutable(arm.body).position.y = -arm.height * (1 - ease(arm.up))
  }
}

// --- the battery spots the party ----------------------------------------------------------

/**
 * The Coast's Sea Cave (src/dungeonEnemies.ts wake, a stage with `intro: 'cave'`):
 * the party has walked in under a battery laid on the gate. The camera opens
 * behind the guns, over the gun captain's shoulder as he raises his blade at
 * the party in the gate (the host holds the crew cheering, beginCrewIntro),
 * whips round to the party's side and tracks low along the line as the match
 * is put to each gun, then settles behind the party looking back at the
 * battery as the first gun fires (the host times it to the end of this). The
 * floor of the cave is the only ground here, so every stand is pulled in over it.
 * `guns` are the muzzles' positions in order; `party` is where the hero stands;
 * `captain` where the gun captain does, if the wave has one.
 */
export function playBatteryIntro(guns: Vector3[], party: Vector3, captain: Vector3 | undefined, seconds: number): boolean {
  if (!canStart() || guns.length === 0) return false
  const first = guns[0]
  const last = guns[guns.length - 1]
  const mid = Vector3.scale(guns.reduce((sum, g) => Vector3.add(sum, g), Vector3.Zero()), 1 / guns.length)
  const floor = mid.y - 1
  // The battery faces the party: `off` points from the guns to them, `along` runs down the line from the first gun to the last.
  const off = Vector3.normalize(Vector3.create(party.x - mid.x, 0, party.z - mid.z))
  const along = Vector3.normalize(Vector3.create(last.x - first.x, 0, last.z - first.z))
  const behind = captain ?? Vector3.create(mid.x - off.x * 4, floor, mid.z - off.z * 4)
  const party1 = Vector3.create(party.x, floor + 1.2, party.z)
  // Behind the line: over the captain's shoulder, high enough to see the guns' breeches and the gate beyond them.
  const overShoulder = onFloor(Vector3.create(behind.x - off.x * 3.2 + along.x * 1.4, floor + 2.6, behind.z - off.z * 3.2 + along.z * 1.4), Vector3.create(mid.x, floor, mid.z))
  const overShoulder2 = onFloor(Vector3.create(behind.x - off.x * 2.4 + along.x * 0.6, floor + 2.3, behind.z - off.z * 2.4 + along.z * 0.6), Vector3.create(mid.x, floor, mid.z))
  // The party's side of the line, low, from the first gun to the last.
  const standA = onFloor(Vector3.create(first.x + off.x * 6 - along.x * 1.5, floor + 1.7, first.z + off.z * 6 - along.z * 1.5), first)
  const standB = onFloor(Vector3.create(last.x + off.x * 6 + along.x * 1.5, floor + 1.7, last.z + off.z * 6 + along.z * 1.5), last)
  // Behind the party, looking back down the cave at the whole battery.
  const home = onFloor(Vector3.create(party.x + off.x * 3.5 + along.x * 1.2, floor + 2.4, party.z + off.z * 3.5 + along.z * 1.2), Vector3.create(party.x, floor, party.z))
  const trackFrom = seconds * 0.36
  const trackTo = seconds * 0.72
  const lit: boolean[] = guns.map(() => false)
  const beats = [false, false]
  return start({
    keys: [
      { at: 0, position: overShoulder, focus: party1 },
      { at: seconds * 0.3, position: overShoulder2, focus: party1 },
      { at: trackFrom, position: standA, focus: Vector3.create(first.x, first.y + 0.6, first.z) },
      { at: trackTo, position: standB, focus: Vector3.create(last.x, last.y + 0.6, last.z) },
      { at: seconds, position: home, focus: Vector3.create(mid.x, floor + 1.4, mid.z) }
    ],
    skippable: true,
    onTick: (s) => {
      // The captain's blade goes up at 0.9 s (his first cheer beat): his shout, and the crew's answer.
      if (!beats[0] && s >= 1.0) { beats[0] = true; fxSound('roar', 1) }
      if (!beats[1] && s >= 1.5) { beats[1] = true; fxSound('roar', 0.6) }
      // The match is put to each gun in turn as the camera passes it: a spark and a hiss, no shot yet.
      const k = Math.floor(((s - trackFrom) / (trackTo - trackFrom)) * guns.length)
      if (k >= 0 && k < guns.length && !lit[k]) {
        lit[k] = true
        fxGlitter(Vector3.create(guns[k].x, guns[k].y + 1.1, guns[k].z), EMBER)
        fxSound('fire_flare', 0.5)
      }
    }
  })
}

// --- the recruit's targets ---------------------------------------------------------------

const TUTORIAL_TARGET_SECONDS = 1.7

/** Briefly frame the next tutorial target before control returns to the recruit. */
export function playTutorialTargetPan(target: Vector3, camera: Vector3) {
  if (!canStart()) return
  const closer = Vector3.lerp(camera, target, 0.12)
  start({
    keys: [
      { at: 0, position: camera, focus: target },
      { at: TUTORIAL_TARGET_SECONDS, position: closer, focus: target }
    ],
    skippable: true
  })
}

// --- a legendary is taken -----------------------------------------------------------------

const REVEAL_SECONDS = 2.8
/** Where the piece starts (the hero's chest) and how high it climbs. */
const REVEAL_FROM = 1.2
const REVEAL_TO = 2.4

/**
 * A legendary has gone into the bag (src/loot.ts award): the piece comes up
 * out of the hero in a column of gold, the hero salutes it, and the camera
 * pushes in from the front. Every time; a press skips it. The party sees the
 * beam at the hero (presentRemoteLegend), without the camera.
 */
export function playLegendaryReveal(id: string) {
  const hero = getPlayerCombatPose()
  const player = Transform.getOrNull(engine.PlayerEntity)?.position
  if (!hero || !player || !canStart()) return
  const at = Vector3.create(player.x, player.y, player.z)
  const { forward, right } = facingAxes(hero.facing)
  const godot = isGodotClient()
  const from = Vector3.create(at.x, at.y + REVEAL_FROM, at.z)
  const top = Vector3.create(at.x, at.y + REVEAL_TO, at.z)
  // On the phone a transform written every tick steps (see the header): the piece is shown at its height from the start.
  let item: Entity | undefined = showGear(id, godot ? top : from)
  const beats = [false, false, false]
  const started = start({
    keys: [
      { at: 0, position: onFloor(Vector3.create(at.x + forward.x * 3.6 + right.x * 0.8, at.y + 1.5, at.z + forward.z * 3.6 + right.z * 0.8), at), focus: Vector3.create(at.x, at.y + 1.4, at.z) },
      { at: REVEAL_SECONDS, position: onFloor(Vector3.create(at.x + forward.x * 2.8 + right.x * 0.5, at.y + 1.9, at.z + forward.z * 2.8 + right.z * 0.5), at), focus: Vector3.create(at.x, at.y + 2.1, at.z) }
    ],
    skippable: true,
    onTick: (s) => {
      if (item !== undefined && !godot) {
        const k = ease(s / 1.6)
        const tr = Transform.getMutable(item)
        tr.position = Vector3.lerp(from, top, k)
        tr.rotation = Quaternion.fromEulerDegrees(0, (s * 120) % 360, 0)
      }
      if (!beats[0] && s >= 0.5) { beats[0] = true; fxLootBeam(Vector3.create(at.x, at.y + 0.1, at.z), GOLD); ring(Vector3.create(at.x, at.y + 0.2, at.z), 1.0, 10, GOLD); fxSound('legendary', 0.8) }
      if (!beats[1] && s >= 1.4) { beats[1] = true; fxMagicBurst(top, GOLD, 1.4); fxNumber(Vector3.create(top.x, top.y + 0.6, top.z), t('LEGENDARY'), 'coin'); fxSound('slam', 0.6) }
      if (!beats[2] && s >= 2.1) { beats[2] = true; fxGlitter(top, WHITE); ring(top, 0.7, 8, GOLD) }
    },
    onEnd: () => {
      if (item !== undefined) engine.removeEntityWithChildren(item)
      item = undefined
    }
  })
  if (!started) {
    engine.removeEntityWithChildren(item)
    item = undefined
    return
  }
  fxMagicBurst(from, GOLD, 1.2)
  fxSound('reveal', 1)
  playScriptedMotion('flourish', 1.8, hero.facing)
  publishPitEvent('legend', id, 'legendary', true)
}

/** Another hero's legendary, from where they stand: the beam and the rings, no camera. */
export function presentRemoteLegend(id: string) {
  const at = heroPosition(id)
  if (!at) return
  const top = Vector3.create(at.x, at.y + REVEAL_TO, at.z)
  fxMagicBurst(Vector3.create(at.x, at.y + REVEAL_FROM, at.z), GOLD, 1.2)
  fxLootBeam(Vector3.create(at.x, at.y + 0.1, at.z), GOLD)
  ring(Vector3.create(at.x, at.y + 0.2, at.z), 1.0, 10, GOLD)
  fxGlitter(top, WHITE)
  fxSound('reveal', 0.7)
}

/** Glitter in a ring, `count` points wide. */
function ring(center: Vector3, radius: number, count: number, color: Color4) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2
    fxGlitter(Vector3.create(center.x + Math.sin(a) * radius, center.y, center.z + Math.cos(a) * radius), color)
  }
}
