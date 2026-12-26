import type {SqlDatabase,SqlValue} from './sql.ts'
import {emptyState,type State} from '@tavern/core'

type Table=keyof State
// One row at a time, so that the text of a table is never in memory next to its parsed records.
function records<T extends Table>(db:SqlDatabase,table:T,where='',...values:SqlValue[]):State[T]{
  function*entries():Iterable<[string,unknown]>{
    for(const row of db.prepare('SELECT id,data FROM '+table+where).iterate(...values))yield [String(row.id),JSON.parse(String(row.data))]
  }
  return Object.fromEntries(entries()) as State[T]
}
/** Every row of the given tables. */
export function loadTables(db:SqlDatabase,tables:readonly Table[]):State{
  return Object.assign(emptyState(),Object.fromEntries(tables.map(table=>[table,records(db,table)])))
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
 * Receipts are not part of a story: `receipts` is empty. An unknown branch gives no story.
 */
export function readStory(db:SqlDatabase,branch:string):State{
  return transaction(db,()=>{
    const state=emptyState(),story=db.prepare('SELECT story FROM branches WHERE id=?').get(branch)?.story
    state.campaigns=records(db,'campaigns')
    if(typeof story!=='string')return state
    state.stories=records(db,'stories',' WHERE id=?',story)
    state.branches=records(db,'branches',' WHERE story=?'+ordered,story)
    state.revisions=records(db,'revisions',' WHERE rowid IN (SELECT rowid FROM revisions WHERE story=?)'+ordered,story)
    state.snapshots=records(db,'snapshots',' WHERE id IN (SELECT id FROM revisions WHERE story=?)'+ordered,story)
    state.attempts=records(db,'attempts',inStory,story)
    state.candidates=records(db,'candidates',' WHERE id IN (SELECT value FROM json_each(?))'+ordered,JSON.stringify(Object.keys(state.attempts)))
    state.jobs=records(db,'jobs',inStory,story)
    state.sessions=records(db,'sessions',' WHERE id=?',story)
    state.sessionConfigurations=records(db,'sessionConfigurations'," WHERE json_extract(data,'$.session')=?"+ordered,story)
    // Version 1 evidence names no story, only the messages it came from.
    state.memories=records(db,'memories'," WHERE coalesce(json_extract(data,'$.story'),"+
      "(SELECT story FROM revisions WHERE id=json_extract(memories.data,'$.sources[0]')))=?"+ordered,story)
    return state
  })
}

/** What lists of chats show: every chat, session and campaign, and of the messages only the newest one of each branch. */
export function readOverview(db:SqlDatabase):State{
  return transaction(db,()=>({
    ...loadTables(db,['stories','branches','campaigns','sessions','sessionConfigurations']),
    revisions:records(db,'revisions',' WHERE id IN (SELECT head FROM branches)'+ordered)
  }))
}
