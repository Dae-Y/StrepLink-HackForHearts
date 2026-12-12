import { describe, expect, it } from 'vitest'
import story from './storyData.json'
import { reachTarget, type Pair } from './play'

const regions = (story as unknown as { prophylaxis: { metTarget2025: number; patients2025: number; regions: { pairs: Pair[] }[] } }).prophylaxis

describe('injection slider', () => {
  it('with no extra injections it matches the dashboard\'s own 80% target count', () => {
    const all = regions.regions.flatMap(r => r.pairs)
    const r = reachTarget(all, 0)
    expect(r.people).toBe(regions.patients2025)
    expect(r.met).toBe(regions.metTarget2025)
  })
  it('more injections never lower the share, and the share caps at everyone', () => {
    const all = regions.regions.flatMap(r => r.pairs)
    let last = -1
    for (let k = 0; k <= 12; k++) { const s = reachTarget(all, k).share; expect(s).toBeGreaterThanOrEqual(last); last = s }
    expect(reachTarget(all, 99).share).toBeCloseTo(1, 5)
  })
})
