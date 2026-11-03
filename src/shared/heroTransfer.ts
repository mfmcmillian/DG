// Slices stay below the transport budget even with non-ASCII text.
export const HERO_PART_SIZE = 2000
const MAX_PARTS = 512
export type HeroPart = { id: string; transfer: number; index: number; count: number; data: string }
export function splitHeroReply(id: string, transfer: number, json: string): HeroPart[] {
  const slices: string[] = []
  for (let start = 0; start < json.length;) {
    let end = Math.min(start + HERO_PART_SIZE, json.length)
    // Do not split a UTF-16 surrogate pair across independently encoded packets.
    const tail = json.charCodeAt(end - 1)
    if (end < json.length && tail >= 0xd800 && tail <= 0xdbff) end--
    slices.push(json.slice(start, end))
    start = end
  }
  if (slices.length < 1 || slices.length > MAX_PARTS) throw Error('Champion reply exceeds transfer limit')
  return slices.map((data, index) => ({ id, transfer, index, count: slices.length, data }))
}
export function createHeroReplyReceiver() {
  let active: { id: string; transfer: number; count: number; parts: Map<number, string>; started: number } | undefined
  return (part: HeroPart, now: number): string | undefined => {
    if (!Number.isInteger(part.count) || part.count < 1 || part.count > MAX_PARTS ||
      !Number.isInteger(part.index) || part.index < 0 || part.index >= part.count || part.data.length > HERO_PART_SIZE) return
    if (active && now - active.started > 30000) active = undefined
    if (active && active.id === part.id && part.transfer < active.transfer) return
    if (!active || active.id !== part.id || active.transfer !== part.transfer) {
      active = { id: part.id, transfer: part.transfer, count: part.count, parts: new Map(), started: now }
    }
    if (active.count !== part.count) return
    active.parts.set(part.index, part.data)
    if (active.parts.size !== active.count) return
    const json = Array.from({ length: active.count }, (_, i) => active!.parts.get(i)!).join('')
    active = undefined
    return json
  }
}
