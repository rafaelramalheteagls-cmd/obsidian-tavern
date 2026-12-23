import {bytes,candidates,limits,receive,type Result} from './model.ts'

export type Snapshot=Readonly<{
  session:string;branch:string;head:string;epoch:number;path:string;audience:string
  revision:string;alternative:string;presetRevision:string;policy:string;consentGeneration:number;expires:number
  locale:'en'|'pt-BR';theme:string;preferences:string;pipeline:string;depth:number
  accepted:boolean;validated:boolean;selected:boolean;visible:boolean;history:boolean;imported:boolean
  cssGrant?:object;html:boolean;omp:boolean;source:string
  display:Readonly<{kind:'original'}|{kind:'regex';text:string;decisionVersion:string;authorized:boolean;combined:boolean}>
}>
export type View=Readonly<{original:string;locale:Snapshot['locale'];result:Result}>
const cacheBytes=4194304
type Priority='visible'|'overscan'
type Job={id:symbol;read:()=>Snapshot|null;publish:(view:View|null)=>void;key:Authority;timer:number;priority:Priority}
type Admission='admitted'|'retry'|'limit'|'denied'

// Exact primitive fields, in fixed order. Never stringify caller objects, retain
// extra properties or trust a digest. Linear lookup is capped at 32 entries.
function authority(s:Snapshot,grants:WeakMap<object,Binding>){
  const d=s.display
  const metadata=[s.session,s.branch,s.head,s.path,s.audience,s.revision,s.alternative,
    s.presetRevision,s.policy,s.locale,s.theme,s.preferences,s.pipeline,
    d.kind==='regex'?d.decisionVersion:'']
  const source=d.kind==='regex'?d.text:s.source
  const strings=[...metadata,s.source,source]
  if(strings.some(x=>typeof x!=='string'||x.length>limits.input))return 'limit'
  if(metadata.reduce((sum,x)=>sum+x.length,0)>4096)return 'limit'
  const metaBytes=metadata.reduce((sum,x)=>sum+bytes(x),0)
  const originalBytes=bytes(s.source),projectedBytes=source===s.source?originalBytes:bytes(source)
  if(metaBytes>4096||originalBytes>limits.input||projectedBytes>limits.input)return 'limit'
  if(s.accepted!==true||s.validated!==true||s.selected!==true||s.visible!==true||s.history!==true||s.imported!==false||
    s.html!==true||
    // Tracker replies keep their native panels unless the owner allowed the preset's own look.
    (s.omp?d.kind!=='regex':/<\/?obs_/i.test(s.source))||!Number.isFinite(s.expires)||Date.now()>=s.expires||
    ![s.epoch,s.consentGeneration,s.depth].every(Number.isSafeInteger)||
    !(d.kind==='original'||d.kind==='regex'&&d.authorized===true&&d.combined===true))return null
  const key={source,original:s.source,locale:s.locale,expires:s.expires,
    size:metaBytes+originalBytes+projectedBytes,
    fields:[...metadata,s.epoch,s.consentGeneration,s.expires,s.depth,s.accepted,s.validated,s.selected,
      s.visible,s.history,s.imported,s.html,s.omp,d.kind,d.kind==='regex'&&d.authorized,d.kind==='regex'&&d.combined]}
  const grant=s.cssGrant&&grants.get(s.cssGrant)
  return {...key,css:grant&&same(key,grant)?s.cssGrant:undefined}
}
type Authority=Exclude<ReturnType<typeof authority>,string|null>
type Binding={source:string;original:string;fields:readonly unknown[]}
function same(a:Binding,b:Binding){
  return a.original===b.original&&a.source===b.source&&a.fields.every((value,i)=>value===b.fields[i])
}


// Host signals each authority change synchronously via the returned withdrawal
// or invalidate(). Retry admission on a viewport change or freed slot. Rejected
// rows stay with the host's plain-text fallback, never in an overflow queue.
export class ProjectionWindow {
  private grants=new WeakMap<object,Binding>()
  private inspect(read:Job['read']){
    try{const s=read();return s&&authority(s,this.grants)}catch{return null}
  }
  // Issue only after separate CSS consent in this experimental host.
  grantCss(snapshot:Snapshot){
    const binding=authority(snapshot,this.grants)
    if(!binding||binding==='limit'||this.signal.aborted||this.revoking)return undefined
    const token=Object.freeze({})
    this.grants.set(token,{source:binding.source,original:binding.original,fields:binding.fields})
    return token
  }
  // Releasing a viewport handle permits remount. Consent withdrawal is permanent.
  revokeCss(token:object){
    if(!this.grants.delete(token))return
    this.generation++
    for(const key of this.cache.keys())if(key.css===token)this.evict(key)
    this.withdraw([...this.jobs].filter(job=>job.key.css===token))
  }
  private jobs=new Set<Job>()
  private pending:Job[]=[]
  private cache=new Map<Authority,{result:Result;size:number}>()
  private size=0
  private active:Job|undefined
  private worker:Worker|undefined
  private ready=false
  private suspended=false
  private pumping=false
  private deferred=0
  private revoking=false
  private generation=0
  private watchdog:number|undefined
  constructor(private signal:AbortSignal,private create=()=>new Worker(new URL('./worker.ts',import.meta.url),{type:'module'})){
    if(typeof document!=='undefined')document.addEventListener('visibilitychange',()=>{
      if(document.hidden&&!this.suspended){
        this.suspended=true
        this.clearWork()
        this.notify([...this.jobs])
      }else if(!document.hidden&&this.suspended){
        this.suspended=false
        this.pending=[...this.jobs].sort((a,b)=>Number(a.priority==='overscan')-Number(b.priority==='overscan'))
        this.pump()
      }
    },{signal})
    signal.addEventListener('abort',this.invalidate,{once:true})
  }
  private clearWork(){
    this.stop()
    this.cache.clear();this.size=0
    this.pending=[]
  }
  invalidate=()=>{
    if(this.revoking)return
    this.generation++
    this.grants=new WeakMap()
    this.revoking=true
    try{
      this.clearWork()
      const jobs=[...this.jobs]
      this.jobs.clear()
      for(const job of jobs)clearTimeout(job.timer)
      this.notify(jobs)
    }finally{this.revoking=false}
  }
  private stop(){
    clearTimeout(this.watchdog)
    this.worker?.terminate()
    this.worker=undefined;this.active=undefined
  }
  select(read:Job['read'],publish:Job['publish'],priority:Priority='visible'){
    const reject=(status:Admission)=>{
      this.deliver(publish,null)
      return Object.assign(()=>{}, {status})
    }
    if(this.signal.aborted||this.revoking||this.suspended)return reject('denied')
    const generation=this.generation
    this.expire()
    const key=this.inspect(read)
    if(!key||this.signal.aborted||this.revoking||this.suspended||typeof document!=='undefined'&&document.hidden)return reject('denied')
    if(key==='limit')return reject('limit')
    if(generation!==this.generation||this.signal.aborted||this.revoking||this.suspended||Date.now()>=key.expires)return reject('denied')
    const extra=this.jobs.size>=64&&priority==='visible'?[...this.jobs].find(j=>j.priority==='overscan'):undefined
    if(this.jobs.size>=64&&!extra)return reject('retry')
    if(extra)this.detach(extra)
    const job:Job={id:Symbol(),read,publish,key,priority,
      timer:window.setTimeout(()=>this.cancel(job),Math.min(2147483647,key.expires-Date.now()))}
    this.jobs.add(job)
    const behind=priority==='visible'?this.pending.findIndex(j=>j.priority==='overscan'):-1
    if(behind<0)this.pending.push(job)
    else this.pending.splice(behind,0,job)
    if(extra)this.notify([extra])
    this.pump()
    return this.jobs.has(job)?this.handle(job.id):Object.assign(()=>{},{status:'denied' as Admission})
  }
  // A host may keep a withdrawn handle. It must not pin the old snapshot.
  private handle(id:symbol){
    return Object.assign(()=>{
      const job=[...this.jobs].find(item=>item.id===id)
      if(job)this.cancel(job)
    },{status:'admitted' as Admission})
  }
  private detach(job:Job){
    this.jobs.delete(job)
    clearTimeout(job.timer)
    this.pending=this.pending.filter(j=>j!==job)
    if(this.active===job)this.stop()
    for(const key of this.cache.keys())if(key.css===job.key.css&&same(key,job.key))this.evict(key)
  }
  private cancel(job:Job){
    if(!this.jobs.has(job))return
    const affected=[...this.jobs].filter(other=>same(other.key,job.key))
    this.withdraw(affected)
  }
  private withdraw(affected:Job[]){
    for(const other of affected)this.detach(other)
    this.notify(affected)
  }
  // A faulty host callback cannot interrupt withdrawal of its siblings.
  private deliver(publish:Job['publish'],view:View|null){
    try{publish(view)}catch{/* Never log host exceptions or view data. */}
  }
  // Group synchronous viewport/revision replacements. Withdrawal and limits
  // still apply immediately. Only surviving jobs reach the worker.
  batch<T>(update:()=>T):T{
    this.deferred++
    try{return update()}
    finally{this.deferred--;this.pump()}
  }
  private notify(jobs:Job[]){
    this.batch(()=>{for(const job of jobs)this.deliver(job.publish,null)})
  }
  private expire(){
    const now=Date.now()
    const expired=[...this.jobs].filter(job=>job.key.expires<=now)
    if(expired.length)this.withdraw(expired)
  }
  private evict(key:Authority){
    const entry=this.cache.get(key)
    if(!entry)return
    this.cache.delete(key)
    this.size-=entry.size
  }
  private fresh(job:Job){
    const key=this.inspect(job.read)
    if(key&&key!=='limit'&&!this.signal.aborted&&!this.suspended&&this.jobs.has(job)&&key.css===job.key.css&&same(key,job.key))return true
    this.cancel(job)
    return false
  }
  private finish(job:Job,result:Result,cachedSize?:number){
    if(this.active!==job)return
    clearTimeout(this.watchdog)
    if(this.worker)this.worker.onmessage=this.worker.onerror=this.worker.onmessageerror=null
    if(this.fresh(job)){
      this.active=undefined
      const key=job.key
      if(typeof result!=='string'){
        // An exact hit has the same authority charge and frozen result.
        const size=cachedSize??(key.size+bytes(JSON.stringify(result)))
        if(size<=cacheBytes){
          while(this.cache.size>=32||this.size+size>cacheBytes)this.evict(this.cache.keys().next().value!)
          this.cache.set(key,{result,size});this.size+=size
        }
      }
      this.deliver(job.publish,Object.freeze({original:key.original,locale:key.locale,result}))
    }
    this.pump()
  }
  private pump(){
    if(this.pumping||this.deferred)return
    this.pumping=true
    try{
      while(!this.active&&!this.suspended&&this.pending.length){
        const job=this.pending.shift()!
        if(this.fresh(job))this.dispatch(job)
      }
    }finally{this.pumping=false}
  }
  private dispatch(job:Job){
    this.active=job
    const {source}=job.key
    for(const [key,entry] of this.cache){
      if(key.css===job.key.css&&same(key,job.key)){
        this.evict(key)
        return this.finish(job,entry.result,entry.size)
      }
    }
    if(/<\/?obs_/i.test(source))return this.finish(job,'markup')
    if(candidates(source).next().done)return this.finish(job,receive(source,source?[{kind:'narrative',text:source,start:0,end:source.length}]:[]))
    const fail=(reason:'timeout'|'unavailable')=>{
      if(this.active!==job)return
      this.worker?.terminate();this.worker=undefined
      this.finish(job,reason)
    }
    try{
      if(!this.worker)this.ready=false
      const worker=this.worker??this.create()
      if(this.active!==job){worker.terminate();return}
      this.worker=worker
      worker.onerror=e=>{e.preventDefault();if(this.worker===worker)fail('unavailable')}
      worker.onmessageerror=()=>{if(this.worker===worker)fail('unavailable')}
      worker.onmessage=e=>{
        if(this.worker!==worker||this.active!==job)return
        if(!this.ready&&e.data==='ready'){
          this.ready=true
          clearTimeout(this.watchdog)
          this.watchdog=window.setTimeout(()=>fail('timeout'),limits.processMs)
          return
        }
        let result:Result
        try{result=receive(source,e.data,!!job.key.css)}catch{return fail('unavailable')}
        this.finish(job,result)
      }
      // Every consent change starts a new worker. A busy computer can take longer
      // than the processing limit to start one, and that must not lose the panel.
      this.watchdog=window.setTimeout(()=>fail(this.ready?'timeout':'unavailable'),this.ready?limits.processMs:10000)
      worker.postMessage(job.key.css?{source}:source)
    }catch{fail('unavailable')}
  }
}
