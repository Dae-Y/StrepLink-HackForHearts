import { useState } from 'react'
import { Check, ClipboardCheck, FileText, FlaskConical, Stethoscope, UserRound } from 'lucide-react'
import { acknowledge, assignOwner, cases, eligibleGroups, reviewDiscordance, validTimestamp } from './domain'
import type { CaseView, ReviewState, SourceRow } from './domain'
import { Dialog } from './Dialog'
import { formatTime } from './format'
import './details.css'

export type DataMode = 'demo' | 'imported'
export function actionTime(state: ReviewState, mode: DataMode) {
  return mode === 'demo' ? state.snapshot.asOf : new Date().toISOString()
}

interface Props {
  state: ReviewState
  caseKey: string
  mode: DataMode
  onChange: (next: ReviewState) => void
  onClose: () => void
  onDraft: (keys: string[]) => void
}

function SourceEvidence({ rows }: { rows: SourceRow[] }) {
  return <section className="sl-section">
    <h3>Source evidence</h3>
    {rows.map((row, i) => <details key={i} className="sl-source">
      <summary><span className="sl-mono">{row.file}</span> · row {row.row}<span className="sl-summary-values">Point of care {row.poc || '(blank)'} · Lab {row.lab || '(blank)'}</span></summary>
      <dl className="sl-key-data">
        <dt>Point of care verbatim</dt><dd>{row.poc || '(blank)'} · {row.pocStatus || 'Status unspecified'}</dd>
        <dt>Lab verbatim</dt><dd>{row.lab || '(blank)'} · {row.labStatus || 'Status unspecified'}</dd>
        <dt>Site / pair ID</dt><dd>{row.site} / {row.pairId}</dd>
        <dt>Participant / visit</dt><dd>{row.participant || 'Unspecified'} / {row.visit || 'Unspecified'}</dd>
        <dt>Specimen / lab</dt><dd>{row.specimen || 'Unspecified'} / {row.labName || 'Unspecified'}</dd>
        <dt>Reference expected</dt><dd>{row.expected || 'Unspecified'}</dd>
        <dt>Extract coverage</dt><dd>{row.coverage || 'Unspecified'}</dd>
        <dt>Collection time</dt><dd>{row.collectedAt || 'Unspecified'}</dd>
        <dt>Point-of-care time</dt><dd>{row.pocAt || 'Unspecified'}</dd>
        <dt>Lab result time</dt><dd>{row.labAt || 'Unspecified'}</dd>
        <dt>Documented due</dt><dd>{row.due || 'Unspecified'}</dd>
        <dt>Discordance policy</dt><dd>{row.discordancePolicy || 'Unspecified'}</dd>
        {row.issues?.length ? <><dt>Verification</dt><dd>{row.issues.join(' · ')}</dd></> : null}
      </dl>
    </details>)}
  </section>
}

type TimelineItem = { time: string; label: string; note: string; provenance: string }
function Timeline({ item }: { item: CaseView }) {
  const events: TimelineItem[] = []
  const seen = new Set<string>()
  for (const row of item.rows) {
    const source = `${row.file} · row ${row.row}`
    const entries = [
      { time: row.collectedAt, label: 'Specimen collected', note: row.specimen },
      { time: row.pocAt, label: 'Point-of-care result recorded', note: row.poc },
      { time: row.labAt, label: 'Lab result recorded', note: row.lab },
    ]
    for (const event of entries) {
      const key = JSON.stringify(event)
      if (!validTimestamp(event.time) || seen.has(key)) continue
      seen.add(key)
      events.push({ ...event, provenance: source })
    }
  }
  for (const event of item.history) {
    events.push({ time: event.at, label: event.action, note: event.note, provenance: `${event.actor} · Snapshot ${event.version}` })
  }
  events.reverse().sort((a, b) => Date.parse(b.time) - Date.parse(a.time))
  return <section className="sl-section"><h3>Case timeline</h3>
    <ol className="sl-history">{events.map((event, i) => <li key={i}>
      <strong>{event.label}</strong>
      <small>{formatTime(event.time)} · {event.provenance}</small>
      {event.note && <p>{event.note}</p>}
    </li>)}</ol>
  </section>
}

function CaseContent({ item, state, onChange, mode, onDraft }: Props & { item: CaseView }) {
  const [owner, setOwner] = useState(item.owner)
  const [note, setNote] = useState('')
  const [feedback, setFeedback] = useState('')
  const [error, setError] = useState('')
  const group = item.eligible ? eligibleGroups(state).find(group => group.some(c => c.key === item.key)) : undefined
  const changes = state.diff.changes[item.key] || []
  function resultCaption(side: 'poc' | 'lab') {
    if (item[side] === 'Conflicting') {
      const values = [...new Set(item.rows.map(row => row[side]).filter(Boolean))]
      return `Source values ${values.join(' / ')}`
    }
    if (item[side === 'poc' ? 'pocFinal' : 'labFinal']) return 'Final result'
    return side === 'lab' && item.labName ? item.labName : 'See source evidence'
  }
  function update(next: () => ReviewState, message: string) {
    try {
      onChange(next())
      setError('')
      setFeedback(message)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'This case has changed. Check the current source evidence.')
    }
  }
  return <div className="sl-detail">
    <section className="sl-section">
      <div className="sl-title-line">
        <span className={'sl-tag' + (item.queue === 'Needs review' ? ' attention' : '')}>{item.queue}</span>
        <span className="sl-secondary">{item.site} · {item.specimen || 'Specimen unspecified'}</span>
      </div>
      <div className="sl-comparison">
        <div className="sl-result-card"><div className="sl-result-heading"><Stethoscope size={15}/>Point of care</div><strong>{item.poc === '—' ? 'No result' : item.poc}</strong><span className="sl-result-ref">{resultCaption('poc')}</span></div>
        <div className="sl-result-card"><div className="sl-result-heading"><FlaskConical size={15}/>Reference lab</div><strong>{item.lab === '—' ? 'No result' : item.lab}</strong><span className="sl-result-ref">{resultCaption('lab')}</span></div>
      </div>
      <h3>{item.reason}</h3><p className="sl-secondary">{item.detail}</p>
      <dl className="sl-key-data">
        <dt>Matching key</dt><dd className="sl-mono">{item.site} + {item.pairId}</dd>
        <dt>Agreement</dt><dd>{item.agreement}{item.reviewed ? ' · Reviewed' : ''}</dd>
        <dt>Reference due</dt><dd>{item.due ? formatTime(item.due) : 'No documented time'}</dd>
      </dl>
      {item.issues.length > 0 && <p className="sl-review-tip">Check the source evidence below and assign an owner to verify the record.</p>}
      {changes.length > 0 && <div className="sl-action-box"><h3>Changes in this file</h3><dl className="sl-key-data">
        {changes.map(c => <div key={c.field} style={{ display: 'contents' }}><dt>{c.field}</dt><dd>{c.oldValue || '(blank)'} → <strong>{c.newValue || '(blank)'}</strong></dd></div>)}
      </dl></div>}
    </section>
    <section className="sl-section"><h3>Coordinator actions</h3>
      <form onSubmit={e => {
        e.preventDefault()
        update(() => assignOwner(state, item.key, owner.trim(), actionTime(state, mode)), 'Owner updated.')
      }}>
        <label className="sl-label" htmlFor="case-owner">Follow-up owner</label>
        <div className="sl-owner-row"><UserRound size={17}/><input className="sl-input" id="case-owner" value={owner} onChange={e => setOwner(e.target.value)} placeholder="Unassigned" maxLength={120}/>
          <button className="sl-outline" disabled={owner.trim() === item.owner} type="submit">Save owner</button></div>
      </form>
      {item.canReview && <form className="sl-action-box" onSubmit={e => {
        e.preventDefault()
        update(() => reviewDiscordance(state, item.key, note.trim(), actionTime(state, mode)), 'Review recorded. The source results are preserved.')
      }}>
        <h3>Review discordance</h3>
        <label htmlFor="review-note" className="sl-label">Review note (required)</label>
        <textarea id="review-note" className="sl-textarea" value={note} onChange={e => setNote(e.target.value)} required placeholder="Record what you checked…" />
        <div className="sl-btns"><button type="submit" className="sl-primary" disabled={!note.trim()}><ClipboardCheck size={16}/>Mark reviewed</button></div>
      </form>}
      {item.needsAck && !item.issues.length && <div className="sl-action-box">
        <h3>Returned result</h3><p className="sl-secondary">Check the updated source value and record your acknowledgement.</p>
        <button className="sl-primary" onClick={() => update(() => acknowledge(state, item.key, actionTime(state, mode)), 'Result acknowledged.')}><Check size={16}/>Acknowledge result</button>
      </div>}
      {group && <div className="sl-action-box">
        <h3>Follow-up available</h3><p className="sl-secondary">{group.length} eligible {group.length === 1 ? 'pair' : 'pairs'} for {item.site} and {item.labName}.</p>
        <button className="sl-primary" onClick={() => onDraft(group.map(c => c.key))}><FileText size={16}/>Prepare follow-up draft</button>
      </div>}
      {feedback && <p role="status" className="sl-status-msg">{feedback}</p>}
      {error && <p role="alert" className="sl-error">{error}</p>}
    </section>
    <SourceEvidence rows={item.rows}/>
    <Timeline item={item}/>
  </div>
}

export default function CasePanel(props: Props) {
  const item = cases(props.state).find(c => c.key === props.caseKey)
  if (!item) return null
  return <Dialog drawer title={`Case ${item.pairId}`} subtitle="Case evidence" onClose={props.onClose}>
    <CaseContent key={item.key} {...props} item={item}/>
  </Dialog>
}
