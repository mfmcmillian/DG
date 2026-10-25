// The game's music: one track, low, looping, riding with the camera so the high
// crawler camera never attenuates it. It starts with the scene and plays through
// title and hall; a dungeon run silences it (the room tones and fire loops are the dungeon's sound).
// The Barrow Run has a faster track of its own: the bed swaps for it while the
// run is on screen and comes back, from the top, when the hero leaves the road.

import { AudioSource, engine, Entity, Transform } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { isHeadless } from './multiplayer'
import { isBarrowRunOpen } from './barrowRun'
import { myParty } from './party'
import { RISING_PARTY } from './shared/levels'
import { sceneTransitionHasVideo } from './sceneTransitionUi'

const MUSIC = 'sounds/music/anthem.mp3'
const RUN_MUSIC = 'sounds/music/run.mp3'
/** Under the fires (0.3) and the hall tone (0.22): a bed, not a performance. The run's a touch louder; it is the run's own voice. */
const MUSIC_VOLUME = 0.1
const RUN_VOLUME = 0.16

let player: Entity | undefined
type MusicMode = 'hall' | 'action' | 'silent'
let mode: MusicMode = 'hall'

export function initializeMusic() {
  if (isHeadless() || player) return
  player = engine.addEntity()
  Transform.create(player, { parent: engine.CameraEntity, position: Vector3.Zero() })
  AudioSource.create(player, { audioClipUrl: MUSIC, playing: true, loop: true, volume: MUSIC_VOLUME })
  engine.addSystem(musicSystem)
}

function musicSystem() {
  if (!player) return
  const party = myParty()
  const action = isBarrowRunOpen() || (party?.id === RISING_PARTY && party.state === 'running')
  // A dungeon run has no music: its own room tones, rain, wind and fires carry it, and the hall's anthem stays in the hall.
  const dungeon = !action && party?.state === 'running'
  const next: MusicMode = sceneTransitionHasVideo() || dungeon ? 'silent' : action ? 'action' : 'hall'
  if (next === mode) return
  mode = next
  AudioSource.createOrReplace(player, {
    audioClipUrl: next === 'action' ? RUN_MUSIC : MUSIC,
    playing: next !== 'silent',
    loop: true,
    volume: next === 'action' ? RUN_VOLUME : MUSIC_VOLUME
  })
}
