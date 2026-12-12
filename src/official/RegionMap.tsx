import { useId, useMemo, useState } from 'react'
import { Dialog } from '../Dialog'
import { numberText as n } from './metrics'
import type { Dataset } from './model'
import { selectArea, type Scope } from './scope'
import { regionalActivity } from './surveillanceRecords'
import { WA_CALLOUTS, WA_PATH, WA_VIEW_BOX } from './waGeometry'

type Region = ReturnType<typeof regionalActivity>[number]
type Navigation = { regions: Region[]; selected: string; select: (id: string) => void }
const anchors: Readonly<Record<string, readonly [number, number, number, number]>> = WA_CALLOUTS
const percent = (value: number, size: number) => 100 * value / size + '%'
const name = (region: Region) => `${region.name} (${region.id}), ${n(region.tests)} tests, ${n(region.sites)} trial sites${region.check ? ', reporting check' : ''}`

export function RegionList({ regions, selected, select }: Navigation) {
  const [order, setOrder] = useState<'jurisdiction' | 'ascending' | 'descending'>('jurisdiction')
  const ordered = order === 'jurisdiction' ? regions : [...regions].sort((a, b) =>
    order === 'ascending' ? a.id.localeCompare(b.id) : b.id.localeCompare(a.id))
  const next = order === 'ascending' ? 'descending' : 'ascending'
  return <div className="sl-region-list">
    <button className="sl-link" aria-label={'Sort by region code ' + next}
      onClick={() => setOrder(next)}>Region code {order === 'jurisdiction' ? '↕' : order === 'ascending' ? '↑' : '↓'}</button>
    {ordered.map(region => <button className="sl-region" key={region.id} aria-label={name(region)}
      aria-pressed={selected === region.id} onClick={() => select(region.id)}>
      <span><b>{region.id}</b> · {region.name}</span>
      <span>{n(region.tests)} tests · {n(region.sites)} sites</span>
      {region.check && <strong>Reporting check</strong>}
    </button>)}
  </div>
}

function WaMap({ regions, selected, select, phone }: Navigation & { phone: boolean }) {
  const grid = useId()
  const pins = regions.filter(r => anchors[r.id])
  return <div className="sl-map-field">
    <svg aria-hidden="true" width="100%" height="100%">
      <defs><pattern id={grid} width="44" height="44" patternUnits="userSpaceOnUse">
        <path d="M44 0H0V44" fill="none" stroke="#dbe9ed"/>
      </pattern></defs>
      <rect width="100%" height="100%" fill={`url(#${grid})`}/>
    </svg>
    <div className="sl-canvas">
      <svg viewBox={WA_VIEW_BOX} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <path d={WA_PATH} fill="#c4e5e1" stroke="#559b98" strokeWidth="2" strokeLinejoin="round"/>
        {!phone && pins.map(region => {
          const [x, y, left, top] = anchors[region.id]
          return <line key={region.id} x1={x} y1={y} x2={left > x ? left : left + 136} y2={top + 24}
            stroke="#537d85" strokeWidth="1.5"/>
        })}
      </svg>
      {pins.map(region => {
        const [x, y, left, top] = anchors[region.id]
        const props = {
          'aria-label': name(region), 'aria-pressed': selected === region.id,
          'data-check': region.check, onClick: () => select(region.id),
        }
        if (phone) return <button key={region.id} {...props} className="sl-letter"
          style={{ left: percent(x, 600), top: percent(y, 350) }}>{region.name.split(' ').at(-1)}</button>
        return <button key={region.id} {...props} className="sl-callout"
          style={{ left: percent(left, 600), top: percent(top, 350), width: percent(136, 600), height: percent(48, 350) }}>
          <span className="sl-pin" style={{ left: percent(x - left, 136), top: percent(y - top, 48) }}/>
          <span className="sl-label">
            <b>{region.name}</b>
            <span>{n(region.tests)} tests · {region.check ? <strong>Check</strong> : n(region.sites) + ' sites'}</span>
          </span>
        </button>
      })}
    </div>
  </div>
}

export default function RegionMap({ data, scope, apply, phone }: {
  data: Dataset; scope: Scope; apply: (value: Scope) => void; phone: boolean
}) {
  const [list, setList] = useState(false)
  const regions = useMemo(() => regionalActivity(data, scope), [data, scope])
  const wa = scope.jurisdiction === 'WA'
  const hasWA = data.sites.some(site => site.jurisdiction === 'WA')
  const showMap = wa && (!list || phone)
  const checks = regions.filter(region => region.check)
  const navigation = {
    regions, selected: scope.region,
    select: (id: string) => {
      apply(selectArea(data.sites, scope, 'region', id))
      if (phone) setList(false)
    },
  }
  return <section className="sl-map" aria-label={wa ? 'Western Australia' : 'Trial regions'}>
    <div className="sl-row">
      <h2>{wa ? scope.region ? 'WA regions' : 'Western Australia' : scope.jurisdiction ? scope.jurisdiction + ' regions' : 'Trial regions'}</h2>
      {wa ? <div className="sl-map-actions">
        {scope.region && <button className="sl-link" onClick={() => apply(selectArea(data.sites, scope, 'jurisdiction', 'WA'))}>Back to WA</button>}
        <button className="sl-link" aria-haspopup={phone ? 'dialog' : undefined}
          onClick={() => setList(!list)}>{showMap ? 'View as list' : 'View map'}</button>
      </div>
        : hasWA && <button className="sl-link" onClick={() => apply(selectArea(data.sites, scope, 'jurisdiction', 'WA'))}>Focus on WA</button>}
    </div>
    {showMap ? <WaMap {...navigation} phone={phone}/> : <RegionList {...navigation}/>}
    <div className="sl-legend">
      {showMap && <span>Illustrative markers · Synthetic regions</span>}
      {showMap && checks.length > 0 && <span className="sl-legend-check">Reporting check{phone && ' · ' + checks.map(r => r.name.split(' ').at(-1)).join(', ')}</span>}
      {showMap && regions.some(r => !anchors[r.id]) && <span>More regions in list</span>}
      {!showMap && <span>Tests by clinic collection date</span>}
    </div>
    {phone && list && wa && <Dialog className="sl-sheet" title="WA regions" onClose={() => setList(false)}>
      <RegionList {...navigation}/>
    </Dialog>}
  </section>
}
