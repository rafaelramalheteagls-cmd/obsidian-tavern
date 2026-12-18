import type {Gateway,Message,Repository} from '../../packages/core/src/index.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {PresetLibrary} from '../../apps/server/src/presets.ts'
import {LorebookStudio} from '../../apps/server/src/lorebooks.ts'
import {opening,fullNexus,closing,ompPreset} from './omp.ts'

export function nexusRecoveryFixture(repo:Repository){
  const app=new Narrative(repo,()=>42,true),studio=LorebookStudio.open(repo)!
  const branch=app.createSession('fixture',{key:'r1-quay',title:'VFI quay recovery',presetFree:true})
  const preset=ompPreset(),library=new PresetLibrary(repo),guard=(b=branch)=>app.view(b).guard,cfg=(b=branch)=>app.view(b).configuration!.id
  library.save('Synthetic OMP',preset)
  library.bindSession(branch,cfg(),{preset:preset.preset,revision:preset.id,strategy:'native',order:preset.orders[0]!.id})
  const book=studio.save({name:'Quay lore',entries:[
    {keys:['blue-lamp'],content:'VFI_LORE_GOOD',enabled:true},
    {keys:['tracker-only-mark','/^$/'],content:'VFI_LORE_FORBIDDEN',enabled:true}]})
  const pins=[{book:book.summary.id,revision:book.revision}]
  studio.bind({id:branch,kind:'session',expectedRevision:cfg(),pins})
  studio.bind({id:branch,kind:'session',expectedRevision:cfg(),pins,runtime:true})
  const good=[opening,'Synthetic quay narration.',fullNexus,closing].join('\n\n')
  const bad=good.replace('West Lantern','tracker-only-mark').replace('</obs_nexus>','</obs_WRONG>')
  const calls:(readonly Message[])[]=[]
  let output=bad
  const gateway:Gateway={capabilities:{model:'vfi-fixture',contextLimit:131072,maxOutput:8192,streaming:true,maxChoices:1},responseTokens:4096,
    async discoverModels(){return ['vfi-fixture']},
    async *generate(req){
      calls.push(req.messages)
      yield {version:1,id:req.id,seq:1,type:'textDelta',choice:0,text:output}
      yield {version:1,id:req.id,seq:2,type:'choiceEnd',choice:0,reason:'stop'}
      yield {version:1,id:req.id,seq:3,type:'completed'}
    }}
  return {app,branch,guard,cfg,studio,gateway,good,bad,calls,pins,setOutput(text:string){output=text}}
}
