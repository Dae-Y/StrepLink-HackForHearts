import { describe, expect, it } from 'vitest'
import type { Dataset, Site, Test } from './model'
import { fullScope } from './scope'
import { exceptionTotals, impactComparison, monday, positiveSummary, weeksToCheck } from './silver'

const site: Site = { id: 'A', name: 'Alpha', regionId: 'R', regionName: 'Trial region', rollout: '2024-12-01', population: 500 }
const test = (date: string, patch: Partial<Test> = {}): Test => ({
  date, visitDate: date, site: 'A', method: 'PoCT', first: 'positive', repeat: null, culture: null,
  sent: false, hours: 1, treatment: 'yes', days: 0, deviation: false, runs: 1,
  invalid: 0, indeterminate: 0, aborted: 0, links: 0,
  referral: 'unknown', completion: 'unknown', hasOutcomeComment: false, ...patch,
})
const dataset = (tests: Test[], sites: Site[] = [site]): Dataset => ({
  sites, tests, start: '2023-01-01', end: '2025-12-15', fingerprint: 'test',
})
const rule = { minimum: 10, percent: 10 }

describe('December cohort', () => {
  it('compares only rollout and never-rollout sites across half-open calendar periods', () => {
    const sites = [site, { ...site, id: 'B', rollout: null }, { ...site, id: 'C', rollout: '2024-11-01' }]
    const rows = [
      test('2023-11-30'), test('2023-12-01', { days: 4 }), test('2024-11-30'), test('2024-12-01'),
      test('2025-11-30'), test('2025-12-01', { days: 4 }), test('2024-12-01', { site: 'C' }),
      test('2023-12-01', { site: 'B' }), test('2024-12-01', { site: 'B' }),
    ]
    const result = impactComparison(dataset(rows, sites))
    expect(result.rollout.count).toBe(1)
    expect(result.control.count).toBe(1)
    expect(result.rollout.before).toMatchObject({ positives: 2, sameDay: 1 })
    expect(result.rollout.after).toMatchObject({ positives: 2, sameDay: 2 })
    expect(result.difference).toBe(50)
    expect(result.months).toHaveLength(24)
    expect(result.weighted).toBeNull()
  })

  it('requires complete pre and post periods and nonempty denominators for comparisons', () => {
    const empty = impactComparison(dataset([]))
    expect(empty.difference).toBeNull()
    expect(empty.rollout.after.delay).toBeNull()
    expect(impactComparison({ ...dataset([]), end: '2025-11-29' }).complete).toBe(false)
  })

  it('weights each month equally only when all four series cover the same twelve months', () => {
    const sites = [site, { ...site, id: 'B', rollout: null }]
    const rows: Test[] = []
    for (let i = 0; i < 24; i++) {
      const month = new Date(Date.UTC(2023, i + 11, 1)).toISOString().slice(0, 10)
      rows.push(test(month), test(month, { site: 'B' }))
    }
    rows.push(test('2024-12-01', { days: 1 }))
    const comparison = impactComparison(dataset(rows, sites))
    expect(comparison.weighted).toBeCloseTo(-100 / 24)
    expect(comparison.difference).toBeCloseTo(-100 / 13)
  })

  it('excludes untreated and unknown delays from the median and counts only first-positive links', () => {
    const rows = [
      test('2024-12-01', { days: null, links: 1 }),
      test('2024-12-01', { days: 0, treatment: 'no' }),
      test('2024-12-01', { days: 0, treatment: 'missing' }),
      test('2024-12-01', { days: 2, links: 1 }),
      test('2024-12-01', { first: 'invalid', repeat: 'positive', links: 1 }),
    ]
    expect(positiveSummary(rows)).toMatchObject({ positives: 4, known: 1, delay: 2, sameDay: 0, links: 2 })
  })
})

describe('weekly reporting checks', () => {
  const eightWeeks = Array.from({ length: 8 }, (_, n) => test(new Date(Date.UTC(2024, 0, 1 + n * 7)).toISOString().slice(0, 10)))
  const gapData = dataset([...eightWeeks, test('2024-03-11')])

  it('uses local Monday bins and counts repeats once as a test but twice as runs', () => {
    expect(monday('2023-01-01')).toBe('2022-12-26')
    expect(monday('2024-01-01')).toBe('2024-01-01')
    const counts = exceptionTotals([test('2024-01-01', { runs: 2, invalid: 1, aborted: 1, deviation: true })])
    expect(counts).toMatchObject({ tests: 1, runs: 2, invalid: 1, aborted: 1, deviations: 1 })
  })

  it('checks two silent weeks against the eight complete weeks immediately before both', () => {
    const result = weeksToCheck(gapData, fullScope(gapData), rule)
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ kind: 'Reporting gap', start: '2024-02-26', week: '2024-03-04', end: '2024-03-10', history: 8, active: 8, expected: 1 })
  })

  it('excludes incomplete periods, limited history and method-restricted reporting gaps', () => {
    const scope = fullScope(gapData)
    expect(weeksToCheck(gapData, { ...scope, to: '2024-03-09' }, rule)).toEqual([])
    expect(weeksToCheck(gapData, { ...scope, from: '2024-02-27' }, rule)).toEqual([])
    expect(weeksToCheck(gapData, { ...scope, method: 'PoCT' }, rule)).toEqual([])
    expect(weeksToCheck(dataset(gapData.tests.slice(1)), scope, rule)).toEqual([])
    expect(weeksToCheck(dataset(eightWeeks), scope, rule)).toEqual([])
  })

  it('keeps run and test denominators separate, respects minimum volume and site filters', () => {
    const first = test('2024-02-01', { runs: 2, invalid: 1, deviation: true })
    const others = Array.from({length: 8}, () => test('2024-02-01'))
    const data = dataset([...others, first, test('2024-01-01'), test('2024-03-01')])
    const scope = fullScope(data)
    const check = weeksToCheck(data, scope, rule)
    expect(check).toHaveLength(1)
    expect(check[0]).toMatchObject({ kind: 'PoCT run exceptions', observed: 1, denominator: 10 })
    const lessVolume = weeksToCheck(data, scope, { ...rule, minimum: 9 })
    expect(lessVolume.map(r => r.kind)).toContain('Collection deviations')
    expect(weeksToCheck(data, { ...scope, site: 'B' }, rule)).toHaveLength(0)
    expect(weeksToCheck(data, scope, { ...rule, percent: 20 })).toHaveLength(0)
  })
})
