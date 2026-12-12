import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, ChevronRight, ClipboardList, Info, ScanSearch } from 'lucide-react'
import { Dialog } from '../Dialog'
import { researchNotice } from './Filters'
import Handover from './Handover'
import { reviewKey, type EvidenceCounts, type FollowUpContext } from './evidence'
import { followUpDraft, followUpWarnings, reconcileFollowUp, reviewerRoles, type FollowUpCounts, type ReviewerRole } from './followUpRecords'
import { numberText as n, percentText } from './metrics'
import type { Dataset, FollowUpStatus, Test } from './model'
import { scopeLabel, type Scope } from './scope'
import './followUp.css'

const flags: [FollowUpStatus, string][] = [['yes', 'Yes'], ['no', 'No'], ['unknown', 'Unknown'], ['conflict', 'Conflict']]

function FollowUpEvidence({ counts: c, selection, quality, onQuality, onClose }: {
  counts: FollowUpCounts; selection: string; quality: EvidenceCounts; onQuality: () => void; onClose: () => void
}) {
  return <Dialog drawer title="Follow-up evidence" className="ev-drawer fu-evidence" notice={researchNotice} onClose={onClose}>
    <p className="ev-scope">{selection}</p>
    <div className="ev-inspect">
      <section><h3>Referrals marked incomplete</h3>
        {c.incomplete ? <dl className="ev-dl">
          <div><dt>Blank outcome comment</dt><dd>{n(c.blankComments)}/{n(c.incomplete)}</dd></div>
          <div><dt>Treatment recorded</dt><dd>{n(c.treated)}/{n(c.incomplete)}</dd></div>
          {c.unknownTreatment > 0 && <div><dt>Treatment status unavailable</dt><dd>{n(c.unknownTreatment)}/{n(c.incomplete)}</dd></div>}
        </dl> : <p>{c.tested ? 'No referrals marked incomplete in this scope.' : 'No data for this scope.'}</p>}
        <p>A blank field contains no written outcome comment. The extract has no follow-up due dates or evidence of when a status check is due.</p>
      </section>
      <section><h3>Referral and completion flags</h3>
        <div className="sv-table-scroll"><table className="sv-table fu-crosstab">
          <caption>Completion flag by referral flag for {n(c.tested)} tested visits</caption>
          <thead><tr><th scope="col">Referral</th>{flags.map(([key, label]) => <th scope="col" key={key}>{label}</th>)}</tr></thead>
          <tbody>{flags.map(([referral, label]) => <tr key={referral}><th scope="row">{label}</th>
            {flags.map(([completion]) => <td key={completion}>{n(c.crossTab[referral][completion])}</td>)}</tr>)}</tbody>
        </table></div>
        <p>A “Yes” referral stays in the completion denominator when its outcome is unknown or conflicting. A “No” referral with “Yes” completion goes to Data conflict for verification.</p>
        {c.crossTab.yes.conflict > 0 && <p>{n(c.crossTab.yes.conflict)} known referrals have a conflicting outcome, included under unknown outcome.</p>}
      </section>
      <section><h3>Source columns and limits</h3>
        <p>Each <code>gas_tests.visit_id</code> counts once across all results, using <code>sample_collection_date</code>, <code>test_type</code> and the clinic’s <code>gas_visits.community_id</code>.</p>
        <p><code>gas_treatment.referred_for_follow_up</code> supplies the referral flag. Treatment recorded requires “Yes” in <code>treated_for_gas_skin_infection</code>. A blank <code>days_to_treatment</code> leaves the delay unknown.</p>
        <p><code>gas_outcomes.follow_up_completed</code> supplies the completion flag. Only the presence of a nonblank, trimmed <code>comments</code> field is retained. Missing flags are unknown. Duplicate register keys are flagged as conflicts.</p>
      </section>
      <section><h3>Test discrepancies</h3>
        <p>{quality.comparable ? `${n(quality.discordant)}/${n(quality.comparable)} comparable final PoCT and culture pairs differed.` : 'No comparable final PoCT and culture pairs in this scope.'}
          {quality.total > 0 && ` Unresolved final PoCT results accounted for ${n(quality.total - quality.finalValid)}/${n(quality.total)} PoCT tests.`}</p>
        <p>Data quality reviews these test counts separately from referral workload.</p>
        <button className="of-neutral" onClick={onQuality}>Open Data quality <ArrowRight size={16}/></button>
      </section>
    </div>
  </Dialog>
}

function ReviewBatch({ batch, selection, quality, onQuality }: {
  batch: FollowUpContext; selection: string; quality: EvidenceCounts; onQuality: () => void
}) {
  const [reviewer, setReviewer] = useState<ReviewerRole | ''>('')
  const [evidence, setEvidence] = useState(false)
  const [drafting, setDrafting] = useState(false)
  const draftPanel = useRef<HTMLDivElement>(null)
  const c = batch.figures
  const warnings = followUpWarnings(c, batch.scope)
  const draft = followUpDraft(c, selection, warnings)
  const context = { ...batch, reviewer }

  useEffect(() => {
    if (drafting) draftPanel.current?.focus()
  }, [drafting])

  return <div className="sv-stack fu-review">
    <section className="sv-panel" aria-labelledby="fu-status">
      <div className="sv-section-head"><h2 id="fu-status">Referral status</h2>
        <button className="of-neutral" aria-haspopup="dialog" onClick={() => setEvidence(true)}><ScanSearch size={16}/>Review evidence</button></div>
      <p className="sv-sub" aria-live="polite"><strong>Handover scope</strong> · {selection}</p>
      {c.tested ? <>
        <div className="fu-flow">
          <div><span>Tested visits</span><strong>{n(c.tested)}</strong><small>All test results</small></div>
          <div><span>Referred</span><strong>{n(c.referred)}</strong><small>{n(c.referred)}/{n(c.tested)} tested visits</small></div>
          <div><span>Marked complete</span><strong>{n(c.complete)}</strong><small>{c.referred ? `${n(c.complete)}/${n(c.referred)} referrals` : 'No known referrals'}</small></div>
          <button className="fu-incomplete" aria-haspopup="dialog" onClick={() => setEvidence(true)}>
            <span>Marked incomplete <ChevronRight size={16}/></span><strong>{n(c.incomplete)}</strong>
            <small>{c.referred ? `${n(c.incomplete)}/${n(c.referred)} referrals` : 'No known referrals'}</small></button>
        </div>
        <dl className="fu-other">
          <div><dt>No referral recorded</dt><dd>{n(c.noReferral)}/{n(c.tested)} tested visits</dd></div>
          {c.statusUnknown > 0 && <div><dt>Status unknown</dt><dd>{n(c.statusUnknown)}/{n(c.tested)} tested visits</dd></div>}
          {c.dataConflict > 0 && <div><dt>Data conflict</dt><dd>{n(c.dataConflict)}/{n(c.tested)} tested visits</dd></div>}
        </dl>
        <p className="fu-rate">{c.referred ? <>
          <strong>Completion {percentText(c.complete, c.referred)}</strong> · {n(c.complete)}/{n(c.referred)} known referrals · {n(c.unknownOutcome)}/{n(c.referred)} with unknown outcome
        </> : <strong>No referrals recorded</strong>}</p>
        <p className="sv-sub">Records marked incomplete are available for a status check. The extract supplies no follow-up due dates.</p>
      </> : <p className="sv-empty"><strong>No data</strong> · No tested visits match the selected area, dates and method.</p>}
      {warnings.length > 0 && <p className="fu-warning"><Info size={16} aria-hidden="true"/>{warnings.join(' ')}</p>}
    </section>
    <section className="sv-panel fu-assignment" aria-labelledby="fu-reviewer">
      <h2 id="fu-reviewer"><ClipboardList size={19} aria-hidden="true"/>Shift handover</h2>
      <p className="sv-sub">Assign a local reviewer for this batch. Approval records review of the summary only. No message is sent.</p>
      <div className="sv-controls fu-controls">
        <label>Reviewer role<select value={reviewer} onChange={event => setReviewer(event.target.value as ReviewerRole | '')}>
          <option value="">Select a role</option>{reviewerRoles.map(role => <option key={role}>{role}</option>)}</select></label>
        {!drafting && <button className="of-primary" disabled={!draft} onClick={() => setDrafting(true)}>Prepare handover <ArrowRight size={16}/></button>}
      </div>
      {drafting && draft && <div tabIndex={-1} ref={draftPanel} aria-label="Handover draft">
        <Handover context={context} selection={selection} template={draft.note} lockedFacts={draft.facts}/></div>}
    </section>
    {evidence && <FollowUpEvidence counts={c} selection={selection} quality={quality}
      onClose={() => setEvidence(false)} onQuality={() => { setEvidence(false); onQuality() }}/>}
  </div>
}

export default function FollowUp({ data, tests, scope, quality, onQuality }: {
  data: Dataset; tests: Test[]; scope: Scope; quality: EvidenceCounts; onQuality: () => void
}) {
  const figures = useMemo(() => reconcileFollowUp(tests), [tests])
  const batch: FollowUpContext = { kind: 'follow-up', data: data.fingerprint, scope, figures, rule: 'Follow-up record review', reviewer: '' }
  return <ReviewBatch key={reviewKey(batch)} batch={batch} selection={scopeLabel(data, scope)} quality={quality} onQuality={onQuality}/>
}
