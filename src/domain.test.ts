import { describe, expect, it } from 'vitest'
import {
  acknowledge, applySnapshot, approveDraft, assignOwner, cases, editDraft, eligibleGroups,
  episodeKey, initialState, logDraftEvent, prepareDraft, queueCounts, recordRequest, reviewDiscordance,
  type ReviewState, type Snapshot, type SourceRow,
} from './domain'
import { demoSnapshot } from './files'

const key = (id: string) => episodeKey('Clinic A', id)
const record = (state: ReviewState, id: string) => cases(state).find(c => c.key === key(id))!
const initial = () => initialState(demoSnapshot(1))
const baseline = demoSnapshot(1)
const at = baseline.asOf
const overdue = baseline.rows.find(r => r.pairId === 'S005')!
const withRows = (rows: SourceRow[], version: 1 | 2 = 1): Snapshot => ({ ...demoSnapshot(version), rows })
const overdueWith = (patch: Partial<SourceRow>) => initialState(withRows([{ ...overdue, ...patch }]))
const ids = (state: ReviewState, queue: string) => cases(state).filter(c => c.queue === queue).map(c => c.pairId)

describe('coordinator workflow', () => {
  it('completes the deterministic review, draft, return and acknowledgement sequence without altering source evidence', () => {
    let state = initial()
    const original = structuredClone(state.snapshot)
    expect(Object.values(queueCounts(state))).toEqual([4, 1, 0, 3])
    expect(ids(state, 'Needs review')).toEqual(['S003', 'S005', 'S006', 'S007'])
    expect(record(state, 'S004')).toMatchObject({ reason: 'Within due time', eligible: false })
    expect(record(state, 'S007')).toMatchObject({ lab: 'Conflicting', agreement: 'Not comparable', eligible: false })
    expect(record(state, 'S008').reason).toBe('Not expected')
    expect(eligibleGroups(state).map(group => group.map(c => c.pairId))).toEqual([['S005', 'S006']])
    expect(() => reviewDiscordance(state, key('S003'), '  ', at)).toThrow(/note/i)
    state = assignOwner(state, key('S005'), 'Alex', at, 'Sam')
    state = reviewDiscordance(state, key('S003'), 'Compared both final values in the extract.', at, 'Sam')
    const draft = approveDraft(state, prepareDraft(state, [key('S005'), key('S006')]))
    expect(draft.text).toContain('S005 and S006')
    expect(() => recordRequest(state, draft, at, 'Sam')).toThrow(/copy/i)
    state = logDraftEvent(state, draft, 'Draft approved', at, 'Sam')
    state = logDraftEvent(state, draft, 'Draft copied', at, 'Sam')
    expect(ids(state, 'Awaiting reply')).toEqual([])
    state = recordRequest(state, draft, at, 'Sam')
    expect(Object.values(queueCounts(state))).toEqual([1, 1, 2, 4])
    expect(state.history.at(-1)).toMatchObject({ actor: 'Sam', at, keys: draft.keys, version: '01', note: draft.text })
    expect(() => recordRequest(state, draft, at, 'Sam')).toThrow(/eligible/)
    expect(state.snapshot).toEqual(original)

    state = applySnapshot(state, demoSnapshot(2))
    expect(Object.values(queueCounts(state))).toEqual([3, 1, 1, 3])
    expect(ids(state, 'Needs review')).toEqual(['S002', 'S005', 'S007'])
    expect(record(state, 'S003')).toMatchObject({ reviewed: true, agreement: 'Discordant' })
    expect(record(state, 'S005')).toMatchObject({ needsAck: true, owner: 'Alex', requestOpen: false, agreement: 'Concordant' })
    expect(record(state, 'S006')).toMatchObject({ requestOpen: true, queue: 'Awaiting reply' })
    expect(state.diff).toMatchObject({ returned: [key('S005')], changed: [key('S002')], outstanding: [key('S006')] })
    expect(state.diff.changes[key('S002')]).toContainEqual({ field: 'Lab result', oldValue: 'Negative', newValue: 'Positive' })
    expect(record(state, 'S005').history.map(e => e.action)).toContain('Simulated request recorded')
    expect(applySnapshot(state, demoSnapshot(2))).toBe(state)
    state = acknowledge(state, key('S005'), state.snapshot.asOf)
    expect(record(state, 'S005').queue).toBe('No action')
    expect(() => acknowledge(state, key('S005'), state.snapshot.asOf)).toThrow()
    expect(applySnapshot(state, demoSnapshot(2))).toBe(state)
  })

  it.each([{ site: 'Clinic B' }, { labName: 'Lab 2' }])('refuses mixed batches (%o)', patch => {
    const other = { ...overdue, ...patch, pairId: '0002' }
    const state = initialState(withRows([overdue, other]))
    const keys = cases(state).map(c => c.key)
    expect(eligibleGroups(state)).toHaveLength(2)
    expect(() => prepareDraft(state, keys)).toThrow(/one site/)
  })

  it('invalidates approval on editing or a source update, including when the pair is still eligible', () => {
    const state = initial()
    const approved = approveDraft(state, prepareDraft(state, [key('S006')]))
    const edited = editDraft(approved, 'Please confirm the status of S006.')
    expect(edited.approved).toBe(false)
    expect(() => recordRequest(state, edited, at)).toThrow(/approve/i)
    expect(() => recordRequest(state, { ...approved, text: 'Changed after approval' }, at)).toThrow()
    expect(() => recordRequest(applySnapshot(state, demoSnapshot(2)), approved, at)).toThrow(/source/i)
  })
})

describe('evidence and linkage', () => {
  it('links exclusively on site and pair ID, including repeated visits and leading zeros', () => {
    const rows = baseline.rows.slice(0, 2).map((r, i) => ({ ...r, pairId: i ? '0002' : '0001' }))
    const otherSite = { ...rows[0], site: 'Clinic B' }
    const entries = cases(initialState(withRows([...rows, otherSite])))
    expect(entries.map(c => c.key)).toEqual([key('0001'), episodeKey('Clinic B', '0001'), key('0002')])
    expect(new Set(entries.map(c => c.participant))).toEqual(new Set(['P01']))
  })

  it.each([
    [{ due: '' }, 'Timing unknown', 'Needs review'],
    [{ due: at }, 'Within due time', 'Waiting'],
    [{ coverage: 'incomplete' }, 'Check coverage', 'Needs review'],
    [{ expected: '' }, 'Check expectation', 'Needs review'],
    [{ lab: '?', labStatus: 'final' }, 'Verify record', 'Needs review'],
    [{ labAt: at }, 'Verify record', 'Needs review'],
    [{ labStatus: 'pending' }, 'Result pending', 'Waiting'],
    [{ labName: '' }, 'Check laboratory', 'Needs review'],
    [{ expected: 'no' }, 'Not expected', 'No action'],
  ] as const)('blocks follow-up where %o', (patch, reason, queue) => {
    const state = overdueWith(patch)
    expect(record(state, 'S005')).toMatchObject({ reason, queue, eligible: false, agreement: 'Not comparable' })
    expect(() => prepareDraft(state, [key('S005')])).toThrow()
  })

  it.each(['visit', 'specimen', 'participant', 'labName'] as const)('holds a pair with conflicting %s', field => {
    const state = initialState(withRows([overdue, { ...overdue, [field]: 'different', row: 90 }]))
    expect(cases(state)).toHaveLength(1)
    expect(record(state, 'S005')).toMatchObject({ eligible: false, agreement: 'Not comparable', reason: 'Conflicting records' })
  })

  it('keeps orphans and incomplete keys visible in separate exceptions', () => {
    const orphan = { ...overdue, kind: 'lab' as const, site: 'Clinic B', poc: '', pocStatus: '', pocAt: '', lab: '+', labStatus: 'final' }
    const noKey = { ...overdue, pairId: '' }
    const state = initialState(withRows([overdue, orphan, noKey]))
    expect(cases(state)).toHaveLength(1)
    expect(state.exceptions.map(e => e.source)).toEqual(expect.arrayContaining([orphan, noKey]))
    expect(record(state, 'S005').lab).toBe('—')
  })

  it('joins a separate collection and lab row only on an exact key with compatible identity fields', () => {
    const collection = { ...overdue, kind: 'poc' as const }
    const lab = { ...overdue, kind: 'lab' as const, row: 3, lab: '+', labStatus: 'final', poc: '', pocStatus: '', pocAt: '' }
    const pair = (row: SourceRow) => record(initialState(withRows([collection, row])), 'S005')
    expect(pair(lab)).toMatchObject({ agreement: 'Concordant', queue: 'No action' })
    expect(pair({ ...lab, specimen: 'different' })).toMatchObject({ agreement: 'Not comparable', queue: 'Needs review' })
    expect(pair({ ...lab, visit: '' })).toMatchObject({ agreement: 'Not comparable', queue: 'Needs review' })
  })

  it.each([['observe', 'No action'], ['', 'Needs review']])('respects supplied discordance protocol %s', (policy, queue) => {
    const state = overdueWith({ lab: '−', labStatus: 'final', discordancePolicy: policy })
    expect(record(state, 'S005')).toMatchObject({ agreement: 'Discordant', queue, canReview: false })
  })
})

describe('file reconciliation', () => {
  it('resolves equivalent reordered, renamed and normalised rows to exactly the same state', () => {
    const state = assignOwner(initial(), key('S005'), 'Sam', at)
    const snapshot = demoSnapshot(1)
    snapshot.rows.reverse()
    snapshot.rows = snapshot.rows.map((r, i) => ({ ...r, row: i + 2, file: 'renamed.csv', poc: r.poc === '+' ? ' Positive ' : 'negative' }))
    expect(applySnapshot(state, snapshot)).toBe(state)
  })

  it('rejects stale timestamps and time/version collisions while preserving the last good state', () => {
    const state = applySnapshot(initial(), demoSnapshot(2))
    const original = structuredClone(state)
    expect(() => applySnapshot(state, demoSnapshot(1))).toThrow(/older/)
    const snapshot = demoSnapshot(2)
    snapshot.rows[0].lab = '−'
    expect(() => applySnapshot(state, snapshot)).toThrow(/same snapshot time/)
    expect(() => applySnapshot(state, { ...snapshot, asOf: '2026-12-13T10:00:00+08:00' })).toThrow(/version/)
    expect(state).toEqual(original)
  })

  it('keeps records omitted from a full extract visible and blocks actions on their last known evidence', () => {
    const state = applySnapshot(initial(), withRows(demoSnapshot(2).rows.filter(r => r.pairId !== 'S005'), 2))
    expect(state.diff.removed).toEqual([key('S005')])
    expect(record(state, 'S005')).toMatchObject({ reason: 'Missing from file', eligible: false, changed: true })
  })

  it('shows deadline-driven changes when unchanged evidence passes its documented deadline', () => {
    const row = { ...overdue, due: at }
    const state = applySnapshot(overdueWith({ due: at }), withRows([row], 2))
    expect(state.diff.changed).toEqual([key('S005')])
    expect(state.diff.changes[key('S005')]).toContainEqual({
      field: 'Review reason', oldValue: 'Within due time', newValue: 'Overdue',
    })
    expect(record(state, 'S005')).toMatchObject({ eligible: true, changed: true })
  })

  it('reopens a reviewed discordance after a corrected final result and retains its original review note', () => {
    const reviewed = reviewDiscordance(initial(), key('S003'), 'Compared the two final values.', at)
    const next = demoSnapshot(2)
    next.rows.find(r => r.pairId === 'S003')!.lab = '−'
    const state = applySnapshot(reviewed, next)
    const corrected = record(state, 'S003')
    expect(corrected).toMatchObject({ reviewed: false, queue: 'Needs review', needsAck: true, agreement: 'Concordant' })
    expect(corrected.history).toContainEqual(expect.objectContaining({ note: 'Compared the two final values.', version: '01' }))
  })

  it('asks for protocol verification when a new file withdraws the documented discordance policy', () => {
    const reviewed = reviewDiscordance(initial(), key('S003'), 'Checked both final observations.', at)
    const next = demoSnapshot(2)
    next.rows.find(r => r.pairId === 'S003')!.discordancePolicy = 'unknown'
    const item = record(applySnapshot(reviewed, next), 'S003')
    expect(item).toMatchObject({ reviewed: true, reason: 'Check protocol', queue: 'Needs review', canReview: false })
  })

  it('preserves unmentioned delta episodes and prevents follow-up based on stale coverage', () => {
    const next = demoSnapshot(2)
    const partial = { ...next, kind: 'delta' as const, rows: next.rows.filter(r => r.pairId === 'S002') }
    const state = applySnapshot(initial(), partial)
    expect(cases(state)).toHaveLength(8)
    expect(state.diff.removed).toEqual([])
    expect(record(state, 'S005')).toMatchObject({ reason: 'Check coverage', eligible: false })
    expect(state.diff.changed).toContain(key('S002'))
  })

  it('holds a changed identity across extracts even if the earlier pair also had conflicting lab rows', () => {
    const next = demoSnapshot(2)
    const oneRecord = next.rows.find(r => r.pairId === 'S007')!
    next.rows = [...next.rows.filter(r => r.pairId !== 'S007'), { ...oneRecord, visit: 'another visit' }]
    const item = record(applySnapshot(initial(), next), 'S007')
    expect(item).toMatchObject({ reason: 'Conflicting records', agreement: 'Not comparable', needsAck: false })
  })
})
