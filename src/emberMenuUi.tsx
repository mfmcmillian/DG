/** Shared contemporary Antrom menu skin. Retains existing menu actions. */
import { Color4 } from '@dcl/sdk/math'
import { menuColors } from './menuUi'
export { menuColors, MenuAction, SheetClose, CoinAmount, boldCaption, sheetCloseSize } from './menuUi'
export const emberSheet = { color: menuColors.panel }
export const emberBackdrop = { color: Color4.create(.01,.015,.025,.72) }
