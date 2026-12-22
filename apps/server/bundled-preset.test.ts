import {expect,test} from 'vitest'
import {MemoryRepository} from '@tavern/database'
import {nodeTransport} from '@tavern/provider-gateway/node'
import {unfiledCampaign,type Repository} from '@tavern/core'
import {installBundledPreset} from './src/bundled-preset.ts'
import {createHost} from './src/host.ts'
import type {DocumentStore} from './src/platform.ts'
import {PresetLibrary} from './src/presets.ts'

function memoryDocuments():DocumentStore{
  const files=new Map<string,string>()
  return {read:name=>files.get(name)??null,write:(name,text)=>{files.set(name,text)},
    create:(name,text)=>{if(files.has(name))throw Error('exists');files.set(name,text)},
    exists:name=>files.has(name),remove:name=>{files.delete(name)}}
}
const file=(content:string)=>JSON.stringify({temperature:.8,
  prompts:[{identifier:'main',name:'Main',role:'system',content},{identifier:'chatHistory',name:'History',marker:true}],
  prompt_order:[100000,100001].map(character_id=>({character_id,order:['main','chatHistory'].map(identifier=>({identifier,enabled:true}))}))})
const names=(repo:Repository)=>Object.values(repo.readPresets!().presets).map(item=>item.name)
const standard=(repo:Repository)=>repo.read().campaigns[unfiledCampaign]?.defaultPreset

test('a fresh install gets the bundled preset once, as the preset of new chats',()=>{
  const repo=new MemoryRepository(),documents=memoryDocuments()
  installBundledPreset(repo,documents,file('One.'))
  expect(names(repo)).toEqual(['Obsidian'])
  const [preset]=Object.values(repo.readPresets().presets)
  expect(standard(repo)).toEqual({preset:preset!.id,revision:preset!.revision,order:'100001',strategy:'native'})
  installBundledPreset(repo,documents,file('One.'))
  expect(names(repo)).toEqual(['Obsidian'])
})

test('a choice the owner already made is kept, including no preset',()=>{
  const repo=new MemoryRepository(),documents=memoryDocuments()
  installBundledPreset(repo,documents,file('One.'))
  repo.write(state=>{state.campaigns[unfiledCampaign]!.defaultPreset=null})
  installBundledPreset(repo,documents,file('Two.'))
  expect(names(repo)).toHaveLength(2)
  expect(standard(repo)).toBeNull()
})

test('a deleted preset does not come back when the app opens again',()=>{
  const repo=new MemoryRepository(),documents=memoryDocuments()
  installBundledPreset(repo,documents,file('One.'))
  repo.writePresets(state=>{for(const item of Object.values(state.presets))state.presets[item.id]={...item,deleted:true}})
  installBundledPreset(repo,documents,file('One.'))
  expect(Object.values(repo.readPresets().presets).filter(item=>!item.deleted)).toHaveLength(0)
})

test('the same preset already imported by the owner is used, not copied',()=>{
  const repo=new MemoryRepository(),library=new PresetLibrary(repo)
  const own=library.save('Mine',library.stage(new TextEncoder().encode(file('One.'))))
  installBundledPreset(repo,memoryDocuments(),file('One.'))
  expect(names(repo)).toEqual(['Mine'])
  expect(standard(repo)?.preset).toBe(own.id)
})

test('a bad bundled file never stops the app, and no file changes nothing',()=>{
  const repo=new MemoryRepository(),documents=memoryDocuments()
  installBundledPreset(repo,documents,'not json')
  installBundledPreset(repo,documents,undefined)
  expect(names(repo)).toEqual([])
  expect(standard(repo)).toBeUndefined()
})

test('the first run guide still opens, and new chats use the preset',async()=>{
  const repo=new MemoryRepository(),documents=memoryDocuments()
  const host=createHost(repo,{root:'test',documents,transport:nodeTransport,regex:{run:async payload=>({text:payload})}},
    {welcome:true,bundledPreset:file('One.')})
  try{
    expect(JSON.parse(documents.read('workspace-preferences.json')!)).toMatchObject({welcome:'pending'})
    const session=host.pair('owner')
    const {branch}=await host.dispatch({method:'POST',path:'/chats',session:()=>session,body:{key:'a',title:'New'}}) as {branch:string}
    const state=repo.read(),chat=state.sessions[state.branches[branch]!.story]!
    expect(state.sessionConfigurations[chat.configuration]!.preset).toEqual(standard(repo))
  }finally{await host.close()}
})
