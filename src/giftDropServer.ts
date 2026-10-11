import { engine, Transform } from '@dcl/sdk/ecs'
import { EnvVar } from '@dcl/sdk/server'
import { isDev, isGuest } from './gravewatchServer'
import { allFighters, playerEntityByAddress } from './multiplayer'
import { onNet, sendNet } from './net'
import { HUB, partyOf } from './partyLookup'

const CHEST_COUNT = 5
const DROP_MS = 5 * 60 * 1000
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

function startDrop(id: string) {
  if (!isDev(id)) return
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

/** A server env var, trimmed of whitespace and any quotes a shell wrapped around it; '' when unset. */
async function env(name: string): Promise<string> {
  try {
    return (await EnvVar.get(name)).trim().replace(/^["']+|["']+$/g, '')
  } catch {
    return ''
  }
}

async function grantReward(id: string): Promise<boolean> {
  const key = await env('REWARDS_KEY_GIFT')
  if (!key) {
    console.log('[GiftDrop] REWARDS_KEY_GIFT is unset')
    return false
  }
  // A dispenser key carries its item; a campaign master key needs the item named:
  // the collection contract (REWARDS_GIFT_TARGET) and the item id within it (REWARDS_GIFT_VALUE).
  const target = await env('REWARDS_GIFT_TARGET')
  const value = await env('REWARDS_GIFT_VALUE')
  const request: Record<string, string> = { campaign_key: key, beneficiary: id }
  if (target) {
    request.assign_target = target
    request.assign_value = value || '0'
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
    if (response.ok && body.ok !== false) return true
    console.log(`[GiftDrop] reward refused for ${id}: ${String(body.error ?? response.status)}`)
  } catch (error) {
    console.log(`[GiftDrop] reward request failed for ${id}: ${String(error)}`)
  }
  return false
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
  const player = playerEntityByAddress(id)
  const position = player === undefined ? undefined : Transform.getOrNull(player)?.position
  if (!position || partyOf(id) !== HUB || (position.x - chest.x) ** 2 + (position.z - chest.z) ** 2 > 3.5 ** 2) {
    return note(id, 'Stand beside the chest to open it.')
  }

  busy.add(chestId)
  note(id, 'The chest opens...')
  const granted = await grantReward(id)
  busy.delete(chestId)
  if (!granted) {
    note(id, 'The reward could not be sent. This chest is still available.')
    return
  }
  if (requestedDrop !== state.drop) return
  chest.claimed = true
  state.winners.push(id)
  publish()
  sendNet('gwNote', { text: 'A mystery chest has been claimed!' }, { to: state.eligible })
  note(id, 'Mystery wearable sent. Check your backpack!')
  console.log(`[GiftDrop] ${id} claimed chest ${chestId} from drop ${requestedDrop}`)
}

/** Headless authority for developer drops, eligibility, race-free claims and reward delivery. */
export function initializeGiftDropServer() {
  if (started) return
  started = true
  onNet('giftDropAct', (msg, context) => {
    const id = context?.from?.toLowerCase()
    if (!id) return
    if (msg.action === 'start') startDrop(id)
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
