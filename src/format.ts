const day = new Intl.DateTimeFormat('en-AU', {
  day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Australia/Perth',
})
const clock = new Intl.DateTimeFormat('en-AU', {
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Australia/Perth',
})
export function formatTime(value?: string): string {
  if (!value || !Number.isFinite(Date.parse(value))) return '—'
  const date = new Date(value)
  return `${day.format(date)}, ${clock.format(date)} AWST`
}
export function compactTime(value: string): string {
  return formatTime(value).replace(/ \d{4}, /, ' · ').replace(' AWST', '')
}
export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'The file could not be processed.'
}
