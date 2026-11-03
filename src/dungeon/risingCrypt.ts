// Event-only encounters. Reuse the Crypt's rooms and gates without changing its normal dungeon.
import { CRYPT_STAGES } from './crypt'
import { Stage, WaveUnit } from './stages'

export function risingCryptStages(crowd: number): Stage[] {
  const count = Math.min(10, 6 + Math.floor(Math.max(0, crowd) / 5))
  const mixes: WaveUnit[][] = [
    ['striker', 'scout', 'archer', 'striker', 'archer', 'guard'],
    ['guard', 'archer', 'scout', 'archer', 'striker', 'scout'],
    ['shaman', 'striker', 'archer', 'guard', 'archer', 'scout'],
    ['guard', 'guard', 'archer', 'striker', 'archer', 'shaman'],
    ['striker', 'archer', 'guard', 'scout', 'archer', 'guard']
  ]
  const wave = (i: number): WaveUnit[] => Array.from({ length: i % 3 === 1 ? Math.max(4, count - 3) : count }, (_, n) => mixes[i % mixes.length][n % 6])
  return CRYPT_STAGES.map((room, i): Stage => {
    if (i === 0) return { ...room, waves: Array.from({ length: 4 }, (_, n) => wave(n)) }
    const chapter = i
    const name = ['The Demon', 'The Gargoyle', 'Morvane the Lich', 'The Gravekeeper'][i - 1]
    return {
      ...room, kind: 'warden', name: room.name.replace("The Lich's Vault", 'The Final Vault') + ' / ' + name,
      risingChapter: chapter, risingHealthShare: [0.55, 0.65, 0.75, 1.2][i - 1],
      bossAt: [room.rect.x + (room.rect.w - 1) / 2, room.rect.y + (room.rect.h - 1) / 2],
      waves: [...Array.from({ length: i === 4 ? 6 : 5 }, (_, n) => wave(n + i)), ['boss'],
        ...(i >= 3 ? [['totem', 'totem'] as WaveUnit[]] : [])],
      spots: i >= 3 ? Array.from({ length: i === 4 ? 8 : 7 }, (_, wi) =>
        wi === (i === 4 ? 7 : 6) ? [
          [room.rect.x + 0.75, room.rect.y + (room.rect.h - 1) / 2] as [number, number],
          [room.rect.x + room.rect.w - 1.75, room.rect.y + (room.rect.h - 1) / 2] as [number, number]
        ] : []) : undefined
    }
  })
}
