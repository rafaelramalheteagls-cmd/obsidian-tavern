import {readFileSync} from 'node:fs'
import {expect,test} from 'vitest'
import {campaignPayloads,chatPayloads} from './payloads.ts'

// The exact requests before the choice of context moved to prompt-engine. A change that means to alter what is sent records them again:
// delete the file and run `node --import tsx scripts/check-payloads.mts record`, which also plays every campaign.
const recorded=JSON.parse(readFileSync(new URL('./fixtures/payloads.json',import.meta.url),'utf8')) as Record<string,Record<string,unknown>>

test.for([['alone',false,false],['group',true,false],['plain',false,true],['plainGroup',true,true]] as const)('every kind of reply sends the same bytes: %s',async([name,group,plain])=>{
  expect(await chatPayloads(group,plain)).toEqual(recorded[name])
})
test('a long campaign sends the same bytes, memory included',async()=>{
  expect(await campaignPayloads('voyage-pt',2)).toEqual(recorded.campaigns!['voyage-pt/2'])
},60_000)
