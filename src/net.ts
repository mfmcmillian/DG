// The one door to the room. Every game message goes out through `sendNet` and
// every handler comes in through `onNet`, so the same code runs in three ways:
// on the headless server, on a client talking to it, and — when the server
// never answers — on a client that hosts its own fight. In that solo mode a
// message is not sent anywhere: it is handed straight to the handlers this
// same runtime registered, server ones included, as if it had come back over
// the wire from ourselves.

import { countPerformance } from './performance'
import { EventTypes } from '@dcl/sdk/network/events/registry'
import { Messages, room } from './shared/messages'
import { createHeroReplyReceiver, splitHeroReply, HERO_PART_SIZE } from './shared/heroTransfer'

export type Name = keyof typeof Messages
export type Payload<K extends Name> = EventTypes<typeof Messages>[K]
type Context = { from: string }
type Handler<K extends Name> = (msg: Payload<K>, context?: Context) => void

let solo = false
let soloAddress = ''
let lastSendError = -Infinity
const pendingRecoverySends = new Set<string>()
const recoveryMessages = new Set<string>(['connectionPing', 'loadHero', 'connectionReport'])
const local = new Map<Name, Handler<Name>[]>()

/** From now on messages loop back locally; `address` is who they are from. */
export function enterSolo(address: string) {
  solo = true
  soloAddress = address
}

export function isSolo(): boolean {
  return solo
}

export function onNet<K extends Name>(type: K, handler: Handler<K>) {
  room.onMessage(type, handler)
  const list = local.get(type) ?? []
  list.push(handler as Handler<Name>)
  local.set(type, list)
}

/** `to` (server only) narrows the recipients to those addresses; solo has only ourselves anyway. */
export function sendNet<K extends Name>(type: K, msg: Payload<K>, options?: { to?: string[] }) {
  if (!solo) {
    const bounded = recoveryMessages.has(type)
    if (bounded && pendingRecoverySends.has(type)) return
    if (bounded) pendingRecoverySends.add(type)
    countPerformance('messagesSent')
    void room.send(type, msg, options).catch(() => {
      const now = Date.now()
      if (now - lastSendError >= 10000) {
        lastSendError = now
        console.log('[DG network] send failed:', type)
      }
    }).finally(() => { if (bounded) pendingRecoverySends.delete(type) })
    return
  }
  const handlers = local.get(type)
  if (!handlers) return
  const context = { from: soloAddress }
  for (const handler of [...handlers]) handler(msg, context)
}

// The SDK accepts these replies only from the authoritative server on clients.
const receiveHeroReply = createHeroReplyReceiver()
room.onMessage('savedHeroPart', (part, context) => {
  if (context) return
  const json = receiveHeroReply(part, Date.now())
  if (json === undefined) return
  try {
    const msg = JSON.parse(json) as Payload<'savedHero'>
    if (msg.id !== part.id) throw Error('Champion transfer identity mismatch')
    for (const handler of local.get('savedHero') ?? []) handler(msg)
  } catch (error) {
    console.log('[DG] champion reply could not be applied; retrying', error)
  }
})
let heroTransfer = 0
export function sendHeroReply(msg: Payload<'savedHero'>, to: string, supportsParts: boolean) {
  const json = JSON.stringify(msg)
  if (!supportsParts || solo || json.length <= HERO_PART_SIZE) {
    sendNet('savedHero', msg, { to: [to] })
    return
  }
  for (const part of splitHeroReply(msg.id, ++heroTransfer, json)) sendNet('savedHeroPart', part, { to: [to] })
}
