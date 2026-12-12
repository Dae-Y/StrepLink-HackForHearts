import { useEffect, useMemo, useRef, useState } from 'react'
import type * as Leaflet from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { communitiesByName, forecast } from './forecastRelease'
import { monthLabel, MONTHS, type Community } from './forecastModel'
import './map.css'

const { meta } = forecast
const LAST = meta.lastComplete
const bounds = communitiesByName.map((c): [number, number] => [c.lat, c.lon])
const RAMP = ['#e5f5f3', '#b6e4e0', '#65bcb6', '#258b88', '#005756']
const NO_DATA = '#cfd5d2'

type Metric = 'rate' | 'positives' | 'positivity'
const METRICS: { id: Metric; label: string }[] = [
  { id: 'rate', label: 'Positives per 1,000 people' },
  { id: 'positives', label: 'Positive tests' },
  { id: 'positivity', label: 'Positivity (valid first results)' },
]

function measure(metric: Metric, pos: number, valid: number, population: number) {
  if (metric === 'positives') return pos
  if (metric === 'rate') return population ? (pos / population) * 1000 : null
  return valid ? pos / valid : null
}
export function valueFor(c: Community, metric: Metric, m: number): number | null {
  if (m < c.firstMonth || m > LAST) return null
  return measure(metric, c.counts[m], c.tests[m], c.population)
}
function fmt(metric: Metric, v: number | null) {
  if (v === null) return 'no data'
  return metric === 'positivity' ? `${Math.round(v * 100)}%` : metric === 'rate' ? v.toFixed(2) : String(Math.round(v))
}
function Trend({ series, month, onPick, fmtV, title }: { series: (number | null)[]; month: number; onPick: (m: number) => void; fmtV: (v: number | null) => string; title: string }) {
  const W = 760, H = 150, L = 38, R = 16, T = 12, B = 24
  const vals = series.filter((v): v is number => v !== null), top = Math.max(...vals, 0.001) * 1.1
  const x = (m: number) => L + (m / LAST) * (W - L - R), y = (v: number) => T + (1 - v / top) * (H - T - B)
  const d = series.map((v, m) => (v === null ? '' : `${series[m - 1] === null || m === 0 ? 'M' : 'L'}${x(m)} ${y(v)}`)).join(' ')
  const cur = series[month]
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); onPick(Math.max(0, month - 1)) }
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); onPick(Math.min(LAST, month + 1)) }
    if (e.key === 'Home') { e.preventDefault(); onPick(0) }
    if (e.key === 'End') { e.preventDefault(); onPick(LAST) }
  }
  return <div className="mp-trend" role="slider" tabIndex={0} aria-label={`${title}. Choose a month`} aria-valuemin={0} aria-valuemax={LAST} aria-valuenow={month} aria-valuetext={`${monthLabel(month)}: ${fmtV(cur)}`} onKeyDown={key}>
    <h3>{title}</h3>
    <svg viewBox={`0 0 ${W} ${H}`} className="mp-trend-svg">
      {[0, 0.5, 1].map(f => <g key={f}><line x1={L} x2={W - R} y1={y(top * f / 1.1)} y2={y(top * f / 1.1)} className="mp-grid"/><text x={L - 6} y={y(top * f / 1.1) + 4} textAnchor="end">{fmtV(top * f / 1.1)}</text></g>)}
      {Array.from({ length: LAST + 1 }, (_, m) => m).filter(m => m % 6 === 0).map(m => <text key={m} x={x(m)} y={H - 6} textAnchor="middle">{MONTHS[m % 12]} {String(2023 + Math.floor(m / 12)).slice(2)}</text>)}
      <path d={d} className="mp-trend-line"/>
      <line x1={x(month)} x2={x(month)} y1={T} y2={H - B} className="mp-trend-at"/>
      {cur !== null && <><circle cx={x(month)} cy={y(cur)} r={4.5} className="mp-trend-dot"/><text x={Math.min(x(month) + 8, W - 130)} y={Math.max(y(cur) - 8, T + 10)} className="mp-trend-val">{monthLabel(month)}: {fmtV(cur)}</text></>}
      {series.map((_, m) => <rect key={m} x={x(m) - (W - L - R) / LAST / 2} y={T} width={(W - L - R) / LAST} height={H - T - B} fill="transparent" onClick={() => onPick(m)} style={{ cursor: 'pointer' }}><title>{monthLabel(m)}: {fmtV(series[m])}</title></rect>)}
    </svg>
  </div>
}
const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(0.95 * xs.length)] || 1

// Label the synthetic clusters without implying clinic locations or drawing invented borders.
function offlineLayer(L: typeof Leaflet) {
  const layer = L.layerGroup()
  const grid = { weight: 1, color: '#cddfe4', interactive: false }
  for (let lat = -40; lat <= -5; lat += 5) L.polyline([[lat, 90], [lat, 170]], grid).addTo(layer)
  for (let lon = 95; lon <= 165; lon += 5) L.polyline([[-45, lon], [0, lon]], grid).addTo(layer)
  const groups = new Map<string, Leaflet.LatLngBounds>()
  for (const c of communitiesByName) {
    const [state] = c.regionName.split(' Region ')
    const cluster = groups.get(state) ?? L.latLngBounds([])
    groups.set(state, cluster.extend([c.lat, c.lon]))
  }
  for (const [state, cluster] of groups) {
    const label = document.createElement('span')
    label.textContent = state
    L.marker([cluster.getCenter().lat, cluster.getWest()], {
      icon: L.divIcon({ className: 'mp-state', html: label, iconSize: [36, 20], iconAnchor: [56, 10] }),
      interactive: false, keyboard: false,
    }).addTo(layer)
  }
  return layer
}

export default function StrepMap({ onOpenForecast, height = 440 }: { onOpenForecast: (id: string) => void; height?: number }) {
  const [metric, setMetric] = useState<Metric>('rate')
  const [month, setMonth] = useState(LAST)
  const [selected, setSelected] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const [L, setLeaflet] = useState<typeof Leaflet | null>(null)
  const [mapError, setMapError] = useState(false)
  const [tiles, setTiles] = useState(true)
  const map = useRef<Leaflet.Map | null>(null)

  const maxPop = useMemo(() => Math.max(...communitiesByName.map(c => c.population)), [])
  // One colour scale per metric across all months, so colours stay comparable while the map plays.
  const top = useMemo(() => p95(communitiesByName.flatMap(c => Array.from({ length: LAST + 1 }, (_, m) => valueFor(c, metric, m)).filter((v): v is number => v !== null))), [metric])
  const rows = useMemo(() => communitiesByName.map(c => ({ c, v: valueFor(c, metric, month) })), [metric, month])
  const sel = communitiesByName.find(c => c.id === selected) ?? null
  // Leaflet reads window on import. Load it only while the Story map is mounted.
  useEffect(() => {
    let active = true
    void import('leaflet').then(module => {
      if (active) setLeaflet(module)
    }).catch(() => { if (active) setMapError(true) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!L || !box.current) return
    const m = L.map(box.current, { scrollWheelZoom: false, minZoom: 3, maxZoom: 12, zoomSnap: 0.25 })
    m.fitBounds(bounds, { padding: [24, 24] })
    map.current = m
    return () => { m.remove(); map.current = null }
  }, [L])

  useEffect(() => {
    if (!L || !map.current) return
    const base = tiles ? L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 12, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }) : offlineLayer(L)
    // No network, or tiles blocked: fall back to the offline grid instead of leaving the map blank.
    let loaded = 0, failed = 0
    if (tiles) {
      const tl = base as Leaflet.TileLayer
      tl.on('tileload', () => { loaded++ })
      tl.on('tileerror', () => { failed++; if (!loaded && failed >= 3) setTiles(false) })
    }
    base.addTo(map.current)
    return () => { base.remove() }
  }, [L, tiles])

  useEffect(() => {
    if (!L || !map.current) return
    const markers = L.layerGroup().addTo(map.current)
    for (const { c, v } of rows) {
      const k = v === null ? -1 : Math.min(RAMP.length - 1, Math.floor((v / top) * RAMP.length))
      const on = c.id === selected
      const tooltip = document.createElement('span')
      tooltip.textContent = c.name + ' · ' + fmt(metric, v)
      L.circleMarker([c.lat, c.lon], {
        radius: 6 + 14 * Math.sqrt(c.population / maxPop), weight: on ? 3 : 1, color: on ? '#000' : '#123149',
        fillColor: k < 0 ? NO_DATA : RAMP[k], fillOpacity: k < 0 ? 0.4 : 0.85,
      }).bindTooltip(tooltip, { direction: 'top' }).on('click', () => setSelected(c.id)).addTo(markers)
    }
    return () => { markers.remove() }
  }, [L, rows, selected, maxPop, top, metric])

  function focus(id: string) {
    setSelected(id || null)
    if (!id) map.current?.fitBounds(bounds, { padding: [24, 24] })
    const c = communitiesByName.find(x => x.id === id)
    if (c && map.current) map.current.flyTo([c.lat, c.lon], Math.max(map.current.getZoom(), 7), { duration: 0.8 })
  }
  const label = METRICS.find(x => x.id === metric)!.label
  // Trend over time: the selected community, or all communities pooled.
  const series = useMemo(() => Array.from({ length: LAST + 1 }, (_, m) => {
    if (sel) return valueFor(sel, metric, m)
    const act = communitiesByName.filter(c => c.firstMonth <= m)
    const pos = act.reduce((a, c) => a + c.counts[m], 0), tests = act.reduce((a, c) => a + c.tests[m], 0), pop = act.reduce((a, c) => a + c.population, 0)
    return measure(metric, pos, tests, pop)
  }), [sel, metric])

  return <div className="mp">
    <div className="mp-row mp-time">
      <label>Colour by<select value={metric} onChange={e => setMetric(e.target.value as Metric)}>{METRICS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}</select></label>
      <label>Observed month<select value={month} onChange={e => setMonth(Number(e.target.value))}>
        {meta.months.map((label, m) => <option key={label} value={m}>{monthLabel(m)}</option>)}
      </select></label>
      <button className="mp-btn" aria-pressed={tiles} onClick={() => setTiles(!tiles)}>{tiles ? 'Hide' : 'Show'} online basemap</button>
      {sel && <button className="mp-btn" onClick={() => focus('')}>Show all communities</button>}
    </div>
    <p className="mp-muted">Circle size shows synthetic population. The basemap loads tiles from OpenStreetMap, and switches to a plain grid if it can't load. The places are invented.
      {metric === 'positivity' && ' This map divides positives by valid first results. Surveillance includes unresolved tests in its default denominator.'}</p>
    <div className="mp-layout">
      <div className="mp-mapcard">
        {mapError && <p role="status">Map unavailable. Choose a community from the list to explore its history and forecast.</p>}
        <div ref={box} hidden={mapError} className="mp-map" style={{ height }} role="region" aria-label="Synthetic trial communities. All values are available in the community list."/>
        <div className="mp-legend" aria-label="Colour scale">
          <span className="mp-legend-title">{label}</span>
          {RAMP.map((col, i) => <span key={col}><i style={{ background: col }}/>{fmt(metric, (top * i) / RAMP.length)}{i === RAMP.length - 1 ? '+' : '–' + fmt(metric, (top * (i + 1)) / RAMP.length)}</span>)}
          <span><i style={{ background: NO_DATA }}/>no data</span>
        </div>
        <div className="of-chart-scroll"><Trend series={series} month={month} onPick={setMonth} fmtV={v => fmt(metric, v)} title={`${label}, ${sel ? sel.name : 'all communities'}`}/></div>
        <p className="mp-muted">Select a month on the chart or use the arrow keys.</p>
      </div>
      <aside className="mp-side">
        <div className="mp-card">
          <h3>Communities · {monthLabel(month)}</h3>
          <ul className="mp-communities" aria-label={label}>{rows.map(({ c, v }) => <li key={c.id}>
            <button onClick={() => focus(c.id)} aria-pressed={c.id === selected}>
              <span>{c.name} · {c.region}</span><b>{fmt(metric, v)}</b>
            </button>
          </li>)}</ul>
        </div>
        <div className="mp-card" aria-live="polite">
          <h3>{sel ? sel.name : 'Pick a community'}</h3>
          {sel ? <>
            <p className="mp-muted">{sel.regionName} · {sel.remoteness} · {sel.population.toLocaleString()} people</p>
            <p className="mp-muted">Observed in {monthLabel(month)} · {fmt(metric, valueFor(sel, metric, month))} ({label})</p>
            <p className="mp-muted">{monthLabel(meta.nextMonth)} forecast · <b>{sel.next.mu.toFixed(1)}</b> positives (95% range {sel.next.lo95}–{sel.next.hi95})</p>
            {sel.flag && <p className="mp-flag">{sel.flag === 'above' ? '▲ Above' : '▼ Below'} its expected range in {monthLabel(LAST)}</p>}
            <button className="mp-btn" onClick={() => onOpenForecast(sel.id)}>Open its forecast</button>
          </> : <p className="mp-muted">Click a circle or a name in the list.</p>}
        </div>
      </aside>
    </div>
  </div>
}
