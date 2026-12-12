import { useEffect, useId, useRef, type ReactNode } from 'react'
import { FlaskConical, X } from 'lucide-react'

export function Dialog({ title, subtitle, onClose, children, drawer = false, className = '', notice = 'Synthetic data · Research review only' }: {
  title: string; subtitle?: string; onClose: () => void; children: ReactNode; drawer?: boolean; className?: string; notice?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current!
    const previous = document.activeElement
    dialog.showModal()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      dialog.close()
      document.body.style.overflow = overflow
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])
  return <dialog ref={ref} aria-labelledby={titleId} className={`dialog ${drawer ? 'drawer' : ''} ${className}`}
    onCancel={e => { e.preventDefault(); onClose() }}
    onClick={e => { if (e.target === e.currentTarget) {
      const r = e.currentTarget.getBoundingClientRect()
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose()
    } }}>
    <div className="dialog-head">
      <div>{subtitle && <div className="eyebrow">{subtitle}</div>}<h2 id={titleId}>{title}</h2></div>
      <button className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={19}/></button>
    </div>
    <div className="dialog-body">{children}</div>
    <div className="dialog-foot"><FlaskConical size={14}/>{notice}</div>
  </dialog>
}
