import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Workspace } from './Dashboard'
import GapEvidence from './GapEvidence'
import Reports from './Reports'
import { approveText, canCopy, copyApprovedText, type SurveillanceContext } from './evidence'
import { decodeDataset } from './model'
import { fullScope, inScope } from './scope'
import { gapKey, gapWeeks, latestComparison, surveillanceDraft, surveillanceSnapshot } from './surveillanceRecords'

const site = { id: 'C', name: 'Trial site', regionId: 'R', regionName: 'Region', rollout: null, population: 80 }
const test = (date: string, visit: string | null = null) =>
  [date, visit, site.id, 1, 1, 0, 2, 1, 1, 2, 0, 0, 1, 0, 0, 0, 0, 2, 1, false]
const base = {
  schema: 2, fingerprint: 'source', start: '2024-01-01', end: '2024-03-31', sites: [site],
  rows: [
    ...Array.from({ length: 8 }, (_, i) => test(new Date(Date.UTC(2024, 0, 1 + 7 * i)).toISOString().slice(0, 10))),
    test('2024-02-26', '2024-02-25'), test('2024-03-11'), test('2024-03-31'),
  ],
}
const data = decodeDataset(base)
const scope = fullScope(data)
const snapshot = surveillanceSnapshot(data, scope, inScope(data, scope))
const gap = snapshot.gaps[0]
const id = gapKey(gap)
const draft = surveillanceDraft(snapshot, id)!
const noop = () => {}

describe('surveillance workflow', () => {
  it('renders the latest complete months, all five destinations and review actions', () => {
    const page = renderToStaticMarkup(<Workspace data={data}/>)
    for (const label of ['Surveillance', 'Forecast', 'Review', 'Follow-up', 'Reports', 'Changes to review', '1 Feb – 31 Mar 2024',
      'Reporting gap in 1 community', 'Verify test results', '6 of 6 referrals marked incomplete', 'Compare rollout impact',
      'Explore tests by week', 'Prepare report', 'Training demo']) expect(page).toContain(label)
    expect(page).not.toMatch(/NaN|Infinity/)
  })

  it('uses collection dates for testing and clinic visit dates for gap evidence even at a week boundary', () => {
    const scoped = { ...scope, from: gap.start, to: gap.end }
    const view = surveillanceSnapshot(data, scoped, inScope(data, scoped))
    expect(view.totals.total).toBe(1)
    expect(view.gaps).toHaveLength(1)
    expect(gapWeeks(data, gap).map(week => week.count)).toEqual([1, 1, 1, 1, 1, 1, 1, 2, 0, 0])
    expect(latestComparison(view.months)).toBeNull()
    const html = renderToStaticMarkup(<GapEvidence data={data} snapshot={view} selected={id}
      onReport={noop} onInspect={noop} onClose={noop}/>)
    expect(html).toContain('26 Feb – 10 Mar 2024')
    expect(html).toContain('1.13 tests')
    expect(html).toContain('View weekly counts as a table')
    expect(html).toContain('Week starting')
    expect(html).toContain('Include gap in report')
    expect(html).toContain('Infection levels are unknown')
    expect(surveillanceDraft(view, id)?.facts).toContain('No tests were recorded across two complete clinic visit weeks.')
  })

  it('uses site code to break ties and excludes collections unavailable at the cutoff', () => {
    const other = { ...site, id: 'B', name: 'Zulu' }
    const through = { ...scope, to: '2024-03-10' }
    const source = decodeDataset({ ...base, sites: [site, other], rows: [
      ...base.rows, ...base.rows.map(row => [...row.slice(0, 2), other.id, ...row.slice(3)]),
      test('2024-03-12', '2024-03-01'),
    ] })
    const view = surveillanceSnapshot(source, through, inScope(source, through))
    expect(view.events.map(gapKey)).toEqual(['B/2024-02-26', 'C/2024-02-26'])
    expect(view.evidenceFor(view.events[1]).weeks.slice(-2).map(w => w.count)).toEqual([0, 0])
    const later = { ...scope, to: '2024-03-12' }
    expect(surveillanceSnapshot(source, later, inScope(source, later)).events.map(gapKey)).toEqual(['B/2024-02-26'])
  })

  it('keeps the editable note separate from figures and disables unapproved copying', () => {
    const html = renderToStaticMarkup(<Reports snapshot={snapshot} source={data.fingerprint} scope={scope}
      gapId={id} removeGap={noop} onGaps={noop} onFollowUp={noop}/>)
    expect(html).toContain('Source figures · Read only')
    expect(html).toContain('Local context and suggested checks')
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>[^]*?Approve report/)
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>[^]*?Copy report/)
    expect(html).toContain('Verify the reporting gap with local staff')
    expect(html).not.toContain('Synthetic shift handover')
  })

  it('leaves rates undefined and drafting unavailable without tests or qualified gap evidence', () => {
    const empty = decodeDataset({ ...base, rows: [] })
    const view = surveillanceSnapshot(empty, scope, [])
    expect(surveillanceDraft(view, '')).toBeNull()
    const html = renderToStaticMarkup(<Workspace data={empty}/>)
    expect(html).toContain('No data')
    expect(html).toContain('No tests recorded')
    expect(html).not.toContain('>0%<')
    expect(html).not.toMatch(/NaN|Infinity/)
  })
})

describe('surveillance report approval', () => {
  const context: SurveillanceContext = {
    data: data.fingerprint, scope, kind: 'surveillance', reviewer: 'Shift lead', rule: 'First-result surveillance briefing',
    figures: { tested: snapshot.totals.total, gap: id, facts: draft.facts },
  }
  const at = '2026-12-12T02:00:00Z'
  const text = [draft.facts, draft.note, 'Reviewer · Shift lead'].join('\n\n')
  afterEach(() => vi.unstubAllGlobals())

  it('requires a reviewer and checks the exact gap, source, scope, figures and note on copy', async () => {
    const writeText = vi.fn()
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    expect(() => approveText({ ...context, reviewer: '' }, text, at)).toThrow(/role/)
    expect(() => approveText({ ...context, figures: { tested: 0, gap: '', facts: '' } }, text, at)).toThrow(/No tested/)
    const approved = approveText(context, text, at)
    const changes: SurveillanceContext[] = [
      { ...context, figures: { ...context.figures, gap: '' } },
      { ...context, figures: { ...context.figures, facts: 'new' } },
      { ...context, scope: { ...scope, jurisdiction: 'WA' } },
      { ...context, scope: { ...scope, region: 'R08' } },
      { ...context, scope: { ...scope, site: 'C028' } },
      { ...context, scope: { ...scope, from: '2024-01-02' } },
      { ...context, scope: { ...scope, to: '2024-03-30' } },
      { ...context, scope: { ...scope, method: 'PoCT' } },
      { ...context, reviewer: 'Clinic manager' }, { ...context, data: 'new' },
    ]
    for (const change of changes) {
      await expect(copyApprovedText(approved, change, text, null)).rejects.toThrow(/Approve/)
    }
    expect(canCopy(approved, context, text + ' changed')).toBe(false)
    expect(writeText).not.toHaveBeenCalled()
    expect(await copyApprovedText(approved, context, text, null)).toEqual({ approval: approved, manual: false })
    expect(writeText).toHaveBeenCalledExactlyOnceWith(text)
  })
})
