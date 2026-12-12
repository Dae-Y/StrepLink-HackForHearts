import { useRef, useState, type DragEvent } from 'react'
import { AlertCircle, Download, FileSpreadsheet, Upload, Check, FileUp } from 'lucide-react'
import { Dialog } from './Dialog'
import { exampleCsv, previewCsv, saveCsv, type ImportPreview } from './files'
import { applySnapshot, initialState, type ReviewState } from './domain'
import { formatTime, messageOf } from './format'

export default function ImportDialog({ previous, onClose, onImport }: {
  previous: ReviewState | null; onClose: () => void; onImport: (result: ReviewState, repeated: boolean) => void
}) {
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [drag, setDrag] = useState(false)
  const seq = useRef(0)
  const fileRef = useRef<HTMLInputElement>(null)
  async function readFile(file?: File) {
    if (!file) return
    const token = ++seq.current
    setName(file.name)
    setError('')
    setPreview(null)
    setLoading(true)
    try {
      const data = await file.text()
      if (seq.current !== token) return
      const result = previewCsv(data, file.name, previous ?? undefined)
      setPreview(result)
    } catch (e) { if (seq.current === token) setError(messageOf(e)) }
    finally { if (seq.current === token) setLoading(false) }
  }
  function drop(e: DragEvent) {
    e.preventDefault()
    setDrag(false)
    void readFile(e.dataTransfer.files[0])
  }
  function commit() {
    if (!preview?.snapshot || error) return
    try {
      const at = new Date().toISOString()
      const next = previous ? applySnapshot(previous, preview.snapshot, at) : initialState(preview.snapshot, at)
      onImport(next, next === previous)
    } catch (e) { setError(messageOf(e)) }
  }
  return <Dialog title="Import a snapshot" subtitle="LOCAL CSV IMPORT" onClose={onClose}>
    <p className="dialog-intro">Choose a synthetic CSV to preview its specimen records. Imported data stays in this browser tab.</p>
    <input ref={fileRef} className="visually-hidden" tabIndex={-1} aria-label="Synthetic CSV file" type="file" accept=".csv,text/csv"
      onChange={e => { void readFile(e.target.files?.[0]); e.target.value = '' }}/>
    <button className={'file-drop ' + (drag ? 'dragging' : '')} onClick={() => fileRef.current?.click()}
      onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={drop}>
      <span className="tile-icon"><FileUp size={22}/></span>
      <strong>{name || 'Choose a CSV file'}</strong>
      <span>{loading ? 'Reading file…' : name ? 'Choose another file' : 'or drop a file here'}</span>
    </button>
    {preview?.snapshot && <section className="import-preview">
      <h3>File preview</h3>
      <p>Snapshot {preview.snapshot.version} · {formatTime(preview.snapshot.asOf)} · {preview.snapshot.kind} extract</p>
      <div className="preview-totals">
        <span><b>{preview.acceptedRows}</b> accepted {preview.acceptedRows === 1 ? 'row' : 'rows'}</span>
        <span><b>{preview.exceptionRows}</b> held {preview.exceptionRows === 1 ? 'row' : 'rows'}</span>
        <span><b>{preview.unknownCodes.length}</b> unknown {preview.unknownCodes.length === 1 ? 'code' : 'codes'}</span>
      </div>
      {preview.warnings.length > 0 && <ul className="warning-list">{preview.warnings.map((s,i) => <li key={i}>{s}</li>)}</ul>}
      {preview.unknownCodes.length > 0 && <p>Unknown codes · {preview.unknownCodes.join(', ')}</p>}
    </section>}
    {(error || !!preview?.errors.length) && <p role="alert" className="notice error"><AlertCircle size={18}/>{error || preview?.errors.join(' ')}</p>}
    <div className="examples"><div className="line-title"><FileSpreadsheet size={17}/><strong>Example files</strong></div>
      <p>Start with the baseline, then import the updated snapshot.</p>
      {[1,2].map(n => <button key={n} className="text-button" onClick={() => saveCsv(`streplink-snapshot-0${n}.csv`,exampleCsv(n as 1|2))}>
        <Download size={15}/> Snapshot 0{n}</button>)}
    </div>
    <div className="dialog-actions"><button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={loading || !preview?.snapshot || !!error} onClick={commit}>
        {preview?.snapshot ? <Check size={16}/> : <Upload size={16}/>} Import snapshot
      </button></div>
  </Dialog>
}
