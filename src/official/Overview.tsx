import { useMemo, type ReactNode } from 'react'
import { ArrowRight, BookOpen, CalendarCheck2, ChartNoAxesCombined, ChevronDown, ClipboardList, Clock3, Info, TestTubes, Timer } from 'lucide-react'
import { clinicBriefing } from './briefing'
import { clinicalBins, methods, numberText, percentText, summarise, type Interval, type Method, type Summary } from './metrics'
import type { Dataset, Test } from './model'
import { sitesForScope, type PositivityMode, type Scope } from './scope'
import { Trends } from './Trends'
import './overview.css'

type Props = {
  data: Dataset; tests: Test[]; scope: Scope; bin: Interval; mode: PositivityMode
  byMethod: boolean; onByMethod: (value: boolean) => void
  onFollowUp: () => void
}

function Kpi({ icon, title, value, unit, detail, tone }: {
  icon: ReactNode; title: string; value: string; unit?: string; detail: string; tone: string
}) {
  return <article className={'ov-kpi ' + tone}>
    <div className="ov-kpi-label"><span className="ov-kpi-icon" aria-hidden="true">{icon}</span><h2>{title}</h2></div>
    <div className={'ov-kpi-number' + (value === 'No data' ? ' ov-missing' : '')}>{value}{unit && <span>{unit}</span>}</div>
    <p>{detail}</p>
  </article>
}

function Turnaround({ totals, split, activeMethods }: { totals: Summary; split: Record<Method, Summary>; activeMethods: Method[] }) {
  return <section className="ov-panel ov-turnaround" aria-labelledby="swab-to-result">
    <div className="ov-turn-value">
      <div><div className="ov-support-heading"><span className="ov-support-icon"><Clock3 size={18} aria-hidden="true"/></span><h2 id="swab-to-result">Swab to result</h2></div>
        <p>Median across {numberText(totals.turnaroundKnown)} {totals.turnaroundKnown === 1 ? 'timed test' : 'timed tests'}</p></div>
      <strong>{numberText(totals.medianHours)}{totals.medianHours !== null && <span> h</span>}</strong>
    </div>
    {activeMethods.length > 1 && <dl className="ov-method-times">
      {activeMethods.map(method => <div key={method}>
        <dt>{method === 'PoCT' ? 'Point-of-care (PoCT)' : method}</dt>
        <dd>{numberText(split[method].medianHours)}{split[method].medianHours !== null && ' h'}</dd>
      </div>)}
    </dl>}
  </section>
}

function Calculations({ totals }: { totals: Summary }) {
  return <details className="ov-panel ov-methods">
    <summary><BookOpen size={17} aria-hidden="true"/><b>How calculated</b><span>Definitions and exclusions</span><ChevronDown size={16} aria-hidden="true"/></summary>
    <div className="ov-method-body">
      <section><h3>Tests recorded</h3>
        <p>Each test counts once on its clinic-local collection date, in the community where the visit took place. Untested visits and repeat analyser runs add no tests. The method is the one recorded for that test.</p>
        <p>Weeks start on Monday. Shading marks a period with only some dates in scope. A gap in reporting can affect the count.</p>
      </section>
      <section><h3>First-result positivity</h3>
        <p>Count first results recorded as “Strep A detected” and divide by all selected tests. This includes {numberText(totals.firstUnresolved)} unresolved first {totals.firstUnresolved === 1 ? 'result' : 'results'} in the denominator.</p>
        <p>Unresolved results include invalid, aborted and indeterminate tests. Check the numbers also offers valid-first and repeat-aware PoCT rates with their own denominators.</p>
      </section>
      <section><h3>Visit to treatment</h3>
        <p>The median uses the time from the clinic visit. A delay of zero days or more was recorded for <b>{numberText(totals.treatedKnown)} treated first-positive {totals.treatedKnown === 1 ? 'visit' : 'visits'}</b>, including {numberText(totals.sameDay)} treated on day zero.</p>
        <p>The same-day percentage uses <b>all {numberText(totals.firstPositive)} first-positive {totals.firstPositive === 1 ? 'visit' : 'visits'}</b>. The records give no time of day to show whether treatment came before or after the result.</p>
        <dl className="ov-exclusions">
          <div><dt>Treated, delay recorded</dt><dd>{numberText(totals.treatedKnown)}</dd></div>
          <div><dt>Recorded as untreated</dt><dd>{numberText(totals.untreated)}</dd></div>
          <div><dt>Treatment record missing or unverified</dt><dd>{numberText(totals.missingRecords)}</dd></div>
          <div><dt>Treated, delay unknown</dt><dd>{numberText(totals.unknownTime)}</dd></div>
        </dl>
      </section>
      <section><h3>Swab to result</h3>
        <p>The median uses the hours from sample collection to result for {numberText(totals.turnaroundKnown)} selected {totals.turnaroundKnown === 1 ? 'test' : 'tests'} with a recorded nonnegative turnaround. Each period and method uses its own observations.</p>
        <p>Zero days or hours is an observed time. “No data” means there are no eligible observations for that measure.</p>
      </section>
    </div>
  </details>
}

export default function Overview({ data, tests, scope, bin, mode, byMethod, onByMethod, onFollowUp }: Props) {
  const totals = useMemo(() => summarise(tests), [tests])
  const split = useMemo(() => ({
    PoCT: summarise(tests.filter(test => test.method === 'PoCT'), mode),
    'Laboratory culture': summarise(tests.filter(test => test.method === 'Laboratory culture')),
  }), [tests, mode])
  const activeMethods = methods.filter(method => scope.method === 'all' || scope.method === method)
  const { from, to } = scope
  const months = useMemo(() => clinicalBins(tests, from, to, 'month', mode), [tests, from, to, mode])
  const bins = useMemo(() => bin === 'month' ? months : clinicalBins(tests, from, to, 'week', mode), [tests, from, to, bin, mode, months])
  const briefing = clinicBriefing(totals, months)
  const sites = sitesForScope(data.sites, scope)
  const rollout = sites.length === 1 ? sites[0].rollout : null
  const poctRule = mode !== 'all' && scope.method !== 'Laboratory culture'
  const positivity = poctRule ? split.PoCT : totals
  const posLabel = poctRule ? (mode === 'valid' ? 'Valid first PoCT positivity' : 'Valid final PoCT positivity') : 'First-result positivity'
  const posDenom = poctRule ? (mode === 'valid' ? 'valid first PoCT results' : 'valid final PoCT results') : 'tests'
  const methodCounts = activeMethods.map(method => numberText(split[method].total) + (method === 'PoCT' ? ' PoCT' : ' laboratory')).join(' · ')

  return <div className="ov-overview">
    <section className="ov-kpis" aria-label="Measures for the selected scope">
      <Kpi tone="green" icon={<TestTubes size={18}/>} title="Tests recorded" value={numberText(totals.total)} detail={methodCounts}/>
      <Kpi tone="gold" icon={<ChartNoAxesCombined size={18}/>} title={posLabel} value={percentText(positivity.positiveNumerator, positivity.positiveDenominator).replace('%', '')}
        unit={positivity.positiveDenominator ? '%' : ''} detail={`${numberText(positivity.positiveNumerator)} / ${numberText(positivity.positiveDenominator)} ${posDenom}`}/>
      <Kpi tone="blue" icon={<Timer size={18}/>} title="Median days to treatment" value={numberText(totals.medianDays)}
        unit={totals.medianDays === null ? '' : totals.medianDays === 1 ? 'day' : 'days'} detail={`${numberText(totals.treatedKnown)} treated ${totals.treatedKnown === 1 ? 'visit' : 'visits'} with a known delay`}/>
      <Kpi tone="violet" icon={<CalendarCheck2 size={18}/>} title="Same-day treatment" value={percentText(totals.sameDay, totals.firstPositive).replace('%', '')}
        unit={totals.firstPositive ? '%' : ''} detail={`${numberText(totals.sameDay)} / ${numberText(totals.firstPositive)} first-positive visits`}/>
    </section>
    {poctRule && <p className="ov-rule-note"><Info size={16} aria-hidden="true"/>
      <span>Positivity shows {mode === 'final' ? 'valid final PoCT results after any repeat' : 'valid first PoCT results'}. Treatment and the clinic briefing use first results across the selected methods.</span></p>}
    <div className="ov-chart-layout">
      <section className="ov-briefing" aria-labelledby="clinic-briefing">
        <div className="ov-support-heading"><span className="ov-support-icon"><ClipboardList size={19} aria-hidden="true"/></span><h2 id="clinic-briefing">Clinic briefing</h2></div>
        <div className="ov-brief-text" aria-live="polite" aria-atomic="true">{briefing.map((sentence, index) => <p key={index}>{sentence}</p>)}</div>
        <button className="of-neutral ov-follow-up" onClick={onFollowUp}>Review follow-up <ArrowRight size={16}/></button>
      </section>
      <Trends bins={bins} interval={bin} methods={activeMethods} mode={mode} rollout={rollout} byMethod={byMethod} onByMethod={onByMethod}/>
      <Turnaround totals={totals} split={split} activeMethods={activeMethods}/>
    </div>
    <Calculations totals={totals}/>
  </div>
}
