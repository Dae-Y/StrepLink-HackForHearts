import { useMemo, useState } from 'react'
import forecast from './forecastData.json'
import { monthLabel, type ForecastData } from './forecastModel'

const F = forecast as unknown as ForecastData
// same single-hue green ramp as the map, light to dark
const RAMP = ['#e3f1ea', '#b4dccb', '#6fbf9f', '#2f9473', '#0d5a45']
const NONE = '#e8ece9'
const fmt = (v: number) => v.toFixed(2)

type Row = { key: string; label: string; sub: string; cells: (number | null)[] }

export default function Heatmap() {
  const [by, setBy] = useState<'region' | 'community'>('region')
  const [hover, setHover] = useState<{ r: number; m: number } | null>(null)
  const months = F.meta.months

  const rows = useMemo<Row[]>(() => {
    const cells = (cs: typeof F.communities) => months.map((_, m) => {
      const live = cs.filter(c => m >= c.firstMonth)
      const pop = live.reduce((a, c) => a + c.population, 0)
      return pop ? (live.reduce((a, c) => a + c.counts[m], 0) / pop) * 1000 : null
    })
    const total: Row = { key: 'all', label: 'All communities', sub: `${F.communities.length} communities`, cells: cells(F.communities) }
    if (by === 'community') return [...F.communities].sort((a, b) => a.regionName.localeCompare(b.regionName) || a.name.localeCompare(b.name))
      .map(c => ({ key: c.id, label: c.name, sub: c.regionName, cells: cells([c]) }))
    const names = [...new Set(F.communities.map(c => c.regionName))].sort()
    return [total, ...names.map(n => { const cs = F.communities.filter(c => c.regionName === n); return { key: n, label: n, sub: `${cs.length} communities`, cells: cells(cs) } })]
  }, [by, months])

  const all = rows.flatMap(r => r.cells).filter((v): v is number => v !== null).sort((a, b) => a - b)
  const top = all[Math.floor(all.length * 0.97)] || 1 // cap at the 97th percentile so one spike does not wash out the rest
  const bucket = (v: number | null) => (v === null ? -1 : Math.min(RAMP.length - 1, Math.floor((v / top) * RAMP.length)))

  const LW = by === 'region' ? 118 : 118, CW = 19, RH = by === 'region' ? 26 : 15, T = 34
  const W = LW + months.length * CW + 4, H = T + rows.length * RH + 4
  const h = hover ? rows[hover.r] : null
  const hv = hover && h ? h.cells[hover.m] : null

  return <div className="st-heat">
    <div className="st-row">
      <label>Rows<select value={by} onChange={e => { setBy(e.target.value as 'region' | 'community'); setHover(null) }}><option value="region">Region ({new Set(F.communities.map(c => c.regionName)).size})</option><option value="community">Community ({F.communities.length})</option></select></label>
    </div>
    <div className="st-scroll">
      <svg viewBox={`0 0 ${W} ${H}`} className="st-heat-svg" style={{ minWidth: W }} role="img" aria-label={`Heatmap of positive tests per 1,000 people, by ${by} and month, ${monthLabel(0)} to ${monthLabel(months.length - 1)}. Winter and summer stripes repeat each year. A table view follows.`}>
        {months.map((m, i) => m.endsWith('-01') || i === 0 ? <text key={m} x={LW + i * CW} y={12} className="st-heat-yr">{m.slice(0, 4)}</text> : null)}
        {months.map((m, i) => <text key={m + 'l'} x={LW + i * CW + CW / 2} y={T - 6} textAnchor="middle" className="st-heat-mo">{'JFMAMJJASOND'[Number(m.slice(5)) - 1]}</text>)}
        {rows.map((r, ri) => <g key={r.key}>
          <text x={LW - 8} y={T + ri * RH + RH / 2 + 4} textAnchor="end" className={by === 'region' ? 'st-heat-rl' : 'st-heat-rl st-heat-small'}>{r.label}</text>
          {r.cells.map((v, mi) => {
            const k = bucket(v), on = hover?.r === ri && hover.m === mi
            return <rect key={mi} x={LW + mi * CW + 1} y={T + ri * RH + 1} width={CW - 2} height={RH - 2} rx={2} fill={k < 0 ? NONE : RAMP[k]} className={on ? 'st-heat-on' : ''}
              onMouseEnter={() => setHover({ r: ri, m: mi })} onMouseLeave={() => setHover(null)} />
          })}
        </g>)}
      </svg>
    </div>
    <p className="st-readout" aria-live="polite">{h && hover ? <><b>{h.label}</b> · {monthLabel(hover.m)}: {hv === null ? 'no data yet (testing had not started)' : <>{fmt(hv)} positives per 1,000 people</>}</> : 'Hover over a cell to read its value.'}</p>
    <div className="st-heat-legend" aria-label="Colour scale, positives per 1,000 people">
      {RAMP.map((c, i) => <span key={c}><i style={{ background: c }}/>{fmt((top * i) / RAMP.length)}{i === RAMP.length - 1 ? '+' : '–' + fmt((top * (i + 1)) / RAMP.length)}</span>)}
      <span><i style={{ background: NONE }}/>no data</span>
    </div>
    <p className="st-small">Positive tests (first result, PoCT and culture) per 1,000 residents, by month. Residents are the community population figure, which covers Indigenous residents only, so read the colours as a comparison between cells and not as a true infection rate. The top row adds every community together and shows the yearly rhythm, with darker months around January to March. Single regions are noisier because each has only a few communities and small monthly counts.</p>
    <details><summary>View as a table</summary><div className="st-scroll"><table><thead><tr><th>{by === 'region' ? 'Region' : 'Community'}</th>{months.map(m => <th key={m} className="n">{m.slice(2)}</th>)}</tr></thead>
      <tbody>{rows.map(r => <tr key={r.key}><td>{r.label}</td>{r.cells.map((v, i) => <td key={i} className="n">{v === null ? '–' : fmt(v)}</td>)}</tr>)}</tbody></table></div></details>
  </div>
}
