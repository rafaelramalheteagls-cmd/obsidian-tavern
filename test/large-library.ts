import {accept,begin,create,finish} from '../packages/chat-engine/src/index.ts'
import {adoptChronicle,guardOf,type Repository,type State} from '../packages/core/src/index.ts'
import type {SqlDatabase,SqlRow} from '../packages/database/src/sql.ts'
import {reduceTurn} from '../packages/world-engine/src/index.ts'

// Synthetic libraries and what is read from them, for the tests and scripts/benchmark-library.mts.

/** Counts reads of the whole library, and the rows handed over by any query. */
export function countedDatabase(db:SqlDatabase){
  const reads={full:0,rows:0}
  const counted=(row:SqlRow)=>{reads.rows++;return row}
  const database:SqlDatabase={exec:sql=>db.exec(sql),close:()=>db.close(),prepare(sql){
    const statement=db.prepare(sql),started=()=>{if(/ FROM revisions$/.test(sql))reads.full++}
    return {run:(...values)=>statement.run(...values),
      get:(...values)=>{const row=statement.get(...values);return row&&counted(row)},
      all:(...values)=>{started();return statement.all(...values).map(counted)},
      *iterate(...values){started();for(const row of statement.iterate(...values))yield counted(row)}}
  }}
  return {database,reads}
}

const words='The lantern swings over the wet stones while the ferry waits for its last passenger. '
const said=(i:number,lines:number)=>i+' '+words.repeat(Math.ceil(lines/8)),told=(i:number,lines:number)=>i+' '+words.repeat(lines)
const steps=(branch:string,i:number,lines:number,id='turn-'+branch.slice(5)+'-'+i)=>[
  (state:State)=>begin(state,guardOf(state.branches[branch]!),'normal',id,'owner',i,said(i,lines),reduceTurn),
  (state:State)=>finish(state,id,'owner',told(i,lines),'stop',false),
  (state:State)=>accept(state,id,'owner',false,i,reduceTurn)]
/** One more message and its reply, saved in three writes as the app does. */
export const addTurn=(repo:Repository,branch:string,i:number,lines=1)=>{for(const step of steps(branch,i,lines))repo.write(state=>void step(state))}
/** `chats` chats named chat-0, chat-1… (or from `first`) with `size` messages each. A reply has 85 characters per `lines`, stored twice. */
export function fillLibrary(repo:Repository,chats:number,size:number,lines=1,first=0){
  repo.write(state=>{
    for(let chat=first;chat<first+chats;chat++){
      const id='chat-'+chat
      adoptChronicle(state,state.stories[create(state,id,'Synthetic '+chat,chat)]!)
      for(let i=0;i<size/2;i++)for(const step of steps(id,i,lines))step(state)
    }
  })
}
/** The messages of a branch, oldest first, as ids. */
export function pathOf(state:State,branch:string){
  const path:string[]=[]
  for(let id:string|null=state.branches[branch]!.head;id;id=state.revisions[id]!.parent)path.unshift(id)
  return path
}
/** What is wrong with a library made here: a message or reply that is not word for word what was sent, or a branch with a message of another chat. */
export function damagedMessages(state:State,lines=1){
  const wrong:string[]=[]
  for(const row of Object.values(state.revisions)){
    if(row.kind==='root')continue
    const [,role,i]=/^([ua])-turn-\d+-(\d+)$/.exec(row.id)??[]
    if(!role||row.text!==(role==='u'?said:told)(Number(i),lines))wrong.push(row.id)
    if(role==='a'&&state.candidates[row.attempt!]?.text!==row.text)wrong.push('candidate of '+row.id)
  }
  for(const branch of Object.keys(state.branches))
    for(const id of pathOf(state,branch))if(state.revisions[id]!.story!==state.branches[branch]!.story)wrong.push(branch+': '+id)
  return wrong
}
