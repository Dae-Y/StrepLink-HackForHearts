import { describe, expect, it } from 'vitest'
import { dateRangeLabel, lastTwoCompleteMonths } from './scope'

describe('Overview date shortcuts and labels', () => {
  it('ends the two-month shortcut at the last complete calendar month in the source', () => {
    expect(lastTwoCompleteMonths({ start: '2023-01-01', end: '2025-12-15' })).toEqual({ from: '2025-10-01', to: '2025-11-30' })
    expect(lastTwoCompleteMonths({ start: '2023-01-01', end: '2024-02-29' })).toEqual({ from: '2024-01-01', to: '2024-02-29' })
    expect(lastTwoCompleteMonths({ start: '2023-01-01', end: '2024-01-31' })).toEqual({ from: '2023-12-01', to: '2024-01-31' })
  })
  it('omits the shortcut when the source covers less than two complete months', () => {
    expect(lastTwoCompleteMonths({ start: '2025-10-02', end: '2025-12-15' })).toBeNull()
  })
  it('labels inclusive clinic dates across year boundaries and for one-day selections', () => {
    expect(dateRangeLabel('2025-10-01', '2025-11-30')).toBe('1 Oct – 30 Nov 2025')
    expect(dateRangeLabel('2024-12-31', '2025-01-01')).toBe('31 Dec 2024 – 1 Jan 2025')
    expect(dateRangeLabel('2025-12-15', '2025-12-15')).toBe('15 Dec 2025')
  })
})
