import raw from './forecastData.json'
import type { Community, ForecastData } from './forecastModel'

// Keep the fitted national model and its complete months outside the observed Dataset.
export const forecast: ForecastData = {
  ...raw,
  communities: raw.communities.map((row): Community => {
    const { flag } = row
    if (flag !== null && flag !== 'above' && flag !== 'below') throw new Error('Invalid forecast range flag.')
    return { ...row, flag }
  }),
}

export const communitiesByName = [...forecast.communities].sort((a, b) => a.name.localeCompare(b.name, 'en-AU'))
export const flagged = communitiesByName.filter(c => c.flag)
export function forecastCommunity(id: string) {
  return forecast.communities.find(c => c.id === id) ?? flagged[0] ?? forecast.communities[0]
}
