import {describe,expect,test} from 'vitest'
import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import {randomUUID} from 'node:crypto'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {SqlRepository,type Fault,type SqlDatabase} from '@tavern/database/portable'
import {guardOf,type BackupRecord,type Repository} from '@tavern/core'
import {checkReferences,references} from '../../packages/database/src/references.ts'
import {fork} from '../../packages/chat-engine/src/index.ts'
import {addTurn,damagedMessages,fillLibrary,pathOf} from '../../test/large-library.ts'
import {DesktopDocuments} from '../../apps/server/src/desktop-documents.ts'
import {worldHost} from '../../test/fixtures/world-host.ts'
import {errorReply} from '../server/src/http-errors.ts'
import {wasmDatabase,type WasmDb} from './src/worker/wasm-sql.ts'

// What must hold when SQLite, the disk or the process fails, on the connections of both platforms.
const sqlite3=await sqlite3InitModule()
const file=()=>join(process.env.TAVERN_TEST_ROOT!,randomUUID()+'.sqlite')
const node=(path=':memory:')=>new DatabaseSync(path,{enableForeignKeyConstraints:true,timeout:0}) as unknown as SqlDatabase
const platforms:[string,()=>SqlDatabase][]=[['node',node],['wasm',()=>wasmDatabase(new sqlite3.oo1.DB(':memory:') as unknown as WasmDb)]]

/** The foreign keys that every database in use has, since the first release. Written out: the schema is made from the list that is tested here. */
const released=['stories.root > revisions','revisions.story > stories','revisions.parent > revisions','revisions.derived > revisions','revisions.attempt > attempts',
  'snapshots.revision > revisions','branches.head > revisions','branches.story > stories','branches.fork > revisions','attempts.branch > branches','attempts.base > revisions',
  'attempts.head > revisions','candidates.attempt > attempts','candidates.revision > revisions','jobs.source > revisions','jobs.branch > branches'].sort()

type Moment='before'|'after'
/** A connection on which `fails` can throw before or after any statement that changes something or controls a transaction. */
function breakable(db:SqlDatabase){
  const control={fails:(_sql:string,_moment:Moment):void=>{}}
  const around=<T>(sql:string,run:()=>T)=>{control.fails(sql,'before');const result=run();control.fails(sql,'after');return result}
  const database:SqlDatabase={close:()=>db.close(),exec:sql=>around(sql,()=>db.exec(sql)),prepare(sql){
    const statement=db.prepare(sql),watched=/^PRAGMA integrity|^PRAGMA foreign_key_check/.test(sql)
    return {iterate:(...values)=>statement.iterate(...values),all:(...values)=>statement.all(...values),
      get:(...values)=>watched?around(sql,()=>statement.get(...values)):statement.get(...values),
      run:(...values)=>around(sql,()=>statement.run(...values))}
  }}
  return {database,control,checks:()=>db.prepare('PRAGMA foreign_keys').get()?.foreign_keys}
}
/** Two chats, the first with a branch of its own. */
function library(repo:Repository){
  fillLibrary(repo,2,4)
  repo.write(state=>void fork(state,guardOf(state.branches['chat-0']!),state.branches['chat-0']!.head,'fork-0','Other'))
  addTurn(repo,'fork-0',9)
}
const content=(repo:SqlRepository)=>JSON.stringify(repo.exportRecords().records)

describe.each(platforms)('%s',(_name,open)=>{
  function made(fault?:Fault){
    const connection=breakable(open()),repo=new SqlRepository(connection.database,fault)
    library(repo)
    return {...connection,repo}
  }
  test('a write or read inside another is refused before it touches the connection, and the outer one goes on',()=>{
    const {repo,checks}=made(),records=repo.exportRecords().records
    const inner:Record<string,()=>unknown>={write:()=>repo.write(()=>{}),writeStory:()=>repo.writeStory('chat-0',()=>{}),
      restore:()=>repo.replaceRecords(records),read:()=>repo.read(),export:()=>repo.exportRecords(),remove:()=>repo.removeSession('chat-1'),
      presets:()=>repo.writePresets(()=>{}),story:()=>repo.readStory('chat-0'),window:()=>repo.readMemoryWindow('chat-0',2)}
    for(const [name,run] of Object.entries(inner)){
      repo.write(state=>{
        state.receipts[name]={digest:name,result:name}
        const seen=checks()
        expect(run,name).toThrow('nested-transaction')
        expect(checks(),name).toBe(seen)
      })
      // An aggregate write relies on the checks of SQLite: they must stay on.
      repo.writePersonas(()=>{expect(run,name).toThrow('nested-transaction');expect(checks(),name).toBe(1)})
      expect(checks()).toBe(1)
    }
    expect(Object.keys(repo.read().receipts)).toEqual(Object.keys(inner))
    repo.close()
  })
  test('the error that stopped a write is the one that is reported, also when the rollback fails',()=>{
    for(const operation of ['write','restore','read','remove','presets'] as const){
      const {repo,control,checks}=made(),before=content(repo),{records}=repo.exportRecords()
      control.fails=(sql,moment)=>{
        if(moment==='before'&&/COMMIT/.test(sql))throw Error('disk is full')
        if(moment==='before'&&/ROLLBACK/.test(sql))throw Error('cannot rollback')
      }
      const run={write:()=>addTurn(repo,'chat-0',20),restore:()=>repo.replaceRecords(records.slice(0,0)),read:()=>repo.read(),
        remove:()=>repo.removeSession('chat-1'),presets:()=>repo.writePresets(()=>{})}[operation]
      expect(run,operation).toThrow('disk is full')
      // The failed transaction is still open. What is written or read now would belong to it.
      expect(()=>repo.write(()=>{}),operation).toThrow('database-unsafe')
      expect(()=>repo.read(),operation).toThrow('database-unsafe')
      control.fails=()=>{}
      expect(content(repo),operation).toBe(before)
      addTurn(repo,'chat-0',21)
      expect(checks(),operation).toBe(1)
      expect(damagedMessages(repo.read())).toEqual([])
      repo.close()
    }
  })
  test('no read shows what a failed transaction left behind, and reads inside a write still work',()=>{
    const {repo,control}=made(),reads:Record<string,()=>unknown>={library:()=>repo.readLibrary(),personas:()=>repo.readPersonas(),presets:()=>repo.readPresets(),
      lorebooks:()=>repo.readLorebooks(),head:()=>repo.readMemoryHead('chat-0'),attempt:()=>repo.readAttemptBranch('turn-0-0'),overview:()=>repo.readOverview(),
      story:()=>repo.readStory('chat-0'),references:()=>repo.readMemoryReferences('chat-0','r-chat-0',null)}
    const before=Object.fromEntries(Object.entries(reads).map(([name,read])=>[name,JSON.stringify(read())]))
    control.fails=(sql,moment)=>{if(moment==='before'&&/COMMIT|ROLLBACK/.test(sql))throw Error('disk I/O error')}
    // Written, neither committed nor undone.
    expect(()=>repo.writePersonas(state=>{state.personas.ghost={id:'ghost',current:'ghost-1',created:1,archived:false} as never
      state.personaRevisions['ghost-1']={id:'ghost-1',persona:'ghost',number:1,prior:null,created:1,fields:{name:'Ghost',description:'',placement:'before-character'}} as never})).toThrow()
    expect(()=>addTurn(repo,'chat-0',20)).toThrow()
    for(const [name,read] of Object.entries(reads))expect(read,name).toThrow('database-unsafe')
    control.fails=()=>{}
    for(const [name,read] of Object.entries(reads))expect(JSON.stringify(read()),name).toBe(before[name])
    repo.write(()=>{for(const name of ['library','personas','presets','head','attempt'])expect(JSON.stringify(reads[name]!()),name).toBe(before[name])})
    repo.close()
  })
  test('only a commit that left nothing to undo is reported as unconfirmed',()=>{
    const {repo,control}=made(),code=(run:()=>unknown)=>{try{run()}catch(error){return errorReply(error).body.code}return 'saved'}
    const write=()=>repo.write(state=>{state.receipts['r'+Math.random()]={digest:'d',result:'r'}})
    const fail=(part:RegExp,when:Moment,message:string)=>{control.fails=(sql,moment)=>{if(moment===when&&part.test(sql)){control.fails=()=>{};throw Error(message)}}}
    // Still open, so undone for certain.
    fail(/^COMMIT/,'before','SQLITE_BUSY: database is locked');expect(code(write)).toBe('database-busy')
    fail(/^INSERT/,'before','SQLITE_FULL: database or disk is full');expect(code(write)).toBe('storage-full')
    // Finished, although it said that it failed.
    const count=Object.keys(repo.read().receipts).length
    fail(/^COMMIT/,'after','SQLITE_IOERR_DELETE: disk I/O error');expect(code(write)).toBe('save-unconfirmed')
    expect(Object.keys(repo.read().receipts)).toHaveLength(count+1)
    expect(code(write)).toBe('saved')
    repo.close()
  })
  test('a reply that the database could not save ends with the reason, and the chat keeps what it had',async()=>{
    const connection=breakable(open()),repo=new SqlRepository(connection.database),{control}=connection
    const chat=await worldHost(repo,new DesktopDocuments(join(process.env.TAVERN_TEST_ROOT!,randomUUID())))
    expect(await chat.say('The ferry waits.')).toMatchObject({type:'end',status:'accepted'})
    const texts=async()=>(await chat.view()).history.map(row=>row.text),before=await texts()
    // The message of the owner is saved, then the disk is full.
    let commits=0
    control.fails=(sql,moment)=>{if(moment==='before'&&/^INSERT INTO candidates/.test(sql)&&++commits===1)throw Error('SQLITE_FULL: database or disk is full')}
    expect(await chat.say('It leaves.')).toMatchObject({type:'end',status:'storage-full'})
    expect(commits).toBe(1)
    expect(await texts()).toEqual([...before,'Onward.'])
    // Nothing can be undone any more, not even the attempt be closed.
    let broken=false
    control.fails=(sql,moment)=>{
      if(moment==='before'&&/^INSERT INTO candidates/.test(sql))broken=true
      if(broken&&moment==='before'&&/INSERT|COMMIT|ROLLBACK/.test(sql))throw Error('connection')
    }
    expect(await chat.say('It is gone.')).toMatchObject({type:'end',status:'database-unsafe'})
    await expect(chat.view()).rejects.toThrow('database-unsafe')
    control.fails=()=>{}
    expect((await texts()).filter(text=>/leaves|gone/.test(text))).toEqual([])
    expect(await chat.say('It is back.')).toMatchObject({type:'end',status:'accepted'})
    repo.close()
  })
  test('a transaction that SQLite already undid does not hide the error or stop the next write',()=>{
    const {repo,control,checks}=made(),before=content(repo)
    // As SQLite does by itself after a full disk: the later ROLLBACK then finds no transaction.
    control.fails=(sql,moment)=>{if(moment==='before'&&/^INSERT/.test(sql)){control.fails=()=>{};repo['db'].exec('ROLLBACK');throw Error('disk is full')}}
    expect(()=>addTurn(repo,'chat-0',20)).toThrow('disk is full')
    expect(checks()).toBe(1)
    expect(content(repo)).toBe(before)
    addTurn(repo,'chat-0',20)
    repo.close()
  })
  test('checks that cannot be turned on again: a saved write counts as saved, a failed one keeps its error, and the next write waits',()=>{
    for(const [name,refuse] of [['throws',()=>{throw Error('no memory')}],['does nothing',undefined]] as const){
      const {repo,checks}=made(),raw=repo['db'],exec=raw.exec.bind(raw)
      const off=()=>{raw.exec=sql=>{if(sql!=='PRAGMA foreign_keys=ON')exec(sql);else refuse?.()}}
      // After the commit: the caller must not be told that nothing was saved, or it would send the turn again.
      off()
      expect(repo.write(state=>{state.receipts.saved={digest:'d',result:'r'};return 'done'}),name).toBe('done')
      expect(checks()).toBe(0)
      expect(repo.read().receipts.saved,name).toEqual({digest:'d',result:'r'})
      for(const write of [()=>repo.write(()=>{}),()=>repo.writePersonas(()=>{}),()=>repo.removeSession('chat-1'),()=>repo.replaceRecords([])])
        expect(write,name).toThrow('database-unsafe')
      raw.exec=exec
      // Tried again by itself, with no restart.
      repo.writePersonas(()=>{expect(checks()).toBe(1)})
      // Before the commit.
      const before=content(repo)
      off()
      expect(()=>repo.write(()=>{throw Error('refused')}),name).toThrow('refused')
      raw.exec=exec
      expect(content(repo)).toBe(before)
      addTurn(repo,'chat-0',20)
      expect(checks()).toBe(1)
      repo.close()
    }
  })
  test('a restore that fails at any single statement leaves everything as it was, or everything restored',()=>{
    const target=made()
    const {records}=target.repo.exportRecords()
    addTurn(target.repo,'chat-1',9)
    const before=content(target.repo)
    const old=records.filter(row=>!['campaigns','sessions','sessionConfigurations'].includes(row.table))
    for(const [schema,rows] of [[6,records],[1,old]] as [number,BackupRecord[]][]){
      const seen:string[]=[]
      target.control.fails=(sql,moment)=>{if(moment==='before')seen.push(sql)}
      target.repo.replaceRecords(rows,schema)
      const after=content(target.repo)
      expect(after).not.toBe(before)
      // All parts are there: deletion, insertion, conversion, validation, commit and the checks afterwards.
      for(const part of [/^DELETE/,/^INSERT INTO revisions/,/^PRAGMA integrity_check/,/^PRAGMA foreign_key_check/,/^COMMIT/,/^PRAGMA foreign_keys=ON/])
        expect(seen.some(sql=>part.test(sql)),String(part)).toBe(true)
      if(schema===1)expect(seen.filter(sql=>/^INSERT INTO sessions/.test(sql))).toHaveLength(2)
      const back=JSON.parse(before) as BackupRecord[]
      for(let at=0;at<seen.length;at++)for(const when of ['before','after'] as const){
        target.control.fails=()=>{}
        target.repo.replaceRecords(back)
        let count=0,failed=false
        target.control.fails=(_sql,moment)=>{if(moment===when&&count++===at)throw Error('interrupted')}
        const name=schema+' '+when+' '+at+' '+seen[at]
        try{target.repo.replaceRecords(rows,schema)}catch(error){failed=true;expect((error as Error).message,name).toBe('interrupted')}
        target.control.fails=()=>{}
        // An error that comes with a finished COMMIT is the one case in which it was saved.
        const saved=!failed||seen[at]==='COMMIT'&&when==='after'
        expect(content(target.repo)===(saved?after:before),name).toBe(true)
        expect(target.checks(),name).toBe(1)
      }
    }
    target.repo.close()
  },60_000)
  // Writes trust a check of their own while SQLite's is off, so both have to say the same.
  test('the references a write checks are the foreign keys of the database, also of one made by an older version',()=>{
    const wanted=Object.entries(references).flatMap(([table,links])=>Object.entries(links).map(([key,target])=>table+'.'+key+' > '+target)).sort()
    expect(wanted).toEqual(released)
    const installed=(db:SqlDatabase)=>db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().flatMap(({name})=>
      db.prepare('PRAGMA foreign_key_list('+String(name)+')').all().map(row=>{
        expect(row).toMatchObject({to:'id',on_update:'NO ACTION',on_delete:'NO ACTION'})
        return String(name)+'.'+String(row.from)+' > '+String(row.table)
      })).sort()
    const {repo}=made(),db=repo['db'],sql=db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?")
    expect(installed(db)).toEqual(wanted)
    for(const [table,links] of Object.entries(references))for(const key of Object.keys(links)){
      // The column that SQLite compares is the field of the record that the write looks at.
      expect(sql.get(table)!.sql).toContain(key+" TEXT GENERATED ALWAYS AS (json_extract(data, '$."+key+"')) STORED REFERENCES "+links[key as keyof typeof links]+'(id) DEFERRABLE INITIALLY DEFERRED')
    }
    // Version 1, as it was first released: only the story tables.
    const oldest=open()
    for(const table of ['stories','branches','revisions','snapshots','attempts','candidates','receipts','jobs','memories'])
      oldest.exec('CREATE TABLE '+table+'(id TEXT PRIMARY KEY, data TEXT NOT NULL CHECK(json_valid(data))'+released.filter(row=>row.startsWith(table+'.')).map(row=>{
        const [,key,target]=/\.(\w+) > (\w+)/.exec(row)!
        return ', '+key+" TEXT GENERATED ALWAYS AS (json_extract(data, '$."+key+"')) STORED REFERENCES "+target+'(id) DEFERRABLE INITIALLY DEFERRED'
      }).join('')+') STRICT')
    oldest.exec('CREATE INDEX ancestry ON revisions(story,parent); CREATE UNIQUE INDEX once_per_attempt ON revisions(attempt); PRAGMA user_version=1')
    const upgraded=new SqlRepository(oldest)
    expect(installed(oldest)).toEqual(wanted)
    upgraded.close();repo.close()
  })
  test('a write accepts and refuses the same values of a reference as SQLite',()=>{
    const {repo}=made(),db=repo['db'],records=repo.exportRecords().records
    const refused=(run:()=>void)=>{try{run();return false}catch{return true}}
    for(const [table,links] of Object.entries(references) as [keyof typeof references,Record<string,string>][])for(const [key,target] of Object.entries(links)){
      const record=records.find(row=>row.table===table)!,exists=records.find(row=>row.table===target&&row.id!==JSON.parse(record.data)[key])!.id
      for(const [value,wrong] of [[exists,false],[null,false],[undefined,false],['nowhere',true],['',true],[exists+' ',true],[exists.toUpperCase(),true],[7,true],[false,true],[{id:exists},true],[[exists],true]] as const){
        const data=JSON.stringify({...JSON.parse(record.data),[key]:value}),name=table+'.'+key+' = '+JSON.stringify(value)
        db.exec('BEGIN')
        // Two revisions of one attempt break another rule.
        db.exec('DROP INDEX once_per_attempt')
        db.prepare('UPDATE '+table+' SET data=? WHERE id=?').run(data,record.id)
        expect(refused(()=>checkReferences(db,[{table,data}])),name).toBe(wrong)
        expect(db.prepare('PRAGMA foreign_key_check('+table+')').all().length>0,name).toBe(wrong)
        expect(refused(()=>db.exec('COMMIT')),name+' at the commit').toBe(wrong)
        if(wrong)db.exec('ROLLBACK')
        else{db.prepare('UPDATE '+table+' SET data=? WHERE id=?').run(record.data,record.id);db.exec('CREATE UNIQUE INDEX once_per_attempt ON revisions(attempt)')}
      }
    }
    repo.close()
  })
  test('records that point to nothing are refused, whichever reference it is',()=>{
    const {repo,checks}=made(),{records}=repo.exportRecords(),before=content(repo)
    const db=repo['db'],links=db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().flatMap(({name})=>
      db.prepare('PRAGMA foreign_key_list('+String(name)+')').all().map(row=>[String(name),String(row.from)] as const))
    expect(links).toHaveLength(16)
    for(const [table,key] of links){
      const at=records.findIndex(row=>row.table===table)
      const lost=records.map((row,index)=>index===at?{...row,data:JSON.stringify({...JSON.parse(row.data),[key]:'nowhere'})}:row)
      expect(()=>repo.replaceRecords(lost),table+'.'+key).toThrow('integrity')
    }
    // A record whose owner is missing: every message of a chat without the chat.
    for(const table of ['stories','branches','attempts'])
      expect(()=>repo.replaceRecords(records.filter(row=>row.table!==table)),table).toThrow('integrity')
    expect(content(repo)).toBe(before)
    expect(checks()).toBe(1)
    repo.close()
  })
  test('a restored library is the same word for word, and its branches stay apart',()=>{
    const {repo}=made(),{records}=repo.exportRecords(),state=repo.read()
    const target=new SqlRepository(open())
    target.replaceRecords(records)
    expect(target.exportRecords().records).toEqual(records)
    expect(damagedMessages(target.read())).toEqual([])
    addTurn(target,'fork-0',10);addTurn(target,'chat-1',10)
    const after=target.read()
    expect(damagedMessages(after)).toEqual([])
    expect(pathOf(after,'chat-0')).toEqual(pathOf(state,'chat-0'))
    expect(pathOf(after,'fork-0').slice(0,-2)).toEqual(pathOf(state,'fork-0'))
    expect(target['db'].prepare('PRAGMA foreign_key_check').all()).toEqual([])
    repo.close();target.close()
  })
})

// The phone holds its files for one connection alone, so only the desktop can meet another one.
describe('another connection to the same file',()=>{
  test('a write or restore that finds the file busy saves nothing, says so and works afterwards',()=>{
    const path=file(),repo=new SqlRepository(node(path)),other=node(path)
    library(repo)
    const before=content(repo),{records}=repo.exportRecords()
    const checks=()=>repo['db'].prepare('PRAGMA foreign_keys').get()?.foreign_keys
    // A writer stops it at the start, a reader only at the commit.
    for(const hold of [()=>other.exec('BEGIN IMMEDIATE'),()=>{other.exec('BEGIN');other.prepare('SELECT count(*) FROM stories').get()}]){
      hold()
      expect(()=>repo.write(state=>{state.receipts.a={digest:'a',result:'a'}})).toThrow('locked')
      expect(()=>repo.replaceRecords(records.filter(row=>row.table==='campaigns'))).toThrow('locked')
      other.exec('ROLLBACK')
      expect(checks()).toBe(1)
      expect(content(repo)).toBe(before)
      addTurn(repo,'chat-1',30)
      repo.replaceRecords(records)
    }
    other.close();repo.close()
  })
  test('sees a restore as a whole or not at all, and two writers do not undo each other',()=>{
    const path=file()
    let look=()=>{}
    const repo=new SqlRepository(node(path),stage=>{if(stage==='beforeCommit')look()}),second=new SqlRepository(node(path))
    library(repo)
    const old=content(second),{records}=repo.exportRecords()
    addTurn(repo,'chat-1',9)
    const longer=content(second)
    let seen=''
    look=()=>{seen=content(second);expect(()=>second.write(()=>{})).toThrow('locked')}
    repo.replaceRecords(records)
    look=()=>{}
    expect(seen).toBe(longer)
    expect(content(second)).toBe(old)
    for(let i=40;i<46;i++)addTurn(i%2?repo:second,'chat-'+(i%3?0:1),i)
    expect(content(second)).toBe(content(repo))
    expect(damagedMessages(second.read())).toEqual([])
    expect(Object.keys(second.read().attempts).filter(id=>/-4\d$/.test(id))).toHaveLength(6)
    second.close();repo.close()
  })
  test('a process killed during a restore leaves the old library, or the whole new one after the commit',async()=>{
    const url=(path:string)=>JSON.stringify(pathToFileURL(fileURLToPath(new URL(path,import.meta.url))).href)
    const stages=[['DELETE FROM revisions',false],['INSERT INTO revisions',false],['INSERT INTO sessions',false],['PRAGMA integrity_check',false],['PRAGMA foreign_key_check',false],
      ['COMMIT',false],['PRAGMA foreign_keys=ON',true]] as const
    await Promise.all(stages.map(async([stage,saved])=>{
      const path=file(),repo=new SqlRepository(node(path))
      library(repo)
      const before=content(repo),kept=repo.exportRecords().records
      repo.close()
      // The records of schema 1: they pass through the conversion too. The small cache makes SQLite write to the file before the commit.
      const child=spawn(process.execPath,['--import','tsx','--input-type=module','-e',`
        import {DatabaseSync} from 'node:sqlite'
        import {SqlRepository} from ${url('../../packages/database/src/repository.ts')}
        const db=new DatabaseSync(${JSON.stringify(path)},{enableForeignKeyConstraints:true})
        db.exec('PRAGMA cache_size=2')
        let armed=false
        const die=sql=>{if(armed&&sql.startsWith(${JSON.stringify(stage)})){process.stdout.write('reached');process.kill(process.pid,'SIGKILL');for(;;);}}
        const repo=new SqlRepository({close:()=>db.close(),exec:sql=>{die(sql);db.exec(sql)},prepare:sql=>{
          const s=db.prepare(sql)
          return {all:(...v)=>s.all(...v),iterate:(...v)=>s.iterate(...v),get:(...v)=>{die(sql);return s.get(...v)},run:(...v)=>{const r=s.run(...v);die(sql);return r}}}})
        const records=repo.exportRecords().records.filter(row=>!['campaigns','sessions','sessionConfigurations'].includes(row.table))
        for(const row of records)if(row.table==='stories')row.data=JSON.stringify({...JSON.parse(row.data),title:'Restored'})
        armed=true
        repo.replaceRecords(records,1)
        process.stdout.write('finished')`],{cwd:fileURLToPath(new URL('../../',import.meta.url)),stdio:['ignore','pipe','pipe']})
      let output=''
      child.stdout.on('data',data=>{output+=data});child.stderr.on('data',data=>{output+=data})
      await once(child,'close')
      expect(output,stage).toBe('reached')
      const opened=new SqlRepository(node(path)),state=opened.read()
      if(saved)expect(Object.values(state.stories).map(row=>row.title),stage).toEqual(['Restored','Restored'])
      else expect(content(opened)===before,stage).toBe(true)
      expect(opened.exportRecords().records).toHaveLength(kept.length)
      expect(damagedMessages(state),stage).toEqual([])
      addTurn(opened,'chat-0',50)
      opened.close()
    }))
  },60_000)
})
