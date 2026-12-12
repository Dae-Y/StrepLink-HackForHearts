// The browser receives selected analytical fields, with no patient, visit, run or test identifiers.
export type Result = 'positive' | 'negative' | 'invalid' | 'indeterminate' | 'aborted' | null
export type Method = 'PoCT' | 'Laboratory culture'
export type FollowUpStatus = 'unknown' | 'no' | 'yes' | 'conflict'
export interface Site {
  id: string
  name: string
  jurisdiction?: string
  regionId: string
  regionName: string
  rollout: string | null
  population: number | null
}
export interface Test {
  date: string
  visitDate: string
  site: string
  method: Method
  first: Result
  repeat: Result
  culture: Result
  sent: boolean
  hours: number | null
  treatment: 'yes' | 'no' | 'missing'
  days: number | null
  deviation: boolean
  runs: number
  invalid: number
  indeterminate: number
  aborted: number
  links: number
  referral: FollowUpStatus
  completion: FollowUpStatus
  hasOutcomeComment: boolean
}
export interface Dataset {
  sites: Site[]
  tests: Test[]
  start: string
  end: string
  fingerprint: string
  matchesReferenceInputs?: boolean
}
const results = [null, 'positive', 'negative', 'invalid', 'indeterminate', 'aborted'] as const
const treatments = ['missing', 'no', 'yes'] as const
const statuses = ['unknown', 'no', 'yes', 'conflict'] as const
const datePattern = /^\d{4}-\d{2}-\d{2}$/
function invalid(): never { throw new Error('The prepared dataset is incompatible. Run npm run data:prepare with the official dataset, then refresh.') }
function dateValue(x: unknown): string {
  return typeof x === 'string' && datePattern.test(x) ? x : invalid()
}
function numeric(x: unknown): number {
  return typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : invalid()
}
function count(x: unknown): number { return Number.isInteger(x) ? numeric(x) : invalid() }
function flag(x: unknown): boolean { return x === 1 ? true : x === 0 ? false : invalid() }
function result(x: unknown): Result { return results[count(x)] === undefined ? invalid() : results[count(x)] }
function status(x: unknown): FollowUpStatus { return statuses[count(x)] ?? invalid() }
function isObject(x: unknown): x is Record<string, unknown> { return x !== null && typeof x === 'object' }

export function decodeDataset(input: unknown): Dataset {
  if (!isObject(input)) return invalid()
  if (typeof input.error === 'string') throw new Error(input.error)
  const legacy = input.schema === 1
  if ((!legacy && input.schema !== 2) || !Array.isArray(input.sites) || !Array.isArray(input.rows) || typeof input.fingerprint !== 'string') return invalid()
  const sites = input.sites.map((s: unknown): Site => {
    if (!isObject(s) || typeof s.id !== 'string' || typeof s.name !== 'string' || typeof s.regionId !== 'string' || typeof s.regionName !== 'string') return invalid()
    if (s.jurisdiction !== undefined && typeof s.jurisdiction !== 'string') return invalid()
    return { id: s.id, name: s.name, jurisdiction: s.jurisdiction, regionId: s.regionId, regionName: s.regionName,
      rollout: s.rollout === null ? null : dateValue(s.rollout), population: s.population === null ? null : count(s.population) }
  })
  const siteIds = new Set(sites.map(s => s.id))
  const tests = input.rows.map((row: unknown): Test => {
    if (!Array.isArray(row) || row.length !== (legacy ? 17 : 20)) return invalid()
    const [date, visitDate, site, method, first, repeat, culture, sent, hours, treatment, days, deviation, runs,
      invalidRuns, indeterminate, aborted, links, referral, completion, hasOutcomeComment] = row
    if (!siteIds.has(site) || !treatments[count(treatment)]) return invalid()
    if (!legacy && typeof hasOutcomeComment !== 'boolean') return invalid()
    return {
      date: dateValue(date), visitDate: visitDate === null ? dateValue(date) : dateValue(visitDate), site,
      method: flag(method) ? 'PoCT' : 'Laboratory culture', first: result(first), repeat: result(repeat), culture: result(culture),
      sent: flag(sent), hours: hours === null ? null : numeric(hours), treatment: treatments[treatment],
      days: days === null ? null : count(days), deviation: flag(deviation), runs: count(runs), invalid: count(invalidRuns),
      indeterminate: count(indeterminate), aborted: count(aborted), links: count(links),
      referral: legacy ? 'unknown' : status(referral), completion: legacy ? 'unknown' : status(completion),
      hasOutcomeComment: legacy ? false : hasOutcomeComment,
    }
  })
  if (input.matchesReferenceInputs !== undefined && typeof input.matchesReferenceInputs !== 'boolean') return invalid()
  return { sites, tests, start: dateValue(input.start), end: dateValue(input.end), fingerprint: input.fingerprint,
    matchesReferenceInputs: input.matchesReferenceInputs }
}
