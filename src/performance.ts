import { engine, Transform } from '@dcl/sdk/ecs'

const counters: Record<string, number> = {}
const gauges: Record<string, number> = {}
const peaks: Record<string, number> = {}
let enabled = false
export function countPerformance(name: string, amount = 1) { if (enabled) counters[name] = (counters[name] ?? 0) + amount }
export function gaugePerformance(name: string, value: number) { if (enabled) gauges[name] = value }
export function peakPerformance(name: string, value: number) { if (enabled) peaks[name] = Math.max(peaks[name] ?? 0, value) }
/** One bounded summary per minute; tick intervals are scene timings, not renderer FPS. */
export function initializePerformance(server: boolean) {
  if (enabled) return
  enabled = true
  let elapsed = 0, ticks = 0, maximum = 0, hitches = 0
  engine.addSystem((dt) => {
    if (!Number.isFinite(dt) || dt <= 0) return
    elapsed += dt; ticks++; maximum = Math.max(maximum, dt)
    if (dt > 0.1) hitches++
    if (elapsed < 60) return
    let entities = 0
    for (const _ of engine.getEntitiesWith(Transform)) entities++
    console.log('[Performance]', JSON.stringify({ side: server ? 'server' : 'client', tickMeanMs: Math.round(elapsed / ticks * 1000), tickMaxMs: Math.round(maximum * 1000), hitches, transformEntities: entities, ...counters, ...gauges, ...peaks }))
    for (const key of Object.keys(counters)) delete counters[key]
    for (const key of Object.keys(peaks)) delete peaks[key]
    elapsed = 0; ticks = 0; maximum = 0; hitches = 0
  })
}

/** Work is bounded to small batches, with a new ECS tick between batches. */
export function runBuildSteps<T>(steps: Generator<void, T, void>): Promise<T> {
  return new Promise((resolve, reject) => {
    const tick = () => {
      const start = Date.now()
      try {
        // A batch is at most 32 entities; stop after four ms or four batches.
        for (let batches = 0; batches < 4; batches++) {
          const next = steps.next()
          if (next.done) { engine.removeSystem(tick); resolve(next.value); return }
          if (Date.now() - start >= 4) break
        }
      } catch (error) { engine.removeSystem(tick); reject(error) }
      finally { peakPerformance('buildBatchMaxMs', Date.now() - start) }
    }
    engine.addSystem(tick)
  })
}
