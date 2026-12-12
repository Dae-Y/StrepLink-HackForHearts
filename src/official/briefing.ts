import { formatDate, numberText, percentText, type ChartBin, type Summary } from './metrics'

type Briefing = [string, string, string]
const monthName = new Intl.DateTimeFormat('en-AU', { month: 'long', timeZone: 'UTC' })
const monthOf = (bin: ChartBin) => monthName.format(new Date(bin.start + 'T00:00:00Z'))
const counted = (count: number, noun: string) => `${numberText(count)} ${noun}${count === 1 ? '' : 's'}`

function countChange(before: number, after: number) {
  if (before === after) return `stayed at ${numberText(after)}`
  return `${after > before ? 'rose' : 'fell'} from ${numberText(before)} to ${numberText(after)}`
}

function compareMonths(first: ChartBin, second: ChartBin): Briefing {
  const before = first.summary
  const after = second.summary
  const firstMonth = monthOf(first)
  const secondMonth = monthOf(second)
  const counts = `Between ${firstMonth} and ${secondMonth}, testing ${countChange(before.total, after.total)} and positive first results ${countChange(before.firstPositive, after.firstPositive)}.`

  let rates: string
  if (!before.total || !after.total) {
    const observed = before.total ? first : second
    const {firstPositive, total} = observed.summary
    const emptyMonth = before.total ? secondMonth : firstMonth
    rates = `There was no rate for ${emptyMonth}, and positivity was ${percentText(firstPositive, total)} in ${monthOf(observed)} based on ${total < 10 ? 'only ' : ''}${counted(total, 'test')}.`
  } else {
    const smaller = before.total <= after.total ? first : second
    const change = `Positivity was ${percentText(before.firstPositive, before.total)} then ${percentText(after.firstPositive, after.total)}`
    rates = `${change} among those tested, so the counts alone cannot show whether community infections changed.`
    if (smaller.summary.total < 10) {
      const when = before.total === after.total ? 'each month' : monthOf(smaller)
      rates = `${change}, with only ${counted(smaller.summary.total, 'test')} in ${when}.`
    }
  }

  let treatment: string
  if (before.firstPositive && after.firstPositive) {
    const firstGroup = (before.firstPositive < 5 ? 'only ' : '') + counted(before.firstPositive, 'positive visit')
    const secondGroup = (after.firstPositive < 5 ? 'only ' : '') + numberText(after.firstPositive)
    treatment = `Same-day treatment was recorded for ${numberText(before.sameDay)} of ${firstGroup} in ${firstMonth} and ${numberText(after.sameDay)} of ${secondGroup} in ${secondMonth}.`
  } else if (before.firstPositive || after.firstPositive) {
    const positive = before.firstPositive ? first : second
    const {sameDay, firstPositive} = positive.summary
    treatment = `Only ${monthOf(positive)} had positive first results, with same-day treatment recorded for ${numberText(sameDay)} of ${counted(firstPositive, 'positive visit')}.`
  } else {
    treatment = 'Neither month recorded a positive first result, so there were no visits to assess for treatment timing.'
  }
  return [counts, rates, treatment]
}

// The same first-result briefing applies when the chart is grouped by week.
// Accept the months for the actual selection, including both incomplete edges.
export function clinicBriefing(totals: Summary, monthlyBins: ChartBin[]): Briefing {
  const first = monthlyBins[0]
  const last = monthlyBins.at(-1)
  let period = 'in the selected period'
  if (first && last) {
    period = first.from === last.to ? `on ${formatDate(first.from)}` : `from ${formatDate(first.from)} to ${formatDate(last.to)}`
  }
  if (!totals.total) return [
    `No tests were recorded ${period} for this selection.`,
    'There is no positivity rate or treatment delay to report.',
    'Check the selected method, dates and clinic coverage before interpreting this gap.',
  ]
  if (monthlyBins.length === 2 && !first.partial && !monthlyBins[1].partial) {
    return compareMonths(first, monthlyBins[1])
  }

  const rate = percentText(totals.firstPositive, totals.total)
  const counts = `${totals.total < 10 ? 'Only ' : ''}${counted(totals.total, 'test')} ${totals.total === 1 ? 'was' : 'were'} recorded ${period}, and ${numberText(totals.firstPositive)} had a positive first result (${rate}).`
  let timing = 'There were no first-positive visits to assess for treatment timing.'
  if (totals.medianDays !== null) {
    const visits = (totals.treatedKnown < 5 ? 'only ' : '') + counted(totals.treatedKnown, 'treated positive visit')
    timing = `The median time from visit to treatment was ${counted(totals.medianDays, 'day')} across ${visits} with a recorded delay.`
  } else if (totals.firstPositive) {
    timing = 'None of the first-positive visits had both documented treatment and a known delay to calculate a median.'
  }

  const partial = last?.partial ? last : first?.partial ? first : undefined
  let context = 'Changes in who gets tested can affect positivity, so check the test counts alongside the rate.'
  if (partial) {
    const range = (partial.from === partial.to ? '' : Number(partial.from.slice(-2)) + '–') + formatDate(partial.to)
    context = `The partial month covers ${range}, so compare counts across complete months.`
  } else if (totals.total < 10) {
    context = `With only ${counted(totals.total, 'test')}, a single result has a large effect on positivity.`
  } else if (totals.firstUnresolved) {
    context = `${counted(totals.firstUnresolved, 'unresolved first result')} ${totals.firstUnresolved === 1 ? 'is' : 'are'} included in the test count used for positivity.`
  } else if (totals.firstPositive > 0 && totals.firstPositive < 5) {
    context = `Only ${counted(totals.firstPositive, 'first-positive visit')} contributed to the treatment figures.`
  }
  return [counts, timing, context]
}
