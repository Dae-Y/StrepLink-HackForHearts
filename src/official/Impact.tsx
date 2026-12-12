import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarRange, ChartNoAxesCombined, Info, Layers2 } from 'lucide-react'
import type { Dataset } from './model'
import { impactComparison, type CohortSummary } from './silver'
import './silver.css'

const rateText = (value: number | null) => value === null ? 'No data' : (100 * value).toFixed(1) + '%'
const ppText = (value: number | null) => value === null ? 'No data' : (value > 0 ? '+' : '') + value.toFixed(2)
const daysText = (value: number | null) => value === null ? 'No data' : `${value} ${value === 1 ? 'day' : 'days'}`
const monthName = (value: string) => new Intl.DateTimeFormat('en-AU', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(value + '-01T00:00:00Z'))
type Comparison = ReturnType<typeof impactComparison>
function groupChange(group: Comparison['rollout']) {
  if (group.before.rate === null || group.after.rate === null) return 'has insufficient data'
  const difference = 100 * (group.after.rate - group.before.rate)
  if (!difference) return 'was unchanged'
  return `${difference > 0 ? 'rose' : 'fell'} by ${Math.abs(difference).toFixed(2)} points`
}

function CohortCell({ value }: { value: CohortSummary }) {
  return <td>
    <strong>{rateText(value.rate)}</strong>
    <span>{value.sameDay}/{value.positives} same day</span>
    <small>Median {daysText(value.delay)} · n={value.known}</small>
  </td>
}

function ImpactTrend({ comparison }: { comparison: Comparison }) {
  const [measure, setMeasure] = useState<'rate' | 'delay'>('rate')
  const [selected, setSelected] = useState(12)
  const chartRef = useRef<SVGSVGElement>(null)
  const [width, setWidth] = useState(760)
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    const size = () => setWidth(Math.max(250, Math.round(chart.getBoundingClientRect().width)))
    size()
    const resize = new ResizeObserver(size)
    resize.observe(chart)
    return () => resize.disconnect()
  }, [])
  const { months, rollout, control } = comparison
  const values = (group: typeof rollout) => group.monthly.map(m => measure === 'rate' ? (m.rate === null ? null : m.rate * 100) : m.delay)
  const rolloutValues = values(rollout)
  const controlValues = values(control)
  const maximum = measure === 'rate' ? 100 : Math.max(1, ...[...rolloutValues, ...controlValues].filter(n => n !== null))
  const height = 165, yTop = 24, yFloor = 135, xLeft = 39, xRight = width - 14
  const x = (i: number) => xLeft + i * (xRight - xLeft) / 23
  const y = (v: number) => yFloor - v * (yFloor - yTop) / maximum
  const line = (series: (number | null)[]) => series.map((v, i) => {
    if (v === null) return ''
    return `${i && series[i - 1] !== null ? 'L' : 'M'}${x(i)},${y(v)}`
  }).join(' ')
  const label = (s: CohortSummary) => measure === 'rate'
    ? `${rateText(s.rate)} (${s.sameDay}/${s.positives})`
    : `${daysText(s.delay)} (n=${s.known})`
  const tip = (i: number) => `${monthName(months[i])} · Rollout ${label(rollout.monthly[i])} · Controls ${label(control.monthly[i])}`
  return <section className="sv-panel sv-trend">
    <div className="sv-section-head">
      <h2>Monthly treatment trends</h2>
      <div className="sv-segments" aria-label="Treatment measure">
        <button aria-pressed={measure === 'rate'} onClick={() => setMeasure('rate')}>Same day</button>
        <button aria-pressed={measure === 'delay'} onClick={() => setMeasure('delay')}>Median delay</button>
      </div>
    </div>
    <div className="sv-chart-legend"><span><i/>Rollout sites</span><span><i/>Control sites</span><small>{measure === 'rate' ? 'Share of first-positive visits (%)' : 'Days to documented treatment'}</small></div>
    <svg className="sv-chart" ref={chartRef} viewBox={`0 0 ${width} ${height}`} role="group" aria-label="Monthly treatment trends by cohort. Use arrow keys to inspect each month.">
      <rect x={x(11.5)} y={yTop} width={xRight - x(11.5)} height={yFloor - yTop} fill="#f0f6f1"/>
      {[0, maximum / 2, maximum].map(tick => <g key={tick}>
        <line x1={xLeft} x2={xRight} y1={y(tick)} y2={y(tick)} stroke="#d6e1d8" strokeDasharray="3 4"/>
        <text x={xLeft - 6} y={y(tick) + 4} textAnchor="end">{tick}{measure === 'rate' ? '%' : ''}</text>
      </g>)}
      <line x1={x(11.5)} x2={x(11.5)} y1={yTop - 6} y2={yFloor} stroke="#77897b" strokeDasharray="3 3"/>
      <text x={x(11.5) + 5} y={yTop - 8}>Dec 2024 rollout</text>
      <path d={line(rolloutValues)} stroke="#117765" strokeWidth="2.7" fill="none"/>
      <path d={line(controlValues)} stroke="#a86b22" strokeWidth="2.3" strokeDasharray="6 3" fill="none"/>
      {(width < 460 ? [0, 12, 23] : [0, 6, 12, 18, 23]).map(i => <text key={i} x={x(i)} y={yFloor + 21} textAnchor={i === 23 ? 'end' : i === 0 ? 'start' : 'middle'}>{monthName(months[i])}</text>)}
      <line x1={x(selected)} x2={x(selected)} y1={yTop} y2={yFloor} stroke="#9baba0"/>
      {[rolloutValues[selected], controlValues[selected]].map((v, i) => v === null ? null : <circle key={i} cx={x(selected)} cy={y(v)} r="4" fill={i ? '#a86b22' : '#117765'} stroke="#fff" strokeWidth="1.5"/>)}
      {months.map((month, i) => <rect key={month} role="button" aria-label={tip(i)} tabIndex={i === selected ? 0 : -1}
        x={Math.max(xLeft, x(i - .5))} y={yTop} width={x(1) - x(0)} height={yFloor - yTop}
        fill="transparent" onMouseEnter={() => setSelected(i)} onFocus={() => setSelected(i)} onClick={() => setSelected(i)}
        onKeyDown={e => {
          const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
          if (step) {
            e.preventDefault()
            const next = step > 0 ? e.currentTarget.nextElementSibling : e.currentTarget.previousElementSibling
            if (next?.getAttribute('role') === 'button') (next as SVGElement).focus()
          }
        }}><title>{tip(i)}</title></rect>)}
    </svg>
    <p className="sv-tip">{tip(selected)}</p>
    <details className="sv-details"><summary>Monthly data table</summary><div className="sv-table-scroll">
      <table className="sv-table"><thead><tr><th>Month</th><th>Rollout sites</th><th>Control sites</th></tr></thead><tbody>
        {months.map((m, i) => <tr key={m}><th>{monthName(m)}</th><td>{label(rollout.monthly[i])}</td><td>{label(control.monthly[i])}</td></tr>)}
      </tbody></table>
    </div></details>
  </section>
}

export default function Impact({ data }: { data: Dataset }) {
  const comp = useMemo(() => impactComparison(data), [data])
  const groups = [{ name: 'Rollout sites', value: comp.rollout }, { name: 'Control sites', value: comp.control }]
  return <div className="sv-stack">
    <section className="sv-scope"><CalendarRange size={19}/><div><strong>December 2024 rollout cohort</strong>
      <p>Fixed comparison of {comp.rollout.count} trial sites starting PoCT on 1 December 2024 and {comp.control.count} trial sites with no rollout date. Both test methods are included. Overview filters apply on the other tabs.</p></div></section>
    <div className="sv-impact-grid">
      <section className="sv-result">
        <ChartNoAxesCombined size={23}/>
        <h2>Difference in changes</h2><strong>{ppText(comp.difference)}</strong><span>percentage points</span>
        {comp.difference !== null ? <p>Same-day treatment {groupChange(comp.rollout)} in rollout sites and {groupChange(comp.control)} in controls. Subtracting the control change gives the displayed difference.</p>
          : <p>Both groups need recorded first-positive visits and file coverage across both periods.</p>}
      </section>
      <section className="sv-panel">
        <h2>Same-day treatment</h2><p className="sv-sub">First-positive visits treated on day zero / all first-positive visits</p>
        <div className="sv-table-scroll"><table className="sv-table sv-cohort"><thead><tr><th>Trial group</th><th>Before<small>Dec 2023 – Nov 2024</small></th><th>After<small>Dec 2024 – Nov 2025</small></th></tr></thead>
          <tbody>{groups.map(g => <tr key={g.name}><th>{g.name}</th><CohortCell value={g.value.before}/><CohortCell value={g.value.after}/></tr>)}</tbody>
        </table></div><p className="sv-note">Median delay uses treated first-positive visits with a known interval. Each cell shows the number with known days.</p>
      </section>
    </div>
    <ImpactTrend comparison={comp}/>
    <div className="sv-two">
      <section className="sv-panel"><h2><Layers2 size={18}/> Seasonal sensitivity</h2>
        <p className="sv-sub">Each calendar month has equal weight in each group and period.</p>
        <b className="sv-secondary-number">{ppText(comp.weighted)} {comp.weighted === null ? '' : 'pp'}</b>
        <p className="sv-note">Each period covers December through November. Seasonal variation, changing case mix and testing practice can still influence the comparison. Similar pre-rollout trajectories are uncertain. The observed difference combines the rollout with other changes over time.</p>
      </section>
      <section className="sv-panel"><h2>Observed ARF episode links</h2>
        <div className="sv-table-scroll"><table className="sv-table"><thead><tr><th>Trial group</th><th>Before</th><th>After</th></tr></thead><tbody>
          {groups.map(g => <tr key={g.name}><th>{g.name}</th>{[g.value.before,g.value.after].map((s,i)=><td key={i}><strong>{s.links} linked</strong><small>{s.positives} first positives</small></td>)}</tr>)}
        </tbody></table></div><p className="sv-note"><Info size={14}/>Links require a recorded preceding visit and onset 14–42 days later. Sparse links and an undocumented register cutoff limit follow-up, particularly for recent visits. Rate denominators and comparisons of prevention are unavailable.</p>
      </section>
    </div>
  </div>
}
