import {lstatSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import type {MemoryShadowContext} from '@tavern/contracts'

const maxBranches=32
const version=2
const applicationId=0x4f54534d // OTSM

function invalidIndex(error:unknown){
  // Primary result code (mask the SQLite extended result codes).
  return error instanceof Error&&'errcode' in error&&[1,11,17,26].includes(Number(error.errcode)&255)
}

export class ShadowIndex {
  private db:DatabaseSync|undefined
  private readonly file:string
  constructor(root:string){this.file=join(root,'memory-shadow-v1.sqlite')}
  close(){const db=this.db;this.db=undefined;db?.close()}
  clear(){
    this.close()
    // Fixed filenames under this application's data root only. Never follow a link.
    for(const suffix of ['','-journal','-wal','-shm'])rmSync(this.file+suffix,{force:true})
  }
  private open(){
    if(this.db)return this.db
    for(const suffix of ['','-journal','-wal','-shm']){
      const stat=lstatSync(this.file+suffix,{throwIfNoEntry:false})
      if(stat&&(!stat.isFile()||stat.nlink!==1))throw Error('unsafe-shadow-index-path')
    }
    let db=new DatabaseSync(this.file,{enableForeignKeyConstraints:true})
    try{
      db.exec('PRAGMA trusted_schema=OFF; PRAGMA secure_delete=ON')
      const v=db.prepare('PRAGMA user_version').get()?.user_version
      if(v===0){
        const tables=db.prepare("SELECT name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").all()
        const columns=db.prepare("PRAGMA table_info(evidence)").all().map(row=>row.name).join(',')
        if(tables.length&&!(tables.length===1&&tables[0]?.name==='evidence'&&columns==='story,scope,revision,source,signals'))
          throw Error('unexpected-shadow-index-schema')
        // Replace the legacy text cache instead of migrating or retaining its payload.
        db.close();this.clear()
        db=new DatabaseSync(this.file,{enableForeignKeyConstraints:true})
        db.exec(`PRAGMA trusted_schema=OFF; PRAGMA secure_delete=ON;
          CREATE TABLE context(branch TEXT PRIMARY KEY, anchor TEXT NOT NULL, sequence INTEGER NOT NULL) STRICT;
          CREATE TABLE evidence(branch TEXT NOT NULL REFERENCES context(branch) ON DELETE CASCADE,
            revision TEXT NOT NULL, PRIMARY KEY(branch,revision)) STRICT;
          PRAGMA application_id=${applicationId}; PRAGMA user_version=${version};`)
      }else if(v!==version||db.prepare('PRAGMA application_id').get()?.application_id!==applicationId)throw Error('unknown-shadow-index-version')
      return this.db=db
    }catch(error){try{db.close()}catch{/* Already closed during replacement. */}throw error}
  }
  sync(anchor:MemoryShadowContext,revisions:readonly string[],valid:(branch:string)=>MemoryShadowContext|null,rebuild:boolean){
    try{this.write(anchor,revisions,valid,rebuild)}
    catch(error){
      if(!invalidIndex(error))throw error
      this.clear()
      this.write(anchor,revisions,valid,true)
    }
  }
  private write(anchor:MemoryShadowContext,revisions:readonly string[],valid:(branch:string)=>MemoryShadowContext|null,rebuild:boolean){
    const db=this.open(), contexts=db.prepare('SELECT branch,anchor FROM context ORDER BY sequence DESC, branch LIMIT ?').all(maxBranches+1)
    const stale:string[]=[]
    // Compare stored branch anchors with canonical state; a stale or removed context
    // owns no records. A sibling's independent membership is unaffected.
    for(const row of contexts){
      const branch=String(row.branch), current=branch===anchor.branch?anchor:valid(branch)
      if(!current||JSON.stringify(current)!==row.anchor)stale.push(branch)
    }
    const active=db.prepare('SELECT revision FROM evidence WHERE branch=? ORDER BY revision').all(anchor.branch).map(r=>String(r.revision))
    const wanted=[...new Set(revisions)].sort()
    const matching=contexts.some(r=>r.branch===anchor.branch&&r.anchor===JSON.stringify(anchor))
    if(matching&&contexts.length<=maxBranches&&!rebuild&&!stale.length&&active.length===wanted.length&&active.every((r,i)=>r===wanted[i]))return
    db.exec('BEGIN IMMEDIATE')
    try{
      const remove=db.prepare('DELETE FROM context WHERE branch=?')
      for(const branch of stale)remove.run(branch)
      if(!matching||rebuild||active.length!==wanted.length||active.some((r,i)=>r!==wanted[i])){
        remove.run(anchor.branch)
        db.prepare('INSERT INTO context VALUES (?,?,COALESCE((SELECT MAX(sequence)+1 FROM context),1))').run(anchor.branch,JSON.stringify(anchor))
        const insert=db.prepare('INSERT INTO evidence VALUES (?,?)')
        for(const id of wanted)insert.run(anchor.branch,id)
      }
      db.prepare('DELETE FROM context WHERE branch NOT IN (SELECT branch FROM context ORDER BY sequence DESC, branch LIMIT ?)').run(maxBranches)
      db.exec('COMMIT')
    }catch(error){db.exec('ROLLBACK');throw error}
  }
}
