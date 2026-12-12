import { useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Diamond } from 'lucide-react'
import { communitiesByName, flagged, forecast, forecastCommunity } from './forecastRelease'
import { interval, monthLabel, MONTHS, predictMean, shortMonth, type Community } from './forecastModel'
import './forecast.css'

const { meta, model, metrics } = forecast
const f1 = (n: number) => n.toFixed(1)
const range = (lo: number, hi: number) => `${lo}–${hi}`

type Tip = { x: number; y: number; html: React.ReactNode } | null

function Chart({ c, onTip }: { c: Community; onTip: (t: Tip) => void }) {
  const W = 900, H = 320, L = 40, R = 14, T = 12, B = 34
  const n = meta.lastComplete + 2, slot = (W - L - R) / n
  const x = (m: number) => L + (m + 0.5) * slot
  const bt = c.backtest, nx = c.next
  const hold = Object.keys(bt).map(Number).sort((a, b) => a - b)
  const ymax = Math.max(4, ...c.counts, ...Object.values(bt).map(b => b.hi95), nx.hi95) * 1.08
  const y = (v: number) => T + (1 - v / ymax) * (H - T - B)
  const step = Math.max(1, Math.ceil(ymax / 5))
  const yTicks: number[] = []
  for (let v = 0; v <= ymax; v += step) yTicks.push(v)
  const poly = (lo: 'lo95' | 'lo80', hi: 'hi95' | 'hi80') => [
    ...hold.map(m => [x(m), y(bt[m][hi] + 0.5)]), [x(meta.nextMonth), y(nx[hi] + 0.5)],
    [x(meta.nextMonth), y(Math.max(nx[lo] - 0.5, 0))], ...[...hold].reverse().map(m => [x(m), y(Math.max(bt[m][lo] - 0.5, 0))]),
  ].map(p => p.join(',')).join(' ')
  const meanPath = hold.map((m, i) => `${i ? 'L' : 'M'}${x(m)} ${y(bt[m].mu)}`).join(' ') + ` L${x(meta.nextMonth)} ${y(nx.mu)}`
  const first = Math.max(c.firstMonth, 0)
  const actual = c.counts.map((v, m) => (m >= first ? `${m === first ? 'M' : 'L'}${x(m)} ${y(v)}` : '')).join(' ')
  const split = x(meta.holdoutStart) - slot / 2
  return <svg viewBox={`0 0 ${W} ${H}`} className="fc-svg" role="img"
    aria-label={`${c.name}: monthly positive tests with forecast. Next month ${f1(nx.mu)}, 95% range ${range(nx.lo95, nx.hi95)}.`}>
    {yTicks.map(v => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="fc-grid"/><text x={L - 6} y={y(v) + 4} textAnchor="end">{v}</text></g>)}
    {Array.from({ length: n }, (_, m) => m).filter(m => m % 3 === 0 && m < meta.nextMonth - 2).map(m => <text key={m} x={x(m)} y={H - 14} textAnchor="middle">{m < meta.months.length ? meta.months[m] : meta.nextLabel}</text>)}
    {hold.length > 0 && <><polygon points={poly('lo95', 'hi95')} className="fc-band95"/><polygon points={poly('lo80', 'hi80')} className="fc-band80"/></>}
    <path d={meanPath} className="fc-mean"/>
    <path d={actual} className="fc-actual"/>
    <line x1={split} x2={split} y1={T} y2={H - B} className="fc-split"/>
    <text x={split - 4} y={T + 10} textAnchor="end">Backtest begins {monthLabel(meta.holdoutStart)}</text>
    <line x1={x(meta.nextMonth) - slot / 2} x2={x(meta.nextMonth) - slot / 2} y1={T} y2={H - B} className="fc-boundary"/>
    <text x={W - R} y={H - 14} textAnchor="end">{monthLabel(meta.nextMonth)}</text>
    {c.counts.map((v, m) => {
      if (m < first) return null
      const b = bt[m], out = b ? (v > b.hi95 ? 'above' : v < b.lo95 ? 'below' : null) : null
      return <g key={m}>
        {out ? <path d={out === 'above' ? `M${x(m)} ${y(v) - 9} l6 11 h-12 z` : `M${x(m)} ${y(v) + 9} l6 -11 h-12 z`} className="fc-flag"/>
          : <circle cx={x(m)} cy={y(v)} r={3} className="fc-dot"/>}
        <rect x={x(m) - 8} y={T} width={16} height={H - T - B} fill="transparent"
          onMouseMove={e => onTip({ x: e.clientX, y: e.clientY, html: <><b>{monthLabel(m)}</b><br/>Observed · {v}{b ? <><br/>Expected · {f1(b.mu)}<br/>95% range · {range(b.lo95, b.hi95)}{out && <><br/><b>{out === 'above' ? '▲ Above' : '▼ Below'} range</b></>}</> : <><br/><span className="fc-muted">in training data</span></>}</> })}
          onMouseLeave={() => onTip(null)}/>
      </g>
    })}
    <path d={`M${x(meta.nextMonth)} ${y(nx.mu) - 7} l7 7 l-7 7 l-7 -7 z`} className="fc-next"/>
    <rect x={x(meta.nextMonth) - 10} y={T} width={20} height={H - T - B} fill="transparent"
      onMouseMove={e => onTip({ x: e.clientX, y: e.clientY, html: <><b>{monthLabel(meta.nextMonth)} forecast</b><br/>Expected · {f1(nx.mu)}<br/>80% range · {range(nx.lo80, nx.hi80)}<br/>95% range · {range(nx.lo95, nx.hi95)}</> })}
      onMouseLeave={() => onTip(null)}/>
  </svg>
}

function Seasonal({ onTip }: { onTip: (t: Tip) => void }) {
  const W = 900, H = 200, L = 40, R = 14, T = 12, B = 28, s = model.seasonalIndex
  const ymax = Math.max(...s) * 1.1, bw = (W - L - R) / 12, y = (v: number) => T + (1 - v / ymax) * (H - T - B)
  return <svg viewBox={`0 0 ${W} ${H}`} className="fc-svg" role="img" aria-label={'Seasonal index by month: ' + s.map((v, i) => `${MONTHS[i]} ${v}`).join(', ')}>
    {[0, 0.5, 1, 1.5].filter(v => v <= ymax).map(v => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className={v === 1 ? 'fc-ref' : 'fc-grid'}/><text x={L - 6} y={y(v) + 4} textAnchor="end">{v}</text></g>)}
    {s.map((v, i) => <g key={i}>
      <rect x={L + i * bw + bw * 0.2} y={y(v)} width={bw * 0.6} height={y(0) - y(v)} rx={3} className="fc-bar"
        onMouseMove={e => onTip({ x: e.clientX, y: e.clientY, html: <><b>{MONTHS[i]}</b><br/>{v}× the yearly average</> })} onMouseLeave={() => onTip(null)}/>
      <text x={L + i * bw + bw / 2} y={H - 10} textAnchor="middle">{MONTHS[i]}</text>
      <text x={L + i * bw + bw / 2} y={y(v) - 5} textAnchor="middle">{v.toFixed(2)}</text>
    </g>)}
  </svg>
}

export default function Forecast({ id, onSelect }: { id: string; onSelect: (id: string) => void }) {
  const c = forecastCommunity(id)
  const chart = useRef<HTMLHeadingElement>(null)
  const [tip, setTip] = useState<Tip>(null)
  // what-if inputs, reseeded when the community changes
  const [seedId, setSeedId] = useState(c.id)
  const [wi, setWi] = useState({ month: meta.nextMonth, lag1: c.lag1, mean: c.meanLag13, poct: c.poctNext, pop: c.population })
  if (seedId !== c.id) { setSeedId(c.id); setWi(w => ({ ...w, lag1: c.lag1, mean: c.meanLag13, poct: c.poctNext, pop: c.population })) }
  const mu = predictMean(model.coef, wi.month, Math.max(0, wi.lag1), Math.max(0, wi.mean), wi.poct, Math.max(1, wi.pop))
  const iv = Number.isFinite(mu) && mu > 0 ? interval(mu, model.alpha) : null
  const rows = c.counts.map((v, m) => ({ m, v, b: c.backtest[m] })).filter(r => r.m >= c.firstMonth).reverse()
  const e = metrics.maeSameRows, cl = metrics.classification
  const clRows = [['model', 'Model (negative binomial)'], ['seasonal_rate', 'Population × calendar-month rate'], ['last_month', 'Repeat last month'], ['always_high', 'Always predict high']] as const
  const num = (v: string, set: (n: number) => void) => ({ value: v, onChange: (ev: React.ChangeEvent<HTMLInputElement>) => set(Number(ev.target.value)) })

  return <div className="fc">
    <p className="fc-banner">The model uses complete months through <b>{monthLabel(meta.lastComplete)}</b> to forecast <b>{monthLabel(meta.nextMonth)}</b>. It excludes partial-month observations. Surveillance filters do not change the fitted model.</p>

    <section className="fc-card" aria-labelledby="fc-h-chart">
      <h2 id="fc-h-chart" ref={chart} tabIndex={-1}>Community forecast</h2>
      <div className="fc-row">
        <label>Community<select value={c.id} onChange={ev => onSelect(ev.target.value)}>{communitiesByName.map(x => <option key={x.id} value={x.id}>{x.name} ({x.id} · {x.region})</option>)}</select></label>
        <span className="fc-muted">{c.regionName} · Population {c.population.toLocaleString('en-AU')} · PoCT start {c.poctStart ?? 'none'}</span>
      </div>
      <p className="fc-result" aria-live="polite">{monthLabel(meta.nextMonth)} forecast for {c.name} · <b>{f1(c.next.mu)}</b> positive tests
        <span className="fc-muted"> · 80% range {range(c.next.lo80, c.next.hi80)} · 95% range {range(c.next.lo95, c.next.hi95)}</span>
      </p>
      <div className="of-chart-scroll fc-history" tabIndex={0} role="region" aria-label="Monthly positive tests and prediction ranges">
        <Chart c={c} onTip={setTip}/>
      </div>
      <div className="fc-legend">
        <span><i className="fc-sw fc-sw-actual"/>Observed positive tests</span>
        <span><i className="fc-sw fc-sw-mean"/>Model estimate</span><span><i className="fc-sw fc-sw-80"/>80% range</span><span><i className="fc-sw fc-sw-95"/>95% range</span>
        <span><Diamond size={11}/> {monthLabel(meta.nextMonth)} forecast</span><span><ArrowUp size={11}/>/<ArrowDown size={11}/> Outside 95% range</span>
      </div>
      <details><summary>View data as a table</summary><div className="fc-scroll"><table><thead><tr><th>Month</th><th className="n">Observed</th><th className="n">Expected</th><th className="n">80% range</th><th className="n">95% range</th></tr></thead><tbody>
        <tr className="fc-prediction"><td>{shortMonth(meta.nextMonth)} (forecast)</td><td className="n">–</td><td className="n">{f1(c.next.mu)}</td><td className="n">{range(c.next.lo80, c.next.hi80)}</td><td className="n">{range(c.next.lo95, c.next.hi95)}</td></tr>
        {rows.map(r => <tr key={r.m}><td>{shortMonth(r.m)}</td><td className="n">{r.v}</td><td className="n">{r.b ? f1(r.b.mu) : '–'}</td><td className="n">{r.b ? range(r.b.lo80, r.b.hi80) : '–'}</td><td className="n">{r.b ? range(r.b.lo95, r.b.hi95) : '–'}</td></tr>)}
      </tbody></table></div></details>
    </section>

    <section className="fc-card" aria-labelledby="fc-h-metrics">
      <h2 id="fc-h-metrics">Backtest across all communities</h2>
      <p className="fc-muted">Scored out-of-sample on the last 12 complete months ({monthLabel(meta.holdoutStart)} to {monthLabel(meta.lastComplete)}), one month ahead, {metrics.holdoutRows} community-months.</p>
      <div className="fc-stats">
        <div><b>{e.model.toFixed(2)}</b><span>Mean absolute error: model (positives per community-month)</span></div>
        <div><b>{e.seasonal_rate.toFixed(2)}</b><span>Baseline: population × average rate for that calendar month</span></div>
        <div><b>{e.last_month.toFixed(2)}</b><span>Baseline: repeat last month</span></div>
        <div><b>{e.seasonal_naive.toFixed(2)}</b><span>Baseline: same month last year</span></div>
        <div><b>{Math.round(metrics.cover80 * 100)}% / {Math.round(metrics.cover95 * 100)}%</b><span>Observed counts inside the 80% / 95% range</span></div>
      </div>
    </section>

    <section className="fc-card" aria-labelledby="fc-h-alerts">
      <h2 id="fc-h-alerts">Communities outside their expected range</h2>
      <p className="fc-muted">{monthLabel(meta.lastComplete)} · Observed counts outside the model’s 95% prediction range for that month. Check local records and testing volume before interpreting a difference.</p>
      {flagged.length ? <div className="fc-scroll"><table><thead><tr><th>Community</th><th>Status</th><th className="n">Observed</th><th className="n">Expected</th><th className="n">80% range</th><th className="n">95% range</th></tr></thead><tbody>
        {flagged.map(f => { const b = f.backtest[meta.lastComplete]; return <tr key={f.id}>
          <td><button className="fc-link" onClick={() => { onSelect(f.id); chart.current?.focus() }}>{f.name}</button> <span className="fc-muted">{f.region}</span></td>
          <td><span className="fc-tag">{f.flag === 'above' ? <><ArrowUp size={12}/> Above range</> : <><ArrowDown size={12}/> Below range</>}</span></td>
          <td className="n">{f.counts[meta.lastComplete]}</td><td className="n">{f1(b.mu)}</td><td className="n">{range(b.lo80, b.hi80)}</td><td className="n">{range(b.lo95, b.hi95)}</td></tr> })}
      </tbody></table></div> : <p>No community was outside its 95% range in the latest complete month.</p>}
    </section>

    <section className="fc-card" aria-labelledby="fc-h-season">
      <h2 id="fc-h-season">Learned seasonal pattern</h2>
      <p className="fc-muted">Expected activity by calendar month relative to the yearly average (1.0).</p>
      <div className="of-chart-scroll" tabIndex={0} role="region" aria-label="Seasonal index"><Seasonal onTip={setTip}/></div>
    </section>

    <details className="fc-card fc-more">
      <summary>Classification scores and what-if forecast</summary>
      <section className="fc-card" aria-labelledby="fc-h-class">
      <h2 id="fc-h-class">Was the count above the community median?</h2>
      <p className="fc-muted">These scores apply only to a separate yes/no test of the {metrics.holdoutRows} predictions. Did the count exceed that community’s median before the holdout? {Math.round(cl.share_high * 100)}% of months were high, so always answering "not high" would be right {Math.round((1 - cl.share_high) * 100)}% of the time.</p>
      <div className="fc-scroll"><table><thead><tr><th>Method</th><th className="n">Accuracy</th><th className="n">Precision</th><th className="n">Recall</th><th className="n">F1</th><th className="n">TP</th><th className="n">FP</th><th className="n">FN</th><th className="n">TN</th></tr></thead><tbody>
        {clRows.map(([k, name]) => { const r = cl[k]; return <tr key={k}><td>{name}</td><td className="n">{(r.accuracy * 100).toFixed(1)}%</td><td className="n">{(r.precision * 100).toFixed(1)}%</td><td className="n">{(r.recall * 100).toFixed(1)}%</td><td className="n">{r.f1.toFixed(3)}</td><td className="n">{r.tp}</td><td className="n">{r.fp}</td><td className="n">{r.fn}</td><td className="n">{r.tn}</td></tr> })}
      </tbody></table></div>
      <p className="fc-muted">TP = predicted high and was high, FP = predicted high but was not, FN = missed a high month, TN = correctly predicted not high. The count model and the seasonal-rate baseline had similar mean absolute errors in this synthetic trial.</p>
    </section>

    <section className="fc-card" aria-labelledby="fc-h-whatif">
      <h2 id="fc-h-whatif">What-if forecast</h2>
      <p className="fc-muted">Start from {c.name} and change the inputs for one hypothetical month. Later months use the values you enter. These scenarios never change observations or reports.</p>
      <div className="fc-row">
        <label>Target month<select value={wi.month} onChange={ev => setWi({ ...wi, month: Number(ev.target.value) })}>{Array.from({ length: 12 }, (_, k) => meta.nextMonth + k).map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></label>
        <label>Positives last month<input type="number" min={0} step={1} {...num(String(wi.lag1), n => setWi({ ...wi, lag1: n }))}/></label>
        <label>Average of last 3 months<input type="number" min={0} step={0.5} {...num(String(wi.mean), n => setWi({ ...wi, mean: n }))}/></label>
        <label>PoCT active<select value={wi.poct} onChange={ev => setWi({ ...wi, poct: Number(ev.target.value) })}><option value={1}>Yes</option><option value={0}>No</option></select></label>
        <label>Population<input type="number" min={1} step={100} {...num(String(wi.pop), n => setWi({ ...wi, pop: n }))}/></label>
      </div>
      <p className="fc-result" aria-live="polite">{iv && Number.isFinite(iv.hi95) ? <>Expected <b>{f1(mu)}</b> positive tests in {monthLabel(wi.month)} <span className="fc-muted">(80% range {range(iv.lo80, iv.hi80)}, 95% range {range(iv.lo95, iv.hi95)})</span></> : 'Choose smaller inputs to calculate a prediction range.'}</p>
      <p className="fc-muted">Seasonal index for {MONTHS[wi.month % 12]} · {model.seasonalIndex[wi.month % 12]}. Last month's count has a small effect in this dataset (coefficient {model.coef[5]}); population and season do most of the work.</p>
    </section>
    </details>

    <section className="fc-card">
      <h2>Method and limits</h2>
      <ul className="fc-muted">
        <li>Negative-binomial regression of monthly positive-test counts ({meta.target}), with population as the exposure. Predictors are the month of year (two harmonics), last month's count, the 3-month average and whether PoCT has started.</li>
        <li>The backtest fits coefficients before {monthLabel(meta.holdoutStart)} and uses observed lags for each of the next 12 months. The {monthLabel(meta.nextMonth)} forecast refits on all complete months. Ranges are 80% and 95% prediction intervals and ignore uncertainty in the coefficients.</li>
        <li>Counts reflect positive first results among people tested. They cannot establish prevalence or community risk. A flag prompts a review of the records.</li>
        <li>The trial communities and seasonal pattern are synthetic. These estimates cannot support diagnosis, triage or policy decisions.</li>
      </ul>
    </section>
    {tip && <div className="fc-tip" role="tooltip" style={{ left: Math.max(4, Math.min(tip.x + 12, window.innerWidth - 250)), top: Math.max(4, Math.min(tip.y + 12, window.innerHeight - 160)) }}>{tip.html}</div>}
  </div>
}
