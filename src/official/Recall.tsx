import { useMemo, useState } from 'react'
import raw from './recallData.json'
import forecast from './forecastData.json'
import { MONTHS, type ForecastData } from './forecastModel'

type Person = { id: string; age: number; sev: string; recentArf: boolean; risk: number; last6: string; lastGiven: string | null; nextDue: string }
type Rate = { label: string; n: number; missRate: number }
type Recall = {
  snapshot: string
  model: { auc: number; aucMissedLastTwo: number; aucMissedLast: number; baseMissRate: number; topDecileMissRate: number; trainRows: number; testRows: number; trainEnd: string; testStart: string }
  evidence: { byHistory: Rate[]; bySeverity: Rate[] }
  summary: { active: number; highRisk: number; highRiskSevere: number; neverGiven: number; lapsedHigh: number }
  communities: { id: string; name: string; regionName: string; active: number; highRisk: number; lapsedCount: number; neverCount: number; lapsed: Person[]; never: Person[] }[]
}
const R = raw as unknown as Recall
const F = forecast as unknown as ForecastData
const n0 = (n: number) => n.toLocaleString('en-AU')
const pct = (v: number) => `${Math.round(v * 100)}%`
const DOSE: Record<string, string> = { G: 'Given', L: 'Given late', M: 'Missed' }

function Bars({ rows, hot }: { rows: Rate[]; hot?: string }) {
  return <div>{rows.map(r => <div key={r.label} className="st-hbar st-hbar-wide"><span>{r.label}</span><i style={{ width: `${r.missRate * 100}%` }} className={r.label === hot ? 'hot' : ''}/><b>{pct(r.missRate)}</b></div>)}</div>
}

function RealList() {
  const best = useMemo(() => [...R.communities].sort((a, b) => b.lapsedCount - a.lapsedCount)[0].id, [])
  const [id, setId] = useState(best)
  const [group, setGroup] = useState<'lapsed' | 'never'>('lapsed')
  const c = R.communities.find(x => x.id === id)!
  const list = group === 'lapsed' ? c.lapsed : c.never
  const idx = (k: number) => F.model.seasonalIndex[(F.meta.nextMonth + k) % 12]
  const season = [0, 1, 2].map(idx).reduce((a, b) => a + b, 0) / 3
  const seasonMonths = [0, 1, 2].map(k => MONTHS[(F.meta.nextMonth + k) % 12])
  const m = R.model

  return <div>
    <div className="st-callout">
      <div>The next three months ({seasonMonths[0]}–{seasonMonths[2]}) run at <b>{season.toFixed(2)}×</b> the average Strep A activity. Of {n0(R.summary.active)} people still on injections, <b>{n0(R.summary.highRisk)}</b> are likely to miss their next one, including {n0(R.summary.highRiskSevere)} with severe RHD. {n0(R.summary.lapsedHigh)} of them have had injections before and lapsed, and {n0(R.summary.neverGiven)} people have never had one recorded.</div>
    </div>
    <div className="st-row">
      <label>Community<select value={id} onChange={e => setId(e.target.value)}>{R.communities.map(x => <option key={x.id} value={x.id}>{x.name} ({x.lapsedCount} lapsed, {x.neverCount} never given)</option>)}</select></label>
      <label>Show<select value={group} onChange={e => setGroup(e.target.value as 'lapsed' | 'never')}><option value="lapsed">Lapsed: had injections, now missing them</option><option value="never">Never given an injection</option></select></label>
    </div>
    <div className="st-scroll"><table className="st-recall"><caption className="st-muted">Top 10 {group === 'lapsed' ? 'lapsed' : 'never-treated'} people in {c.name}, as of {R.snapshot}. Ordered by risk, then RHD severity, then a recent ARF episode.</caption>
      <thead><tr><th>Person</th><th className="n">Age</th><th>RHD</th><th>Risk of missing the next dose</th><th>Last 6 doses (oldest to newest)</th><th>Last dose given</th></tr></thead>
      <tbody>{list.map(p => <tr key={p.id}>
        <td><b>{p.id}</b>{p.recentArf && <span className="st-chip">ARF in last 2 years</span>}</td><td className="n">{p.age}</td><td>{p.sev}</td>
        <td><span className="st-risk"><i style={{ width: `${p.risk * 100}%` }}/></span> <b>{pct(p.risk)}</b></td>
        <td><span className="st-doses" role="img" aria-label={p.last6.split('').map(ch => DOSE[ch]).join(', ')}>{p.last6.split('').map((ch, i) => <i key={i} className={'d' + ch} title={DOSE[ch]}>{ch === 'M' ? '✕' : ch === 'L' ? 'L' : '✓'}</i>)}</span></td>
        <td>{p.lastGiven ?? 'never'}</td></tr>)}</tbody></table></div>
    <p className="st-muted">Person IDs are synthetic. The list suggests who to contact first. Clinic staff decide who to call, and nothing is changed automatically.</p>

    <div className="st-two">
      <div><h3>Chance of missing the next injection, by recent history</h3><Bars rows={R.evidence.byHistory} hot="Last two doses missed"/>
        <p className="st-muted">Dose history is a strong signal, so the model uses it.</p></div>
      <div><h3>… by RHD severity</h3><Bars rows={R.evidence.bySeverity} hot="Severe RHD"/>
        <p className="st-muted">People with severe RHD miss injections about as often as people with no RHD diagnosis. Those with the most to lose are not better protected.</p></div>
    </div>

    <div className="st-score">
      <div><b>{m.auc.toFixed(2)}</b><span>Model AUC</span><small>vs {m.aucMissedLastTwo.toFixed(2)} for "missed the last two"</small></div>
      <div><b>{pct(m.topDecileMissRate)}</b><span>missed in the model's top 10%</span><small>vs {pct(m.baseMissRate)} of all doses</small></div>
      <p className="st-muted">Logistic regression on dose history, age, RHD severity and time since the last dose. Fitted on {n0(m.trainRows)} doses before 2023 and scored on {n0(m.testRows)} doses from 2024 onward. The data is synthetic and patients in it keep a steady habit, which makes the pattern easier to learn than it would be in real clinics.</p>
    </div>
  </div>
}

export default function RecallList() { return <RealList/> }
