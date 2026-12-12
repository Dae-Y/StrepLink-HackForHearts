import { describe, it, expect } from 'vitest'
import { binStart, clinicalBins, median, numberText, percentText, summarise } from './metrics'
import { clinicBriefing } from './briefing'
import { fullScope, inScope } from './scope'
import type { Dataset, Test } from './model'

const testRow = (patch: Partial<Test> = {}): Test => ({
  date: '2024-03-31', visitDate: '2024-03-31', site: 'C001', method: 'PoCT', first: 'positive', repeat: null,
  culture: null, sent: false, hours: 0.7, treatment: 'yes', days: 0, deviation: false,
  runs: 1, invalid: 0, indeterminate: 0, aborted: 0, links: 0,
  referral: 'unknown', completion: 'unknown', hasOutcomeComment: false, ...patch,
})

describe('Overview clinical measures', () => {
  it('keeps untreated, absent treatment records, unknown delays and observed zero days separate', () => {
    const measures = summarise([
      testRow(), testRow({ treatment:'yes', days:null }), testRow({ treatment:'yes', days:-1 }),
      testRow({ treatment:'no', days:0 }), testRow({ treatment:'missing', days:null }),
      testRow({ days:3 }), testRow({first:'negative', days:0}), testRow({first:'invalid', repeat:'positive'}),
    ])
    expect(measures).toMatchObject({ total:8, firstPositive:6, sameDay:1, medianDays:1.5, treatedKnown:2, untreated:1, missingRecords:1, unknownTime:2, firstUnresolved:1 })
  })
  it('uses test-level results for repeated tests and never fills unresolved PoCT from culture', () => {
    const rows = [
      testRow({ first:'invalid', repeat:'positive', runs:2 }),
      testRow({ first:'aborted', repeat:'invalid', culture:'positive', runs:2 }),
      testRow({ first:'negative', repeat:null }),
      testRow({ first:'positive', repeat:null }),
      testRow({ first:'indeterminate', repeat:'negative', runs:2 }),
    ]
    expect(summarise(rows,'all')).toMatchObject({total:5,positiveNumerator:1,positiveDenominator:5,firstUnresolved:3})
    expect(summarise(rows,'valid')).toMatchObject({positiveNumerator:1,positiveDenominator:2,firstPositive:1})
    expect(summarise(rows,'final')).toMatchObject({positiveNumerator:2,positiveDenominator:4,firstPositive:1,sameDay:1})
    expect(summarise([testRow({ method:'Laboratory culture', first:'positive', repeat:'negative', culture:null })], 'final').positiveNumerator).toBe(1)
  })
  it('does not render a zero percentage for an empty denominator', () => {
    expect(summarise([])).toMatchObject({ total:0, medianDays:null, medianHours:null })
    expect(percentText(0,0)).toBe('No data')
    expect(percentText(0,3)).toBe('0%')
  })
  it('computes median result hours only from available nonnegative observations', () => {
    expect(summarise([testRow({hours:null}), testRow({hours:-2}), testRow({hours:0}), testRow({hours:4})])).toMatchObject({medianHours:2,turnaroundKnown:2})
    const input=[3,8,1]
    expect(median(input)).toBe(3)
    expect(input).toEqual([3,8,1])
  })
  it('rounds a half-tenth only for display and preserves more precise observations', () => {
    const hours = summarise([testRow({hours:0.6}), testRow({hours:0.7})]).medianHours
    expect(hours).toBe(0.65)
    expect(numberText(hours)).toBe('0.7')
    expect(median([0.605, 0.715])).toBeCloseTo(0.66, 12)
    expect(median([0.51, 0.53])).toBe(0.52)
  })
})

describe('Calendar series and scope', () => {
  it('bins local collection dates across the Sunday/Monday and year boundary', () => {
    expect(binStart('2023-01-01','week')).toBe('2022-12-26')
    expect(binStart('2023-01-02','week')).toBe('2023-01-02')
    const bins=clinicalBins([testRow({date:'2024-01-01',visitDate:'2023-12-31'})],'2023-12-31','2024-01-09','week','all')
    expect(bins.map(b=>[b.start,b.partial,b.values.PoCT.total])).toEqual([
      ['2023-12-25',true,0],['2024-01-01',false,1],['2024-01-08',true,0],
    ])
  })
  it('includes empty months, leap days and the partial last bin within the selected dates', () => {
    const bins = clinicalBins([testRow({date:'2024-02-29'}),testRow({date:'2024-03-31'})],'2024-01-01','2024-03-15','month','all')
    expect(bins.map(b=>[b.to,b.partial,b.values.PoCT.total,b.values.PoCT.medianDays])).toEqual([
      ['2024-01-31',false,0,null],['2024-02-29',false,1,0],['2024-03-15',true,0,null],
    ])
  })
  it('pools observations for the combined median and rate with the PoCT repeat rule kept separate', () => {
    const rows = [
      testRow(), testRow(), testRow(), testRow({ first:'invalid', repeat:'positive' }),
      testRow({ method:'Laboratory culture', hours:84, days:8 }),
    ]
    const [march] = clinicalBins(rows, '2024-03-01', '2024-03-31', 'month', 'final')
    expect(march.summary).toEqual(summarise(rows))
    expect(march.summary).toMatchObject({total:5, positiveNumerator:4, positiveDenominator:5, medianDays:0, medianHours:0.7})
    expect(march.values.PoCT).toMatchObject({positiveNumerator:4, positiveDenominator:4})
  })
  it('intersects trial site, region, method and inclusive collection dates', () => {
    const data: Dataset={start:'2024-03-01',end:'2024-03-31',fingerprint:'sample',
      sites:[
        {id:'C001',name:'A',regionId:'R1',regionName:'First',rollout:null,population:5},
        {id:'C002',name:'B',regionId:'R2',regionName:'Second',rollout:null,population:5},
      ],
      tests:[testRow(),testRow({site:'C002'}),testRow({method:'Laboratory culture'}),testRow({date:'2024-03-01'})],
    }
    const scope={...fullScope(data),site:'C001',region:'R1',from:'2024-03-31',method:'PoCT' as const}
    expect(inScope(data,scope)).toEqual([data.tests[0]])
    expect(inScope(data,{...scope,region:'R2'})).toHaveLength(0)
  })
})

describe('Clinic briefing', () => {
  function brief(rows: Test[], from = '2024-03-01', to = '2024-04-30') {
    return clinicBriefing(summarise(rows), clinicalBins(rows, from, to, 'month', 'all'))
  }

  it('distinguishes an empty month from an observed zero rate and a missing delay', () => {
    const rows = [testRow({ first:'invalid', repeat:'positive' })]
    const [counts, rate, treatment] = brief(rows)
    expect(counts).toContain('testing fell from 1 to 0')
    expect(rate).toContain('no rate for April')
    expect(rate).toContain('0% in March based on only 1 test')
    expect(treatment).toContain('Neither month recorded a positive first result')
    const sparse = brief([testRow({ days:null })], '2024-03-01', '2024-03-31')
    expect(sparse[1]).toContain('a known delay to calculate a median')
    expect(sparse[2]).toContain('only 1 test')
  })

  it('summarises the whole selection when either month is partial', () => {
    const rows = [testRow(), testRow({date:'2024-04-01', days:4})]
    for (const [from, to] of [['2024-03-10','2024-04-30'], ['2024-03-01','2024-04-11']]) {
      const [counts, timing, limit] = brief(rows, from, to)
      expect(counts).toMatch(/^Only 2 tests were recorded /)
      expect(timing).toContain('2 days')
      expect(limit).toContain('partial month')
      expect(limit).toContain('compare counts across complete months')
    }
  })

  it('provides an observation-based explanation for an empty selection', () => {
    const briefing = brief([])
    expect(briefing).toHaveLength(3)
    expect(briefing[0]).toMatch(/^No tests were recorded from 1 Mar 2024 to 30 Apr 2024/)
    expect(briefing[1]).toContain('no positivity rate or treatment delay')
    expect(briefing.join(' ')).not.toMatch(/0%|0 days/)
  })
})
