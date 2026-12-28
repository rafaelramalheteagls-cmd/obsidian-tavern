import {expect,test} from 'vitest'
import {randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {MemoryRepository} from '../packages/database/src/index.ts'
import {DesktopDocuments} from '../apps/server/src/desktop-documents.ts'
import {LorebookStudio} from '../apps/server/src/lorebooks.ts'
import type {Inspection} from '../packages/contracts/src/index.ts'
import {at,worldHost} from './fixtures/world-host.ts'

// Where something that a character does not know reaches the request of that character. A record of how the app is today, not of how it should be:
// one request serves the narrator and the character, so the app sends these on purpose. See docs/plans/PHASE_4A_CONTEXT_EXPOSURE.md.
// Each component has a word of its own. Ana and Helena know all of them, and Rui, who answers, knows none.

test('what Rui does not know reaches the request of Rui through these components, each under its own source',async()=>{
  const repo=new MemoryRepository(),chat=await worldHost(repo,new DesktopDocuments(join(process.env.TAVERN_TEST_ROOT!,randomUUID())),true,
    {Ana:{description:'Ana hides the word cardother.',firstMessage:'Ana whispers openingword to Helena.',privateNotes:'noteword'},Rui:{description:'Rui sweeps. The author says that Rui does not know cardown.'}})
  const studio=new LorebookStudio(repo),book=studio.save({name:'Town',entries:[{keys:['quay'],enabled:true,order:10,content:'Only the mayor knows loreword.'}]}),target={kind:'session' as const,id:(await chat.view()).session!.id}
  studio.bind({...target,pins:[{book:book.summary.id,revision:book.revision}],expectedRevision:studio.binding(target).revision})
  studio.bind({...target,pins:[{book:book.summary.id,revision:book.revision}],expectedRevision:studio.binding(target).revision,runtime:true})
  await chat.memory(true)
  await chat.say(at('Quay','Ana, Helena',[['Ana','Helena',70,70,'0','0','trackerword']])+'\nAna counts coins. Then she whispers passageword about the lantern of the lighthouse to Helena.')
  await chat.remember('NEW | secret | lantern | Ana hid factword. | Ana, Helena | 2\nNEW | object | tide | The tide holds publicword. | all | 2',undefined,'Ana told Helena alone about summaryword.')
  await chat.say(at('Quay','Ana, Helena',[['Ana','Helena',71,70,'+1','0','Allies, recenttracker']])+'\nAna whispers recentword to Helena.')
  const {guard,session}=await chat.view(),revision=repo.read().sessionConfigurations[session!.configuration.id]!.group![1]!.revision
  const seen=await chat.call<Inspection>('POST','/inspect/preview',{key:randomUUID(),mode:'normal',text:'Rui, light the lantern of the lighthouse at the quay.',guard,configuration:session!.configuration.id,speaker:revision})
  const words=['openingword','cardother','noteword','cardown','loreword','trackerword','passageword','factword','publicword','summaryword','recenttracker','recentword']
  const found=Object.fromEntries(words.map(word=>[word,seen.messages.flatMap((message,index)=>message.content.includes(word)?
    (seen as any).pro.projectedSources[index].map((row:{id:string;category:string})=>row.category+' '+(row.category==='history'&&!row.id.startsWith('opening/')?'message':row.id.replace(/^(opening|lore)\/.*/,'$1'))):[])]))
  expect(found).toEqual({
    openingword:['history opening'],recentword:['history message'],recenttracker:['history message'],
    loreword:['lorebook lore'],cardown:['character charDescription'],
    summaryword:['state context/automatic-memory'],factword:['state context/story-facts'],publicword:['state context/story-facts'],passageword:['state context/old-passages'],
    // Kept out: the cards of the others, private notes, and trackers of messages that a summary stands for.
    cardother:[],noteword:[],trackerword:[]})
  // Only a fact says who knows it. The summary and the passage that tell the same secret do not.
  const text=(word:string)=>seen.messages.find(message=>message.content.includes(word))!.content
  expect(text('factword')).toMatch(/factword\. \(known by: Ana, Helena\)/)
  for(const word of ['summaryword','passageword','recentword'])expect(text(word)).not.toContain('known by')
  await chat.host.close()
})
