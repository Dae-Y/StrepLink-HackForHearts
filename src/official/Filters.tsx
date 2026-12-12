import { useId, useState } from 'react'
import { CalendarDays, ChevronDown, RotateCcw } from 'lucide-react'
import { Dialog } from '../Dialog'
import type { Dataset } from './model'
import { dateRangeLabel, fullScope, jurisdictions, lastTwoCompleteMonths, regionsFor, selectArea, sitesForScope, type Scope } from './scope'
import type { Interval } from './metrics'

export const researchNotice = 'Synthetic data · Research use only'

type Fields = {
  data: Dataset
  scope: Scope
  update: (value: Scope) => void
}

function DatePicker({ data, scope, update, onClose }: Fields & { onClose: () => void }) {
  const [from, setFrom] = useState(scope.from)
  const [to, setTo] = useState(scope.to)
  const validDates = from >= data.start && to <= data.end && from <= to && !!from && !!to
  const recentMonths = lastTwoCompleteMonths(data)
  return <Dialog title="Date range" className="of-date-dialog" notice={researchNotice} onClose={onClose}>
    <p className="dialog-intro">Clinic records cover {dateRangeLabel(data.start, data.end)}.</p>
    <form onSubmit={e => { e.preventDefault(); if (validDates) { update({ ...scope, from, to }); onClose() } }}>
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
  </Dialog>
}

function ScopeFields({ data, scope, update, vertical = false }: Fields & { vertical?: boolean }) {
  const [dates, setDates] = useState(false)
  const rangeId = useId()
  const allDates = scope.from === data.start && scope.to === data.end
  const regions = regionsFor(data.sites, scope.jurisdiction)
  const communities = sitesForScope(data.sites, { jurisdiction: scope.jurisdiction, region: scope.region })
    .sort((a, b) => a.id.localeCompare(b.id))
  function field(label: string, key: 'jurisdiction' | 'region' | 'site' | 'method', options: [string, string][]) {
    return <label className={vertical ? 'sl-field' : 'of-select'}>
      {vertical && label}
      <select aria-label={label} value={scope[key] ?? ''} onChange={event => {
        const value = event.target.value
        update(key === 'method' ? { ...scope, method: value as Scope['method'] } : selectArea(data.sites, scope, key, value))
      }}>
        {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
      {!vertical && <ChevronDown size={13}/>}
    </label>
  }
  const period = <button className={vertical ? 'sl-period' : 'of-select of-range'} aria-label={vertical ? 'Period' : 'Date range'}
    aria-haspopup="dialog" aria-describedby={rangeId} onClick={() => setDates(true)}>
    <CalendarDays size={15}/><span id={rangeId}>{allDates ? 'Full date range' : dateRangeLabel(scope.from, scope.to)}</span>
    {!vertical && <ChevronDown size={13}/>}
  </button>
  return <>
    {field('Jurisdiction', 'jurisdiction', [['', 'All trial sites'], ...jurisdictions(data.sites)
      .map((code): [string, string] => [code, code === 'WA' ? 'Western Australia' : code])])}
    {field('Region', 'region', [['', 'All regions'], ...regions.map((r): [string, string] => [r.regionId, r.regionName + ' (' + r.regionId + ')'])])}
    {field('Community', 'site', [['', 'All communities'], ...communities.map((s): [string, string] => [s.id, s.name + ' (' + s.id + ')'])])}
    {vertical ? <div className="sl-field">Period{period}</div> : period}
    {field('Test method', 'method', [['all', 'All test methods'], ['PoCT', 'PoCT'], ['Laboratory culture', 'Laboratory culture']])}
    {dates && <DatePicker data={data} scope={scope} update={update} onClose={() => setDates(false)}/>}
  </>
}

export function SurveillanceFilters({ apply, sheet, ...fields }: Fields & { apply: (scope: Scope) => void; sheet: boolean }) {
  return <section className="sl-filters" aria-label="Surveillance filters">
    <div className="sl-row">{!sheet && <h2>Filters</h2>}
      <button className="sl-link" onClick={() => apply(fullScope(fields.data))}>Clear all</button>
    </div>
    <ScopeFields {...fields} vertical/>
    <button className="sl-primary" onClick={() => apply(fields.scope)}>Apply filters</button>
  </section>
}

type Props = Fields & {
  bin: Interval
  onBin: (value: Interval) => void
  showBin: boolean
  canClear: boolean
  onClear: () => void
}

export default function Filters({ bin, onBin, showBin, canClear, onClear, ...fields }: Props) {
  return <section aria-label="Dashboard filters" className="of-filters">
    <ScopeFields {...fields}/>
    <button className="of-clear" disabled={!canClear} onClick={onClear}><RotateCcw size={14}/>Clear all</button>
    {showBin && <div className="of-bin" role="group" aria-label="Chart interval">{(['month', 'week'] as const).map(value =>
      <button key={value} aria-pressed={bin === value} onClick={() => onBin(value)}>{value === 'month' ? 'Monthly' : 'Weekly'}</button>)}</div>}
  </section>
}
