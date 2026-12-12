import { useEffect, useRef, useState, type ClipboardEvent } from 'react'
import { Check, ClipboardCheck, Copy, FileText } from 'lucide-react'
import {
  approveText, canCopy, copyApprovedText, recordApproval, reviewKey, savedApprovals,
  type ApprovalLog, type ReviewContext,
} from './evidence'
import { positivityLabels } from './scope'

type Approval = ReturnType<typeof approveText>
type Props = { context: ReviewContext; selection: string; template: string; lockedFacts?: string }
const auditTime = new Intl.DateTimeFormat('en-AU', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Australia/Perth' })

export default function Handover({ context, selection, template, lockedFacts }: Props) {
  const followUp = 'kind' in context
  const fieldId = followUp ? 'follow-up-note' : 'aggregate-message'
  const [note, setNote] = useState(template)
  const [approval, setApproval] = useState<Approval | null>(null)
  const [history, setHistory] = useState<ApprovalLog[]>(() => {
    try { return savedApprovals() } catch { return [] }
  })
  const [error, setError] = useState('')
  const [copyingApproval, setCopyingApproval] = useState<Approval | null>(null)
  const [copyResult, setCopyResult] = useState<{ approval: Approval; manual: boolean } | null>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const manualField = useRef<HTMLTextAreaElement>(null)
  const text = followUp ? [lockedFacts, note, context.reviewer && `Reviewer · ${context.reviewer}`].filter(Boolean).join('\n\n') : note
  const signature = reviewKey(context)
  const approved = canCopy(approval, context, text)
  const copying = approved && copyingApproval === approval
  const result = approved && copyResult?.approval === approval ? copyResult : null
  const entries = history.filter(entry => ('kind' in entry) === followUp)

  useEffect(() => {
    setApproval(null)
    setCopyResult(null)
    setError('')
  }, [signature])
  useEffect(() => {
    if (result?.manual) {
      manualField.current?.focus()
      manualField.current?.select()
    }
  }, [result])

  function approve() {
    if (!note.trim()) return
    try {
      const signed = approveText(context, text, new Date().toISOString())
      const records = recordApproval({ ...context, at: signed.at, scopeText: selection, ...(followUp && { approvedText: signed.text }) })
      setHistory(records)
      setApproval(signed)
      setCopyResult(null)
      setError('')
    } catch {
      setError('Approval could not be saved. Check that browser storage is available.')
    }
  }

  async function copy() {
    if (!canCopy(approval, context, text)) return
    setCopyingApproval(approval)
    try {
      setCopyResult(await copyApprovedText(approval, context, text, followUp ? null : field.current))
    } catch {
      setError('Approve the current handover before copying.')
    } finally {
      setCopyingApproval(current => current === approval ? null : current)
    }
  }

  function copyFromDraft(event: ClipboardEvent) {
    if (!followUp) return
    event.preventDefault()
    if (canCopy(approval, context, text)) {
      event.clipboardData.setData('text/plain', approval.text)
      setCopyResult({ approval, manual: false })
    } else {
      setError('Select a reviewer role and approve this handover before copying.')
    }
  }

  return <section className="ev-handover">
    <div className="ev-section-heading"><FileText size={17} aria-hidden="true"/><h3>{followUp ? 'Handover draft' : 'Coordinator handover'}</h3>
      {followUp && <span className="fu-template">Template</span>}</div>
    <p>{followUp ? 'Review the figures, then edit the suggested administrative check.' : 'Check the scope and counts, then approve the aggregate summary for copying.'}</p>
    <div onCopy={copyFromDraft}>
      {followUp && <div className="fu-facts"><h4>Source figures · Read only</h4>{lockedFacts}</div>}
      <label htmlFor={fieldId}>{followUp ? 'Handover note' : 'Handover text'}</label>
      <textarea id={fieldId} ref={field} value={note} readOnly={copying} onChange={event => {
        setNote(event.target.value)
        setApproval(null)
        setCopyResult(null)
        setError('')
      }}/>
    </div>
    {followUp && <p>{context.reviewer ? 'Changing filters starts a new batch. Edits to the note or reviewer require fresh approval.' : 'Select a reviewer role to approve this summary.'}</p>}
    <div className="ev-buttons">
      <button className="of-primary" disabled={approved || !note.trim() || (followUp && (!context.reviewer || !context.figures.tested))} onClick={approve}>
        <ClipboardCheck size={15}/>{approved ? 'Handover approved' : 'Approve handover'}</button>
      <button className="of-neutral" disabled={!approved || copying} onClick={() => void copy()}>
        <Copy size={15}/>{copying ? 'Copying…' : result && !result.manual ? 'Copy again' : 'Copy handover'}</button>
    </div>
    {approved && <p className="ev-feedback" role="status"><Check size={15}/>
      {result && !result.manual ? 'Approved handover copied.' : followUp
        ? `Approved by ${context.reviewer} · ${auditTime.format(new Date(approval.at))} AWST` : 'Approval saved on this device.'}</p>}
    {result?.manual && <div>
      <p role="alert">Clipboard access was blocked. Use your device’s copy command on the selected approved text.</p>
      <label htmlFor={fieldId + '-copy'}>Approved text for manual copy</label>
      <textarea id={fieldId + '-copy'} ref={manualField} readOnly value={result.approval.text} onCopy={copyFromDraft}/>
    </div>}
    {error && <p role="alert">{error}</p>}
    <details className="ev-disclosure"><summary>Local approval history <span>{entries.length}</span></summary>
      {entries.length ? <ol>{entries.slice().reverse().map((entry, i) => <li key={i}>
        <b>{auditTime.format(new Date(entry.at))} AWST{'kind' in entry && ` · ${entry.reviewer}`}</b>
        <p>{entry.scopeText}</p><small>{entry.rule}{'mode' in entry && ` · ${positivityLabels[entry.mode]}`} · Source {entry.data.slice(0, 10)}</small>
        {entry.approvedText && <details><summary>Approved summary</summary><p className="fu-saved-text" onCopy={event => {
          event.preventDefault()
          setError('Use Copy handover to copy the currently approved summary.')
        }}>{entry.approvedText}</p></details>}
      </li>)}</ol> : <p>No handovers for this workflow have been approved on this device.</p>}
    </details>
  </section>
}
