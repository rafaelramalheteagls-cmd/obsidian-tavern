import {setImmediate} from 'node:timers/promises'
import {afterEach,describe,expect,it,vi} from 'vitest'
import {displayWindow,type Authority,type Results} from '../apps/web/src/display-window.ts'

afterEach(()=>vi.unstubAllGlobals())

function start(){
  let notify!: IntersectionObserverCallback
  vi.stubGlobal('IntersectionObserver',class {
    constructor(callback: IntersectionObserverCallback){notify=callback}
    observe(){}
    disconnect(){}
  })
  vi.stubGlobal('document',{hidden:false})
  vi.stubGlobal('innerHeight',100)
  const requested:string[]=[]
  vi.stubGlobal('fetch',async (_url:string,request:RequestInit)=>{
    requested.push(JSON.parse(String(request.body)).message)
    return Response.json({status:'ok',text:'Transformed'})
  })
  const rows=Array.from({length:13},(_,index)=>({
    dataset:{displayId:`row-${index+1}`},isConnected:true,inView:false,
    getBoundingClientRect(){return this.inView?{top:10,bottom:20}:{top:-20,bottom:-10}}
  }))
  const feed={querySelectorAll:()=>rows,scrollTop:0,getBoundingClientRect:()=>({top:0,bottom:100})}
  const guard={branch:'branch',head:'head',epoch:0}
  const decision:Authority={granted:true,version:'version',expires:Date.now()+60_000,
    scope:{branch:'branch',session:'session',campaign:'campaign',configuration:'config',preset:'preset',
      revision:'revision',profile:'regex-display-auto-v3'}}
  let shown:Results=new Map()
  let peak=0
  const invalidate=vi.fn()
  const scheduler=displayWindow(feed as unknown as HTMLElement,guard,decision,async()=>decision,result=>{
    shown=result
    peak=Math.max(peak,shown.size)
  },invalidate)
  return {
    requested,shown:()=>[...shown.keys()],peak:()=>peak,invalidate,close:scheduler.close,
    async batch(...changes:number[]){
      const entries=changes.map(change=>{
        const row=rows[Math.abs(change)-1]!
        row.inView=change>0
        return {target:row,isIntersecting:row.inView,intersectionRatio:row.inView?1:0}
      })
      notify(entries as unknown as IntersectionObserverEntry[],{} as IntersectionObserver)
      await setImmediate()
    }
  }
}

const firstTwelve=Array.from({length:12},(_,index)=>index+1)

describe('automatic display window',()=>{
  it.each([
    {name:'a previously unselected row stays visible',initial:[...firstTwelve,13],next:[-1]},
    {name:'an enter precedes a leave in one batch',initial:firstTwelve,next:[13,-1]},
    {name:'a leave precedes an enter in one batch',initial:firstTwelve,next:[-1,13]}
  ])('fills a free slot when $name',async({initial,next})=>{
    const window=start()
    try{
      await window.batch(...initial)
      const selected=firstTwelve.map(index=>`row-${index}`)
      expect(window.requested).toEqual(selected)
      expect(window.shown()).toEqual(selected)

      await window.batch(...next)
      expect(window.requested).toEqual([...selected,'row-13'])
      expect(window.shown()).toEqual([...selected.slice(1),'row-13'])
      expect(window.peak()).toBe(12)
      expect(window.invalidate).not.toHaveBeenCalled()
    }finally{
      window.close()
    }
  })
})
