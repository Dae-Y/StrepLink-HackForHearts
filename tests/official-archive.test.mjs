import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { decodeDataset } from '../src/official/model'
import { clinicalBins, numberText, percentText, summarise } from '../src/official/metrics'
import { clinicBriefing } from '../src/official/briefing'
import { fullScope, inScope, scopeLabel } from '../src/official/scope'
import { exceptionTotals, impactComparison } from '../src/official/silver'
import { fraction, reconcile } from '../src/official/evidence'
import { followUpDraft, followUpWarnings, reconcileFollowUp } from '../src/official/followUpRecords'

describe('official synthetic release through the frontend calculations', () => {
  let data
  let directory
  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(),'streplink-archive-test-'))
    execFileSync('python3',['scripts/prepare.py','--output',directory],{stdio:'inherit'})
    const validation = JSON.parse(readFileSync(join(directory,'validation.json'),'utf8'))
    expect(validation.matchesReferenceInputs, 'Expected the bundled Hack for Hearts release inputs').toBe(true)
    data = decodeDataset(JSON.parse(readFileSync(join(directory,'analytics.json'),'utf8')))
  })
  afterAll(() => { if (directory) rmSync(directory,{recursive:true,force:true}) })

  it('preserves cardinality and the documented treatment and turnaround denominators for both methods', () => {
    const poct = summarise(data.tests.filter(t => t.method === 'PoCT'))
    const lab = summarise(data.tests.filter(t => t.method === 'Laboratory culture'))
    expect(data.tests).toHaveLength(11509)
    expect(data.sites).toHaveLength(43)
    expect(poct).toMatchObject({total:5922, firstPositive:2419, sameDay:1596, medianHours:0.7, medianDays:0})
    expect(lab).toMatchObject({total:5587, firstPositive:2361, sameDay:731, medianHours:84, medianDays:4})
  })

  const r07 = { region: 'R07', from: '2025-10-01', to: '2025-11-30' }
  it.each([
    ['Full dataset', {}, [11509,7624,3885,2699,1186,1098,995], '69.5%'],
    ['PoCT', {method:'PoCT'}, [5922,3895,2027,1427,600,558,510], '70.4%'],
    ['Laboratory culture', {method:'Laboratory culture'}, [5587,3729,1858,1272,586,540,485], '68.5%'],
    ['R07 October', {...r07,to:'2025-10-31'}, [15,10,5,2,3,3,3], '40%'],
    ['R07 November', {...r07,from:'2025-11-01'}, [29,13,16,13,3,3,3], '81.3%'],
    ['R07 October–November', r07, [44,23,21,15,6,6,6], '71.4%'],
    ['R07 October–November laboratory', {...r07,method:'Laboratory culture'}, [0,0,0,0,0,0,0], 'No data'],
  ])('reconciles follow-up for %s from the prepared source', (_label, filters, expected, rate) => {
    const scope = {...fullScope(data), ...filters}
    const c = reconcileFollowUp(inScope(data, scope))
    expect([c.tested,c.noReferral,c.referred,c.complete,c.incomplete,c.blankComments,c.treated]).toEqual(expected)
    expect(c).toMatchObject({unknownOutcome:0, statusUnknown:0, dataConflict:0, unknownTreatment:0})
    expect(c.crossTab.yes).toEqual({yes:c.complete, no:c.incomplete, unknown:0, conflict:0})
    expect(c.crossTab.no).toEqual({yes:0, no:c.noReferral, unknown:0, conflict:0})
    expect(percentText(c.complete, c.referred)).toBe(rate)
  })

  it('excludes non-referrals from the 8,810 visits with completion marked No', () => {
    expect(data.tests.filter(t => t.completion === 'no')).toHaveLength(8810)
    expect(reconcileFollowUp(data.tests).incomplete).toBe(1186)
  })

  it('generates the R07 shift handover with the selected clinic dates and method', () => {
    const scope = {...fullScope(data), ...r07}
    const c = reconcileFollowUp(inScope(data, scope))
    const draft = followUpDraft(c, scopeLabel(data, scope), followUpWarnings(c, scope))
    expect(draft.facts).toContain('WA Region B (R07) · All communities · 1 Oct – 30 Nov 2025 · Both test methods')
    expect(draft.facts).toContain('Of 44 tested visits, 21 had a follow-up referral.')
    expect(draft.facts).toContain('15 were marked complete and 6 were marked incomplete.')
    expect(draft.facts).toContain('6/6 had a blank outcome comment and 6/6 had treatment recorded')
    expect(draft.facts).toContain('No follow-up due dates are available.')
    expect(draft.note).toContain('check the referral statuses marked incomplete against local records')
  })

  it.each([
    { label: 'All trial sites', filters: {}, rates: ['41.5%', '48.7%'],
      expected: { total:11509, firstPositive:4780, sameDay:2327, treatedKnown:4285, medianDays:0, medianHours:1.1, firstUnresolved:278, untreated:495 } },
    { label: 'PoCT', filters: {method:'PoCT'}, rates: ['40.8%', '66.0%'],
      expected: { total:5922, firstPositive:2419, sameDay:1596, treatedKnown:2240, medianDays:0, medianHours:0.7, firstUnresolved:278, untreated:179 } },
    { label: 'Laboratory culture', filters: {method:'Laboratory culture'}, rates: ['42.3%', '31.0%'],
      expected: { total:5587, firstPositive:2361, sameDay:731, treatedKnown:2045, medianDays:4, medianHours:84, firstUnresolved:0, untreated:316 } },
    { label: 'WA Region B in October', filters: {...r07, to:'2025-10-31'}, rates: ['46.7%', '57.1%'],
      expected: { total:15, firstPositive:7, sameDay:4, treatedKnown:7, medianDays:0, medianHours:0.5, firstUnresolved:1, untreated:0 } },
    { label: 'WA Region B in November', filters: {...r07, from:'2025-11-01'}, rates: ['48.3%', '85.7%'],
      expected: { total:29, firstPositive:14, sameDay:12, treatedKnown:14, medianDays:0, medianHours:0.6, firstUnresolved:0, untreated:0 } },
    { label: 'WA Region B in both months', filters: r07, rates: ['47.7%', '76.2%'],
      expected: { total:44, firstPositive:21, sameDay:16, treatedKnown:21, medianDays:0, medianHours:0.6, firstUnresolved:1, untreated:0 } },
    { label: 'WA Region B cultures in both months', filters: {...r07, method:'Laboratory culture'}, rates: ['No data', 'No data'],
      expected: { total:0, firstPositive:0, sameDay:0, treatedKnown:0, medianDays:null, medianHours:null, firstUnresolved:0, untreated:0 } },
    { label: 'Barra Valley in both months', filters: {...r07, site:'C024'}, rates: ['25%', '100%'],
      expected: { total:4, firstPositive:1, sameDay:1, treatedKnown:1, medianDays:0, medianHours:0.6, firstUnresolved:1, untreated:0 } },
  ])('matches the independent Bronze references for $label', ({filters, expected, rates}) => {
    const scope = {...fullScope(data), ...filters}
    const rows = inScope(data, scope)
    const summary = summarise(rows)
    expect(summary).toMatchObject({
      ...expected, positiveNumerator:expected.firstPositive, positiveDenominator:expected.total,
      turnaroundKnown:expected.total, missingRecords:0, unknownTime:0,
    })
    expect([percentText(summary.firstPositive, summary.total), percentText(summary.sameDay, summary.firstPositive)]).toEqual(rates)
    for (const interval of ['week', 'month']) {
      const bins = clinicalBins(rows, scope.from, scope.to, interval, 'all')
      for (const key of ['total', 'firstPositive', 'sameDay', 'treatedKnown', 'firstUnresolved', 'untreated']) {
        expect(bins.reduce((sum, bin) => sum + bin.summary[key], 0)).toBe(expected[key])
      }
    }
  })

  it('compares the two complete R07 months, then updates the interpretation for a small community', () => {
    function readout(filters) {
      const scope = {...fullScope(data), ...filters}
      const tests = inScope(data, scope)
      const months = clinicalBins(tests, scope.from, scope.to, 'month', 'all')
      return clinicBriefing(summarise(tests), months)
    }
    const [counts, rates, treatment] = readout(r07)
    expect(counts).toMatch(/October.*November.*testing rose from 15 to 29.*positive first results rose from 7 to 14/)
    expect(rates).toMatch(/46\.7%.*48\.3%/)
    expect(treatment).toMatch(/4 of 7 positive visits in October and 12 of 14 in November/)
    const small = readout({...r07, site:'C024'})
    expect(small[1]).toMatch(/0% then 50%.*only 2 tests/)
    expect(small[2]).toContain('1 of 1 positive visit')
    const all = readout({})
    expect(all[0]).toMatch(/11,509 tests.*4,780.*41\.5%/)
    expect(all[1]).toMatch(/0 days.*4,285/)
    expect(all[2]).toMatch(/partial month.*15 Dec 2025/)
  })

  it('marks the final partial week and rounds its recorded median turnaround only for display', () => {
    const last = clinicalBins(data.tests, data.start, data.end, 'week', 'all').at(-1)
    expect(last).toMatchObject({from:'2025-12-15', to:'2025-12-15', partial:true, summary:{medianHours:0.65}})
    expect(numberText(last.summary.medianHours)).toBe('0.7')
  })

  it('reconciles the chart numerator and denominator to the evidence drawer for each rule and period size', () => {
    const evidence = reconcile(data.tests)
    const definitions = [['all',[2419,5922]],['valid',[2419,5644]],['final',[2524,5892]]]
    for (const [mode, expected] of definitions) {
      expect(fraction(evidence,mode)).toEqual(expected)
      for (const interval of ['week','month']) {
        const bins = clinicalBins(data.tests,data.start,data.end,interval,mode)
        const totals = bins.reduce(([n,d],bin) => [
          n + bin.values.PoCT.positiveNumerator,
          d + bin.values.PoCT.positiveDenominator,
        ],[0,0])
        expect(totals).toEqual(expected)
        expect(bins.at(-1).partial).toBe(true)
      }
    }
  })

  it('keeps unresolved results separate from discordance, sample receipt and collection flags', () => {
    expect(reconcile(data.tests)).toMatchObject({
      notSent:4089, sent:1833, absent:0, recovered:248, stillUnresolved:30,
      comparable:1803, agree:1746, discordant:57,
    })
    expect(exceptionTotals(data.tests)).toEqual({tests:11509,runs:6200,invalid:159,indeterminate:84,aborted:65,deviations:649})
  })

  it('reproduces the four cohort fractions and observed register links independently of the preparation report', () => {
    const {rollout,control,difference} = impactComparison(data)
    expect([rollout.count,control.count]).toEqual([5,5])
    const periods = [rollout.before,rollout.after,control.before,control.after]
    expect(periods.map(p=>[p.sameDay,p.positives])).toEqual([[48,185],[125,188],[63,211],[71,216]])
    expect(difference).toBeCloseTo(37.53,2)
    expect(data.tests.reduce((sum,t)=>sum+t.links,0)).toBe(49)
    expect(data.tests.reduce((sum,t)=>sum+(t.first === 'positive' ? t.links : 0),0)).toBe(48)
  })
})
