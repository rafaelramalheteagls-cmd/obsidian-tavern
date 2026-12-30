import {mkdtempSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {expect,test} from 'vitest'
import {longCampaigns} from './fixtures/long-campaigns.ts'
import {detailsOf,followDetails,sharedWords,tells,type StoredAnswer} from './memory-details.ts'

test('each detail is in its message, and only one of its questions shares words with it',()=>{
  for(const campaign of longCampaigns)for(const detail of detailsOf(campaign)){
    const turn=campaign.turns[detail.turn]!,at=campaign.language==='en'?0:1,name=campaign.id+' '+detail.id
    expect(tells(turn.user+' '+turn.reply,detail,campaign.language),name).toBe(true)
    expect(sharedWords(campaign,detail,detail.same[at]),name).not.toEqual([])
    expect(sharedWords(campaign,detail,detail.other[at]),name).toEqual([])
    for(const question of [detail.same[at],detail.other[at]])expect(tells(question,detail,campaign.language),name+': '+question).toBe(false)
  }
})
test('the stored answers still lead through the whole app, and what the memory kept is in the request',async()=>{
  const {answers}=JSON.parse(readFileSync(new URL('fixtures/campaign-answers.json',import.meta.url),'utf8')) as {answers:StoredAnswer[]}
  const {followed}=await followDetails(mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'details-')),longCampaigns.find(row=>row.id==='voyage-pt')!,2,answers)
  const old=followed.filter(row=>!row.recent),count=(key:'written'|'keptFact'|'keptSummary')=>old.filter(row=>row[key]).length
  expect(count('written')).toBeGreaterThanOrEqual(14)
  for(const row of old)for(const how of ['same','other'] as const)expect([row[how].facts,row[how].summaries],row.detail.id).toEqual([row.keptFact,row.keptSummary])
},120_000)
