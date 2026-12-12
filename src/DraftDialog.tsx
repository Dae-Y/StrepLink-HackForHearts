import { useEffect, useRef, useState } from 'react'
import { Check, ClipboardCheck, Copy, FileText } from 'lucide-react'
import { approveDraft, cases, editDraft, logDraftEvent, prepareDraft, recordRequest } from './domain'
import type { Draft, ReviewState } from './domain'
import { actionTime, type DataMode } from './CasePanel'
import { Dialog } from './Dialog'
import './details.css'

interface Props {
  state: ReviewState
  caseKeys: string[]
  mode: DataMode
  onChange: (next: ReviewState) => void
  onClose: () => void
}

import { copyText } from './clipboard'

function DraftEditor({ state, mode, caseKeys, onChange, onClose }: Props) {
  const [draft, setDraft] = useState<Draft | null>(() => {
    try { return prepareDraft(state, caseKeys) } catch { return null }
  })
  const [copied, setCopied] = useState(false)
  const [copying, setCopying] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const recordButton = useRef<HTMLButtonElement>(null)
  const [error, setError] = useState('')
  const textarea = useRef<HTMLTextAreaElement>(null)
  const mounted = useRef(false)
  const explicitCopy = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  const current = useRef({ state, draft })
  current.current = { state, draft }
  const selected = cases(state).filter(c => caseKeys.includes(c.key))
  const valid = draft && selected.length === caseKeys.length && selected.every(c => c.eligible) &&
    state.snapshot.asOf === draft.asOf && state.snapshot.version === draft.version
  function fail(error: unknown) {
    setError(error instanceof Error ? error.message : 'The source or draft has changed. Check eligibility before continuing.')
  }
  if (!valid) return <div className="sl-detail"><p role="status">The source or eligible pairs have changed. Close this draft and check the current queue.</p></div>
  const first = selected[0]
  const pairs = selected.map(c => c.pairId).join(', ')

  function logCopy(approved: Draft) {
    if (!mounted.current || current.current.draft !== approved) return
    try {
      const latest = current.current.state
      onChange(logDraftEvent(latest, approved, 'Draft copied', actionTime(latest, mode)))
      setCopied(true)
      setError('')
    } catch (error) { fail(error) }
  }

  async function copy(approved: Draft) {
    explicitCopy.current = true
    setCopying(true)
    try {
      await copyText(approved.text, textarea.current)
      logCopy(approved)
    } catch (error) { fail(error) }
    finally { explicitCopy.current = false; setCopying(false) }
  }

  function approve(currentDraft: Draft) {
    try {
      const approved = approveDraft(state, currentDraft)
      onChange(logDraftEvent(state, approved, 'Draft approved', actionTime(state, mode)))
      setDraft(approved)
      setError('')
    } catch (error) { fail(error) }
  }

  function confirm(approved: Draft) {
    try {
      onChange(recordRequest(state, approved, actionTime(state, mode)))
      onClose()
    } catch (error) { fail(error) }
  }

  return <div className="sl-detail sl-draft">
    <div className="sl-section">
      <div className="sl-title-line"><h3>{first.site} · {first.labName}</h3><span className="sl-tag">{selected.length} {selected.length === 1 ? 'pair' : 'pairs'}</span></div>
      <div className="sl-chips">{selected.map(c => <span key={c.key} className="sl-tag sl-mono">{c.pairId}</span>)}</div>
    </div>
    <div className="sl-section">
      <div className="sl-title-line"><h3>Draft message</h3><span className="sl-tag"><FileText size={13}/>Template</span></div>
      <label className="sl-label" htmlFor="draft-text">Message to the reference lab</label>
      <textarea className="sl-textarea" id="draft-text" ref={textarea} value={draft.text} readOnly={copying} onChange={e => {
        setDraft(editDraft(draft, e.target.value))
        setCopied(false)
        setConfirming(false)
        setError('')
      }} onCopy={e => {
        const field = e.currentTarget
        if (explicitCopy.current || !draft.approved || copied || field.selectionStart !== 0 || field.selectionEnd !== draft.text.length) return
        e.preventDefault()
        e.clipboardData.setData('text/plain', draft.text)
        logCopy(draft)
      }}/>
      <div className="sl-btns">
        <button className={draft.approved ? 'sl-outline' : 'sl-primary'} disabled={draft.approved || !draft.text.trim()} onClick={() => approve(draft)}><ClipboardCheck size={16}/>{draft.approved ? 'Draft approved' : 'Approve draft'}</button>
        <button className={draft.approved && !copied ? 'sl-primary' : 'sl-outline'} disabled={!draft.approved || copying || copied} onClick={() => void copy(draft)}><Copy size={16}/>{copying ? 'Copying…' : copied ? 'Copied' : 'Copy draft'}</button>
      </div>
      {draft.approved && <p role="status" className="sl-status-msg">{copied ? 'Draft copied. The pairs are still in Needs review.' : 'Approved. Copy the draft to continue.'}</p>}
    </div>
    <div className="sl-section">
      {confirming ? <div className="sl-action-box" role="group" aria-label="Confirm simulated request">
        <h3>Record the simulated request?</h3><p className="sl-secondary">Move {pairs} to Awaiting reply and add this request to each case timeline.</p>
        <div className="sl-btns"><button className="sl-primary" onClick={() => confirm(draft)}><Check size={16}/>Confirm simulated request</button>
          <button autoFocus className="sl-outline" onClick={() => {
            setConfirming(false)
            requestAnimationFrame(() => recordButton.current?.focus())
          }}>Back</button></div>
      </div> : <><p className="sl-secondary">Record a simulation after copying the approved draft. No message is sent.</p>
        <div className="sl-btns"><button ref={recordButton} className={copied ? 'sl-primary' : 'sl-outline'} disabled={!copied || !draft.approved} onClick={() => setConfirming(true)}>Record simulated request</button></div></>}
      {error && <p className="sl-error" role="alert">{error}</p>}
    </div>
  </div>
}

export default function DraftDialog(props: Props) {
  return <Dialog title="Follow-up draft" onClose={props.onClose}>
    <DraftEditor key={JSON.stringify(props.caseKeys)} {...props}/>
  </Dialog>
}
