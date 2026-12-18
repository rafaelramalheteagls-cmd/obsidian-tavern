import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {existsSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {expect,test,vi} from 'vitest'
import type {Mode} from '@tavern/core'
import {SqliteRepository} from '@tavern/database'
import {Narrative} from './src/index.ts'
import {MemoryCatalog} from './src/memory-catalog.ts'
import {CharacterLibraryService} from './src/characters.ts'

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
  const catalog=new MemoryCatalog(repo,dir,()=>enabled)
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
  return {repo,dir,file,canonical,app,branch,guard,catalog,candidate,refs,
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
