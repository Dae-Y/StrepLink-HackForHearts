import { useState } from 'react'
import { CalendarDays, ChevronDown, MapPin, Network, RotateCcw, TestTubes } from 'lucide-react'
import { Dialog } from '../Dialog'
import type { Dataset } from './model'
import { dateRangeLabel, lastTwoCompleteMonths, type Scope } from './scope'
import type { Interval } from './metrics'

export const researchNotice = 'Synthetic data · Research use only'

type Props = {
  data: Dataset
  scope: Scope
  update: (value: Scope) => void
  bin: Interval
  onBin: (value: Interval) => void
  showBin: boolean
  canClear: boolean
  onClear: () => void
}

export default function Filters({ data, scope, update, bin, onBin, showBin, canClear, onClear }: Props) {
  const [dates, setDates] = useState(false)
  const [from, setFrom] = useState(scope.from)
  const [to, setTo] = useState(scope.to)
  const allDates = scope.from === data.start && scope.to === data.end
  const communities = data.sites.filter(site => !scope.region || site.regionId === scope.region)
    .sort((a, b) => a.name.localeCompare(b.name))
  const regions = [...new Map(data.sites.map(site => [site.regionId, site.regionName])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1]))
  const validDates = from >= data.start && to <= data.end && from <= to && !!from && !!to
  const recentMonths = showBin && lastTwoCompleteMonths(data)

  function changeRegion(region: string) {
    const keepSite = !region || data.sites.some(site => site.id === scope.site && site.regionId === region)
    update({ ...scope, region, site: keepSite ? scope.site : '' })
  }

  return <section aria-label="Dashboard filters" className="of-filters">
    <label className="of-select"><MapPin size={16}/><select aria-label="Region" value={scope.region} onChange={e => changeRegion(e.target.value)}>
      <option value="">All regions</option>{regions.map(([id, name]) => <option key={id} value={id}>{name} ({id})</option>)}
    </select><ChevronDown size={13}/></label>
    <label className="of-select"><Network size={16}/><select aria-label="Community" value={scope.site} onChange={e => update({ ...scope, site: e.target.value })}>
      <option value="">All communities</option>{communities.map(site => <option key={site.id} value={site.id}>{site.name} ({site.id})</option>)}
    </select><ChevronDown size={13}/></label>
    <button className="of-select of-range" aria-label="Date range" aria-haspopup="dialog" aria-describedby="selected-date-range" onClick={() => { setFrom(scope.from); setTo(scope.to); setDates(true) }}>
      <CalendarDays size={16}/><span id="selected-date-range">{allDates ? 'Full date range' : dateRangeLabel(scope.from, scope.to)}</span><ChevronDown size={13}/>
    </button>
    <label className="of-select"><TestTubes size={16}/><select aria-label="Test method" value={scope.method} onChange={e => update({ ...scope, method: e.target.value as Scope['method'] })}>
      <option value="all">All test methods</option><option>PoCT</option><option>Laboratory culture</option>
    </select><ChevronDown size={13}/></label>
    <button className="of-clear" disabled={!canClear} onClick={onClear}><RotateCcw size={14}/>Clear all</button>
    {showBin && <div className="of-bin" role="group" aria-label="Chart interval">{(['month', 'week'] as const).map(value =>
      <button key={value} aria-pressed={bin === value} onClick={() => onBin(value)}>{value === 'month' ? 'Monthly' : 'Weekly'}</button>)}</div>}
    {dates && <Dialog title="Date range" className="of-date-dialog" notice={researchNotice} onClose={() => setDates(false)}>
      <p className="dialog-intro">Clinic records cover {dateRangeLabel(data.start, data.end)}.</p>
      <form onSubmit={e => { e.preventDefault(); if (validDates) { update({ ...scope, from, to }); setDates(false) } }}>
        <div className="of-date-presets">
          <button type="button" className="btn" aria-pressed={from === data.start && to === data.end} onClick={() => { setFrom(data.start); setTo(data.end) }}>Use full range</button>
          {recentMonths && <button type="button" className="btn" aria-pressed={from === recentMonths.from && to === recentMonths.to} onClick={() => { setFrom(recentMonths.from); setTo(recentMonths.to) }}>Last two complete months</button>}
        </div>
        <div className="of-date-fields"><label>From<input type="date" required value={from} min={data.start} max={data.end} onChange={e => setFrom(e.target.value)}/></label>
          <label>Through<input type="date" required value={to} min={from || data.start} max={data.end} onChange={e => setTo(e.target.value)}/></label></div>
        <div className="dialog-actions"><p className="of-date-selection" role="status">{validDates
          ? dateRangeLabel(from, to) + ' inclusive'
          : 'Choose a start and end within the dataset coverage, in date order.'}</p>
          <button className="btn primary" disabled={!validDates}>Apply dates</button></div>
      </form>
    </Dialog>}
  </section>
}
