import { numberText as n, percentText, periodRanges } from './metrics'
import type { FollowUpStatus, Test } from './model'
import { dateRangeLabel, type Scope } from './scope'

export const reviewerRoles = ['Clinic manager', 'Shift lead'] as const
export type ReviewerRole = typeof reviewerRoles[number]
export type FollowUpVisit = Pick<Test, 'referral' | 'completion' | 'hasOutcomeComment' | 'treatment'>

function emptyRow(): Record<FollowUpStatus, number> {
  return { yes: 0, no: 0, unknown: 0, conflict: 0 }
}
const rowTotal = (row: Record<FollowUpStatus, number>) => row.yes + row.no + row.unknown + row.conflict

export function reconcileFollowUp(visits: readonly FollowUpVisit[]) {
  const crossTab = { yes: emptyRow(), no: emptyRow(), unknown: emptyRow(), conflict: emptyRow() }
  let blankComments = 0
  let treated = 0
  let unknownTreatment = 0
  for (const visit of visits) {
    crossTab[visit.referral][visit.completion]++
    if (visit.referral === 'yes' && visit.completion === 'no') {
      if (!visit.hasOutcomeComment) blankComments++
      if (visit.treatment === 'yes') treated++
      if (visit.treatment === 'missing') unknownTreatment++
    }
  }
  const { yes, no, unknown, conflict } = crossTab
  // A known referral stays in its own row even when its outcome is ambiguous.
  return {
    tested: visits.length, noReferral: no.no, referred: rowTotal(yes),
    complete: yes.yes, incomplete: yes.no, unknownOutcome: yes.unknown + yes.conflict,
    statusUnknown: no.unknown + unknown.yes + unknown.no + unknown.unknown,
    dataConflict: no.yes + no.conflict + unknown.conflict + rowTotal(conflict),
    blankComments, treated, unknownTreatment, crossTab,
  }
}
export type FollowUpCounts = ReturnType<typeof reconcileFollowUp>

export function followUpWarnings(counts: FollowUpCounts, scope: Scope): string[] {
  const warnings = periodRanges(scope.from, scope.to, 'month')
    .filter(range => range.partial)
    .map(range => `Partial month covers ${dateRangeLabel(range.from, range.to)}.`)
  if (counts.tested > 0 && counts.tested < 10) {
    warnings.push(`Small sample of ${n(counts.tested)} tested ${counts.tested === 1 ? 'visit' : 'visits'}.`)
  }
  if (counts.referred > 0 && counts.referred < 5) {
    warnings.push(`Completion is based on only ${n(counts.referred)} known ${counts.referred === 1 ? 'referral' : 'referrals'}.`)
  }
  return warnings
}

export function followUpDraft(c: FollowUpCounts, selection: string | null, warnings: string[]) {
  if (!c.tested) return null
  const tested = `${n(c.tested)} tested ${c.tested === 1 ? 'visit' : 'visits'}`
  const status = c.referred ? [
    `Of ${tested}, ${n(c.referred)} had a follow-up referral.`,
    `${n(c.complete)} ${c.complete === 1 ? 'was' : 'were'} marked complete and ${n(c.incomplete)} ${c.incomplete === 1 ? 'was' : 'were'} marked incomplete.`,
    `Completion was ${n(c.complete)}/${n(c.referred)} (${percentText(c.complete, c.referred)}), with ${n(c.unknownOutcome)} unknown ${c.unknownOutcome === 1 ? 'outcome' : 'outcomes'} among known referrals.`,
  ] : [`No referrals recorded among ${tested}.`]
  if (c.noReferral && c.noReferral < c.tested) status.push(`${n(c.noReferral)} had no referral recorded.`)
  if (c.statusUnknown) status.push(`Status unknown for ${n(c.statusUnknown)}/${n(c.tested)} tested visits.`)
  if (c.dataConflict) status.push(`Data conflict recorded for ${n(c.dataConflict)}/${n(c.tested)} tested visits.`)

  const evidence = []
  if (c.incomplete) {
    evidence.push(`Among referrals marked incomplete, ${n(c.blankComments)}/${n(c.incomplete)} had a blank outcome comment and ${n(c.treated)}/${n(c.incomplete)} had treatment recorded.`)
    if (c.unknownTreatment) evidence.push(`Treatment status was unavailable for ${n(c.unknownTreatment)} of these visits.`)
  }
  evidence.push('No follow-up due dates are available.')
  const checks = []
  if (c.incomplete) checks.push('Please check the referral statuses marked incomplete against local records before handover.')
  if (c.unknownOutcome || c.statusUnknown || c.dataConflict) checks.push('Verify the unknown or conflicting statuses against the source records.')
  if (!checks.length) checks.push('Include the recorded referral statuses in the shift handover.')
  return {
    facts: [selection && `Synthetic shift handover · ${selection}`, status.join(' '), evidence.join(' '), warnings.join(' ')].filter(Boolean).join('\n\n'),
    note: checks.join(' '),
  }
}
