import { isValidResult } from './metrics'
import { copyText } from '../clipboard'
import { reviewerRoles, type FollowUpCounts, type ReviewerRole } from './followUpRecords'
import type { Test } from './model'
import type { PositivityMode, Scope } from './scope'

export function reconcile(tests: Test[]) {
  const poct = tests.filter(t => t.method === 'PoCT')
  const counts = {
    total:poct.length, labExcluded:tests.length - poct.length, firstPositive:0, firstValid:0,
    finalPositive:0, finalValid:0, recovered:0, stillUnresolved:0,
    sent:0, notSent:0, absent:0, inconsistent:0, comparable:0, agree:0, discordant:0,
  }
  for (const t of poct) {
    const final = t.repeat ?? t.first
    if (t.first === 'positive') counts.firstPositive++
    if (isValidResult(t.first)) counts.firstValid++
    else if (isValidResult(final)) counts.recovered++
    else counts.stillUnresolved++
    if (isValidResult(final)) counts.finalValid++
    if (final === 'positive') counts.finalPositive++
    if (!t.sent && t.culture === null) counts.notSent++
    if (!t.sent && t.culture !== null) counts.inconsistent++
    if (t.sent) {
      counts.sent++
      if (t.culture === null) counts.absent++
      if (isValidResult(final) && isValidResult(t.culture)) {
        counts.comparable++
        if (final === t.culture) counts.agree++
        else counts.discordant++
      }
    }
  }
  return counts
}
export type EvidenceCounts = ReturnType<typeof reconcile>
export function fraction(c: EvidenceCounts, mode: PositivityMode): [number,number] {
  if (mode === 'final') return [c.finalPositive,c.finalValid]
  return [c.firstPositive, mode === 'valid' ? c.firstValid : c.total]
}
interface ReviewScope {
  data: string
  scope: Scope
  rule: string
}
export interface EvidenceContext extends ReviewScope { mode: PositivityMode }
export interface FollowUpContext extends ReviewScope {
  kind: 'follow-up'
  reviewer: ReviewerRole | ''
  figures: FollowUpCounts
}
export interface SurveillanceContext extends ReviewScope {
  kind: 'surveillance'
  reviewer: ReviewerRole | ''
  figures: { tested: number; gap: string; facts: string }
}
export type ReviewContext = EvidenceContext | FollowUpContext | SurveillanceContext
export function reviewKey(context: ReviewContext): string {
  const {scope:s} = context
  const review = 'kind' in context ? [context.kind, context.reviewer, context.figures] : [context.mode]
  return JSON.stringify([context.data,s.jurisdiction ?? '',s.region,s.site,s.from,s.to,s.method,...review,context.rule])
}
type ApprovedDraft = {key:string; text:string; at:string}
export function hasReviewEvidence(context: FollowUpContext | SurveillanceContext) {
  return context.figures.tested > 0 || (context.kind === 'surveillance' && Boolean(context.figures.gap))
}
export function approveText(context: ReviewContext,text:string,at:string): ApprovedDraft {
  if ('kind' in context) {
    if (!hasReviewEvidence(context)) throw new Error('No tested visits in this scope.')
    if (!context.reviewer || !reviewerRoles.includes(context.reviewer)) throw new Error('Select a reviewer role before approval.')
  }
  if (!text.trim()) throw new Error('Enter the aggregate handover before approval.')
  return {key:reviewKey(context),text,at}
}
export function canCopy(approval:ApprovedDraft|null,context:ReviewContext,text:string): approval is ApprovedDraft {
  return approval !== null && approval.key === reviewKey(context) && approval.text === text
}
// Native clipboard actions must obey the same approval check as the copy button.
export function copyApprovedSelection(
  event: { preventDefault(): void; clipboardData: Pick<DataTransfer, 'setData'> },
  approval: ApprovedDraft | null, context: ReviewContext, text: string,
): approval is ApprovedDraft {
  event.preventDefault()
  if (!canCopy(approval, context, text)) return false
  event.clipboardData.setData('text/plain', approval.text)
  return true
}
export async function copyApprovedText(approval: ApprovedDraft | null, context: ReviewContext, text: string, field: HTMLTextAreaElement | null) {
  if (!canCopy(approval, context, text)) throw new Error('Approve the current handover before copying.')
  try {
    await copyText(approval.text, field)
    return { approval, manual: false }
  } catch {
    return { approval, manual: true }
  }
}
export const approvalStore = 'streplink.official.aggregate-approvals.v1'
export type ApprovalLog = ReviewContext & {at:string; scopeText:string; approvedText?:string}
export function savedApprovals(): ApprovalLog[] {
  const stored:unknown = JSON.parse(localStorage.getItem(approvalStore) ?? '[]')
  if (!Array.isArray(stored)) throw new Error('The local approval history could not be read.')
  return stored.filter(entry => entry && typeof entry.at === 'string' && Number.isFinite(Date.parse(entry.at)) &&
    typeof entry.scopeText === 'string' && typeof entry.rule === 'string' && typeof entry.data === 'string')
}
export function recordApproval(entry:ApprovalLog): ApprovalLog[] {
  const entries = [...savedApprovals(),entry]
  localStorage.setItem(approvalStore,JSON.stringify(entries))
  return entries
}
