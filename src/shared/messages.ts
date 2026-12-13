import { Schemas } from '@dcl/sdk/ecs'
import { registerMessages } from '@dcl/sdk/network'
// The hero bodies travel as a synced component, not as messages; defining it
// here keeps every runtime (server and clients) registering it before main().
import './heroBody'
import './parties'

const EnemySnap = Schemas.Map({
  i: Schemas.Int,
  x: Schemas.Number,
  z: Schemas.Number,
  f: Schemas.Number,
  h: Schemas.Number,
  m: Schemas.String,
  dead: Schemas.Boolean,
  engaged: Schemas.Boolean,
  /** Arrived (gauntlet waves): false while the enemy waits unseen for its wave. */
  a: Schemas.Boolean
})

const GiftChestSnap = Schemas.Map({
  id: Schemas.Int,
  x: Schemas.Number,
  z: Schemas.Number,
  claimed: Schemas.Boolean
})

export const Messages = {
  heroLoadError: Schemas.Map({ message: Schemas.String }),
  connectionReport: Schemas.Map({ token: Schemas.String, data: Schemas.String }),
  connectionReportAck: Schemas.Map({ token: Schemas.String }),
  profileRequest: Schemas.Map({ id: Schemas.String, token: Schemas.Int }),
  profileEquip: Schemas.Map({ token: Schemas.Int, frame: Schemas.String, title: Schemas.String, background: Schemas.String, featured: Schemas.Array(Schemas.String), tracked: Schemas.String }),
  profileState: Schemas.Map({ id: Schemas.String, token: Schemas.Int, data: Schemas.String, name: Schemas.String, error: Schemas.String, newIds: Schemas.Array(Schemas.String) }),
  clearBoardRequest: Schemas.Map({ level: Schemas.Int, diff: Schemas.Int, token: Schemas.Int, run: Schemas.String }),
  clearBoardState: Schemas.Map({ token: Schemas.Int, run: Schemas.String, data: Schemas.String }),
  connectionPing: Schemas.Map({ v: Schemas.Int }),
  connectionPong: Schemas.Map({ v: Schemas.Int }),
  hitEnemy: Schemas.Map({ id: Schemas.String, i: Schemas.Int, motion: Schemas.String, finisher: Schemas.Boolean }),
  /**
   * Server -> all: an enemy blow resolved against a hero. `health` is the
   * authoritative value after the blow; `blocked`/`dodged` carry no damage and
   * exist so every client can play the right feedback on that hero.
   */
  hitPlayer: Schemas.Map({
    id: Schemas.String,
    damage: Schemas.Number,
    stagger: Schemas.Number,
    yaw: Schemas.Number,
    health: Schemas.Number,
    blocked: Schemas.Boolean,
    dodged: Schemas.Boolean
  }),
  /** Server -> all: a hero regained health (heart pickup today; spells later). */
  heal: Schemas.Map({ id: Schemas.String, amount: Schemas.Number, health: Schemas.Number }),
  /** Server -> all: a downed hero is back on their feet at full health; `inPlace` when an ally raised them where they fell. */
  revive: Schemas.Map({ id: Schemas.String, health: Schemas.Number, inPlace: Schemas.Boolean }),
  /**
   * Server -> all: the ledger's current health for one hero, and the ceiling
   * it counts to (level and armor decide it, and only the host knows every
   * hero's). Sent when the server first meets a hero and every couple of
   * seconds after, so a client that missed a `hitPlayer`, `heal` or `revive`
   * pulls back in line and the party readout draws each bar to scale.
   */
  vitals: Schemas.Map({ id: Schemas.String, health: Schemas.Number, max: Schemas.Number }),
  /** Client -> server: the hero walked over a heart it saw at (x, z). */
  pickup: Schemas.Map({ x: Schemas.Number, z: Schemas.Number }),
  /** Client -> server: the local recover countdown ran out without a revive. */
  respawn: Schemas.Map({ id: Schemas.String }),
  impact: Schemas.Map({
    id: Schemas.String,
    x: Schemas.Number,
    y: Schemas.Number,
    z: Schemas.Number,
    heavy: Schemas.Boolean,
    blocked: Schemas.Boolean,
    label: Schemas.String,
    kind: Schemas.String,
    sound: Schemas.String,
    vol: Schemas.Number,
    /** '' for a hit on a body; 'wood' or 'straw' for a training dummy, which throws chips instead of sparks. */
    material: Schemas.String
  }),
  /**
   * Client -> server -> other clients: a hero fired a shot (archer arrow,
   * spellblade bolt). Visual only: the hit it lands travels as `hitEnemy` and
   * the host's enemy snapshot. `yaw`/`pitch` are the flight direction in radians.
   */
  shot: Schemas.Map({
    id: Schemas.String,
    motion: Schemas.String,
    x: Schemas.Number,
    y: Schemas.Number,
    z: Schemas.Number,
    yaw: Schemas.Number,
    pitch: Schemas.Number
  }),
  // --- skills (src/shared/skills.ts) -----------------------------------------------------
  /**
   * Client -> server -> all: a hero's skill fired at its contact frame; (x, z)
   * is where its effect lands (a zone's centre, the caster for an aura). The
   * server applies auras and zones itself and relays the cast for the FX.
   */
  skillLoadoutRequest: Schemas.Map({ cid: Schemas.String }),
  skillLoadoutSet: Schemas.Map({ cid: Schemas.String, skills: Schemas.Array(Schemas.String) }),
  skillLoadoutState: Schemas.Map({ cid: Schemas.String, skills: Schemas.Array(Schemas.String), error: Schemas.String }),
  skillCast: Schemas.Map({ id: Schemas.String, skill: Schemas.String, x: Schemas.Number, z: Schemas.Number, yaw: Schemas.Number }),
  /** Client -> server: a skill's blow (a strike's arc, a shot's body) landed on enemy `i`. */
  hitSkill: Schemas.Map({ id: Schemas.String, i: Schemas.Int, skill: Schemas.String }),
  /** Server -> all: a buff on a hero: multipliers on damage dealt / taken for `seconds`. */
  buff: Schemas.Map({ id: Schemas.String, skill: Schemas.String, might: Schemas.Number, toughness: Schemas.Number, seconds: Schemas.Number }),

  /** Server -> all: one party's enemies. Clients apply only the snapshot for the party they are in. */
  enemies: Schemas.Map({ party: Schemas.String, list: Schemas.Array(EnemySnap) }),
  /**
   * Server -> all: something the goblins or the camp did that the snapshot cannot
   * carry (src/dungeonEnemies.ts goblin section, src/dungeon/bogTraps.ts): an
   * arrow or venom bolt loosed from (x, y, z) toward (tx, ty, tz), a bomb going
   * off with radius r, a shaman's mending of enemy j, the King's gong, a trap
   * firing. `i` is the enemy that did it (-1 for the camp itself).
   */
  enemyFx: Schemas.Map({
    party: Schemas.String,
    kind: Schemas.String,
    i: Schemas.Int,
    j: Schemas.Int,
    x: Schemas.Number,
    y: Schemas.Number,
    z: Schemas.Number,
    tx: Schemas.Number,
    ty: Schemas.Number,
    tz: Schemas.Number,
    r: Schemas.Number
  }),
  loot: Schemas.Map({
    party: Schemas.String,
    x: Schemas.Number,
    z: Schemas.Number,
    coin: Schemas.Int,
    heart: Schemas.Int,
    /** Weapon or armor id dropped with the kill, '' for none. */
    item: Schemas.String,
    /** The Warlord's drop: presented with a beam. */
    boss: Schemas.Boolean,
    /** Rarity steps the item fell with above its page (src/weapons.ts rollArmorRank, rollWeaponLoot). */
    up: Schemas.Int,
    /** The copy's id in the bag (src/shared/gearBag.ts), minted by the host; '' for coins and hearts. */
    uid: Schemas.String
  }),
  /** Client -> server: a one-line status the server prints, so client state shows in `server-logs`. */
  diag: Schemas.Map({ note: Schemas.String }),
  /** Client -> server, once on arrival: the explorer it runs in (getExplorerInformation), for the visit log and the join notice. */
  hello: Schemas.Map({ platform: Schemas.String, agent: Schemas.String }),
  /** Client -> server: a milestone reached ('title', 'champion', 'champion-new', 'dungeon:<level>', 'raid'), kept in the visit log. */
  mark: Schemas.Map({ what: Schemas.String }),
  /**
   * Client -> server -> all: a hero's offering at the upgrade pit, for the FX
   * everyone in the hall sees. `beat` is 'throw' (the weapon went in) or
   * 'result' (what came out); `rarity` is the rarity it came out at.
   */
  pitEvent: Schemas.Map({ id: Schemas.String, beat: Schemas.String, item: Schemas.String, rarity: Schemas.String, success: Schemas.Boolean }),

  // --- parties and runs -------------------------------------------------------
  /**
   * Client -> server: a lobby action. `action` is one of go (a party whose doors
   * close on a timer), create (a party that waits), join, leave, ready, unready,
   * set (level/diff, leader only), hold (leader: stop or restart the timer),
   * start (leader only), invite (`party` is the address invited; a sender
   * with no party gets one, held open).
   */
  party: Schemas.Map({ action: Schemas.String, party: Schemas.String, level: Schemas.Int, diff: Schemas.Int }),
  /** Server -> one client: `from` asks `to` into party `party` (its level and difficulty for the card). */
  invite: Schemas.Map({ from: Schemas.String, to: Schemas.String, party: Schemas.String, level: Schemas.Int, diff: Schemas.Int, activity: Schemas.String }),

  // --- 2v2 arena -------------------------------------------------------------------
  /** Client -> server: enter or leave the 2v2 matchmaking queue / current match. */
  pvpAct: Schemas.Map({ action: Schemas.String }),
  /** Client -> server: a contact-frame claim; the host validates teams, pose, reach and cadence. */
  pvpHit: Schemas.Map({ target: Schemas.String, motion: Schemas.String, finisher: Schemas.Boolean }),
  /** Client -> server: a class-skill contact claim; the host derives every affected hero from authoritative poses. */
  pvpSkill: Schemas.Map({
    skill: Schemas.String,
    target: Schemas.String,
    x: Schemas.Number,
    z: Schemas.Number,
    yaw: Schemas.Number
  }),
  /** Server -> one client: queue status and, when matched, the authoritative round state. */
  pvpState: Schemas.Map({
    revision: Schemas.Int,
    queue4: Schemas.Int,
    battle: Schemas.String,
    queue1: Schemas.Int,
    queue2: Schemas.Int,
    queuedMode: Schemas.Int,
    queueWait: Schemas.Number,
    mode: Schemas.Int,
    id: Schemas.String,
    phase: Schemas.String,
    round: Schemas.Int,
    scoreA: Schemas.Int,
    scoreB: Schemas.Int,
    left: Schemas.Number,
    boundary: Schemas.Number,
    winner: Schemas.Int,
    rematch: Schemas.Int,
    members: Schemas.Array(Schemas.String),
    teamA: Schemas.Array(Schemas.String),
    teamB: Schemas.Array(Schemas.String),
    /** Every active arena membership, so hall clients hide fighters in other phases too. */
    activeIds: Schemas.Array(Schemas.String),
    activeMatches: Schemas.Array(Schemas.String)
  }),

  // --- saved heroes -------------------------------------------------------------
  /** Client -> server: persist this hero (appearance, gear, coins, unlocks) under the sender's wallet. */
  saveHero: Schemas.Map({
    cid: Schemas.String,
    body: Schemas.String,
    hair: Schemas.String,
    hc: Schemas.String,
    skin: Schemas.String,
    /** The loadout as JSON, so new slots never need a schema change. */
    loadout: Schemas.String,
    /** Every champion's last equipped loadout as JSON ({ cid: loadout }); `loadout` remains for old saves. */
    loadouts: Schemas.String,
    coins: Schemas.Int,
    unlocks: Schemas.Array(Schemas.String),
    /** Player settings as JSON (camera, dev panel), same reasoning as loadout. */
    prefs: Schemas.String,
    /** Before the bag (2.8.34): "itemId:ranks" per raised item. Kept so old saves still read; new saves send it empty. */
    ups: Schemas.Array(Schemas.String),
    /** The bag: "uid|item|rank|level|a" per copy the wallet owns (src/shared/gearBag.ts). */
    bag: Schemas.Array(Schemas.String)
  }),
  /** Client -> server: send me what you have saved for my wallet. */
  loadHero: Schemas.Map({ v: Schemas.Int }),
  /** Client -> server: completion or Skip acknowledged this version of onboarding. */
  tutorialDone: Schemas.Map({ version: Schemas.Int }),
  /** Developer -> server: write every wallet's saves into scene storage as `export:N` (src/saveMigration.ts). */
  exportSaves: Schemas.Map({ v: Schemas.Int }),
  /** Server -> one client: the saved hero, or `found: false`. */
  savedHeroPart: Schemas.Map({ id: Schemas.String, transfer: Schemas.Int, index: Schemas.Int, count: Schemas.Int, data: Schemas.String }),
  savedHero: Schemas.Map({
    id: Schemas.String,
    found: Schemas.Boolean,
    cid: Schemas.String,
    body: Schemas.String,
    hair: Schemas.String,
    hc: Schemas.String,
    skin: Schemas.String,
    loadout: Schemas.String,
    loadouts: Schemas.String,
    coins: Schemas.Int,
    unlocks: Schemas.Array(Schemas.String),
    prefs: Schemas.String,
    ups: Schemas.Array(Schemas.String),
    /** The bag as saved; empty for a save from before it, which the client converts from `unlocks` and `ups`. */
    bag: Schemas.Array(Schemas.String),
    progress: Schemas.Array(Schemas.Int),
    /** Best clear time and rank per level and difficulty as JSON (src/shared/ranks.ts ClearRecords). */
    records: Schemas.String,
    /** Experience per champion as JSON ({ cid: xp }); the server owns and awards it. */
    xp: Schemas.String,
    /** Highest onboarding version completed or skipped by this wallet. */
    tutorial: Schemas.Int
  }),
  /** Server -> all: a hero's level progress changed (a run was cleared), with the clear records as JSON (src/shared/ranks.ts). */
  progress: Schemas.Map({ id: Schemas.String, progress: Schemas.Array(Schemas.Int), records: Schemas.String }),
  /**
   * Server -> all: a champion's experience. `gained` is what this message
   * added (0 when only telling the room where someone stands), `why` is
   * 'kill', 'clear' or ''.
   */
  xp: Schemas.Map({ id: Schemas.String, cid: Schemas.String, xp: Schemas.Int, gained: Schemas.Int, why: Schemas.String }),

  // --- the raid (src/raid/) ---------------------------------------------------------
  /**
   * Server -> all, several times a second while anyone is in the Pit: the
   * Colossus. Clients pose the body from `act`/`t` with the same curves the
   * server used to place its blows, so the telegraphs and the stone agree.
   */
  raid: Schemas.Map({
    /** dormant, waking, fighting, stagger, dying, dead. */
    state: Schemas.String,
    hp: Schemas.Number,
    max: Schemas.Number,
    phase: Schemas.Int,
    /** Where the torso faces, radians. */
    yaw: Schemas.Number,
    /** The attack under way ('' between them) and seconds into it. */
    act: Schemas.String,
    t: Schemas.Number,
    /** The act's ground points: a slam's [x, z]; fissures and debris as [x, z, ...]. */
    pts: Schemas.Array(Schemas.Number),
    /** Grounded hands, open to the sword: [left down, x, z, right down, x, z]. */
    hands: Schemas.Array(Schemas.Number),
    /** Burning ground: [x, z, seconds left, ...]. */
    fires: Schemas.Array(Schemas.Number),
    /** Dead: seconds until it stirs again. */
    wait: Schemas.Number,
    /** Downed heroes and how far an ally has raised each (0..1). */
    down: Schemas.Array(Schemas.String),
    downT: Schemas.Array(Schemas.Number),
    /** Heroes in the Pit. */
    n: Schemas.Int
  }),
  /** Client -> server: a hero's blow landed on a part of the Colossus (leg_l, leg_r, hand_l, hand_r, head). */
  hitRaid: Schemas.Map({ id: Schemas.String, part: Schemas.String, motion: Schemas.String, finisher: Schemas.Boolean }),
  /**
   * Server -> all (or one): something the raid HUD announces. `kind` is wake,
   * phase, stagger, fall, kill (to one hero: their reward, `n` the XP) or leave.
   */
  raidEvent: Schemas.Map({ kind: Schemas.String, text: Schemas.String, n: Schemas.Int }),

  // --- Gravewatch (src/shared/gravewatch.ts, src/gravewatchServer.ts) ------------------------
  /**
   * Client -> server: an event action. `what` is state (send me my sheet),
   * rounds (join an open Rounds party or make one), signup / unsign (the next
   * Rising), join (step into the Rising's arena now), leave (walk out of it),
   * curse:<address> (hand the wheel's pumpkin curse to that party member).
   */
  gwAct: Schemas.Map({ what: Schemas.String }),
  /**
   * Server -> some clients: a line across the screen (the Rising's wipe, kill or raise; a Chest Party's chests).
   * `text` is the English key the client puts through t(); `args` its `{name}` slots as a JSON object, or ''.
   */
  gwNote: Schemas.Map({ text: Schemas.String, args: Schemas.String }),
  /** Server -> the victorious Rising party: play the sealed cinematic epilogue once. */
  gwRisingEnd: Schemas.Map({ won: Schemas.Boolean }),
  /** Client -> server: a developer starts a drop, or an eligible hero attempts one chest. */
  giftDropAct: Schemas.Map({ action: Schemas.String, drop: Schemas.Int, chest: Schemas.Int }),
  /** Server -> one client: Chest Party permission and, for the super admin, the editable host list. */
  giftDropAdmin: Schemas.Map({
    allowed: Schemas.Boolean,
    superAdmin: Schemas.Boolean,
    hosts: Schemas.Array(Schemas.String),
    note: Schemas.String
  }),
  /** Server -> all: the current five-chest hall drop. */
  giftDropState: Schemas.Map({
    drop: Schemas.Int,
    ends: Schemas.Int64,
    eligible: Schemas.Array(Schemas.String),
    winners: Schemas.Array(Schemas.String),
    chests: Schemas.Array(GiftChestSnap)
  }),
  /** Client -> server: the playtest survey. `status` asks where this hero stands; `hideNotice` puts the hall's notice away for good. */
  feedbackAct: Schemas.Map({ action: Schemas.String }),
  /** Server -> one client: the counted sections this hero has answered in full, whether the wearable went out, whether the notice is hidden. */
  feedbackStatus: Schemas.Map({ done: Schemas.Array(Schemas.String), rewarded: Schemas.Boolean, hidden: Schemas.Boolean }),
  /** Client -> server: spin the Wheel of Bones (the free spin if it stands, else a paid one). */
  gwSpin: Schemas.Map({ v: Schemas.Int }),
  /** Client -> server: a Gravewalk roll, two dice when `double` (an ember fee). */
  gwRoll: Schemas.Map({ double: Schemas.Boolean }),
  /** Client -> server: buy a wearable in the Reliquary (`item` is w1, w2 or w3). */
  gwRedeem: Schemas.Map({ item: Schemas.String }),
  /** Client -> server: start a Barrow Run (a free one if any stand today, else a paid one). */
  gwRunStart: Schemas.Map({ v: Schemas.Int, name: Schemas.String }),
  /** Client -> server: spend mileage points on one stat ('end' | 'spd' | 'lck'). */
  gwTrain: Schemas.Map({ stat: Schemas.String }),
  /** Client -> server: the Barrow Run leaderboards, please. */
  gwBoard: Schemas.Map({ v: Schemas.Int }),
  /** Server -> client: the week's and all-time best distances, best first. */
  gwBoardState: Schemas.Map({
    week: Schemas.Array(Schemas.Map({ id: Schemas.String, name: Schemas.String, m: Schemas.Int })),
    all: Schemas.Array(Schemas.Map({ id: Schemas.String, name: Schemas.String, m: Schemas.Int }))
  }),
  /**
   * Server -> one client: their Trial (src/gravewatchServer.ts): damage so far, seconds left on the clock (it has not
   * `begun` until they step into the barrow), whether the run posts to the board; with `over`, the result: their place
   * on their champion's board this week (0: off it) and their best of the week.
   */
  gwTrial: Schemas.Map({ dealt: Schemas.Int, left: Schemas.Number, begun: Schemas.Boolean, over: Schemas.Boolean, scored: Schemas.Boolean, place: Schemas.Int, best: Schemas.Int }),
  /** Server -> one client: the week's Trial boards, one per champion (TRIAL_CLASSES order), best first; scored tries `used` today; `mine` their own best on each. */
  gwTrialBoards: Schemas.Map({
    used: Schemas.Int,
    mine: Schemas.Array(Schemas.Int),
    boards: Schemas.Array(Schemas.Map({ cid: Schemas.String, rows: Schemas.Array(Schemas.Map({ id: Schemas.String, name: Schemas.String, m: Schemas.Int })) }))
  }),
  /** Client -> server: the hero changed lane at `at` run seconds (by the client's clock from the start). */
  gwRunLane: Schemas.Map({ at: Schemas.Number, lane: Schemas.Int }),
  /** Server -> one client: a run begins: the road's seed, the server time it started, the meter and speed the training gives. */
  gwRun: Schemas.Map({ seed: Schemas.Int, started: Schemas.Number, staminaMax: Schemas.Number, speedMult: Schemas.Number, luck: Schemas.Int }),
  /** Server -> one client: where the host's race stands (so the client's drawing keeps to it); `over` carries the result, `paid` the embers it earned. */
  gwRunSync: Schemas.Map({ t: Schemas.Number, s: Schemas.Number, stamina: Schemas.Number, hits: Schemas.Int, embers: Schemas.Int, over: Schemas.Boolean, paid: Schemas.Int }),
  /**
   * Server -> one client: their Gravewatch sheet. `now` is the server clock
   * (every countdown is drawn from it); `redeemed` lists "item:state" per
   * wearable touched (pending, granted, failed); `spin` is the segment the last
   * spin landed on (-1 none) and `roll` the last board roll [die, die (0 for
   * one die), from, to, passed Start, embers paid]; `seq` counts up with every
   * answer so a client can tell a new roll from an echo; `note` is a short
   * reason when something was refused.
   */
  gwState: Schemas.Map({
    now: Schemas.Number,
    over: Schemas.Boolean,
    guest: Schemas.Boolean,
    embers: Schemas.Int,
    rounds: Schemas.Int,
    clears: Schemas.Int,
    spins: Schemas.Int,
    rolls: Schemas.Int,
    /** The ember multiplier runs until this server time (0: none). */
    mult: Schemas.Number,
    /** The Pumpkin Head on this hero runs until this server time (0: none); `held` when the wheel gave one to hand out; `pity` spins since the wheel last gave gear. */
    curse: Schemas.Number,
    held: Schemas.Boolean,
    /** Pumpkin Heads waiting to be handed out. */
    heads: Schemas.Int,
    pity: Schemas.Int,
    /** The last gear prize, "n:item@rank" (n counts prizes, so a new one can be told from the last). */
    gear: Schemas.String,
    /** Wearables live in the Reliquary, those the Risings have won, those sold out, those with a key in env. */
    live: Schemas.Array(Schemas.String),
    won: Schemas.Array(Schemas.String),
    sold: Schemas.Array(Schemas.String),
    keyed: Schemas.Array(Schemas.String),
    redeemed: Schemas.Array(Schemas.String),
    /** The next Rising's start (server time), where its clock stands, the sign-up count, whether this hero is on the list, and heroes in the arena now. */
    rising: Schemas.Number,
    phase: Schemas.String,
    signed: Schemas.Int,
    signedUp: Schemas.Boolean,
    arena: Schemas.Int,
    /** The Rising's chapter, what a win pays, and the host's dials (9:15 start automatic; the next manual launch pays). */
    chapter: Schemas.Int,
    prize: Schemas.Int,
    auto: Schemas.Boolean,
    armed: Schemas.Boolean,
    /** Gravewalk: the pawn's tile, each tile's level for this hero, season points, milestones paid, rolls today (`rolls`). */
    pos: Schemas.Int,
    tiles: Schemas.Array(Schemas.Int),
    points: Schemas.Int,
    miles: Schemas.Int,
    /** The Barrow Run: runs today, the best distance today (m), mileage points banked. */
    runs: Schemas.Int,
    best: Schemas.Int,
    mileage: Schemas.Int,
    /** Training levels: Endurance, Speed, Luck. */
    train: Schemas.Array(Schemas.Int),
    /** The Long Night (src/shared/longNight.ts): chapters cleared, and which characters of the next one have been heard out (bit 0 the guide, bit 1 the one off the trail). */
    quest: Schemas.Int,
    questTalks: Schemas.Int,
    spin: Schemas.Int,
    roll: Schemas.Array(Schemas.Int),
    seq: Schemas.Int,
    note: Schemas.String
  })
}

/** Register before `main()` so both the headless server and every client share one room. */
export const room = registerMessages(Messages)
