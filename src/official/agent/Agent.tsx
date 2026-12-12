import { useMemo, useState } from 'react'
import { Bot, Check, ChevronDown, ClipboardCheck, Play, ShieldCheck, Wrench } from 'lucide-react'
import type { Dataset } from '../model'
import { runAgents, unsupportedNumbers, writeTemplate, writeWithClaude, type AgentStep, type Result } from './agent'
import './agent.css'

type Phase = 'idle' | 'running' | 'done'
const pause = (ms: number) => new Promise(r => setTimeout(r, ms))
const KIND = { tools: ['Tools', Wrench], llm: ['Claude', Bot], check: ['Check', ShieldCheck] } as const

function StepCard({ step, state, n }: { step: Pick<AgentStep, 'name' | 'job' | 'kind'> & Partial<AgentStep>; state: 'wait' | 'run' | 'done'; n: number }) {
  const [label, Icon] = KIND[step.kind]
  return <li className={'ag-step ' + state}>
    <div className="ag-head"><span className="ag-num">{state === 'done' ? <Check size={14}/> : n}</span><div><b>{step.name}</b><small>{step.job}</small></div><span className="ag-kind"><Icon size={12}/>{label}</span></div>
    {state !== 'wait' && step.summary && <p>{step.summary}</p>}
    {state === 'run' && <p className="ag-muted">Working…</p>}
    {state === 'done' && step.calls && step.calls.length > 0 && <details><summary><ChevronDown size={13}/>Show tool calls ({step.calls.length})</summary>
      <ul>{step.calls.map((c, i) => <li key={i}><code>{c.tool}</code> <span className="ag-muted">{c.args}</span><br/>→ {c.result}</li>)}</ul></details>}
  </li>
}

export default function Agent({ data }: { data: Dataset }) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [shown, setShown] = useState(0)
  const [result, setResult] = useState<Result | null>(null)
  const [writer, setWriter] = useState<'template' | 'claude'>('template')
  const [text, setText] = useState('')
  const [note, setNote] = useState('')
  const [approved, setApproved] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const bad = useMemo(() => (result ? unsupportedNumbers(text, result.facts, result.actions) : []), [text, result])
  const pending: Pick<AgentStep, 'name' | 'job' | 'kind'>[] = [
    { name: 'Monitor', job: 'See: what changed this month', kind: 'tools' }, { name: 'Auditor', job: 'Trust: can these numbers be relied on?', kind: 'tools' },
    { name: 'Evaluator', job: 'Prove: did point-of-care testing help?', kind: 'tools' }, { name: 'Planner', job: 'Act: who and what to prioritise', kind: 'tools' },
    { name: 'Writer', job: writer === 'claude' ? 'Write the briefing with Claude' : 'Write the briefing from a template', kind: writer === 'claude' ? 'llm' : 'tools' },
    { name: 'Guard', job: 'Check every number, then wait for a person', kind: 'check' }]

  async function run() {
    setPhase('running'); setShown(0); setApproved(null); setCopied(false); setNote(''); setText(''); setResult(null)
    const r = runAgents(data)
    setResult(r)
    for (let i = 1; i <= 4; i++) { await pause(450); setShown(i) }
    let body = writeTemplate(r.facts, r.actions), usedClaude = false
    if (writer === 'claude') {
      try { body = await writeWithClaude(r.facts, r.actions); usedClaude = true }
      catch (e) { setNote(`Claude was not used (${e instanceof Error ? e.message : 'unavailable'}). The template wrote the briefing instead.`) }
    }
    await pause(450); setShown(5); setText(body)
    await pause(450); setShown(6)
    if (usedClaude) setNote('Written by Claude from the aggregate findings only. No person-level data was sent.')
    setPhase('done')
  }
  async function approve() {
    setApproved(new Date().toLocaleString('en-AU'))
    try { await navigator.clipboard.writeText(text); setCopied(true) } catch { setCopied(false) }
  }
  const all = result ? [...result.steps, { id: 'writer', name: 'Writer', job: pending[4].job, kind: pending[4].kind, summary: 'Drafted the briefing from the four agents\' findings.', calls: [] as AgentStep['calls'], ms: 0 },
    { id: 'guard', name: 'Guard', job: pending[5].job, kind: 'check' as const, summary: bad.length ? `${bad.length} ${bad.length === 1 ? 'number is' : 'numbers are'} not in the findings: ${bad.join(', ')}.` : 'Every number in the briefing appears in the findings.', calls: [] as AgentStep['calls'], ms: 0 }] : []

  return <div className="ag">
    <div className="ag-banner"><b>Synthetic data.</b> This workflow reads the dashboard's own data. Agents 1–4 use the same calculations as the other tabs, with no language model involved. A person approves before anything is copied.</div>
    <section className="ag-card">
      <div className="ag-bar">
        <div><h2>Weekly clinic briefing</h2><p className="ag-muted">Six steps, each with one job. Open "Show tool calls" under any step to see exactly what it ran.</p></div>
        <div className="ag-controls">
          <label>Writer<select value={writer} disabled={phase === 'running'} onChange={e => setWriter(e.target.value as 'template' | 'claude')}><option value="template">Template (no model)</option><option value="claude">Claude (needs an API key on the server)</option></select></label>
          <button className="ag-run" onClick={run} disabled={phase === 'running'}><Play size={15}/>{phase === 'done' ? 'Run again' : 'Run workflow'}</button>
        </div>
      </div>
      <ol className="ag-steps">
        {pending.map((p, i) => {
          const state = phase === 'idle' ? 'wait' : i < shown ? 'done' : i === shown && phase === 'running' ? 'run' : 'wait'
          return <StepCard key={p.name} n={i + 1} step={{ ...p, ...(all[i] ?? {}) }} state={state}/>
        })}
      </ol>
    </section>

    {phase === 'done' && result && <section className="ag-card" aria-labelledby="ag-h-out">
      <h2 id="ag-h-out">Briefing for approval</h2>
      {note && <p className="ag-muted">{note}</p>}
      <textarea className="ag-text" value={text} onChange={e => { setText(e.target.value); setApproved(null); setCopied(false) }} rows={16} aria-label="Briefing text"/>
      <div className={'ag-guard ' + (bad.length ? 'bad' : 'ok')} role="status">
        {bad.length ? <>⚠ {bad.length} {bad.length === 1 ? 'number is' : 'numbers are'} not in the findings: <b>{bad.join(', ')}</b>. Remove or correct {bad.length === 1 ? 'it' : 'them'} to approve.</> : <><ShieldCheck size={15}/> Every number in this text appears in the findings.</>}
      </div>
      <div className="ag-approve">
        <button className="ag-run" onClick={approve} disabled={bad.length > 0 || !text.trim()}><ClipboardCheck size={15}/>Approve and copy</button>
        {approved && <span className="ag-muted">Approved {approved}. {copied ? 'Copied to the clipboard.' : 'Select the text to copy it.'} Editing the text asks for approval again.</span>}
      </div>
      <details><summary>Findings the agents produced (what the writer was given)</summary><pre className="ag-json">{JSON.stringify(result.facts, null, 2)}</pre></details>
    </section>}
  </div>
}
