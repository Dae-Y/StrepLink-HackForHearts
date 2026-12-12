import { useMemo, useState, useSyncExternalStore, type RefObject } from 'react'
import { ArrowRight } from 'lucide-react'
import { Dialog } from '../Dialog'
import { researchNotice, SurveillanceFilters } from './Filters'
import { GapChart } from './GapEvidence'
import { clinicalBins, methods, numberText as n, percentText, summarise, type ChartBin, type Interval, type Summary } from './metrics'
import type { Dataset, Test } from './model'
import RegionMap from './RegionMap'
import { dateRangeLabel, fullScope, selectArea, sitesForScope, type Scope } from './scope'
import { latestComparison, type Snapshot } from './surveillanceRecords'
import { Trends } from './Trends'

type Props = {
  data: Dataset; area: string; heading: RefObject<HTMLHeadingElement | null>; update: (scope: Scope) => void
  snapshot: Snapshot; tests: Test[]; scope: Scope; interval: Interval; setInterval: (interval: Interval) => void
  onGaps: () => void; onQuality: () => void; onEvidence: () => void; onOverview: () => void
  onFollowUp: () => void; onImpact: () => void; onReport: () => void
}

function viewport() {
  return window.innerWidth < 760 ? 'phone' : window.innerWidth < 1100 ? 'tablet' : 'desktop'
}
function subscribe(listener: () => void) {
  window.addEventListener('resize', listener)
  return () => window.removeEventListener('resize', listener)
}

function Measure({ name, value, detail, onClick }: {
  name: string; value: string; detail: string; onClick: () => void
}) {
  return <button className="sl-measure" onClick={onClick}>
    <span>{name}</span>
    <strong>{value}</strong>
    <small>{detail}</small>
  </button>
}

function ReviewLink({ label, detail, onClick }: {
  label: string; detail: string; onClick: () => void
}) {
  return <button className="sl-review" onClick={onClick}>
    <b>{label}</b><span>{detail}</span>
  </button>
}

const month = new Intl.DateTimeFormat('en-AU', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const monthName = (bin: ChartBin) => month.format(new Date(bin.start + 'T00:00:00Z'))

function rate(count: number, total: number) {
  return total ? n(count) + '/' + n(total) + ' · ' + percentText(count, total) : 'No data'
}

function ResultsTable({ columns }: { columns: { label: string; summary: Summary }[] }) {
  return <table className="sv-table watch-results">
    <thead><tr><th scope="col">Measure</th>{columns.map(c => <th scope="col" key={c.label}>{c.label}</th>)}</tr></thead>
    <tbody>
      <tr><th scope="row">Tests</th>{columns.map(({ label, summary: s }) => <td key={label}>{n(s.total)}</td>)}</tr>
      <tr><th scope="row">First positive</th>{columns.map(({ label, summary: s }) => <td key={label}>{rate(s.firstPositive, s.total)}</td>)}</tr>
      <tr><th scope="row">Same day</th>{columns.map(({ label, summary: s }) => <td key={label}>{rate(s.sameDay, s.firstPositive)}</td>)}</tr>
      <tr><th scope="row">Median days to treatment</th>{columns.map(({ label, summary: s }) =>
        <td key={label}>{n(s.medianDays)}{s.treatedKnown > 0 && <small>n={n(s.treatedKnown)}</small>}</td>)}</tr>
      <tr><th scope="row">Median swab to result</th>{columns.map(({ label, summary: s }) =>
        <td key={label}>{n(s.medianHours)}{s.medianHours !== null && ' h'}{s.turnaroundKnown > 0 && <small>n={n(s.turnaroundKnown)}</small>}</td>)}</tr>
    </tbody>
  </table>
}

function TestingEvidence({ snapshot, onClose, onEvidence, onOverview, onImpact }: Pick<Props, 'snapshot' | 'onEvidence' | 'onOverview' | 'onImpact'> & {
  onClose: () => void
}) {
  const { totals: s, months, selection, quality } = snapshot
  const pair = latestComparison(months)
  return <Dialog drawer className="ev-drawer watch-testing" title="Testing and treatment" notice={researchNotice} onClose={onClose}>
    <p className="ev-scope">{selection}</p>
    <div className="ev-inspect">
      <section>
        <h3>All selected dates</h3>
        <dl className="ev-dl">
          <div><dt>First positive / all tests</dt><dd>{rate(s.firstPositive, s.total)}</dd></div>
          <div><dt>Same day / first positive</dt><dd>{rate(s.sameDay, s.firstPositive)}</dd></div>
        </dl>
        <p>First-result positivity includes {n(s.firstUnresolved)} unresolved first results in the denominator. Counts alone cannot show how infection levels changed.</p>
        {quality.total > 0 && <button className="of-neutral" onClick={onEvidence}>Check PoCT and culture <ArrowRight size={15}/></button>}
      </section>
      {pair && <section>
        <h3>Last two complete months in view</h3>
        <ResultsTable columns={[pair.previous, pair.current].map(bin => ({ label: monthName(bin), summary: bin.summary }))}/>
        <p>Compare testing volume alongside positivity. Small samples can produce large swings in percentages.</p>
      </section>}
      <section>
        <h3>Treatment documentation</h3>
        <p>Only first-positive visits count here. A recorded delay of zero days means same-day treatment. Blank delays stay unknown.</p>
        <dl className="ev-dl">
          <div><dt>Treated with a known delay</dt><dd>{n(s.treatedKnown)}</dd></div>
          <div><dt>Treated with delay unknown</dt><dd>{n(s.unknownTime)}</dd></div>
          <div><dt>Recorded as untreated</dt><dd>{n(s.untreated)}</dd></div>
          <div><dt>Missing or unverified record</dt><dd>{n(s.missingRecords)}</dd></div>
          <div><dt>Median days from visit</dt><dd>{n(s.medianDays)}</dd></div>
        </dl>
        <p>The median uses only treated visits with a known delay. Rollout impact uses fixed comparison clinics and dates.</p>
        <div className="ev-buttons">
          <button className="of-primary" onClick={onOverview}>View trends <ArrowRight size={15}/></button>
          <button className="of-neutral" onClick={onImpact}>Compare rollout impact</button>
        </div>
      </section>
    </div>
  </Dialog>
}

function AllChanges({ snapshot, area, onGaps, onCompare, onQuality, onFollowUp, onEvidence }: Props & { onCompare: () => void }) {
  const { events, gapSites, months, quality: q, followUp: f, exceptions } = snapshot
  const pair = latestComparison(months)
  const before = pair?.previous.summary
  const after = pair?.current.summary
  const newest = events[0]
  const unresolved = q.total - q.finalValid
  return <section className="sl-changes" id="sl-changes" tabIndex={-1}>
    <h2>All changes · {area}</h2>
    {newest && <ReviewLink label={gapSites === 1 ? 'Reporting gap in 1 community' : 'Reporting gaps in ' + n(gapSites) + ' communities'}
      detail={newest.site.name + ' · ' + dateRangeLabel(newest.start, newest.end) + ' · 0 tests in two weeks'} onClick={onGaps}/>}
    {pair && before && after && (before.total !== after.total || before.firstPositive !== after.firstPositive) && <ReviewLink
      label={before.total === after.total ? 'Positive results changed at the same test volume' :
        'Testing ' + (after.total > before.total ? 'rose' : 'fell') + ' from ' + n(before.total) + ' to ' + n(after.total)}
      detail={monthName(pair.previous) + ' to ' + monthName(pair.current) + ' · Positive first results ' + n(before.firstPositive) + ' → ' + n(after.firstPositive)}
      onClick={onCompare}/>}
    {q.total > 0 && <ReviewLink label="Verify test results"
      detail={[`${n(q.discordant)} discordant pairs`, `${n(unresolved)} unresolved final PoCT`, q.absent + q.inconsistent > 0 && 'Check culture records'].filter(Boolean).join(' · ')}
      onClick={onEvidence}/>}
    {f.incomplete > 0 && <ReviewLink label={n(f.incomplete) + ' of ' + n(f.referred) + ' referrals marked incomplete'}
      detail={n(f.treated) + ' with treatment recorded · ' + n(f.blankComments) + ' with blank comments'} onClick={onFollowUp}/>}
    {(f.unknownOutcome + f.dataConflict + f.statusUnknown > 0) && <ReviewLink label="Check follow-up records"
      detail={n(f.unknownOutcome) + ' unknown outcomes · ' + n(f.statusUnknown) + ' unknown statuses · ' + n(f.dataConflict) + ' conflicts'} onClick={onFollowUp}/>}
    {exceptions.tests > 0 && <ReviewLink label="Collection and analyser checks"
      detail={n(exceptions.deviations) + ' collection deviations · ' + n(exceptions.invalid + exceptions.indeterminate + exceptions.aborted) + ' run exceptions'} onClick={onQuality}/>}
    {!f.tested && <p>No tests recorded for this selection.</p>}
    <button className="sl-link" onClick={onQuality}>All data quality checks</button>
  </section>
}

function ReportingCheck({ data, area, scope, snapshot, onGaps, update }: Props) {
  const gap = snapshot.events[0]
  const evidence = gap && snapshot.evidenceFor(gap)
  const empty = !snapshot.totals.total
  return <section className="sl-check" aria-label={'Changes to review for ' + area}>
    <div className="sl-finding">
      <h2>Changes to review <span>· {area}</span></h2>
      {gap ? <div>
        <p className="sl-dates">{gap.site.id} · {gap.site.regionId} · {dateRangeLabel(gap.start, gap.end)}</p>
        <h3>No tests recorded at {gap.site.name} for two weeks.</h3>
        <p>Check the local log and reporting feed. The cause is unknown.</p>
      </div> : <p>{empty ? 'No tests recorded. Check the selected dates, place and method.'
        : scope.method !== 'all' ? 'Reporting checks are off for this method.'
        : 'No two complete weeks met the reporting-gap rule for this selection.'}</p>}
    </div>
    {gap && evidence ? <div className="sl-check-chart">
      <GapChart gap={gap} evidence={evidence}/>
      <p>Check weeks · {evidence.context}</p>
    </div> : <p>{scope.method !== 'all' ? 'Include both methods to check for weeks with no recorded tests.'
        : empty ? 'Infection levels are unknown.' : 'The check needs eight prior weeks of history and two complete weeks without tests.'}</p>}
    <div className="sl-check-actions">
      {gap ? <button className="sl-primary" aria-haspopup="dialog" onClick={onGaps}>Review evidence</button>
        : scope.method !== 'all' ? <button className="sl-primary" onClick={() => update({ ...scope, method: 'all' })}>Check all methods</button>
        : empty && <button className="sl-primary" onClick={() => update(fullScope(data))}>Show full extract</button>}
      <a className="sl-link" href="#sl-changes">View all changes</a>
    </div>
  </section>
}

function Analysis({ data, area, scope, tests, snapshot, interval, setInterval, onFollowUp, onImpact }: Props) {
  const [byMethod, setByMethod] = useState(false)
  const { totals, months, briefing } = snapshot
  const bins = useMemo(() => interval === 'month' ? months : clinicalBins(tests, scope.from, scope.to, 'week', 'all'),
    [interval, months, tests, scope.from, scope.to])
  const activeMethods = methods.filter(method => scope.method === 'all' || method === scope.method)
  const split = useMemo(() => methods.map(label => ({ label, summary: summarise(tests.filter(t => t.method === label)) })), [tests])
  const sites = sitesForScope(data.sites, scope)
  return <div className="sl-analysis" id="sl-trends" tabIndex={-1}>
    <section className="sl-trends" aria-label={'Explore tests by ' + interval + ' in ' + area}>
      <div className="sl-row">
        <b>{area} · {dateRangeLabel(scope.from, scope.to)}</b>
        <div className="sl-interval" role="group" aria-label="Surveillance interval">
          {(['week', 'month'] as const).map(value => <button key={value} aria-pressed={value === interval}
            onClick={() => setInterval(value)}>{value === 'week' ? 'Weekly' : 'Monthly'}</button>)}
        </div>
      </div>
      <Trends bins={bins} interval={interval} methods={activeMethods} mode="all" rollout={sites.length === 1 ? sites[0].rollout : null}
        byMethod={byMethod} onByMethod={setByMethod}/>
    </section>
    <section className="sl-brief">
      <h2>Clinic briefing</h2>
      <div aria-live="polite">{briefing.map(sentence => <p key={sentence}>{sentence}</p>)}</div>
      <h3>Median swab to result</h3>
      <p>{n(totals.medianHours)}{totals.medianHours !== null && ' hours'} · {n(totals.turnaroundKnown)} timed tests</p>
      {activeMethods.length > 1 && <ResultsTable columns={split}/>}
      <div className="sl-row">
        <button className="sl-link" onClick={onFollowUp}>Review follow-up</button>
        <button className="sl-link" onClick={onImpact}>Compare rollout impact</button>
      </div>
    </section>
  </div>
}

export default function Surveillance(props: Props) {
  const { data, scope, area, heading, update, snapshot, onOverview, onEvidence, onFollowUp, onImpact, onReport } = props
  const { totals: s, followUp: f, warnings } = snapshot
  const [compare, setCompare] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [draft, setDraft] = useState(scope)
  const layout = useSyncExternalStore(subscribe, viewport, () => 'desktop')
  const desktop = layout === 'desktop'
  const siteCount = sitesForScope(data.sites, scope).length

  // A map/list click always starts with applied dates and method. Discard even
  // a pending edit to the same region so Apply cannot undo the new selection.
  function apply(next: Scope) {
    setDraft(next)
    setSheet(false)
    update(next)
  }
  const filters = <SurveillanceFilters data={data} scope={draft} update={setDraft} apply={apply} sheet={!desktop}/>
  return <>
    <div className="sl-heading">
      <h1 ref={heading} tabIndex={-1}>Strep A surveillance</h1>
      <div className="sl-scope" aria-live="polite" aria-atomic="true">
        <div className="sl-area">
          {(scope.jurisdiction || scope.region || scope.site) && <>
            <button className="sl-link" onClick={() => apply(selectArea(data.sites, scope, 'jurisdiction', ''))}>All trial sites</button>
            <span aria-hidden="true">/</span>
          </>}
          <b>{area}</b>
        </div>
        <span>{dateRangeLabel(scope.from, scope.to)} · {scope.method === 'all' ? 'All methods' : scope.method}</span>
      </div>
      {!desktop && <button className="sl-outline" aria-haspopup="dialog" onClick={() => setSheet(true)}>Filters</button>}
      <button className="sl-primary" disabled={!s.total && !snapshot.events.length} onClick={onReport}>Prepare report</button>
    </div>
    <div className="sl-board">
      {desktop && filters}
      <section className="sl-summary" aria-label={'Summary for ' + area}>
        <div className="sl-row"><h2>{area} summary</h2><a href="#sl-trends" className="sl-link">Trends</a></div>
        <Measure name="Tests recorded" value={n(s.total)} detail={n(siteCount) + (siteCount === 1 ? ' trial site' : ' trial sites')} onClick={onOverview}/>
        <Measure name="First-result positivity" value={percentText(s.firstPositive, s.total)}
          detail={s.total ? n(s.firstPositive) + '/' + n(s.total) + ' first results' : 'No tests recorded'} onClick={() => setCompare(true)}/>
        <Measure name="Same-day treatment" value={percentText(s.sameDay, s.firstPositive)}
          detail={s.firstPositive ? n(s.sameDay) + '/' + n(s.firstPositive) + ' first-positive visits' : 'No first-positive visits'} onClick={() => setCompare(true)}/>
        <Measure name="Follow-up completion" value={percentText(f.complete, f.referred)}
          detail={f.referred ? n(f.complete) + '/' + n(f.referred) + ' known referrals' : f.tested ? 'No known referrals' : 'No tested visits'} onClick={onFollowUp}/>
      </section>
      <RegionMap key={scope.jurisdiction} data={data} scope={scope} apply={apply} phone={layout === 'phone'}/>
    </div>
    <ReportingCheck {...props} update={apply}/>
    {warnings.length > 0 && <p className="sl-warning" role="status">{warnings.join(' ')}</p>}
    <Analysis {...props}/>
    <AllChanges {...props} onCompare={() => setCompare(true)}/>
    {!desktop && sheet && <Dialog className="sl-sheet" title="Filter surveillance" onClose={() => { setDraft(scope); setSheet(false) }}>
      {filters}
    </Dialog>}
    {compare && <TestingEvidence snapshot={snapshot} onClose={() => setCompare(false)} onOverview={onOverview} onImpact={onImpact}
      onEvidence={() => { setCompare(false); onEvidence() }}/>}
  </>
}
