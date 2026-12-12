import type { Test } from './model'
import type { PositivityMode } from './scope'

export type Interval = 'week' | 'month'
export const methods = ['PoCT', 'Laboratory culture'] as const
export type Method = typeof methods[number]

export function isValidResult(value: Test['first']) {
  return value === 'positive' || value === 'negative'
}

export function median(values: number[]): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  if (sorted.length % 2) return sorted[middle]
  const lower = sorted[middle - 1]
  const upper = sorted[middle]
  // Source hours are in tenths. Average integer tenths to keep 0.6 and 0.7
  // at their exact decimal midpoint before display rounding.
  const lowTenths = lower * 10
  const highTenths = upper * 10
  if (Number.isInteger(lowTenths) && Number.isInteger(highTenths) && Number.isSafeInteger(lowTenths + highTenths)) {
    return (lowTenths + highTenths) / 20
  }
  return lower / 2 + upper / 2
}

export function percentage(numerator: number, denominator: number): number | null {
  return denominator > 0 ? 100 * numerator / denominator : null
}

export function summarise(tests: Test[], mode: PositivityMode = 'all') {
  let firstPositive = 0
  let firstUnresolved = 0
  let positiveNumerator = 0
  let positiveDenominator = 0
  let sameDay = 0
  let untreated = 0
  let missingRecords = 0
  let unknownTime = 0
  const delays: number[] = []
  const turnarounds: number[] = []
  for (const test of tests) {
    // Only the PoCT denominator may change. Lab-only cultures always use their first result.
    const rule = test.method === 'PoCT' ? mode : 'all'
    const result = rule === 'final' ? test.repeat ?? test.first : test.first
    if (rule === 'all' || isValidResult(result)) positiveDenominator++
    if (result === 'positive') positiveNumerator++
    if (!isValidResult(test.first)) firstUnresolved++
    if (test.hours !== null && test.hours >= 0) turnarounds.push(test.hours)
    if (test.first !== 'positive') continue
    firstPositive++
    if (test.treatment === 'no') untreated++
    else if (test.treatment === 'missing') missingRecords++
    else if (test.days === null || test.days < 0) unknownTime++
    else {
      delays.push(test.days)
      if (test.days === 0) sameDay++
    }
  }
  return {
    total: tests.length, firstPositive, firstUnresolved, positiveNumerator, positiveDenominator,
    sameDay, untreated, missingRecords, unknownTime, treatedKnown: delays.length,
    medianDays: median(delays), turnaroundKnown: turnarounds.length, medianHours: median(turnarounds),
  }
}
export type Summary = ReturnType<typeof summarise>

// Midnights here represent civil dates. UTC methods keep the calendar arithmetic
// independent of the viewer's timezone and never convert an analyser timestamp.
function civil(date: string) { return new Date(date + 'T00:00:00Z') }
function day(date: Date) { return date.toISOString().slice(0, 10) }

export function binStart(value: string, interval: Interval) {
  const d = civil(value)
  if (interval === 'month') d.setUTCDate(1)
  else d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7)
  return day(d)
}
function nextPeriod(value: string, interval: Interval) {
  const d = civil(value)
  if (interval === 'month') d.setUTCMonth(d.getUTCMonth() + 1)
  else d.setUTCDate(d.getUTCDate() + 7)
  return day(d)
}
export type ChartBin = {
  start: string; from: string; to: string; partial: boolean
  summary: Summary
  values: Record<Method, Summary>
}

export function periodRanges(from: string, to: string, interval: Interval) {
  const ranges: Pick<ChartBin, 'start' | 'from' | 'to' | 'partial'>[] = []
  if (!from || !to || from > to) return ranges
  for (let start = binStart(from, interval); start <= to; start = nextPeriod(start, interval)) {
    const next = civil(nextPeriod(start, interval))
    next.setUTCDate(next.getUTCDate() - 1)
    const end = day(next)
    ranges.push({ start, from: start < from ? from : start, to: end > to ? to : end, partial: start < from || end > to })
  }
  return ranges
}

export function clinicalBins(tests: Test[], from: string, to: string, interval: Interval, mode: PositivityMode): ChartBin[] {
  const result: ChartBin[] = []
  if (!from || !to || from > to) return result
  const groups = new Map<string, Record<Method, Test[]>>()
  for (const test of tests) {
    if (test.date < from || test.date > to) continue
    const period = binStart(test.date, interval)
    const group = groups.get(period) ?? { PoCT: [], 'Laboratory culture': [] }
    group[test.method].push(test)
    groups.set(period, group)
  }
  for (const range of periodRanges(from, to, interval)) {
    const group = groups.get(range.start) ?? { PoCT: [], 'Laboratory culture': [] }
    result.push({
      ...range,
      // Pool the observations before calculating a median or rate across methods.
      summary: summarise([...group.PoCT, ...group['Laboratory culture']]),
      values: { PoCT: summarise(group.PoCT, mode), 'Laboratory culture': summarise(group['Laboratory culture']) },
    })
  }
  return result
}

const numeric = new Intl.NumberFormat('en-AU', { maximumFractionDigits: 1 })
const oneDecimal = new Intl.NumberFormat('en-AU', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const dateText = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
export const numberText = (value: number | null) => value === null ? 'No data' : numeric.format(value)
export function percentText(n: number, d: number) {
  const rate = percentage(n, d)
  if (rate === null) return 'No data'
  return (Number.isInteger(rate) ? numeric : oneDecimal).format(rate) + '%'
}
export const formatDate = (value: string) => dateText.format(civil(value))
