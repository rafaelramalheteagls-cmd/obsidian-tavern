import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {expect,test,vi} from 'vitest'
import {emptyState,type Mode,type Repository} from '@tavern/core'
import {SqliteRepository} from '@tavern/database'
import {Narrative} from './src/index.ts'
import {MemoryCatalog} from './src/memory-catalog.ts'
import {CharacterLibraryService} from './src/characters.ts'
import {ChronicleService} from './src/chronicles.ts'
import {DesktopIndexFiles} from './src/desktop-index-files.ts'

function fixture(){
  const dir=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'catalog-'))
  const file=join(dir,'memory-catalog.sqlite'), canonical=join(dir,'stories.sqlite')
  const repo=new SqliteRepository(canonical), app=new Narrative(repo,()=>42)
  const card=new CharacterLibraryService(repo,()=>false).save({fields:{
    name:'Mira',kind:'character',description:'Synthetic',personality:'',scenario:'',firstMessage:'',
    alternateGreetings:[],exampleDialogue:'',systemPrompt:'',postHistoryInstructions:'',
    creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null
  },tags:[],collections:[]})
  const branch=app.createSession('owner',{key:'start',title:'Lab',characterRevision:card.revision.id,presetFree:true})
  const guard=(b=branch)=>app.view(b).guard
  let enabled=true
  const catalog=new MemoryCatalog(repo,new DesktopIndexFiles(dir),()=>enabled)
  const refs=(b=branch)=>{
    const db=new DatabaseSync(file,{readOnly:true})
    try{return db.prepare('SELECT revision,source FROM refs WHERE branch=? ORDER BY revision').all(b).map(x=>({...x}))}
    finally{db.close()}
  }
  function candidate(key:string,mode:Mode='normal',b=branch,decision:'accept'|'discard'='accept'){
    const attempt=app.execute('owner',{op:'begin',key,mode,guard:guard(b),text:mode==='normal'?'A boat crosses.':''})
    app.finish('owner',attempt,'Synthetic notice '+key,'stop')
    return app.execute('owner',{op:decision,key:'end-'+key,attempt})
  }
  return {repo,dir,file,canonical,app,branch,guard,catalog,candidate,refs,card,
    enable(value:boolean){enabled=value;if(!value)catalog.close()},
    dispose(){catalog.close();repo.close();rmSync(dir,{recursive:true,force:true})}}
}

test('disabled touches neither canonical lineage nor catalog; reopening compares exact canonical references',async()=>{
  const f=fixture()
  try{
    f.enable(false)
    const page=vi.spyOn(f.repo,'readMemoryReferences')
    f.catalog.enqueue(f.branch)
    expect(await f.catalog.inspect(f.branch)).toMatchObject({status:'disabled'})
    expect(page).not.toHaveBeenCalled()
    expect(existsSync(f.file)).toBe(false)
    f.enable(true)
    const initial=f.candidate('one')
    expect(await f.catalog.inspect(f.branch)).toMatchObject({status:'ready',change:'built',count:1})
    f.catalog.close()
    expect(await f.catalog.inspect(f.branch)).toMatchObject({status:'ready',change:'verified',integrity:'canonical',count:1})
    expect(f.refs()).toEqual([{revision:initial,source:initial}])
    f.enable(false)
    expect(existsSync(f.file)).toBe(true)
    f.catalog.clear()
    expect(existsSync(f.file)).toBe(false)
  }finally{f.dispose()}
})

test('repairs matching-checkpoint inconsistencies and orphan references without using derived data as evidence',async()=>{
  const f=fixture()
  try{
    const id=f.candidate('one')
    await f.catalog.inspect(f.branch)
    f.catalog.close()
    const db=new DatabaseSync(f.file,{enableForeignKeyConstraints:false})
    db.prepare('UPDATE refs SET source=? WHERE revision=?').run('not-canonical',id)
    db.prepare('INSERT INTO refs VALUES (?,?,?)').run('removed-branch',id,'unowned-ref')
    db.close()
    expect(await f.catalog.inspect(f.branch)).toMatchObject({status:'ready',integrity:'repaired',change:'rebuilt',count:1})
    expect(f.refs()).toEqual([{revision:id,source:id}])
    expect(f.refs('removed-branch')).toEqual([])
    expect(f.repo.read().revisions[id]?.text).toBe('Synthetic notice one')
  }finally{f.dispose()}
})

test('recovers the sidecar after physical corruption without modifying canonical history',async()=>{
  const f=fixture()
  try{
    const id=f.candidate('one')
    await f.catalog.inspect(f.branch)
    f.catalog.close()
    const state=f.repo.read()
    writeFileSync(f.file,'invalid sqlite fixture')
    expect(await f.catalog.inspect(f.branch)).toMatchObject({status:'ready',integrity:'repaired',count:1})
    expect(f.refs()).toEqual([{revision:id,source:id}])
    expect(f.repo.read()).toEqual(state)
  }finally{f.dispose()}
})

test('reconciles Continue, Regenerate, discarded candidates, Swipe, edit, branch and rollback',async()=>{
  const f=fixture()
  try{
    const root=f.guard().head
    const first=f.candidate('one'),second=f.candidate('continue','continue')
    f.candidate('discard','alternative',f.branch,'discard')
    const third=f.candidate('regenerate','regenerate')
    const picked=f.candidate('alternative','alternative')
    expect(await f.catalog.inspect(f.branch)).toMatchObject({status:'ready'})
    expect(f.refs().map(x=>x.revision)).toContain(picked)
    expect(f.refs().map(x=>x.revision)).not.toContain(third)
    f.app.execute('owner',{op:'select',key:'swipe',guard:f.guard(),target:third})
    expect(await f.catalog.inspect(f.branch)).toMatchObject({status:'ready'})
    expect(f.refs().map(x=>x.revision)).toContain(third)
    expect(f.refs().map(x=>x.revision)).not.toContain(picked)
    const sibling=f.app.execute('owner',{op:'fork',key:'fork',guard:f.guard(),target:third})
    const editedBranch=f.app.execute('owner',{op:'edit',key:'edit',guard:f.guard(),target:third,text:'Edited synthetic notice.'})
    const edited=f.guard(editedBranch).head
    await f.catalog.inspect(sibling)
    await f.catalog.inspect(editedBranch)
    expect(f.refs(editedBranch)).toContainEqual({revision:edited,source:third})
    expect(f.refs(sibling).map(x=>x.revision)).toContain(third)
    f.app.execute('owner',{op:'rollback',key:'rewind',guard:f.guard(),target:root})
    expect(await f.catalog.inspect(f.branch)).toMatchObject({status:'ready',count:0})
    expect(f.refs()).toEqual([])
    expect(f.refs(sibling).map(x=>x.revision)).toContain(third)
    expect(f.refs(editedBranch).map(x=>x.revision)).not.toContain(edited)
    expect(f.repo.read().revisions[first]).toBeDefined()
    expect(f.repo.read().revisions[second]).toBeDefined()
  }finally{f.dispose()}
})

test('a catalog job delayed across canonical mutation or clear cannot publish old data',async()=>{
  const f=fixture()
  try{
    f.candidate('one')
    const original=f.repo.readMemoryReferences.bind(f.repo)
    vi.spyOn(f.repo,'readMemoryReferences').mockImplementationOnce((...args)=>{
      const result=original(...args)!
      f.candidate('new')
      return {...result,next:result.visited.at(-1)!}
    })
    expect(await f.catalog.inspect(f.branch)).toMatchObject({status:'stale'})
    expect(existsSync(f.file)).toBe(false)
    const later=f.catalog.inspect(f.branch)
    f.catalog.clear()
    expect(await later).toMatchObject({status:'stale'})
    expect(existsSync(f.file)).toBe(false)
    expect(await f.catalog.inspect(f.branch)).toMatchObject({status:'ready',count:2})
  }finally{f.dispose()}
})

test('successive append jobs use bounded ancestry and never read narrative from the sidecar',async()=>{
  const f=fixture()
  try{
    f.candidate('one')
    await f.catalog.inspect(f.branch)
    const page=vi.spyOn(f.repo,'readMemoryReferences')
    const firstHead=f.guard().head
    const newest=f.candidate('two')
    f.catalog.enqueue(f.branch)
    // A later explicit check is serialized after the background transaction.
    expect(await f.catalog.inspect(f.branch)).toMatchObject({status:'ready',count:2,change:'verified'})
    expect(page.mock.calls[0]).toEqual([f.branch,newest,firstHead])
    expect(page.mock.results[0]?.value?.visited).toHaveLength(2)
    expect(f.refs()).toContainEqual({revision:newest,source:newest})
  }finally{f.dispose()}
})

test.skipIf(process.platform==='win32')('SQLite rolls back an interrupted derived write before canonical verification',async()=>{
  const f=fixture()
  try{
    const id=f.candidate('one')
    await f.catalog.inspect(f.branch)
    f.catalog.close()
    const writer=spawn(process.execPath,['--input-type=module','-e',
      "import {DatabaseSync} from 'node:sqlite'; const db=new DatabaseSync(process.argv[1]); db.exec('BEGIN IMMEDIATE; DELETE FROM refs'); process.stdout.write('open'); setInterval(()=>{},1000)",f.file],
    {stdio:['ignore','pipe','ignore']})
    try{
      expect(String((await once(writer.stdout,'data'))[0])).toBe('open')
    }finally{
      const stopped=once(writer,'exit');writer.kill('SIGKILL');await stopped
    }
    expect(await f.catalog.inspect(f.branch)).toMatchObject({status:'ready',change:'verified',count:1})
    expect(f.refs()).toEqual([{revision:id,source:id}])
  }finally{f.dispose()}
})

test.each([false,true])('retention caps 31, 32, 33 and 39 branches with deterministic order (tied=%s)',async tied=>{
  const f=fixture()
  const now=vi.spyOn(Date,'now')
  const name=(i:number)=>'b'+String(i).padStart(2,'0')
  const missing=new Set<string>()
  const head=(branch:string)=>({guard:{branch,epoch:0,head:'root-'+branch},story:'fixture',configuration:'cfg'})
  const stub:Repository={
    read:emptyState,write(){throw Error('canonical writes forbidden')},close(){},
    readMemoryHead:branch=>missing.has(branch)?undefined:head(branch),
    readMemoryReferences(branch){return {head:head(branch),refs:[],visited:['root-'+branch],next:null}}
  }
  const catalog=new MemoryCatalog(stub,new DesktopIndexFiles(f.dir),()=>true)
  const branches=()=>{
    const db=new DatabaseSync(f.file,{readOnly:true})
    try{return db.prepare('SELECT branch FROM context ORDER BY branch').all().map(row=>row.branch)}
    finally{db.close()}
  }
  try{
    for(let n=1;n<=39;n++){
      now.mockReturnValue(tied?2000:2000+n)
      expect(await catalog.inspect(name(n))).toMatchObject({status:'ready'})
      const expected=n<=32?Array.from({length:n},(_,i)=>name(i+1)):tied?
        [...Array.from({length:31},(_,i)=>name(i+1)),name(n)]:Array.from({length:32},(_,i)=>name(n-31+i))
      expect(branches()).toEqual(expected)

    }
    if(!tied){
      now.mockReturnValue(3000)
      expect(await catalog.inspect(name(8))).toMatchObject({change:'verified',updated:3000})
      now.mockReturnValue(3001)
      expect(await catalog.inspect(name(40))).toMatchObject({status:'ready'})
      expect(branches()).toEqual([name(8),...Array.from({length:31},(_,i)=>name(i+10))])
      missing.add(name(40))
      expect(await catalog.inspect(name(41))).toMatchObject({status:'ready'})
      expect(branches()).toEqual([name(8),...Array.from({length:30},(_,i)=>name(i+10)),name(41)])
    }
  }finally{now.mockRestore();catalog.close();f.dispose()}
})

test.each(['checkpoint','collision','invalid-count','int64-append','int64-rebuild'] as const)('localized %s repair preserves sibling scope and canonical history',async change=>{
  const f=fixture()
  try{
    const first=f.candidate('one')
    const sibling=f.app.execute('owner',{op:'fork',key:'sibling',guard:f.guard(),target:first})
    await f.catalog.inspect(f.branch)
    await f.catalog.inspect(sibling)
    const second=f.candidate('two')
    const canonical=f.repo.read()
    const db=new DatabaseSync(f.file)
    try{
      if(change==='checkpoint')db.prepare('UPDATE context SET count=count+1 WHERE branch=?').run(f.branch)
      else if(change==='collision')db.prepare('INSERT INTO refs VALUES (?,?,?)').run(f.branch,second,'incorrect-source')
      else{
        db.exec('PRAGMA ignore_check_constraints=ON')
        db.prepare('UPDATE context SET count=? WHERE branch=?').run(change==='invalid-count'?-1:9223372036854775807n,f.branch)
      }
    }finally{db.close()}
    if(change==='invalid-count'){
      f.catalog.close()
      expect(await f.catalog.inspect(f.branch)).toMatchObject({status:'ready',change:'rebuilt',count:2})
    }else if(change==='int64-rebuild'){
      expect(await f.catalog.inspect(f.branch,true)).toMatchObject({status:'ready',change:'rebuilt',count:2})
    }else expect(await f.catalog.enqueue(f.branch)).toMatchObject({status:'ready',integrity:'repaired',change:'rebuilt',count:2})
    expect(f.refs()).toEqual([{revision:first,source:first},{revision:second,source:second}])
    expect(f.refs(sibling)).toEqual([{revision:first,source:first}])
    expect(f.repo.read()).toEqual(canonical)
  }finally{f.dispose()}
})

test('unsupported scope prunes just that branch, including orphan rows, without creating a new catalog',async()=>{
  const f=fixture()
  try{
    expect(await f.catalog.inspect('absent')).toMatchObject({status:'unsupported'})
    expect(existsSync(f.file)).toBe(false)
    f.candidate('one')
    const sibling=f.app.createSession('owner',{key:'other',title:'Other',characterRevision:f.card.revision.id,presetFree:true})
    const siblingRevision=f.candidate('sibling-seed','normal',sibling)
    await f.catalog.inspect(f.branch)
    await f.catalog.inspect(sibling)
    const session=f.repo.read().sessions[f.branch]!
    new ChronicleService(f.app,()=>false,()=>false).update({id:session.id,expectedConfiguration:session.configuration,
      title:session.title,campaign:session.campaign,provider:session.provider,characterRevision:null})
    const before=f.repo.read()
    expect(await f.catalog.inspect(f.branch)).toMatchObject({status:'unsupported',count:0})
    expect(f.refs()).toEqual([])
    expect(f.refs(sibling)).toEqual([{revision:siblingRevision,source:siblingRevision}])
    expect(f.repo.read()).toEqual(before)
    const missing=vi.spyOn(f.repo,'readMemoryHead').mockReturnValueOnce(undefined).mockReturnValueOnce(undefined)
    expect(await f.catalog.inspect(sibling)).toMatchObject({status:'unsupported',count:0})
    missing.mockRestore()
    expect(f.refs(sibling)).toEqual([])
  }finally{f.dispose()}
})


test.each([2n,-1n,9223372036854775807n])('an invalid retained count (%s) cannot evict a valid branch',async invalid=>{
  const f=fixture()
  const now=vi.spyOn(Date,'now')
  const revisions=new Map<string,string>()
  const name=(n:number)=>'b'+String(n).padStart(2,'0')
  const head=(branch:string)=>({guard:{branch,epoch:revisions.has(branch)?1:0,head:revisions.get(branch)??'r'},story:'fixture',configuration:'cfg'})
  const stub:Repository={
    read:emptyState,write(){throw Error('canonical writes forbidden')},close(){},
    readMemoryHead:head,
    readMemoryReferences(branch,_cursor,stop){
      const current=head(branch), revision=current.guard.head
      return {head:current,refs:[{revision,source:revision}],visited:[revision],next:stop??null}
    }
  }
  const catalog=new MemoryCatalog(stub,new DesktopIndexFiles(f.dir),()=>true)
  try{
    for(let i=1;i<=32;i++){
      now.mockReturnValue(100+i)
      expect(await catalog.inspect(name(i))).toMatchObject({status:'ready',count:1})
    }
    // Populate and then invalidate the warm count cache through another connection.
    const db=new DatabaseSync(f.file)
    try{
      db.exec('PRAGMA ignore_check_constraints=ON')
      db.prepare('UPDATE context SET count=? WHERE branch=?').run(invalid,name(32))
      revisions.set(name(2),'r2')
      now.mockReturnValue(200)
      expect(await catalog.enqueue(name(2))).toMatchObject({status:'ready',change:'appended',count:2})
      expect(f.refs(name(32))).toEqual([])
      expect(await catalog.inspect(name(33))).toMatchObject({status:'ready',count:1})
      expect(db.prepare('SELECT branch FROM context ORDER BY branch').all().map(r=>r.branch))
        .toEqual([...Array.from({length:31},(_,i)=>name(i+1)),name(33)])
    }finally{db.close()}
  }finally{now.mockRestore();catalog.close();f.dispose()}
})

test.each(['prune','append','rebuild'])('unknown schema stays byte-identical on %s after a warm open',async operation=>{
  const f=fixture()
  try{
    f.candidate('seed')
    expect(await f.catalog.inspect(f.branch)).toMatchObject({status:'ready'})
    if(operation==='append')f.candidate('append')
    if(operation==='prune'){
      const session=f.repo.read().sessions[f.branch]!
      new ChronicleService(f.app,()=>false,()=>false).update({id:session.id,expectedConfiguration:session.configuration,
        title:session.title,campaign:session.campaign,provider:session.provider,characterRevision:null})
    }
    const canonical=f.repo.read()
    const external=new DatabaseSync(f.file)
    try{
      external.exec('PRAGMA user_version=99')
      const snapshot=readFileSync(f.file)
      const report=operation==='append'?await f.catalog.enqueue(f.branch):await f.catalog.inspect(f.branch,operation==='rebuild')
      expect(report).toMatchObject({status:'unavailable'})
      expect(readFileSync(f.file)).toEqual(snapshot)
      expect(external.prepare('PRAGMA user_version').get()?.user_version).toBe(99)
      expect(f.repo.read()).toEqual(canonical)
    }finally{external.close()}
  }finally{f.dispose()}
})

test('retention holds the SQLite writer lock from version validation until publication',async()=>{
  const f=fixture()
  try{
    const first=f.candidate('seed')
    const sibling=f.app.execute('owner',{op:'fork',key:'other',guard:f.guard(),target:first})
    await f.catalog.inspect(f.branch)
    await f.catalog.inspect(sibling)
    f.candidate('append')
    const external=new DatabaseSync(f.file)
    const head=f.repo.readMemoryHead.bind(f.repo)
    let attempted=false
    vi.spyOn(f.repo,'readMemoryHead').mockImplementation(branch=>{
      if(branch===sibling){
        attempted=true
        expect(()=>external.exec('PRAGMA user_version=99')).toThrow(/locked|busy/i)
      }
      return head(branch)
    })
    try{
      expect(await f.catalog.enqueue(f.branch)).toMatchObject({status:'ready',change:'appended',count:2})
      expect(attempted).toBe(true)
      expect(external.prepare('PRAGMA user_version').get()?.user_version).toBe(1)
    }finally{external.close()}
  }finally{f.dispose()}
})
