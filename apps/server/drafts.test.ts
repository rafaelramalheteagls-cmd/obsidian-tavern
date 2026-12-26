import {expect,test} from 'vitest'
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {MemoryRepository} from '@tavern/database'
import {DesktopDocuments} from './src/desktop-documents.ts'
import {Drafts} from './src/drafts.ts'
import {Narrative} from './src/index.ts'

test('the text being written waits in its own file, one per branch, until it is a message',()=>{
  const root=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'drafts-')),repo=new MemoryRepository(),documents=new DesktopDocuments(root)
  const app=new Narrative(repo,Date.now),chat=(key:string)=>app.createSession('owner',{key,title:key})
  const first=chat('one'),second=chat('two'),none=()=>[]
  const drafts=new Drafts(repo,documents),before=JSON.stringify(repo.read())
  drafts.save({branch:first,text:' Half a thought \n'})
  drafts.save({branch:second,text:'Sent words',sent:'u-op-1'})
  // Closing and opening the app brings both back.
  const again=new Drafts(repo,documents)
  expect(again.read(first,none)).toEqual({text:' Half a thought \n'})
  expect(again.read(second,none)).toEqual({text:'Sent words'})
  expect(again.read(second,()=>[{id:'u-op-1'}])).toEqual({text:''})
  expect(again.read('unknown',none)).toEqual({text:''})
  expect(()=>again.save({branch:'unknown',text:'x'})).toThrow()
  expect(()=>again.save({branch:first,text:'x'.repeat(32_001)})).toThrow()
  expect(JSON.stringify(repo.read())).toBe(before)
  again.save({branch:second,text:''})
  expect(Object.keys(JSON.parse(readFileSync(join(root,'drafts.json'),'utf8')) as object)).toEqual([first])
  // The text of a chat that is gone leaves with the next save, and a damaged file is no obstacle.
  new Drafts(new MemoryRepository(),documents)
  const other=new MemoryRepository(),kept=new Narrative(other,Date.now).createSession('owner',{key:'three',title:'three'})
  new Drafts(other,documents).save({branch:kept,text:'New'})
  expect(Object.keys(JSON.parse(readFileSync(join(root,'drafts.json'),'utf8')) as object)).toEqual([kept])
  writeFileSync(join(root,'drafts.json'),'{oops')
  expect(new Drafts(repo,documents).read(first,none)).toEqual({text:''})
})
