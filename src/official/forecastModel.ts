// Mirrors forecast/model.py: negative-binomial mean and prediction intervals, computed in the browser.
export type Interval = { lo95: number; lo80: number; hi80: number; hi95: number }
export type Backtest = Interval & { mu: number }
export type Confusion = { tp: number; fp: number; fn: number; tn: number; accuracy: number; precision: number; recall: number; f1: number }
export type Community = {
  id: string; name: string; region: string; regionName: string; remoteness: string; lat: number; lon: number
  population: number; poctStart: string | null; tests: number[]
  firstMonth: number; counts: number[]; backtest: Record<string, Backtest>; flag: 'above' | 'below' | null
  lag1: number; meanLag13: number; poctNext: number; next: Backtest
}
export type ForecastData = {
  meta: { months: string[]; holdoutStart: number; lastComplete: number; nextMonth: number; nextLabel: string; target: string }
  model: { coef: number[]; alpha: number; seasonalIndex: number[]; trainRows: number }
  metrics: {
    holdoutRows: number; cover80: number; cover95: number
    maeSameRows: { model: number; seasonal_rate: number; last_month: number; seasonal_naive: number }
    classification: Record<'model' | 'seasonal_rate' | 'last_month' | 'always_high', Confusion> & { share_high: number }
  }
  communities: Community[]
}

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// Month index 0 is January 2023.
export const monthLabel = (m: number) => `${MONTHS[m % 12]} ${2023 + Math.floor(m / 12)}`
export const shortMonth = (m: number) => `${2023 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}`

export function predictMean(coef: number[], m: number, lag1: number, mean13: number, poct: number, population: number) {
  const a = (2 * Math.PI * (m % 12)) / 12
  const x = [1, Math.sin(a), Math.cos(a), Math.sin(2 * a), Math.cos(2 * a), Math.log1p(lag1), Math.log1p(mean13), poct]
  return Math.exp(x.reduce((s, v, i) => s + v * coef[i], 0)) * population
}

function logGamma(z: number): number {
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z)
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7]
  z -= 1
  let x = c[0]
  for (let i = 1; i < 9; i++) x += c[i] / (z + i)
  const t = z + 7.5
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x)
}

/** Smallest k with CDF(k) >= p for a negative binomial with mean mu and variance mu + alpha * mu^2. */
export function interval(mu: number, alpha: number): Interval {
  const r = 1 / alpha, p = r / (r + mu)
  const want = [0.025, 0.1, 0.9, 0.975], found: number[] = []
  let cdf = 0
  for (let k = 0; found.length < want.length && k < 100000; k++) {
    cdf += Math.exp(logGamma(k + r) - logGamma(r) - logGamma(k + 1) + r * Math.log(p) + k * Math.log1p(-p))
    while (found.length < want.length && cdf >= want[found.length]) found.push(k)
  }
  return { lo95: found[0], lo80: found[1], hi80: found[2], hi95: found[3] }
}

/** First month index at or after which a community's PoCT is running (null if it never started). */
export function poctMonth(c: Community): number | null {
  if (!c.poctStart) return null
  const [y, m] = c.poctStart.split('-').map(Number)
  return (y - 2023) * 12 + (m - 1)
}
