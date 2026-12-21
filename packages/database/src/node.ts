import { DatabaseSync } from 'node:sqlite'
import { constants, copyFileSync, existsSync } from 'node:fs'
import { ensure } from '@tavern/core'
import { SqlRepository, verify, type Fault } from './repository.ts'

/** Desktop repository: a node:sqlite file with a busy timeout, plus file backup and restore. */
export class SqliteRepository extends SqlRepository {
  constructor(file: string, fault?: Fault, exclusive = false) {
    super(new DatabaseSync(file, { enableForeignKeyConstraints:true, timeout:2000 }), fault, exclusive)
  }
  backup(destination: string) {
    ensure(!existsSync(destination), 'destination-exists')
    this.db.prepare('VACUUM INTO ?').run(destination)
    inspectBackup(destination)
  }
}
function inspectBackup(file: string) {
  const db = new DatabaseSync(file,{readOnly:true})
  try { db.exec('PRAGMA trusted_schema=OFF'); verify(db,true) } finally { db.close() }
}
export function restore(source: string, destination: string) {
  inspectBackup(source)
  copyFileSync(source, destination, constants.COPYFILE_EXCL)
  inspectBackup(destination)
}

