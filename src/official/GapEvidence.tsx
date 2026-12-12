import { useState } from 'react'
import { ArrowRight, FileText } from 'lucide-react'
import { Dialog } from '../Dialog'
import { researchNotice } from './Filters'
import type { Dataset } from './model'
import { dateLabel, dateRangeLabel } from './scope'
import type { WeekFlag } from './silver'
import { gapKey, type Snapshot } from './surveillanceRecords'

export function GapChart({ gap, evidence, table = false }: {
  gap: WeekFlag; evidence: ReturnType<Snapshot['evidenceFor']>; table?: boolean
}) {
  const { weeks } = evidence
  const peak = Math.max(1, ...weeks.map(w => w.count))
  return <figure className="sl-history">
    <figcaption>Weekly tests at {gap.site.name}</figcaption>
    <div className="sl-bars" role="img" aria-label={`Weekly counts from ${dateLabel(weeks[0].from)}. Eight baseline weeks followed by two check weeks. ${weeks.map(w => w.count).join(', ')}.`}>
      {weeks.map(week => <div key={week.from} data-check={!week.baseline}>
        <b>{week.count}</b>
        <i style={{ height: week.count / peak * 70 + '%' }} data-zero={week.count === 0}/>
      </div>)}
    </div>
    <div className="sl-axis">
      <span>8-week baseline from {dateLabel(weeks[0].from, false)} · {gap.history} tests</span>
      <b>2-week gap</b>
    </div>
    {table && <details>
      <summary>View weekly counts as a table</summary>
      <table><thead><tr><th scope="col">Week starting</th><th scope="col">Period</th><th scope="col">Tests</th></tr></thead>
        <tbody>{weeks.map(week => <tr key={week.from}>
          <th scope="row">{dateLabel(week.from)}</th><td>{week.baseline ? 'Baseline' : 'Reporting check'}</td><td>{week.count}</td>
        </tr>)}</tbody>
      </table>
    </details>}
  </figure>
}

export default function GapEvidence({ snapshot, selected, onReport, onInspect, onClose }: {
  data: Dataset; snapshot: Snapshot; selected: string; onReport: (id: string) => void
  onInspect: () => void; onClose: () => void
}) {
  const { events, gapSites } = snapshot
  const [id, setId] = useState(selected)
  const gap = events.find(item => gapKey(item) === id) ?? events[0]
  if (!gap) return null
  const evidence = snapshot.evidenceFor(gap)
  return <Dialog drawer title="Reporting gap" className="ev-drawer watch-gap" notice={researchNotice} onClose={onClose}>
    <p className="ev-scope">{snapshot.selection}</p>
    <p>{events.length} {events.length === 1 ? 'gap' : 'gaps'} across {gapSites} {gapSites === 1 ? 'community' : 'communities'} · Newest first</p>
    <label>Community and dates
      <select value={gapKey(gap)} onChange={event => setId(event.target.value)}>
        {events.map(item => <option key={gapKey(item)} value={gapKey(item)}>{item.site.name} · {dateRangeLabel(item.start, item.end)}</option>)}
      </select>
    </label>
    <section aria-live="polite">
      <h3>{gap.site.name} ({gap.site.id}) · {gap.site.regionName}</h3>
      <p>{dateRangeLabel(gap.start, gap.end)} · Both test methods</p>
      <p><b>No tests recorded for two complete weeks.</b> The counts cannot explain why. Infection levels are unknown.</p>
      <p>{evidence.context}</p>
      <GapChart gap={gap} evidence={evidence} table/>
      <dl className="ev-dl">
        <div><dt>Tests in preceding eight weeks</dt><dd>{gap.history}</dd></div>
        <div><dt>Weeks with recorded tests</dt><dd>{gap.active}/8</dd></div>
        <div><dt>Previous weekly average</dt><dd>{gap.expected.toFixed(2)} tests</dd></div>
        <div><dt>Tests in the two-week gap</dt><dd>{gap.observed}</dd></div>
      </dl>
    </section>
    <details className="sv-details"><summary>How the check works</summary>
      <p>Two complete Monday–Sunday weeks have zero tests across both methods. The preceding eight weeks must include at least eight tests across four or more active weeks.</p>
      <p>History can precede the selected dates. Each continuous gap appears once at the latest qualifying pair of weeks. Counts use clinic visit dates and one record per test, through the selected end date.</p>
    </details>
    <section>
      <h3>Check with the local team</h3>
      <p>Check the local log and reporting feed. Add local context and assign a reviewer in the report. Communities decide how their data can be shared.</p>
      <div className="ev-buttons">
        <button className="of-primary" onClick={() => onReport(gapKey(gap))}><FileText size={16}/>Include gap in report</button>
        <button className="of-neutral" onClick={onInspect}>All quality checks <ArrowRight size={16}/></button>
      </div>
    </section>
  </Dialog>
}
