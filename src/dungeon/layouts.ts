import { PVP_MAP_SEED } from '../shared/pvpMap'
// Which styles are drawn by hand rather than generated. Shared by the client
// (loadDungeon) and the server (createRunSim), so both build the same rooms.

import { DungeonStyle, StyleId } from './config'
import { Dungeon } from './generator'
import { gauntletDungeon, STAGES } from './gauntlet'
import { hubDungeon } from './hub'
import { passDungeon, PASS_STAGES } from './pass'
import { pitDungeon } from './pit'
import { bogDungeon, BOG_STAGES } from './bogmaw'
import { cryptDungeon, CRYPT_STAGES } from './crypt'
import { barrowYardDungeon, YARD_STAGES } from './barrowYard'
import { isleDungeon, ISLE_OPEN_FOR_TESTING, ISLE_STAGES } from './isle'
import { coastDungeon, COAST_OPEN_FOR_TESTING, COAST_STAGES, COAST_UNGATED_FOR_TESTING } from './coast'
import { Stage } from './stages'

/** The authored layout for a style, or undefined when the style is generated from a seed. */
export function authoredLayout(style: DungeonStyle, seed?: number): Dungeon | undefined {
  if (style.id === 'hall') return hubDungeon(style.torchEvery)
  if (style.id === 'pit') return pitDungeon(style.torchEvery, seed === PVP_MAP_SEED)
  if (style.id === 'gauntlet') return gauntletDungeon(style.torchEvery)
  if (style.id === 'pass') return passDungeon(style.torchEvery)
  if (style.id === 'bog') return bogDungeon(style.torchEvery)
  if (style.id === 'crypt') return cryptDungeon(style.torchEvery)
  if (style.id === 'yard') return barrowYardDungeon(style.torchEvery)
  if (style.id === 'isle') return isleDungeon(style.torchEvery)
  if (style.id === 'coast') return coastDungeon(style.torchEvery)
  return undefined
}

/** The staged fights of a hand-drawn dungeon (waves, gates), or undefined when its enemies spawn by room. */
export function stagesFor(style: StyleId): readonly Stage[] | undefined {
  if (style === 'gauntlet') return STAGES
  if (style === 'pass') return PASS_STAGES
  if (style === 'bog') return BOG_STAGES
  if (style === 'crypt') return CRYPT_STAGES
  if (style === 'yard') return YARD_STAGES
  if (style === 'isle') return ISLE_OPEN_FOR_TESTING ? [] : ISLE_STAGES
  if (style === 'coast') {
    if (COAST_OPEN_FOR_TESTING) return []
    return COAST_UNGATED_FOR_TESTING ? COAST_STAGES.map((stage) => ({ ...stage, gate: undefined, gates: undefined })) : COAST_STAGES
  }
  return undefined
}

/** The Crypt's kit, whichever map it is built into: the Crypt itself or the Barrow Yard. */
export function isCryptKit(style: StyleId): boolean {
  return style === 'crypt' || style === 'yard'
}
