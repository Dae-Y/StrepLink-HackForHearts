import { useMemo, useRef, useState } from 'react'
import { ArrowRight, Check, ClipboardCheck, Copy, FileText, GitCompareArrows, Layers3, ScanSearch } from 'lucide-react'
import { Dialog } from '../Dialog'
import { copyText } from '../clipboard'
import { researchNotice } from './Filters'
import type { Dataset, Test } from './model'
import { numberText as n, percentText } from './metrics'
import { approveText, canCopy, fraction, reconcile, recordApproval, reviewKey, savedApprovals, type ApprovalLog, type EvidenceContext, type EvidenceCounts } from './evidence'
import { positivityLabels, scopeLabel, type PositivityMode, type Scope } from './scope'
import './evidence.css'

const modes:PositivityMode[] = ['all','valid','final']
const formatAudit = (at:string)=>new Intl.DateTimeFormat('en-AU',{dateStyle:'medium', timeStyle:'short',timeZone:'Australia/Perth'}).format(new Date(at))+' AWST'
function handoverText(counts:EvidenceCounts,mode:PositivityMode,selection:string,rule:string) {
  const prefix = `Synthetic research handover. ${selection}.`
  if (rule) return `${prefix} ${rule} Check local service activity and reporting coverage for this period.`
  const [p,total] = fraction(counts,mode)
  const rate = total ? `PoCT positivity under “${positivityLabels[mode]}” was ${n(p)}/${n(total)} (${percentText(p,total)}).` : 'There were no eligible PoCT results for the selected positivity rule.'
  const culture = counts.comparable ? `Of ${n(counts.comparable)} comparable final PoCT and culture results, ${n(counts.discordant)} differed.` : 'There were no comparable final PoCT and culture results.'
  const reason = `${n(counts.stillUnresolved)} first-unresolved tests remained unresolved after available repeats. ${n(counts.absent)} expected cultures were absent from the file.`
  return `${prefix} ${rate} ${culture} ${reason} Confirm the source counts before sharing this summary.`
}
function Handover({context,selection,template}:{context:EvidenceContext;selection:string;template:string}) {
  const [text,setText] = useState(template)
  const [approval,setApproval] = useState<ReturnType<typeof approveText>|null>(null)
  const [history,setHistory] = useState<ApprovalLog[]>(()=>{try{return savedApprovals()}catch{return []}})
  const [error,setError] = useState('')
  const [copied,setCopied] = useState(false)
  const [copying,setCopying] = useState(false)
  const field=useRef<HTMLTextAreaElement>(null)
  const approved=canCopy(approval,context,text)
  function approve() {
    try {
      const signed=approveText(context,text,new Date().toISOString())
      const records=recordApproval({...context, at:signed.at, scopeText:selection})
      setHistory(records);setApproval(signed);setCopied(false);setError('')
    } catch {setError('Approval could not be saved. Check that browser storage is available and the draft contains text.')}
  }
  async function copy() {
    if (!approved) return
    setCopying(true)
    try { await copyText(text,field.current);setCopied(true);setError('') }
    catch {setError('Clipboard access was blocked. The approved text is selected for keyboard copying.')}
    finally {setCopying(false)}
  }
  return <section className="ev-handover"><div className="ev-section-heading"><FileText size={17}/><h3>Coordinator handover</h3></div>
    <p>Check the scope and counts, then approve the aggregate summary for copying.</p>
    <label htmlFor="aggregate-message">Handover text</label>
    <textarea id="aggregate-message" ref={field} value={text} readOnly={copying} onChange={e=>{
      setText(e.target.value);setApproval(null);setCopied(false);setError('')
    }}/>
    <div className="ev-buttons"><button className="of-primary" disabled={approved || !text.trim()} onClick={approve}><ClipboardCheck size={15}/>{approved ? 'Handover approved' : 'Approve handover'}</button>
      <button className="of-neutral" disabled={!approved || copying} onClick={()=>void copy()}><Copy size={15}/>{copied?'Copy again':'Copy handover'}</button></div>
    {approved && <p className="ev-feedback" role="status"><Check size={15}/>{copied ? 'Approved handover copied.' : 'Approval saved on this device.'}</p>}
    {error && <p role="alert">{error}</p>}
    <details className="ev-disclosure"><summary>Local approval history <span>{history.length}</span></summary>
      {history.length ? <ol>{history.slice().reverse().map((entry,i)=><li key={i}><b>{formatAudit(entry.at)}</b><p>{entry.scopeText}</p><small>{entry.rule} · {positivityLabels[entry.mode]} · Source {entry.data.slice(0,10)}</small></li>)}</ol> : <p>No aggregate handovers have been approved on this device.</p>}
    </details>
  </section>
}
type Props={data:Dataset;scope:Scope;tests:Test[];mode:PositivityMode;onMode:(m:PositivityMode)=>void;rule?:string;onClose:()=>void}
export default function Evidence({data,scope,tests,mode,onMode,rule='',onClose}:Props) {
  const [section,setSection]=useState<'evidence'|'handover'>('evidence')
  const counts=useMemo(()=>reconcile(tests),[tests])
  const selection=scopeLabel(data,scope)
  const context:EvidenceContext={data:data.fingerprint,scope,mode,rule:rule || 'PoCT and culture reconciliation'}
  const signature=reviewKey(context)
  return <Dialog drawer title={rule ? 'Inspect reporting check' : 'Check the numbers'} subtitle="Aggregate evidence" className="ev-drawer" notice={researchNotice} onClose={onClose}>
    <p className="ev-scope"><Layers3 size={16}/>{selection}</p>
    <div className="ev-tabs" role="group" aria-label="Evidence view">
      <button aria-pressed={section==='evidence'} onClick={()=>setSection('evidence')}><ScanSearch size={15}/>Evidence</button>
      <button aria-pressed={section==='handover'} onClick={()=>setSection('handover')}><ClipboardCheck size={15}/>Handover</button>
    </div>
    {section === 'evidence' && <div className="ev-inspect">
      {rule && <section className="ev-rule-note"><h3>Week inspection</h3><p>{rule}</p></section>}
      <section><h3>PoCT positivity</h3><p>Choose which results enter the numerator and denominator.</p>
        <div className="ev-modes">{modes.map(m=>{
          const [p,d]=fraction(counts,m)
          return <button key={m} onClick={()=>onMode(m)} aria-pressed={mode===m} disabled={!counts.total} className="ev-mode">
            <span className="ev-radio"/><strong>{positivityLabels[m]}</strong><span>{n(p)} / {n(d)}</span><b>{percentText(p,d)}</b>
          </button>
        })}</div></section>
      <section><h3>What happened after repeats?</h3>
        <div className="ev-flow">{[[counts.total-counts.firstValid,'First unresolved'],[counts.recovered,'Recovered'],[counts.stillUnresolved,'Still unresolved']].map(([value,label])=><div key={label}><b>{n(Number(value))}</b><small>{label}</small></div>)}</div>
        <p>Recovered tests have a valid final PoCT result after an unresolved first run. Culture is a separate source.</p></section>
      <section><h3>Reference culture reconciliation</h3>
        <div className="ev-compare"><GitCompareArrows size={20}/><div><strong>{n(counts.discordant)} discordant</strong><span>among {n(counts.comparable)} comparable pairs · {n(counts.agree)} agreed</span></div></div>
        <dl className="ev-dl"><div><dt>PoCT samples sent to the laboratory</dt><dd>{n(counts.sent)}</dd></div>
          <div><dt>Not sent</dt><dd>{n(counts.notSent)}</dd></div>
          <div><dt>Expected culture absent from file</dt><dd>{n(counts.absent)}</dd></div>
          <div><dt>Unresolved final PoCT</dt><dd>{n(counts.total-counts.finalValid)}</dd></div>
          {counts.inconsistent>0 && <div><dt>Culture present despite “not sent” flag</dt><dd>{n(counts.inconsistent)}</dd></div>}</dl>
        <p>A difference calls for source review. Neither result establishes which is correct.</p></section>
      <details className="ev-disclosure"><summary>Source columns and exclusions</summary>
        <p>Clinic location comes from the visit. This view includes {n(counts.total)} PoCT tests and excludes {n(counts.labExcluded)} laboratory-only tests in scope. Laboratory-only results are in <code>result_1</code>.</p>
        <p><code>gas_tests.result_1</code> identifies exact first detections. Valid results are detected or not detected. Final PoCT uses <code>result_2_if_repeat</code> when present, otherwise the first result.</p>
        <p><code>sample_sent_to_lab</code> identifies expected cultures. Comparisons require two valid results, including <code>lab_culture_result</code>. The file documents no culture deadline.</p>
        {rule && <p>Reporting checks use clinic visit weeks. Instrument exceptions come from <code>gas_poct_runs.interpretation</code> and collection deviations from <code>gas_tests.collected_according_to_protocol</code>.</p>}
      </details>
      <button className="of-primary ev-start" onClick={()=>setSection('handover')}>Prepare handover <ArrowRight size={15}/></button>
    </div>}
    <div hidden={section !== 'handover'}><Handover key={signature} context={context} selection={selection} template={handoverText(counts,mode,selection,rule)}/></div>
  </Dialog>
}
