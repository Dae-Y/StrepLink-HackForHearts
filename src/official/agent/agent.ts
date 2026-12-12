// A small multi-agent workflow over the dashboard data. Each agent has one job, a fixed set of tools and a typed output.
// Agents 1-4 call the same functions the dashboard uses. Agent 5 writes the briefing (a template, or Claude through a
// local proxy). Agent 6 checks every number in the text against the findings and waits for a person to approve.
import type { Dataset } from '../model'
import { fullScope, lastTwoCompleteMonths } from '../scope'
import { summarise, percentage } from '../metrics'
import { impactComparison, weeksToCheck, exceptionTotals } from '../silver'
import { reconcile } from '../evidence'
import forecast from '../forecastData.json'
import recall from '../recallData.json'
import { MONTHS, type ForecastData } from '../forecastModel'

const F = forecast as unknown as ForecastData
const R = recall as unknown as { summary: { active: number; highRisk: number; highRiskSevere: number; neverGiven: number; lapsedHigh: number }
  communities: { name: string; lapsedCount: number; neverCount: number }[] }

export type Kind = 'tools' | 'llm' | 'check'
export interface ToolCall { tool: string; args: string; result: string }
export interface AgentStep { id: string; name: string; job: string; kind: Kind; summary: string; calls: ToolCall[]; ms: number }
export interface Facts {
  month: string; previousMonth: string; dataThrough: string
  activity: { tests: number; previousTests: number; positives: number; previousPositives: number; positivityPct: number | null; previousPositivityPct: number | null
    sameDayTreated: number; positiveVisits: number }
  forecast: { nextMonth: string; expectedPositives: number; flagged: { community: string; direction: string; actual: number; expected: number; low: number; high: number }[]; modelError: number; naiveError: number }
  trust: { reportingGaps: { community: string; week: string }[]; exceptionWeeks: number; comparablePairs: number; discordantPairs: number; unresolvedFinal: number; verdict: string }
  impact: { sameDayRolloutBefore: string; sameDayRolloutAfter: string; sameDayControlBefore: string; sameDayControlAfter: string; differencePoints: number | null }
  protection: { peopleOnInjections: number; likelyToMiss: number; lapsed: number; neverGiven: number; topCommunities: { community: string; lapsed: number }[]; seasonIndexNext3: number; seasonMonths: string }
}
export interface Action { priority: number; text: string; why: string; from: string }
export interface Result { steps: AgentStep[]; facts: Facts; actions: Action[] }

const pct1 = (n: number, d: number) => { const p = percentage(n, d); return p === null ? null : Math.round(p * 10) / 10 }
const monthText = (ym: string) => `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][+ym.slice(5) - 1]} ${ym.slice(0, 4)}`
const shiftDays = (d: string, n: number) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const ratio = (a: { positives: number; sameDay: number }) => `${a.sameDay}/${a.positives}`
const timed = <T,>(fn: () => T): [T, number] => { const t = performance.now(); const v = fn(); return [v, Math.max(1, Math.round(performance.now() - t))] }

export function runAgents(data: Dataset): Result {
  const steps: AgentStep[] = []
  const window = lastTwoCompleteMonths(data)
  const month = window ? window.to.slice(0, 7) : data.end.slice(0, 7)
  const previous = window ? window.from.slice(0, 7) : month
  const inMonth = (ym: string) => data.tests.filter(t => t.date.startsWith(ym))

  // 1 Monitor: what happened in the latest complete month, and who is outside the forecast
  const [mon, monMs] = timed(() => {
    const now = summarise(inMonth(month)), before = summarise(inMonth(previous))
    const flagged = F.communities.filter(c => c.flag).map(c => {
      const b = c.backtest[F.meta.lastComplete]
      return { community: c.name, direction: c.flag === 'above' ? 'above' : 'below', actual: c.counts[F.meta.lastComplete], expected: Math.round(b.mu * 10) / 10, low: b.lo95, high: b.hi95 }
    })
    return { now, before, flagged }
  })
  steps.push({ id: 'monitor', name: 'Monitor', job: 'See: what changed this month', kind: 'tools', ms: monMs,
    summary: `${monthText(month)}: ${mon.now.total} tests, ${mon.now.firstPositive} positive. ${mon.flagged.length} ${mon.flagged.length === 1 ? 'community is' : 'communities are'} outside the forecast range.`,
    calls: [
      { tool: 'summarise(tests)', args: month, result: `${mon.now.total} tests, ${mon.now.firstPositive} positive first results, ${mon.now.sameDay} treated the same day` },
      { tool: 'summarise(tests)', args: previous, result: `${mon.before.total} tests, ${mon.before.firstPositive} positive` },
      { tool: 'forecast.flagged()', args: `holdout month ${F.meta.lastComplete}`, result: mon.flagged.map(f => `${f.community} ${f.actual} vs ${f.expected}`).join('; ') || 'none' }] })

  // 2 Auditor: can the numbers be trusted?
  const [aud, audMs] = timed(() => {
    const scope = { ...fullScope(data), from: shiftDays(data.end, -70) }
    const flags = weeksToCheck(data, scope, { minimum: 10, percent: 10 })
    const gaps = flags.filter(f => f.kind === 'Reporting gap').map(f => ({ community: f.site.name, week: f.week }))
    const exceptionWeeks = flags.filter(f => f.kind !== 'Reporting gap').length
    const rec = reconcile(data.tests)
    const totals = exceptionTotals(data.tests)
    return { gaps, exceptionWeeks, rec, totals }
  })
  const verdict = aud.gaps.length ? `check ${aud.gaps.length} reporting ${aud.gaps.length === 1 ? 'gap' : 'gaps'} before relying on those communities` : 'no reporting gaps in the last ten weeks'
  steps.push({ id: 'auditor', name: 'Auditor', job: 'Trust: can these numbers be relied on?', kind: 'tools', ms: audMs,
    summary: `${aud.gaps.length} reporting ${aud.gaps.length === 1 ? 'gap' : 'gaps'} and ${aud.exceptionWeeks} exception weeks in the last ten weeks. PoCT and culture disagree on ${aud.rec.discordant} of ${aud.rec.comparable} pairs.`,
    calls: [
      { tool: 'weeksToCheck(data, last 10 weeks, min 10, 10%)', args: `from ${shiftDays(data.end, -70)}`, result: `${aud.gaps.length} reporting gaps, ${aud.exceptionWeeks} run-exception or deviation weeks` },
      { tool: 'reconcile(tests)', args: 'PoCT vs culture', result: `${aud.rec.comparable} comparable pairs, ${aud.rec.discordant} discordant, ${aud.rec.stillUnresolved} unresolved final results` },
      { tool: 'exceptionTotals(tests)', args: 'all', result: `${aud.totals.invalid} invalid, ${aud.totals.indeterminate} indeterminate, ${aud.totals.aborted} aborted runs` }] })

  // 3 Evaluator: did PoCT rollout help?
  const [imp, impMs] = timed(() => impactComparison(data))
  steps.push({ id: 'evaluator', name: 'Evaluator', job: 'Prove: did point-of-care testing help?', kind: 'tools', ms: impMs,
    summary: imp.difference === null ? 'The data does not cover both comparison periods.' : `Same-day treatment changed by ${imp.difference.toFixed(1)} points more at rollout communities than at comparison communities. This is observational.`,
    calls: [{ tool: 'impactComparison(data)', args: 'rollout 2024-12-01 vs not-yet-rolled-out', result: `rollout ${ratio(imp.rollout.before)} → ${ratio(imp.rollout.after)}; control ${ratio(imp.control.before)} → ${ratio(imp.control.after)}` }] })

  // 4 Planner: protection gap and the season ahead, then ranked actions
  const [plan, planMs] = timed(() => {
    const top = [...R.communities].sort((a, b) => b.lapsedCount - a.lapsedCount).slice(0, 3).map(c => ({ community: c.name, lapsed: c.lapsedCount }))
    const idx = [0, 1, 2].map(k => F.model.seasonalIndex[(F.meta.nextMonth + k) % 12])
    const months = `${MONTHS[F.meta.nextMonth % 12]}–${MONTHS[(F.meta.nextMonth + 2) % 12]}`
    return { top, season: Math.round((idx[0] + idx[1] + idx[2]) / 3 * 100) / 100, months, expected: Math.round(F.communities.reduce((a, c) => a + c.next.mu, 0)) }
  })
  steps.push({ id: 'planner', name: 'Planner', job: 'Act: who and what to prioritise', kind: 'tools', ms: planMs,
    summary: `${R.summary.lapsedHigh} lapsed people are likely to miss their next injection. The next three months run at ${plan.season}× average Strep A activity.`,
    calls: [
      { tool: 'recall.summary()', args: 'prophylaxis dose history', result: `${R.summary.highRisk} of ${R.summary.active} likely to miss, ${R.summary.lapsedHigh} lapsed, ${R.summary.neverGiven} never given` },
      { tool: 'forecast.season(next 3 months)', args: plan.months, result: `${plan.season}× the yearly average` }] })

  const facts: Facts = {
    month: monthText(month), previousMonth: monthText(previous), dataThrough: data.end,
    activity: { tests: mon.now.total, previousTests: mon.before.total, positives: mon.now.firstPositive, previousPositives: mon.before.firstPositive,
      positivityPct: pct1(mon.now.firstPositive, mon.now.total), previousPositivityPct: pct1(mon.before.firstPositive, mon.before.total),
      sameDayTreated: mon.now.sameDay, positiveVisits: mon.now.firstPositive },
    forecast: { nextMonth: F.meta.nextLabel, expectedPositives: plan.expected, flagged: mon.flagged, modelError: Math.round(F.metrics.maeSameRows.model * 100) / 100, naiveError: Math.round(F.metrics.maeSameRows.last_month * 100) / 100 },
    trust: { reportingGaps: aud.gaps.slice(0, 5), exceptionWeeks: aud.exceptionWeeks, comparablePairs: aud.rec.comparable, discordantPairs: aud.rec.discordant, unresolvedFinal: aud.rec.stillUnresolved, verdict },
    impact: { sameDayRolloutBefore: ratio(imp.rollout.before), sameDayRolloutAfter: ratio(imp.rollout.after), sameDayControlBefore: ratio(imp.control.before), sameDayControlAfter: ratio(imp.control.after),
      differencePoints: imp.difference === null ? null : Math.round(imp.difference * 10) / 10 },
    protection: { peopleOnInjections: R.summary.active, likelyToMiss: R.summary.highRisk, lapsed: R.summary.lapsedHigh, neverGiven: R.summary.neverGiven, topCommunities: plan.top, seasonIndexNext3: plan.season, seasonMonths: plan.months },
  }

  const actions: Action[] = []
  for (const f of facts.forecast.flagged.filter(x => x.direction === 'above')) actions.push({ priority: 0, from: 'Monitor', text: `Review ${f.community}: ${f.actual} positive tests against ${f.expected} expected (range ${f.low}–${f.high}).`, why: 'Outside its 95% forecast range. Check for an outbreak or a testing drive.' })
  actions.push({ priority: 0, from: 'Planner', text: `Contact lapsed people in ${facts.protection.topCommunities.map(c => `${c.community} (${c.lapsed})`).join(', ')}.`, why: `Most likely to miss their next injection, with ${facts.protection.seasonMonths} running at ${facts.protection.seasonIndexNext3}× average activity.` })
  for (const g of facts.trust.reportingGaps.slice(0, 3)) actions.push({ priority: 0, from: 'Auditor', text: `Check reporting at ${g.community} (no tests in the week of ${g.week}).`, why: 'A reporting gap can hide cases, so confirm the clinic is still sending data.' })
  actions.forEach((a, i) => { a.priority = i + 1 })
  return { steps, facts, actions }
}

// Agent 5: the template writer. Claude can replace it (see writeWithClaude).
export function writeTemplate(f: Facts, actions: Action[]): string {
  const a = f.activity
  const change = (now: number, before: number) => (now === before ? `stayed at ${now}` : `${now > before ? 'rose' : 'fell'} from ${before} to ${now}`)
  const lines = [
    `Weekly briefing: ${f.month}`,
    '',
    `Testing ${change(a.tests, a.previousTests)} and positive first results ${change(a.positives, a.previousPositives)}. Positivity was ${a.positivityPct}% (${f.previousMonth}: ${a.previousPositivityPct}%), so the count alone does not show whether infections changed. The forecast expects ${f.forecast.expectedPositives} positive tests across all communities in ${f.forecast.nextMonth}.`,
    '',
    `Data trust: ${f.trust.verdict}. PoCT and culture disagreed on ${f.trust.discordantPairs} of ${f.trust.comparablePairs} comparable pairs.`,
    f.impact.differencePoints === null ? '' : `Point-of-care testing: same-day treatment went from ${f.impact.sameDayRolloutBefore} to ${f.impact.sameDayRolloutAfter} at rollout communities and from ${f.impact.sameDayControlBefore} to ${f.impact.sameDayControlAfter} at comparison communities, a difference of ${f.impact.differencePoints} percentage points. This is observational, not proof of cause.`,
    '',
    'Suggested actions:',
    ...actions.map(x => `${x.priority}. ${x.text}`),
  ]
  return lines.filter((l, i) => l !== '' || lines[i - 1] !== '').join('\n')
}

// Agent 5b: the same job done by Claude, through the local proxy. It only ever sees the aggregate facts.
export async function writeWithClaude(f: Facts, actions: Action[], fetchFn: typeof fetch = fetch): Promise<string> {
  const response = await fetchFn('/api/brief', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ facts: f, actions }) })
  if (!response.ok) throw new Error((await response.json().catch(() => ({ error: response.statusText }))).error ?? 'The language model is unavailable')
  const body = await response.json() as { text?: string }
  if (!body.text) throw new Error('The language model returned no text')
  return body.text
}

// Agent 6: every number in the briefing must appear in the findings.
export function unsupportedNumbers(text: string, f: Facts, actions: Action[]): string[] {
  const source = JSON.stringify({ f, actions })
  const allowed = new Set<string>()
  for (const m of source.match(/\d[\d,]*\.?\d*/g) ?? []) {
    const n = Number(m.replace(/,/g, ''))
    if (!Number.isFinite(n)) continue
    for (const d of [0, 1, 2]) allowed.add(String(Number(n.toFixed(d))))
  }
  const found = (text.match(/\d[\d,]*\.?\d*/g) ?? []).map(m => String(Number(m.replace(/,/g, ''))))
  return [...new Set(found.filter(n => !allowed.has(n)))]
}
