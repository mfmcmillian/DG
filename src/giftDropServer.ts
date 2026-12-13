import { engine } from '@dcl/sdk/ecs'
import { EnvVar, Storage } from '@dcl/sdk/server'
import { creditEmbers, isDev, isGuest } from './gravewatchServer'
import { allFighters, heroPosition } from './multiplayer'
import { onNet, sendNet } from './net'
import { HUB, partyOf } from './partyLookup'
import { CHEST_PARTY_HOSTS } from './shared/chestPartyHosts'
import { requestStreamerRaid } from './raid/risingServer'
import { SUPER_ADMIN } from './shared/developers'

const CHEST_COUNT = 10
const DROP_MS = 5 * 60 * 1000
/** How long a wave counts against the streamer's allowance: 20 hours, not a full day, so a stream at the same hour each day can open with one instead of having to wait for its end. */
const HOST_COOLDOWN_MS = 20 * 60 * 60 * 1000
/** How many waves a streamer may send in one rolling HOST_COOLDOWN_MS; a wave is CHEST_COUNT chests. */
const HOST_WAVES_PER_DAY = 4
/** When the streamer's last wave went (saves from before waves had a second one). */
const HOST_COOLDOWN_KEY = 'chest-party:last'
/** When each of the streamer's recent waves went, oldest first. */
const HOST_WAVES_KEY = 'chest-party:waves'
const HOSTS_KEY = 'chest-party:hosts'
const REWARDS_URL = 'https://rewards.decentraland.org/api/rewards'
const SAFE_SPOTS: ReadonlyArray<readonly [number, number]> = [
  [40, 43], [45.5, 43], [51, 43],
  [40, 60], [45.5, 60], [51, 60],
  [40, 47], [51, 47], [40, 55], [51, 55],
  [36, 42], [55, 42]
]

type ChestState = { id: number; x: number; z: number; claimed: boolean }
type DropState = { drop: number; ends: number; eligible: string[]; winners: string[]; chests: ChestState[] }

let started = false
let drop = 0
let state: DropState = { drop: 0, ends: 0, eligible: [], winners: [], chests: [] }
let broadcastIn = 0
const busy = new Set<number>()
let launchPending = false
let hosts = new Set(CHEST_PARTY_HOSTS)
let hostsLoaded = false
let hostsLoading: Promise<void> | undefined

function loadHosts(): Promise<void> {
  if (hostsLoaded) return Promise.resolve()
  if (hostsLoading) return hostsLoading
  hostsLoading = (async () => {
    try {
      const saved = await Storage.player.get<string[]>(SUPER_ADMIN, HOSTS_KEY)
      if (saved) hosts = new Set(saved.map((id: string) => id.toLowerCase()).filter((id: string) => /^0x[a-f0-9]{40}$/.test(id)))
      // Seed these additions once, including Worlds with an existing saved list.
      // A later admin removal remains effective after server restarts.
      const additionsKey = 'chest-party:hosts-added-20261118-5fa684'
      if (!(await Storage.player.get<boolean>(SUPER_ADMIN, additionsKey))) {
        const next = new Set([...hosts, ...CHEST_PARTY_HOSTS])
        if (await Storage.player.set(SUPER_ADMIN, HOSTS_KEY, [...next].sort())) {
          hosts = next
          await Storage.player.set(SUPER_ADMIN, additionsKey, true)
        }
      }
    } catch (error) {
      console.log('[GiftDrop] could not load Chest Party hosts', error)
    } finally {
      hostsLoaded = true
    }
  })()
  return hostsLoading
}

function adminState(id: string, note = '') {
  sendNet('giftDropAdmin', {
    allowed: isDev(id) || hosts.has(id),
    superAdmin: id === SUPER_ADMIN,
    hosts: id === SUPER_ADMIN ? [...hosts].sort() : [],
    note
  }, { to: [id] })
}

async function updateHost(id: string, action: string) {
  if (id !== SUPER_ADMIN) return
  await loadHosts()
  const [verb, raw = ''] = action.split(':', 2)
  const wallet = raw.trim().toLowerCase()
  if (!/^0x[a-f0-9]{40}$/.test(wallet)) return adminState(id, 'Enter a valid 0x wallet address.')
  const next = new Set(hosts)
  if (verb === 'addHost') next.add(wallet)
  else if (verb === 'removeHost') next.delete(wallet)
  else return
  try {
    const saved = await Storage.player.set(SUPER_ADMIN, HOSTS_KEY, [...next].sort())
    if (!saved) return adminState(id, 'The streamer list could not be saved.')
    hosts = next
    adminState(id, verb === 'addHost' ? 'Streamer added.' : 'Streamer removed.')
    adminState(wallet)
  } catch (error) {
    console.log('[GiftDrop] could not save Chest Party hosts', error)
    adminState(id, 'The streamer list could not be saved.')
  }
}

function shuffledSpots(): Array<readonly [number, number]> {
  const spots = [...SAFE_SPOTS]
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[spots[i], spots[j]] = [spots[j], spots[i]]
  }
  return spots
}

function publish() {
  sendNet('giftDropState', state)
}

/** A line across one hero's screen: `text` is an English key the client translates, `args` fills its slots. */
function note(id: string, text: string, args?: Record<string, string | number>) {
  sendNet('gwNote', { text, args: args ? JSON.stringify(args) : '' }, { to: [id] })
}

/** The same line on every screen in the world. */
function noteAll(text: string) {
  sendNet('gwNote', { text, args: '' })
}

function launchDrop(id: string) {
  // Any hero with a wallet may open a chest while it stands; `eligible` stays in the message for older clients, empty.
  const spots = shuffledSpots().slice(0, CHEST_COUNT)
  drop++
  busy.clear()
  state = {
    drop,
    ends: Date.now() + DROP_MS,
    eligible: [],
    winners: [],
    chests: spots.map(([x, z], chest) => ({ id: chest, x, z, claimed: false }))
  }
  publish()
  noteAll('Ten mystery chests have fallen in the Great Hall. Anyone may open one. You have five minutes!')
  console.log(`[GiftDrop] ${id} started drop ${drop} with ${allFighters().length} hero(es) about`)
}

/** Ends the drop now: the next tick clears the chests, so the next wave may fall at once. */
function endDrop() {
  state.ends = Date.now()
}

function waitText(ms: number): string {
  const hours = Math.floor(ms / (60 * 60 * 1000))
  const minutes = Math.ceil((ms % (60 * 60 * 1000)) / (60 * 1000))
  return hours > 0 ? `${hours}h ${minutes}m` : `${Math.max(1, minutes)}m`
}

async function startDrop(id: string) {
  await loadHosts()
  const developer = isDev(id)
  if (!developer && !hosts.has(id)) return
  if (partyOf(id) !== HUB) return note(id, 'Return to the Great Hall to launch a Chest Party.')
  if (state.ends > Date.now() || launchPending) return note(id, 'A Chest Party is already active.')
  if (developer) {
    launchDrop(id)
    return
  }

  launchPending = true
  try {
    const now = Date.now()
    // The waves sent in the last day, the one older save counted among them.
    const legacy = Number((await Storage.player.get<number>(id, HOST_COOLDOWN_KEY)) ?? 0)
    const saved = (await Storage.player.get<number[]>(id, HOST_WAVES_KEY)) ?? []
    const waves = [...new Set([legacy, ...saved.map(Number)])].filter((at) => at > 0 && at + HOST_COOLDOWN_MS > now).sort((a, b) => a - b)
    if (waves.length >= HOST_WAVES_PER_DAY) {
      note(id, 'Your next Chest Party wave is available in {t}.', { t: waitText(waves[0] + HOST_COOLDOWN_MS - now) })
      return
    }
    if (state.ends > Date.now()) {
      note(id, 'A Chest Party is already active.')
      return
    }
    waves.push(now)
    const stored = await Storage.player.set(id, HOST_WAVES_KEY, waves)
    if (!stored) {
      note(id, 'The Chest Party cooldown could not be saved. Try again shortly.')
      return
    }
    launchDrop(id)
    const left = HOST_WAVES_PER_DAY - waves.length
    if (left > 0) note(id, 'Wave {n} of {max} is down. You may send {left} more today.', { n: waves.length, max: HOST_WAVES_PER_DAY, left })
    else note(id, 'Wave {n} of {max} is down. That is all for today.', { n: waves.length, max: HOST_WAVES_PER_DAY })
  } catch (error) {
    console.log(`[GiftDrop] could not verify Chest Party cooldown for ${id}`, error)
    note(id, 'The Chest Party cooldown could not be verified. Try again shortly.')
  } finally {
    launchPending = false
  }
}

/** A server env var, trimmed of whitespace and any quotes a shell wrapped around it; '' when unset. */
export async function env(name: string): Promise<string> {
  try {
    return (await EnvVar.get(name)).trim().replace(/^["']+|["']+$/g, '')
  } catch {
    return ''
  }
}

/**
 * The Rewards dispensers a chest may hand out and each one's weight in the draw
 * (an unset name is simply not in the hat). Epics share the bulk; the legendary
 * shoes are rare and the mythic helm very rare: with the five epics set the
 * helm is roughly one chest in forty and the shoes one in twelve.
 */
const GIFT_KEYS: ReadonlyArray<{ name: string; weight: number }> = [
  { name: 'REWARDS_KEY_GIFT', weight: 20 },
  { name: 'REWARDS_KEY_GIFT_2', weight: 20 },
  { name: 'REWARDS_KEY_GIFT_3', weight: 20 },
  { name: 'REWARDS_KEY_CUPID_SUIT', weight: 20 }, // epic
  { name: 'REWARDS_KEY_CUPID_PANTS', weight: 20 }, // epic
  { name: 'REWARDS_KEY_DCW_HOODIE', weight: 20 }, // epic
  { name: 'REWARDS_KEY_DATING_SHOES', weight: 10 }, // legendary: rare
  { name: 'REWARDS_KEY_DATING_HELM', weight: 3 } // mythic: very rare
]

/** How a dispenser answered: the wearable went out; every dispenser turned the wallet down (it has them already, or they are gone); or the service could not be reached. */
export type Grant = 'granted' | 'refused' | 'failed'

/** A chest draws one of the set keys by weight; if that dispenser refuses, the rest are drawn the same way until one gives. */
async function grantReward(id: string): Promise<Grant> {
  const keys: Array<{ name: string; key: string; weight: number }> = []
  for (const { name, weight } of GIFT_KEYS) {
    const key = await env(name)
    if (key) keys.push({ name, key, weight })
  }
  if (keys.length === 0) {
    console.log('[GiftDrop] no REWARDS_KEY_* gift key is set')
    return 'refused'
  }
  let failed = false
  while (keys.length > 0) {
    const total = keys.reduce((sum, candidate) => sum + candidate.weight, 0)
    let roll = Math.random() * total
    let pick = keys.length - 1
    for (let i = 0; i < keys.length; i++) {
      roll -= keys[i].weight
      if (roll < 0) {
        pick = i
        break
      }
    }
    const [{ name, key }] = keys.splice(pick, 1)
    const answer = await requestReward(id, name, key)
    if (answer === 'granted') return 'granted'
    if (answer === 'failed') failed = true
  }
  return failed ? 'failed' : 'refused'
}

/** The part of a Rewards row the chest reads: what it is, where it stands, and when it was handed out. */
type RewardRow = { id?: string; token?: string; status?: string; assigned_at?: string | null }

/** A reward counts as this chest's only if the service assigned it just now (an old stamp is a past claim echoed back). */
const FRESH_GRANT_MS = 5 * 60_000
function isFreshGrant(row: RewardRow): boolean {
  if (row.status === 'rejected' || row.status === 'failed') return false
  if (!row.assigned_at) return true
  const stamp = Date.parse(row.assigned_at)
  return !Number.isFinite(stamp) || Date.now() - stamp < FRESH_GRANT_MS
}

export async function requestReward(id: string, name: string, key: string): Promise<Grant> {
  const request: Record<string, string> = { campaign_key: key, beneficiary: id }
  // A dispenser key carries its item; the first key may be a campaign master key, which needs the item
  // named: the collection contract (REWARDS_GIFT_TARGET) and the item id within it (REWARDS_GIFT_VALUE).
  if (name === 'REWARDS_KEY_GIFT') {
    const target = await env('REWARDS_GIFT_TARGET')
    const value = await env('REWARDS_GIFT_VALUE')
    if (target) {
      request.assign_target = target
      request.assign_value = value || '0'
    }
  }
  try {
    const response = await fetch(REWARDS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request)
    })
    let body: { ok?: boolean; error?: string; data?: RewardRow[] } = {}
    try {
      body = (await response.json()) as typeof body
    } catch {
      body = {}
    }
    if (response.ok && body.ok !== false) {
      // `ok` alone is not a grant: a dispenser that limits assignments answers a wallet it already served
      // with its old reward (or nothing), and nothing new is minted. Only a reward assigned just now counts.
      const rows = Array.isArray(body.data) ? body.data : []
      const fresh = rows.some((row) => isFreshGrant(row))
      console.log(`[GiftDrop] ${name} answered ${id}: ${rows.map((row) => `${row.token ?? row.id ?? '?'} ${row.status ?? '?'} ${row.assigned_at ?? ''}`).join('; ') || 'no rewards'}`)
      return fresh ? 'granted' : 'refused'
    }
    console.log(`[GiftDrop] ${name} refused for ${id}: ${String(body.error ?? response.status)}`)
    // The service answered: the dispenser is out, or this wallet already holds the piece. Not a network fault.
    return response.status >= 500 ? 'failed' : 'refused'
  } catch (error) {
    console.log(`[GiftDrop] ${name} request failed for ${id}: ${String(error)}`)
  }
  return 'failed'
}

/** What a chest holds for a hero who already has the wearables: this many embers, every time. */
const CHEST_EMBERS = 100

async function claimChest(id: string, requestedDrop: number, chestId: number) {
  if (requestedDrop !== state.drop || !state.ends || Date.now() >= state.ends) return note(id, 'That chest drop has ended.')
  if (isGuest(id)) return note(id, 'Sign in with a wallet to receive a mystery wearable.')
  if (state.winners.includes(id)) return note(id, 'You already claimed a mystery chest from this drop.')
  const chest = state.chests.find((candidate) => candidate.id === chestId)
  if (!chest) return
  if (chest.claimed) return note(id, 'Someone already claimed this chest.')
  if (busy.has(chestId)) return note(id, 'Another hero is opening this chest...')
  // Where the hero stands: the runtime's player transform when it has one, else the networked body
  // (after a server restart the runtime may never place the players, and the body is all there is).
  const position = heroPosition(id)
  if (!position || partyOf(id) !== HUB || (position.x - chest.x) ** 2 + (position.z - chest.z) ** 2 > 3.5 ** 2) {
    if (position) console.log(`[GiftDrop] ${id} is ${Math.hypot(position.x - chest.x, position.z - chest.z).toFixed(1)} m from chest ${chestId}`)
    else console.log(`[GiftDrop] ${id} has no position on the server`)
    return note(id, 'Stand beside the chest to open it.')
  }

  busy.add(chestId)
  note(id, 'The chest opens...')
  const granted = await grantReward(id)
  busy.delete(chestId)
  if (granted === 'failed') {
    note(id, 'The reward could not be sent. This chest is still available.')
    return
  }
  if (requestedDrop !== state.drop) return
  // Every dispenser turned the wallet down: the hero has the wearables already, so the chest holds embers instead.
  let embers = 0
  if (granted === 'refused') {
    embers = await creditEmbers(id, CHEST_EMBERS, 'chest party')
  }
  chest.claimed = true
  state.winners.push(id)
  publish()
  noteAll('A mystery chest has been claimed!')
  if (granted === 'granted') note(id, 'Mystery wearable sent. Check your backpack!')
  else if (embers > 0) note(id, 'You already hold the mystery wearables, so the chest held {n} snowflakes instead.', { n: embers })
  else note(id, 'You already hold the mystery wearables. The chest held only dust.')
  console.log(`[GiftDrop] ${id} claimed chest ${chestId} from drop ${requestedDrop}${embers ? ` for ${embers} embers` : ''}`)
  // Every chest open: the drop is done, and the host may send the next wave without waiting out the clock.
  if (state.chests.every((candidate) => candidate.claimed)) endDrop()
}

/** Headless authority for developer drops, eligibility, race-free claims and reward delivery. */
export function initializeGiftDropServer() {
  if (started) return
  started = true
  onNet('giftDropAct', (msg, context) => {
    const id = context?.from?.toLowerCase()
    if (!id) return
    if (msg.action === 'startRaid') {
      void loadHosts().then(() => {
        if (!isDev(id) && !hosts.has(id)) return
        if (partyOf(id) !== HUB) return note(id, 'Return to the Great Hall to start a raid.')
        note(id, requestStreamerRaid(id))
      })
    }
    else if (msg.action === 'start') void startDrop(id)
    else if (msg.action === 'adminState') void loadHosts().then(() => adminState(id))
    else if (msg.action.startsWith('addHost:') || msg.action.startsWith('removeHost:')) void updateHost(id, msg.action)
    else if (msg.action === 'claim') void claimChest(id, msg.drop, msg.chest)
  })
  engine.addSystem((dt) => {
    if (state.ends && Date.now() >= state.ends) {
      state = { drop, ends: 0, eligible: [], winners: [], chests: [] }
      busy.clear()
      publish()
      return
    }
    if (!state.ends) return
    broadcastIn -= Number.isFinite(dt) ? dt : 0
    if (broadcastIn <= 0) {
      broadcastIn = 5
      publish()
    }
  })
}
