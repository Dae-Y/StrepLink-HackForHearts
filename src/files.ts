import { applySnapshot, inspectRows, validTimestamp } from './domain'
import type { ReviewState, Snapshot, SourceRow } from './domain'

const fields = {
  pair_id: 'pairId',
  site: 'site',
  participant_id: 'participant',
  visit_id: 'visit',
  specimen_type: 'specimen',
  lab_name: 'labName',
  poc_result: 'poc',
  poc_status: 'pocStatus',
  lab_result: 'lab',
  lab_status: 'labStatus',
  reference_expected: 'expected',
  coverage: 'coverage',
  due_at: 'due',
  collected_at: 'collectedAt',
  poc_result_at: 'pocAt',
  lab_result_at: 'labAt',
  discordance_policy: 'discordancePolicy',
} as const

type MappedField = (typeof fields)[keyof typeof fields]
const metadata = ['snapshot_version', 'snapshot_as_of', 'snapshot_kind'] as const
const headers = [...metadata, 'record_type', ...Object.keys(fields)]
const resultCodes = ['+', '-', '−', 'positive', 'negative']
const allowedCodes: Partial<Record<MappedField, string[]>> = {
  poc: resultCodes, lab: resultCodes,
  pocStatus: ['final', 'pending'], labStatus: ['final', 'pending'],
  expected: ['yes', 'no', 'unknown'],
  coverage: ['complete', 'incomplete', 'unknown'],
  discordancePolicy: ['review', 'observe', 'unknown'],
}

export interface ImportPreview {
  snapshot: Snapshot | null
  errors: string[]
  warnings: string[]
  acceptedRows: number
  exceptionRows: number
  unknownCodes: string[]
}

interface CsvRecord { cells: string[], line: number }

// Track physical starting lines even when a quoted field spans several lines.
function parseRecords(input: string): CsvRecord[] {
  const text = input.replace(/^\uFEFF/, '')
  const records: CsvRecord[] = []
  let cells: string[] = [], cell = '', quoted = false, closed = false
  let line = 1, start = 1
  function endRecord() {
    cells.push(cell)
    if (cells.length > 1 || cells[0].trim() !== '') records.push({ cells, line: start })
    cells = []
    cell = ''
    closed = false
  }

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++ }
        else { quoted = false; closed = true }
      } else {
        if (ch === '\n' || (ch === '\r' && text[i + 1] !== '\n')) line++
        cell += ch
      }
      continue
    }
    if (ch === ',') {
      cells.push(cell)
      cell = ''
      closed = false
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      endRecord()
      start = ++line
    } else if (ch === '"' && cell === '' && !closed) {
      quoted = true
    } else if (closed || ch === '"') {
      throw new Error(`Row ${start} has an unexpected character at a quotation mark. Quote the whole field and double embedded quotes.`)
    } else {
      cell += ch
    }
  }
  if (quoted) throw new Error(`Row ${start} has an unclosed quoted field.`)
  endRecord()
  return records
}

function readSnapshot(text: string, filename: string, preview: ImportPreview, previous?: ReviewState): Snapshot {
  const [heading, ...records] = parseRecords(text)
  if (!heading || !records.length) throw new Error('The file needs a header and at least one source row.')
  const names = heading.cells.map(name => name.trim().toLowerCase())
  if (names.includes('') || new Set(names).size !== names.length) {
    throw new Error('Column names must be present and unique.')
  }
  const extra = names.filter(name => !headers.includes(name))
  if (extra.length) throw new Error(`Unmapped columns: ${extra.join(', ')}. Map the file to the example schema before importing.`)
  const missing = metadata.filter(name => !names.includes(name))
  if (missing.length) throw new Error(`Missing file metadata: ${missing.join(', ')}. Use the example CSV headers.`)
  if (!names.includes('lab_result') && !names.includes('poc_result')) {
    throw new Error('Include a poc_result or lab_result column.')
  }
  const positions = Object.fromEntries(names.map((name, index) => [name, index]))
  const value = (record: CsvRecord, field: string) => record.cells[positions[field]] ?? ''
  const first = records[0]
  const version = value(first, 'snapshot_version').trim()
  const asOf = value(first, 'snapshot_as_of').trim()
  const kind = value(first, 'snapshot_kind').trim().toLowerCase()
  if (!version || !validTimestamp(asOf) || (kind !== 'full' && kind !== 'delta')) {
    throw new Error('Each snapshot needs a version, an ISO as-of time with a timezone, and a snapshot_kind of full or delta.')
  }
  const unknown = new Set<string>()
  const rows = records.map(record => {
    if (record.cells.length !== names.length) {
      throw new Error(`Row ${record.line} has ${record.cells.length} fields. The header has ${names.length}.`)
    }
    const rowAsOf = value(record, 'snapshot_as_of').trim()
    if (value(record, 'snapshot_version').trim() !== version ||
      !validTimestamp(rowAsOf) || Date.parse(rowAsOf) !== Date.parse(asOf) ||
      value(record, 'snapshot_kind').trim().toLowerCase() !== kind) {
      throw new Error(`Row ${record.line} has different snapshot metadata. Import one version at a time.`)
    }
    const mapped = Object.fromEntries(Object.entries(fields).map(([column, field]) => [field, value(record, column)])) as Record<MappedField, string>
    const source: SourceRow = { ...mapped, file: filename, row: record.line }
    const issues: string[] = []
    for (const [column, field] of Object.entries(fields)) {
      const raw = mapped[field].trim()
      if (raw === '') continue
      const allowed = allowedCodes[field]
      if (allowed && !allowed.includes(raw.toLowerCase())) {
        const label = `${column} = ${raw}`
        unknown.add(label)
      }
      if (['collectedAt', 'pocAt', 'labAt'].includes(field) && validTimestamp(raw) && Date.parse(raw) > Date.parse(asOf)) {
        issues.push(`${column} is later than the extract time.`)
      }
    }
    const recordType = value(record, 'record_type').trim().toLowerCase()
    if (recordType === 'lab' || recordType === 'poc' || recordType === 'paired') {
      source.kind = recordType
    } else if (recordType) {
      unknown.add(`record_type = ${recordType}`)
      issues.push(`Unknown record type: ${recordType}.`)
    }
    if (issues.length) source.issues = issues
    return source
  })
  preview.unknownCodes = [...unknown]
  const snapshot: Snapshot = { kind, version, asOf, rows }
  const inspected = inspectRows(rows)
  const projected = previous ? applySnapshot(previous, snapshot) : null
  const projectedEpisodes = new Map(projected?.episodes.map(episode => [episode.key, episode]))
  if (projected && projected !== previous && projected.diff.removed.length) {
    const missing = projected.diff.removed.map(key => projectedEpisodes.get(key)!)
    preview.warnings.push(`Missing from this full file: ${missing.map(ep => ep.site + ' / ' + ep.pairId).join(', ')}. Previous evidence will be held for verification.`)
  }
  const flagged = new Set<number>()
  for (const { source, reason } of inspected.exceptions) {
    flagged.add(source.row)
    preview.warnings.push(`Row ${source.row}: ${reason}`)
  }
  for (const episode of inspected.episodes) {
    const issues = projectedEpisodes.get(episode.key)?.issues ?? episode.issues
    if (!issues.length) continue
    episode.rows.forEach(row => flagged.add(row.row))
    preview.warnings.push(`Rows ${episode.rows.map(row => row.row).join(', ')} · ${episode.site} / ${episode.pairId}: ${issues.join(' ')}`)
  }
  preview.exceptionRows = flagged.size
  preview.acceptedRows = rows.length - flagged.size
  return snapshot
}

export function previewCsv(text: string, filename: string, previous?: ReviewState): ImportPreview {
  const preview: ImportPreview = { snapshot: null, errors: [], warnings: [], acceptedRows: 0, exceptionRows: 0, unknownCodes: [] }
  try {
    preview.snapshot = readSnapshot(text, filename, preview, previous)
  } catch (error) {
    preview.errors.push(error instanceof Error ? error.message : 'Unable to read this CSV file.')
  }
  return preview
}

// Generated fixtures have no connection to an uploaded dataset.
export function demoSnapshot(version: 1 | 2): Snapshot {
  const poc = ['+', '−', '−', '+', '+', '−', '+', '+']
  const lab = ['+', version === 1 ? '−' : '+', '+', '', version === 1 ? '' : '+', '', '+', '']
  const due = ['', '', '', '2026-12-13T10:00:00+08:00', '2026-12-11T10:00:00+08:00', '2026-12-11T12:00:00+08:00', '', '']
  const rows: SourceRow[] = []
  for (let i = 0; i < poc.length; i++) {
    const collectionDate = i === 0 ? '2026-12-08' : '2026-12-10'
    const changedResult = version === 2 && (i === 1 || i === 4)
    const row: SourceRow = {
      pairId: `S00${i + 1}`, site: 'Clinic A', participant: i < 2 ? 'P01' : `P0${i}`,
      visit: i === 1 ? 'Visit 2' : 'Visit 1', specimen: 'Skin', labName: 'Lab 1',
      poc: poc[i], pocStatus: 'final', lab: lab[i], labStatus: lab[i] ? 'final' : '',
      expected: i === 7 ? 'no' : 'yes', coverage: 'complete', discordancePolicy: 'review',
      collectedAt: `${collectionDate}T08:30:00+08:00`, pocAt: `${collectionDate}T08:45:00+08:00`,
      labAt: lab[i] ? (changedResult ? '2026-12-12T10:40:00+08:00' : '2026-12-11T09:15:00+08:00') : '',
      due: due[i], file: `streplink-snapshot-0${version}.csv`, row: rows.length + 2, kind: 'paired',
    }
    rows.push(row)
    if (i === 6) rows.push({ ...row, lab: '−', row: rows.length + 2 })
  }
  return { version: `0${version}`, asOf: `2026-12-12T${version === 1 ? '10' : '11'}:00:00+08:00`, kind: 'full', rows }
}

function quote(value: string): string {
  return '"' + value.replaceAll('"', '""') + '"'
}

export function exampleCsv(version: 1 | 2): string {
  const snapshot = demoSnapshot(version)
  const rows = snapshot.rows.map(row => [
    snapshot.version, snapshot.asOf, snapshot.kind, row.kind ?? '',
    ...Object.values(fields).map(field => row[field]),
  ])
  return [headers, ...rows].map(row => row.map(quote).join(',')).join('\r\n') + '\r\n'
}

export interface HandoverRow {
  pairId: string
  site: string
  queue: string
  reason: string
  owner: string
  dueAt: string
}

export function handoverCsv(rows: HandoverRow[]): string {
  function spreadsheetCell(value: string): string {
    // Quoting protects CSV delimiters. The apostrophe neutralises formula and control prefixes.
    const risky = /^[\s\uFEFF]*[=+\-@＝＋－＠]/u.test(value) || /^[\t\r\n]/.test(value)
    return quote(risky ? "'" + value : value)
  }
  const columns = ['pair_id', 'site', 'queue', 'reason', 'owner', 'due_at']
  const records = rows.map(row => [row.pairId, row.site, row.queue, row.reason, row.owner, row.dueAt])
  return [columns, ...records].map(row => row.map(spreadsheetCell).join(',')).join('\r\n') + '\r\n'
}

export function saveCsv(filename: string, csv: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
