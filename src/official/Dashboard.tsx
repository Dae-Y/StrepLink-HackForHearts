import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, CalendarDays, ClipboardList, Database, FlaskConical, GitCompareArrows, HeartPulse, LayoutDashboard, Link2, ScanSearch, ShieldCheck, TriangleAlert } from 'lucide-react'
import { decodeDataset, type Dataset } from './model'
import { dateLabel, dateRangeLabel, fullScope, inScope, sitesForScope, type Scope, type PositivityMode } from './scope'
import Filters, { researchNotice } from './Filters'
import Overview from './Overview'
import Impact from './Impact'
import Reliability from './Reliability'
import Evidence from './Evidence'
import FollowUp from './FollowUp'
import { reconcile } from './evidence'
import { numberText } from './metrics'
import './official.css'

type Page = 'Overview' | 'Impact' | 'Data quality' | 'Follow-up'
const nav = [{name:'Overview',icon:LayoutDashboard},{name:'Impact',icon:GitCompareArrows},{name:'Data quality',icon:ShieldCheck},{name:'Follow-up',icon:ClipboardList}] as const

function Header({data,page,go}:{data:Dataset|null;page:Page;go:(v:Page)=>void}) {
  return <header className="of-header">
    <a className="of-logo" href="/" aria-label="StrepLink overview"><span><Link2 size={25}/></span>StrepLink</a>
    <nav aria-label="Analytics navigation">{nav.map(({name,icon:Icon})=><button key={name} onClick={()=>go(name)} aria-current={page===name?'page':undefined}>
      <Icon size={16}/>{name}</button>)}</nav>
    <div className="of-header-right">
      {data && <span className="of-coverage"><CalendarDays size={14}/>{page === 'Overview' ? 'Data through ' + dateLabel(data.end) : dateRangeLabel(data.start, data.end)}</span>}
      <span className="of-safety"><FlaskConical size={13}/>{page === 'Overview' ? 'Synthetic data' : researchNotice}</span>
      <a href="/training" className="of-training">Training demo <ArrowUpRight size={13}/></a>
    </div>
  </header>
}
function Workspace({data}:{data:Dataset}) {
  const [page,setPage] = useState<Page>('Overview')
  const [visitedFollowUp,setVisitedFollowUp] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const [scope,setScope] = useState(()=>fullScope(data))
  const [bin,setBin] = useState<'week'|'month'>('month')
  const [byMethod,setByMethod] = useState(false)
  const [mode,setMode] = useState<PositivityMode>('all')
  const [inspect,setInspect] = useState(false)
  const [weekCheck,setWeekCheck] = useState<{scope:Scope;rule:string}|null>(null)
  const tests = useMemo(()=>inScope(data,scope),[data,scope])
  const sites = sitesForScope(data.sites,scope)
  const quality = useMemo(()=>reconcile(tests),[tests])
  const community = scope.site ? sites[0] : null
  const region = scope.region ? sites[0] : community
  const area = community ? `${community.name} (${community.id})` : region ? `${region.regionName} (${region.regionId})` : `All ${sites.length} trial communities`
  const areaDetail = community && region ? `${region.regionName} (${region.regionId})` : region ? `${sites.length} trial ${sites.length === 1 ? 'community' : 'communities'}` : ''
  const overview = page === 'Overview'
  const canClear = Boolean(scope.region || scope.site || scope.method !== 'all' || scope.from !== data.start || scope.to !== data.end || (overview && (bin !== 'month' || mode !== 'all' || byMethod)))
  function clearFilters() {
    setScope(fullScope(data))
    if (overview) { setBin('month'); setMode('all'); setByMethod(false) }
  }
  function checkWeek(site:string,from:string,to:string,rule:string) {
    const region = data.sites.find(s=>s.id === site)?.regionId ?? scope.region
    setWeekCheck({scope:{...scope,region,site,from,to},rule})
    setInspect(true)
  }
  function go(next:Page) {
    if (next === 'Follow-up') setVisitedFollowUp(true)
    setPage(next)
    window.scrollTo(0,0)
    if (next !== page) requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
  }
  return <div className={overview ? 'official of-overview-page' : page === 'Follow-up' ? 'official fu-page' : 'official'}>
    <a className="skip-link" href="#official-main">Skip to dashboard</a>
    <Header data={data} page={page} go={go}/>
    <main id="official-main" tabIndex={-1}>
      <section className="of-title">
        <div><div className="of-kicker"><span/>STREP A TESTING PROGRAM</div>
          <h1 ref={heading} tabIndex={-1}>{overview ? 'Clinic overview' : page === 'Impact' ? 'Rollout impact' : page === 'Follow-up' ? 'Follow-up review' : 'Data quality'}</h1>
          {overview ? <div className="of-scope-line">
            <span><strong>{area}</strong>{areaDetail && ' · ' + areaDetail}</span>
            <span><CalendarDays size={14}/>{dateRangeLabel(scope.from, scope.to)}</span>
            <span className="of-compact-through">Data through {dateLabel(data.end)}</span>
          </div> : <p>{page === 'Impact' ? 'December 2024 rollout cohort and comparison clinics' : page === 'Follow-up' ? 'Which follow-up records need a status check before handover?' : `${sites.length} trial ${sites.length===1?'community':'communities'} · ${dateRangeLabel(scope.from, scope.to)}`}</p>}</div>
        {(overview || page === 'Data quality') && <button className="of-primary" aria-haspopup="dialog" onClick={()=>setInspect(true)}><ScanSearch size={17}/>Check the numbers</button>}
      </section>
      {page !== 'Impact' && <Filters data={data} scope={scope} update={setScope} bin={bin} onBin={setBin} showBin={overview} canClear={canClear} onClear={clearFilters}/>}
      {overview && <Overview data={data} tests={tests} scope={scope} bin={bin} mode={mode} byMethod={byMethod} onByMethod={setByMethod} onFollowUp={() => go('Follow-up')}/>}
      {visitedFollowUp && <div hidden={page !== 'Follow-up'}>
        <FollowUp data={data} tests={tests} scope={scope} quality={quality} onQuality={() => go('Data quality')}/>
      </div>}
      {page === 'Impact' && <Impact data={data}/>}
      {page === 'Data quality' && <>
        <section className="of-quality-summary"><div><h2>PoCT and culture reconciliation</h2>
          <p>{numberText(quality.comparable)} comparable pairs · {numberText(quality.discordant)} discordant · {numberText(quality.total-quality.finalValid)} unresolved final PoCT</p></div>
          <button className="of-neutral" onClick={()=>setInspect(true)}><ScanSearch size={16}/>Inspect evidence</button>
        </section>
        <Reliability data={data} tests={tests} scope={scope} onInspect={checkWeek}/>
      </>}
      {inspect && <Evidence data={data} scope={weekCheck?.scope ?? scope} mode={mode} onMode={setMode}
        tests={weekCheck ? data.tests.filter(t=>t.site === weekCheck.scope.site && t.visitDate >= weekCheck.scope.from && t.visitDate <= weekCheck.scope.to && (scope.method === 'all' || t.method === scope.method)) : tests}
        rule={weekCheck?.rule} onClose={()=>{setInspect(false);setWeekCheck(null)}}/>}
      <footer className="of-footer"><span><HeartPulse size={16}/>Hack for Hearts · Perth</span><span>Hack for Hearts synthetic dataset, Interfuze · <a href="https://creativecommons.org/licenses/by-nc/4.0/" rel="noreferrer" target="_blank">CC BY-NC 4.0</a></span></footer>
    </main>
  </div>
}
export default function Dashboard() {
  const [data,setData] = useState<Dataset|null>(null)
  const [error,setError] = useState('')
  useEffect(()=>{
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch(import.meta.env.BASE_URL + 'generated/analytics.json',{signal:controller.signal,cache:'no-cache'})
        if (!response.ok || !response.headers.get('content-type')?.includes('json')) throw new Error('The prepared analytics file is missing.')
        const dataset = decodeDataset(await response.json())
        if (!controller.signal.aborted) setData(dataset)
      } catch (err) {if(!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Unable to open the prepared dataset.')}
    }
    void load()
    return ()=>controller.abort()
  },[])
  if (data) return <Workspace data={data}/>
  return <div className="official"><div className="of-setup"><span className="of-setup-icon">{error ? <TriangleAlert/> : <Database/>}</span>
    <h1>{error ? 'Official dataset unavailable' : 'Opening clinic analytics'}</h1>
    {error && <><p role="alert">{error}</p><p>Place <code>strep-a-synthetic.zip</code> in the repository root or use the official template’s <code>data/</code> directory. Run <code>npm run data:prepare</code>, then reload.</p></>}
    <p>{researchNotice}</p><a href="/training">Open training demo <ArrowUpRight size={13}/></a></div></div>
}
