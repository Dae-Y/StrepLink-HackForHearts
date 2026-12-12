import { describe, expect, it } from 'vitest'
import { initialState } from './domain'
import { demoSnapshot, exampleCsv, handoverCsv, previewCsv } from './files'

const meta = 'snapshot_version,snapshot_as_of,snapshot_kind,'
const v1 = 'first,2026-12-12T10:00:00+08:00,full,'
const fields = 'site,pair_id,participant_id,visit_id,specimen_type,poc_result,poc_status,lab_result,lab_status'
const file = (body: string, columns = fields) => meta + columns + '\r\n' + body

describe('example CSV and local preview', () => {
  it.each([1, 2] as const)('round-trips every raw observation and its source line in snapshot %i', version => {
    const sample = demoSnapshot(version)
    const preview = previewCsv(exampleCsv(version), sample.rows[0].file)
    expect(preview.errors).toEqual([])
    expect(preview.snapshot).toEqual(sample)
    expect(preview.acceptedRows).toBe(7)
    expect(preview.exceptionRows).toBe(2)
    expect(preview.warnings.join(' ')).toMatch(/8, 9.*S007/)
  })

  it('previews cross-file identity conflicts and full-file removals before import', () => {
    const previous = initialState(demoSnapshot(1))
    const revised = file('02,2026-12-12T11:00:00+08:00,full,Clinic A,S001,P01,Visit 99,Skin,+,final,+,final')
    const preview = previewCsv(revised, 'revised.csv', previous)
    expect(preview.errors).toEqual([])
    expect(preview.acceptedRows).toBe(0)
    expect(preview.exceptionRows).toBe(1)
    expect(preview.warnings.join(' ')).toContain('Conflicting episode identity across source versions')
    expect(preview.warnings.join(' ')).toContain('Missing from this full file: Clinic A / S002')
    expect(previous.snapshot.version).toBe('01')
  })

  it('preserves leading zeros, source strings, quoted notes, embedded line breaks and source line numbers', () => {
    const input = '\uFEFF' + file(
      v1 + '"Clinic, A",0001,P01,"Visit ""one""\r\ncontinued",Skin, POSITIVE ,final,+,final\r\n' +
      v1 + 'Clinic B,0002,P01,Visit 2,Skin,-,final,-,final\r\n',
    )
    const preview = previewCsv(input, 'trial.csv')
    expect(preview.errors).toEqual([])
    expect(preview.snapshot?.rows[0]).toMatchObject({
      pairId: '0001', site: 'Clinic, A', poc: ' POSITIVE ', visit: 'Visit "one"\r\ncontinued', row: 2,
    })
    expect(preview.snapshot?.rows[1]).toMatchObject({ pairId: '0002', row: 4, file: 'trial.csv' })
  })

  it('accepts incomplete protocol metadata without inventing final statuses, due times, coverage or policy', () => {
    const input = file(v1 + 'Clinic A,0001,+,', 'site,pair_id,poc_result,lab_result')
    expect(previewCsv(input, 'minimal.csv').snapshot?.rows[0]).toMatchObject({
      pairId: '0001', pocStatus: '', expected: '', lab: '', coverage: '', due: '', discordancePolicy: '',
    })
  })

  it('preserves an explicitly declared delta and its rows', () => {
    const csv = file(v1 + 'Clinic A,0001,P01,V1,Skin,negative,final,−,final').replace(',full,', ',delta,')
    expect(previewCsv(csv, 'changes.csv').snapshot?.kind).toBe('delta')
  })

  it('retains unmapped result codes with the affected source row for verification', () => {
    const csv = file(v1 + 'Clinic A,0001,P01,V1,Skin,?,final,+,invalid')
    const preview = previewCsv(csv, 'unknown.csv')
    expect(preview.unknownCodes).toEqual(['poc_result = ?', 'lab_status = invalid'])
    expect(preview.snapshot?.rows[0].poc).toBe('?')
    expect(preview.acceptedRows).toBe(0)
    expect(preview.exceptionRows).toBe(1)
    expect(preview.warnings.join(' ')).toContain('2')
  })

  it('includes an orphan lab row and a row without a pairing key in the exception preview', () => {
    const csv = file(v1 + 'Clinic A,0001,P01,V1,Skin,,,+,final,lab\n' +
      v1 + 'Clinic A,,P02,V2,Skin,+,final,,,poc', fields + ',record_type')
    const preview = previewCsv(csv, 'orphans.csv')
    expect(preview.exceptionRows).toBe(2)
    expect(preview.acceptedRows).toBe(0)
    expect(preview.warnings.join(' ')).toMatch(/Row 2.*Row 3|Row 3.*Row 2/)
    expect(preview.snapshot?.rows).toHaveLength(2)
  })

  it.each(['2026-02-30T10:00:00+08:00', '2026-12-12', '12/12/26 10:00', '2026-12-12T10:00'])(
    'holds an invalid or timezone-free due time (%s)', due => {
      const input = file(v1 + 'Clinic A,0001,P01,V1,Skin,+,final,,,' + due, fields + ',due_at')
      const preview = previewCsv(input, 'dates.csv')
      expect(preview.warnings.join(' ')).toMatch(/invalid due time/i)
      expect(preview.exceptionRows).toBe(1)
    },
  )

  it('holds a recorded result time later than the snapshot', () => {
    const csv = file(v1 + 'Clinic A,0001,P01,V1,Skin,+,final,+,final,2026-12-13T12:00:00+08:00', fields + ',lab_result_at')
    expect(previewCsv(csv, 'future.csv').snapshot?.rows[0].issues).toContain('lab_result_at is later than the extract time.')
  })

  it.each([
    ['empty input', ''],
    ['header only', meta + fields],
    ['short row', file(v1 + 'Clinic A,0001')],
    ['unclosed quote', file(v1 + '"Clinic A,0001,P01,V1,Skin,+,final,,')],
    ['text after close quote', file(v1 + '"Clinic A"x,0001,P01,V1,Skin,+,final,,')],
    ['embedded bare quote', file(v1 + 'Clin"ic A,0001,P01,V1,Skin,+,final,,')],
    ['duplicate column', file(v1 + 'a,b,+', 'site,site,poc_result')],
    ['undeclared field', file(v1 + 'a,+,x', 'site,poc_result,unknown_status')],
    ['missing metadata columns', 'pair_id,poc_result\r\n0001,+'],
    ['untimed extract', file(v1.replace('T10:00:00+08:00', '') + 'Clinic A,0001,P01,V1,Skin,+,final,,')],
    ['mixed extracts', file(v1 + 'Clinic A,0001,P01,V1,Skin,+,final,,\n' + v1.replace('first', 'second') + 'Clinic A,0002,P02,V1,Skin,+,final,,')],
  ])('rejects %s without returning a partial snapshot', (_name, input) => {
    const preview = previewCsv(input, 'invalid.csv')
    expect(preview.snapshot).toBeNull()
    expect(preview.errors.length).toBeGreaterThan(0)
  })
})

describe('minimal handover', () => {
  it('quotes all fields and neutralises formula and control prefixes', () => {
    const csv = handoverCsv([{
      pairId: '001', site: ' North, "A"', owner: ' =1', reason: '@x', queue: '\tvalue', dueAt: '－5',
    }])
    expect(csv).toBe('"pair_id","site","queue","reason","owner","due_at"\r\n' +
      '"001"," North, ""A""","\'\tvalue","\'@x","\' =1","\'－5"\r\n')
  })
})
