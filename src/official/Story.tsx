import { useMemo, useState, type ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import story from './storyData.json'
import forecast from './forecastData.json'
import StrepMap from './StrepMap'
import RecallList from './Recall'
import { MONTHS, type ForecastData } from './forecastModel'
import { reachTarget, type Pair } from './play'
import './story.css'

type Story = {
  trial: { visits: number; participants: number; tests: number; positives: number; treatedPositives: number; participantsLinkedToRegister: number }
  funnel: { patients: number; deaths: number; arfEpisodes: number; arfFirst: number; arfRecurrent: number; arfLinkedToStrepA: number; arfLinkedPositive: number
    rhd: number; rhdSeverity: Record<string, number>; echos: number; echosSevere: number; surgeries: number }
  seasonal: { arfIndex: number[] }
  arfByAge: { band: string; n: number }[]
  arfRate: { year: number; per100k: number }[]
  prophylaxis: { given: number; missed: number; doses: number; adherence2025: number; patients2025: number; metTarget2025: number
    regions: { id: string; name: string; adherence2025: number; pairs: Pair[] }[] }
  initiatives: { id: string; name: string; regions: string[]; start: string; effectOn: string; before?: number; after?: number }[]
}
const S = story as unknown as Story
const F = forecast as unknown as ForecastData
const n0 = (n: number) => n.toLocaleString('en-AU')

function Panel({ n, title, lead, children }: { n: number; title: string; lead?: string; children: ReactNode }) {
  return <section className="st-panel" role="tabpanel" id={`st-p${n}`} aria-labelledby={`st-t${n}`}><h2 id={`st-h${n}`}><mark>{title}</mark></h2>{lead && <p className="st-lead">{lead}</p>}{children}</section>
}

function SeasonChart({ pick }: { pick: number | null }) {
  const W = 760, H = 240, L = 36, R = 118, T = 12, B = 26
  const strep = F.model.seasonalIndex, arf = S.seasonal.arfIndex
  const lo = 0.6, hi = 1.4, x = (i: number) => L + (i / 11) * (W - L - R), y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B)
  const path = (a: number[]) => a.map((v, i) => `${i ? 'L' : 'M'}${x(i)} ${y(v)}`).join(' ')
  const peak = strep.indexOf(Math.max(...strep))
  return <div>
    <svg viewBox={`0 0 ${W} ${H}`} className="st-svg" role="img" aria-label={`Seasonal index by month. Strep A positives peak in ${MONTHS[peak]} at ${strep[peak]}; ARF onsets peak in ${MONTHS[arf.indexOf(Math.max(...arf))]}.`}>
      {pick !== null && <rect x={x(pick) - 16} y={T} width={32} height={H - T - B} className="st-pick"/>}
      {[0.6, 0.8, 1, 1.2, 1.4].map(v => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className={v === 1 ? 'st-ref' : 'st-grid'}/><text x={L - 6} y={y(v) + 4} textAnchor="end">{v}</text></g>)}
      {MONTHS.map((m, i) => <text key={m} x={x(i)} y={H - 8} textAnchor="middle" className={i === peak ? 'st-b' : ''}>{m}</text>)}
      <path d={path(arf)} className="st-line st-arf"/><path d={path(strep)} className="st-line st-strep"/>
      {MONTHS.map((_, i) => <g key={i}><circle cx={x(i)} cy={y(arf[i])} r={3} className="st-arf-d"/><circle cx={x(i)} cy={y(strep[i])} r={3} className="st-strep-d"/></g>)}
      <text x={x(11) + 10} y={y(strep[11]) - 4} className="st-lbl">Strep A positives</text>
      <text x={x(11) + 10} y={y(arf[11]) + 14} className="st-lbl">ARF onsets</text>
    </svg>
    <p className="st-small">Blue: Strep A positives in the trial, 2023–25. Orange: ARF onsets on the register, 2010–25. 1.0 is the yearly average.</p>
  </div>
}

function SeasonView() {
  const strep = F.model.seasonalIndex, arf = S.seasonal.arfIndex
  const peak = strep.indexOf(Math.max(...strep)), trough = strep.indexOf(Math.min(...strep))
  const [pick, setPick] = useState<number>(peak)
  return <div>
    <p className="st-lead">Both series are shown as an index, where 1.0 is the average month. Strep A positives are lowest in {MONTHS[trough]} ({strep[trough].toFixed(2)}) and highest in {MONTHS[peak]} ({strep[peak].toFixed(2)}). ARF onsets follow the same shape.</p>
    <SeasonChart pick={pick}/>
    <div className="st-months" role="group" aria-label="Inspect a month">{MONTHS.map((m, i) => <button key={m} className={'st-chip-btn' + (pick === i ? ' on' : '')} aria-pressed={pick === i} onClick={() => setPick(i)}>{m}</button>)}</div>
    <p className="st-readout"><b>{MONTHS[pick]}</b>: Strep A positives at {strep[pick].toFixed(2)}× the average, ARF onsets at {arf[pick].toFixed(2)}×.</p>
  </div>
}

function InjectionSlider() {
  const [region, setRegion] = useState('all')
  const [extra, setExtra] = useState(0)
  const pairs = useMemo(() => (region === 'all' ? S.prophylaxis.regions.flatMap(r => r.pairs) : S.prophylaxis.regions.find(r => r.id === region)!.pairs), [region])
  const base = useMemo(() => reachTarget(pairs, 0), [pairs])
  const now = reachTarget(pairs, extra)
  const lit = Math.round(now.share * 100), was = Math.round(base.share * 100)
  const nurse = S.initiatives.find(i => i.name.startsWith('Outreach'))
  return <div>
    <div className="st-row">
      <label>Region<select value={region} onChange={e => setRegion(e.target.value)}><option value="all">Every region</option>{S.prophylaxis.regions.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
    </div>
    <label className="st-slide">Scenario: each person receives up to <b>{extra}</b> more of the injections they missed in 2025
      <input type="range" min={0} max={8} value={extra} onChange={e => setExtra(Number(e.target.value))}/></label>
    <div className="st-dotsrow">
      <div className="st-dots" role="img" aria-label={`${lit} out of 100 people reach the 80% target`}>{Array.from({ length: 100 }, (_, i) => <i key={i} className={i < was ? 'base' : i < lit ? 'new' : ''}/>)}</div>
      <div className="st-dotsnote">
        <div className="st-huge">{lit}%</div>
        <p>of people reach the 80% target{extra > 0 && <> (currently {was}%). <b>{n0(now.met - base.met)}</b> more people would reach it.</>}</p>
        <p className="st-small">Each dot is 1 in 100 people. Dark dots already reach the target; highlighted dots are the people the scenario moves over the line.</p>
      </div>
    </div>
    <p className="st-small">This is plain arithmetic on the 2025 injection counts, not a forecast. Real outreach will not work this neatly.{nurse && nurse.before !== undefined && ` For scale: the outreach nurses in ${S.prophylaxis.regions.find(r => r.id === nurse.regions[0])?.name} lifted adherence from ${nurse.before.toFixed(0)}% to ${nurse.after?.toFixed(0)}% (not a controlled comparison).`}</p>
  </div>
}

const TABS = [[1, 'Seasonality'], [2, 'Map'], [3, 'Path to heart disease'], [4, 'Protection gap'], [5, 'Recall list']] as const

export default function Story({ onOpenForecast, onOpenForecastPage }: { onOpenForecast: (id: string) => void; onOpenForecastPage: () => void }) {
  const [tab, setTab] = useState(1)
  const f = S.funnel
  const nextTotal = F.communities.reduce((a, c) => a + c.next.mu, 0)
  const flagged = F.communities.filter(c => c.flag).length
  const ageTop = S.arfByAge.reduce((a, b) => (b.n > a.n ? b : a))
  const last = S.arfRate[S.arfRate.length - 1], first = S.arfRate[0]

  return <div className="st">
    <p className="st-note">All numbers here are synthetic and made up for the hackathon. They show a method, not real people or places.</p>
    <div className="st-tabs" role="tablist" aria-label="Story sections" onKeyDown={e => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
      if (!step) return
      e.preventDefault()
      const next = ((tab - 1 + step + TABS.length) % TABS.length) + 1
      setTab(next)
      requestAnimationFrame(() => document.getElementById(`st-t${next}`)?.focus())
    }}>
      {TABS.map(([n, label]) => <button key={n} role="tab" id={`st-t${n}`} aria-selected={tab === n} aria-controls={`st-p${n}`} tabIndex={tab === n ? 0 : -1} onClick={() => setTab(n)}>{label}</button>)}
    </div>

    {tab === 1 && <Panel n={1} title="Strep A and rheumatic fever follow the same seasonal pattern">
      <SeasonView/>
      <div className="st-aside">
        <p>Next month ({F.meta.nextLabel}) the forecast expects about <b>{nextTotal.toFixed(0)}</b> positive tests across {F.communities.length} communities, and {flagged} {flagged === 1 ? 'is' : 'are'} already above {flagged === 1 ? 'its' : 'their'} usual range.</p>
        <button className="st-btn" onClick={onOpenForecastPage}>Open the forecast <ArrowRight size={15}/></button>
      </div>
    </Panel>}

    {tab === 2 && <Panel n={2} title="Where positive tests are recorded" lead="Select a month on the trend line to update the map, and select a community to see its detail. The places are invented.">
      <StrepMap onOpenForecast={onOpenForecast} height={400}/>
    </Panel>}

    {tab === 3 && <Panel n={3} title="From a sore throat to a lifelong heart condition">
      <div className="st-path" role="list">
        <div role="listitem"><b>{n0(S.trial.positives)}</b><span>Strep A positives in the trial</span><small>{n0(S.trial.treatedPositives)} were treated</small></div><ArrowRight className="st-arrow" size={20} aria-hidden="true"/>
        <div role="listitem"><b>{n0(f.arfEpisodes)}</b><span>ARF episodes on the register</span><small>{n0(f.arfRecurrent)} were repeats</small></div><ArrowRight className="st-arrow" size={20} aria-hidden="true"/>
        <div role="listitem"><b>{n0(f.rhd)}</b><span>RHD diagnoses</span><small>{n0(f.rhdSeverity.Severe)} severe</small></div><ArrowRight className="st-arrow" size={20} aria-hidden="true"/>
        <div role="listitem"><b>{n0(f.surgeries)}</b><span>valve surgeries</span><small>after {n0(f.echos)} heart scans</small></div>
      </div>
      <p className="st-small">{f.arfLinkedPositive} of the {f.arfLinkedToStrepA} ARF episodes that link back to a trial visit had a positive Strep A result there. Only {n0(S.trial.participantsLinkedToRegister)} of {n0(S.trial.participants)} trial participants link to the register, so most cases further down the path can't be traced back.</p>
      <div className="st-two">
        <div><h3>Who gets ARF</h3>
          {S.arfByAge.map(a => <div key={a.band} className="st-hbar"><span>{a.band}</span><i style={{ width: `${(100 * a.n) / ageTop.n}%` }} className={a.band === ageTop.band ? 'hot' : ''}/><b>{n0(a.n)}</b></div>)}
          <p className="st-small">{Math.round((100 * ageTop.n) / f.arfEpisodes)}% of episodes start at ages {ageTop.band}.</p></div>
        <div><h3>The rate hasn't dropped</h3>
          <div className="st-huge">{last.per100k}</div>
          <p className="st-small">ARF cases per 100,000 Indigenous people in {last.year}, against {first.per100k} in {first.year}. {n0(f.patients)} people are on the register and {f.deaths} have died.</p></div>
      </div>
    </Panel>}

    {tab === 4 && <Panel n={4} title="Penicillin prophylaxis: reaching the 80% target" lead={`Only ${Math.round((100 * S.prophylaxis.metTarget2025) / S.prophylaxis.patients2025)}% of people on monthly penicillin injections reached the 80% target in 2025. Use the scenario below to see how many more would reach it.`}>
      <InjectionSlider/>
    </Panel>}

    {tab === 5 && <Panel n={5} title="Who to contact before the busy season" lead="People on injections who are most likely to miss their next dose, ranked from their own dose history."><RecallList/></Panel>}
  </div>
}
