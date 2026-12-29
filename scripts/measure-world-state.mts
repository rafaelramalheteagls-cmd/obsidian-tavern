// Measures for docs/plans/PHASE_5_WORLD_STATE.md, with the prototype and synthetic chats only.
// Usage: node --import tsx scripts/measure-world-state.mts
import {mkdtempSync,statSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathTo,writeStoryState,type Memory} from '../packages/core/src/index.ts'
import {SqliteRepository} from '../packages/database/src/index.ts'
import {fillLibrary} from '../test/large-library.ts'
import {ledger,type Change,type Row} from '../test/world-ledger.ts'

const median=(runs:number,work:()=>void)=>{
  const times=Array.from({length:runs},()=>{const from=performance.now();work();return performance.now()-from}).sort((a,b)=>a-b)
  return Math.round(times[Math.floor(runs/2)]!*10)/10
}
const table:Record<string,number>[]=[]
for(const size of [200,1000,5000]){
  const file=join(mkdtempSync(join(tmpdir(),'world-state-')),'stories.sqlite'),repo=new SqliteRepository(file)
  fillLibrary(repo,1,size,46)
  const state=repo.read(),story=Object.keys(state.stories)[0]!,branch=Object.keys(state.branches)[0]!,path=pathTo(state,state.branches[branch]!.head).slice(1)
  // One record for each 20 messages with 8 changes, twice what the memory found in the campaigns.
  const rows:Row[]=Array.from({length:Math.floor(size/20)},(_,at)=>{
    const part=path.slice(at*20,at*20+20)
    return {id:'w'+at,version:4,kind:'world',story,sources:part.map(row=>row.id),origin:'model',created:at,changes:Array.from({length:8},(_,index):Change=>{
      const said=part[index*2+1]!
      return {op:'set',name:'thing '+(at*8+index)%120,attribute:'at',to:'place '+(at+index)%40,always:true,source:said.id,quote:said.text.slice(0,60)}
    })}
  })
  const before=statSync(file).size,plain=median(5,()=>void repo.writeStory(branch,()=>{}))
  writeStoryState(repo,branch,draft=>{for(const row of rows)draft.memories[row.id]=row as unknown as Memory})
  let next=0
  const measured={messages:size,records:rows.length,changes:rows.length*8,'record bytes':Math.round(JSON.stringify(rows).length/rows.length),
    'rebuild ms':median(7,()=>void ledger(rows,story,path)),'empty write ms':plain,'one more record ms':median(5,()=>writeStoryState(repo,branch,draft=>{const id='n'+next++;draft.memories[id]={...rows[0]!,id,created:9} as unknown as Memory})),
    'read the story ms':median(5,()=>void repo.readStory(branch)),'chat MB':Math.round(before/1e5)/10,'records MB':Math.round(JSON.stringify(rows).length/1e4)/100,
    // What a whole copy of the state with each reply would take instead.
    'copies MB':Math.round(JSON.stringify(ledger(rows,story,path)).length*size/2/1e4)/100}
  table.push(measured);repo.close()
}
console.table(Object.fromEntries(Object.keys(table[0]!).map(key=>[key,Object.fromEntries(table.map(row=>[row.messages,row[key]]))])))
