// A preview-only shortcut from the title straight into a map still being built:
// take up the saved champion as Play would, then, once the hall has us and
// the realm's kit is cached, form a party of one on that level and start it.
// Nothing here exists outside `npm run start` (see isPreview); the title only
// offers it there, and the server only lets hidden levels through there.

import { engine } from '@dcl/sdk/ecs'
import { getPickerState } from './characterPicker'
import { isPreview } from './devAccess'
import { getHeroSaveState } from './heroSave'
import { isClientSynced } from './multiplayer'
import { goRun, isLeader, myParty, myPhase, startRun } from './party'
import { HUB } from './partyLookup'
import { isRealmPreloaded, requestRealmPreload } from './preloadPlan'
import { LEVELS } from './shared/levels'
import { isSavedHeroReady, isTitleOpen, titleContinue, titleResumeSaved } from './titleScreen'

/** Seconds to wait on the realm's preload before going anyway (the kit streams in). */
const PRELOAD_PATIENCE = 25
/** Seconds the whole shortcut may take before it gives up and leaves the player in the hall. */
const GIVE_UP = 60

type Jump = { level: number; clock: number; asked: boolean }
let jump: Jump | undefined
let systemAdded = false

/** Levels the title can jump to in a preview: the hidden ones and the newest on the ladder, still being judged (none anywhere else). */
export function testJumpLevels(): number[] {
  return isPreview() ? LEVELS.filter((l) => !l.shelved && (l.hidden || l.id === LEVELS.length - 1)).map((l) => l.id) : []
}

export function isTestJumping(): boolean {
  return jump !== undefined
}

/** From the title: Play as usual, then straight into `level`. */
export function titleTestJump(level: number) {
  if (!isPreview() || !isTitleOpen() || jump) return
  const picker = getPickerState()
  if (picker.hasCreatedCharacter) titleContinue()
  else if (getHeroSaveState().found && isSavedHeroReady()) titleResumeSaved()
  else return
  requestRealmPreload(LEVELS[level].style, true)
  jump = { level, clock: 0, asked: false }
  if (!systemAdded) {
    systemAdded = true
    engine.addSystem(testJumpSystem)
  }
}

function testJumpSystem(dt: number) {
  if (!jump) return
  jump.clock += dt
  if (jump.clock > GIVE_UP) {
    console.log(`[TestJump] gave up after ${GIVE_UP}s`)
    jump = undefined
    return
  }
  if (isTitleOpen() || !isClientSynced() || myPhase() !== HUB) return
  const party = myParty()
  if (!jump.asked) {
    const style = LEVELS[jump.level].style
    if (!isRealmPreloaded(style) && jump.clock < PRELOAD_PATIENCE) return
    jump.asked = true
    goRun(jump.level, 0)
    return
  }
  // The server formed our party of one: start before the doors would have closed on their own.
  if (party && party.state === 'open' && isLeader()) {
    startRun()
    jump = undefined
  }
}
