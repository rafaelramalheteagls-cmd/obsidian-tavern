import {expect,test} from 'vitest'
import {MemoryRepository} from '@tavern/database'
import {EngineManager} from './src/engine.ts'
import {ChronicleService} from './src/chronicles.ts'
import {Narrative} from './src/index.ts'
import {engineFixture} from '../../test/fixtures/engine-reference.ts'
import {nodeRegexSandbox} from './src/regex-sandbox.ts'

const create={name:'Harbor',pattern:'wind',replacement:'<b>$1</b>',flags:'giu',enabled:true,
  min:null,max:3,placement:[2],edit:false}
const row={id:'a',scriptName:'Original',findRegex:'plain',replaceString:'\r\nold ',placement:[1],
  future:{values:['β',2]},markdownOnly:true,promptOnly:false,substituteRegex:0}
const scripts=[row,{id:'bad',unmapped:42},{...row,id:'b',findRegex:'/x/z'},
  {...row,id:'c',substituteRegex:1},null,{...row,id:'dup'},{id:'dup'},'unknown']
function imported(rows:unknown[]=scripts){
  const repo=new MemoryRepository(),engine=new EngineManager(repo,Date.now,nodeRegexSandbox)
  const data=JSON.parse(engineFixture.toString())
  data.extensions.regex_scripts=rows
  const {ticket}=engine.stage('owner',Buffer.from(JSON.stringify(data)))
  const editor=engine.confirm('owner',{ticket,name:'Harbor'})
  return {repo,engine,editor,base:editor.base}
}

test('patches by identity without normalizing untouched bytes, opaque rows or prompt input',()=>{
  const {repo,engine,base,editor}=imported()
  const original=repo.readPresets().presetRevisions[base.revision]!
  const saved=engine.saveRegex({base,remove:[],rows:[
    {id:'a',changes:{name:'Revised',edit:true,enabled:false}},{id:'b'},{id:'c'},{create}
  ]})
  const records=repo.readPresets().presetRevisions
  expect(records[base.revision]).toEqual(original)
  const copy=records[saved.base.revision]!
  expect(copy.source).toEqual(original.source)
  expect(copy.provenance).toEqual(original.provenance)
  expect(saved.draft).toEqual(editor.draft)
  expect(copy.regexStudio?.scripts.slice(0,8)).toEqual([{...row,scriptName:'Revised',runOnEdit:true,disabled:true},...scripts.slice(1)])
  const viewed=engine.inspectRegex(saved.base)
  expect(viewed.rules.map(rule=>rule.authored)).toEqual([false,false,false,true])
  expect(viewed.rules.at(-1)).toMatchObject(create)
  const id=viewed.rules.at(-1)!.id
  const next=engine.saveRegex({base:saved.base,rows:[{id},{id:'a'},{id:'c'}],remove:['b']})
  expect(engine.inspectRegex(next.base).rules.map(rule=>rule.id)).toEqual([id,'a','c'])
  expect(repo.readPresets().presetRevisions[next.base.revision]!.regexStudio!.scripts.filter(
    s=>!s||typeof s!=='object'||Array.isArray(s)||![id,'a'].includes(String(s.id)))).toEqual([scripts[1],...scripts.slice(3)])
  expect(engine.inspectRegex(saved.base)).toEqual(viewed)
  const restored=engine.restore({base:next.base,source:saved.base.revision})
  expect(engine.inspectRegex(restored.base)).toEqual(viewed)
})

test('duplicates stored rows with a fresh identity, retaining safe fields even if the original is removed',()=>{
  const {repo,engine,base}=imported()
  const saved=engine.saveRegex({base,remove:['a'],rows:[{copy:'a',changes:{name:'Copy'}},{id:'b'},{id:'c'}]})
  const copy=engine.inspectRegex(saved.base).rules[0]!
  expect(copy.authored).toBe(true)
  expect(copy.id).not.toBe('a')
  expect(repo.readPresets().presetRevisions[saved.base.revision]!.regexStudio!.scripts[copy.index])
    .toEqual({...row,id:copy.id,scriptName:'Copy'})
})

test('reorders editable rows across protected rows and preserves opaque rows through explicit deletions',()=>{
  const [,malformed,protectedFlags,protectedScope,opaqueNull,collision,collisionSibling,opaqueText]=scripts
  const d={...row,id:'d'},e={...row,id:'e'}
  const initial=[malformed,row,protectedFlags,opaqueNull,d,collision,collisionSibling,protectedScope,e,opaqueText]
  const {repo,engine,base}=imported(initial)
  const revision=(id:string)=>repo.readPresets().presetRevisions[id]!
  const before=revision(base.revision)
  const moved=engine.saveRegex({base,rows:['e','b','a','c','d'].map(id=>({id})),remove:[]})
  const movedRows=[malformed,e,protectedFlags,opaqueNull,row,collision,collisionSibling,protectedScope,d,opaqueText]
  expect(revision(moved.base.revision).regexStudio?.scripts).toEqual(movedRows)
  const saved=engine.saveRegex({base:moved.base,rows:['d','c','e'].map(id=>({id})),remove:['a','b']})
  expect(revision(saved.base.revision).regexStudio?.scripts)
    .toEqual([malformed,d,opaqueNull,collision,collisionSibling,protectedScope,e,opaqueText])
  expect(engine.inspectRegex(saved.base).rules.map(rule=>[rule.id,rule.protected]))
    .toEqual([['d',false],['c',true],['e',false]])
  const cleared=engine.saveRegex({base:saved.base,rows:[],remove:['d','c','e']})
  expect(revision(cleared.base.revision).regexStudio?.scripts)
    .toEqual([malformed,opaqueNull,collision,collisionSibling,opaqueText])
  expect(revision(moved.base.revision).regexStudio?.scripts).toEqual(movedRows)
  expect(revision(base.revision)).toEqual(before)
})

test('rejects ambiguous, incomplete, unsafe, malformed or protected patches atomically',()=>{
  const {repo,engine,base}=imported()
  const before=repo.readPresets()
  const a={id:'a'},b={id:'b'},c={id:'c'}
  const reject=(rows:unknown[],remove:string[]=[])=>expect(()=>engine.saveRegex({base,rows,remove})).toThrow()
  reject([a,b])
  reject([a,b,c,a])
  reject([a,b,c],['a'])
  reject([a,b,c],['dup'])
  reject([a,b,c,{id:'bad'}])
  reject([a,b,c,{copy:'dup',changes:{}}])
  reject([a,b,c,{copy:'b',changes:{}}])
  reject([a,c,b])
  reject([a,{...b,changes:{name:'x'}},c])
  for(const changes of [{flags:'gg'},{pattern:'a\nb'},{pattern:'abc\\',flags:'g'},{pattern:'/literal/'},
    {min:6,max:5},{replacement:'x'.repeat(11265)},{placement:[1,1]},{enabled:1},{promptOnly:true},
    {name:'Bearer '+'x'.repeat(16)}])reject([{...a,changes},b,c])
  reject([a,b,c,{create:{...create,authored:false}}])
  expect(repo.readPresets()).toEqual(before)
})

test('only the current unarchived head accepts a write and session and campaign pins never move',()=>{
  const repo=new MemoryRepository(),engine=new EngineManager(repo,Date.now,nodeRegexSandbox)
  const {base}=engine.create({name:'Native'})
  const chronicles=new ChronicleService(new Narrative(repo,()=>42),()=>true,()=>true)
  const campaign=chronicles.campaign({title:'Harbor',description:'',cover:null,character:null,defaultCharacterRevision:null,defaultPersonaRevision:null})
  const target=engine.bindings().campaigns.find(item=>item.id===campaign.id)!
  const binding={...base,order:'default',strategy:'native'}
  engine.bind({kind:'campaign',target:target.id,expected:target.expected,binding})
  chronicles.create('owner',{key:'session',title:'Harbor',campaign:campaign.id,provider:null,opening:{kind:'empty'}})
  const pinned=engine.bindings()
  expect(pinned.sessions.some(s=>s.binding?.revision===base.revision)).toBe(true)
  const patch={base,rows:[{create}],remove:[]}
  const saved=engine.saveRegex(patch)
  expect(()=>engine.saveRegex(patch)).toThrow('stale')
  const archived=engine.archive({base:saved.base,archived:true})
  expect(()=>engine.saveRegex({...patch,base:archived.base})).toThrow('archived-preset')
  expect(engine.read(base).history).toHaveLength(3)
  expect(engine.inspectRegex(base).rules).toEqual([])
  expect(engine.bindings()).toEqual(pinned)
})
