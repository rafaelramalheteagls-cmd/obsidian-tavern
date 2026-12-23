import {expect,it,vi} from 'vitest'
import {project} from '../apps/web/src/semantic/parse.ts'
import {bytes,envelope,receive,type Part} from '../apps/web/src/semantic/model.ts'
import {ProjectionWindow,type Snapshot,type View} from '../apps/web/src/semantic/controller.ts'
import {hostile,snapshot,story} from './semantic-fixtures.ts'

const panel='<div>x</div>'
it('preserves UTF-16 ranges, protected examples, unclosed fences and exact source',()=>{
  const prose='🌙\r\n`<div>example</div>`\n\\<div>x</div>\n```html\r\n'+panel+'\r\n```\r\n'
  const source=prose+story(false)+'\n~~~\n'+panel
  const result=project(source) as Part[]
  expect(result.map(p=>p.kind)).toEqual(['narrative','panel','narrative','panel','narrative'])
  expect(result.map(p=>source.slice(p.start,p.end)).join('')).toBe(source)
  expect(Object.isFrozen(result)).toBe(true)
  for(const p of result)if(p.kind==='panel'){
    expect(Object.isFrozen(p.root.children)).toBe(true)
    expect(Object.isFrozen(p.root.attrs)).toBe(true)
  }
  expect(project('<div>&lt;script&gt; &amp; **x**</div>')).toMatchObject([{root:{children:['<script> & **x**']}}])
})
it.each(hostile.map((s,i)=>[i,s] as const))('denies hostile fixture %i without activating rejected markup',(_,s)=>{
  const result=project(panel+'\n'+s)
  if(typeof result==='string')expect(['markup','style']).toContain(result)
  else{
    expect(result.map(p=>p.kind)).toEqual(['panel','narrative','literal'])
    expect(result[2]).toMatchObject({text:s})
    expect(result[0]).toMatchObject({end:panel.length})
  }
})

const rows=(n:number,m:number)=>'<table><tbody>'+('<tr>'+'<td></td>'.repeat(m)+'</tr>').repeat(n)+'</tbody></table>'
const nested=(n:number)=>'<details><summary>x</summary>'.repeat(n)+'</details>'.repeat(n)
const fixed=bytes(envelope({tag:'div',attrs:{},children:[]},'pt-BR'))
const caps:[string,number,(n:number)=>string][]=[
  ['input',131072,n=>'é'.repeat(65536)+'x'.repeat(n-131072)],
  ['islands',64,n=>(panel+'\n').repeat(n)],
  ['nodes',8192,n=>'<div>'+'<span></span>'.repeat(n-1)+'</div>'],
  ['tokens',16384,n=>'<div>'+'a '.repeat(8191)+'x'.repeat(n-16384)+'</div>'],
  ['depth',32,n=>'<div>'.repeat(n)+'</div>'.repeat(n)],
  ['disclosures',4,n=>nested(n)],
  ['columns',6,n=>rows(1,n)],['rows',20,n=>rows(n,1)],
  ['class length',64,n=>'<div class="'+'x'.repeat(n)+'"></div>'],
  ['classes',8,n=>'<div class="'+'a '.repeat(n)+'"></div>'],
  ['output',524288,n=>'<div>'+'"'.repeat(85000)+'x'.repeat(n-fixed-510000)+'</div>']
]
it('draws passive SVG icons, and refuses every shape that could load, link, run or animate',()=>{
  const icon=(inside:string,attrs='viewBox="0 0 24 24"')=>'<details><summary><span><svg aria-hidden="true" '+attrs+'>'+inside+'</svg></span>Title</summary></details>'
  const drawn=project(icon('<g fill="none"><path d="M3 12h18a15 15 0 0 1 0-18z" stroke="#bca0ed"/><circle cx="12" cy="12" r="9"></circle></g>')) as Part[]
  expect(drawn).toMatchObject([{kind:'panel',root:{children:[{children:[{children:[{tag:'svg',attrs:{viewBox:'0 0 24 24'},
    children:[{tag:'g',children:[{tag:'path'},{tag:'circle'}]}]}]},'Title']}]}}])
  for(const inside of ['<use href="#x"/>','<image href="/pixel"/>','<a href="/x"><path d="M0 0"/></a>','<script>x</script>','<foreignObject><div>x</div></foreignObject>',
    '<animate attributeName="x"/>','<path d="M0 0" onclick="x()"/>','<path d="M0 0" fill="url(#x)"/>','<path d="M0 0" stroke="url(/pixel)"/>','<path d="url(/pixel)"/>',
    '<path d="M0 0" filter="url(#x)"/>','<div>x</div>','text','<title>x</title>'])expect([inside,project(icon(inside))]).toEqual([inside,'markup'])
  expect(project(icon('','xmlns:xlink="x"'))).toBe('markup')
  expect(project('<div><path d="M0 0"/></div>')).toBe('markup')
  expect(project('<div><b/></div>')).toBe('markup')
})
it('renders a tracker reply only from complete, authorized Regex output',()=>scenario((c,w)=>{
  const base={...snapshot('<obs_world>\nDate: Now\n</obs_world>'),omp:true}
  const regex={kind:'regex' as const,text:panel,authorized:true,combined:true,decisionVersion:'v'}
  for(const display of [{kind:'original' as const},{...regex,authorized:false},{...regex,combined:false}])
    expect(c.select(()=>({...base,display}),vi.fn()).status).toBe('denied')
  expect(c.select(()=>({...base,omp:false,display:regex}),vi.fn()).status).toBe('denied')
  // A block no rule recognized must not reach the reader as half a panel.
  const publish=vi.fn()
  c.select(()=>({...base,display:{...regex,text:panel+'\n<obs_letter>'}}),publish)
  expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({result:'markup'}))
  expect(w.postMessage).not.toHaveBeenCalled()
  c.select(()=>({...base,display:regex}),publish)
  expect(w.postMessage).toHaveBeenLastCalledWith(panel)
}))
it.each(caps)('checks %s at limit and plus one',(_,limit,make)=>{
  expect(Array.isArray(project(make(limit)))).toBe(true)
  expect(project(make(limit+1))).toBe('limit')
})
it('keeps consent, display identities and late work separate across 100 revoke cycles',()=>{
  vi.stubGlobal('window',globalThis)
  try{
    const worker={postMessage:vi.fn(),terminate:vi.fn(),onmessage:(_e:{data:unknown})=>{}}
    const controller=new ProjectionWindow(new AbortController().signal,()=>worker as unknown as Worker)
    const original=snapshot('unchanged')
    let state:Snapshot=original
    const publish=vi.fn<(v:View|null)=>void>()
    for(let i=0;i<100;i++){
      state={...original,consentGeneration:i,display:{kind:'regex',text:panel,authorized:true,combined:true,decisionVersion:String(i)}}
      const exit=controller.select(()=>state,publish)
      expect(worker.postMessage).toHaveBeenLastCalledWith(panel)
      const late=worker.onmessage
      worker.onmessage({data:project(panel)})
      expect(publish.mock.calls.at(-1)![0]?.original).toBe(original.source)
      controller.select(()=>state,publish)()
      expect(worker.postMessage).toHaveBeenCalledTimes(i+1)
      exit()
      controller.invalidate()
      const calls=publish.mock.calls.length
      late({data:project(panel)})
      expect(publish).toHaveBeenCalledTimes(calls)
    }
  }finally{vi.unstubAllGlobals()}
})

it('checks cloned data before either sink',()=>{
  for(const root of [{tag:'script',attrs:{},children:[]},{tag:'div',attrs:{onclick:'bad'},children:[]}]){
    expect(()=>receive(panel,[{kind:'panel',start:0,end:panel.length,root}] as Part[])).toThrow()
  }
})

it('keeps all authority local, gates OMP and history, expires, kills and ignores late work',()=>{
  vi.useFakeTimers()
  vi.stubGlobal('window',globalThis)
  try{
    const signal=new AbortController()
    const worker={postMessage:vi.fn(),terminate:vi.fn(),onmessage:(_e:{data:unknown})=>{}}
    const create=vi.fn(()=>worker as unknown as Worker)
    const controller=new ProjectionWindow(signal.signal,create)
    const original=snapshot(panel)
    let state:Snapshot=original
    const publish=vi.fn<(v:View|null)=>void>()
    const select=()=>controller.select(()=>state,publish)
    for(const change of [{omp:true},{history:false},{accepted:false},{validated:false},{selected:false},{html:false},
      {visible:false},{imported:true},{expires:Date.now()},{source:'<obs_bad>\n'+panel},
      {display:{kind:'regex' as const,authorized:true,combined:false,text:panel,decisionVersion:'1'}}]){
      state={...original,...change}
      select()
      expect(publish).toHaveBeenLastCalledWith(null)
    }
    state={...original,source:'```\n'+panel}
    select()()
    expect(create).not.toHaveBeenCalled()
    state=original
    select()
    expect(worker.postMessage.mock.calls).toEqual([[panel]])
    const late=worker.onmessage
    worker.onmessage({data:'ready'})
    vi.advanceTimersByTime(1000)
    expect(worker.terminate).toHaveBeenCalledOnce()
    expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({result:'timeout'}))
    select()
    late({data:project(panel)})
    state={...state,epoch:2}
    worker.onmessage({data:project(panel)})
    expect(publish).toHaveBeenLastCalledWith(null)
    const exit=select()
    worker.onmessage({data:project(panel)})
    const first=publish.mock.calls.at(-1)![0]!
    select()()
    exit()
    expect(worker.postMessage).toHaveBeenCalledTimes(3)
    state={...state,alternative:'other',expires:Date.now()+200}
    select()
    expect(worker.postMessage).toHaveBeenCalledTimes(4)
    worker.onmessage({data:project(panel)})
    expect(first.original).toBe(panel)
    vi.advanceTimersByTime(200)
    expect(publish).toHaveBeenLastCalledWith(null)
    state=original
    select()
    signal.abort()
    worker.onmessage({data:project(panel)})
    expect(publish).toHaveBeenLastCalledWith(null)
  }finally{vi.unstubAllGlobals();vi.useRealTimers()}
})

it('isolates proven losses, protects literal examples and fails closed on ambiguity',()=>{
  const prefix='**intro**\r\n    '+panel+'\n\t'+panel+'\n> '+panel+'\n<texto> hello\n'
  const source=prefix+panel+'\n<div style="color:red">x</div>\n'+panel
  const parts=project(source) as Part[]
  expect(parts.map(p=>p.kind)).toEqual(['narrative','panel','narrative','literal','narrative','panel'])
  expect(parts.map(p=>source.slice(p.start,p.end)).join('')).toBe(source)
  expect(parts[3]).toMatchObject({reason:'style'})
  expect(project('<div onclick="x">\n'+panel)).toBe('markup')
})

it('prioritizes visible work, drains row thirteen and withdraws only expired or stale jobs',()=>{
  vi.useFakeTimers()
  vi.stubGlobal('window',globalThis)
  const doc=Object.assign(new EventTarget(),{hidden:false})
  vi.stubGlobal('document',doc)
  const signal=new AbortController()
  try{
    const worker={postMessage:vi.fn(),terminate:vi.fn(),onmessage:(_e:{data:unknown})=>{}}
    const c=new ProjectionWindow(signal.signal,()=>worker as unknown as Worker)
    const rows=Array.from({length:14},(_,i)=>snapshot('<div>'+i+'</div>'))
    rows[0]={...rows[0]!,expires:Date.now()+5}
    const callbacks=rows.map(()=>vi.fn())
    rows.forEach((_,i)=>c.select(()=>rows[i]!,callbacks[i]!,i===1?'overscan':'visible'))
    rows[3]={...rows[3]!,alternative:'swipe'}
    const late=worker.onmessage
    vi.advanceTimersByTime(5)
    late({data:project(rows[0]!.source)})
    expect(callbacks[0]).toHaveBeenLastCalledWith(null)
    for(const i of [2,4,5,6,7,8,9,10,11,12,13,1]){
      expect(worker.postMessage).toHaveBeenLastCalledWith(rows[i]!.source)
      worker.onmessage({data:project(rows[i]!.source)})
      expect(callbacks[i]).toHaveBeenCalledOnce()
    }
    expect(callbacks[3]).toHaveBeenLastCalledWith(null)
    doc.hidden=true
    doc.dispatchEvent(new Event('visibilitychange'))
    expect(callbacks[13]).toHaveBeenLastCalledWith(null)
    doc.hidden=false
    rows[4]={...rows[4]!,revision:'edited'}
    doc.dispatchEvent(new Event('visibilitychange'))
    expect(worker.postMessage).toHaveBeenLastCalledWith(rows[2]!.source)
    worker.onmessage({data:project(rows[2]!.source)})
    expect(callbacks[4]).toHaveBeenLastCalledWith(null)
    expect(callbacks[2]).toHaveBeenLastCalledWith(expect.objectContaining({original:rows[2]!.source}))
    signal.abort()
    expect(callbacks[2]).toHaveBeenLastCalledWith(null)
  }finally{signal.abort();vi.unstubAllGlobals();vi.useRealTimers()}
})

it('refreshes LRU on hits and never shares identical text across sessions or edits',()=>{
  vi.stubGlobal('window',globalThis)
  const signal=new AbortController()
  try{
    const worker={postMessage:vi.fn(),terminate:vi.fn(),onmessage:(_e:{data:unknown})=>{}}
    const c=new ProjectionWindow(signal.signal,()=>worker as unknown as Worker)
    const base=snapshot(panel)
    function run(i:number,miss:boolean,session='s'){
      worker.postMessage.mockClear()
      c.select(()=>({...base,session,revision:String(i)}),vi.fn())
      expect(worker.postMessage).toHaveBeenCalledTimes(Number(miss))
      if(miss)worker.onmessage({data:project(panel)})
    }
    for(let i=0;i<32;i++)run(i,true)
    run(0,false);run(32,true);run(0,false);run(1,true);run(0,true,'other')
  }finally{signal.abort();vi.unstubAllGlobals()}
})

it('keeps list fences and repeated role-play markers outside the island budget',()=>{
  const source='- ```html\n  '+panel+'\n  ```\n'+'<texto> hi\n'.repeat(12)+panel
  expect(project(source)).toMatchObject([{kind:'narrative'},{kind:'panel',start:source.lastIndexOf(panel)}])
})

it('admits visible rows over retained overscan at capacity',()=>{
  vi.stubGlobal('window',globalThis)
  const signal=new AbortController()
  try{
    const c=new ProjectionWindow(signal.signal)
    const row=snapshot('prose')
    const offscreen=vi.fn(),visible=vi.fn()
    for(let i=0;i<64;i++)c.select(()=>row,offscreen,'overscan')
    c.select(()=>row,visible)
    expect(offscreen).toHaveBeenLastCalledWith(null)
    expect(visible).toHaveBeenCalledWith(expect.objectContaining({original:'prose'}))
  }finally{signal.abort();vi.unstubAllGlobals()}
})

function scenario(run:(c:ProjectionWindow,worker:ReturnType<typeof fakeWorker>,signal:AbortController)=>void){
  vi.useFakeTimers()
  vi.stubGlobal('window',globalThis)
  const signal=new AbortController(),worker=fakeWorker()
  try{run(new ProjectionWindow(signal.signal,()=>worker as unknown as Worker),worker,signal)}
  finally{signal.abort();vi.unstubAllGlobals();vi.useRealTimers()}
}
function fakeWorker(){
  return {postMessage:vi.fn(),terminate:vi.fn(),onmessage:(_e:{data:unknown})=>{}}
}

it('bounds both texts and metadata before retaining work or serializing caller data',()=>scenario((c,w)=>{
  const huge='x'.repeat(2_000_000)
  const display={kind:'regex' as const,text:panel,authorized:true,combined:true,decisionVersion:'v'}
  const base={...snapshot(panel),display,toJSON:vi.fn()}
  for(const change of [{source:huge},{source:'🌙'.repeat(33000)},{display:{...display,text:huge}},
    {display:{...display,decisionVersion:huge}},{preferences:huge},{path:'é'.repeat(2049)}]){
    const publish=vi.fn()
    expect(c.select(()=>({...base,...change}),publish).status).toBe('limit')
    expect(publish).toHaveBeenCalledWith(null)
  }
  expect(c['jobs'].size+c['pending'].length+c['size']+vi.getTimerCount()).toBe(0)
  expect(w.postMessage).not.toHaveBeenCalled()
  c.select(()=>base,vi.fn())
  expect(base.toJSON).not.toHaveBeenCalled()
  expect(c['active']!.key.fields).not.toContain(panel)
  expect(c['active']!.key).not.toHaveProperty('toJSON')
}))

it('charges both texts to the LRU budget and caps live subscriptions',()=>scenario(c=>{
  const source='x'.repeat(131072),text='y'.repeat(131072)
  const base=snapshot(source)
  for(let i=0;i<64;i++){
    c.select(()=>({...base,revision:String(i),display:{kind:'regex',text,authorized:true,combined:true,decisionVersion:'v'}}),vi.fn())
    expect(c['size']).toBeLessThanOrEqual(4194304)
  }
  expect(c['cache'].size).toBeGreaterThan(0)
  expect(c['cache'].size).toBeLessThan(16)
  expect(c['jobs'].size).toBe(64)
}))

it('returns explicit retry at capacity in both lanes and admits after release',()=>scenario((c,w)=>{
  const base=snapshot(panel)
  const exits=Array.from({length:64},(_,i)=>c.select(()=>({...base,revision:String(i)}),vi.fn()))
  const publish=vi.fn()
  for(const lane of ['visible','overscan'] as const){
    expect(c.select(()=>base,publish,lane).status).toBe('retry')
    expect(publish).toHaveBeenLastCalledWith(null)
  }
  expect(c['pending']).toHaveLength(63)
  exits[0]!()
  expect(w.terminate).toHaveBeenCalledOnce()
  expect(c.select(()=>base,publish).status).toBe('admitted')
  expect(c['jobs'].size).toBe(64)
}))

it('commits displacement before reentrant selection, cancellation and synchronous abort',()=>scenario((c,w,signal)=>{
  const base=snapshot(panel),publish=vi.fn()
  const observations:unknown[]=[]
  let release:()=>void=()=>{}
  c.select(()=>base,view=>{
    if(view)return
    observations.push(c.select(()=>base,vi.fn()).status)
    release()
    observations.push(c.select(()=>base,vi.fn()).status)
    signal.abort()
    observations.push(publish.mock.calls.length)
  },'overscan')
  const late=w.onmessage
  for(let i=0;i<63;i++)release=c.select(()=>({...base,revision:String(i)}),vi.fn())
  expect(c.select(()=>base,publish).status).toBe('denied')
  late({data:project(panel)})
  expect(observations).toEqual(['retry','admitted',1])
  expect(publish).toHaveBeenCalledExactlyOnceWith(null)
  expect(c['jobs'].size+c['pending'].length+c['size']).toBe(0)
}))

it('drains synchronous reentrant results without recursive publication',()=>scenario(c=>{
  let depth=0,peak=0,count=0
  const base=snapshot('text')
  function next(view:View|null){
    if(!view)return
    peak=Math.max(peak,++depth)
    if(++count<64)c.select(()=>base,next)
    depth--
  }
  c.select(()=>base,next)
  expect([count,peak]).toEqual([64,1])
}))

it('withdraws shared authority before callbacks and misses on identical reauthorization',()=>scenario((c,w)=>{
  const base=snapshot(panel),other=vi.fn()
  let state=base
  let retained=-1
  const exit=c.select(()=>state,view=>{
    if(!view)retained=c['size']
  })
  w.onmessage({data:project(panel)})
  c.select(()=>Object.fromEntries(Object.entries(base).reverse()) as Snapshot,other)
  expect(w.postMessage).toHaveBeenCalledOnce()
  state={...base,html:false}
  exit()
  expect(retained).toBe(0)
  expect(other).toHaveBeenLastCalledWith(null)
  expect(c['cache'].size).toBe(0)
  state=base
  c.select(()=>state,other)
  expect(w.postMessage).toHaveBeenCalledTimes(2)
  w.onmessage({data:project(panel)})
  c.select(()=>({...base,consentGeneration:2}),other)
  expect(w.postMessage).toHaveBeenCalledTimes(3)
}))

it('sweeps expired authority before admission even when timers are delayed',()=>scenario((c,w)=>{
  const base=snapshot(panel),publish=vi.fn()
  c.select(()=>base,publish)
  w.onmessage({data:project(panel)})
  vi.setSystemTime(base.expires+1)
  c.select(()=>snapshot(panel),vi.fn())
  expect(publish).toHaveBeenLastCalledWith(null)
  expect(c['size']).toBe(0)
  expect(w.postMessage).toHaveBeenCalledTimes(2)
}))

it('compares regex originals, decisions and projected text exactly at commit',()=>scenario((c,w)=>{
  const display={kind:'regex' as const,text:panel,authorized:true,combined:true,decisionVersion:'a'}
  const base={...snapshot('before'),display}
  for(const change of [{source:'after'},{display:{...display,decisionVersion:'b'}},{display:{...display,text:'edited'}},
    {session:'other'},{audience:'new'},{alternative:'swipe'},{accepted:false},{omp:true}]){
    const publish=vi.fn()
    let state=base
    c.select(()=>state,publish)
    state={...base,...change}
    w.onmessage({data:project(panel)})
    expect(publish).toHaveBeenCalledExactlyOnceWith(null)
    expect(c['cache'].size).toBe(0)
  }
}))

it('keeps only independently paired RP lines literal beside Markdown and rejected markup',()=>{
  const prose='**intro**\r\n<system>🌙</system>\n<ooc>(aside)</ooc>\n<char>x</char>\n<narration>y</narration>\n'
  const source=prose+panel+'\n<div CLASS="a" class="b">bad</div>\n'+panel
  const parts=project(source) as Part[]
  expect(parts.map(p=>p.kind)).toEqual(['narrative','panel','narrative','literal','narrative','panel'])
  expect(parts[0]).toMatchObject({text:prose})
  expect(parts.map(p=>source.slice(p.start,p.end)).join('')).toBe(source)
  for(const marker of ['<system>x</ooc>','<char onclick="x">a</char>','<system>\n'+panel+'\n</system>',
    '<ooc><script>x</script></ooc>','<div class="a" CLASS="b">x</div>']){
    expect(project(marker)).toBe('markup')
  }
})

it('isolates throwing callbacks and finishes shared withdrawal before publishing a replacement',()=>scenario((c,_w,signal)=>{
  const base=snapshot('first'),events:string[]=[]
  const record=(v:View|null)=>events.push(v?.original??'clear')
  const exit=c.select(()=>base,v=>{
    if(!v)c.select(()=>snapshot('replacement'),record)
    throw new Error('synthetic')
  })
  c.select(()=>base,record)
  exit()
  expect(events).toEqual(['first','clear','replacement'])
  c.select(()=>base,()=>{throw new Error('synthetic')})
  const last=vi.fn()
  c.select(()=>snapshot('last'),last)
  signal.abort()
  expect(last).toHaveBeenLastCalledWith(null)
  const read=vi.fn(()=>base)
  expect(c.select(read,last).status).toBe('denied')
  expect(read).not.toHaveBeenCalled()
}))

it('does not post source after a worker factory synchronously revokes authority',()=>scenario((_c,w,signal)=>{
  const c=new ProjectionWindow(signal.signal,()=>{
    signal.abort()
    return w as unknown as Worker
  })
  expect(c.select(()=>snapshot(panel),vi.fn()).status).toBe('denied')
  expect(w.postMessage).not.toHaveBeenCalled()
  expect(w.terminate).toHaveBeenCalledOnce()
}))

it('counts the processing limit from the moment the worker is ready, and still bounds its start',()=>scenario((c,w)=>{
  const publish=vi.fn()
  const base=snapshot(panel),select=(revision:string)=>c.select(()=>({...base,revision}),publish)
  select('slow')
  vi.advanceTimersByTime(3000)
  expect(publish).not.toHaveBeenCalled()
  w.onmessage({data:'ready'})
  vi.advanceTimersByTime(999)
  w.onmessage({data:project(panel)})
  expect(publish.mock.calls).toEqual([[expect.objectContaining({result:project(panel)})]])
  // The same worker is ready already, so the next one has the processing limit only.
  select('stuck')
  vi.advanceTimersByTime(1000)
  expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({result:'timeout'}))
  // Its replacement starts from zero, and may never start.
  select('dead')
  vi.advanceTimersByTime(9999)
  expect(publish).toHaveBeenCalledTimes(2)
  vi.advanceTimersByTime(1)
  expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({result:'unavailable'}))
  expect(w.terminate).toHaveBeenCalledTimes(2)
}))

it('binds CSS consent to the exact authority and ignores late work on revocation or timeout',()=>scenario((c,w)=>{
  const base=snapshot('<div style="color:red">x</div>')
  const cssGrant=c.grantCss(base)!
  for(const change of [{session:'t'},{branch:'x'},{head:'g'},{epoch:3},{audience:'other'},{alternative:'b'},
    {revision:'r2'},{policy:'v2'},{source:panel},{consentGeneration:2},{cssGrant:{}}]){
    const state={...base,cssGrant,...change}
    const exit=c.select(()=>state,vi.fn())
    expect(w.postMessage).toHaveBeenLastCalledWith(state.source)
    exit()
  }
  expect(c.grantCss({...base,omp:true})).toBeUndefined()
  const publish=vi.fn()
  let state:Snapshot={...base,cssGrant}
  c.select(()=>state,publish)
  expect(w.postMessage).toHaveBeenLastCalledWith({source:base.source})
  const late=w.onmessage
  state=base
  late({data:project(panel)})
  expect(publish).toHaveBeenLastCalledWith(null)
  state={...base,cssGrant}
  c.select(()=>state,publish)
  const timeout=w.onmessage
  timeout({data:'ready'})
  vi.advanceTimersByTime(1001)
  timeout({data:'style'})
  expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({result:'timeout'}))
}))

it('invalidates CSS grants synchronously across subsequent selections',()=>scenario((c,w)=>{
  const base=snapshot(panel)
  const state={...base,cssGrant:c.grantCss(base)!}
  const publish=vi.fn()
  c.select(()=>state,publish)
  w.onmessage({data:project(panel)})
  c.invalidate()
  expect(publish).toHaveBeenLastCalledWith(null)
  c.select(()=>state,publish)
  expect(w.postMessage).toHaveBeenLastCalledWith(panel)
}))

it('allows temporary remount but permanently revokes mounted, cached and pending CSS',()=>scenario((c,w)=>{
  const base=snapshot(panel),cssGrant=c.grantCss(base)!
  const state={...base,cssGrant},publish=vi.fn()
  c.select(()=>state,publish)()
  c.select(()=>state,publish)
  expect(w.postMessage).toHaveBeenLastCalledWith({source:panel})
  w.onmessage({data:project(panel)})
  const sibling=vi.fn()
  c.select(()=>state,sibling)
  expect(sibling).toHaveBeenCalledOnce()
  c.revokeCss(cssGrant)
  expect(publish).toHaveBeenLastCalledWith(null)
  expect(sibling).toHaveBeenLastCalledWith(null)
  c.select(()=>state,publish)()
  expect(w.postMessage).toHaveBeenLastCalledWith(panel)
  const fresh=c.grantCss(base)!
  c.select(()=>({...base,cssGrant:fresh}),publish)
  expect(w.postMessage).toHaveBeenLastCalledWith({source:panel})
  const late=w.onmessage
  c.revokeCss(fresh)
  publish.mockClear()
  late({data:project(panel)})
  expect(publish).not.toHaveBeenCalled()
  c.select(()=>state,publish)
  expect(w.postMessage).toHaveBeenLastCalledWith(panel)
}))

it('batches same-turn replacements without delaying withdrawal or changing cache charges',()=>scenario((c,w)=>{
  const state=snapshot(panel),publish=vi.fn()
  c.batch(()=>{
    for(let i=0;i<8;i++){
      c.select(()=>({...state,revision:String(i)}),publish)()
      expect(publish).toHaveBeenLastCalledWith(null)
    }
    c.batch(()=>c.select(()=>state,publish))
    expect(w.postMessage).not.toHaveBeenCalled()
  })
  expect(w.postMessage).toHaveBeenCalledOnce()
  w.onmessage({data:project(panel)})
  const size=c['size']
  expect(size).toBeGreaterThan(0)
  const hit=vi.fn()
  c.select(()=>state,hit)
  expect(hit.mock.calls[0]![0].result).toBe(publish.mock.lastCall![0].result)
  expect(c['size']).toBe(size)
  expect(w.postMessage).toHaveBeenCalledOnce()
  c.invalidate()
  expect(c['size']).toBe(0)
}))

it('rechecks queued authority on batch exit and recovers after a throwing update',()=>scenario((c,w)=>{
  let state=snapshot(panel)
  const publish=vi.fn(),grant=c.grantCss(state)!
  expect(()=>c.batch(()=>{
    c.select(()=>({...state,cssGrant:grant}),publish)
    c.revokeCss(grant)
    expect(publish).toHaveBeenCalledWith(null)
    c.select(()=>state,publish)
    state={...state,omp:true}
    throw Error('host')
  })).toThrow('host')
  expect(publish).toHaveBeenCalledTimes(2)
  expect(w.postMessage).not.toHaveBeenCalled()
  state={...state,omp:false}
  c.select(()=>state,publish)
  expect(w.postMessage).toHaveBeenCalledOnce()
}))
