import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import FollowUp from './FollowUp'
import { approvalStore, approveText, canCopy, copyApprovedText, reconcile, recordApproval, savedApprovals, type FollowUpContext } from './evidence'
import { followUpDraft, followUpWarnings, reconcileFollowUp, type FollowUpVisit } from './followUpRecords'
import { decodeDataset, type FollowUpStatus } from './model'
import { percentText } from './metrics'
import { fullScope } from './scope'

const visit: FollowUpVisit = { referral: 'yes', completion: 'no', treatment: 'yes', hasOutcomeComment: false }
const scope = { region: '', site: '', from: '2024-02-01', to: '2024-02-29', method: 'all' } as const
const selection = 'All trial communities · 1 Feb – 29 Feb 2024 · Both test methods'
const source = {
  schema: 1, fingerprint: 'release', start: scope.from, end: scope.to,
  sites: [{ id: 'C', name: 'Community', regionId: 'R', regionName: 'Region', rollout: null, population: null }],
  rows: [[scope.from, null, 'C', 1, 2, 0, 0, 0, 1, 2, null, 0, 1, 0, 0, 0, 0]],
}

describe('follow-up reconciliation', () => {
  it('partitions all sixteen flag combinations without adding a known referral twice', () => {
    const flags: FollowUpStatus[] = ['yes', 'no', 'unknown', 'conflict']
    const visits = flags.flatMap(referral => flags.map(completion => ({ ...visit, referral, completion })))
    const c = reconcileFollowUp(visits)
    expect(c).toMatchObject({ tested: 16, noReferral: 1, referred: 4, complete: 1, incomplete: 1,
      unknownOutcome: 2, statusUnknown: 4, dataConflict: 7, blankComments: 1, treated: 1 })
    expect(c.referred + c.noReferral + c.statusUnknown + c.dataConflict).toBe(c.tested)
    expect(c.complete + c.incomplete + c.unknownOutcome).toBe(c.referred)
    expect(percentText(c.complete, c.referred)).toBe('25%')
    for (const row of Object.values(c.crossTab)) expect(Object.values(row)).toEqual([1, 1, 1, 1])
  })

  it('keeps missing and conflicting outcomes in the known referral denominator', () => {
    const c = reconcileFollowUp([
      { ...visit, completion: 'unknown' }, { ...visit, completion: 'conflict' },
      { ...visit, completion: 'yes' }, { ...visit, referral: 'no', completion: 'yes' },
      { ...visit, referral: 'unknown' },
    ])
    expect(c).toMatchObject({ tested: 5, referred: 3, complete: 1, incomplete: 0, noReferral: 0,
      unknownOutcome: 2, dataConflict: 1, statusUnknown: 1, blankComments: 0, treated: 0 })
    const draft = followUpDraft(c, selection, [])
    expect(draft?.facts).toContain('1/3 (33.3%), with 2 unknown outcomes')
    expect(draft?.note).toContain('Verify the unknown or conflicting statuses')
  })

  it('counts treatment and trimmed comment flags only within the referred-and-incomplete set', () => {
    const c = reconcileFollowUp([visit, { ...visit, treatment: 'missing', hasOutcomeComment: true },
      { ...visit, treatment: 'no' }, { ...visit, referral: 'no' }, { ...visit, completion: 'yes' }])
    expect(c).toMatchObject({ tested: 5, referred: 4, incomplete: 3, treated: 1, unknownTreatment: 1, blankComments: 2 })
    expect(followUpDraft(c, selection, [])?.facts).toContain('Treatment status was unavailable for 1 of these visits.')
  })

  it('distinguishes no referrals, zero completions, unknown referral status and no tested visits', () => {
    const none = reconcileFollowUp([{ ...visit, referral: 'no' }])
    const unverified = reconcileFollowUp([{ ...visit, referral: 'unknown' }])
    expect(followUpDraft(none, selection, [])?.facts).toContain('No referrals recorded')
    expect(followUpDraft(none, selection, [])?.facts).not.toContain('%')
    expect(followUpDraft(unverified, selection, [])?.facts).toContain('Status unknown for 1/1 tested visits')
    expect(followUpDraft(reconcileFollowUp([visit]), selection, [])?.facts).toContain('0/1 (0%)')
    expect(followUpDraft(reconcileFollowUp([]), selection, [])).toBeNull()
    const data = decodeDataset({ ...source, schema: 2, rows: [] })
    const html = renderToStaticMarkup(<FollowUp data={data} tests={[]} scope={fullScope(data)} quality={reconcile([])} onQuality={() => {}}/>)
    expect(html).toContain('No data')
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Prepare handover/)
    expect(html).not.toContain('0%')
  })

  it('discloses both partial calendar edges and small tested or referral denominators', () => {
    const c = reconcileFollowUp([visit])
    const warnings = followUpWarnings(c, { ...scope, from: '2024-02-25', to: '2024-03-02' })
    expect(warnings).toEqual(['Partial month covers 25 Feb – 29 Feb 2024.', 'Partial month covers 1 Mar – 2 Mar 2024.',
      'Small sample of 1 tested visit.', 'Completion is based on only 1 known referral.'])
    for (const warning of warnings) expect(followUpDraft(c, selection, warnings)?.facts).toContain(warning)
    expect(followUpWarnings(reconcileFollowUp(Array(10).fill(visit)), scope)).toEqual([])
  })

  it('reads earlier extracts as unknown and rejects malformed flags or comment text in the new format', () => {
    const old = decodeDataset(source)
    expect(reconcileFollowUp(old.tests)).toMatchObject({ tested: 1, statusUnknown: 1, noReferral: 0 })
    const row = source.rows[0]
    for (const flags of [[2, 4, false], [2, 1, 'raw comment'], [2, 1]]) {
      expect(() => decodeDataset({ ...source, schema: 2, rows: [[...row, ...flags]] })).toThrow(/incompatible/)
    }
    const data = decodeDataset({ ...source, schema: 2, rows: [[...row, 2, 1, true]] })
    expect(reconcileFollowUp(data.tests)).toMatchObject({ incomplete: 1, treated: 1, blankComments: 0 })
  })
})

describe('shift handover approval and copying', () => {
  const figures = reconcileFollowUp([visit])
  const context: FollowUpContext = { kind: 'follow-up', data: 'release', scope, figures, reviewer: 'Shift lead', rule: 'Follow-up record review' }
  const at = '2026-12-12T03:00:00.000Z'
  const draft = followUpDraft(figures, selection, [])!
  const text = [draft.facts, draft.note, 'Reviewer · Shift lead'].join('\n\n')
  const signed = approveText(context, text, at)

  afterEach(() => vi.unstubAllGlobals())

  it('requires a role, nonempty tested scope and explicit approval', async () => {
    expect(() => approveText({ ...context, reviewer: '' }, text, at)).toThrow(/role/)
    expect(() => approveText({ ...context, figures: reconcileFollowUp([]) }, text, at)).toThrow(/No tested visits/)
    await expect(copyApprovedText(null, context, text, null)).rejects.toThrow(/Approve/)
  })

  it('rechecks the source, every filter, figures, reviewer and edited text before any copy', async () => {
    const writeText = vi.fn()
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const changed: FollowUpContext[] = [
      { ...context, data: 'new release' }, { ...context, reviewer: 'Clinic manager' },
      { ...context, figures: reconcileFollowUp([{ ...visit, hasOutcomeComment: true }]) },
      ...Object.entries({ jurisdiction: 'WA', site: 'C', region: 'R', from: '2024-02-02', to: '2024-02-28', method: 'PoCT' })
        .map(([key, value]) => ({ ...context, scope: { ...scope, [key]: value } })),
    ]
    for (const change of changed) await expect(copyApprovedText(signed, change, text, null)).rejects.toThrow(/Approve/)
    const edited = text.replace(draft.note, 'Verify statuses with the shift lead.')
    await expect(copyApprovedText(signed, context, edited, null)).rejects.toThrow(/Approve/)
    expect(writeText).not.toHaveBeenCalled()
    const revised = approveText(changed[0], edited, at)
    expect(await copyApprovedText(revised, changed[0], edited, null)).toEqual({ approval: revised, manual: false })
    expect(writeText).toHaveBeenCalledExactlyOnceWith(edited)
  })

  it('offers the exact approved version for manual copy when clipboard access fails', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } })
    const result = await copyApprovedText(signed, context, text, null)
    expect(result).toEqual({ approval: signed, manual: true })
    expect(canCopy(result.approval, context, result.approval.text)).toBe(true)
    expect(canCopy(result.approval, { ...context, reviewer: '' }, result.approval.text)).toBe(false)
    const staleField = { value: 'different text', isConnected: true, select: vi.fn() }
    await copyApprovedText(signed, context, text, staleField as unknown as HTMLTextAreaElement)
    expect(staleField.select).not.toHaveBeenCalled()
  })

  it('appends the role, time, source and approved version alongside earlier official approvals', () => {
    const previous = { data: 'old', scope, rule: 'Comparison', mode: 'all', at, scopeText: selection }
    const store = new Map([[approvalStore, JSON.stringify([previous])], ['streplink.demo.v1', 'training state']])
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k), setItem: (k: string, v: string) => store.set(k, v) })
    recordApproval({ ...context, at: signed.at, scopeText: selection, approvedText: signed.text })
    expect(savedApprovals()).toEqual([previous, { ...context, at, scopeText: selection, approvedText: text }])
    expect(store.get('streplink.demo.v1')).toBe('training state')
  })
})
