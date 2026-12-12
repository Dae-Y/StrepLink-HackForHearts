import { useState } from 'react'
import { ArrowRight, ClipboardList, FileCheck2, ScanSearch } from 'lucide-react'
import { reviewerRoles, type ReviewerRole } from './followUpRecords'
import type { SurveillanceContext } from './evidence'
import Handover from './Handover'
import { dateRangeLabel, type Scope } from './scope'
import { gapKey, surveillanceDraft, type Snapshot } from './surveillanceRecords'

export default function Reports({ snapshot, source, scope, gapId, removeGap, onGaps, onFollowUp }: {
  snapshot: Snapshot; source: string; scope: Scope; gapId: string
  removeGap: () => void; onGaps: () => void; onFollowUp: () => void
}) {
  const [reviewer, setReviewer] = useState<ReviewerRole | ''>('')
  const { selection, events: gaps } = snapshot
  const gap = gaps.find(item => gapKey(item) === gapId)
  const draft = surveillanceDraft(snapshot, gapId)
  const context: SurveillanceContext = {
    kind: 'surveillance', data: source, scope, reviewer, rule: 'First-result surveillance briefing',
    figures: { tested: snapshot.totals.total, gap: gapId, facts: draft?.facts ?? '' },
  }

  return <div className="sv-stack fu-review watch-reports">
    <section className="sv-panel">
      <h2><FileCheck2 size={20}/>Report review</h2>
      <p className="sv-sub">{selection}</p>
      <div className="sv-controls">
        <label>Reviewer role<select value={reviewer} onChange={event => setReviewer(event.target.value as ReviewerRole | '')}>
          <option value="">Select a role</option>{reviewerRoles.map(role => <option key={role}>{role}</option>)}
        </select></label>
      </div>
      <p className="sv-sub">Use aggregate information only. Approval saves this summary on this device. No messages are sent or records changed. Communities decide how their information is shared.</p>
      {gaps.length > 0 && <div className="watch-report-gap">
        <h3>Reporting gap</h3>
        <p className="sv-sub">{gap ? gap.site.name + ' · ' + dateRangeLabel(gap.start, gap.end) : 'Review a two-week window to include it in the report.'}</p>
        <div className="ev-buttons">
          <button className="of-neutral" onClick={onGaps} aria-haspopup="dialog"><ScanSearch size={15}/>{gap ? 'Review gap' : 'Choose a gap'}</button>
          {gap && <button className="of-clear" onClick={removeGap}>Remove gap</button>}
        </div>
        <small>Changing the gap starts a fresh draft.</small>
      </div>}
      <button className="of-neutral" onClick={onFollowUp}><ClipboardList size={16}/>Review follow-up <ArrowRight size={15}/></button>
    </section>
    <section className="sv-panel">
      {draft ? <Handover key={gapId} context={context} selection={selection} template={draft.note} lockedFacts={draft.facts}/>
        : <p className="sv-empty">No tested visits for this selection. {gaps.length ? 'Choose a reporting gap to document its evidence.' : 'Adjust the filters to prepare a report.'}</p>}
    </section>
  </div>
}
