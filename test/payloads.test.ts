import {readFileSync} from 'node:fs'
import {expect,test} from 'vitest'
import {chatPayloads} from './payloads.ts'

// The exact requests before the choice of context moved to prompt-engine. A change that means to alter what is sent records them again:
// delete the file and run `node --import tsx scripts/check-payloads.mts record`. Without `record` it also compares every long campaign, which takes a minute.
const recorded=JSON.parse(readFileSync(new URL('./fixtures/payloads.json',import.meta.url),'utf8')) as Record<string,Record<string,unknown>>

test.for([['alone',false,false],['group',true,false],['plain',false,true],['plainGroup',true,true]] as const)('every kind of reply sends the same bytes: %s',async([name,group,plain])=>{
  expect(await chatPayloads(group,plain)).toEqual(recorded[name])
})
