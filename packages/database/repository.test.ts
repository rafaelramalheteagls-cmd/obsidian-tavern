import { test, describe, expect } from 'vitest'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { move, snapshot, type Repository, type State } from '@tavern/core'
import { MemoryRepository, SqliteRepository, recover, restore, type Fault } from './src/index.ts'
import { SqlRepository, type SqlDatabase } from './src/repository.ts'

// Only the SqlDatabase surface, as the Android WASM adapter will provide it.
function portable(path:string):SqlDatabase{
  const db=new DatabaseSync(path,{enableForeignKeyConstraints:true})
  return {exec:sql=>{db.exec(sql)},close:()=>db.close(),prepare(sql){
    const statement=db.prepare(sql)
    return {run:(...p)=>({changes:statement.run(...p).changes}),get:(...p)=>statement.get(...p),all:(...p)=>statement.all(...p),iterate:(...p)=>statement.iterate(...p)}
  }}
}

const file = () => join(process.env.TAVERN_TEST_ROOT!, randomUUID()+'.sqlite')
const root = { branch:'main', head:'root', epoch:0 }
function seed(s: State) {
  s.stories.one = { id:'one',title:'Test',root:'root',created:1,version:1 }
  s.branches.main = { ...root, story:'one', name:'Main', fork:'root', source:null }
  s.revisions.root = { id:'root',story:'one',parent:null,derived:null,slot:'0',actor:'system',
    role:'system',kind:'root',text:'',at:1,attempt:null }
  s.snapshots.root = snapshot('root',10)
  s.attempts.run = { ...root, id:'run',owner:'a',mode:'normal',base:'root',target:null,
    status:'running',prefix:'',reason:'',profile:'mock',created:1 }
}
function publish(s: State) {
  if (s.receipts.operation) return s.receipts.operation.result
  s.revisions.a = {...s.revisions.root!,id:'a',slot:'1',role:'assistant',actor:'guide',parent:'root',
    kind:'normal',text:'[spend 3]',attempt:'run'}
  s.snapshots.a = snapshot('a',7)
  s.attempts.run!.status = 'accepted'
  s.candidates.run = { attempt:'run',text:'[spend 3]',revision:'a' }
  s.receipts.operation = {digest:'same',result:'a'}
  move(s,root,'a')
  return 'a'
}
for (const kind of ['memory','sqlite','portable']) describe('T03 '+kind, () => {
  const make = (fault?:Fault):Repository => kind === 'memory' ? new MemoryRepository(fault) :
    kind === 'portable' ? new SqlRepository(portable(file()),fault) : new SqliteRepository(file(),fault)
  test('atomic receipt, revision, job, snapshot and epoch', () => {
    const repo = make()
    repo.write(seed)
    repo.write(publish)
    const published = repo.read()
    expect(repo.write(publish)).toBe('a')
    expect(repo.read()).toEqual(published)
    expect(published.snapshots.a?.coins).toBe(7)
    expect(published.jobs['main:1']?.status).toBe('pending')
    expect(() => repo.write(s => move(s,root,'a'))).toThrow('stale')
    expect(() => repo.write(s => {s.snapshots.a = snapshot('a',8)})).toThrow('immutable')
    expect(() => repo.write(s => {s.branches.main = {...s.branches.main!,head:'root'}})).toThrow('invalid-epoch')
    expect(repo.read()).toEqual(published)
    repo.close()
  })
  test.each(['beforeSnapshot','beforeCommit','afterCommit'])('fault at %s', stage => {
    let armed = false
    const repo = make(point => {if (armed && point === stage) throw Error('fault')})
    repo.write(seed)
    const before = repo.read()
    armed = true
    expect(() => repo.write(publish)).toThrow('fault')
    armed = false
    if (stage !== 'afterCommit') expect(repo.read()).toEqual(before)
    else expect(repo.read().branches.main?.head).toBe('a')
    repo.write(publish)
    expect(repo.read().branches.main?.epoch).toBe(1)
    repo.close()
  })
})
test('T03 migration, backup restore, actual reopen, restart and future-version refusal', () => {
  const db = file(), backup = file(), restored = file()
  let repo = new SqliteRepository(db)
  repo.write(seed)
  repo.backup(backup)
  repo.write(publish)
  const accepted = repo.read()
  repo.close()
  repo = new SqliteRepository(db)
  expect(repo.read()).toEqual(accepted)
  repo.close()
  restore(backup,restored)
  expect(() => restore(backup,restored)).toThrow()
  repo = new SqliteRepository(restored)
  recover(repo)
  expect(repo.read().attempts.run?.status).toBe('interrupted')
  expect(repo.read().branches.main?.head).toBe('root')
  repo.close()
  const conn = new DatabaseSync(restored)
  conn.exec('PRAGMA user_version = 99')
  conn.close()
  expect(() => new SqliteRepository(restored)).toThrow('unsupported-version')
  const check = new DatabaseSync(restored)
  expect(check.prepare('pragma user_version').get()?.user_version).toBe(99)
  check.close()
})
test('a write touches only the rows it changed, also those a backup stored with other spacing', () => {
  const path = file(), written:string[] = [], db = portable(path)
  const repo = new SqlRepository({...db,prepare(sql){
    const statement = db.prepare(sql)
    return {...statement,run:(...values)=>{written.push(sql.split(' ').slice(0,3).join(' '));return statement.run(...values)}}
  }})
  repo.write(seed)
  const {records} = repo.exportRecords()
  repo.replaceRecords(records.map(row=>({...row,data:JSON.stringify(JSON.parse(row.data),null,1)})))
  const before = repo.read()
  written.length = 0
  repo.write(()=>{})
  expect(written).toEqual([])
  expect(repo.read()).toEqual(before)
  // Validation still compares with the stored row, whatever its spacing.
  expect(() => repo.write(s => {s.snapshots.root = snapshot('root',9)})).toThrow('immutable')
  expect(() => repo.write(s => {(s.revisions.root as {text:string}).text = 'x'})).toThrow('immutable')
  expect(() => repo.write(s => {delete s.receipts.none;delete s.attempts.run})).toThrow('record-removed')
  expect(() => repo.write(s => {s.branches.main = {...s.branches.main!,epoch:4}})).toThrow('invalid-epoch')
  expect(repo.read()).toEqual(before)
  repo.write(publish)
  expect(repo.read().branches.main?.head).toBe('a')
  repo.close()
})
test('a write and a restore check references once before the commit, and the connection checks them again after', () => {
  const db = portable(file()), during:unknown[] = []
  const checks = () => db.prepare('PRAGMA foreign_keys').get()?.foreign_keys
  let broken = false
  const repo = new SqlRepository(db,point => {
    if (point !== 'beforeCommit') return
    during.push(checks())
    if (broken) throw Error('fault')
  })
  repo.write(seed)
  const before = repo.read(), {records} = repo.exportRecords()
  repo.replaceRecords(records)
  expect(during).toEqual([0,0])
  expect(checks()).toBe(1)
  // A record that points to nothing is refused, and nothing of the attempt stays.
  const lost = records.map(row => row.table === 'branches' ? {...row,data:JSON.stringify({...JSON.parse(row.data),fork:'nowhere'})} : row)
  expect(() => repo.replaceRecords(lost)).toThrow('integrity')
  expect(checks()).toBe(1)
  // Validation refuses this one before the references are checked.
  const {main} = before.branches
  expect(() => repo.write(s => {publish(s);s.revisions.a = {...s.revisions.a!,attempt:'nowhere'}})).toThrow()
  expect(repo.read().branches.main).toEqual(main)
  expect(checks()).toBe(1)
  broken = true
  expect(() => repo.write(publish)).toThrow('fault')
  expect(checks()).toBe(1)
  expect(repo.read()).toEqual(before)
  repo.close()
})
test('a write to one story keeps the validation, undoes failures and cannot reach another story', () => {
  let stage = ''
  const repo = new SqlRepository(portable(file()),point => {if (point === stage) throw Error('fault')})
  repo.write(seed)
  repo.write(s => {
    s.stories.two = {...s.stories.one!,id:'two',root:'root2'}
    s.revisions.root2 = {...s.revisions.root!,id:'root2',story:'two'}
    s.snapshots.root2 = snapshot('root2',10)
    s.branches.other = {...s.branches.main!,branch:'other',story:'two',head:'root2',fork:'root2'}
    s.receipts.taken = {digest:'d',result:'r'}
  })
  const before = repo.read()
  expect(repo.readStory('main').receipts).toEqual({})
  expect(repo.readStory('main',['taken','none']).receipts).toEqual({taken:before.receipts.taken})
  expect([repo.readAttemptBranch('run'),repo.readAttemptBranch('none')]).toEqual(['main',undefined])
  const refused:[(s:State)=>void,string|RegExp][] = [
    [s => {s.snapshots.root = snapshot('root',8)},'immutable'],
    [s => {delete s.attempts.run},'record-removed'],
    [s => {s.branches.main = {...s.branches.main!,epoch:4}},'invalid-epoch'],
    // Records of the other story are not there; one with a taken id is not overwritten.
    [s => {expect(s.revisions.root2).toBeUndefined();s.branches.main = {...s.branches.main!,head:'root2'}},'invalid-branch'],
    [s => {s.revisions.root2 = {...s.revisions.root!,id:'root2',parent:'root',slot:'x'};s.snapshots.root2 = snapshot('root2',1)},/UNIQUE/],
    [s => {s.receipts.taken = {digest:'new',result:'new'}},/UNIQUE/],
    [s => {s.revisions.stray = {...s.revisions.root!,id:'stray',story:'two',parent:'root2'};s.snapshots.stray = snapshot('stray',1)},'invalid-parent']
  ]
  for (const [change,code] of refused) {
    expect(() => repo.writeStory('main',change)).toThrow(code)
    expect(repo.read()).toEqual(before)
  }
  for (stage of ['beforeSnapshot','beforeCommit']) expect(() => repo.writeStory('main',publish,['operation'])).toThrow('fault')
  stage = ''
  expect(repo.read()).toEqual(before)
  expect(repo.writeStory('main',publish,['operation'])).toBe('a')
  const after = repo.read()
  expect(after.branches.main?.head).toBe('a')
  expect(repo.writeStory('main',publish,['operation'])).toBe('a')
  expect(repo.read()).toEqual(after)
  expect(after.branches.other).toEqual(before.branches.other)
  repo.close()
})
test('a library whose messages run in a circle does not open and is not restored', () => {
  const path = file(), repo = new SqliteRepository(path)
  repo.write(seed)
  // root, then one, two and three in a line, and four beside three.
  repo.write(s => {
    for (const [id,parent] of [['one','root'],['two','one'],['three','two'],['four','two']] as const) {
      s.revisions[id] = {...s.revisions.root!,id,parent,slot:id}
      s.snapshots[id] = snapshot(id,1)
    }
  })
  const {records} = repo.exportRecords(), before = repo.read()
  const moved = (parents:Record<string,string>) => records.map(row => row.table === 'revisions' && parents[row.id]
    ? {...row,data:JSON.stringify({...JSON.parse(row.data) as object,parent:parents[row.id]})} : row)
  for (const circle of [{one:'one'},{one:'two'},{one:'three'},{three:'four',four:'three'}]) {
    expect(() => repo.replaceRecords(moved(circle)),JSON.stringify(circle)).toThrow('invalid-lineage')
    expect(repo.read()).toEqual(before)
    const damaged = file(), db = new DatabaseSync(damaged)
    repo.backup(damaged+'.copy')
    db.close()
    const copy = new DatabaseSync(damaged+'.copy')
    for (const [id,parent] of Object.entries(circle)) copy.prepare("UPDATE revisions SET data=json_set(data,'$.parent',?) WHERE id=?").run(parent,id)
    copy.close()
    expect(() => new SqliteRepository(damaged+'.copy'),JSON.stringify(circle)).toThrow('invalid-lineage')
  }
  // Another shape without a circle is still fine.
  repo.replaceRecords(moved({three:'root',four:'three'}))
  expect(repo.read().revisions.four?.parent).toBe('three')
  repo.close()
})
test('starting again writes only when a reply was interrupted', () => {
  const path = file(), ran:string[] = [], db = portable(path)
  const repo = new SqlRepository({...db,exec(sql){ran.push(sql);db.exec(sql)}})
  repo.write(seed)
  ran.length = 0
  const state = recover(repo)
  expect(state.attempts.run).toMatchObject({status:'interrupted',reason:'restart',prefix:''})
  expect(state).toEqual(repo.read())
  expect(ran.filter(sql => sql === 'BEGIN IMMEDIATE')).toHaveLength(1)
  ran.length = 0
  expect(recover(repo)).toEqual(state)
  expect(ran).toEqual(['BEGIN','COMMIT'])
  repo.close()
})
