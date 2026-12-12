import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { decodeDataset } from '../src/official/model'
import { clinicalBins, numberText, percentText, summarise } from '../src/official/metrics'
import { clinicBriefing } from '../src/official/briefing'
import { fullScope, inScope, lastTwoCompleteMonths, scopeLabel, selectArea, sitesForScope } from '../src/official/scope'
import { gapKey, gapWeeks, latestComparison, regionalActivity, surveillanceDraft, surveillanceSnapshot } from '../src/official/surveillanceRecords'
import { initialSurveillanceScope, rememberScope } from '../src/official/surveillanceScope'
import { Workspace } from '../src/official/Dashboard'
import RegionMap, { RegionList } from '../src/official/RegionMap'
import { WA_PATH } from '../src/official/waGeometry'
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

  describe('integrated analytics navigation', () => {
    afterEach(() => vi.unstubAllGlobals())
    const render = (initialPage, source = data) => renderToStaticMarkup(createElement(Workspace, { data: source, initialPage }))

    it.each([
      ['Surveillance', 'Surveillance', 'Strep A surveillance'],
      ['Forecast', 'Forecast', 'Early-warning forecast'],
      ['Story', 'Forecast', 'Strep A testing and the heart register'],
      ['Overview', 'Review', 'Clinic overview'],
      ['Data quality', 'Review', 'PoCT and culture reconciliation'],
      ['Impact', 'Review', 'Rollout impact'],
      ['Follow-up', 'Follow-up', 'Follow-up review'],
      ['Reports', 'Reports', 'Surveillance report'],
    ])('exposes %s with the same five destinations in the header and mobile bar', (page, active, heading) => {
      const html = render(page)
      const nav = html.match(/<nav aria-label="Analytics navigation">([\s\S]*?)<\/nav>/)[1]
      expect([...nav.matchAll(/<\/svg>([^<>]+)<\/button>/g)].map(match => match[1]))
        .toEqual(['Surveillance', 'Forecast', 'Review', 'Follow-up', 'Reports'])
      expect(nav.match(/aria-current="page"/g)).toHaveLength(1)
      expect(nav.match(/aria-current="page"><svg[^]*?<\/svg>([^<]+)<\/button>/)[1]).toBe(active)
      expect(html).toContain('href="/training"')
      expect(html).toContain(heading)
      expect(html.includes('aria-label="Dashboard filters"')).toBe(['Overview', 'Data quality', 'Follow-up', 'Reports'].includes(page))
      if (active === 'Review') expect(html).toMatch(/aria-label="Review"[^]*Overview[^]*Data quality[^]*Impact/)
      if (active === 'Forecast') expect(html).toMatch(/aria-label="Forecast"[^]*Community forecast[^]*Story &amp; map/)
    })

    it('seeds Forecast from a shared site without limiting it to WA or the selected dates and method', () => {
      const location = new URL('https://example.invalid/?site=C028&from=2025-11-17&to=2025-11-30&method=PoCT')
      vi.stubGlobal('window', { location })
      const html = render('Forecast')
      expect(html).toContain('Dec 2025 forecast for Mangrove Station')
      expect(html).toContain('Model through Nov 2025')
      expect(html).toContain('2023-01</td>')
      expect(html.match(/<option value="C\d{3}"/g)).toHaveLength(43)
      expect(html).toContain('Boab Hill (C001 · R01)')
      expect(html).not.toContain('could not be matched')
      expect(initialSurveillanceScope(data)).toEqual({
        jurisdiction: 'WA', region: 'R08', site: 'C028', from: '2025-11-17', to: '2025-11-30', method: 'PoCT',
      })
      const other = render('Forecast', { ...data, matchesReferenceInputs: false })
      expect(other).toContain('could not be matched')
      expect(other).not.toContain('Dec 2025 forecast for Mangrove Station')
    })

    it('shows national map values by name, with no future observations or community ranking', () => {
      const html = render('Story')
      const list = html.match(/<ul class="mp-communities"[^>]*>([^]*?)<\/ul>/)[1]
      const names = [...list.matchAll(/<span>([^<]*) · R\d\d<\/span>/g)].map(match => match[1])
      expect(names).toEqual(data.sites.map(site => site.name).sort((a, b) => a.localeCompare(b, 'en-AU')))
      expect(html).toContain('Open the forecast')
      expect(html).toContain('aria-valuemax="34"')
      expect(html).toContain('Observed month')
      expect(html).toContain('Nov 2025</option>')
      expect(html).not.toMatch(/Dec 2025<\/option>|Highest communities|ranked list|NaN|Infinity/)
    })
  })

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

  describe('surveillance on the prepared release', () => {
    afterEach(() => vi.unstubAllGlobals())
    function snapshot(filters = {}) {
      const scope = { ...fullScope(data), ...lastTwoCompleteMonths(data), ...filters }
      return surveillanceSnapshot(data, scope, inScope(data, scope))
    }

    it('mounts the WA vector with working controls before changes and trends on the normal Workspace entry', () => {
      const html = renderToStaticMarkup(createElement(Workspace, { data }))
      expect(html).toMatch(/class="official sl-surv"[\s\S]+Strep A surveillance[\s\S]+1 Oct – 30 Nov 2025/)
      expect(html).toMatch(/class="sl-board"><section class="sl-filters"[\s\S]+<\/section><section class="sl-summary"[\s\S]+<\/section><section class="sl-map"/)
      expect(html).toContain(WA_PATH)
      expect(html.indexOf(WA_PATH)).toBeLessThan(html.indexOf('class="sl-check"'))
      expect(html.indexOf('class="sl-check"')).toBeLessThan(html.indexOf('class="sl-trends"'))
      for (const label of ['WA summary', '10 trial sites', '62/117 first results', '44/62 first-positive visits',
        '36/53 known referrals', 'Review evidence', 'View as list', 'View all changes', 'Illustrative markers · Synthetic regions',
        'No tests recorded at Mangrove Station for two weeks.', '17 Nov – 30 Nov 2025', 'Apply filters', 'All trial sites']) {
        expect(html).toContain(label)
      }
      expect(html.match(/class="sl-callout"/g)).toHaveLength(3)
      expect(html.match(/data-zero="true"/g)).toHaveLength(3)
      expect(html).not.toMatch(/watch-measures|of-filters|STREP A TESTING PROGRAM|watch-grid|of-header|NaN|Infinity/)
    })

    it.each([
      ['National', {}, [602,263,170,152,216,64]],
      ['WA', {jurisdiction:'WA'}, [117,62,44,36,53,17]],
      ['R06', {jurisdiction:'WA',region:'R06'}, [52,28,19,12,19,7]],
      ['R07', {jurisdiction:'WA',region:'R07'}, [44,21,16,15,21,6]],
      ['R08', {jurisdiction:'WA',region:'R08'}, [21,13,9,9,13,4]],
      ['C028', {jurisdiction:'WA',region:'R08',site:'C028'}, [12,6,4,5,7,2]],
      ['Full national extract', {from:'2023-01-01',to:'2025-12-15'}, [11509,4780,2327,2699,3885,1186]],
    ])('uses collection-date and Gold denominators for %s', (_label, filters, expected) => {
      const { totals: s, followUp: f } = snapshot(filters)
      expect([s.total,s.firstPositive,s.sameDay,f.complete,f.referred,f.incomplete]).toEqual(expected)
    })

    it('shares region codes, markers, list totals and applied filters while retaining WA context', () => {
      const wa = initialSurveillanceScope(data)
      expect(wa).toEqual({ ...fullScope(data), ...lastTwoCompleteMonths(data), jurisdiction:'WA' })
      const regions = regionalActivity(data, wa)
      expect(regions.map(r => [r.id,r.tests,r.sites,r.check])).toEqual([
        ['R06',52,4,false], ['R07',44,3,false], ['R08',21,3,true],
      ])
      expect(regions.reduce((total,r) => total + r.tests,0)).toBe(inScope(data, wa).length)
      expect(sitesForScope(data.sites, wa)).toHaveLength(10)
      const site = selectArea(data.sites, wa, 'site', 'C028')
      expect(site.region).toBe('R08')
      const region = selectArea(data.sites, site, 'region', 'R07')
      expect(region).toEqual({ ...wa, region:'R07', site:'' })
      expect(regionalActivity(data, region)).toEqual(regions)
      expect(regionalActivity(data, site)).toEqual(regions)
      expect(selectArea(data.sites, site, 'jurisdiction', 'WA')).toEqual(wa)
      const all = selectArea(data.sites, region, 'jurisdiction', '')
      expect(inScope(data, all)).toHaveLength(602)
      expect(selectArea(data.sites, { ...region, method:'PoCT' }, 'jurisdiction', '')).toEqual({ ...all, method:'PoCT' })
      const map = renderToStaticMarkup(createElement(RegionMap, {data, scope:region, phone:false, apply:vi.fn()}))
      const phone = renderToStaticMarkup(createElement(RegionMap, {data, scope:region, phone:true, apply:vi.fn()}))
      const list = renderToStaticMarkup(createElement(RegionList, {regions, selected:region.region, select:vi.fn()}))
      for (const html of [map,phone,list]) {
        expect(html).toMatch(/aria-label="WA Region B \(R07\), 44 tests, 3 trial sites" aria-pressed="true"/)
        expect(html).toContain('WA Region C (R08), 21 tests, 3 trial sites, reporting check')
      }
      expect(phone.match(/class="sl-letter"/g)).toHaveLength(3)
      expect(phone).not.toContain('sl-callout')
      expect(map).toContain('WA regions')
      const national = renderToStaticMarkup(createElement(RegionMap, {data, scope:all, phone:false, apply:vi.fn()}))
      expect(national).not.toContain(WA_PATH)
      expect(national).toContain('Focus on WA')
      expect(national).toContain('NT Region A')
    })

    it('restores explicit scope, prioritises deep links, and renders a recoverable empty selection', () => {
      const saved = new Map()
      const location = new URL('https://example.invalid/')
      vi.stubGlobal('window', {location, sessionStorage:{ getItem:key=>saved.get(key), setItem:(key,value)=>saved.set(key,value) }})
      const wa = initialSurveillanceScope(data)
      const restored = { ...wa, jurisdiction:'NT', method:'PoCT', from:'2025-11-01' }
      rememberScope(data, restored)
      expect(initialSurveillanceScope(data)).toEqual(restored)
      location.search = '?region=R07&method=Laboratory+culture'
      const linked = initialSurveillanceScope(data)
      expect(linked).toEqual({ ...wa, method:'Laboratory culture', region:'R07' })
      const empty = renderToStaticMarkup(createElement(Workspace, {data}))
      expect(empty).toContain('No tests recorded')
      expect(empty).toContain('Check all methods')
      expect(empty).not.toMatch(/>0%<|Review evidence|sl-legend-check/)
      expect(inScope(data, { ...linked, method:'all' })).toHaveLength(44)
      location.search = '?jurisdiction=all'
      expect(inScope(data, initialSurveillanceScope(data))).toHaveLength(602)
      location.search = '?community=C028'
      expect(initialSurveillanceScope(data)).toEqual({ ...wa, region:'R08', site:'C028' })
      location.search = ''
      rememberScope(data, fullScope(data))
      expect(initialSurveillanceScope(data)).toEqual(fullScope(data))
      expect(initialSurveillanceScope({ ...data, fingerprint:'different' })).toEqual(wa)
    })

    it('keeps unanchored trial sites in the summary and region list without guessing a marker', () => {
      const extra = { ...data.sites[0], id:'extra', regionId:'R99', jurisdiction:'WA', regionName:'Additional region' }
      const added = { ...data, sites:[...data.sites, extra],
        tests:[...data.tests, { ...data.tests.at(-1), site:extra.id, date:'2025-11-25', visitDate:'2025-11-25' }] }
      const wa = initialSurveillanceScope(added)
      const regions = regionalActivity(added, wa)
      expect(inScope(added, wa)).toHaveLength(118)
      const list = renderToStaticMarkup(createElement(RegionList, {regions, selected:'', select:vi.fn()}))
      expect(list).toContain('Additional region (R99)')
      const map = renderToStaticMarkup(createElement(RegionMap, {data:added, scope:wa, phone:false, apply:vi.fn()}))
      expect(map).toContain('More regions in list')
      expect(map.match(/class="sl-callout"/g)).toHaveLength(3)
    })

    it('counts continuous gaps once and needs no later records for the November evidence or approval facts', () => {
      const wa = initialSurveillanceScope(data)
      const source = { ...data, end:wa.to, tests:data.tests.filter(t => t.date <= wa.to) }
      const view = snapshot(wa)
      const cut = surveillanceSnapshot(source, wa, inScope(source, wa))
      expect(view.events.map(gapKey)).toEqual(['C028/2025-11-17','C029/2025-10-13'])
      expect(cut.events).toEqual(view.events)
      const gap = view.events[0]
      const evidence = cut.evidenceFor(gap)
      expect(evidence).toEqual(view.evidenceFor(gap))
      expect(evidence).toMatchObject({jurisdiction:33,region:2})
      expect(evidence.weeks[0].from).toBe('2025-09-22')
      expect(evidence.weeks.map(w=>w.count)).toEqual([2,4,2,0,2,2,2,2,0,0])
      expect(surveillanceDraft(cut, gapKey(gap))).toEqual(surveillanceDraft(view, gapKey(gap)))
      expect(surveillanceDraft(view, gapKey(gap)).facts).not.toMatch(/Dec 2025/)
    })

    it('preserves the selected denominator through Bronze, Silver and Gold', () => {
      const view = snapshot({ region: 'R07' })
      expect(view.totals).toMatchObject({ total: 44, firstPositive: 21, sameDay: 16, medianDays: 0 })
      expect(view.quality).toMatchObject({ total: 44, labExcluded: 0 })
      expect(view.followUp).toMatchObject({ tested: 44, referred: 21, complete: 15, incomplete: 6 })
      expect(view.gaps).toHaveLength(0)
      const report = surveillanceDraft(view, '')
      for (const text of ['WA Region B', '1 Oct – 30 Nov 2025', '15 to 29', '7 to 14', '46.7%', '48.3%',
        '16/21 (76.2%)', '15/21 (71.4%)', '6/6 had a blank outcome comment', 'No follow-up due dates']) {
        expect(report.facts).toContain(text)
      }
      expect(report.note).toContain('check the referral statuses')
      expect(surveillanceDraft(snapshot({ region: 'R07', method: 'Laboratory culture' }), '')).toBeNull()
    })

    it('reproduces Silver’s weekly baseline and deduplicates communities across overlapping gap windows', () => {
      const view = snapshot({ region: 'R08' })
      expect(view.gaps).toHaveLength(3)
      expect(view.gapSites).toBe(2)
      const gap = view.gaps[0]
      expect(gap).toMatchObject({ site: { id: 'C028', name: 'Mangrove Station' }, start: '2025-11-17',
        end: '2025-11-30', history: 16, active: 7, expected: 2, observed: 0 })
      expect(gapWeeks(data, gap).map(week => week.count)).toEqual([2, 4, 2, 0, 2, 2, 2, 2, 0, 0])
      expect(surveillanceDraft(view, gapKey(gap)).facts).toContain('16 tests across 7 active weeks')
      expect(surveillanceDraft(view, '')?.facts).not.toContain('Mangrove Station')
      expect(surveillanceDraft(snapshot({ region: 'R07' }), gapKey(gap))).toBeNull()
    })

    it('keeps partial weeks and method changes out of reporting gaps', () => {
      const filters = { site: 'C028' }
      expect(snapshot({ ...filters, to: '2025-11-29' }).gaps).toHaveLength(0)
      for (const method of ['PoCT', 'Laboratory culture']) {
        expect(snapshot({ ...filters, method }).gaps).toHaveLength(0)
      }
      const view = snapshot({ ...filters, from: '2025-11-17' })
      expect(view.totals.total).toBe(0)
      expect(surveillanceDraft(view, '')).toBeNull()
      const report = surveillanceDraft(view, gapKey(view.gaps[0]))
      expect(report.facts).toContain('infections')
      expect(report.facts).not.toContain('%')
      expect(report.note).toContain('Verify the reporting gap')
    })

    it('excludes partial December from the comparison without removing its tests from scope', () => {
      const view = snapshot(fullScope(data))
      expect(view.totals.total).toBe(11509)
      expect(view.gaps).toHaveLength(216)
      expect(view.quality).toMatchObject({ discordant: 57, comparable: 1803, finalValid: 5892 })
      expect(view.exceptions.deviations).toBe(649)
      expect(latestComparison(view.months)).toMatchObject({ previous: { from: '2025-10-01' }, current: { to: '2025-11-30' } })
      expect(view.warnings).toContain('Partial month covers 1 Dec – 15 Dec 2025.')
    })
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
