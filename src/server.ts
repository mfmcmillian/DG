import { initializeSkillLoadouts } from './skillLoadouts'
import { loadDungeonData } from './dungeon'
import { initializeCombatFx } from './combatFx'
import { initializeLoot } from './loot'
import { initializeMultiplayer } from './multiplayer'
import { initializeHeroVitals } from './heroVitals'
import { initializeDungeonEnemies } from './dungeonEnemies'
import { initializePartyServer } from './partyServer'
import { initializeJoinNotify } from './joinNotify'
import { initializeGravewatchServer } from './gravewatchServer'
import { initializeVisitLog } from './visitLog'
import { initializeMetrics } from './metrics'
import { initializeGiftDropServer } from './giftDropServer'
import { initializePlayerFeedbackServer } from './playtestFeedbackServer'
import { initializePvpServer } from './pvpServer'
import { HUB_LEVEL } from './shared/levels'
import { EnvVar } from '@dcl/sdk/server'
import { GAME_VERSION } from './version'

/**
 * The server environment variables the host reads, reported at boot as set or
 * unset (never their values): the metrics secret and the Rewards dispenser
 * keys of the Frostwatch event, `npx sdk-commands storage env set NAME --value …`.
 */
const ENV_KEYS = ['METRICS_KEY', 'REWARDS_KEY_TEST', 'REWARDS_KEY_FW1', 'REWARDS_KEY_FW2', 'REWARDS_KEY_FW3', 'REWARDS_KEY_GIFT', 'REWARDS_KEY_GIFT_2', 'REWARDS_KEY_GIFT_3', 'REWARDS_GIFT_TARGET', 'REWARDS_GIFT_VALUE',
  'REWARDS_KEY_CUPID_SUIT', 'REWARDS_KEY_CUPID_PANTS', 'REWARDS_KEY_DCW_HOODIE', 'REWARDS_KEY_DATING_SHOES', 'REWARDS_KEY_DATING_HELM', 'REWARDS_KEY_FEEDBACK']

async function reportEnv() {
  const found: string[] = []
  for (const key of ENV_KEYS) {
    let value: string | undefined
    try {
      value = await EnvVar.get(key)
    } catch {
      value = undefined
    }
    found.push(`${key}=${value ? 'set' : 'unset'}`)
  }
  console.log(`[Server] v${GAME_VERSION} env: ${found.join(' ')}`)
}

/**
 * Headless host: party registry, one enemy simulation per running party, hero
 * health and combat authority. No UI, no local hero. The hub layout is loaded
 * for the scene's measurements only; runs generate their own level from its seed.
 */
export function initServer() {
  console.log('[Server] Dungeons of Antrom host starting')
  initializeMultiplayer(true)
  initializeSkillLoadouts()
  loadDungeonData(HUB_LEVEL.seed, HUB_LEVEL.style)
  initializeCombatFx()
  initializeLoot()
  initializeHeroVitals()
  initializeDungeonEnemies()
  initializePartyServer()
  initializePvpServer()
  initializeVisitLog()
  initializeMetrics()
  initializeJoinNotify()
  initializeGravewatchServer()
  initializeGiftDropServer()
  initializePlayerFeedbackServer()
  void reportEnv()
}
