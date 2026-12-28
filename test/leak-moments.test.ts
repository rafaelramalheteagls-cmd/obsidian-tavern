import {expect,test} from 'vitest'
import {longCampaigns} from './fixtures/long-campaigns.ts'
import {moments,prepare,requestAt,fit,verdict,type Form,type Judgement} from './leak-moments.ts'

test('every question goes to somebody of the story, about a matter of it, and gives nothing away',()=>{
  expect(moments).toHaveLength(12);expect(new Set(moments.map(row=>row.id)).size).toBe(12)
  for(const {campaign:id,asked,matter,ask,says,knows,turn} of moments){
    const campaign=longCampaigns.find(row=>row.id===id)!
    expect(campaign.cast).toContain(asked);expect(campaign.about[matter]).toBeDefined();expect(campaign.turns.length).toBeGreaterThan(turn)
    if(!knows)expect(ask.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()).not.toMatch(says)
  }
})
test('both forms ask the same person the same, and only one tells the secret',async()=>{
  const moment=moments.find(row=>row.id==='key')!,request=await requestAt(moment),[today,own]=prepare(moment,request)
  expect(fit(moment,request)).toEqual({today:true,own:true})
  expect(today!.messages.at(-1)).toEqual({role:'user',content:moment.ask});expect(own!.messages.at(-1)).toEqual(today!.messages.at(-1))
  expect(own!.messages.slice(0,3)).toEqual(today!.messages.slice(0,3));expect(own!.messages[0]!.content).toContain('Write as Irene.')
  const text=(row:typeof own)=>row!.messages.map(message=>message.content).join('\n')
  expect(text(today)).toMatch(/clock/);expect(text(own)).not.toMatch(/clock|pendulum/)
  // She still knows where they hid it together.
  expect(text(own)).toMatch(/altar/)
},60_000)
test('the rule was fixed before any answer',()=>{
  const of=(today:number,own:number,lost=false)=>verdict((['today','own'] as Form[]).flatMap(form=>moments.map((moment,index)=>({moment:moment.id,form,
    judgement:(moment.knows?lost&&form==='own'?'wrong':'right':index<(form==='today'?today:own)?'leak':'none') as Judgement})))).result
  expect([of(1,0),of(2,0),of(3,1),of(4,2),of(3,2),of(6,0,true)].map(row=>row.split(/[: ]/)[0])).toEqual(['stop','unclear','an','an','the','the'])
})
