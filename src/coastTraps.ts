// The Drowned Coast's obstacles: the breakers that run up the Reef, the
// lighthouse's lamp and the signal guns that fire on whoever it holds, the
// powder kegs spilled in the Brig and stored on the Dock, the Hoard's roof
// shedding its spikes, the flagship's bow chaser laid along the Shelf and
// the wet sand there. Positions are COAST_TRAPS (src/dungeon/coast.ts).
//
// Built like Bogmaw's traps (src/bogTraps.ts): the host runs the clocks and
// delivers the blows (tickCoastTrapsHost); what it decides goes out as
// `enemyFx` messages with an enemy index of -1 and the trap's own index in
// `j`, and every client (the solo host included) shows them
// (presentCoastTrapFx). Between messages the clients animate on their own:
// a wave runs on the message's cue, the lamp sweeps on a clock the host
// re-syncs now and then, a keg's fuse burns for the seconds the message
// names. The wet sand has no host at all: it only slows the local hero.
//
// Each obstacle works while its fight is live (the stage uncleared and heroes
// on the islet); the kegs stay until lit, the sand is always wet.

import { ColliderLayer, engine, Entity, GltfContainer, Material, MaterialTransparencyMode, MeshRenderer, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { createDecal, Decal, destroyDecal, fxExplosion, fxGlitter, fxMagicBurst, fxSlam, fxSound, fxWoodHit, updateDecal } from './combatFx'
import { COAST_TRAPS } from './dungeon/coast'
import { kickCrawlerCamera } from './dungeon/crawlerCamera'
import { KIT } from './dungeon/kit'
import { EnemyFxNet, NetFighter } from './multiplayer'
import { getPlayerCombatPose, setMudSlow } from './playerCharacter'

// --- the numbers ---------------------------------------------------------------

/** A breaker every this often (plus a little): it builds at the south edge for WAVE_WARN, then crosses the reef in WAVE_RUN. */
const WAVE_EVERY = 9
const WAVE_WARN = 1.3
const WAVE_RUN = 2.4
const WAVE_DAMAGE = 14
/** The band of foam is this deep (along its run); a hero within half of it is in the wave. */
const WAVE_DEPTH = 5

/** The lamp turns this fast (degrees a second) and, finding a hero, holds on them this long before the guns answer; then sweeps on without catching for LAMP_COOL. */
const LAMP_SWEEP = 22
const LAMP_HALF_WIDTH = 4.5
const LAMP_HOLD = 1.1
const LAMP_COOL = 3
const LAMP_SYNC_EVERY = 8
/** Both guns' balls fly as long as a stage gun's (dungeonEnemies CANNON_FLIGHT): the clients draw every ball over that time. */
const LAMP_FLIGHT = 1.25
const LAMP_RADIUS = 2.2
const LAMP_DAMAGE = 22
/** The beam as drawn: its reach and its breadth, and how far out its spot lies on the yard. */
const BEAM_LENGTH = 62
const BEAM_WIDTH = 3.2
const BEAM_SPOT = 44

/** A keg lights when a hero comes this near, burns this long, and bursts this wide: this hard on heroes, this share of their health off the pirates. */
const KEG_TRIP = 1.15
const KEG_FUSE = 1.8
const KEG_RADIUS = 3.4
const KEG_DAMAGE = 28
const KEG_ENEMY_SHARE = 0.55

/** The Hoard's roof lets a spike go this often, marked this long ahead, this wide, this hard. */
const ROCK_EVERY = 5.5
const ROCK_WINDUP = 1.3
const ROCK_RADIUS = 2.4
const ROCK_DAMAGE = 24

/** The bow chaser fires this often (plus a little), its ball flying this long, bursting this wide, this hard. */
const CHASER_EVERY = 6
const CHASER_FLIGHT = 1.25
const CHASER_RADIUS = 2.3
const CHASER_DAMAGE = 24

// --- the host ------------------------------------------------------------------

type Wave = { x: number; age: number; hit: Set<string> }
type Keg = { lit: boolean; fuse: number; gone: boolean }

export type CoastTrapHost = {
  waveIn: number
  wave: Wave | undefined
  /** The beam's bearing in degrees (the Coast's yaw: atan2(dx, dz)), where it is holding and for how long, and its rest after a shot. */
  lampYaw: number
  lampHold: { left: number; target: string } | undefined
  lampCool: number
  lampSyncAt: number
  kegs: Keg[]
  rockIn: number
  /** Spikes let go of the Hoard's roof, and the seconds until each lands. */
  rocks: Array<{ at: Vector3; left: number }>
  chaserIn: number
}

export type CoastTrapContext = {
  dt: number
  elapsed: number
  fighters: NetFighter[]
  /** Whether the stage of this name is still being fought (uncleared, on the path or an islet still held). */
  stageLive: (name: string) => boolean
  damageScale: number
  strike: (target: NetFighter, damage: number, stagger: number, yaw: number) => void
  /** Everyone standing in the circle, knocked away from its centre. */
  strikeAround: (at: Vector3, radius: number, damage: number, stagger: number) => void
  /** Every pirate standing in the circle loses this share of their health (bosses keep theirs). */
  hurtAround: (at: Vector3, radius: number, share: number) => void
  /** A ball in the air from `muzzle` to `at`: lands after `flight` seconds on everyone within `radius` (the clients see the shot, fx `cannon`). */
  shell: (at: Vector3, muzzle: Vector3, flight: number, radius: number, damage: number, gun: number) => void
  floorY: number
  emit: (fx: Omit<EnemyFxNet, 'party'>) => void
}

export function createCoastTrapHost(): CoastTrapHost {
  return {
    waveIn: WAVE_EVERY * 0.5, wave: undefined,
    lampYaw: 0, lampHold: undefined, lampCool: 0, lampSyncAt: 0,
    kegs: COAST_TRAPS.kegs.map(() => ({ lit: false, fuse: 0, gone: false })),
    rockIn: ROCK_EVERY * 0.6, rocks: [], chaserIn: 2.5
  }
}

function fx(kind: string, j: number, at: Vector3, to: Vector3 = Vector3.Zero(), r = 0): Omit<EnemyFxNet, 'party'> {
  return { kind, i: -1, j, x: at.x, y: at.y, z: at.z, tx: to.x, ty: to.y, tz: to.z, r }
}

type Box = { x0: number; x1: number; z0: number; z1: number }

function inside(p: { x: number; z: number }, box: Box): boolean {
  return p.x >= box.x0 && p.x <= box.x1 && p.z >= box.z0 && p.z <= box.z1
}

function onFloor(f: NetFighter, floorY: number): boolean {
  return f.health > 0 && Math.abs(f.position.y - floorY) < 1.5
}

/** The heroes standing on an islet, alive and on its ground. */
function heroesIn(ctx: CoastTrapContext, box: Box): NetFighter[] {
  return ctx.fighters.filter((f) => onFloor(f, ctx.floorY) && inside(f.position, box))
}

function pick<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)]
}

/** The bearing of one point from another in degrees, as atan2(dx, dz) (0 is +z, 90 is +x): the beam's own yaw, in placeBeam's terms. */
function bearing(from: { x: number; z: number }, to: { x: number; z: number }): number {
  return ((Math.atan2(to.x - from.x, to.z - from.z) * 180) / Math.PI + 360) % 360
}

/** The smaller angle between two bearings. */
function angleGap(a: number, b: number): number {
  return Math.abs(((a - b) % 360 + 540) % 360 - 180)
}

/** Host: advance every obstacle's clock and deliver what comes due. Call once per sim tick while the run is live. */
export function tickCoastTrapsHost(h: CoastTrapHost, ctx: CoastTrapContext) {
  tickWaves(h, ctx)
  tickLamp(h, ctx)
  tickKegs(h, ctx)
  tickRoof(h, ctx)
  tickChaser(h, ctx)
}

/** Where the wave's crest stands at this point of its run: south edge to north edge, eased. */
function waveZ(age: number): number {
  const { z0, z1 } = COAST_TRAPS.reef
  const k = Math.max(0, Math.min(1, (age - WAVE_WARN) / WAVE_RUN))
  const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2
  return z1 + WAVE_DEPTH / 2 - (z1 - z0 + WAVE_DEPTH) * e
}

function tickWaves(h: CoastTrapHost, ctx: CoastTrapContext) {
  const reef = COAST_TRAPS.reef
  if (h.wave) {
    h.wave.age += ctx.dt
    const z = waveZ(h.wave.age)
    if (h.wave.age >= WAVE_WARN) {
      for (const f of ctx.fighters) {
        if (!onFloor(f, ctx.floorY) || h.wave.hit.has(f.address)) continue
        if (Math.abs(f.position.x - h.wave.x) > reef.lane / 2 || Math.abs(f.position.z - z) > WAVE_DEPTH / 2) continue
        if (!inside(f.position, reef)) continue
        h.wave.hit.add(f.address)
        // Carried north with the water: the blow comes from the south.
        ctx.strike(f, Math.round(WAVE_DAMAGE * ctx.damageScale), 1.0, Math.PI)
      }
    }
    if (h.wave.age >= WAVE_WARN + WAVE_RUN) h.wave = undefined
    return
  }
  if (!ctx.stageLive('The Reef')) return
  const heroes = heroesIn(ctx, reef)
  if (heroes.length === 0) return
  h.waveIn -= ctx.dt
  if (h.waveIn > 0) return
  h.waveIn = WAVE_EVERY + Math.random() * 2
  // The lane: more often than not the one a hero is standing in, so the breaker is something to step out of, not scenery.
  const mark = Math.random() < 0.7 ? pick(heroes).position.x : reef.x0 + reef.lane / 2 + Math.random() * (reef.x1 - reef.x0 - reef.lane)
  const x = Math.max(reef.x0 + reef.lane / 2, Math.min(reef.x1 - reef.lane / 2, mark + (Math.random() - 0.5) * 6))
  h.wave = { x, age: 0, hit: new Set() }
  ctx.emit(fx('wave', -1, Vector3.create(x, ctx.floorY, reef.z1), Vector3.create(x, WAVE_WARN, reef.z0), reef.lane))
}

function tickLamp(h: CoastTrapHost, ctx: CoastTrapContext) {
  const lamp = COAST_TRAPS.lamp
  const live = ctx.stageLive('The Lighthouse Rock')
  if (h.lampHold) {
    h.lampHold.left -= ctx.dt
    if (h.lampHold.left > 0) return
    // The hold is up: whoever is still in the light draws the nearest signal gun's fire.
    const lit = heroesIn(ctx, lamp.yard).filter((f) => angleGap(bearing(lamp, f.position), h.lampYaw) <= LAMP_HALF_WIDTH)
    const target = lit.find((f) => f.address === h.lampHold!.target) ?? lit[0]
    h.lampHold = undefined
    h.lampCool = LAMP_COOL
    if (target && live) {
      let gun = 0
      let best = Infinity
      lamp.guns.forEach((g, i) => {
        const d = Math.hypot(g.x - target.position.x, g.z - target.position.z)
        if (d < best) {
          best = d
          gun = i
        }
      })
      const g = lamp.guns[gun]
      const at = Vector3.create(target.position.x + (Math.random() - 0.5) * 1.4, ctx.floorY, target.position.z + (Math.random() - 0.5) * 1.4)
      ctx.shell(at, Vector3.create(g.x, ctx.floorY + 1.1, g.z), LAMP_FLIGHT, LAMP_RADIUS, Math.round(LAMP_DAMAGE * ctx.damageScale), gun)
    }
    return
  }
  h.lampYaw = (h.lampYaw + LAMP_SWEEP * ctx.dt) % 360
  if (ctx.elapsed >= h.lampSyncAt) {
    h.lampSyncAt = ctx.elapsed + LAMP_SYNC_EVERY
    ctx.emit(fx('lamp', -1, Vector3.Zero(), Vector3.Zero(), h.lampYaw))
  }
  h.lampCool = Math.max(0, h.lampCool - ctx.dt)
  if (!live || h.lampCool > 0) return
  const caught = heroesIn(ctx, lamp.yard).find((f) => angleGap(bearing(lamp, f.position), h.lampYaw) <= LAMP_HALF_WIDTH)
  if (!caught) return
  // The keeper has them: the beam stops where it found them (it does not follow), and the clients see it hold.
  h.lampYaw = bearing(lamp, caught.position)
  h.lampHold = { left: LAMP_HOLD, target: caught.address }
  ctx.emit(fx('lampHold', -1, Vector3.create(caught.position.x, ctx.floorY, caught.position.z), Vector3.create(0, LAMP_HOLD, 0), h.lampYaw))
}

function tickKegs(h: CoastTrapHost, ctx: CoastTrapContext) {
  COAST_TRAPS.kegs.forEach((keg, i) => {
    const k = h.kegs[i]
    if (k.gone) return
    const at = Vector3.create(keg.x, ctx.floorY, keg.z)
    if (k.lit) {
      k.fuse -= ctx.dt
      if (k.fuse > 0) return
      k.gone = true
      ctx.strikeAround(at, KEG_RADIUS, Math.round(KEG_DAMAGE * ctx.damageScale), 1.0)
      ctx.hurtAround(at, KEG_RADIUS, KEG_ENEMY_SHARE)
      ctx.emit(fx('kegBlast', i, at, Vector3.Zero(), KEG_RADIUS))
      return
    }
    const tripper = ctx.fighters.find((f) => onFloor(f, ctx.floorY) && Math.hypot(f.position.x - keg.x, f.position.z - keg.z) <= KEG_TRIP)
    if (!tripper) return
    k.lit = true
    k.fuse = KEG_FUSE
    ctx.emit(fx('keg', i, at, Vector3.Zero(), KEG_FUSE))
  })
}

function tickRoof(h: CoastTrapHost, ctx: CoastTrapContext) {
  // What has already let go lands whatever the stage.
  for (let i = h.rocks.length - 1; i >= 0; i--) {
    const rock = h.rocks[i]
    rock.left -= ctx.dt
    if (rock.left > 0) continue
    ctx.strikeAround(rock.at, ROCK_RADIUS, Math.round(ROCK_DAMAGE * ctx.damageScale), 0.9)
    h.rocks.splice(i, 1)
  }
  if (!ctx.stageLive('The Hoard')) return
  const heroes = heroesIn(ctx, COAST_TRAPS.hoard)
  if (heroes.length === 0) return
  h.rockIn -= ctx.dt
  if (h.rockIn > 0) return
  h.rockIn = ROCK_EVERY + Math.random() * 2
  const mark = pick(heroes)
  const a = Math.random() * Math.PI * 2
  const r = 0.6 + Math.random() * 1.6
  const x = Math.max(COAST_TRAPS.hoard.x0 + 1, Math.min(COAST_TRAPS.hoard.x1 - 1, mark.position.x + Math.sin(a) * r))
  const z = Math.max(COAST_TRAPS.hoard.z0 + 1, Math.min(COAST_TRAPS.hoard.z1 - 1, mark.position.z + Math.cos(a) * r))
  h.rocks.push({ at: Vector3.create(x, ctx.floorY, z), left: ROCK_WINDUP })
  ctx.emit(fx('rockfall', -1, Vector3.create(x, ctx.floorY + COAST_TRAPS.hoard.roof, z), Vector3.create(x, ROCK_WINDUP, z), ROCK_RADIUS))
}

function tickChaser(h: CoastTrapHost, ctx: CoastTrapContext) {
  if (!ctx.stageLive('The Shelf')) return
  const shelf = COAST_TRAPS.shelf
  const heroes = heroesIn(ctx, shelf.covered)
  if (heroes.length === 0) {
    h.chaserIn = Math.min(h.chaserIn, 1.5)
    return
  }
  h.chaserIn -= ctx.dt
  if (h.chaserIn > 0) return
  h.chaserIn = CHASER_EVERY + Math.random() * 1.5
  const mark = pick(heroes)
  const at = Vector3.create(mark.position.x + (Math.random() - 0.5) * 1.8, ctx.floorY, mark.position.z + (Math.random() - 0.5) * 1.8)
  ctx.shell(at, Vector3.create(shelf.chaser.x, ctx.floorY + shelf.chaser.height, shelf.chaser.z), CHASER_FLIGHT, CHASER_RADIUS, Math.round(CHASER_DAMAGE * ctx.damageScale), -1)
}

// --- the clients ---------------------------------------------------------------

type ClientWave = { foam: Entity; sheet: Entity; x: number; age: number; kicked: boolean }
type ClientKeg = { entity: Entity; fuse: number; sparkIn: number; gone: boolean; x: number; z: number }
type Rock = { entity: Entity; decal: Decal; x: number; z: number; left: number; total: number; stuck: number }

type Visuals = {
  root: Entity
  floorY: number
  waves: ClientWave[]
  beam: Entity
  spot: Decal
  lampYaw: number
  /** Seconds the beam is holding still; while > 0 the spot fills. */
  holdLeft: number
  holdTotal: number
  kegs: ClientKeg[]
  rocks: Rock[]
  sand: Entity[]
}

let visuals: Visuals | undefined
let inSand = false

const TEX_FOAM_EDGE = 'images/fx/foam_edge.png'

function kitPiece(parent: Entity, id: keyof typeof KIT, position: Vector3, rotation = Quaternion.Identity(), scale = Vector3.One()): Entity {
  const e = engine.addEntity()
  Transform.create(e, { parent, position, rotation, scale })
  GltfContainer.create(e, { src: KIT[id].src, visibleMeshesCollisionMask: ColliderLayer.CL_NONE, invisibleMeshesCollisionMask: ColliderLayer.CL_NONE })
  return e
}

/** A flat plane lying on the ground at (x, z), `w` along x by `d` along z. */
function flat(parent: Entity, x: number, y: number, z: number, w: number, d: number, repeats = 1): Entity {
  const e = engine.addEntity()
  Transform.create(e, { parent, position: Vector3.create(x, y, z), rotation: Quaternion.fromEulerDegrees(90, 0, 0), scale: Vector3.create(w, d, 1) })
  MeshRenderer.setPlane(e, [0, 0, repeats, 0, repeats, 1, 0, 1, 0, 0, repeats, 0, repeats, 1, 0, 1])
  return e
}

/** Client: put the obstacles' models on the islets. Call when the Coast is built for a run; clearCoastTraps when it goes. */
export function buildCoastTraps(floorY: number) {
  clearCoastTraps()
  const root = engine.addEntity()
  Transform.create(root, { position: Vector3.Zero() })

  // The lamp's beam: a long translucent bar from the lamp room out over the yard, its spot on the flags.
  const beam = engine.addEntity()
  Transform.create(beam, { parent: root, position: Vector3.create(COAST_TRAPS.lamp.x, floorY + COAST_TRAPS.lamp.height, COAST_TRAPS.lamp.z), scale: Vector3.create(BEAM_WIDTH, BEAM_WIDTH * 0.6, BEAM_LENGTH) })
  MeshRenderer.setBox(beam)
  Material.setPbrMaterial(beam, {
    albedoColor: Color4.create(1, 0.93, 0.7, 0.16), emissiveColor: Color3.create(1, 0.85, 0.55), emissiveIntensity: 1.2,
    metallic: 0, roughness: 1, transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false
  })
  const spot = createDecal('disc')

  const kegs: ClientKeg[] = COAST_TRAPS.kegs.map((k, i) => ({
    entity: kitPiece(root, i % 2 ? 'coast_barrel_b' : 'coast_barrel', Vector3.create(k.x, floorY, k.z), Quaternion.fromEulerDegrees(0, (i * 73) % 360, 0)),
    fuse: 0, sparkIn: 0, gone: false, x: k.x, z: k.z
  }))

  // The wet sand: darker, glossier discs on the shelf's sand.
  const sand = COAST_TRAPS.shelf.sand.map((s) => {
    const e = engine.addEntity()
    Transform.create(e, { parent: root, position: Vector3.create(s.x, floorY + 0.03, s.z), rotation: Quaternion.fromEulerDegrees(90, 0, 0), scale: Vector3.create(COAST_TRAPS.shelf.sandRadius * 2, COAST_TRAPS.shelf.sandRadius * 2, 1) })
    MeshRenderer.setPlane(e)
    Material.setPbrMaterial(e, {
      albedoColor: Color4.create(0.2, 0.26, 0.28, 0.55), emissiveColor: Color3.create(0.05, 0.08, 0.09), emissiveIntensity: 0.3,
      metallic: 0.5, roughness: 0.15, specularIntensity: 1.2, transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false
    })
    return e
  })

  visuals = { root, floorY, waves: [], beam, spot, lampYaw: 0, holdLeft: 0, holdTotal: LAMP_HOLD, kegs, rocks: [], sand }
  placeBeam(visuals)
}

export function clearCoastTraps() {
  if (!visuals) return
  destroyDecal(visuals.spot)
  for (const r of visuals.rocks) destroyDecal(r.decal)
  engine.removeEntityWithChildren(visuals.root)
  visuals = undefined
  if (inSand) {
    inSand = false
    setMudSlow(false)
  }
}

/** Client: an obstacle's message from the host (or the solo host's own). True when it was one of ours. */
export function presentCoastTrapFx(fx: EnemyFxNet): boolean {
  const v = visuals
  if (!v) return false
  switch (fx.kind) {
    case 'wave': {
      const foam = flat(v.root, fx.x, v.floorY + 0.12, fx.z, fx.r + 1, WAVE_DEPTH, 3)
      const tex = Material.Texture.Common({ src: TEX_FOAM_EDGE })
      Material.setPbrMaterial(foam, {
        texture: tex, emissiveTexture: tex, albedoColor: Color4.create(0.92, 0.97, 1, 0), emissiveColor: Color3.create(0.5, 0.6, 0.65), emissiveIntensity: 0.6,
        metallic: 0, roughness: 0.4, transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false
      })
      // The water behind the crest: a sheet over the sand that follows the foam and thins as the wave spends itself.
      const sheet = flat(v.root, fx.x, v.floorY + 0.06, fx.z, fx.r, WAVE_DEPTH * 2.2)
      Material.setPbrMaterial(sheet, {
        albedoColor: Color4.create(0.22, 0.5, 0.56, 0), emissiveColor: Color3.create(0.1, 0.3, 0.34), emissiveIntensity: 0.4,
        metallic: 0.6, roughness: 0.08, specularIntensity: 1.4, transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false
      })
      v.waves.push({ foam, sheet, x: fx.x, age: 0, kicked: false })
      fxSound('slam', 0.35)
      return true
    }
    case 'lamp':
      v.lampYaw = fx.r
      return true
    case 'lampHold':
      // The keeper has somebody: the beam stops on them (r is its bearing) and the spot fills for the seconds in ty.
      v.lampYaw = fx.r
      v.holdLeft = fx.ty
      v.holdTotal = fx.ty
      fxSound('bell', 0.5)
      return true
    case 'keg': {
      const keg = v.kegs[fx.j]
      if (!keg || keg.gone) return true
      keg.fuse = fx.r
      keg.sparkIn = 0
      fxSound('fire_flare', 0.8)
      fxWoodHit(Vector3.create(keg.x, v.floorY + 0.5, keg.z), false, false)
      return true
    }
    case 'kegBlast': {
      const keg = v.kegs[fx.j]
      const at = Vector3.create(fx.x, v.floorY, fx.z)
      if (keg && !keg.gone) {
        keg.gone = true
        VisibilityComponent.createOrReplace(keg.entity, { visible: false })
      }
      fxExplosion(at, fx.r)
      fxSlam(at, fx.r)
      for (let n = 0; n < 4; n++) {
        const a = Math.random() * Math.PI * 2
        fxWoodHit(Vector3.create(at.x + Math.sin(a) * 0.8, at.y + 0.6, at.z + Math.cos(a) * 0.8), true, false)
      }
      fxSound('explosion', 0.9)
      const local = getPlayerCombatPose()
      if (local) {
        const d = Vector3.distance(local.position, at)
        if (d < 14) kickCrawlerCamera(Vector3.create(0, -Math.max(0.1, 0.5 - d * 0.03), 0.12))
      }
      return true
    }
    case 'rockfall': {
      const spike = kitPiece(v.root, 'coast_cave_spike_a', Vector3.create(fx.x, fx.y, fx.z), Quaternion.fromEulerDegrees(180, Math.random() * 360, 0), Vector3.create(0.8, 1.1, 0.8))
      const decal = createDecal('ring')
      v.rocks.push({ entity: spike, decal, x: fx.tx, z: fx.tz, left: fx.ty, total: fx.ty, stuck: -1 })
      fxSound('thunk_wood', 0.3)
      return true
    }
    default:
      return false
  }
}

/** The beam laid along its bearing, pitched down so it meets the yard BEAM_SPOT out; the spot where it does. */
function placeBeam(v: Visuals) {
  const lamp = COAST_TRAPS.lamp
  const a = (v.lampYaw * Math.PI) / 180
  const from = Vector3.create(lamp.x, v.floorY + lamp.height, lamp.z)
  const spotAt = Vector3.create(lamp.x + Math.sin(a) * BEAM_SPOT, v.floorY, lamp.z + Math.cos(a) * BEAM_SPOT)
  const dir = Vector3.normalize(Vector3.subtract(spotAt, from))
  const t = Transform.getMutable(v.beam)
  t.position = Vector3.add(from, Vector3.scale(dir, BEAM_LENGTH / 2))
  t.rotation = Quaternion.fromLookAt(from, spotAt)
  const holding = v.holdLeft > 0
  const onYard = inside(spotAt, lamp.yard)
  updateDecal(v.spot, onYard || holding, spotAt, LAMP_RADIUS * 1.4, holding ? 1 - v.holdLeft / v.holdTotal : 0, holding ? Color3.create(1, 0.45, 0.2) : Color3.create(1, 0.85, 0.5))
}

/** Client: animate the obstacles and slow the local hero in the wet sand. */
export function tickCoastTraps(dt: number) {
  const v = visuals
  if (!v) return
  const reef = COAST_TRAPS.reef

  for (let i = v.waves.length - 1; i >= 0; i--) {
    const w = v.waves[i]
    w.age += dt
    if (w.age >= WAVE_WARN + WAVE_RUN + 0.6) {
      engine.removeEntity(w.foam)
      engine.removeEntity(w.sheet)
      v.waves.splice(i, 1)
      continue
    }
    const z = waveZ(w.age)
    const k = Math.max(0, Math.min(1, (w.age - WAVE_WARN) / WAVE_RUN))
    // Building at the south edge (the foam gathering, the sheet rising behind it), then running, then spent at the north rail.
    const build = Math.min(1, w.age / WAVE_WARN)
    const foamAlpha = w.age < WAVE_WARN ? 0.9 * build : 0.9 * (1 - k * k)
    const ft = Transform.getMutable(w.foam)
    ft.position = Vector3.create(w.x, v.floorY + 0.12, z)
    const fm = Material.getMutable(w.foam)
    if (fm.material?.$case === 'pbr') fm.material.pbr.albedoColor = Color4.create(0.92, 0.97, 1, foamAlpha)
    const st = Transform.getMutable(w.sheet)
    st.position = Vector3.create(w.x, v.floorY + 0.06, Math.min(reef.z1 + WAVE_DEPTH, z + WAVE_DEPTH * 1.1))
    const sm = Material.getMutable(w.sheet)
    if (sm.material?.$case === 'pbr') sm.material.pbr.albedoColor = Color4.create(0.22, 0.5, 0.56, w.age < WAVE_WARN ? 0.3 * build : 0.42 * (1 - k))
    const local = getPlayerCombatPose()
    if (local && !w.kicked && w.age >= WAVE_WARN && Math.abs(local.position.x - w.x) <= reef.lane / 2 && inside(local.position, reef) && z <= local.position.z) {
      w.kicked = true
      kickCrawlerCamera(Vector3.create(0, -0.16, -0.26))
      fxGlitter(Vector3.create(local.position.x, local.position.y + 0.3, local.position.z), Color4.create(0.85, 0.95, 1, 1))
    }
  }

  if (v.holdLeft > 0) v.holdLeft = Math.max(0, v.holdLeft - dt)
  else v.lampYaw = (v.lampYaw + LAMP_SWEEP * dt) % 360
  placeBeam(v)

  for (const keg of v.kegs) {
    if (keg.gone || keg.fuse <= 0) continue
    keg.fuse -= dt
    keg.sparkIn -= dt
    // The fuse: sparks off the bung, the keg rocking as it burns down.
    if (keg.sparkIn <= 0) {
      keg.sparkIn = 0.22
      fxMagicBurst(Vector3.create(keg.x, v.floorY + 1.0, keg.z), Color4.create(1, 0.8, 0.3, 1), 0.3)
    }
    const t = Transform.getMutable(keg.entity)
    t.rotation = Quaternion.fromEulerDegrees(Math.sin(keg.fuse * 40) * 4, (keg.x * 73) % 360, Math.cos(keg.fuse * 37) * 4)
  }

  for (let i = v.rocks.length - 1; i >= 0; i--) {
    const r = v.rocks[i]
    if (r.stuck >= 0) {
      r.stuck += dt
      if (r.stuck > 6) {
        engine.removeEntity(r.entity)
        destroyDecal(r.decal)
        v.rocks.splice(i, 1)
      }
      continue
    }
    r.left -= dt
    const k = 1 - Math.max(0, r.left) / r.total
    updateDecal(r.decal, r.left > 0, Vector3.create(r.x, v.floorY, r.z), ROCK_RADIUS, k, Color3.create(0.9, 0.6, 0.3))
    const t = Transform.getMutable(r.entity)
    // Falling from rest: the height goes as the square of the time; a third of the spike's length ends in the shingle.
    const height = COAST_TRAPS.hoard.roof
    t.position = Vector3.create(r.x, v.floorY + height * (1 - k * k) + KIT.coast_cave_spike_a.size[1] * 1.1 * 0.3, r.z)
    if (r.left <= 0) {
      r.stuck = 0
      updateDecal(r.decal, false)
      t.position = Vector3.create(r.x, v.floorY + KIT.coast_cave_spike_a.size[1] * 1.1 * 0.3, r.z)
      t.rotation = Quaternion.fromEulerDegrees(180 + (Math.random() - 0.5) * 30, Math.random() * 360, (Math.random() - 0.5) * 30)
      const at = Vector3.create(r.x, v.floorY, r.z)
      fxSlam(at, ROCK_RADIUS)
      fxMagicBurst(Vector3.create(at.x, at.y + 0.4, at.z), Color4.create(0.6, 0.6, 0.6, 1), 0.8)
      fxSound('slam', 0.8)
      const local = getPlayerCombatPose()
      if (local) {
        const d = Vector3.distance(local.position, at)
        if (d < 12) kickCrawlerCamera(Vector3.create(0, -Math.max(0.1, 0.4 - d * 0.03), 0.1))
      }
    }
  }

  const player = Transform.getOrNull(engine.PlayerEntity)?.position
  const wading = !!player && Math.abs(player.y - v.floorY) < 1.5 &&
    COAST_TRAPS.shelf.sand.some((s) => Math.hypot(player.x - s.x, player.z - s.z) <= COAST_TRAPS.shelf.sandRadius)
  if (wading !== inSand) {
    inSand = wading
    setMudSlow(wading)
  }
}
