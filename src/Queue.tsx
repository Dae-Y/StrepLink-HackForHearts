import { useState } from 'react'
import { ArrowRight, BellRing, CheckCheck, ChevronDown, ChevronRight, CircleCheck, CircleHelp, CircleMinus, CirclePlus, Clock3, CornerDownLeft, FileQuestion, Filter, GitCompareArrows, Hourglass, Layers2, ListFilter, ListTodo, Mail, Search, X } from 'lucide-react'
import { cases, eligibleGroups, queueCounts, queues, type CaseView, type Queue, type ReviewState } from './domain'
import { compactTime, formatTime } from './format'

const statuses = [
  { icon: ListTodo, colour: 'amber' }, { icon: Clock3, colour: 'blue' },
  { icon: Mail, colour: 'violet' }, { icon: CircleCheck, colour: 'teal' },
]
const diffFields = [
  { key: 'returned', label: 'Newly returned' },
  { key: 'changed', label: 'Changed' },
  { key: 'outstanding', label: 'Still outstanding' },
  { key: 'added', label: 'Newly added' },
  { key: 'removed', label: 'Missing from file' },
] as const
type DiffKey = typeof diffFields[number]['key']

function Result({ value }: { value: string }) {
  const display = value === '—' ? 'No result' : value
  const Icon = value === 'Positive' ? CirclePlus : value === 'Negative' ? CircleMinus : value === 'Conflicting' ? Layers2 : value === 'Pending' ? Hourglass : undefined
  return <span className={'result res-' + display.replace(' ', '-').toLowerCase()}>{Icon ? <Icon size={14}/> : <span aria-hidden="true">—</span>}{display}</span>
}
function Reason({ item }: { item: CaseView }) {
  const amber = item.queue === 'Needs review'
  const Icon = item.issues.length ? Layers2 : item.eligible || item.reason === 'Overdue' ? Clock3 : item.agreement === 'Discordant' ? GitCompareArrows :
    item.needsAck ? CornerDownLeft : item.requestOpen ? Mail : item.queue === 'Waiting' ? Hourglass : item.queue === 'No action' ? CheckCheck : CircleHelp
  return <span className={'reason ' + (amber ? 'attention' : item.queue === 'Awaiting reply' ? 'reply' : '')}><Icon size={13}/>{item.reason}</span>
}
function FollowupShortcut({ groups, onDraft, onFollowup }: {groups: CaseView[][]; onDraft(keys: string[]):void; onFollowup():void}) {
  const count = groups.flat().length
  if (!count) return null
  return <section className="followup-callout">
    <div className="callout-icon"><Mail size={21}/></div>
    <div className="callout-title"><h3>{count} {count === 1 ? 'pair' : 'pairs'} ready for follow-up</h3>
      <p>{groups.length === 1 ? `${groups[0][0].site} · ${groups[0][0].labName} · ${groups[0].map(i => i.pairId).join(', ')}` : `${groups.length} separate site and lab groups`}</p></div>
    <button className="btn callout-btn" onClick={() => groups.length === 1 ? onDraft(groups[0].map(i => i.key)) : onFollowup()}>{groups.length === 1 ? 'Prepare draft' : 'View groups'}<ArrowRight size={16}/></button>
  </section>
}
export function Exceptions({ state }: {state: ReviewState}) {
  return <details className="exceptions" open={state.exceptions.length > 0 || undefined}>
    <summary><FileQuestion size={16}/><b>Unlinked records</b><span className="mini-count">{state.exceptions.length}</span><ChevronDown size={15}/></summary>
    {state.exceptions.length ? <ul>{state.exceptions.map(({source:r,reason},i) => <li key={i}><strong>{r.pairId || 'No pair ID'} · {r.file}, row {r.row}</strong><p>{reason}</p><small>{r.site || 'Site unknown'} · Point of care {r.poc || '—'} · Reference lab {r.lab || '—'}</small></li>)}</ul>
      : <p>All source rows have a specimen pair in this file.</p>}
  </details>
}
export default function QueuePage({state,onSelect,onDraft,onFollowup,hasPrevious}:{
  state: ReviewState; onSelect(key:string):void; onDraft(keys:string[]):void; onFollowup():void; hasPrevious:boolean
}) {
  const [status,setStatus] = useState<Queue|'All'>('Needs review')
  const [search,setSearch] = useState('')
  const [reason,setReason] = useState('')
  const [changed,setChanged] = useState(false)
  const [diff,setDiff] = useState<DiffKey|null>(null)
  const all = cases(state)
  const counts = queueCounts(state)
  const groups = eligibleGroups(state)
  const reasons = [...new Set(all.map(c => c.reason))].sort()
  const rows = all.filter(c => (status === 'All' || c.queue === status) && c.pairId.toLowerCase().includes(search.trim().toLowerCase()) &&
    (!reason || c.reason === reason) && (!changed || c.changed) && (!diff || state.diff[diff].includes(c.key)))
  const clear = () => { setReason(''); setSearch(''); setChanged(false); setDiff(null); setStatus('All') }
  return <>
    <section className="stats-grid" aria-label="Filter by review status">{queues.map((q,i) => {
      const Icon = statuses[i].icon
      const count = counts[q]
      const segments = Math.min(8, all.length)
      return <button key={q} className={`stat ${statuses[i].colour} ${status === q ? 'selected' : ''}`} aria-pressed={status === q}
        onClick={() => { setStatus(status === q ? 'All' : q); setReason(''); setDiff(null) }}>
        <span className="stat-title"><span className="stat-symbol"><Icon size={17}/></span>{q}</span>
        <span className="stat-bottom"><b>{count}</b><span className="segments" aria-hidden="true">{Array.from({length:segments},(_,n) => <i className={n < Math.round(count / all.length * segments) ? 'filled' : ''} key={n}/>)}</span></span>
      </button>
    })}</section>
    {hasPrevious && <div className="change-strip"><span><GitCompareArrows size={17}/> File changes</span>
      {diffFields.filter(f => ['returned','changed','outstanding'].includes(f.key) || state.diff[f.key].length).map(f =>
        <button key={f.key} aria-pressed={diff === f.key} onClick={() => {clear(); setDiff(diff === f.key ? null : f.key)}}>{state.diff[f.key].length} {f.label.toLowerCase()}</button>)}</div>}
    <section className="queue-box">
      <div className="queue-head"><div className="line-title"><h2>Specimen pairs</h2><span className="mini-count">{all.length}</span></div>
        <div className="status-select"><Filter size={14}/><select aria-label="Queue status" value={status} onChange={e => {setStatus(e.target.value as Queue|'All');setReason('');setDiff(null)}}>
          <option value="All">All statuses</option>{queues.map(q => <option key={q}>{q}</option>)}</select><ChevronDown size={13}/></div></div>
      <div className="filter-row">
        <label className="search"><Search size={16}/><input aria-label="Search by pair ID" placeholder="Search by pair ID…" value={search} onChange={e => setSearch(e.target.value)}/>
          {search && <button className="clear-input" aria-label="Clear search" onClick={() => setSearch('')}><X size={13}/></button>}</label>
        <div className="reason-select"><ListFilter size={16}/><select aria-label="Filter by reason" value={reason} onChange={e=>setReason(e.target.value)}>
          <option value="">All reasons</option>{reasons.map(r => <option key={r}>{r}</option>)}</select><ChevronDown size={14}/></div>
        <label className="toggle"><input type="checkbox" checked={changed} onChange={e=>setChanged(e.target.checked)}/><span className="switch" aria-hidden="true"/><span>Changed since last file</span></label>
      </div>
      <div className="table-scroll"><table className="queue-table"><thead><tr>
        <th>Pair ID</th><th>Site</th><th>Point of care</th><th>Lab result</th><th>Review reason</th><th>Due <small>(AWST)</small></th><th>Owner</th><th><span className="visually-hidden">Evidence</span></th>
      </tr></thead><tbody>{rows.map(c => <tr key={c.key} onClick={() => onSelect(c.key)}>
        <td><button className="pair-button" onClick={e => {e.stopPropagation();onSelect(c.key)}} aria-label={'Open ' + c.pairId}>{c.pairId}</button></td>
        <td>{c.site}</td><td><Result value={c.poc}/></td><td><Result value={c.lab}/></td><td><Reason item={c}/></td>
        <td className={'due ' + (c.eligible ? 'overdue' : '')} title={formatTime(c.due)}>{compactTime(c.due)}</td>
        <td className={c.owner ? '' : 'unassigned'}>{c.owner || 'Unassigned'}</td><td className="row-arrow"><ChevronRight size={15}/></td>
      </tr>)}</tbody></table></div>
      {!rows.length && <div className="empty-state"><Search size={22}/><strong>No pairs match this view</strong><button onClick={clear} className="text-button">Show all pairs</button></div>}
      <div className="table-foot"><span>Showing <b>{rows.length}</b> of <b>{all.length}</b> pairs{diff && ' · ' + diffFields.find(f=>f.key===diff)?.label}</span>
        {diff ? <button className="text-button" onClick={clear}>Clear filters</button> : <span className="table-hint">Select a pair to view evidence <ChevronRight size={13}/></span>}</div>
    </section>
    <FollowupShortcut groups={groups} onDraft={onDraft} onFollowup={onFollowup}/>
    <Exceptions state={state}/>
  </>
}

export function FollowupPage({state,onSelect,onDraft}:{state:ReviewState;onSelect(key:string):void;onDraft(keys:string[]):void}) {
  const groups = eligibleGroups(state)
  const open = cases(state).filter(c => c.requestOpen)
  return <div className="secondary-page"><section className="panel"><h2>Eligible groups <span className="mini-count">{groups.length}</span></h2>
    <p>Each draft covers overdue pairs from one site and reference lab.</p>
    {groups.map(group => <div className="group-row" key={group[0].key}><span className="tile-icon"><Mail size={20}/></span><div><strong>{group[0].site} · {group[0].labName}</strong><p>{group.map(c=>c.pairId).join(', ')}</p></div>
      <button className="btn primary" onClick={() => onDraft(group.map(c=>c.key))}>Prepare draft <ArrowRight size={15}/></button></div>)}
    {!groups.length && <div className="inline-empty"><CheckCheck size={18}/> No pairs currently qualify for a new request.</div>}
  </section><section className="panel"><h2>Open requests <span className="mini-count">{open.length}</span></h2>
    {open.length ? open.map(c => <button className="activity-line" key={c.key} onClick={() => onSelect(c.key)}><BellRing size={17}/><b>{c.pairId}</b><span>{c.site} · {c.labName}</span><span>{c.reason}</span><ChevronRight size={15}/></button>)
    : <div className="inline-empty"><Mail size={18}/> No simulated requests are open.</div>}
  </section></div>
}
