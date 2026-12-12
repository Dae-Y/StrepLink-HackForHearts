import { useState, type ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import story from './storyData.json'
import { forecast as F, flagged } from './forecastRelease'
import StrepMap from './StrepMap'
import { MONTHS, monthLabel } from './forecastModel'
import './story.css'

type Story = {
  trial: { visits: number; participants: number; tests: number; positives: number; treatedPositives: number; participantsLinkedToRegister: number }
  funnel: { patients: number; deaths: number; arfEpisodes: number; arfFirst: number; arfRecurrent: number; arfLinkedToStrepA: number; arfLinkedPositive: number
    rhd: number; rhdSeverity: Record<string, number>; echos: number; echosSevere: number; surgeries: number }
  seasonal: { arfIndex: number[] }
  arfByAge: { band: string; n: number }[]
  arfRate: { year: number; per100k: number }[]
  prophylaxis: { given: number; missed: number; doses: number; adherence2025: number; patients2025: number; metTarget2025: number
    regions: { id: string; name: string; adherence2025: number }[] }
  initiatives: { id: string; name: string; regions: string[]; start: string; effectOn: string; before?: number; after?: number }[]
}
const S: Story = story
const n0 = (n: number) => n.toLocaleString('en-AU')

function Tile({ value, label, note }: { value: string; label: string; note?: string }) {
  return <div className="st-tile"><b>{value}</b><span>{label}</span>{note && <small>{note}</small>}</div>
}
function Section({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return <section className="st-card" aria-labelledby={`st-h${n}`}><h2 id={`st-h${n}`}><span className="st-n">{n}</span>{title}</h2>{children}</section>
}

function SeasonChart() {
  const W = 760, H = 250, L = 38, R = 120, T = 14, B = 28
  const strep = F.model.seasonalIndex, arf = S.seasonal.arfIndex
  const lo = 0.6, hi = 1.4, x = (i: number) => L + (i / 11) * (W - L - R), y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B)
  const path = (a: number[]) => a.map((v, i) => `${i ? 'L' : 'M'}${x(i)} ${y(v)}`).join(' ')
  const [tip, setTip] = useState<number | null>(null)
  return <div>
    <div className="of-chart-scroll" tabIndex={0} role="region" aria-label="Monthly seasonal indices">
    <svg viewBox={`0 0 ${W} ${H}`} className="st-svg" role="img" aria-label={`Seasonal index by month. Strep A positives peak in ${MONTHS[strep.indexOf(Math.max(...strep))]} at ${Math.max(...strep)}; ARF onsets peak in ${MONTHS[arf.indexOf(Math.max(...arf))]} at ${Math.max(...arf)}.`}>
      {[0.6, 0.8, 1, 1.2, 1.4].map(v => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className={v === 1 ? 'st-ref' : 'st-grid'}/><text x={L - 6} y={y(v) + 4} textAnchor="end">{v}</text></g>)}
      {MONTHS.map((m, i) => <text key={m} x={x(i)} y={H - 8} textAnchor="middle">{m}</text>)}
      <path d={path(arf)} className="st-line st-arf"/><path d={path(strep)} className="st-line st-strep"/>
      {MONTHS.map((_, i) => <g key={i}><circle cx={x(i)} cy={y(arf[i])} r={3} className="st-dot st-arf-d"/><circle cx={x(i)} cy={y(strep[i])} r={3} className="st-dot st-strep-d"/>
        <rect x={x(i) - 16} y={T} width={32} height={H - T - B} fill="transparent" onMouseEnter={() => setTip(i)} onMouseLeave={() => setTip(null)}/></g>)}
      <text x={x(11) + 10} y={y(strep[11]) - 4} className="st-lbl">Strep A positives</text>
      <text x={x(11) + 10} y={y(arf[11]) + 14} className="st-lbl">ARF onsets</text>
      {tip !== null && <g><line x1={x(tip)} x2={x(tip)} y1={T} y2={H - B} className="st-cross"/>
        <text x={Math.min(x(tip) + 8, W - R - 120)} y={T + 12} className="st-tip">{MONTHS[tip]}: Strep A {strep[tip].toFixed(2)}×, ARF {arf[tip].toFixed(2)}×</text></g>}
    </svg>
    </div>
    <div className="st-legend"><span><i className="st-sw st-strep"/>Strep A positives (trial, 2023–25, learned seasonal index)</span><span><i className="st-sw st-arf"/>ARF onsets (register, 2010–25)</span></div>
    <details><summary>View as table</summary><table><thead><tr><th>Month</th><th className="n">Strep A positives</th><th className="n">ARF onsets</th></tr></thead><tbody>
      {MONTHS.map((m, i) => <tr key={m}><td>{m}</td><td className="n">{strep[i].toFixed(2)}×</td><td className="n">{arf[i].toFixed(2)}×</td></tr>)}</tbody></table></details>
  </div>
}

function Adherence() {
  const rows = S.prophylaxis.regions
  const mark: Record<string, string> = {}
  for (const i of S.initiatives) if (i.effectOn === 'adherence') for (const r of i.regions) mark[r] = i.name
  const W = 760, rh = 17, L = 150, R = 190, T = 8, H = rows.length * rh + T + 24, x = (v: number) => L + (v / 100) * (W - L - R)
  return <svg viewBox={`0 0 ${W} ${H}`} className="st-svg" role="img" aria-label="Share of scheduled prophylaxis doses given in 2025 by region, against an 80% target.">
    {rows.map((r, i) => { const hot = Boolean(mark[r.id]), yy = T + i * rh; return <g key={r.id}>
      <text x={L - 8} y={yy + 12} textAnchor="end" className={hot ? 'st-b' : ''}>{r.name}</text>
      <rect x={L} y={yy + 2} width={x(r.adherence2025) - L} height={rh - 5} rx={2} className={hot ? 'st-bar-hot' : 'st-bar'}/>
      <text x={x(r.adherence2025) + 5} y={yy + 12} className={hot ? 'st-b' : ''}>{r.adherence2025.toFixed(0)}%{hot ? ' · ' + mark[r.id] : ''}</text></g> })}
    <line x1={x(80)} x2={x(80)} y1={T - 2} y2={T + rows.length * rh} className="st-target"/>
    <text x={x(80)} y={H - 6} textAnchor="middle">80% target</text>
    {[0, 25, 50, 75, 100].map(v => <text key={v} x={x(v)} y={H - 6} textAnchor="middle" opacity={v === 75 ? 0 : 1}>{v}%</text>)}
  </svg>
}

export default function Story({ onOpenForecast, onOpenForecastPage }: { onOpenForecast: (id: string) => void; onOpenForecastPage: () => void }) {
  const f = S.funnel, p = S.prophylaxis
  const nextTotal = F.communities.reduce((a, c) => a + c.next.mu, 0)
  const ageTop = S.arfByAge.reduce((a, b) => (b.n > a.n ? b : a))
  const share = Math.round((100 * ageTop.n) / f.arfEpisodes)
  const inits = S.initiatives.filter(i => i.effectOn === 'adherence')
  const regionName = (id: string) => p.regions.find(r => r.id === id)?.name ?? id
  const first = S.arfRate[0], last = S.arfRate[S.arfRate.length - 1]

  return <div className="st">
    <p className="st-banner">All communities and results are fictional. These national summaries use the bundled release independently of Surveillance filters. Communities decide how their own information is interpreted and shared.</p>

    <Section n={1} title="Seasonal patterns in Strep A testing and acute rheumatic fever">
      <p className="st-muted">Compare the model’s seasonal index with recorded acute rheumatic fever (ARF) onsets relative to their yearly average (1.0). The series cover different periods and cannot establish cause.</p>
      <SeasonChart/>
      <div className="st-callout">
        <div><b>{nextTotal.toFixed(0)}</b> positive tests forecast across {F.communities.length} communities for {monthLabel(F.meta.nextMonth)}.
          In {monthLabel(F.meta.lastComplete)}, {flagged.length} {flagged.length === 1 ? 'community fell' : 'communities fell'} outside the 95% prediction range.
          Mean absolute error in the backtest was {F.metrics.maeSameRows.model.toFixed(2)} positives per community-month compared with {F.metrics.maeSameRows.last_month.toFixed(2)} for repeating last month.</div>
        <button className="st-btn" onClick={onOpenForecastPage}>Open the forecast <ArrowRight size={15}/></button>
      </div>
    </Section>

    <Section n={2} title="Where positive tests are recorded">
      <p className="st-muted">Explore observed results through {monthLabel(F.meta.lastComplete)}. Select a community on the map or list to see its history and open its forecast. The {F.communities.length} locations are illustrative.</p>
      <StrepMap onOpenForecast={onOpenForecast} height={400}/>
    </Section>

    <Section n={3} title="Trial tests and rheumatic heart disease (RHD) records">
      <p className="st-muted">These counts describe different records and periods. They cannot show whether individual trial participants progressed to heart disease.</p>
      <div className="st-path" role="list">
        <div role="listitem"><Tile value={n0(S.trial.positives)} label="Strep A positives" note={`of ${n0(S.trial.tests)} tests, ${n0(S.trial.treatedPositives)} treated`}/></div>
        <div role="listitem"><Tile value={n0(f.arfEpisodes)} label="ARF episodes on the register" note={`${n0(f.arfRecurrent)} recurrent · ${f.arfLinkedToStrepA} linked to a trial visit`}/></div>
        <div role="listitem"><Tile value={n0(f.rhd)} label="RHD diagnoses" note={`${n0(f.rhdSeverity.Severe)} severe`}/></div>
        <div role="listitem"><Tile value={n0(f.surgeries)} label="valve surgeries" note={`${n0(f.echos)} echocardiograms recorded`}/></div>
      </div>
      <p className="st-muted">{f.arfLinkedPositive} of the {f.arfLinkedToStrepA} ARF episodes that link back to a trial visit had a positive Strep A result at that visit. Only {n0(S.trial.participantsLinkedToRegister)} of {n0(S.trial.participants)} trial participants link to the register, so most downstream cases cannot be traced.</p>
      <div className="st-two">
        <div><h3>ARF onset age</h3>
          {S.arfByAge.map(a => <div key={a.band} className="st-hbar"><span>{a.band}</span><i style={{ width: `${(100 * a.n) / ageTop.n}%` }} className={a.band === ageTop.band ? 'hot' : ''}/><b>{n0(a.n)}</b></div>)}
          <p className="st-muted">{share}% of episodes start at ages {ageTop.band}.</p></div>
        <div><h3>Recorded ARF rate in the synthetic Indigenous population</h3>
          <div className="st-big">{last.per100k}<small> per 100,000 in {last.year}</small></div>
          <p className="st-muted">It was {first.per100k} per 100,000 in {first.year}. {n0(f.patients)} people are on the register and {f.deaths} have died.</p></div>
      </div>
    </Section>

    <Section n={4} title="Scheduled prophylaxis doses by region">
      <p className="st-muted">Share of scheduled injections given in 2025, by region. {n0(p.metTarget2025)} of {n0(p.patients2025)} people ({Math.round((100 * p.metTarget2025) / p.patients2025)}%) reached the 80% target, and {p.adherence2025.toFixed(0)}% of scheduled doses were given overall.</p>
      <div className="of-chart-scroll" tabIndex={0} role="region" aria-label="Scheduled doses by region"><Adherence/></div>
      <div className="st-inits">
        {inits.map(i => <div key={i.id} className="st-init"><b>{i.before?.toFixed(0)}% → {i.after?.toFixed(0)}%</b><span>{i.name} · {i.regions.map(regionName).join(', ')} · from {i.start.slice(0, 7)}</span></div>)}
      </div>
      <p className="st-muted">The programme figures compare doses given as a share of scheduled doses before and after the start year, excluding that year. The comparison has no control group and cannot establish a programme effect.</p>
    </Section>

    <p className="st-muted">Sources include trial visits, tests, treatment and participants, the synthetic register, ARF episodes, RHD diagnoses, echocardiograms, surgery, prophylaxis doses and adherence, monthly counts, population, age bands, regions, communities and initiatives.</p>
  </div>
}
