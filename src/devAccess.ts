// Who gets the developer tools. Everything under the DEVELOPER heading in
// Settings, the dungeon panel, the level jump, the armoury buttons and the
// network readout are for us, not for players: they show only in a local
// preview or to the wallets listed here. A saved `devTools` preference from a
// player who is neither is simply ignored.

import { executeTask } from '@dcl/sdk/ecs'
import { getRealm } from '~system/Runtime'
import { localAddress } from './multiplayer'
import { getSettings } from './settings'
import { DEVELOPERS, SUPER_ADMIN } from './shared/developers'

let preview = false
let asked = false

function askRealm() {
  if (asked) return
  asked = true
  executeTask(async () => {
    try {
      const realm = await getRealm({})
      preview = !!realm.realmInfo?.isPreview
    } catch {
      preview = false
    }
  })
}

/** Local preview, or one of the listed wallets. */
export function isDeveloper(): boolean {
  askRealm()
  return preview || DEVELOPERS.has(localAddress())
}

export function isSuperAdmin(): boolean {
  return localAddress() === SUPER_ADMIN
}

/** Running under `npm run start`: maps still being built are on the war table here. */
export function isPreview(): boolean {
  askRealm()
  return preview
}

/** The developer switch is on and this player is allowed to have it. */
export function devToolsOn(): boolean {
  return getSettings().devTools && isDeveloper()
}
