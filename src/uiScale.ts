// One screen to lay the UI out for. The SDK scales every pixel value the UI
// gives it (sizes, positions, margins, numeric font sizes) by the contain-fit
// of this virtual screen in the real canvas. The UI root is the whole canvas
// (screenInset 'none'): the mobile explorer already keeps the scene's canvas
// clear of the notch and home bar, and insetting it again left the UI small and
// boxed in. So the layouts think in virtual pixels of a 1600x900 screen and
// never compute a scale of their own: on a 1080p monitor that is x1.2, on a
// phone a smaller, phone-shaped virtual screen (20:9) makes the same layout
// draw larger. What the layouts still need to know is how big the root area is
// in those pixels, and which of its edges the explorer's own HUD (minimap,
// chat, joystick) sits on: that is what uiViewport() answers.

import { engine, UiCanvasInformation } from '@dcl/sdk/ecs'
import { isMobile } from '@dcl/sdk/platform'
import type { UiTransformProps } from '@dcl/sdk/react-ecs'

/** The screen the layouts are drawn for; passed to the renderer as the virtual screen. */
export const VIRTUAL_SCREEN = { width: 1600, height: 900 }
/**
 * The phone's virtual screen: 20:9 like a phone, and smaller than the SDK's
 * 1600x720 default so every button and label draws 25% larger. Not 16:9,
 * or the SDK would swap it back for its default.
 */
export const MOBILE_VIRTUAL_SCREEN = { width: 1280, height: 576 }

/** What the UI renderer is registered with; the whole screen, sized for the platform. */
export function uiRendererOptions(mobile: boolean = isMobile()) {
  const screen = mobile ? MOBILE_VIRTUAL_SCREEN : VIRTUAL_SCREEN
  return { virtualWidth: screen.width, virtualHeight: screen.height, screenInset: 'none' as const }
}

export type UiEdges = { left: number; right: number; top: number; bottom: number }

export type UiViewport = {
  /** The UI root's size in virtual pixels: the whole canvas. */
  width: number
  height: number
  /** The whole canvas in virtual pixels, and where the root starts on it (0,0): for mapping UI onto the 3D view. */
  canvas: { width: number; height: number; originX: number; originY: number }
  /** How far the explorer's own HUD reaches into the root from each edge, in virtual pixels. */
  reserved: UiEdges
  /** A phone is drawing this. */
  mobile: boolean
}

/** The virtual screen in use right now (the SDK's mobile swap included). */
export function virtualScreen(): { width: number; height: number } {
  return isMobile() ? MOBILE_VIRTUAL_SCREEN : VIRTUAL_SCREEN
}

function edge(value: number | undefined, factor: number): number {
  return value !== undefined && Number.isFinite(value) ? Math.max(0, value) / factor : 0
}

export function uiViewport(): UiViewport {
  const canvas = UiCanvasInformation.getOrNull(engine.RootEntity)
  const screen = virtualScreen()
  const canvasWidth = canvas?.width || screen.width
  const canvasHeight = canvas?.height || screen.height
  // The same contain-fit the SDK applies to every pixel value.
  const factor = Math.min(canvasWidth / screen.width, canvasHeight / screen.height) || 1
  // The explorer reports its HUD's reach from the screen's edge, which is where the root starts.
  const hud = canvas?.interactableArea
  const reserved: UiEdges = {
    left: edge(hud?.left, factor), right: edge(hud?.right, factor), top: edge(hud?.top, factor), bottom: edge(hud?.bottom, factor)
  }
  const fullWidth = canvasWidth / factor
  const fullHeight = canvasHeight / factor
  return {
    width: Math.max(1, fullWidth),
    height: Math.max(1, fullHeight),
    canvas: { width: fullWidth, height: fullHeight, originX: 0, originY: 0 },
    reserved,
    mobile: isMobile()
  }
}

export type SheetLayout = {
  scale: number
  width: number
  height: number
  /** Where the sheet's top-left sits on the root. */
  x: number
  y: number
  /** The sheet's content width in the frame's own pixels (`width / scale`, less its side padding): what rows and cards lay out to. */
  inner: number
}

/**
 * Where a fixed-proportion sheet (settings, lobby, Gravewatch…) sits. A monitor
 * fits the whole sheet on screen at its drawn proportions. Mobile uses the
 * reported HUD reservations rather than a desktop-sized chat column. Keep
 * the frame and contents at the same scale: widening only the frame stretches
 * rows and artwork without making controls any more readable.
 */
export function sheetLayout(frame: { width: number; height: number }, margins: UiEdges,
  { maxScale = 1.45, sidePadding = 40 }: { maxScale?: number; sidePadding?: number } = {}): SheetLayout {
  const { width: screenWidth, height: screenHeight, mobile, reserved } = uiViewport()
  const m: UiEdges = mobile ? {
    left: Math.max(12, reserved.left), right: Math.max(12, reserved.right),
    top: Math.max(12, reserved.top), bottom: Math.max(12, reserved.bottom)
  } : margins
  const availableWidth = Math.max(1, screenWidth - m.left - m.right)
  const availableHeight = Math.max(1, screenHeight - m.top - m.bottom)
  const scale = Math.min(availableWidth / frame.width, availableHeight / frame.height, maxScale)
  const width = frame.width * scale
  const height = frame.height * scale
  return {
    scale, width, height,
    x: m.left + (availableWidth - width) / 2,
    y: m.top + (availableHeight - height) / 2,
    inner: width / scale - sidePadding * 2
  }
}

/**
 * A transform for a backdrop that covers the whole canvas. The root is the
 * whole canvas now, so this is the root's own size; kept so a title or a veil
 * stays on a layer of its own, drawn under the content.
 */
export function wholeCanvas(): UiTransformProps {
  const { canvas } = uiViewport()
  return {
    positionType: 'absolute', position: { left: -canvas.originX, top: -canvas.originY },
    width: canvas.width, height: canvas.height, pointerFilter: 'none'
  }
}
