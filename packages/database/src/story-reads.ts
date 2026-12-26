import type {SqlDatabase,SqlValue} from './sql.ts'
import {emptyState,type State} from '@tavern/core'

type Table=keyof State
/** The stored text of the rows a write read, by table and id. */
export type Texts=Map<Table,Map<string,string>>
// One row at a time: without `texts`, the text of a table is never in memory next to its parsed records.
function reader(db:SqlDatabase,texts?:Texts){
  return function records<T extends Table>(table:T,where='',...values:SqlValue[]):State[T]{
    const kept=texts&&new Map<string,string>()
    function*entries():Iterable<[string,unknown]>{
      for(const row of db.prepare('SELECT id,data FROM '+table+where).iterate(...values)){
        const id=String(row.id),data=String(row.data)
        kept?.set(id,data)
        yield [id,JSON.parse(data)]
      }
    }
    if(kept)texts.set(table,kept)
    return Object.fromEntries(entries()) as State[T]
  }
}
/** Every row of the given tables. */
export function loadTables(db:SqlDatabase,tables:readonly Table[],texts?:Texts):State{
  const records=reader(db,texts)
  return Object.assign(emptyState(),Object.fromEntries(tables.map(table=>[table,records(table)])))
}

function transaction<T>(db:SqlDatabase,read:()=>T):T{
  db.exec('BEGIN')
  try{const result=read();db.exec('COMMIT');return result}
  catch(error){db.exec('ROLLBACK');throw error}
}
// Readers depend on the order in which rows were written, as in a read of the whole table.
const ordered=' ORDER BY rowid'
const inStory=' WHERE branch IN (SELECT id FROM branches WHERE story=?)'+ordered

/**
 * The records of the story of one branch, and the campaigns. Text of other stories is never parsed.
 * Receipts belong to no story: only those asked for are here. An unknown branch gives no story.
 */
export function loadStory(db:SqlDatabase,branch:string,receipts:readonly string[],texts?:Texts):State{
  const records=reader(db,texts)
  const state=emptyState(),story=db.prepare('SELECT story FROM branches WHERE id=?').get(branch)?.story
  state.campaigns=records('campaigns')
  state.receipts=records('receipts',' WHERE id IN (SELECT value FROM json_each(?))'+ordered,JSON.stringify(receipts))
  if(typeof story!=='string')return state
  state.stories=records('stories',' WHERE id=?',story)
  state.branches=records('branches',' WHERE story=?'+ordered,story)
  state.revisions=records('revisions',' WHERE rowid IN (SELECT rowid FROM revisions WHERE story=?)'+ordered,story)
  state.snapshots=records('snapshots',' WHERE id IN (SELECT id FROM revisions WHERE story=?)'+ordered,story)
  state.attempts=records('attempts',inStory,story)
  state.candidates=records('candidates',' WHERE id IN (SELECT value FROM json_each(?))'+ordered,JSON.stringify(Object.keys(state.attempts)))
  state.jobs=records('jobs',inStory,story)
  state.sessions=records('sessions',' WHERE id=?',story)
  state.sessionConfigurations=records('sessionConfigurations'," WHERE json_extract(data,'$.session')=?"+ordered,story)
  // Version 1 evidence names no story, only the messages it came from.
  state.memories=records('memories'," WHERE coalesce(json_extract(data,'$.story'),"+
    "(SELECT story FROM revisions WHERE id=json_extract(memories.data,'$.sources[0]')))=?"+ordered,story)
  return state
}
export const readStory=(db:SqlDatabase,branch:string,receipts:readonly string[]=[])=>transaction(db,()=>loadStory(db,branch,receipts))

/** The branch an attempt belongs to. */
export function readAttemptBranch(db:SqlDatabase,attempt:string){
  const branch=db.prepare('SELECT branch FROM attempts WHERE id=?').get(attempt)?.branch
  return typeof branch==='string'?branch:undefined
}

/** What lists of chats show: every chat, session and campaign, and of the messages only the newest one of each branch. */
export function readOverview(db:SqlDatabase):State{
  return transaction(db,()=>({
    ...loadTables(db,['stories','branches','campaigns','sessions','sessionConfigurations']),
    revisions:reader(db)('revisions',' WHERE id IN (SELECT head FROM branches)'+ordered)
  }))
}
