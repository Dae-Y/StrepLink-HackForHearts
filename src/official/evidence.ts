import { isValidResult } from './metrics'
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
export interface EvidenceContext {
  data: string
  scope: Scope
  mode: PositivityMode
  rule: string
}
export function reviewKey(context: EvidenceContext): string {
  const {scope:s} = context
  return JSON.stringify([context.data,s.region,s.site,s.from,s.to,s.method,context.mode,context.rule])
}
type ApprovedDraft = {key:string; text:string; at:string}
export function approveText(context: EvidenceContext,text:string,at:string): ApprovedDraft {
  if (!text.trim()) throw new Error('Enter the aggregate handover before approval.')
  return {key:reviewKey(context),text,at}
}
export function canCopy(approval:ApprovedDraft|null,context:EvidenceContext,text:string) {
  return approval !== null && approval.key === reviewKey(context) && approval.text === text
}
export const approvalStore = 'streplink.official.aggregate-approvals.v1'
export interface ApprovalLog extends EvidenceContext {at:string; scopeText:string}
export function savedApprovals(): ApprovalLog[] {
  const stored:unknown = JSON.parse(localStorage.getItem(approvalStore) ?? '[]')
  if (!Array.isArray(stored)) throw new Error('The local approval history could not be read.')
  return stored.filter(entry => entry && typeof entry.at === 'string' && typeof entry.scopeText === 'string' && typeof entry.rule === 'string')
}
export function recordApproval(entry:ApprovalLog): ApprovalLog[] {
  const entries = [...savedApprovals(),entry]
  localStorage.setItem(approvalStore,JSON.stringify(entries))
  return entries
}
