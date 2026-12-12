import type { Dataset } from './model'
import { fullScope, jurisdictions, lastTwoCompleteMonths, selectArea, sitesForScope, type Scope } from './scope'

const fields = ['jurisdiction', 'region', 'site', 'from', 'to', 'method'] as const
const storageKey = (data: Dataset) => 'streplink.surveillance.scope.' + data.fingerprint

function validDate(date: string, data: Dataset) {
  return date >= data.start && date <= data.end && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date
}

function readSelection(data: Dataset, defaults: Scope, params: URLSearchParams): Scope | null {
  if (!fields.some(key => params.has(key)) && !params.has('community')) return null
  const jurisdiction = params.get('jurisdiction') || ''
  const region = params.get('region') || ''
  const site = params.get('site') || params.get('community') || ''
  const from = params.get('from') || defaults.from
  const to = params.get('to') || defaults.to
  const method = params.get('method') || 'all'
  if (method !== 'all' && method !== 'PoCT' && method !== 'Laboratory culture') return null
  if (!validDate(from, data) || !validDate(to, data) || from > to) return null
  const scope = { ...defaults, from, to, method, jurisdiction: jurisdiction === 'all' ? '' : jurisdiction, region, site } satisfies Scope
  if (!sitesForScope(data.sites, scope).length) return null
  if (site) return selectArea(data.sites, scope, 'site', site)
  return region ? selectArea(data.sites, scope, 'region', region) : scope
}

export function initialSurveillanceScope(data: Dataset): Scope {
  const defaults = { ...fullScope(data), ...lastTwoCompleteMonths(data) }
  if (typeof window !== 'undefined') {
    const linked = readSelection(data, defaults, new URLSearchParams(window.location.search))
    if (linked) return linked
    try {
      const saved = readSelection(data, defaults, new URLSearchParams(window.sessionStorage.getItem(storageKey(data)) ?? ''))
      if (saved) return saved
    } catch { /* Storage is optional. The workspace still owns the applied scope. */ }
  }
  return jurisdictions(data.sites).includes('WA') ? { ...defaults, jurisdiction: 'WA' } : defaults
}

export function rememberScope(data: Dataset, scope: Scope) {
  const url = new URL(window.location.href)
  const params = new URLSearchParams()
  for (const field of fields) params.set(field, scope[field] ?? '')
  try {
    window.sessionStorage.setItem(storageKey(data), params.toString())
  } catch { /* A blocked store must not prevent applying filters. */ }
  if (fields.some(key => url.searchParams.has(key)) || url.searchParams.has('community')) {
    url.searchParams.delete('community')
    params.forEach((value, key) => url.searchParams.set(key, value))
    window.history.replaceState(window.history.state, '', url)
  }
}
