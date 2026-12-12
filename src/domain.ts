export interface SourceRow {
  file: string
  row: number
  kind?: 'paired' | 'poc' | 'lab'
  issues?: string[]
  pairId: string
  site: string
  participant: string
  visit: string
  specimen: string
  labName: string
  poc: string
  lab: string
  pocStatus: string
  labStatus: string
  expected: string
  coverage: string
  due: string
  collectedAt: string
  pocAt: string
  labAt: string
  discordancePolicy: string
}
export interface Snapshot {
  version: string
  asOf: string
  kind: 'full' | 'delta'
  rows: SourceRow[]
}
export type Queue = 'Needs review' | 'Waiting' | 'Awaiting reply' | 'No action'
export const queues: Queue[] = ['Needs review', 'Waiting', 'Awaiting reply', 'No action']
export type Agreement = 'Concordant' | 'Discordant' | 'Not comparable'
export interface Episode {
  key: string
  pairId: string
  site: string
  participant: string
  visit: string
  specimen: string
  labName: string
  poc: string
  lab: string
  due: string
  rows: SourceRow[]
  issues: string[]
  agreement: Agreement
  pocFinal: boolean
  labFinal: boolean
  expected: string
  coverage: string
  discordancePolicy: string
}
export interface ExceptionRow { source: SourceRow; reason: string }
export interface AuditEntry {
  at: string
  actor: string
  action: string
  note: string
  version: string
  keys: string[]
}
export interface Change {field: string; oldValue: string; newValue: string}
export interface Diff {
  returned: string[]
  changed: string[]
  outstanding: string[]
  removed: string[]
  added: string[]
  changes: Record<string, Change[]>
}
interface Work {owner: string; reviewed: boolean; needsAck: boolean; requestOpen: boolean}
export interface ReviewState {
  snapshot: Snapshot
  episodes: Episode[]
  exceptions: ExceptionRow[]
  work: Record<string, Work>
  history: AuditEntry[]
  diff: Diff
  missing: string[]
  uncovered: string[]
}
export interface CaseView extends Episode, Work {
  queue: Queue
  reason: string
  detail: string
  changed: boolean
  eligible: boolean
  canReview: boolean
  history: AuditEntry[]
}
export interface Draft {text: string; keys: string[]; version: string; asOf: string; approved: boolean; approval: string}

const materialFields = {
  participant: 'Participant', visit: 'Visit', specimen: 'Specimen type', labName: 'Laboratory',
  poc: 'Point-of-care result', lab: 'Lab result', pocStatus: 'Point-of-care status', labStatus: 'Lab status',
  expected: 'Reference expected', coverage: 'Extract coverage', due: 'Due time',
  collectedAt: 'Collection time', pocAt: 'Point-of-care result time', labAt: 'Lab result time',
  discordancePolicy: 'Discordance policy',
} as const

type MaterialField = keyof typeof materialFields
const fields = Object.keys(materialFields) as MaterialField[]
const dateFields = new Set<MaterialField>(['due', 'collectedAt', 'pocAt', 'labAt'])
const codeFields = new Set<MaterialField>(['expected', 'coverage', 'pocStatus', 'labStatus', 'discordancePolicy', 'specimen'])
const distinct = (values: string[]) => [...new Set(values)].sort()
const clean = (value: string) => value.trim()
export const episodeKey = (site: string, pairId: string) => JSON.stringify([site.trim(), pairId.trim()])

export function validTimestamp(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-](\d{2}):(\d{2}))$/i.exec(value)
  if (!match) return false
  const [, year, month, day, hour, minute, second, offsetHour, offsetMinute] = match
  const daysInMonth = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate()
  return +month >= 1 && +month <= 12 && +day >= 1 && +day <= daysInMonth && +hour < 24 && +minute < 60 &&
    Number(second || 0) < 60 && Number(offsetHour || 0) < 24 && Number(offsetMinute || 0) < 60 && Number.isFinite(Date.parse(value))
}
function normal(field: MaterialField, raw: string) {
  const value = clean(raw)
  if (field === 'lab' || field === 'poc') {
    if (['+', 'positive'].includes(value.toLowerCase())) return 'Positive'
    if (['-', '−', 'negative'].includes(value.toLowerCase())) return 'Negative'
  }
  if (codeFields.has(field)) return value.toLowerCase()
  if (dateFields.has(field) && validTimestamp(value)) return new Date(value).toISOString()
  return value
}
function recordKind(row: SourceRow): 'paired' | 'poc' | 'lab' {
  if (row.kind) return row.kind
  const hasPoc = [row.poc, row.pocStatus, row.pocAt].some(v => clean(v) !== '')
  const hasLab = [row.lab, row.labStatus, row.labAt].some(v => clean(v) !== '')
  return !hasPoc && hasLab ? 'lab' : 'paired'
}
function belongs(row: SourceRow, field: MaterialField) {
  if (['lab', 'labStatus', 'labAt'].includes(field)) return recordKind(row) !== 'poc'
  if (['poc', 'pocStatus', 'pocAt'].includes(field)) return recordKind(row) !== 'lab'
  return true
}
function valuesFor(rows: SourceRow[], field: MaterialField) {
  return distinct(rows.filter(row => belongs(row, field)).map(row => normal(field, row[field])).filter(Boolean))
}
function effective(rows: SourceRow[], field: MaterialField) {
  return valuesFor(rows, field).join(' / ')
}
const codes: Partial<Record<MaterialField, string[]>> = {
  poc: ['Positive', 'Negative'], lab: ['Positive', 'Negative'], pocStatus: ['final','pending'], labStatus: ['final','pending'],
  expected: ['yes','no','unknown'], coverage: ['complete','incomplete','unknown'], discordancePolicy: ['review','observe','unknown'],
}
function rowIssues(row: SourceRow) {
  const issues = [...(row.issues ?? [])]
  for (const field of fields) {
    const value = normal(field, row[field])
    if (!value) continue
    if (codes[field] && !codes[field]?.includes(value)) issues.push(`Unmapped ${materialFields[field].toLowerCase()} “${row[field]}”.`)
    if (dateFields.has(field) && !validTimestamp(value)) issues.push(`Invalid ${materialFields[field].toLowerCase()}.`)
    if (!belongs(row, field)) issues.push(`${materialFields[field]} is incompatible with a ${row.kind} row.`)
  }
  for (const side of ['poc', 'lab'] as const) {
    if (!belongs(row, side)) continue
    const status = normal(`${side}Status`, row[`${side}Status`])
    if (status === 'final' && !clean(row[side])) issues.push(`Final ${side} status has no result.`)
    if (!status && clean(row[side])) issues.push(`A ${side} result has no documented status.`)
    if (!status && !clean(row[side]) && row[`${side}At`].trim()) issues.push(`A ${side} result time is recorded without a result or status.`)
  }
  return issues
}
function fingerprint(row: SourceRow) {
  return JSON.stringify([episodeKey(row.site,row.pairId), recordKind(row), ...fields.map(f => normal(f,row[f])), distinct(row.issues ?? [])])
}
function buildEpisode(key: string, rows: SourceRow[]): Episode {
  const first = rows[0]
  const issues = rows.flatMap(rowIssues)
  for (const field of fields) {
    if (valuesFor(rows, field).length > 1) issues.push(`Conflicting ${materialFields[field].toLowerCase()} values in this file.`)
  }
  for (const kind of ['paired','poc','lab']) {
    const sameKind = rows.filter(r => recordKind(r) === kind)
    if (distinct(sameKind.map(fingerprint)).length > 1 && !issues.length) issues.push('Conflicting duplicate records in this file.')
  }
  if (rows.some(row => recordKind(row) === 'lab') && rows.length > 1 && rows.some(row => !clean(row.visit) || !clean(row.specimen))) {
    issues.push('Visit or specimen type is missing on a record being linked.')
  }
  const result = (side: 'poc' | 'lab') => {
    const values = valuesFor(rows, side)
    if (values.length > 1) return 'Conflicting'
    if (effective(rows, `${side}Status`) === 'pending') return 'Pending'
    if (!values.length) return '—'
    return ['Positive','Negative'].includes(values[0]) ? values[0] : 'Unknown'
  }
  const poc = result('poc'), lab = result('lab')
  const isFinal = (side: 'poc' | 'lab') => effective(rows, `${side}Status`) === 'final' && ['Positive','Negative'].includes(result(side))
  const pocFinal = isFinal('poc'), labFinal = isFinal('lab')
  const agreement: Agreement = !issues.length && pocFinal && labFinal ? (poc === lab ? 'Concordant' : 'Discordant') : 'Not comparable'
  return {
    key,site:clean(first.site),pairId:clean(first.pairId),rows,issues:distinct(issues),poc,lab,pocFinal,labFinal,agreement,
    participant:effective(rows,'participant'),visit:effective(rows,'visit'),specimen:effective(rows,'specimen'),
    labName:effective(rows,'labName'),due:effective(rows,'due'),expected:effective(rows,'expected'),
    coverage:effective(rows,'coverage'),discordancePolicy:effective(rows,'discordancePolicy'),
  }
}
export function inspectRows(rows: SourceRow[]) {
  const groups = new Map<string, SourceRow[]>()
  const exceptions: ExceptionRow[] = []
  for (const row of rows) {
    if (!clean(row.site) || !clean(row.pairId)) {
      exceptions.push({source:row,reason:'Missing site or pair ID. The documented matching key is incomplete.'})
      continue
    }
    const key = episodeKey(row.site, row.pairId)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(row)
  }
  const episodes: Episode[] = []
  for (const [key, group] of groups) {
    if (group.every(r => recordKind(r) === 'lab')) {
      for (const source of group) exceptions.push({source, reason:'Unlinked laboratory record. No collection episode with this key in the file.'})
    } else episodes.push(buildEpisode(key, group))
  }
  episodes.sort((a,b) => a.pairId.localeCompare(b.pairId) || a.site.localeCompare(b.site))
  return {episodes, exceptions}
}
const freshWork = (): Work => ({owner:'',reviewed:false,needsAck:false,requestOpen:false})
const emptyDiff = (): Diff => ({returned:[],changed:[],added:[],outstanding:[],removed:[],changes:{}})
function checkSnapshot(snapshot: Snapshot, importedAt: string) {
  if (!snapshot.version.trim() || !validTimestamp(snapshot.asOf) || !validTimestamp(importedAt) || !['full','delta'].includes(snapshot.kind)) {
    throw new Error('A file needs a version, a valid snapshot type and timestamp with timezone.')
  }
}
export function initialState(snapshot: Snapshot, importedAt = snapshot.asOf): ReviewState {
  checkSnapshot(snapshot,importedAt)
  const {episodes, exceptions} = inspectRows(snapshot.rows)
  return {snapshot,episodes,exceptions,work:{},missing:[],uncovered:[],diff:emptyDiff(),history:[{
    at: importedAt,actor:'StrepLink',action:'File imported',note:`${snapshot.kind === 'full' ? 'Full' : 'Delta'} snapshot as of ${snapshot.asOf}.`,
    version:snapshot.version,keys:episodes.map(ep => ep.key),
  }]}
}

function context(ep: Episode, state: ReviewState, work: Work) {
  type Disposition = {queue: Queue; reason:string; detail:string; eligible:boolean; canReview:boolean; needsAck:boolean}
  function cue(queue:Queue, reason:string, detail:string, flags: Partial<Pick<Disposition,'eligible'|'canReview'|'needsAck'>> = {}): Disposition {
    return {queue, reason, detail, eligible:false, canReview:false, needsAck:false, ...flags}
  }
  if (state.missing.includes(ep.key)) return cue('Needs review','Missing from file','This episode was present earlier and is absent from a full snapshot. Verify the source extract. The evidence shown is the last available record.')
  if (ep.issues.length) return cue('Needs review',ep.issues.some(i => /conflict/i.test(i)) ? 'Conflicting records' : 'Verify record',ep.issues.join(' '))
  if (ep.agreement === 'Discordant') {
    const detail = 'The two final results differ. Review the source records and document the observation.'
    if (ep.discordancePolicy !== 'review' && ep.discordancePolicy !== 'observe') {
      return cue('Needs review','Check protocol','The final results differ. Verify the missing discordance policy before recording a review disposition.')
    }
    if (work.reviewed) return cue('No action','Reviewed','The discordance was reviewed with a note. Both original results are preserved.')
    if (ep.discordancePolicy === 'observe') return cue(work.needsAck ? 'Needs review' : 'No action',work.needsAck ? 'Result returned' : 'Discordant','The supplied protocol records the difference as an observation.',{needsAck:work.needsAck})
    return cue('Needs review','Discordant',detail,{canReview:true})
  }
  if (work.needsAck && ep.labFinal) return cue('Needs review','Result returned','The reference result was added or updated in a later file. Acknowledge the change after checking the source evidence.',{needsAck:true})
  if (ep.agreement === 'Concordant') return cue('No action','Concordant','The final point-of-care and reference results agree.')
  if (ep.labFinal) return cue('Needs review','Check point-of-care result','A final reference result is available. A comparable final point-of-care result is missing.')
  if (ep.expected === 'no') return cue('No action','Not expected','This episode explicitly records that a reference test is not expected.')
  if (work.requestOpen) return cue('Awaiting reply','Request recorded','A simulated request is open. Check for a returned result in the next file.')
  if (ep.expected !== 'yes') return cue('Needs review','Check expectation','The record does not establish whether a reference result is expected.')
  if (ep.coverage !== 'complete' || state.uncovered.includes(ep.key)) return cue('Needs review','Check coverage','The latest extract does not establish complete reference coverage for this episode.')
  if (!ep.due) return cue('Needs review','Timing unknown','The reference test is expected and no due time is documented.')
  if (ep.lab === 'Pending') return cue('Waiting','Result pending','The laboratory has documented a pending result. Wait for a final result before comparing.')
  if (Date.parse(ep.due) >= Date.parse(state.snapshot.asOf)) return cue('Waiting','Within due time','The expected reference result was still within its documented due time at the snapshot time.')
  if (!ep.labName) return cue('Needs review','Check laboratory','The reference result is overdue. Verify the receiving laboratory before preparing a query.')
  if (!ep.pocFinal) return cue('Needs review','Verify record','The reference result is overdue. Verify the incomplete point-of-care record before preparing a query.')
  return cue('Needs review','Overdue','The reference result is absent from a complete extract after its documented due time.',{eligible:true})
}
export function cases(state: ReviewState): CaseView[] {
  const changed = new Set([...state.diff.changed,...state.diff.returned,...state.diff.added,...state.diff.removed])
  const history = new Map<string, AuditEntry[]>()
  for (const entry of state.history) {
    for (const key of entry.keys) {
      const events = history.get(key)
      if (events) events.push(entry)
      else history.set(key, [entry])
    }
  }
  return state.episodes.map(ep => {
    const work = state.work[ep.key] ?? freshWork()
    return {...ep,...work,...context(ep,state,work),changed:changed.has(ep.key),history:history.get(ep.key) ?? []}
  })
}
export function queueCounts(state: ReviewState) {
  const counts: Record<Queue, number> = {'Needs review':0,'Waiting':0,'Awaiting reply':0,'No action':0}
  for (const entry of cases(state)) counts[entry.queue]++
  return counts
}
function sourceSignature(snapshot: Snapshot) {
  return JSON.stringify([snapshot.kind, snapshot.rows.map(fingerprint).sort()])
}
function fieldChanges(before: Episode, after: Episode): Change[] {
  const changes: Change[] = []
  for (const field of fields) {
    const oldValue = effective(before.rows,field), newValue = effective(after.rows,field)
    if (oldValue !== newValue) changes.push({field:materialFields[field],oldValue:oldValue || 'Blank',newValue:newValue || 'Blank'})
  }
  if (before.issues.join(' ') !== after.issues.join(' ')) changes.push({field:'Verification',oldValue:before.issues.join(' ') || 'Clear',newValue:after.issues.join(' ') || 'Clear'})
  return changes
}
function sourceLabel(ep: Episode) {
  return ep.rows.map(row => `${row.file} row ${row.row}`).join(', ')
}
export function applySnapshot(state: ReviewState, snapshot: Snapshot, importedAt = snapshot.asOf): ReviewState {
  checkSnapshot(snapshot, importedAt)
  const elapsed = Date.parse(snapshot.asOf) - Date.parse(state.snapshot.asOf)
  if (elapsed < 0) throw new Error('This file is older than the current snapshot.')
  if (elapsed === 0 && sourceSignature(snapshot) === sourceSignature(state.snapshot)) return state
  if (elapsed === 0) throw new Error('Files with the same snapshot time contain different data. Verify the source version.')
  if (state.history.some(e => e.action === 'File imported' && e.version === snapshot.version)) throw new Error('This source version has already been used. Verify the file version.')
  const incoming = initialState(snapshot, importedAt)
  const previous = new Map(state.episodes.map(ep => [ep.key,ep]))
  const incomingKeys = new Set(incoming.episodes.map(ep => ep.key))
  const absent = state.episodes.filter(ep => !incomingKeys.has(ep.key))
  const missing = snapshot.kind === 'full' ? absent.map(ep => ep.key) : state.missing.filter(key => !incomingKeys.has(key))
  const diff = emptyDiff()
  diff.removed = missing.filter(key => !state.missing.includes(key))
  const work = {...state.work}
  const updates: AuditEntry[] = []
  function log(key:string, action:string,note:string) {
    updates.push({at:importedAt, actor:'StrepLink', action,note,version:snapshot.version,keys:[key]})
  }
  for (const key of diff.removed) log(key,'Missing from file','Episode omitted from a full snapshot. Previous evidence retained for verification.')
  for (const ep of incoming.episodes) {
    const old = previous.get(ep.key)
    if (!old) { diff.added.push(ep.key); continue }
    const identityChanged = (['participant','visit','specimen'] as const).some(field => {
      const prior = valuesFor(old.rows, field)
      const current = valuesFor(ep.rows, field)
      return prior.length > 0 && current.length > 0 && current.every(value => !prior.includes(value))
    })
    if (identityChanged || old.issues.includes('Conflicting episode identity across source versions.')) ep.issues.push('Conflicting episode identity across source versions.')
    if (ep.issues.length) ep.agreement = 'Not comparable'
    const changes = fieldChanges(old,ep)
    if (state.missing.includes(ep.key)) changes.push({field:'File presence',oldValue:'Missing',newValue:'Present'})
    if (!changes.length) continue
    const returned = !old.labFinal && ep.labFinal && !ep.issues.length
    const resultChanged = ['poc','lab','pocStatus','labStatus','pocAt','labAt','specimen','visit','participant'].some(f => changes.some(c => c.field === materialFields[f as MaterialField])) || (old.issues.length > 0 && !ep.issues.length)
    diff.changes[ep.key] = changes
    if (returned) diff.returned.push(ep.key)
    else diff.changed.push(ep.key)
    const prior = work[ep.key] ?? freshWork()
    work[ep.key] = {...prior,
      reviewed:resultChanged ? false : prior.reviewed,
      needsAck:ep.labFinal && (resultChanged || prior.needsAck),
      requestOpen:prior.requestOpen && !(ep.labFinal && !ep.issues.length),
    }
    const summary = changes.map(c => `${c.field}: ${c.oldValue} → ${c.newValue}`).join(' · ')
    log(ep.key, returned ? 'Result returned' : 'Source updated',`${summary}. Previous evidence: ${sourceLabel(old)}. New evidence: ${sourceLabel(ep)}.`)
  }
  const episodes = [...incoming.episodes,...absent].sort((a,b) => a.pairId.localeCompare(b.pairId) || a.site.localeCompare(b.site))
  const exceptions = snapshot.kind === 'full' ? incoming.exceptions : mergeExceptions(state.exceptions,incoming.exceptions,incomingKeys)
  const next = {...incoming,episodes,exceptions,work,missing,diff,uncovered:absent.map(ep => ep.key)}
  for (const item of cases(next)) {
    const old = previous.get(item.key)
    if (!old) continue
    if (!item.labFinal && !item.issues.length && !missing.includes(item.key) && (item.eligible || item.requestOpen)) {
      diff.outstanding.push(item.key)
    }
    // An unchanged source row can cross its deadline or lose current extract coverage.
    if (diff.changes[item.key] || missing.includes(item.key)) continue
    const prior = context(old, state, state.work[item.key] ?? freshWork())
    if (prior.reason !== item.reason) {
      diff.changed.push(item.key)
      diff.changes[item.key] = [{ field: 'Review reason', oldValue: prior.reason, newValue: item.reason }]
      log(item.key, 'Review reason changed', `${prior.reason} → ${item.reason}. ${item.detail}`)
    }
  }
  next.history = [...state.history, ...incoming.history, ...updates]
  return next
}
function mergeExceptions(old:ExceptionRow[], incoming:ExceptionRow[], keys:Set<string>) {
  const identities = new Set(incoming.map(e => fingerprint(e.source)))
  return [...old.filter(e => !keys.has(episodeKey(e.source.site,e.source.pairId)) && !identities.has(fingerprint(e.source))),...incoming]
}

function requireCase(state:ReviewState,key:string) {
  const entry = cases(state).find(c => c.key === key)
  if (!entry) throw new Error('The selected episode is unavailable.')
  return entry
}
function event(state:ReviewState, keys:string[], action:string, note:string, at:string, actor:string): AuditEntry {
  if (!validTimestamp(at) || !actor.trim()) throw new Error('An actor and a timestamp with timezone are required.')
  return {keys:[...keys],action,note,at,actor:actor.trim(),version:state.snapshot.version}
}
function updateWork(state:ReviewState, key:string, patch:Partial<Work>, entry:AuditEntry): ReviewState {
  return {...state, work:{...state.work,[key]:{...(state.work[key] ?? freshWork()), ...patch}},history:[...state.history,entry]}
}
export function assignOwner(state:ReviewState,key:string,owner:string,at:string,actor='Coordinator'): ReviewState {
  const entry = requireCase(state,key)
  const name = owner.trim()
  if (entry.owner === name) return state
  return updateWork(state,key,{owner:name},event(state,[key],'Owner updated',`${entry.owner || 'Unassigned'} → ${name || 'Unassigned'}`,at,actor))
}
export function reviewDiscordance(state:ReviewState,key:string,note:string,at:string,actor='Coordinator') {
  if (!requireCase(state,key).canReview) throw new Error('This episode is not eligible for a discordance review.')
  if (!note.trim()) throw new Error('Enter a review note before marking this discordance reviewed.')
  return updateWork(state,key,{reviewed:true,needsAck:false},event(state,[key],'Discordance reviewed',note.trim(),at,actor))
}
export function acknowledge(state:ReviewState,key:string,at:string,actor='Coordinator') {
  if (!requireCase(state,key).needsAck) throw new Error('This episode has no returned result awaiting acknowledgement.')
  return updateWork(state,key,{needsAck:false},event(state,[key],'Result acknowledged','Checked the updated reference evidence.',at,actor))
}
export function eligibleGroups(state: ReviewState) {
  const groups = new Map<string, CaseView[]>()
  for (const ep of cases(state).filter(c => c.eligible)) {
    const group = JSON.stringify([ep.site,ep.labName])
    if (!groups.has(group)) groups.set(group,[])
    groups.get(group)!.push(ep)
  }
  return [...groups.values()]
}
function batchMembers(state:ReviewState,keys:string[]) {
  if (!keys.length || keys.length !== new Set(keys).size) throw new Error('Select distinct eligible episodes for this request.')
  const selected = new Set(keys)
  const members = cases(state).filter(c => selected.has(c.key))
  if (members.length !== keys.length || members.some(c => !c.eligible)) throw new Error('Only overdue episodes eligible for a new request can be grouped.')
  if (members.some(c => c.site !== members[0].site || c.labName !== members[0].labName)) throw new Error('Select episodes from one site and one laboratory.')
  return members
}
export function prepareDraft(state:ReviewState,keys:string[]): Draft {
  const members = batchMembers(state,keys)
  const ids = members.map(ep => ep.pairId)
  const list = ids.length === 1 ? ids[0] : `${ids.slice(0,-1).join(', ')} and ${ids.at(-1)}`
  const text = `Could you confirm the status of the reference ${ids.length === 1 ? 'result' : 'results'} for ${list}? ${ids.length === 1 ? 'It was' : 'They were'} not present in the latest file.`
  return {text,keys:members.map(ep => ep.key),version:state.snapshot.version,asOf:state.snapshot.asOf,approved:false,approval:''}
}
export function editDraft(draft:Draft,text:string): Draft {
  return text === draft.text ? draft : {...draft,text,approved:false,approval:''}
}
function checkDraft(state: ReviewState,draft:Draft) {
  if (draft.version !== state.snapshot.version || draft.asOf !== state.snapshot.asOf) throw new Error('The source file changed. Prepare a fresh draft.')
  if (!draft.text.trim()) throw new Error('Enter draft text before approval.')
  batchMembers(state,draft.keys)
}
function approvalContent(draft: Draft) {
  return JSON.stringify([draft.version,draft.asOf,draft.keys,draft.text])
}
export function approveDraft(state:ReviewState,draft:Draft):Draft {
  checkDraft(state,draft)
  return {...draft,approved:true,approval:approvalContent(draft)}
}
function requireApproval(state:ReviewState,draft:Draft) {
  checkDraft(state,draft)
  if (!draft.approved || draft.approval !== approvalContent(draft)) throw new Error('Approve the current draft first.')
}
export function logDraftEvent(state:ReviewState,draft:Draft,action:'Draft approved'|'Draft copied',at:string,actor='Coordinator'): ReviewState {
  requireApproval(state,draft)
  return {...state,history:[...state.history,event(state,draft.keys,action,draft.text,at,actor)]}
}
export function recordRequest(state:ReviewState,draft:Draft,at:string,actor='Coordinator'): ReviewState {
  requireApproval(state,draft)
  const copied = state.history.some(entry =>
    entry.action === 'Draft copied' && entry.version === draft.version && entry.note === draft.text &&
    entry.keys.length === draft.keys.length && entry.keys.every((key, index) => key === draft.keys[index]))
  if (!copied) throw new Error('Copy this approved draft before recording the simulated request.')
  const work = {...state.work}
  for (const key of draft.keys) work[key] = {...(work[key] ?? freshWork()),requestOpen:true}
  return {...state,work,history:[...state.history,event(state,draft.keys,'Simulated request recorded',draft.text,at,actor)]}
}
