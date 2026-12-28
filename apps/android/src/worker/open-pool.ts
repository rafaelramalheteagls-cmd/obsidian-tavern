import type {Sqlite3Static} from '@sqlite.org/sqlite-wasm'
import {openDelays,retrying} from './retry.ts'

/** Opens the storage that holds every chat of the app, waiting while an older page still has it. */
export function openPool(sqlite3:Sqlite3Static,name='tavern'){
  // A failed install is cached by the library, so each retry asks it to start over
  // (supported by the library, missing from its type declarations).
  // preserveOnInitFailure matters most: without it the library answers a failed open by deleting every file,
  // and the next try then starts an empty app.
  return retrying(tries=>{
    const options={name,forceReinitIfPreviouslyFailed:tries>0,preserveOnInitFailure:true}
    return sqlite3.installOpfsSAHPoolVfs(options)
  },openDelays)
}
