import { describe, expect, it, vi } from 'vitest'
import { approveText, canCopy, copyApprovedSelection, fraction, reconcile, type EvidenceContext } from './evidence'
import type { Test } from './model'

const base:Test = {
  date:'2025-01-01',visitDate:'2025-01-01',site:'C001',method:'PoCT',first:'positive',repeat:null,
  culture:'positive',sent:true,hours:1,treatment:'yes',days:0,deviation:false,runs:1,invalid:0,indeterminate:0,aborted:0,links:0,
  referral:'unknown',completion:'unknown',hasOutcomeComment:false,
}
describe('aggregate evidence',()=>{
  it('separates repeat recovery, absent cultures, discordance and excluded laboratory tests',()=>{
    const c=reconcile([
      base,{...base,culture:'negative'},{...base,first:'indeterminate', repeat:'negative',culture:'negative'},
      {...base,first:'aborted',repeat:'invalid'}, {...base,culture:null,sent:false},
      {...base,culture:null},{...base,method:'Laboratory culture',culture:null},
    ])
    expect(c).toMatchObject({total:6,labExcluded:1,firstValid:4,finalValid:5,recovered:1,stillUnresolved:1,
      sent:5,notSent:1,absent:1,comparable:3,agree:2,discordant:1})
    expect(fraction(c,'all')).toEqual([4,6])
    expect(fraction(c,'valid')).toEqual([4,4])
    expect(fraction(c,'final')).toEqual([4,5])
  })
  it('holds inconsistent send flags apart from the comparable and not-sent counts',()=>{
    const c=reconcile([{...base,sent:false,culture:'positive'}])
    expect(c).toMatchObject({inconsistent:1,comparable:0,notSent:0})
  })
  it('retains empty denominators on laboratory-only selections',()=>{
    const c=reconcile([{...base,method:'Laboratory culture'}])
    expect(c.total).toBe(0)
    expect(fraction(c,'final')).toEqual([0,0])
  })
})
describe('aggregate approval',()=>{
  const context:EvidenceContext = {data:'source-1',scope:{site:'',region:'',from:base.date,to:base.date,method:'all'},rule:'Comparison',mode:'all'}
  const text='Verify the aggregate comparison.'
  const approved=approveText(context,text,'2026-12-12T02:00:00Z')
  it('prevents native clipboard actions from exporting an unapproved or stale coordinator draft', () => {
    const event = { preventDefault: vi.fn(), clipboardData: { setData: vi.fn() } }
    expect(copyApprovedSelection(event, null, context, text)).toBe(false)
    expect(copyApprovedSelection(event, approved, context, 'Changed.')).toBe(false)
    expect(copyApprovedSelection(event, approved, { ...context, mode: 'final' }, text)).toBe(false)
    expect(event.preventDefault).toHaveBeenCalledTimes(3)
    expect(event.clipboardData.setData).not.toHaveBeenCalled()
    expect(copyApprovedSelection(event, approved, context, text)).toBe(true)
    expect(event.preventDefault).toHaveBeenCalledTimes(4)
    expect(event.clipboardData.setData).toHaveBeenCalledExactlyOnceWith('text/plain', text)
  })
  it('requires an explicit approval for the precise aggregate message',()=>{
    expect(canCopy(null,context,text)).toBe(false)
    expect(canCopy(approved,context,text)).toBe(true)
    expect(canCopy(approved,context,'Changed.')).toBe(false)
    expect(()=>approveText(context,'  ','2026-12-12T02:00:00Z')).toThrow()
  })
  it('invalidates approval on a new source, rule, positivity definition or filter',()=>{
    const changes:EvidenceContext[]=[
      {...context,data:'source-2'},{...context,rule:'New rule'},{...context,mode:'final'},
      ...Object.entries({from:'2024-01-01',to:'2025-02-01',region:'R02',site:'C003',method:'PoCT'}).map(([key,value])=>
        ({...context,scope:{...context.scope,[key]:value}})),
    ]
    for(const change of changes)expect(canCopy(approved,change,text)).toBe(false)
  })
})
