// The language the player chose in the Antrom AFK wearable, followed here as
// the Abducted Dome does: the ring keeps it on the AFK profile
// (Firebase, players/afk_v1_{wallet}.settings.language, set only when a flag
// is tapped there), which the backend serves unsigned. A choice the game
// has a table for (every one the ring offers, today) leads the saved
// preference; one it lacks would leave the game's own picker in charge. The
// wearable has no channel into the scene, so
// the profile is re-read now and then: a flag tapped in the ring shows up
// here on the next poll.

import { engine } from '@dcl/sdk/ecs'
import { isLanguage, Language } from './i18n'
import { localAddress } from './multiplayer'
import { adoptWearableLanguage } from './settings'

const BACKEND_URL = 'https://dcl-firebase-backend.vercel.app'
/** Seconds between reads: quick while the player settles in, relaxed after. */
const POLL_FAST = 3
const POLL_SLOW = 30
const FAST_FOR = 60
/** Seconds to wait for a wallet before deciding there is none to look up. */
const WALLET_WAIT = 20

let started = false

export function initializeWearableLanguage() {
  if (started) return
  started = true
  let elapsed = 0
  let nextPoll = 0
  let busy = false
  let wallet = ''
  engine.addSystem(function wearableLanguageProbe(dt) {
    elapsed += Number.isFinite(dt) ? dt : 0
    if (!wallet) {
      const id = localAddress()
      if (!/^0x[a-f0-9]{40}$/.test(id)) {
        if (elapsed > WALLET_WAIT) engine.removeSystem(wearableLanguageProbe)
        return
      }
      wallet = id
    }
    if (busy || elapsed < nextPoll) return
    nextPoll = elapsed + (elapsed < FAST_FOR ? POLL_FAST : POLL_SLOW)
    busy = true
    void read(wallet).finally(() => { busy = false })
  })
}

async function read(wallet: string) {
  try {
    const response = await fetch(`${BACKEND_URL}/player/afk_v1_${wallet}`)
    if (!response.ok) return
    const doc = (await response.json()) as { settings?: { language?: unknown } }
    const code = doc?.settings?.language
    if (isLanguage(code)) adoptWearableLanguage(code as Language)
  } catch (error) {
    console.log('[DG] wearable language lookup failed', error instanceof Error ? error.message : String(error))
  }
}
