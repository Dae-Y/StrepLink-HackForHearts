import { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans/wght.css'
import './style.css'

const training = window.location.pathname.replace(/\/$/,'') === '/training'
const Entry = training ? lazy(()=>import('./App')) : lazy(()=>import('./official/Dashboard'))
document.title = training ? 'StrepLink · Training demo' : 'StrepLink · Clinic analytics'
createRoot(document.getElementById('root')!).render(<Suspense fallback={<p role="status">Opening StrepLink…</p>}><Entry/></Suspense>)
