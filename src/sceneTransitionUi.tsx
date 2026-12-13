import {
  AudioSource, engine, Entity, executeTask, InputModifier, Material, MeshRenderer, Transform, VideoPlayer, VideoState,
  videoEventsSystem, VisibilityComponent
} from '@dcl/sdk/ecs'
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4, Vector3 } from '@dcl/sdk/math'
import { uiViewport, wholeCanvas } from './uiScale'

import { closeTransitionMenus } from './uiLifecycle'

type Phase = 'idle' | 'covering' | 'covered' | 'chapter' | 'revealing'
type TransitionOptions = {
  minimumCoveredSeconds?: number
  audioClip?: string
  videoUrl?: string
  videoSeconds?: number
  chapter?: { eyebrow: string; title: string; lines: string[]; seconds?: number }
}

const COVER_SECONDS = 0.8
/** Let the fade land and breathe before the synchronous world rebuild begins. */
const COVERED_BEFORE_LOAD = 2
/** Keep the rebuilt world hidden while assets and the camera settle around the confirmed player position. */
const SETTLE_SECONDS = 2
const REVEAL_SECONDS = 0.9

let phase: Phase = 'idle'
let elapsed = 0
let caption = ''
let task: (() => Promise<void> | void) | undefined
let taskStarted = false
let taskDone = false
let taskDoneFor = 0
let minimumCovered = 0
let systemAdded = false
let narrator: Entity | undefined
let chapter: TransitionOptions['chapter']
let videoUrl = ''
let videoSeconds = 0
let videoPlayed = 0
let videoWaited = 0
let videoDone = true
let videoState: VideoState = VideoState.VS_NONE
let videoShowing = false
let videoScreen: Entity | undefined
let videoBackdrop: Entity | undefined
let videoLayoutKey = ''

const VIDEO_ASPECT = 16 / 9
/** Keep the film in front of avatars, weapons and dungeon geometry. */
const VIDEO_DEPTH = 0.22
const VIDEO_BACKDROP_DEPTH = 0.24
const VIDEO_OVERSCAN = 1.02
const TAN_HALF_FOV = Math.tan(Math.PI / 6)
const VIDEO_LOAD_TIMEOUT = 8

export function sceneTransitionActive(): boolean {
  return phase !== 'idle'
}

/** True for the full film-to-chapter transition, so other audio does not compete with it. */
export function sceneTransitionHasVideo(): boolean {
  return phase !== 'idle' && videoUrl.length > 0
}

/** Fade over the current world, run its rebuild while fully covered, then reveal it. */
export function beginSceneTransition(
  label: string,
  action: () => Promise<void> | void,
  options: TransitionOptions = {}
): boolean {
  if (phase !== 'idle') return false
  closeTransitionMenus()
  if (!systemAdded) {
    systemAdded = true
    engine.addSystem(updateSceneTransition)
  }
  caption = label
  task = action
  taskStarted = false
  taskDone = false
  taskDoneFor = 0
  minimumCovered = Math.max(0, options.minimumCoveredSeconds ?? 0)
  chapter = options.chapter
  videoUrl = options.videoUrl ?? ''
  videoSeconds = Math.max(0, options.videoSeconds ?? 0)
  videoPlayed = 0
  videoWaited = 0
  videoDone = !videoUrl
  videoState = VideoState.VS_NONE
  videoShowing = false
  if (videoUrl) prepareVideo(videoUrl)
  elapsed = 0
  phase = 'covering'
  if (options.audioClip) {
    if (!narrator) {
      narrator = engine.addEntity()
      Transform.create(narrator)
    }
    AudioSource.createOrReplace(narrator, {
      audioClipUrl: options.audioClip,
      playing: true,
      loop: false,
      volume: 0.9,
      global: true
    })
  }
  InputModifier.createOrReplace(engine.PlayerEntity, {
    mode: InputModifier.Mode.Standard({ disableAll: true })
  })
  return true
}

function prepareVideo(url: string) {
  if (!videoScreen) {
    videoBackdrop = engine.addEntity()
    Transform.create(videoBackdrop, { parent: engine.CameraEntity, position: Vector3.create(0, 0, VIDEO_BACKDROP_DEPTH) })
    MeshRenderer.setPlane(videoBackdrop)
    Material.setBasicMaterial(videoBackdrop, { diffuseColor: Color4.create(0, 0, 0, 1), castShadows: false })
    VisibilityComponent.create(videoBackdrop, { visible: false })

    videoScreen = engine.addEntity()
    Transform.create(videoScreen, { parent: engine.CameraEntity, position: Vector3.create(0, 0, VIDEO_DEPTH) })
    MeshRenderer.setPlane(videoScreen)
    VisibilityComponent.create(videoScreen, { visible: false })
    videoEventsSystem.registerVideoEventsEntity(videoScreen, (event) => {
      videoState = event.state
      if (videoState === VideoState.VS_ERROR) {
        console.log('Rising intro video failed; continuing to the chapter card')
        finishVideo()
      }
    })
  }
  VideoPlayer.createOrReplace(videoScreen, { src: url, playing: false, loop: false, volume: 1 })
  Material.setBasicMaterial(videoScreen, {
    texture: Material.Texture.Video({ videoPlayerEntity: videoScreen }),
    castShadows: false
  })
  fitVideo()
}

function fitVideo() {
  if (!videoScreen) return
  const { canvas } = uiViewport()
  const aspect = Math.max(0.5, canvas.width / Math.max(1, canvas.height))
  const key = aspect.toFixed(3)
  if (key === videoLayoutKey) return
  videoLayoutKey = key
  const viewHeight = 2 * VIDEO_DEPTH * TAN_HALF_FOV * VIDEO_OVERSCAN
  const viewWidth = viewHeight * aspect
  const width = aspect >= VIDEO_ASPECT ? viewWidth : viewHeight * VIDEO_ASPECT
  Transform.getMutable(videoScreen).scale = Vector3.create(width, width / VIDEO_ASPECT, 1)
  if (videoBackdrop) {
    const backdropHeight = 2 * VIDEO_BACKDROP_DEPTH * TAN_HALF_FOV * VIDEO_OVERSCAN
    const backdropWidth = backdropHeight * aspect
    const coveredWidth = aspect >= VIDEO_ASPECT ? backdropWidth : backdropHeight * VIDEO_ASPECT
    Transform.getMutable(videoBackdrop).scale = Vector3.create(coveredWidth, coveredWidth / VIDEO_ASPECT, 1)
  }
}

function startVideo() {
  if (!videoScreen || !videoUrl) return
  fitVideo()
  if (videoBackdrop) VisibilityComponent.getMutable(videoBackdrop).visible = true
  VideoPlayer.getMutable(videoScreen).playing = true
}

function finishVideo() {
  videoDone = true
  videoShowing = false
  if (!videoScreen) return
  VideoPlayer.getMutable(videoScreen).playing = false
  VisibilityComponent.getMutable(videoScreen).visible = false
}

function tickVideo(dt: number) {
  if (!videoScreen || videoDone || phase !== 'covered') return
  videoWaited += Math.max(0, dt)
  fitVideo()
  if (videoState === VideoState.VS_PLAYING) {
    videoShowing = true
    videoPlayed += Math.max(0, dt)
  }
  const holding = videoShowing && (videoState === VideoState.VS_BUFFERING || videoState === VideoState.VS_SEEKING)
  VisibilityComponent.getMutable(videoScreen).visible = videoState === VideoState.VS_PLAYING || holding
  if (videoPlayed >= videoSeconds || (!videoShowing && videoWaited >= VIDEO_LOAD_TIMEOUT) || videoWaited >= videoSeconds + 15) finishVideo()
}

function updateSceneTransition(dt: number) {
  if (phase === 'idle') return
  tickVideo(dt)
  elapsed += Math.max(0, dt)
  if (phase === 'covering') {
    if (elapsed < COVER_SECONDS) return
    phase = 'covered'
    elapsed = 0
    startVideo()
    return
  }
  if (phase === 'covered') {
    if (taskDone) taskDoneFor += Math.max(0, dt)
    if (!taskStarted && elapsed >= COVERED_BEFORE_LOAD) {
      taskStarted = true
      const action = task
      executeTask(async () => {
        try {
          await action?.()
        } catch (error) {
          console.error('Scene transition failed', error)
        } finally {
          taskDone = true
          taskDoneFor = 0
        }
      })
    }
    if (!taskDone || taskDoneFor < SETTLE_SECONDS || elapsed < minimumCovered || !videoDone) return
    if (chapter) {
      phase = 'chapter'
      elapsed = 0
      return
    }
    phase = 'revealing'
    elapsed = 0
    return
  }
  if (phase === 'chapter') {
    if (elapsed < (chapter?.seconds ?? 5)) return
    phase = 'revealing'
    elapsed = 0
    return
  }
  if (elapsed < REVEAL_SECONDS) return
  phase = 'idle'
  caption = ''
  task = undefined
  minimumCovered = 0
  chapter = undefined
  videoUrl = ''
  finishVideo()
  if (videoBackdrop) VisibilityComponent.getMutable(videoBackdrop).visible = false
  const input = InputModifier.getOrNull(engine.PlayerEntity)
  if (input?.mode?.$case === 'standard' && input.mode.standard.disableAll) {
    InputModifier.deleteFrom(engine.PlayerEntity)
  }
}

function opacity(): number {
  if (phase === 'covering') return Math.min(1, elapsed / COVER_SECONDS)
  if (phase === 'covered') return 1
  if (phase === 'chapter') return 1
  if (phase === 'revealing') return Math.max(0, 1 - elapsed / REVEAL_SECONDS)
  return 0
}

export function SceneTransitionUi() {
  const { canvas } = uiViewport()
  const alpha = opacity()
  // The camera-attached black plane sits behind the film, so its authored fade ends on black without a world-frame leak.
  const film = phase === 'covered' && videoUrl.length > 0 && !videoDone
  const filmShade = film ? 0 : alpha
  return <UiEntity
    uiTransform={{
      ...wholeCanvas(),
      justifyContent: 'center', alignItems: 'center', flexDirection: 'column',
      pointerFilter: 'block'
    }}
    uiBackground={{ color: Color4.create(0.005, 0.008, 0.014, filmShade) }}
  >
    {alpha > 0.7 && !videoUrl && phase !== 'chapter' && <Label value={caption} color={Color4.create(0.94, 0.86, 0.62, alpha)}
      font="serif" fontSize={32} textAlign="middle-center" textWrap="nowrap"
      uiTransform={{ width: Math.min(720, canvas.width * 0.8), height: 48, pointerFilter: 'none' }} />}
    {phase === 'chapter' && chapter && <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}>
      <Label value={chapter.eyebrow} color={Color4.create(0.54, 0.9, 0.62, 1)}
        font="serif" fontSize={18} textAlign="middle-center" textWrap="nowrap"
        uiTransform={{ width: Math.min(900, canvas.width * 0.84), height: 32, margin: { bottom: 8 }, pointerFilter: 'none' }} />
      <Label value={chapter.title} color={Color4.create(0.94, 0.86, 0.62, 1)}
        font="serif" fontSize={48} textAlign="middle-center" textWrap="nowrap"
        uiTransform={{ width: Math.min(1000, canvas.width * 0.9), height: 66, margin: { bottom: 20 }, pointerFilter: 'none' }} />
      {chapter.lines.map((line, i) => <Label key={`chapter-line-${i}`} value={line}
        color={i % 2 === 0 ? Color4.create(0.66, 0.7, 0.72, 1) : Color4.create(0.9, 0.9, 0.84, 1)}
        font="serif" fontSize={18} textAlign="middle-center" textWrap="nowrap"
        uiTransform={{ width: Math.min(960, canvas.width * 0.86), height: 28, pointerFilter: 'none' }} />)}
    </UiEntity>}
  </UiEntity>
}
