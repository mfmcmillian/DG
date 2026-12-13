import { initializeBerserkerFx } from './berserkerFx'
import { initializeStormFx } from './stormFx'
// First, so every system added after it is timed (the developer panel's Systems readout).
import { initializePerformance } from './performance'
import { onSystemProfile, systemProfileText } from './sysProfile'
import { AvatarLocomotionSettings, engine, Entity } from '@dcl/sdk/ecs'
import { isServer as isServerApi } from '~system/EngineApi'
import './shared/messages'
// Playtest survey (scene-feedback): sets itself up on import, server and client alike.
import './playtestFeedback'
import { initServer } from './server'
import { loadDungeon } from './dungeon'
import { initializePlayerPlacement } from './playerPlacement'
import {
  CharacterDefinition,
  initializeCharacterPicker
} from './characterPicker'
import { openTitle } from './titleScreen'
import { setupCharacterPickerUi } from './characterPickerUi'
import { initializeInventory } from './inventory'
import { activateCommittedCopies, getCommittedLoadout } from './equipmentState'
import { initializeCombat } from './combat'
import { initializeDungeonEnemies } from './dungeonEnemies'
import { initializeTrainingDummies } from './trainingDummies'
import { initializeHallFolk } from './hallFolk'
import { initializeHallTalk } from './hallTalk'
import { initializeLongNight } from './longNight'
import { initializeQuestTrail } from './questTrail'
import { initializeFrostTraps } from './frostTraps'
import { initializeHallGuide } from './hallGuide'
import { initializeHallPrompt } from './hallPrompt'
import { initializeTouchControls } from './touchControls'
import { initializePitFire } from './pitFire'
import { initializeBackdrop } from './backdrop'
import { initializeAmbience } from './ambience'
import { initializeCoastCritters } from './coastCritters'
import { initializeCoastSet } from './coastSet'
import { initializePitCinematic } from './pitCinematic'
import { initializeCinematics } from './cinematics'
import { initializeUpgradePicker } from './upgradeUi'
import { initializeHints } from './hints'
import { initializeColossusClient } from './raid/colossusClient'
import { initializeGravewatch } from './gravewatch'
import { initializeFrostBoard } from './frostBoard'
import { initializeRisingFx } from './risingFx'
import { initializeWearableLanguage } from './wearableLanguage'
import { initializeCombatFx } from './combatFx'
import { initializeProjectiles } from './projectiles'
import { initializeLoot } from './loot'
import { initializeMultiplayer } from './multiplayer'
import { initializeRemotePlayers } from './remotePlayers'
import { initializeAvatarHiding } from './avatarHiding'
import { adoptPlayerCharacter, initializePlayerCharacter, setPlayerCharacter } from './playerCharacter'
import { holdPreloadQueue } from './preload'
import { devToolsOn } from './devAccess'
import { planPreload } from './preloadPlan'
import { GAME_VERSION } from './version'
import { installNetDebug } from './netDebug'
import { initializeParty } from './party'
import { initializeHeroSave } from './heroSave'
import { initializeHeroXp } from './heroXp'
import { initializeClientInfo } from './clientInfo'
import { initializeHome } from './home'
import { initializeTitleVideo } from './titleVideo'
import { initializeMusic } from './music'
import { initializeHeroSkills } from './heroSkills'
import { initializePartyServer } from './partyServer'
import { initializeTutorial } from './tutorial'
import { initializeGiftDrop } from './giftDrop'
import { initializePvp } from './pvp'
import { HUB_LEVEL } from './shared/levels'
export async function main() {
  // Ask the runtime directly rather than reading the SDK's isServer() atom: that
  // atom is filled by the same RPC asynchronously and may not have landed yet
  // on the first tick, which is when main() runs.
  const server = (await isServerApi({})).isServer
  initializePerformance(server)
  console.log(`[DG] v${GAME_VERSION} ${server ? 'server' : 'client'}`)
  if (server) {
    // The SDK's network layer logs state requests and replies when this is set;
    // on the headless host that is the only view of the client handshake.
    ;(globalThis as { DEBUG_NETWORK_MESSAGES?: boolean }).DEBUG_NETWORK_MESSAGES = false
    initServer()
    return
  }
  initClient()
}

function initClient() {
  installNetDebug()
  // The sky is the player's: no fixed time of day, the torches carry the rooms whatever the hour.
  // The title waits only on the hall (see preloadPlan); heroes and realms
  // download behind it and each door waits on its own group.
  planPreload()
  // The static spawn point in scene.json sits on the open style's entrance tile for this seed.
  loadDungeon(HUB_LEVEL.seed, HUB_LEVEL.style)
  initializePlayerPlacement()
  // No native jump in the dungeon (it would fight the walls and the Space guard),
  // and a slower pace than the Explorer's 8 / 10 m/s so the crawler camera can
  // keep up without a long lead. Ctrl (IA_WALK) is the dodge roll; the Shift
  // sprint barely differs from the jog so it is not worth a lead of its own.
  AvatarLocomotionSettings.create(engine.PlayerEntity, {
    jumpHeight: 0,
    runJumpHeight: 0,
    walkSpeed: 1.5,
    jogSpeed: 5.5,
    runSpeed: 6.5
  })
  initializeCombatFx()
  initializeStormFx()
  initializeBerserkerFx()
  initializeProjectiles()
  initializeLoot()
  initializeMultiplayer(false)
  initializeClientInfo()
  initializeHome()
  initializeTitleVideo()
  initializeMusic()
  initializeAvatarHiding()
  initializeRemotePlayers()

  initializePlayerCharacter()
  initializeCharacterPicker(applyCharacter)
  initializeInventory(applyCharacter)
  initializeCombat()
  initializeDungeonEnemies()
  initializeTrainingDummies()
  initializeHallFolk()
  initializeHallTalk()
  initializeLongNight()
  initializeQuestTrail()
  initializeFrostTraps()
  initializeHallPrompt()
  initializeGiftDrop()
  initializeTouchControls()
  initializeHallGuide()
  initializePitFire()
  initializeAmbience()
  initializeBackdrop()
  initializeCoastSet()
  initializeCoastCritters()
  initializePitCinematic()
  initializeCinematics()
  initializeUpgradePicker()
  initializeHints()
  initializeColossusClient()
  initializeGravewatch()
  initializeFrostBoard()
  initializeRisingFx()
  initializeWearableLanguage()
  // Lobby mirror and saved hero ride on the room; a client that goes solo also
  // hosts the party registry itself (see partyServer's onHostStart binding).
  initializeParty()
  initializePvp()
  initializeHeroSave()
  initializeTutorial()
  initializeHeroXp()
  initializeHeroSkills()
  initializePartyServer()
  setupCharacterPickerUi()
  openTitle()
  // With the developer switch on, where the frame goes, every third window (about six seconds).
  let windows = 0
  onSystemProfile((r) => {
    if (devToolsOn() && ++windows % 3 === 0) console.log(`[DG] frame: ${systemProfileText(r)}`)
  })
}

/** Seconds after a hero is placed before the background downloads resume, so their first steps are not spent unpacking a realm. */
const HALL_BREATHER_SECONDS = 8

function applyCharacter(character: CharacterDefinition, previewRoot?: Entity): boolean {
  holdPreloadQueue(HALL_BREATHER_SECONDS)
  activateCommittedCopies(character.id)
  if (previewRoot !== undefined) return adoptPlayerCharacter(previewRoot, character.id, getCommittedLoadout(character.id))
  setPlayerCharacter(character.id, getCommittedLoadout(character.id))
  return true
}
