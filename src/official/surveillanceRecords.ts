import { clinicBriefing } from './briefing'
import { reconcile, type EvidenceCounts } from './evidence'
import { followUpDraft, followUpWarnings, reconcileFollowUp } from './followUpRecords'
import { binStart, clinicalBins, numberText as n, percentText, summarise, type ChartBin } from './metrics'
import type { Dataset, Test } from './model'
import { dateRangeLabel, inScope, regionsFor, scopeLabel, sitesForScope, type Scope } from './scope'
import { distinctChecks, exceptionTotals, weeksToCheck, type WeekFlag } from './silver'

function gapWindows(data: Dataset, scope: Scope) {
  return scope.method === 'all'
    ? weeksToCheck(data, scope, { minimum: 10, percent: 10 }, 'periodEnd').filter(flag => flag.kind === 'Reporting gap')
    : []
}

// The map and list share a jurisdiction-wide comparison, even on a site drill-down.
export function regionalActivity(data: Dataset, scope: Scope) {
  const context = { ...scope, region: '', site: '' }
  const bySite = new Map(data.sites.map(site => [site.id, site.regionId]))
  const counts = new Map<string, number>()
  for (const test of inScope(data, context)) {
    const region = bySite.get(test.site)!
    counts.set(region, (counts.get(region) ?? 0) + 1)
  }
  const checks = new Set(gapWindows(data, context).map(flag => flag.site.regionId))
  return regionsFor(data.sites, scope.jurisdiction).map(({ regionId, regionName, jurisdiction }) => ({
    id: regionId, name: regionName, jurisdiction, tests: counts.get(regionId) ?? 0,
    sites: sitesForScope(data.sites, { region: regionId }).length, check: checks.has(regionId),
  }))
}

export function surveillanceSnapshot(data: Dataset, scope: Scope, tests: Test[], quality: EvidenceCounts = reconcile(tests)) {
  const totals = summarise(tests)
  const months = clinicalBins(tests, scope.from, scope.to, 'month', 'all')
  const followUp = reconcileFollowUp(tests)
  const exceptions = exceptionTotals(tests)
  const gaps = gapWindows(data, scope)
  const events = distinctChecks(gaps)
  return {
    totals, months, followUp, exceptions, quality, gaps, events, method: scope.method,
    evidenceFor: (gap: WeekFlag) => gapEvidence(data, gap, scope.to),
    selection: scopeLabel(data, scope),
    briefing: clinicBriefing(totals, months),
    warnings: followUpWarnings(followUp, scope),
    gapSites: new Set(gaps.map(flag => flag.site.id)).size,
  }
}
export type Snapshot = ReturnType<typeof surveillanceSnapshot>

export function gapKey(flag: WeekFlag) {
  return flag.site.id + '/' + flag.start
}

// Silver groups on the clinic visit date. The rest of the dashboard uses collection date.
export function gapWeeks(data: Dataset, gap: WeekFlag, cutoff = gap.end) {
  const start = new Date(gap.start + 'T00:00:00Z')
  const weeks = Array.from({ length: 10 }, (_, i) => {
    const date = new Date(start)
    date.setUTCDate(date.getUTCDate() + (i - 8) * 7)
    return { from: date.toISOString().slice(0, 10), count: 0, baseline: i < 8 }
  })
  const index = new Map(weeks.map(week => [week.from, week]))
  for (const test of data.tests) {
    if (test.site !== gap.site.id || test.date > cutoff || test.visitDate < weeks[0].from || test.visitDate > gap.end) continue
    const week = index.get(binStart(test.visitDate, 'week'))
    if (week) week.count++
  }
  return weeks
}

function gapEvidence(data: Dataset, gap: WeekFlag, cutoff: string) {
  const weeks = gapWeeks(data, gap, cutoff)
  const area = gap.site.jurisdiction
  const sites = new Map(sitesForScope(data.sites, { jurisdiction: area }).map(site => [site.id, site.regionId]))
  const tests = data.tests.filter(t => t.date <= cutoff && t.visitDate >= gap.start && t.visitDate <= gap.end && sites.has(t.site))
  const region = tests.filter(t => sites.get(t.site) === gap.site.regionId).length
  const context = `${area || 'All trial sites'} ${n(tests.length)} tests · ${gap.site.regionId} ${n(region)} · ${gap.site.id} ${n(gap.observed)}`
  return { weeks, context, region, jurisdiction: tests.length }
}

function gapSummary(gap: WeekFlag, { weeks, context }: ReturnType<typeof gapEvidence>) {
  return [
    gap.site.name + ' (' + gap.site.regionName + ') · ' + dateRangeLabel(gap.start, gap.end),
    'No tests were recorded across two complete clinic visit weeks.',
    `The preceding eight weeks had ${gap.history} tests across ${gap.active} active weeks, averaging ${gap.expected.toFixed(2)} tests per week.`,
    `Weekly tests (${dateRangeLabel(weeks[0].from, gap.end)}) were ${weeks.map(week => week.count).join(', ')}.`,
    `Check weeks · ${context}.`,
    'Check for changes in service or reporting. The gap cannot establish whether infections changed.',
  ].join(' ')
}

export function latestComparison(bins: ChartBin[]) {
  const [previous, current] = bins.filter(bin => !bin.partial).slice(-2)
  if (!previous || !current) return null
  return { previous, current }
}

export function treatmentSummary(s: Snapshot['totals']) {
  if (!s.firstPositive) return 'No first-positive visits to assess for treatment timing.'
  const sameDay = `Among first-positive visits, same-day treatment was recorded for ${n(s.sameDay)}/${n(s.firstPositive)} (${percentText(s.sameDay, s.firstPositive)}).`
  const delay = s.medianDays === null ? 'No treatment delays were available.'
    : `Median delay was ${n(s.medianDays)} ${s.medianDays === 1 ? 'day' : 'days'} across ${n(s.treatedKnown)} treated ${s.treatedKnown === 1 ? 'visit' : 'visits'} with a known delay.`
  return sameDay + ' ' + delay
}

export function surveillanceDraft(snapshot: Snapshot, selectedGap: string) {
  const { totals: s, followUp, quality: q, exceptions, selection, warnings, briefing, events, gapSites } = snapshot
  const gap = events.find(flag => gapKey(flag) === selectedGap)
  if (selectedGap && !gap) return null
  const shift = followUpDraft(followUp, null, warnings)
  if (!shift && !gap) return null

  const testing = s.total
    ? `First-result positivity was ${n(s.firstPositive)}/${n(s.total)} (${percentText(s.firstPositive, s.total)}) across all tests, including ${n(s.firstUnresolved)} unresolved first ${s.firstUnresolved === 1 ? 'result' : 'results'}.`
    : 'No tests recorded for these collection dates. Positivity and treatment timing are unavailable.'
  const evidence = [
    q.comparable && `${n(q.discordant)}/${n(q.comparable)} comparable final PoCT and culture pairs differed.`,
    q.total && `Final results remained unresolved for ${n(q.total - q.finalValid)}/${n(q.total)} PoCT tests.`,
    s.total && `Collection deviations were recorded for ${n(exceptions.deviations)}/${n(s.total)} tests.`,
  ].filter(Boolean).join(' ')
  const coverage = snapshot.method !== 'all' ? 'Reporting gaps require both test methods and were not assessed.'
    : events.length ? `Reporting checks flagged ${n(events.length)} ${events.length === 1 ? 'gap' : 'gaps'} across ${n(gapSites)} ${gapSites === 1 ? 'community' : 'communities'}. Each continuous gap counts once.`
      : 'No complete two-week windows met the reporting-gap rule.'
  const comparison = snapshot.months.length === 2 ? latestComparison(snapshot.months) : null
  const before = comparison?.previous.summary
  const after = comparison?.current.summary
  const timingChange = before?.firstPositive && after?.firstPositive
    ? `Same-day treatment was ${percentText(before.sameDay, before.firstPositive)} (${before.sameDay}/${before.firstPositive}) then ${percentText(after.sameDay, after.firstPositive)} (${after.sameDay}/${after.firstPositive}).`
    : briefing[2]
  const facts = [
    'StrepLink · Synthetic surveillance briefing · Research use only',
    selection,
    testing,
    comparison && s.total ? [briefing[0], briefing[1], timingChange].join(' ') : '',
    s.total && treatmentSummary(s),
    evidence,
    coverage,
    gap && gapSummary(gap, snapshot.evidenceFor(gap)),
    shift?.facts,
  ].filter(Boolean).join('\n\n')
  const note = [
    gap ? 'Verify the reporting gap with local staff and check the service calendar.'
      : events.length && 'Check the flagged weeks against local reporting records.',
    s.total && 'Check for changes in testing coverage before interpreting the counts.',
    (q.discordant || q.total > q.finalValid) && 'Reconcile flagged results against the source records.',
    shift?.note,
  ].filter(Boolean).join(' ')
  return { facts, note }
}
