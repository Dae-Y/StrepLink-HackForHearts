import { memo, useId, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { ChevronDown, MousePointer2, Table2 } from 'lucide-react'
import { formatDate, numberText, percentage, percentText, type ChartBin, type Interval, type Method, type Summary } from './metrics'
import type { PositivityMode } from './scope'
import './trends.css'

const monthName = new Intl.DateTimeFormat('en-AU', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const dayName = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const civilDate = (date: string) => new Date(date + 'T00:00:00Z')

function periodName(bin: ChartBin, interval: Interval) {
  if (interval === 'month') return monthName.format(civilDate(bin.from))
  return dayName.formatRange(civilDate(bin.from), civilDate(bin.to))
}

function partialNote(bin: ChartBin, interval: Interval) {
  return bin.start === bin.from
    ? `Partial ${interval} through ${formatDate(bin.to)}`
    : `Partial ${interval} · ${dayName.formatRange(civilDate(bin.from), civilDate(bin.to))}`
}

function positivityLabel(mode: PositivityMode) {
  if (mode === 'valid') return 'Valid first PoCT positivity'
  if (mode === 'final') return 'Valid final PoCT positivity'
  return 'First-result positivity'
}

function positivityFor(bin: ChartBin, mode: PositivityMode) {
  return mode === 'all' ? bin.summary : bin.values.PoCT
}

function fraction(numerator: number, denominator: number) {
  return numberText(numerator) + ' / ' + numberText(denominator)
}

function recordedTime(value: number | null, unit: 'day' | 'hour') {
  if (value === null) return 'No data'
  return numberText(value) + (unit === 'hour' ? ' h' : value === 1 ? ' day' : ' days')
}

function countLabel(count: number, singular: string, plural: string) {
  return numberText(count) + ' ' + (count === 1 ? singular : plural)
}

function tickIndices(bins: ChartBin[], interval: Interval) {
  if (bins.length <= 4) return bins.map((_, i) => i)
  const last = bins.length - 1
  if (interval === 'month') {
    const newYears = bins.flatMap((bin, i) => bin.start.endsWith('-01-01') && i > last / 8 && i < last * 7 / 8 ? [i] : [])
    if (newYears.length && newYears.length <= 3) return [0, ...newYears, last]
  }
  return [0, Math.round(last / 3), Math.round(last * 2 / 3), last]
}

function axisCeiling(values: (number | null)[]) {
  const max = Math.max(0, ...values.map(value => value ?? 0))
  if (!max) return 1
  const scale = 10 ** Math.floor(Math.log10(max))
  return ([1, 2, 2.5, 5, 10].find(multiplier => multiplier * scale >= max) ?? 10) * scale
}

const width = 1000
const height = 56
const chartFloor = height - 4

function pointX(index: number, n: number) {
  return (index + 0.5) * width / n
}

type Measure = 'tests' | 'positivity' | 'treatment'
type Series = {
  method: Method | null
  reading: string
  detail: string
  values: (number | null)[]
}

function methodClass(method: Method | null) {
  if (method === 'PoCT') return 'bt-poct'
  return method === 'Laboratory culture' ? 'bt-lab' : ''
}

type MarksProps = {
  measure: Measure
  series: Series
  selectedIndex: number
  maximum: number
  barWidth: number
  offset: number
}
function Marks({ measure, series, selectedIndex, maximum, barWidth, offset }: MarksProps) {
  const { values } = series
  const y = (value: number) => chartFloor - value / maximum * (chartFloor - 4)
  const className = 'bt-series ' + methodClass(series.method)
  if (measure === 'tests') return <g className={className} data-method={series.method}>
    {values.map((value, i) => {
      if (value === null) return null
      const x = pointX(i, values.length) + offset - barWidth / 2
      const selectedClass = i === selectedIndex ? ' selected' : ''
      if (value === 0) return <line key={i} className={'bt-zero' + selectedClass}
        x1={x} x2={x + barWidth} y1={chartFloor} y2={chartFloor} vectorEffect="non-scaling-stroke"/>
      const top = y(value)
      return <rect key={i} className={'bt-bar' + selectedClass} x={x} y={top}
        width={barWidth} height={chartFloor - top} rx="1.5" vectorEffect="non-scaling-stroke"/>
    })}
  </g>
  const path = values.map((value, i) => {
    if (value === null) return ''
    const command = i === 0 || values[i - 1] === null ? 'M' : 'L'
    return command + pointX(i, values.length) + ',' + y(value)
  }).join(' ')
  return <g className={className} data-method={series.method}>
    <path className="bt-series-line" d={path} vectorEffect="non-scaling-stroke"/>
    {values.map((value, i) => {
      if (value === null) return null
      // Keep isolated values visible even in dense weekly series and at zero days.
      const focused = i === selectedIndex
      const isolated = values[i - 1] == null && values[i + 1] == null
      if (values.length > 48 && !isolated && !focused) return null
      const x = pointX(i, values.length)
      return <g key={i} className={focused ? 'bt-dot focused' : 'bt-dot'}>
        <line x1={x} x2={x} y1={y(value)} y2={y(value)} vectorEffect="non-scaling-stroke"/>
        {focused && <line className="bt-dot-core" x1={x} x2={x} y1={y(value)} y2={y(value)} vectorEffect="non-scaling-stroke"/>}
      </g>
    })}
  </g>
}

type PlotProps = {
  measure: Measure
  title: string
  series: Series[]
  bins: ChartBin[]
  selectedIndex: number
  onSelect: (index: number) => void
  rolloutIndex: number
  hatchId: string
}

function Plot({ measure, title, series, bins, selectedIndex, onSelect, rolloutIndex, hatchId }: PlotProps) {
  const values = series.flatMap(item => item.values)
  const maximum = axisCeiling(values)
  const hasValues = values.some(value => value !== null)
  const slot = width / bins.length
  const selectedX = pointX(selectedIndex, bins.length)
  const paired = series.length === 2
  const groupWidth = Math.min(paired ? 110 : 60, slot * 0.72)
  const barWidth = paired ? groupWidth * 0.45 : groupWidth
  function inspect(event: PointerEvent<SVGSVGElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    const index = Math.floor((event.clientX - bounds.left) / bounds.width * bins.length)
    onSelect(Math.max(0, Math.min(bins.length - 1, index)))
  }
  const suffix = measure === 'positivity' ? '%' : ''
  return <div className={'bt-lane bt-' + measure} data-measure={measure}>
    <div className="bt-lane-head">
      <h3>{title}</h3>
      <div className="bt-readings">{series.map(item =>
        <div key={item.method ?? 'selected'} className={'bt-reading ' + methodClass(item.method)} data-method={item.method}>
          {item.method && <span className="bt-reading-method">{item.method}</span>}
          <strong>{item.reading}</strong>{item.detail && <span>{item.detail}</span>}
        </div>
      )}</div>
    </div>
    <div className="ov-plotrow bt-plot">
      <div className="bt-yaxis" aria-hidden="true">{hasValues && <><span>{numberText(maximum)}{suffix}</span><span>0{suffix}</span></>}</div>
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true"
        onPointerMove={event => { if (event.pointerType !== 'touch') inspect(event) }} onPointerDown={inspect}>
        <defs><pattern id={hatchId} width="7" height="7" patternUnits="userSpaceOnUse">
          <path className="bt-hatch-line" d="M-1 1L1 -1 M0 7L7 0 M6 8L8 6" fill="none" strokeWidth="1" vectorEffect="non-scaling-stroke"/>
        </pattern></defs>
        {bins.map((bin, i) => bin.partial && <rect key={bin.start} x={i * slot} y="0" width={slot} height={height} fill={`url(#${hatchId})`}/>)}
        {[4, height / 2, chartFloor].map(tick => <line key={tick} className={tick === chartFloor ? 'bt-baseline' : 'bt-gridline'}
          x1="0" x2={width} y1={tick} y2={tick} vectorEffect="non-scaling-stroke"/>)}
        {rolloutIndex >= 0 && <line className="bt-rollout-guide" x1={pointX(rolloutIndex, bins.length)}
          x2={pointX(rolloutIndex, bins.length)} y1="0" y2={height} vectorEffect="non-scaling-stroke"/>}
        <line className="bt-focus-guide" x1={selectedX} x2={selectedX} y1="0" y2={height} vectorEffect="non-scaling-stroke"/>
        {series.map((item, i) => <Marks key={item.method ?? 'selected'} measure={measure} series={item}
          selectedIndex={selectedIndex} maximum={maximum} barWidth={barWidth}
          offset={paired ? (i - 0.5) * (groupWidth - barWidth) : 0}/>)}
      </svg>
    </div>
  </div>
}

type TableProps = { bins: ChartBin[]; interval: Interval; methods: readonly Method[]; mode: PositivityMode }

function MetricCell({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return <td><span className="bt-cell-label" aria-hidden="true">{label}</span><strong>{value}</strong>{detail && <small>{detail}</small>}</td>
}

function TableCells({ summary, positive }: { summary: Summary; positive: Summary }) {
  return <>
    <MetricCell label="Tests" value={numberText(summary.total)}/>
    <MetricCell label="Positivity" value={percentText(positive.positiveNumerator, positive.positiveDenominator)}
      detail={fraction(positive.positiveNumerator, positive.positiveDenominator)}/>
    <MetricCell label="Median treatment delay" value={recordedTime(summary.medianDays, 'day')}
      detail={countLabel(summary.treatedKnown, 'known delay', 'known delays')}/>
    <MetricCell label="Same-day treatment" value={percentText(summary.sameDay, summary.firstPositive)}
      detail={fraction(summary.sameDay, summary.firstPositive)}/>
    <MetricCell label="Median swab to result" value={recordedTime(summary.medianHours, 'hour')}
      detail={countLabel(summary.turnaroundKnown, 'known time', 'known times')}/>
  </>
}

const SeriesTable = memo(function SeriesTable({ bins, interval, methods, mode, split }: TableProps & { split: boolean }) {
  return <details className="ov-series-table bt-table">
    <summary><Table2 size={16} aria-hidden="true"/>View series data<ChevronDown size={15} aria-hidden="true"/></summary>
    {mode !== 'all' && <p className="bt-table-explanation">{positivityLabel(mode)} uses {mode === 'final' ? 'valid PoCT results after repeat' : 'valid first PoCT results'}.
      {split && ' Laboratory culture uses all first tests.'}</p>}
    <div className="bt-table-scroll" role="region" aria-label="Time series data" tabIndex={0}>
      <table>
        <caption className="visually-hidden">{interval === 'week' ? 'Weekly' : 'Monthly'} testing and treatment for the selected filters</caption>
        <thead><tr><th scope="col">Clinic period</th>{split && <th scope="col">Test method</th>}
          <th scope="col">Tests</th><th scope="col">{split ? 'Positivity' : positivityLabel(mode)}</th>
          <th scope="col">Median days to treatment</th><th scope="col">Same-day treatment</th><th scope="col">Median swab to result</th>
        </tr></thead>
        <tbody>{bins.flatMap(bin => {
          const rowMethods = split ? methods : [null]
          return rowMethods.map(method => {
            const summary = method ? bin.values[method] : bin.summary
            const positive = method ? summary : positivityFor(bin, mode)
            return <tr key={bin.start + (method ?? '')} data-period={bin.start}>
              <th scope="row">{periodName(bin, interval)}{bin.partial && <small>{partialNote(bin, interval)}</small>}</th>
              {method && <td className="bt-method-cell">{method}</td>}
              <TableCells summary={summary} positive={positive}/>
            </tr>
          })
        })}</tbody>
      </table>
    </div>
  </details>
})

type Props = TableProps & { rollout?: string | null; byMethod: boolean; onByMethod: (value: boolean) => void }
export function Trends({ bins, interval, methods, mode, rollout, byMethod, onByMethod }: Props) {
  const id = useId()
  const [activeStart, setActiveStart] = useState<string | null>(null)
  const split = methods.length > 1 && byMethod
  const activeMode = methods.includes('PoCT') ? mode : 'all'
  const selected = bins.find(bin => bin.start === activeStart) ?? bins.filter(bin => !bin.partial).at(-1) ?? bins.at(-1)
  const selectedIndex = selected ? bins.indexOf(selected) : -1
  const rolloutIndex = rollout ? bins.findIndex(bin => bin.from <= rollout && rollout <= bin.to) : -1
  const granularity = interval === 'week' ? 'Weekly' : 'Monthly'
  if (!selected) return <section className="ov-panel ov-trends bt-trends"><h2>Testing and treatment trends</h2><p>No periods in this date range.</p></section>
  const date = periodName(selected, interval)
  const selectedName = date + (selected.partial ? ' · partial' : '')
  const scope = methods.length > 1 ? 'All test methods' : methods[0]
  const groupMethods: readonly (Method | null)[] = split ? methods : [null]
  const groups = groupMethods.map(method => {
    const summaries = bins.map(bin => method ? bin.values[method] : bin.summary)
    const positives = method ? summaries : bins.map(bin => positivityFor(bin, activeMode))
    const summary = summaries[selectedIndex]
    const positive = positives[selectedIndex]
    const alternateRule = activeMode !== 'all' && method !== 'Laboratory culture'
    const methodCounts = methods.map(m => numberText(selected.values[m].total) + (m === 'PoCT' ? ' PoCT' : ' laboratory')).join(' · ')
    return {
      tests: { method, reading: countLabel(summary.total, 'test', 'tests'),
        detail: method ? '' : methods.length > 1 ? methodCounts : scope, values: summaries.map(s => s.total) },
      positivity: { method, reading: percentText(positive.positiveNumerator, positive.positiveDenominator),
        detail: fraction(positive.positiveNumerator, positive.positiveDenominator) + (alternateRule ? ' valid results' : ' tests'),
        values: positives.map(s => percentage(s.positiveNumerator, s.positiveDenominator)) },
      treatment: { method, reading: recordedTime(summary.medianDays, 'day'),
        detail: countLabel(summary.treatedKnown, 'known delay', 'known delays'), values: summaries.map(s => s.medianDays) },
    }
  })
  const lanes: { measure: Measure; title: string; series: Series[] }[] = [
    { measure: 'tests', title: 'Tests recorded', series: groups.map(group => group.tests) },
    { measure: 'positivity', title: split && activeMode !== 'all' ? 'Positivity by test method' : positivityLabel(activeMode),
      series: groups.map(group => group.positivity) },
    { measure: 'treatment', title: 'Median days to treatment', series: groups.map(group => group.treatment) },
  ]
  const accessibleValues = lanes.map(lane => lane.title + ', ' + lane.series.map(s => [s.method, s.reading, s.detail].filter(Boolean).join(' ')).join(', '))
  function selectIndex(index: number) {
    setActiveStart(bins[index].start)
  }
  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, number> = {
      ArrowLeft: selectedIndex - 1, ArrowDown: selectedIndex - 1,
      ArrowRight: selectedIndex + 1, ArrowUp: selectedIndex + 1,
      Home: 0, End: bins.length - 1,
    }
    if (event.key in moves) {
      event.preventDefault()
      selectIndex(Math.max(0, Math.min(bins.length - 1, moves[event.key])))
    }
  }
  const plotProps = { bins, selectedIndex, onSelect: selectIndex, rolloutIndex }
  return <section className={'ov-panel ov-trends bt-trends' + (split ? ' bt-split' : '')} aria-labelledby={id + '-title'}>
    <header className="bt-heading">
      <div><h2 id={id + '-title'}>Testing and treatment trends</h2><p>{granularity}<span aria-hidden="true"> · </span>{split ? 'By test method' : scope}</p></div>
      <label className="bt-period"><span>{interval === 'week' ? 'Week' : 'Month'} in focus</span>
        <span className="bt-period-field"><select aria-label={interval === 'week' ? 'Week in focus' : 'Month in focus'} value={selected.start} onChange={event => setActiveStart(event.target.value)}>
          {bins.map(bin => <option key={bin.start} value={bin.start}>{periodName(bin, interval)}{bin.partial ? ' · partial' : ''}</option>)}
        </select><ChevronDown size={14} aria-hidden="true"/></span>
      </label>
    </header>
    {split && <div className="bt-legend">
      {methods.map(method => <span key={method} className={methodClass(method)}><i aria-hidden="true"/>{method}</span>)}
      {activeMode !== 'all' && <p>PoCT uses {activeMode === 'final' ? 'valid final results after repeat' : 'valid first results'}. Laboratory culture uses all first tests.</p>}
    </div>}
    <div className="ov-chart-group bt-chart-group" role="slider" tabIndex={0} aria-label={`Explore trends by ${interval}`}
      aria-valuemin={1} aria-valuemax={bins.length} aria-valuenow={selectedIndex + 1} aria-describedby={id + '-hint'}
      aria-valuetext={[selectedName, ...accessibleValues].join(', ')} onKeyDown={onKey}>
      <div className="ov-readout bt-lanes">
        <span className="visually-hidden">{selectedName}</span>
        {lanes.map(lane => <Plot key={lane.measure} {...plotProps} {...lane} hatchId={id + '-' + lane.measure}/>)}
      </div>
      <div className="bt-xaxis" aria-hidden="true">{tickIndices(bins, interval).map(i => {
        const edge = bins.length > 5 && (i === 0 ? ' bt-first' : i === bins.length - 1 ? ' bt-last' : '')
        return <span key={i} className={'bt-tick' + (edge || '')} style={{ left: `${pointX(i, bins.length) / 10}%` }}>
          {interval === 'month' ? periodName(bins[i], interval) : formatDate(bins[i].from)}
        </span>
      })}</div>
    </div>
    <div className="ov-chart-notes bt-notes">
      <span id={id + '-hint'}><MousePointer2 size={13} aria-hidden="true"/>Hover, tap or use arrow keys.</span>
      {bins.filter(bin => bin.partial).map(bin => <span key={bin.start}><i className="bt-hatch" aria-hidden="true"/>{partialNote(bin, interval)}</span>)}
      {rollout && rolloutIndex >= 0 && <span><i className="bt-rollout" aria-hidden="true"/>Rollout {formatDate(rollout)}</span>}
      {methods.length > 1 && <label className="bt-breakdown"><input type="checkbox" checked={byMethod}
        onChange={event => onByMethod(event.target.checked)}/>Break down by test method</label>}
    </div>
    <SeriesTable bins={bins} interval={interval} methods={methods} mode={activeMode} split={split}/>
  </section>
}
