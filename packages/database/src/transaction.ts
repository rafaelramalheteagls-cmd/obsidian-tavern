import {ensure} from '@tavern/core'
import type {SqlDatabase} from './sql.ts'

// Every transaction of the repository goes through here, one at a time for each connection.

type Connection={
  active:boolean
  /** A rollback failed and the transaction is still open: anything read or written now would belong to it. */
  stuck:boolean
  /** SQLite does not check references on this connection. */
  unchecked:boolean}
const connections=new WeakMap<SqlDatabase,Connection>()
function stateOf(db:SqlDatabase){
  let state=connections.get(db)
  if(!state)connections.set(db,state={active:false,stuck:false,unchecked:false})
  return state
}
/** Turns the checks of SQLite on and looks whether they are: inside a transaction the pragma does nothing and says nothing. */
function check(db:SqlDatabase,state:Connection){
  try{
    db.exec('PRAGMA foreign_keys=ON')
    state.unchecked=db.prepare('PRAGMA foreign_keys').get()?.foreign_keys!==1
  }catch{state.unchecked=true}
}
/** Never throws, so that the error that led here is the one the caller sees. */
function undo(db:SqlDatabase,state:Connection){
  try{db.exec('ROLLBACK');state.stuck=false}
  catch{
    // After errors such as a full disk SQLite has already undone the transaction. Then a new one can start.
    try{db.exec('BEGIN; ROLLBACK');state.stuck=false}catch{state.stuck=true}
  }
}
/** For a connection that was just opened. */
export const openConnection=(db:SqlDatabase)=>{
  const state=stateOf(db)
  check(db,state)
  ensure(!state.unchecked,'database-unsafe')
}
export type TransactionKind='read'|'write'
  /** A write that checks its references itself before it ends. Records refer to later ones, and as long as one is missing
   * SQLite searches whole tables for every new row: minutes for a large backup or chat. */
  |'write-late-references'
/**
 * Runs everything or nothing. An error means that nothing was saved, and a result that all of it was, also when the connection
 * cannot be put back in order afterwards. The next transaction then tries again, and refuses with `database-unsafe` if it cannot.
 */
export function transaction<T>(db:SqlDatabase,kind:TransactionKind,run:()=>T):T{
  const state=stateOf(db),late=kind==='write-late-references'
  ensure(!state.active,'nested-transaction')
  if(state.stuck)undo(db,state)
  ensure(!state.stuck,'database-unsafe')
  if(state.unchecked)check(db,state)
  // Reading does not depend on the checks.
  ensure(kind==='read'||!state.unchecked,'database-unsafe')
  state.active=true
  try{
    if(late)db.exec('PRAGMA foreign_keys=OFF')
    try{
      db.exec(kind==='read'?'BEGIN':'BEGIN IMMEDIATE')
      const result=run()
      db.exec('COMMIT')
      return result
    }catch(error){undo(db,state);throw error}
  }finally{
    if(late)check(db,state)
    state.active=false
  }
}
