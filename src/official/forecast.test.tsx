import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import Forecast from './Forecast'
import { interval, monthLabel, poctMonth, predictMean, shortMonth } from './forecastModel'
import { communitiesByName, flagged, forecast, forecastCommunity } from './forecastRelease'
import { valueFor } from './StrepMap'

const { communities, model, meta, metrics } = forecast

describe('community forecasts', () => {
  it('reproduces the Python means to saved precision and both intervals across all jurisdictions', () => {
    expect(communities).toHaveLength(43)
    for (const c of communities) {
      const start = poctMonth(c)
      expect(c.poctNext).toBe(Number(start !== null && start <= meta.nextMonth))
      const mu = predictMean(model.coef, meta.nextMonth, c.lag1, c.meanLag13, c.poctNext, c.population)
      expect(mu).toBeCloseTo(c.next.mu, 3)
      expect(c.next).toMatchObject(interval(mu, model.alpha))
    }
  })

  it('uses only held-out observations for coverage, flags and mean absolute error', () => {
    let n = 0, covered80 = 0, covered95 = 0, error = 0
    for (const c of communities) {
      expect(Object.keys(c.backtest).map(Number)).toEqual(Array.from({ length: 12 }, (_, i) => meta.holdoutStart + i))
      for (const [m, b] of Object.entries(c.backtest)) {
        const actual = c.counts[Number(m)]
        expect(Number(m)).toBeLessThan(meta.nextMonth)
        n++
        error += Math.abs(actual - b.mu)
        covered80 += Number(b.lo80 <= actual && actual <= b.hi80)
        covered95 += Number(b.lo95 <= actual && actual <= b.hi95)
      }
      const latest = c.backtest[meta.lastComplete]
      expect(c.flag).toBe(c.lag1 > latest.hi95 ? 'above' : c.lag1 < latest.lo95 ? 'below' : null)
    }
    expect(n).toBe(516)
    expect(n).toBe(metrics.holdoutRows)
    expect(covered80 / n).toBeCloseTo(metrics.cover80, 3)
    expect(covered95 / n).toBeCloseTo(metrics.cover95, 3)
    expect(error / n).toBeCloseTo(metrics.maeSameRows.model, 3)
    expect(flagged.map(c => c.id)).toEqual(['C037'])
  })

  it('keeps what-if target months and inputs separate from the observed series', () => {
    const c = forecastCommunity('C028')
    const before = JSON.stringify(c)
    const target = meta.nextMonth + 11
    const mu = predictMean(model.coef, target, 9, 8, 0, 8000)
    expect(monthLabel(target)).toBe('Nov 2026')
    expect(mu).toBeGreaterThan(0)
    expect(mu).not.toBeCloseTo(c.next.mu)
    expect(interval(mu, model.alpha).hi95).toBeGreaterThan(mu)
    expect(JSON.stringify(c)).toBe(before)
    expect(shortMonth(meta.nextMonth)).toBe(meta.nextLabel)
    expect(monthLabel(meta.lastComplete)).toBe('Nov 2025')
    expect(forecastCommunity('unknown')).toBe(flagged[0])
  })

  it('keeps all three map metrics on complete observations and respects missing denominators', () => {
    const site = forecastCommunity('C028')
    expect(valueFor(site, 'positives', meta.lastComplete)).toBe(4)
    expect(valueFor(site, 'rate', meta.lastComplete)).toBeCloseTo(4000 / 8280)
    expect(valueFor(site, 'positivity', meta.lastComplete)).toBe(4 / 5)
    expect(valueFor(forecastCommunity('C048'), 'positives', 0)).toBeNull()
    expect(valueFor({ ...site, tests: [0], counts: [0] }, 'positivity', 0)).toBeNull()
    for (const metric of ['rate', 'positives', 'positivity'] as const) {
      expect(valueFor(site, metric, meta.nextMonth)).toBeNull()
    }
  })

  it('renders history, scenarios, prediction intervals and diagnostics for every selectable site', () => {
    for (const c of communitiesByName) {
      const html = renderToStaticMarkup(<Forecast id={c.id} onSelect={() => {}}/>)
      expect(html).toContain('Dec 2025 forecast for ' + c.name)
      expect(html).toContain('2025-12 (forecast)</td><td class="n">–</td>')
      expect(html).toContain('2025-11</td><td class="n">' + c.lag1 + '</td>')
      for (const label of ['Observed positive tests', 'Model estimate', '80% range', '95% range',
        'Classification scores', 'Target month', 'Learned seasonal pattern', 'Nov 2026']) expect(html).toContain(label)
      expect(html).not.toMatch(/NaN|Infinity|undefined/)
    }
  })
})
