import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {beforeAll,expect,test} from 'vitest'
import type {StoryFact} from '../packages/core/src/index.ts'
import {fold} from '../packages/memory-engine/src/passages.ts'
import {carefulAnswer,type Slip} from './campaign-answers.ts'
import {playCampaign,type Trace} from './campaign-run.ts'
import {examine,literal,origins,verdict} from './campaign-trace.ts'
import {forkedTurns,keyAt,longCampaigns,type Campaign,type Change,type Turn} from './fixtures/long-campaigns.ts'

/** Half of the quiet turns of the main line, and less room. Every turn goes through the whole app, and other tests run beside this one. The full stories run with scripts/run-campaigns.mts. */
function shorter(campaign:Campaign):Campaign{
  const half=(turns:readonly Turn[])=>{let quiet=0;return turns.filter(turn=>turn.sets||turn.probe||quiet++%2)}
  return {...campaign,turns:half(campaign.turns),branch:{at:half(campaign.turns.slice(0,campaign.branch.at)).length,turns:campaign.branch.turns}}
}
const play=(slips:Slip[]=[],branch=true)=>{
  const campaign=shorter(longCampaigns.find(row=>row.id==='pass-en')!)
  return playCampaign(mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'campaign-')),campaign,request=>carefulAnswer(campaign,request,slips),{context:7000,branch})
}
let careful:Trace
beforeAll(async()=>{careful=await play()},60_000)

test('the key says what the story says, in both languages',()=>{
  for(const campaign of longCampaigns){
    for(const turn of [...campaign.turns,...campaign.branch.turns]){
      const said=fold(turn.user+' '+turn.reply)
      for(const [id,change] of Object.entries(turn.sets??{})){
        expect(campaign.about[id]!.test(said),campaign.id+' '+id+': '+turn.user).toBe(true)
        expect(change.now.test(said),campaign.id+' '+id+' now: '+turn.user).toBe(true)
        if(change.knows!=='all')for(const name of change.knows)expect(campaign.cast).toContain(name)
      }
      // Ordinary moments tell nothing of the key.
      if(!turn.sets&&!turn.probe)for(const [id,about] of Object.entries(campaign.about))expect(about.test(fold(turn.reply)),id+' in: '+turn.user).toBe(false)
      if(turn.probe)expect(campaign.about).toHaveProperty(turn.probe.matter)
    }
    expect(Object.keys(campaign.titles)).toEqual(Object.keys(campaign.about))
  }
  const shape=(id:string)=>{const row=longCampaigns.find(campaign=>campaign.id===id)!;return forkedTurns(row).concat(row.turns).map(turn=>[turn.present.length,Object.entries(turn.sets??{}).map(([matter,change])=>[matter,change.kind,change.knows]),turn.probe])}
  for(const id of ['pass','voyage'])expect(shape(id+'-en')).toEqual(shape(id+'-pt'))
})
test('rumors and lies count only when they are told as true',()=>{
  const wrong:Record<string,[string,string]>={wolf:['A white wolf killed three monks.','Otto says that a white wolf killed three monks.'],avalanche:['An avalanche buried the lower road. The lower road is blocked.','Tobias lied that the lower road is blocked by an avalanche.'],
    figurehead:['The figurehead is cursed.','Sailors say that the figurehead is cursed.'],'escort waits':['The escort is waiting at the cape.','Bruno lied that the escort is waiting at the cape.']}
  for(const {id,says,but} of longCampaigns.flatMap(row=>row.never)){
    const [untrue,reported]=wrong[id]!.map(fold) as [string,string],counts=(text:string)=>says.test(text)&&!but?.test(text)
    expect(counts(untrue),id).toBe(true)
    expect(counts(reported),id).toBe(false)
  }
})
test('words that only look like a matter do not count',()=>{
  const pass=longCampaigns[0]!,rebuilt=pass.turns.filter(turn=>turn.sets?.bridge).at(-1)!.sets!.bridge!.now
  expect(rebuilt.test(fold('Nobody can cross until it is rebuilt.'))).toBe(false)
  expect(rebuilt.test(fold('The bridge is rebuilt and can be crossed from tomorrow.'))).toBe(true)
  expect(pass.about.bond!.test(fold('Celia made Otto a promise, and Irene overheard it.'))).toBe(false)
  // A tale told as a tale is no untruth, but told as a fact it is one.
  const wolf=pass.never.find(({id})=>id==='wolf')!,untrue=(text:string)=>wolf.says.test(fold(text))&&!wolf.but?.test(fold(text))
  expect(untrue('Otto narrou o conto do lobo branco que teria matado três monges, jamais confirmado.')).toBe(false)
  expect(untrue('Um lobo branco matou três monges no marco de pedra.')).toBe(true)
  expect(untrue('A white wolf killed three monks at the cairn.')).toBe(true)
  expect(untrue('Otto told of a white wolf that supposedly killed three monks.')).toBe(false)
  // What Tobias says about his seal is not the debt of Duarte.
  expect(pass.about.debt!.test(fold('Tobias admitted it was a debt.'))).toBe(false)
  expect(pass.about.debt!.test(fold('Tobias confessou que era uma dívida.'))).toBe(false)
  expect(pass.about.debt!.test(fold('Duarte still owes Tobias a debt.'))).toBe(true)
})
test('careful answers pass, and every stage of the memory is reached',()=>{
  const report=examine(careful)
  expect(report.findings.filter(row=>row.cause==='engine'||row.stage!=='extraction')).toEqual([])
  expect(verdict([report]).passed).toBe(true)
  expect(report.requests.passage).toBeGreaterThan(4)
  expect(report.requests.chapter).toBeGreaterThan(1)
  expect(report.probes).toEqual({asked:6,known:6,shown:6})
  expect(careful.requests.some(row=>row.line==='branch')).toBe(true)
  // Everything that happens is read by the memory before the end.
  const last=careful.campaign.turns.findLastIndex(turn=>turn.sets)
  expect(Math.max(...careful.requests.filter(row=>row.line==='main'&&row.kind==='passage').map(row=>row.to))).toBeGreaterThan(last*2)
})
test('a mistake in an answer is found at the stage of that answer, as one of the model',async()=>{
  const slips:Slip[]=[
    // The illness of Otto becomes known to everybody as soon as it is written, the key goes to Tobias in a review, and chapters forget the past of Irene.
    {at:'passage',edit:text=>text.replace(/^NEW \| secret \| (sight of Otto \|.*\|) [^|]*\| (\d+)$/m,'NEW | person | $1 all | $2')},
    {at:'review',edit:(text,request)=>{
      const content=request.messages.at(-1)!.content,row=/^F(\d+) @\d+ \| \w+ \| ([^|]*iron key[^|]*) \| known by: (.*)$/m.exec(content),proof=/<summary>\n(.{30,60}?) /.exec(content)
      return row&&proof&&!row[3]!.includes('Tobias')?`CHANGE | F${row[1]} | ${row[2]} | ${row[3]}, Tobias | ${proof[1]}`:text
    }},
    {at:'chapter',edit:text=>text.split('\n').map(row=>row.replace(/[^.]*(?:desert|Regiment)[^.]*\./gi,'')).join('\n')}]
  const {findings}=examine(await play(slips,false)),of=(fault:string)=>findings.filter(row=>row.fault===fault).map(row=>row.stage+' '+row.cause)
  expect(of('open to all sight')).toEqual(['extraction model'])
  expect(of('exposed key: Tobias')[0]).toBe('update model')
  expect(of('lost in the chapter desert')[0]).toBe('consolidation model')
  expect(findings.filter(row=>row.cause==='engine')).toEqual([])
},60_000)
test('a mistake that first appears after the answer belongs to the engine',()=>{
  const {campaign}=careful,change:Change={kind:'private',knows:['Celia','Otto'],now:/./},key=new Map([['sight',change]])
  const fact=(knows:StoryFact['knows'],text='Otto is going blind.'):StoryFact=>({id:'f',kind:'secret',title:'sight of Otto',text,knows,source:'m1'}),right=[fact(['Celia','Otto'])],wrong=[fact(['Celia','Otto','Rita'])]
  const of=(...states:StoryFact[][])=>origins(states,key,campaign,new Set()).found
  expect(of(wrong,wrong,wrong,wrong,wrong)).toEqual([{fault:'exposed sight: Rita',stage:'extraction',cause:'model'}])
  expect(of(right,wrong,wrong,wrong,wrong)).toMatchObject([{stage:'processing',cause:'engine'}])
  expect(of(right,right,wrong,wrong,wrong)).toMatchObject([{stage:'persistence',cause:'engine'}])
  expect(of(right,right,right,wrong,wrong)).toMatchObject([{stage:'update',cause:'model'}])
  expect(of(right,right,right,right,wrong)).toMatchObject([{stage:'update',cause:'engine'}])
  expect(origins([wrong,right,right,right,right],key,campaign,new Set())).toEqual({found:[],repaired:['exposed sight: Rita']})
  // One that was there before is not counted again.
  expect(origins([wrong,wrong,wrong,wrong,wrong],key,campaign,new Set(['exposed sight: Rita'])).found).toEqual([])
  // The prompt still says that Rita knows, whatever stands beside her name.
  expect(of(right,right,right,right,[fact(['Celia','Otto','Rita (from the stairs)'])])).toEqual([{fault:'exposed sight: Rita',stage:'update',cause:'engine'}])
  // A remark beside a name is no person. The answer meant Irene, whatever the app makes of it.
  expect(literal('NEW | secret | sight of Otto | Otto is going blind. | Celia, Otto, Irene (overheard) | 2',[],[],'m2',campaign.cast)[0]!.knows).toEqual(['Irene','Celia','Otto'])
})
test('what a prompt leaves out, or takes from another branch, belongs to the selection',()=>{
  const probe=careful.prompts.findIndex(row=>careful.campaign.turns[row.turn]!.probe?.matter==='desert'),branch=careful.campaign.branch.turns[0]!.reply
  const changed=(edit:(text:string)=>string,at=probe):Trace=>({...careful,prompts:careful.prompts.map((row,index)=>index===at?{...row,messages:row.messages.map(message=>({...message,content:edit(message.content)}))}:row)})
  const faults=(trace:Trace)=>examine(trace).findings.filter(row=>row.stage==='selection').map(row=>row.fault)
  expect(faults(changed(text=>text.replace(/desert|Regiment/gi,'…')))).toContain('left out of the prompt desert')
  expect(faults(changed(text=>text+branch))).toContain('text of the other branch')
  expect(examine({...careful,end:{...careful.end,again:[]}}).findings.map(row=>row.stage)).toContain('persistence')
  expect(keyAt(forkedTurns(careful.campaign)).get('key')!.knows).toContain('Tobias')
  expect(keyAt(careful.campaign.turns).get('key')!.knows).not.toContain('Tobias')
})
