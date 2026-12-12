import type { Dataset, Site, Test } from './model'
import { sitesForScope, type Scope } from './scope'
import { binStart, summarise } from './metrics'

export const rolloutDate = '2024-12-01'
const beforeStart = '2023-12-01'
const afterEnd = '2025-12-01'

function shift(date: string, days: number) {
  const result = new Date(date + 'T00:00:00Z')
  result.setUTCDate(result.getUTCDate() + days)
  return result.toISOString().slice(0, 10)
}

export function monday(date: string) {
  return binStart(date, 'week')
}

export interface CohortSummary {
  positives: number
  sameDay: number
  known: number
  delay: number | null
  links: number
  rate: number | null
}

export function positiveSummary(tests: Test[]): CohortSummary {
  const summary = summarise(tests)
  return {
    positives: summary.firstPositive, sameDay: summary.sameDay, known: summary.treatedKnown,
    delay: summary.medianDays,
    links: tests.reduce((sum, t) => sum + (t.first === 'positive' ? t.links : 0), 0),
    rate: summary.firstPositive ? summary.sameDay / summary.firstPositive : null,
  }
}

function compareRates(rolloutBefore: number | null, rolloutAfter: number | null, controlBefore: number | null, controlAfter: number | null) {
  if (rolloutBefore === null || rolloutAfter === null || controlBefore === null || controlAfter === null) return null
  return 100 * ((rolloutAfter - rolloutBefore) - (controlAfter - controlBefore))
}

function averageRate(months: CohortSummary[]) {
  if (months.some(m => m.rate === null)) return null
  return months.reduce((sum, month) => sum + (month.rate ?? 0), 0) / months.length
}

export function impactComparison(data: Dataset) {
  const months: string[] = []
  for (let i = 0; i < 24; i++) {
    months.push(new Date(Date.UTC(2023, 11 + i, 1)).toISOString().slice(0, 7))
  }
  function cohort(sites: Site[]) {
    const ids = new Set(sites.map(s => s.id))
    const tests = data.tests.filter(t => ids.has(t.site) && t.date >= beforeStart && t.date < afterEnd)
    const monthly = months.map(month => positiveSummary(tests.filter(t => t.date.startsWith(month))))
    return {
      count: ids.size, monthly,
      before: positiveSummary(tests.filter(t => t.date < rolloutDate)),
      after: positiveSummary(tests.filter(t => t.date >= rolloutDate)),
    }
  }
  const rollout = cohort(data.sites.filter(s => s.rollout === rolloutDate))
  const control = cohort(data.sites.filter(s => s.rollout === null))
  const complete = data.start <= beforeStart && data.end >= shift(afterEnd, -1)
  const difference = complete ? compareRates(rollout.before.rate, rollout.after.rate, control.before.rate, control.after.rate) : null
  const weighted = complete ? compareRates(
    averageRate(rollout.monthly.slice(0, 12)), averageRate(rollout.monthly.slice(12)),
    averageRate(control.monthly.slice(0, 12)), averageRate(control.monthly.slice(12)),
  ) : null
  return { rollout, control, months, complete, difference, weighted }
}

export interface ExceptionTotals {
  tests: number
  runs: number
  invalid: number
  indeterminate: number
  aborted: number
  deviations: number
}

function blankTotals(): ExceptionTotals {
  return { tests: 0, runs: 0, invalid: 0, indeterminate: 0, aborted: 0, deviations: 0 }
}

function accumulate(totals: ExceptionTotals, t: Test) {
  totals.tests++
  totals.runs += t.runs
  totals.invalid += t.invalid
  totals.indeterminate += t.indeterminate
  totals.aborted += t.aborted
  totals.deviations += Number(t.deviation)
}

export function exceptionTotals(tests: Test[]) {
  const totals = blankTotals()
  for (const test of tests) accumulate(totals, test)
  return totals
}

export interface WeeklyRule { minimum: number; percent: number }
export type FlagType = 'Reporting gap' | 'PoCT run exceptions' | 'Collection deviations'
export interface WeekFlag {
  site: Site
  week: string
  start: string
  end: string
  kind: FlagType
  observed: number
  denominator: number
  expected: number
  active: number
  history: number
}

export function weeksToCheck(data: Dataset, scope: Scope, rule: WeeklyRule,
  coverageEnd: 'lastVisit' | 'periodEnd' = 'lastVisit'): WeekFlag[] {
  const start = scope.from && scope.from > data.start ? scope.from : data.start
  const end = scope.to && scope.to < data.end ? scope.to : data.end
  const sites = sitesForScope(data.sites, scope)
  const siteWeeks = new Map(sites.map(site => [site.id, new Map<string, ExceptionTotals>()]))
  const span = new Map<string, { from: string; to: string }>()
  for (const test of data.tests) {
    const weeks = siteWeeks.get(test.site)
    if (!weeks || test.visitDate > end || test.date > end) continue
    const t = test.visitDate
    const coverage = span.get(test.site) ?? { from: t, to: t }
    if (coverage.from > t) coverage.from = t
    if (coverage.to < t) coverage.to = t
    span.set(test.site, coverage)
    if (scope.method !== 'all' && test.method !== scope.method) continue
    const key = monday(t)
    const bucket = weeks.get(key) ?? blankTotals()
    accumulate(bucket, test)
    weeks.set(key, bucket)
  }
  const result: WeekFlag[] = []
  const startMonday = monday(start)
  const firstWeek = startMonday < start ? shift(startMonday, 7) : startMonday
  for (const site of sites) {
    const weeks = siteWeeks.get(site.id)!
    const coverage = span.get(site.id)
    if (!coverage) continue
    for (let week = firstWeek; week <= end; week = shift(week, 7)) {
      const last = shift(week, 6)
      // A reporting check at the period boundary cannot require a later visit
      // to confirm that a clinic was still reporting.
      if (week < coverage.from || last > end || (coverageEnd === 'lastVisit' && last > coverage.to)) continue
      const counts = weeks.get(week) ?? blankTotals()
      const base = { site, week, start: week, end: last, history: 0, active: 0 }
      const flag = (kind: FlagType, observed: number, denominator: number) => {
        if (denominator >= rule.minimum && observed > 0 && observed * 100 >= denominator * rule.percent) {
          result.push({ ...base, kind, observed, denominator, expected: rule.percent })
        }
      }
      flag('PoCT run exceptions', counts.invalid + counts.indeterminate + counts.aborted, counts.runs)
      flag('Collection deviations', counts.deviations, counts.tests)

      // Empty-method weeks after rollout can simply reflect a switch of test method.
      const gapStart = shift(week, -7)
      const historyStart = shift(week, -63)
      if (scope.method !== 'all' || counts.tests || weeks.get(gapStart)?.tests || gapStart < start || historyStart < coverage.from || historyStart < data.start) continue
      let history = 0, active = 0
      for (let back = 2; back <= 9; back++) {
        const count = weeks.get(shift(week, -7 * back))?.tests ?? 0
        history += count
        if (count) active++
      }
      if (history >= 8 && active >= 4) {
        result.push({ ...base, start: gapStart, kind: 'Reporting gap', observed: 0, denominator: 0, expected: history / 8, active, history })
      }
    }
  }
  return result.sort((a, b) => b.week.localeCompare(a.week) || a.site.id.localeCompare(b.site.id))
}

// Keep the latest qualifying pair from each continuous run of silent weeks.
// Silver's raw windows remain available for auditing the threshold calculation.
export function distinctChecks(windows: WeekFlag[]) {
  const newer = new Map<string, string>()
  return windows.filter(flag => {
    if (flag.kind !== 'Reporting gap') return true
    const nextStart = newer.get(flag.site.id)
    newer.set(flag.site.id, flag.start)
    return !nextStart || shift(flag.end, 1) < nextStart
  })
}
