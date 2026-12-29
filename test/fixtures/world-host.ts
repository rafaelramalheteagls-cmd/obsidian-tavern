import {randomUUID} from 'node:crypto'
import type {DocumentStore} from '../../apps/server/src/platform.ts'
import {createHost} from '../../apps/server/src/host.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {CharacterLibraryService} from '../../apps/server/src/characters.ts'
import {PersonaService} from '../../apps/server/src/personas.ts'
import {ChronicleService} from '../../apps/server/src/chronicles.ts'
import {PresetLibrary} from '../../apps/server/src/presets.ts'
import {workspaceDefaults,type View,type WorldShadowReport} from '../../packages/contracts/src/index.ts'
import type {Gateway,Message,Mode,Repository} from '../../packages/core/src/index.ts'
import {changedFacts,factsAt,readFactsReply} from '../../packages/memory-engine/src/index.ts'
import {ompPreset} from './omp.ts'
import {reply,type Pair} from './world-stories.ts'

const blank={kind:'character' as const,description:'Keeps the quay.',personality:'',scenario:'',firstMessage:'',alternateGreetings:[],exampleDialogue:'',
  systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null}
/** A chat over the shared host with scripted replies that carry trackers. Works on any repository. */
export async function worldHost(repo:Repository,documents:DocumentStore,group=false,own:Record<string,Partial<Record<keyof typeof blank,unknown>>>={},plain=false){
  const requests:Message[][]=[]
  let answer=''
  const gateway:Gateway={capabilities:{model:'synthetic-model',contextLimit:64_000,maxOutput:512,streaming:false,maxChoices:1},responseTokens:256,
    async discoverModels(){return ['synthetic-model']},
    async *generate(request){
      requests.push([...request.messages])
      yield {version:1,id:request.id,seq:1,type:'textDelta',choice:0,text:answer}
      yield {version:1,id:request.id,seq:2,type:'choiceEnd',choice:0,reason:'stop'}
      yield {version:1,id:request.id,seq:3,type:'completed'}
    }}
  const cards=new CharacterLibraryService(repo as ConstructorParameters<typeof CharacterLibraryService>[0],()=>false),app=new Narrative(repo,Date.now)
  const card=(name:string)=>cards.save({fields:{...blank,...own[name],name},tags:[],collections:[]}).revision.id
  const ana=card('Ana'),rui=card('Rui')
  const people=new PersonaService(repo as ConstructorParameters<typeof PersonaService>[0],()=>false)
  const persona=people.save({fields:{name:'Helena',avatar:null,description:'A traveler.',background:'',appearance:'',personality:'',privateNotes:''},tags:[]}).persona.id
  const branch=app.createSession('fixture',{key:'world',title:'Quay',characterRevision:ana,presetFree:true,...(group?{group:[{revision:ana},{revision:rui}]}:{})})
  const presets=new PresetLibrary(repo),preset=ompPreset()
  presets.save('Trackers',preset)
  // Without a preset the app plans with its own modules.
  if(!plain)presets.bindSession(branch,app.view(branch).configuration!.id,{preset:preset.preset,revision:preset.id,order:preset.orders[0]!.id,strategy:'native'})
  const host=createHost(repo,{root:'world',documents,transport:{async request(){throw Error('no network')}},regex:{run:async payload=>({text:payload})}},{gateway})
  const owner=host.pair('owner')
  const call=async <T=any>(method:'GET'|'POST',path:string,body?:unknown):Promise<T>=>JSON.parse(JSON.stringify(await host.dispatch({method,path,session:()=>owner,body})??null))
  const view=(at=branch)=>call<View>('GET','/chats/'+at)
  return {host,requests,branch,persona,call,view,app,
    async memory(enabled:boolean){
      const {session,guard}=await view()
      new ChronicleService(app,()=>false,()=>false).saveAutomaticMemory({session:session!.id,branch:guard.branch,expectedConfiguration:session!.configuration.id,enabled})
    },
    /** What the memory saves after the last two messages, from an answer with these lines. */
    async remember(lines:string,at=branch,summary='It rained.'){
      const {story,history}=app.view(at),state=repo.read(),sources=history.slice(-2).map(row=>row.id),known=factsAt(state,story,history)
      const read=readFactsReply('SUMMARY:\nIt rained.\n\nFACTS:\n'+lines,{known,all:known,sources,source:history.map(row=>row.text).join('\n')+lines,cut:false,id:randomUUID})
      if(app.summarize(at,{id:randomUUID(),sources,text:summary,origin:'model'},{id:randomUUID(),changes:changedFacts(known,read!.facts!,read!.ended)})!=='published')throw Error('stale')
    },
    shadow:(on:boolean)=>call('POST','/workspace/preferences',{...workspaceDefaults,worldShadow:on}),
    world:(input:object={})=>call<WorldShadowReport>('POST','/inspect/world',{branch,...input}),
    async ready(input:object={}){
      const report=await call<WorldShadowReport>('POST','/inspect/world',{branch,...input})
      if(report.status!=='ready')throw Error(report.status)
      return report
    },
    async say(text:string,mode:Mode='normal',at=branch,speaker?:string){
      answer=text
      const {guard,session}=await view(at),events:any[]=[]
      await host.dispatch({method:'POST',path:'/generate',session:()=>owner,open:()=>({closed:false,async write(event){events.push(event)},end(event){if(event)events.push(event)}}),
        body:{key:randomUUID(),mode,text:mode==='normal'&&!speaker?'Onward.':'',guard,configuration:session!.configuration.id,...(speaker?{speaker}:{})}})
      return events.at(-1)
    },
    async act(op:string,target:string,at=branch,text?:string){
      return (await call('POST','/action',{op,key:randomUUID(),guard:(await view(at)).guard,target,...(text===undefined?{}:{text})})).branch as string
    }}
}
/** A reply set at a place whose name marks the message it came from. */
export const at=(place:string,present='Ana, Helena',pairs:readonly Pair[]=[])=>reply({at:place,present},'Rain at '+place+'.',pairs)
export const place=(report:{world:{scene:{location?:{value:string}}}})=>report.world.scene.location?.value
