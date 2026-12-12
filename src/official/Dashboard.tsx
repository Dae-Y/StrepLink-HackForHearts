import { useEffect, useMemo, useRef, useState } from 'react'
import { Activity, ArrowUpRight, BookOpen, CalendarDays, ClipboardList, Database, FileText, GitCompareArrows, HeartPulse, LayoutDashboard, Link2, ScanSearch, ShieldCheck, TrendingUp, TriangleAlert } from 'lucide-react'
import { decodeDataset, type Dataset } from './model'
import { areaLabel, dateLabel, dateRangeLabel, fullScope, inScope, sitesForScope, type Scope, type PositivityMode } from './scope'
import Filters, { researchNotice } from './Filters'
import Overview from './Overview'
import Impact from './Impact'
import Reliability from './Reliability'
import Forecast from './Forecast'
import Story from './Story'
import { forecast } from './forecastRelease'
import { monthLabel } from './forecastModel'
import Evidence from './Evidence'
import FollowUp from './FollowUp'
import { reconcile } from './evidence'
import { numberText } from './metrics'
import Surveillance from './Surveillance'
import GapEvidence from './GapEvidence'
import Reports from './Reports'
import { surveillanceSnapshot } from './surveillanceRecords'
import { initialSurveillanceScope, rememberScope } from './surveillanceScope'
import './official.css'
import './surveillance.css'

type Page = 'Surveillance' | 'Forecast' | 'Story' | 'Overview' | 'Data quality' | 'Impact' | 'Follow-up' | 'Reports'
const nav = [
  { name: 'Surveillance', icon: Activity }, { name: 'Forecast', icon: TrendingUp }, { name: 'Review', icon: ScanSearch },
  { name: 'Follow-up', icon: ClipboardList }, { name: 'Reports', icon: FileText },
] as const
const reviews = [
  { name: 'Overview', icon: LayoutDashboard }, { name: 'Data quality', icon: ShieldCheck },
  { name: 'Impact', icon: GitCompareArrows },
] as const
const forecasts = [
  { name: 'Forecast', label: 'Community forecast', icon: TrendingUp },
  { name: 'Story', label: 'Story & map', icon: BookOpen },
] as const
const titles: Record<Exclude<Page, 'Surveillance'>, string> = {
  Forecast: 'Early-warning forecast', Story: 'Strep A testing and the heart register',
  Overview: 'Clinic overview', 'Data quality': 'Data quality',
  Impact: 'Rollout impact', 'Follow-up': 'Follow-up review', Reports: 'Surveillance report',
}

function Header({ data, page, go }: { data: Dataset; page: Page; go: (page: Page) => void }) {
  const review = reviews.some(item => item.name === page)
  const forecasting = page === 'Forecast' || page === 'Story'
  const tabs = forecasting ? forecasts : reviews
  const active = review ? 'Review' : forecasting ? 'Forecast' : page
  return <>
    <header className="sl-head">
      <a className="sl-logo" href="/" aria-label="StrepLink surveillance" onClick={event => {
        if (!event.ctrlKey && !event.metaKey && !event.shiftKey) { event.preventDefault(); go('Surveillance') }
      }}><span><Link2 size={25}/></span>StrepLink</a>
      <nav aria-label="Analytics navigation">{nav.map(({ name, icon: Icon }) => <button key={name}
        onClick={() => go(name === 'Review' ? 'Overview' : name)}
        aria-current={name === active ? 'page' : undefined}>
        <Icon size={17}/>{name}</button>)}</nav>
      <div className="sl-meta">
        <span>Synthetic data</span>
        <span>{forecasting ? 'Model through ' + monthLabel(forecast.meta.lastComplete) : 'Data through ' + dateLabel(data.end)}</span>
        <a href="/training">Training demo</a>
      </div>
    </header>
    {(review || forecasting) && <nav className="watch-tabs" aria-label={forecasting ? 'Forecast' : 'Review'}>
      {tabs.map(({ name, icon: Icon, ...item }) => <button key={name} aria-current={page === name ? 'page' : undefined}
        onClick={() => go(name)}><Icon size={16}/>{'label' in item ? item.label : name}</button>)}
    </nav>}
  </>
}
export function Workspace({ data, initialPage = 'Surveillance' }: { data: Dataset; initialPage?: Page }) {
  const [page,setPage] = useState<Page>(initialPage)
  const [visitedReports, setVisitedReports] = useState(page === 'Reports')
  const [gapId, setGapId] = useState('')
  const [showGaps, setShowGaps] = useState(false)
  const [interval, setInterval] = useState<'week' | 'month'>('week')
  const [visitedFollowUp,setVisitedFollowUp] = useState(page === 'Follow-up')
  const heading = useRef<HTMLHeadingElement>(null)
  const [scope,setScope] = useState(() => initialSurveillanceScope(data))
  // An applied community can seed Forecast. A model selection never edits a report's scope.
  const sameRelease = data.matchesReferenceInputs === true
  const [forecastId, setForecastId] = useState(sameRelease ? scope.site : '')
  function updateScope(next: Scope) {
    const areaChanged = next.site !== scope.site || next.region !== scope.region || next.jurisdiction !== scope.jurisdiction
    if (areaChanged && sameRelease) setForecastId(next.site)
    if (areaChanged || next.method !== scope.method || next.from !== scope.from || next.to !== scope.to) {
      setGapId('')
      setScope(next)
      rememberScope(data, next)
    }
  }
  const [bin,setBin] = useState<'week'|'month'>('month')
  const [byMethod,setByMethod] = useState(false)
  const [mode,setMode] = useState<PositivityMode>('all')
  const [inspect,setInspect] = useState(false)
  const [weekCheck,setWeekCheck] = useState<{scope:Scope;rule:string}|null>(null)
  const tests = useMemo(()=>inScope(data,scope),[data,scope])
  const sites = sitesForScope(data.sites,scope)
  const quality = useMemo(()=>reconcile(tests),[tests])
  const snapshot = useMemo(() => surveillanceSnapshot(data, scope, tests, quality), [data, scope, tests, quality])
  const community = scope.site ? sites[0] : null
  const region = scope.region ? sites[0] : community
  const area = areaLabel(data.sites, scope)
  const areaDetail = community && region ? `${region.regionName} (${region.regionId})` : region ? `${sites.length} trial ${sites.length === 1 ? 'community' : 'communities'}` : ''
  const overview = page === 'Overview'
  const surveillance = page === 'Surveillance'
  const forecasting = page === 'Forecast' || page === 'Story'
  const descriptions: Partial<Record<Page, string>> = {
    Forecast: 'Monthly first-positive tests across ' + forecast.communities.length + ' trial communities · Both test methods',
    Story: 'National trial and register summaries · Synthetic data from the full release',
    Impact: 'December 2024 rollout cohort and comparison clinics',
    'Follow-up': 'Which follow-up records need a status check before handover?',
  }
  const canClear = Boolean(scope.jurisdiction || scope.region || scope.site || scope.method !== 'all' || scope.from !== data.start || scope.to !== data.end || (overview && (bin !== 'month' || mode !== 'all' || byMethod)))
  function clearFilters() {
    updateScope(fullScope(data))
    if (overview) { setBin('month'); setMode('all'); setByMethod(false) }
  }
  function checkWeek(site:string,from:string,to:string,rule:string) {
    const region = data.sites.find(s=>s.id === site)?.regionId ?? scope.region
    setWeekCheck({scope:{...scope,region,site,from,to},rule})
    setInspect(true)
  }
  function go(next:Page) {
    if (next === 'Follow-up') setVisitedFollowUp(true)
    if (next === 'Reports') setVisitedReports(true)
    setPage(next)
    window.scrollTo(0,0)
    if (next !== page) requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
  }
  return <div className={overview ? 'official of-overview-page' : surveillance ? 'official sl-surv' : forecasting ? 'official of-forecast-page' : page === 'Follow-up' || page === 'Reports' ? 'official fu-page' : 'official'}>
    <a className="skip-link" href="#official-main">Skip to dashboard</a>
    <Header data={data} page={page} go={go}/>
    <main id="official-main" className={surveillance ? 'sl-page' : undefined} tabIndex={-1}>
      {!surveillance && <section className="of-title">
        <div><div className="of-kicker"><span/>STREP A TESTING PROGRAM</div>
          <h1 ref={heading} tabIndex={-1}>{titles[page]}</h1>
          {overview ? <div className="of-scope-line">
            <span><strong>{area}</strong>{areaDetail && ' · ' + areaDetail}</span>
            <span><CalendarDays size={14}/>{dateRangeLabel(scope.from, scope.to)}</span>
          </div> : <p>{descriptions[page] ?? `${sites.length} trial ${sites.length===1?'community':'communities'} · ${dateRangeLabel(scope.from, scope.to)}`}</p>}</div>
        {(overview || page === 'Data quality') && <button className="of-primary" aria-haspopup="dialog" onClick={()=>setInspect(true)}><ScanSearch size={17}/>Check the numbers</button>}
      </section>}
      {!surveillance && !forecasting && page !== 'Impact' && <Filters data={data} scope={scope} update={updateScope} bin={bin} onBin={setBin} showBin={overview} canClear={canClear} onClear={clearFilters}/>}
      {surveillance && <Surveillance data={data} heading={heading} area={area} update={updateScope}
        snapshot={snapshot} scope={scope} tests={tests} interval={interval} setInterval={setInterval}
        onGaps={() => setShowGaps(true)} onEvidence={() => setInspect(true)} onQuality={() => go('Data quality')}
        onOverview={() => go('Overview')} onFollowUp={() => go('Follow-up')} onImpact={() => go('Impact')} onReport={() => go('Reports')}/>}
      {visitedReports && <div hidden={page !== 'Reports'}>
        <Reports key={JSON.stringify([data.fingerprint, scope])} source={data.fingerprint} snapshot={snapshot} scope={scope}
          gapId={gapId} removeGap={() => setGapId('')} onGaps={() => setShowGaps(true)} onFollowUp={() => go('Follow-up')}/>
      </div>}
      {showGaps && <GapEvidence data={data} snapshot={snapshot} selected={surveillance ? '' : gapId} onClose={() => setShowGaps(false)}
        onInspect={() => { setShowGaps(false); go('Data quality') }}
        onReport={id => { setGapId(id); setShowGaps(false); go('Reports') }}/>}
      {overview && <Overview data={data} tests={tests} scope={scope} bin={bin} mode={mode} byMethod={byMethod} onByMethod={setByMethod} onFollowUp={() => go('Follow-up')}/>}
      {visitedFollowUp && <div hidden={page !== 'Follow-up'}>
        <FollowUp data={data} tests={tests} scope={scope} quality={quality} onQuality={() => go('Data quality')}/>
      </div>}
      {page === 'Impact' && <Impact data={data}/>}
      {forecasting && !sameRelease && <p className="of-release-warning" role="status">
        Forecast and Story use the bundled synthetic release. The current Surveillance extract could not be matched to that release.
      </p>}
      {page === 'Forecast' && <Forecast id={forecastId} onSelect={setForecastId}/>}
      {page === 'Story' && <Story onOpenForecast={id => { setForecastId(id); go('Forecast') }}
        onOpenForecastPage={() => go('Forecast')}/>}
      {page === 'Data quality' && <>
        <section className="of-quality-summary"><div><h2>PoCT and culture reconciliation</h2>
          <p>{numberText(quality.comparable)} comparable pairs · {numberText(quality.discordant)} discordant · {numberText(quality.total-quality.finalValid)} unresolved final PoCT</p></div>
          <button className="of-neutral" onClick={()=>setInspect(true)}><ScanSearch size={16}/>Inspect evidence</button>
        </section>
        <Reliability data={data} tests={tests} scope={scope} onInspect={checkWeek}/>
      </>}
      {inspect && <Evidence data={data} scope={weekCheck?.scope ?? scope} mode={mode} onMode={setMode}
        tests={weekCheck ? data.tests.filter(t=>t.site === weekCheck.scope.site && t.date <= scope.to && t.visitDate >= weekCheck.scope.from && t.visitDate <= weekCheck.scope.to && (scope.method === 'all' || t.method === scope.method)) : tests}
        rule={weekCheck?.rule} onClose={()=>{setInspect(false);setWeekCheck(null)}}/>}
      <footer className="of-footer"><span>{researchNotice}</span><span><HeartPulse size={16}/>Hack for Hearts · Perth</span><span>Hack for Hearts synthetic dataset, Interfuze · <a href="https://creativecommons.org/licenses/by-nc/4.0/" rel="noreferrer" target="_blank">CC BY-NC 4.0</a></span></footer>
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
