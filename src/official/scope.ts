import type { Dataset, Site, Test } from './model'

export type PositivityMode = 'all' | 'valid' | 'final'
export type Scope = {
  jurisdiction?: string
  region: string
  site: string
  from: string
  to: string
  method: 'all' | 'PoCT' | 'Laboratory culture'
}
export const positivityLabels: Record<PositivityMode, string> = {
  all: 'All first tests', valid: 'Valid first results', final: 'Valid final results',
}
export function fullScope(data: Pick<Dataset, 'start' | 'end'>): Scope {
  return { jurisdiction: '', region: '', site: '', from: data.start, to: data.end, method: 'all' }
}
type Geography = Pick<Scope, 'jurisdiction' | 'region' | 'site'>
export function sitesForScope(sites: Site[], scope: Partial<Geography>): Site[] {
  return sites.filter(site => (!scope.jurisdiction || site.jurisdiction === scope.jurisdiction) &&
    (!scope.region || site.regionId === scope.region) && (!scope.site || site.id === scope.site))
}
export function jurisdictions(sites: Site[]) {
  return [...new Set(sites.flatMap(site => site.jurisdiction ? [site.jurisdiction] : []))].sort()
}
export function regionsFor(sites: Site[], jurisdiction?: string) {
  const regions = new Map(sitesForScope(sites, { jurisdiction }).map(site => [site.regionId, site]))
  return [...regions.values()].sort((a, b) => (a.jurisdiction ?? '').localeCompare(b.jurisdiction ?? '') ||
    a.regionId.localeCompare(b.regionId))
}
// All geography controls replace children together. Dates and method are independent.
export function selectArea(sites: Site[], scope: Scope, field: keyof Geography, value: string): Scope {
  if (field === 'jurisdiction') return { ...scope, jurisdiction: value, region: '', site: '' }
  if (field === 'site' && !value) return { ...scope, site: '' }
  if (!value) return { ...scope, region: '', site: '' }
  const parent = sites.find(site => (field === 'region' ? site.regionId : site.id) === value)
  return parent ? { ...scope, jurisdiction: parent.jurisdiction ?? '', region: parent.regionId,
    site: field === 'site' ? value : '' } : scope
}
export function areaLabel(sites: Site[], scope: Scope) {
  const [site] = sitesForScope(sites, scope)
  if (scope.site) return site ? `${site.name} (${site.id})` : scope.site
  if (scope.region) return site ? `${site.regionName} (${site.regionId})` : scope.region
  return scope.jurisdiction || 'All trial sites'
}
export function inScope(data: Dataset, scope: Scope): Test[] {
  const sites = new Set(sitesForScope(data.sites, scope).map(site => site.id))
  return data.tests.filter(test => sites.has(test.site) && test.date >= scope.from &&
    test.date <= scope.to && (scope.method === 'all' || test.method === scope.method))
}
export function dateLabel(value: string, year = true): string {
  return new Intl.DateTimeFormat('en-AU', { day:'numeric', month:'short', year:year ? 'numeric' : undefined, timeZone:'UTC' }).format(new Date(value + 'T00:00:00Z'))
}
export function dateRangeLabel(from: string, to: string): string {
  if (from === to) return dateLabel(to)
  return dateLabel(from, from.slice(0, 4) !== to.slice(0, 4)) + ' – ' + dateLabel(to)
}

export function lastTwoCompleteMonths(data: Pick<Dataset, 'start' | 'end'>) {
  const boundary = new Date(data.end + 'T00:00:00Z')
  boundary.setUTCDate(boundary.getUTCDate() + 1)
  boundary.setUTCDate(1)
  const lastDay = new Date(boundary)
  lastDay.setUTCDate(0)
  boundary.setUTCMonth(boundary.getUTCMonth() - 2)
  const from = boundary.toISOString().slice(0, 10)
  const to = lastDay.toISOString().slice(0, 10)
  return from >= data.start ? { from, to } : null
}
export function scopeLabel(data: Dataset, scope: Scope): string {
  const [site] = sitesForScope(data.sites, scope)
  let place = scope.jurisdiction === 'WA' ? 'Western Australia (WA)' : scope.jurisdiction || 'All trial communities'
  if (scope.site || scope.region) {
    place = site ? `${site.regionName} (${site.regionId}) · ${scope.site ? site.name : 'All communities'}` : 'No matching communities'
  }
  return [place, dateRangeLabel(scope.from, scope.to), scope.method === 'all' ? 'Both test methods' : scope.method].join(' · ')
}
