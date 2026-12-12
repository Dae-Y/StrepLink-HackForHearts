import { describe, expect, it } from 'vitest'
import type { Dataset, Test } from '../model'
import { runAgents, unsupportedNumbers, writeTemplate, writeWithClaude } from './agent'

function fixture(): Dataset {
  const sites = [
    { id: 'A', name: 'Alpha Clinic', regionId: 'R1', regionName: 'Region 1', rollout: '2024-12-01', population: 1000 },
    { id: 'B', name: 'Bravo Clinic', regionId: 'R1', regionName: 'Region 1', rollout: null, population: 1000 },
  ]
  const tests: Test[] = []
  const start = Date.UTC(2023, 11, 1), end = Date.UTC(2025, 11, 15)
  for (let t = start, i = 0; t <= end; t += 2 * 86400000, i++) {
    const date = new Date(t).toISOString().slice(0, 10)
    const positive = i % 3 === 0
    tests.push({ date, visitDate: date, site: i % 2 ? 'A' : 'B', method: 'PoCT', first: positive ? 'positive' : 'negative', repeat: null, culture: null, sent: false,
      hours: 0.5, treatment: positive ? 'yes' : 'missing', days: positive ? 0 : null, deviation: false, runs: 1, invalid: 0, indeterminate: 0, aborted: 0, links: 0 })
  }
  return { sites, tests, start: '2023-12-01', end: '2025-12-15', fingerprint: 'test' }
}

describe('agent workflow', () => {
  const data = fixture()
  const r = runAgents(data)
  it('runs four tool agents that each record their tool calls', () => {
    expect(r.steps.map(s => s.id)).toEqual(['monitor', 'auditor', 'evaluator', 'planner'])
    for (const s of r.steps) expect(s.calls.length).toBeGreaterThan(0)
  })
  it('reports the latest complete month from the same calculation as the dashboard', () => {
    expect(r.facts.month).toBe('November 2025')
    const nov = data.tests.filter(t => t.date.startsWith('2025-11'))
    expect(r.facts.activity.tests).toBe(nov.length)
    expect(r.facts.activity.positives).toBe(nov.filter(t => t.first === 'positive').length)
  })
  it('ranks actions with consecutive priorities', () => {
    expect(r.actions.length).toBeGreaterThan(0)
    expect(r.actions.map(a => a.priority)).toEqual(r.actions.map((_, i) => i + 1))
  })
  it('the template briefing contains only numbers from the findings', () => {
    expect(unsupportedNumbers(writeTemplate(r.facts, r.actions), r.facts, r.actions)).toEqual([])
  })
  it('the guard catches an invented number', () => {
    const text = writeTemplate(r.facts, r.actions) + '\nCases rose by 9731 this week.'
    expect(unsupportedNumbers(text, r.facts, r.actions)).toContain('9731')
  })
  it('the Claude writer returns the proxy text and surfaces proxy errors', async () => {
    const ok = (async () => new Response(JSON.stringify({ text: 'hello' }), { status: 200 })) as typeof fetch
    expect(await writeWithClaude(r.facts, r.actions, ok)).toBe('hello')
    const no = (async () => new Response(JSON.stringify({ error: 'ANTHROPIC_API_KEY is not set on the server' }), { status: 503 })) as typeof fetch
    await expect(writeWithClaude(r.facts, r.actions, no)).rejects.toThrow('ANTHROPIC_API_KEY')
  })
})
