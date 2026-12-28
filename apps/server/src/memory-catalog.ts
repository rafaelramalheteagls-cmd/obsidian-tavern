import type {SqlDatabase} from '@tavern/database'
import type {IndexFiles} from './platform.ts'
import {sameMemoryShadowContext,type MemoryCatalogReport,type MemoryShadowContext} from '@tavern/contracts'
import type {Repository,MemoryReferences} from '@tavern/core'

// Lets other work run between batches: the next macrotask (setImmediate where it exists).
const yieldTurn=()=>new Promise<void>(resolve=>{if(typeof setImmediate==='function')setImmediate(resolve);else setTimeout(resolve,0)})
const version=1, application=0x4f544d43 // OTMC
const branchLimit=32
// Normalize in SQLite before Node attempts to decode an out-of-range int64.
const safeCount=`CASE WHEN count BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER} THEN count END AS count`
const schema={
  context:'CREATE TABLE context(branch TEXT PRIMARY KEY, anchor TEXT NOT NULL, updated INTEGER NOT NULL, count INTEGER NOT NULL CHECK(count>=0)) STRICT',
  refs:'CREATE TABLE refs(branch TEXT NOT NULL REFERENCES context(branch) ON DELETE CASCADE, revision TEXT NOT NULL, source TEXT NOT NULL, PRIMARY KEY(branch,revision)) STRICT, WITHOUT ROWID'
}
type Reference=MemoryReferences['refs'][number]
type Verified={context:MemoryShadowContext;count:number}
type StoreResult=Pick<MemoryCatalogReport,'change'|'integrity'|'updated'|'count'>
class Stale extends Error{}
class DamagedCatalog extends Error{}
class InvalidCheckpoint extends Error{}
function constraint(error:unknown){
  return error instanceof Error&&'errcode' in error&&(Number(error.errcode)&255)===19
}
function damaged(error:unknown){
  return error instanceof DamagedCatalog||error instanceof Error&&'errcode' in error&&[11,26].includes(Number(error.errcode)&255)
}
const ordered=(a:Reference,b:Reference)=>a.revision<b.revision?-1:a.revision>b.revision?1:0

// An optional catalog of pointers, not a retriever. No caller can consume derived
// refs as evidence. Explicit diagnostics and cold starts always reconcile against
// the canonical branch, even when a stored checkpoint appears to match.
export class MemoryCatalog {
  private readonly file='memory-catalog.sqlite'
  private db:SqlDatabase|undefined
  private verified=new Map<string,Verified>()
  private referenceCounts=new Map<string,number>()
  private countsVersion:number|undefined
  private queued=new Set<string>()
  private tail:Promise<unknown>=Promise.resolve()
  generation=0
  constructor(private repo:Repository,private indexes:IndexFiles,private enabled:()=>boolean){}

  private files(){return this.indexes.stat(this.file,'unsafe-memory-catalog-path')}
  private size(){return this.files().bytes}
  close(){
    ++this.generation
    this.verified.clear()
    this.referenceCounts.clear()
    this.countsVersion=undefined
    this.queued.clear()
    const db=this.db
    this.db=undefined
    try{db?.close()}catch{/* Derived store; never prevent canonical shutdown. */}
  }
  clear(){
    this.close()
    this.files()
    this.indexes.remove(this.file)
  }
  private open(){
    if(this.db)return this.db
    this.files()
    const db=this.indexes.open(this.file)
    try{
      db.exec('PRAGMA trusted_schema=OFF; PRAGMA secure_delete=ON; PRAGMA synchronous=FULL')
      this.transaction(db,()=>{
        const v=db.prepare('PRAGMA user_version').get()?.user_version
        const app=db.prepare('PRAGMA application_id').get()?.application_id
        if((v!==0||app!==0)&&(v!==version||app!==application))throw Error('unsupported-memory-catalog-version')
        const objects=db.prepare("SELECT name, sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all()
        if(v===0&&app===0&&!objects.length){
          db.exec(`PRAGMA auto_vacuum=FULL; ${schema.context}; ${schema.refs};
            PRAGMA application_id=${application}; PRAGMA user_version=${version}`)
        }else{
          this.requireSupported(db)
          if(objects.length!==2||objects.some(row=>row.sql!==schema[row.name as keyof typeof schema]))
            throw new DamagedCatalog('memory-catalog-schema')
          const check=db.prepare('PRAGMA quick_check').all()
          // A broken branch count can be replaced locally. Page/schema damage
          // still makes the sidecar untrustworthy.
          if(!check.length||check.some(row=>row.quick_check!=='ok'&&row.quick_check!=='CHECK constraint failed in context'))
            throw new DamagedCatalog('memory-catalog-integrity')
        }
      },'BEGIN') // Deferred only for initialization: a stale snapshot cannot upgrade to a writer.
      this.referenceCounts.clear()
      this.countsVersion=undefined
      this.db=db
      return db
    }catch(error){
      try{db.close()}catch{/* Closed after a failed rollback. */}
      throw error
    }
  }
  private requireSupported(db:SqlDatabase){
    if(db.prepare('PRAGMA user_version').get()?.user_version!==version||
      db.prepare('PRAGMA application_id').get()?.application_id!==application)
      throw Error('unsupported-memory-catalog-version')
  }
  private transaction<T>(db:SqlDatabase,fn:()=>T,begin:'BEGIN'|'BEGIN IMMEDIATE'='BEGIN IMMEDIATE'):T{
    // Lock first: another connection cannot change the version or contents
    // between validation and publication (or pruning).
    db.exec(begin)
    try{
      const result=fn()
      db.exec('COMMIT')
      return result
    }catch(error){
      // The first error says what went wrong. A connection that may still be in the transaction is not used again.
      try{db.exec('ROLLBACK')}catch{this.db=undefined;try{db.close()}catch{/* Nothing left to do. */}}
      throw error
    }
  }
  private refreshCounts(db:SqlDatabase){
    const current=Number(db.prepare('PRAGMA data_version').get()?.data_version)
    if(this.countsVersion!==current){
      this.referenceCounts.clear()
      this.countsVersion=current
    }
  }
  private head(branch:string):MemoryShadowContext|null{
    const tip=this.repo.readMemoryHead?.(branch)
    return tip?{session:tip.story,...tip.guard,configuration:tip.configuration}:null
  }
  private live(branch:string,generation:number,ctx:MemoryShadowContext|null){
    if(generation!==this.generation||!this.enabled())throw new Stale()
    const current=this.head(branch)
    if((ctx!==null||current!==null)&&!sameMemoryShadowContext(ctx,current))throw new Stale()
  }
  private pruneUnsupported(branch:string){
    this.verified.delete(branch)
    if(!this.db&&!this.files().exists)return // No inspection should create a catalog for an unsupported branch.
    const db=this.open()
    this.transaction(db,()=>{
      this.requireSupported(db)
      this.refreshCounts(db)
      db.prepare('DELETE FROM refs WHERE branch=?').run(branch)
      db.prepare('DELETE FROM context WHERE branch=?').run(branch)
    })
    this.referenceCounts.delete(branch)
  }
  private serial<T>(fn:()=>Promise<T>){
    const task=this.tail.then(fn)
    this.tail=task.catch(()=>{})
    return task
  }
  enqueue(branch:string){
    if(!this.enabled()||this.queued.has(branch)||this.queued.size>=branchLimit)return
    const generation=this.generation
    this.queued.add(branch)
    // Start after returning from the committed operation. No I/O in the
    // generation handler; busy backfill yields between canonical pages.
    return this.serial(async()=>{
      await yieldTurn()
      if(generation!==this.generation)return
      this.queued.delete(branch)
      return this.run(branch,generation,false,false)
    }).catch(()=>{/* Explicit diagnostics expose errors. */})
  }
  inspect(branch:string,rebuild=false){
    if(!this.enabled())return Promise.resolve(this.report('disabled'))
    const generation=this.generation
    const context=this.head(branch)
    return this.serial(()=>this.run(branch,generation,true,rebuild,context))
  }
  private report(status:MemoryCatalogReport['status'],context:MemoryShadowContext|null=null):MemoryCatalogReport{
    return {status,context,generation:this.generation,change:'none',integrity:'unchecked',count:0,bytes:0,updated:null}
  }
  private async scan(ctx:MemoryShadowContext,generation:number,stop:string|null){
    const refs:Reference[]=[], seen=new Set<string>()
    let next:string|null=ctx.head
    while(next!==null&&next!==stop){
      this.live(ctx.branch,generation,ctx)
      const page:MemoryReferences|undefined=this.repo.readMemoryReferences?.(ctx.branch,next,stop)
      if(!page)return
      if(!sameMemoryShadowContext(ctx,{session:page.head.story,...page.head.guard,configuration:page.head.configuration}))throw new Stale()
      for(const id of page.visited){
        if(seen.has(id))throw Error('invalid-lineage')
        seen.add(id)
      }
      for(const ref of page.refs)refs.push(ref)
      next=page.next
      if(next!==null&&next!==stop)await yieldTurn()
    }
    return {refs,reached:next===stop}
  }
  private async run(branch:string,generation:number,verify:boolean,rebuild:boolean,requested?:MemoryShadowContext|null):Promise<MemoryCatalogReport>{
    const context=requested===undefined?this.head(branch):requested
    if(!this.repo.readMemoryReferences)return this.report('unsupported')
    try{
      this.live(branch,generation,context)
      if(!context){
        this.pruneUnsupported(branch)
        return this.report('unsupported')
      }
      let base=verify?undefined:this.verified.get(branch)
      if(base&&sameMemoryShadowContext(base.context,context)){
        this.requireSupported(this.open())
        return this.report('ready',context)
      }
      if(base?.context.configuration!==context.configuration||base?.context.session!==context.session)base=undefined
      let data=await this.scan(context,generation,base?.context.head??null)
      if(!data){
        this.live(branch,generation,context)
        this.pruneUnsupported(branch)
        return this.report('unsupported',context)
      }
      if(base&&!data.reached){base=undefined} // rollback, edit or Swipe: no old head on selected ancestry
      this.live(branch,generation,context)
      let result:StoreResult
      try{
        if(verify){const db=this.db;this.db=undefined;db?.close()}
        try{
          result=this.write(context,data.refs,base,rebuild)
        }catch(error){
          if(!base||!(error instanceof InvalidCheckpoint||constraint(error)))throw error
          // Rescan canonical ancestry and replace this branch, not the database.
          data=await this.scan(context,generation,null)
          if(!data)throw new Stale()
          base=undefined
          this.live(branch,generation,context)
          result={...this.write(context,data.refs,undefined,true),integrity:'repaired'}
        }
      }catch(error){
        if(!damaged(error))throw error
        // Only recognized, unrecoverable physical/schema damage replaces the sidecar.
        this.clear()
        generation=this.generation
        if(base)data=await this.scan(context,generation,null)
        if(!data)throw new Stale()
        this.live(branch,generation,context)
        result={...this.write(context,data.refs,undefined,true),integrity:'repaired'}
      }
      return {...this.report('ready',context),...result,bytes:this.size()}
    }catch(error){
      if(error instanceof Stale||generation!==this.generation)return this.report('stale',context)
      this.verified.delete(branch)
      return this.report('unavailable',context)
    }
  }
  private write(ctx:MemoryShadowContext,refs:Reference[],base:Verified|undefined,rebuild:boolean):StoreResult{
    const db=this.open()
    const drop:string[]=[]
    const result=this.transaction(db,()=>{
      this.requireSupported(db)
      this.refreshCounts(db)
      const countRefs=db.prepare('SELECT count(*) AS n FROM refs WHERE branch=?')
      const hasCount=(branch:string,declared:unknown)=>{
        if(typeof declared!=='number')return false
        let actual=this.referenceCounts.get(branch)
        if(actual===undefined){
          actual=Number(countRefs.get(branch)?.n)
          this.referenceCounts.set(branch,actual)
        }
        return declared===actual
      }
      const row=db.prepare(`SELECT anchor,${safeCount} FROM context WHERE branch=?`).get(ctx.branch)
      const anchor=JSON.stringify(ctx)
      const oldMatch=row?.anchor===anchor
      if(base&&(row?.anchor!==JSON.stringify(base.context)||row.count!==base.count||!hasCount(ctx.branch,row.count)))
        throw new InvalidCheckpoint('memory-catalog-checkpoint')
      const count=(base?.count??0)+refs.length
      let exact=false
      if(!base&&oldMatch&&!rebuild&&row.count===count){
        const expected=refs.sort(ordered)
        let offset=0
        exact=true
        for(const stored of db.prepare('SELECT revision,source FROM refs WHERE branch=? ORDER BY revision').iterate(ctx.branch)){
          const match=expected[offset++]
          if(!match||stored.revision!==match.revision||stored.source!==match.source){exact=false;break}
        }
        exact&&=offset===count
      }
      const oldBranches=db.prepare(`SELECT branch,anchor,${safeCount} FROM context ORDER BY updated DESC,branch`).all()
      let retained=1 // The branch being verified always owns one slot.
      for(const item of oldBranches){
        const branch=String(item.branch)
        if(branch===ctx.branch)continue
        const live=this.head(branch)
        if(!live||item.anchor!==JSON.stringify(live)||retained>=branchLimit||!hasCount(branch,item.count))drop.push(branch)
        else retained++
      }
      const now=Date.now()
      const repaired=oldMatch&&!exact&&!rebuild
      const remove=db.prepare('DELETE FROM context WHERE branch=?')
      for(const branch of drop)remove.run(branch)
      // Clean orphan refs before adding a context that might make them appear valid.
      const orphans=!base?db.prepare('DELETE FROM refs WHERE NOT EXISTS (SELECT 1 FROM context WHERE context.branch=refs.branch)').run().changes:0
      if(exact)db.prepare('UPDATE context SET updated=? WHERE branch=?').run(now,ctx.branch)
      else{
        if(!base)remove.run(ctx.branch)
        db.prepare(`INSERT INTO context VALUES(?,?,?,?) ON CONFLICT(branch) DO UPDATE SET
          anchor=excluded.anchor,updated=excluded.updated,count=excluded.count`).run(ctx.branch,anchor,now,count)
        const insert=db.prepare('INSERT INTO refs VALUES(?,?,?)')
        for(const ref of refs)insert.run(ctx.branch,ref.revision,ref.source)
      }
      return {count,updated:now,integrity:repaired||orphans?'repaired':base?'incremental':'canonical',
        change:exact?'verified':base?'appended':rebuild||row?'rebuilt':'built'} satisfies StoreResult
    })
    // Local writes don't change data_version. Update only after COMMIT.
    for(const branch of drop){
      this.verified.delete(branch)
      this.referenceCounts.delete(branch)
    }
    this.verified.set(ctx.branch,{context:ctx,count:result.count})
    this.referenceCounts.set(ctx.branch,result.count)
    return result
  }
}
