import { engine } from '@dcl/sdk/ecs'
import { EnvVar, Storage } from '@dcl/sdk/server'
import { creditEmbers, isDev, isGuest } from './gravewatchServer'
import { allFighters, heroPosition } from './multiplayer'
import { onNet, sendNet } from './net'
import { HUB, partyOf } from './partyLookup'
import { CHEST_PARTY_HOSTS } from './shared/chestPartyHosts'
import { SUPER_ADMIN } from './shared/developers'

const CHEST_COUNT = 5
const DROP_MS = 5 * 60 * 1000
const HOST_COOLDOWN_MS = 24 * 60 * 60 * 1000
const HOST_COOLDOWN_KEY = 'chest-party:last'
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

function note(id: string, text: string) {
  sendNet('gwNote', { text }, { to: [id] })
}

function launchDrop(id: string) {
  // Wearables need a wallet: guests see the chests but cannot win one.
  const eligible = [...new Set(allFighters().map((fighter) => fighter.address.toLowerCase()).filter((address) => address && partyOf(address) === HUB && !isGuest(address)))]
  if (partyOf(id) === HUB && !eligible.includes(id)) eligible.push(id)
  const spots = shuffledSpots().slice(0, CHEST_COUNT)
  drop++
  busy.clear()
  state = {
    drop,
    ends: Date.now() + DROP_MS,
    eligible,
    winners: [],
    chests: spots.map(([x, z], chest) => ({ id: chest, x, z, claimed: false }))
  }
  publish()
  sendNet('gwNote', { text: 'Five mystery chests have fallen in the Great Hall. You have five minutes!' }, { to: eligible })
  console.log(`[GiftDrop] ${id} started drop ${drop} for ${eligible.length} hall player(s)`)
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
    const last = Number((await Storage.player.get<number>(id, HOST_COOLDOWN_KEY)) ?? 0)
    const next = last + HOST_COOLDOWN_MS
    if (next > now) {
      note(id, `Your next Chest Party is available in ${waitText(next - now)}.`)
      return
    }
    if (state.ends > Date.now()) {
      note(id, 'A Chest Party is already active.')
      return
    }
    const saved = await Storage.player.set(id, HOST_COOLDOWN_KEY, now)
    if (!saved) {
      note(id, 'The Chest Party cooldown could not be saved. Try again shortly.')
      return
    }
    launchDrop(id)
  } catch (error) {
    console.log(`[GiftDrop] could not verify Chest Party cooldown for ${id}`, error)
    note(id, 'The Chest Party cooldown could not be verified. Try again shortly.')
  } finally {
    launchPending = false
  }
}

/** A server env var, trimmed of whitespace and any quotes a shell wrapped around it; '' when unset. */
async function env(name: string): Promise<string> {
  try {
    return (await EnvVar.get(name)).trim().replace(/^["']+|["']+$/g, '')
  } catch {
    return ''
  }
}

/** The Rewards keys a chest may hand out: the first, and any numbered after it (REWARDS_KEY_GIFT_2, _3…). */
const GIFT_KEYS = ['REWARDS_KEY_GIFT', 'REWARDS_KEY_GIFT_2', 'REWARDS_KEY_GIFT_3']

/** How a dispenser answered: the wearable went out; every dispenser turned the wallet down (it has them already, or they are gone); or the service could not be reached. */
type Grant = 'granted' | 'refused' | 'failed'

/** A chest picks one of the set keys at random; if that dispenser refuses, the others are tried. */
async function grantReward(id: string): Promise<Grant> {
  const keys: Array<{ name: string; key: string }> = []
  for (const name of GIFT_KEYS) {
    const key = await env(name)
    if (key) keys.push({ name, key })
  }
  if (keys.length === 0) {
    console.log('[GiftDrop] REWARDS_KEY_GIFT is unset')
    return 'refused'
  }
  for (let i = keys.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[keys[i], keys[j]] = [keys[j], keys[i]]
  }
  let failed = false
  for (const { name, key } of keys) {
    const answer = await requestReward(id, name, key)
    if (answer === 'granted') return 'granted'
    if (answer === 'failed') failed = true
  }
  return failed ? 'failed' : 'refused'
}

async function requestReward(id: string, name: string, key: string): Promise<Grant> {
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
    let body: { ok?: boolean; error?: string } = {}
    try {
      body = (await response.json()) as { ok?: boolean; error?: string }
    } catch {
      body = {}
    }
    if (response.ok && body.ok !== false) return 'granted'
    console.log(`[GiftDrop] ${name} refused for ${id}: ${String(body.error ?? response.status)}`)
    // The service answered: the dispenser is out, or this wallet already holds the piece. Not a network fault.
    return response.status >= 500 ? 'failed' : 'refused'
  } catch (error) {
    console.log(`[GiftDrop] ${name} request failed for ${id}: ${String(error)}`)
  }
  return 'failed'
}

/** What a chest holds for a hero who already has the wearables: embers, this many at least and at most. */
const CHEST_EMBERS = { min: 10, max: 50 }

function rollChestEmbers(): number {
  return CHEST_EMBERS.min + Math.floor(Math.random() * (CHEST_EMBERS.max - CHEST_EMBERS.min + 1))
}

async function claimChest(id: string, requestedDrop: number, chestId: number) {
  if (requestedDrop !== state.drop || !state.ends || Date.now() >= state.ends) return note(id, 'That chest drop has ended.')
  if (isGuest(id)) return note(id, 'Sign in with a wallet to receive a mystery wearable.')
  if (!state.eligible.includes(id)) return note(id, 'Only heroes who were in the hall when the chests fell may claim one.')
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
    embers = await creditEmbers(id, rollChestEmbers(), 'chest party')
  }
  chest.claimed = true
  state.winners.push(id)
  publish()
  sendNet('gwNote', { text: 'A mystery chest has been claimed!' }, { to: state.eligible })
  if (granted === 'granted') note(id, 'Mystery wearable sent. Check your backpack!')
  else if (embers > 0) note(id, `You already hold the mystery wearables, so the chest held ${embers} embers instead.`)
  else note(id, 'You already hold the mystery wearables. The chest held only dust.')
  console.log(`[GiftDrop] ${id} claimed chest ${chestId} from drop ${requestedDrop}${embers ? ` for ${embers} embers` : ''}`)
}

/** Headless authority for developer drops, eligibility, race-free claims and reward delivery. */
export function initializeGiftDropServer() {
  if (started) return
  started = true
  onNet('giftDropAct', (msg, context) => {
    const id = context?.from?.toLowerCase()
    if (!id) return
    if (msg.action === 'start') void startDrop(id)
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
