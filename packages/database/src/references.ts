import {ensure,type State} from '@tavern/core'
import type {SqlDatabase} from './sql.ts'

type Table=keyof State
// JSON records retain typed domain payloads. Extracted foreign keys are checked
// at commit so a root, revision, attempt and snapshot can reference one another.
/** The foreign keys of the schema, which is made from this list. */
export const references: Partial<Record<Table, Record<string, Table>>> = {
  stories: { root: 'revisions' }, revisions: { story:'stories', parent:'revisions', derived:'revisions', attempt:'attempts' },
  snapshots: { revision:'revisions' }, branches: { head:'revisions', story:'stories', fork:'revisions' },
  attempts: { branch:'branches', base:'revisions', head:'revisions' }, candidates: { attempt:'attempts',revision:'revisions' },
  jobs: { source:'revisions', branch:'branches' }
}
/** Nothing is removed by a change, so only the rows it wrote can point to a record that does not exist. */
export function checkReferences(db:SqlDatabase,changes:readonly {table:Table;data:string}[]){
  for(const {table,data} of changes){
    const links=references[table]
    if(!links)continue
    const row=JSON.parse(data) as Record<string,unknown>
    for(const [key,target] of Object.entries(links)){
      const id=row[key]
      ensure(id===undefined||id===null||typeof id==='string'&&!!db.prepare('SELECT 1 FROM '+target+' WHERE id=?').get(id),'integrity')
    }
  }
}
