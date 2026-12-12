// Scenario maths for the Story page's injection tool.
export type Pair = [scheduled: number, given: number, people: number]

/** What if everyone got up to `extra` more of the injections they missed this year? Share reaching the 80% target. */
export function reachTarget(pairs: Pair[], extra: number) {
  let people = 0, met = 0, given = 0, scheduled = 0
  for (const [sch, giv, n] of pairs) {
    const g = Math.min(sch, giv + extra)
    people += n; scheduled += sch * n; given += g * n
    if (sch > 0 && g / sch >= 0.8) met += n
  }
  return { people, met, share: people ? met / people : 0, adherence: scheduled ? given / scheduled : 0 }
}
