import { useEffect, useState } from 'react'
import { ArrowDownToLine, Check, ChevronRight, CircleCheck, Clock3, Database, FileClock, FileInput, FileSpreadsheet, FlaskConical, FolderOpen, HeartPulse, Layers, Link2, ListChecks, Mail, Menu, PanelLeft, RotateCcw, Upload, X } from 'lucide-react'
import { applySnapshot, cases, eligibleGroups, initialState, type ReviewState } from './domain'
import { demoSnapshot, handoverCsv, saveCsv } from './files'
import { formatTime, messageOf } from './format'
import CasePanel from './CasePanel'
import DraftDialog from './DraftDialog'
import ImportDialog from './ImportDialog'
import QueuePage, { FollowupPage } from './Queue'
import { Dialog } from './Dialog'

const storageKey = 'streplink.demo.v1'
const blankDemo = () => initialState(demoSnapshot(1))
type Page = 'Review queue' | 'Follow-up' | 'File activity'
type Mode = 'demo' | 'imported'
const pages = [
  { name: 'Review queue' as Page, icon: ListChecks },
  { name: 'Follow-up' as Page, icon: Mail },
  { name: 'File activity' as Page, icon: FileClock },
]
function loadDemo(): ReviewState {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) || 'null') as ReviewState | null
    if (data && ['01','02'].includes(data.snapshot.version) && data.history.length && cases(data).length === 8) return data
  } catch { /* Start from the fixture when browser storage is unavailable or obsolete. */ }
  return blankDemo()
}

function ActivityPage({state,onSelect}:{state:ReviewState;onSelect(key:string):void}) {
  const files = [...new Set(state.snapshot.rows.map(r=>r.file))]
  const items = new Map(state.episodes.map(c=>[c.key,c]))
  return <div className="secondary-page"><section className="panel"><h2>Current source</h2>
    <div className="group-row"><span className="tile-icon"><FileSpreadsheet size={21}/></span><div><strong>{files.join(', ')}</strong>
      <p>{state.snapshot.kind === 'full' ? 'Full snapshot' : 'Delta snapshot'} · {state.snapshot.rows.length} source rows · As of {formatTime(state.snapshot.asOf)}</p></div></div>
    </section><section className="panel"><h2>Activity history <span className="mini-count">{state.history.length}</span></h2>
      <ol className="activity-log">{state.history.slice().reverse().map((entry,i) => <li key={i}>
        <span className="event-dot"/><div><strong>{entry.action}</strong><small>{formatTime(entry.at)} · {entry.actor} · Snapshot {entry.version}</small>
          <p>{entry.note}</p><div className="key-links">{entry.keys.map(key=><button key={key} className="id-link" onClick={()=>onSelect(key)}>{items.get(key)?.pairId || key}</button>)}</div></div></li>)}</ol>
    </section></div>
}
export default function App() {
  const [demo, setDemo] = useState(loadDemo)
  const [imported, setImported] = useState<ReviewState|null>(null)
  const [mode, setMode] = useState<Mode>('demo')
  const [page, setPage] = useState<Page>('Review queue')
  const [modal, setModal] = useState<'import'|'reset'|'dataset'|null>(null)
  const [selected, setSelected] = useState<string|null>(null)
  const [draftKeys, setDraftKeys] = useState<string[]|null>(null)
  const [toast, setToast] = useState('')
  const [menu, setMenu] = useState(false)
  const [revision, setRevision] = useState(0)
  const [storageError, setStorageError] = useState(false)
  const state = mode === 'imported' && imported ? imported : demo
  const dataset = mode === 'demo' ? 'Demo scenario' : 'Imported data'
  const groups = eligibleGroups(state)
  const pending = groups.reduce((sum, g) => sum + g.length, 0)
  const hasPrevious = state.history.filter(e => e.action === 'File imported').length > 1
  useEffect(() => {
    try { localStorage.setItem(storageKey,JSON.stringify(demo)); setStorageError(false) }
    catch { setStorageError(true) }
  },[demo])
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''),4500)
    return () => window.clearTimeout(timer)
  },[toast])
  function change(next: ReviewState) { if (mode === 'demo') setDemo(next); else setImported(next) }
  function navigate(next: Page) { setPage(next); setMenu(false); window.scrollTo(0,0) }
  function showDialog(next: 'import'|'reset'|'dataset') { setMenu(false); setModal(next) }
  function resetViews() { setRevision(n => n + 1); navigate('Review queue'); setSelected(null); setDraftKeys(null) }
  function loadNext() {
    try {
      const updated = applySnapshot(demo,demoSnapshot(2))
      if (demo !== updated) { setDemo(updated); resetViews() }
      setToast(demo === updated ? 'Snapshot 02 is already current. Review history preserved.' : 'Snapshot 02 loaded. File changes are ready to review.')
    } catch (err) { setToast(messageOf(err)) }
  }
  function download() {
    const rows = cases(state).map(c=>({pairId:c.pairId,site:c.site,queue:c.queue,reason:c.reviewed ? 'Reviewed discordance' : c.reason,owner:c.owner,dueAt:c.due}))
    saveCsv(`streplink-handover-${state.snapshot.version}.csv`,handoverCsv(rows))
    setMenu(false)
    setToast(`Handover exported for ${rows.length} pairs.`)
  }
  const now = state.snapshot
  return <div className="workspace">
    <a className="skip-link" href="#workspace-main">Skip to workspace</a>
    {menu && <button className="nav-scrim" aria-label="Close navigation" onClick={()=>setMenu(false)}/>}
    <aside className={'sidebar ' + (menu ? 'mobile-open' : '')}>
      <div className="brand"><span className="brand-symbol"><Link2 size={28} strokeWidth={2.7}/></span><span>StrepLink</span></div>
      <div className="side-rule"/>
      <nav aria-label="Workspace navigation"><div className="side-label">Workspace</div>
        {pages.map(({name,icon:Icon})=><button key={name} className={'nav-item ' + (name === page ? 'active' : '')} aria-current={page === name ? 'page' : undefined} onClick={()=>navigate(name)}><Icon size={18}/>{name}{name === 'Follow-up' && pending > 0 && <span className="nav-count">{pending}</span>}</button>)}
        <div className="side-label second">Data tools</div>
        <button className="nav-item" onClick={download}><ArrowDownToLine size={18}/>Export handover</button>
        {mode === 'demo' && <button className="nav-item" onClick={()=>showDialog('reset')}><RotateCcw size={17}/>Reset demo</button>}
      </nav>
      <div className="side-bottom">
        <button className="dataset-switch" onClick={()=>showDialog('dataset')}>
          <span className="side-dataset-label"><Database size={13}/>Active dataset</span>
          <strong>{dataset}<ChevronRight size={15}/></strong><small>Snapshot {now.version}</small>
          <svg aria-hidden="true" viewBox="0 0 140 100" className="contours">{Array.from({length:13},(_,i)=><path key={i} d={`M ${18+i*5} 115 C ${70+i*4} 86, ${1+i*5} 48, ${70+i*5} 9 S ${80+i*5} -9, ${70+i*5} -27`}/>)}</svg>
        </button>
        <div className="research-identity"><span className="avatar">RC</span><div><b>Research coordinator</b><small><i/>Local workspace</small></div></div>
      </div>
    </aside>
    <div className="content-shell">
      <header className="topbar"><div className="breadcrumb"><button className="mobile-menu" aria-label="Open navigation" onClick={()=>setMenu(true)}><Menu size={20}/></button><PanelLeft size={17} className="desktop-crumb"/><a href="/" className="training-return">Clinic dashboard</a><ChevronRight size={13}/><span>Training demo</span><ChevronRight size={13}/><strong>{page}</strong></div>
        <span className="safety"><FlaskConical size={14}/>Synthetic data · Research review only</span></header>
      <main id="workspace-main" tabIndex={-1}>
        <section className="page-heading">
          <div><div className="eyebrow"><span className="accent-rule"/>RESULT RECONCILIATION</div><h1>{page}</h1>
            <div className="data-meta"><button className="dataset-badge" onClick={()=>showDialog('dataset')}><Layers size={13}/>{dataset}</button>
              <span className="date-info"><Clock3 size={14}/>As of {formatTime(now.asOf)}</span></div>
          </div>
          <div className="heading-buttons"><button className="btn" onClick={()=>showDialog('import')}><Upload size={16}/>Import CSV</button>
            {mode === 'demo' && <button className="btn primary" onClick={loadNext}><FileInput size={16}/>{now.version === '01' ? 'Load next file' : 'Reload snapshot 02'}</button>}</div>
        </section>
        {storageError && <p role="status" className="notice error">Browser storage is unavailable. Demo progress lasts for this tab session.</p>}
        {page === 'Review queue' && <QueuePage key={revision} state={state} hasPrevious={hasPrevious} onSelect={setSelected} onDraft={setDraftKeys} onFollowup={()=>navigate('Follow-up')}/>}
        {page === 'Follow-up' && <FollowupPage state={state} onSelect={setSelected} onDraft={setDraftKeys}/>}
        {page === 'File activity' && <ActivityPage state={state} onSelect={setSelected}/>}
        <footer className="main-foot"><span><HeartPulse size={15}/>Hack for Hearts <i/> Perth 2026</span><span>StrepLink research workspace</span></footer>
      </main>
    </div>
    {toast && <div role="status" className="toast"><CircleCheck size={17}/>{toast}<button className="icon-button" onClick={()=>setToast('')} aria-label="Dismiss notification"><X size={16}/></button></div>}
    {modal === 'import' && <ImportDialog previous={imported} onClose={()=>setModal(null)} onImport={(next,repeated)=>{
      setImported(next);setMode('imported');setModal(null);if (!repeated || mode !== 'imported') resetViews()
      setToast(repeated ? 'This file is already current. Review history preserved.' : `Imported snapshot ${next.snapshot.version}.`)
    }}/>}
    {modal === 'reset' && <Dialog title="Reset demo progress?" subtitle="Demo scenario" onClose={()=>setModal(null)}>
      <p className="dialog-intro">Restore the eight original pairs in snapshot 01 and clear the demo’s assignments, notes and simulated requests.</p>
      <div className="dialog-actions"><button className="btn" onClick={()=>setModal(null)}>Cancel</button><button className="btn primary" onClick={()=>{setDemo(blankDemo());setModal(null);resetViews();setToast('Demo restored to snapshot 01.')}}><RotateCcw size={15}/>Reset demo</button></div>
    </Dialog>}
    {modal === 'dataset' && <Dialog title="Select a dataset" subtitle="Workspace" onClose={()=>setModal(null)}>
      {(['demo','imported'] as const).map(id=><button key={id} className="dataset-choice" onClick={()=>{
        if (id === 'imported' && !imported) {setModal('import');return}
        setMode(id);setModal(null);if (id !== mode) resetViews()
      }}><span className="tile-icon">{id === 'demo' ? <Layers size={20}/> : <FolderOpen size={20}/>}</span><div><strong>{id === 'demo' ? 'Demo scenario' : 'Imported data'}</strong><small>{id === 'demo' ? 'Synthetic fixture · saved on this device' : imported ? 'Synthetic CSV · current tab only' : 'Choose a synthetic CSV file'}</small></div>{id === mode ? <Check size={18}/> : <ChevronRight size={17}/>}</button>)}
    </Dialog>}
    {selected && <CasePanel state={state} caseKey={selected} mode={mode} onChange={change} onClose={()=>setSelected(null)} onDraft={keys=>{setSelected(null);setDraftKeys(keys)}}/>}
    {draftKeys && <DraftDialog state={state} caseKeys={draftKeys} mode={mode} onChange={change} onClose={()=>setDraftKeys(null)}/>}
  </div>
}
