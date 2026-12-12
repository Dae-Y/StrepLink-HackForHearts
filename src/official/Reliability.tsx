import { useMemo, useState } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react'
import type { Dataset, Test } from './model'
import { dateLabel, type Scope } from './scope'
import { distinctChecks, exceptionTotals, weeksToCheck, type WeekFlag, type WeeklyRule } from './silver'
import './silver.css'

const int = (n: number) => n.toLocaleString('en-AU')
const perThousand = (flag: WeekFlag) => {
  const population = flag.site.population
  return population && population > 0 ? (flag.expected * 1000 / population).toFixed(2) : null
}
function evidence(flag: WeekFlag, rule: WeeklyRule) {
  const population = flag.site.population ? ` Recorded population served: ${int(flag.site.population)}.` : ''
  if (flag.kind === 'Reporting gap') {
    const areaRate = perThousand(flag)
    return `Reporting gap: 0 tests in two consecutive complete clinic weeks. The preceding eight complete weeks had ${flag.history} tests across ${flag.active} active weeks, averaging ${flag.expected.toFixed(2)} tests/week. The rule requires at least eight tests and four active weeks.${population}${areaRate === null ? '' : ` Historical weekly testing per 1,000 served: ${areaRate}; observed: 0.`} Check reporting continuity or changes in service. Sources: gas_tests.test_id, gas_visits.visit_date, community_id and communities.population.`
  }
  const isRuns = flag.kind === 'PoCT run exceptions'
  const unit = isRuns ? 'analyser runs' : 'tests'
  const columns = isRuns ? 'gas_poct_runs.run_id, run_sequence and interpretation' : 'gas_tests.test_id and collected_according_to_protocol'
  return `${flag.kind}: ${flag.observed} of ${flag.denominator} ${unit} (${(100 * flag.observed / flag.denominator).toFixed(1)}%). The weekly rule flags at least ${rule.percent}% with a minimum of ${rule.minimum} ${unit}.${population} Sources: ${columns}, gas_visits.visit_date and community_id.`
}

export default function Reliability({ data, scope, tests, onInspect }: {
  data: Dataset; scope: Scope; tests: Test[]
  onInspect: (site: string, from: string, to: string, rule: string) => void
}) {
  const [minimum, setMinimum] = useState(10)
  const [percent, setPercent] = useState(10)
  const [kind, setKind] = useState('All checks')
  const [page, setPage] = useState(0)
  const totals = useMemo(() => exceptionTotals(tests), [tests])
  const flags = useMemo(() => distinctChecks(weeksToCheck(data, scope, { minimum, percent }, 'periodEnd')), [data, scope, minimum, percent])
  const filtered = flags.filter(f => kind === 'All checks' || f.kind === kind)
  const pageSize = 8, pages = Math.ceil(filtered.length / pageSize)
  const current = Math.max(0, Math.min(page, pages - 1))
  const context = [
    { title: 'Invalid runs', count: totals.invalid, denominator: totals.runs, unit: 'runs' },
    { title: 'Indeterminate runs', count: totals.indeterminate, denominator: totals.runs, unit: 'runs' },
    { title: 'Aborted runs', count: totals.aborted, denominator: totals.runs, unit: 'runs' },
    { title: 'Protocol deviations', count: totals.deviations, denominator: totals.tests, unit: 'tests' },
  ]
  return <div className="sv-stack">
    <section className="sv-panel"><h2>All recorded exceptions</h2><p className="sv-sub">Every exception in the selected scope, including weeks below the alert threshold.</p>
      <div className="sv-exceptions">{context.map(item => <div key={item.title}><span>{item.title}</span><strong>{int(item.count)}</strong><small>{item.denominator ? `of ${int(item.denominator)} ${item.unit} · ${(100 * item.count / item.denominator).toFixed(1)}%` : `No ${item.unit} in scope`}</small></div>)}</div>
    </section>
    <section className="sv-panel"><div className="sv-section-head"><h2>Weeks to check</h2><small>{int(flags.length)} rule alerts</small></div>
      <p className="sv-sub">Complete Monday–Sunday clinic weeks, newest first. Each row identifies a reporting check for one community.</p>
      <div className="sv-controls">
        <label>Alert rule<select aria-label="Alert rule" value={kind} onChange={e => { setKind(e.target.value); setPage(0) }}>
          {['All checks', 'Reporting gap', 'PoCT run exceptions', 'Collection deviations'].map(label => <option key={label}>{label}</option>)}
        </select></label>
        <label>Minimum weekly volume<select aria-label="Minimum weekly volume" value={minimum} onChange={e => { setMinimum(Number(e.target.value)); setPage(0) }}>
          {[5,10,20].map(n => <option key={n} value={n}>{n} runs or tests</option>)}</select></label>
        <label>Exception threshold<select aria-label="Exception threshold" value={percent} onChange={e => { setPercent(Number(e.target.value)); setPage(0) }}>
          {[5,10,20].map(n => <option key={n} value={n}>At least {n}%</option>)}</select></label>
      </div>
      <details className="sv-details sv-rules"><summary><SlidersHorizontal size={15}/> How weekly rules work</summary>
        <p><b>Reporting gap.</b> Check a pair of empty weeks only when the preceding eight complete weeks contain at least eight tests across at least four active weeks. Expected volume is the community’s own eight-week mean. Reporting delays or service changes can produce gaps. The population figure is the synthetic population served.</p>
        <p><b>Exception thresholds.</b> A week qualifies when invalid, indeterminate and aborted runs together reach the selected share of PoCT runs, or when collection deviations reach that share of tests. Each denominator must meet the selected minimum.</p>
        <p>Checks use complete weeks through the selected end date. History starts with the first observed clinic visit and may precede the selection. Each continuous gap appears once, at its latest qualifying pair of weeks.</p>
      </details>
      {scope.method !== 'all' && <p className="sv-note">Reporting-gap checks require both test methods. Method-specific views show exception threshold alerts.</p>}
      {filtered.length > 0 ? <>
        <div className="sv-table-scroll"><table className="sv-table sv-weeks"><thead><tr><th>Community</th><th>Week of</th><th>Rule</th><th>Observed</th><th>Expected / threshold</th><th>Evidence</th></tr></thead>
          <tbody>{filtered.slice(current * pageSize, (current + 1) * pageSize).map(f => <tr key={f.site.id + f.week + f.kind}>
            <th>{f.site.name}<small>{f.site.population ? int(f.site.population) + ' people served' : 'Population unavailable'}</small></th>
            <td>{dateLabel(f.week)}{f.kind === 'Reporting gap' && <small>Second empty week</small>}</td><td>{f.kind}</td>
            <td>{f.kind === 'Reporting gap' ? <>0 tests<small>Over two weeks</small></> : <>{f.observed}/{f.denominator}<small>{(100 * f.observed / f.denominator).toFixed(1)}% of {f.kind === 'PoCT run exceptions' ? 'runs' : 'tests'}</small></>}</td>
            <td>{f.kind === 'Reporting gap' ? <>{f.expected.toFixed(2)} tests/week<small>{perThousand(f) ? perThousand(f) + ' per 1,000 served' : 'During baseline'}</small></> : <>≥{percent}%<small>Minimum n={minimum}</small></>}</td>
            <td><button className="sv-inspect" aria-label={`Inspect ${f.site.name}, ${dateLabel(f.week)}, ${f.kind}`} onClick={() => onInspect(f.site.id, f.start, f.end, evidence(f,{ minimum,percent }))}>Inspect <ArrowRight size={13}/></button></td>
          </tr>)}</tbody></table></div>
        <div className="sv-pagination"><span>{int(current * pageSize + 1)}–{int(Math.min((current + 1) * pageSize, filtered.length))} of {int(filtered.length)} alerts</span>
          <button disabled={current === 0} onClick={() => setPage(current - 1)} aria-label="Previous alerts"><ChevronLeft size={17}/></button>
          <button disabled={current === pages - 1} onClick={() => setPage(current + 1)} aria-label="Next alerts"><ChevronRight size={17}/></button></div>
      </> : <p className="sv-empty">No complete weeks meet this rule in the selected scope.</p>}
    </section>
  </div>
}
