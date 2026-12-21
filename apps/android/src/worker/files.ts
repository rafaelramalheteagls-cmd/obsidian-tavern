import {ensure} from '@tavern/core'
import type {AssetFiles,DocumentStore} from '@tavern/server/platform'
import type {SqlDatabase} from '@tavern/database'

// Small app files kept in their own SQLite database (OPFS), so each write is one durable transaction.
export function prepareFiles(db:SqlDatabase){
  db.exec(`CREATE TABLE IF NOT EXISTS documents(name TEXT PRIMARY KEY,text TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS assets(id TEXT PRIMARY KEY,bytes BLOB NOT NULL) STRICT`)
}

const plainName=(name:string)=>ensure(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(name)&&!name.includes('..'),'unsafe-path')

/** Preferences, connections and markers: one row per document name. */
export class SqlDocuments implements DocumentStore{
  constructor(private db:SqlDatabase){}
  read(name:string){
    plainName(name)
    const row=this.db.prepare('SELECT text FROM documents WHERE name=?').get(name)
    return row?String(row.text):null
  }
  write(name:string,text:string){
    plainName(name)
    this.db.prepare('INSERT INTO documents(name,text) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET text=excluded.text').run(name,text)
  }
  create(name:string,text:string){
    plainName(name)
    const {changes}=this.db.prepare('INSERT INTO documents(name,text) VALUES(?,?) ON CONFLICT(name) DO NOTHING').run(name,text)
    ensure(Number(changes)===1,'document-exists')
  }
  exists(name:string){
    plainName(name)
    return !!this.db.prepare('SELECT 1 AS found FROM documents WHERE name=?').get(name)
  }
  remove(name:string){
    plainName(name)
    this.db.prepare('DELETE FROM documents WHERE name=?').run(name)
  }
}

/** Character images (WebP), keyed by their SHA-256 id. */
export class SqlAssets implements AssetFiles{
  constructor(private db:SqlDatabase){}
  private id(id:string){ensure(/^[0-9a-f]{64}$/.test(id),'unsafe-asset-path');return id}
  size(id:string){
    const row=this.db.prepare('SELECT length(bytes) AS size FROM assets WHERE id=?').get(this.id(id))
    return row?Number(row.size):null
  }
  read(id:string){
    const row=this.db.prepare('SELECT bytes FROM assets WHERE id=?').get(this.id(id))
    ensure(row&&row.bytes instanceof Uint8Array,'unknown-asset')
    return row.bytes
  }
  create(id:string,bytes:Uint8Array){
    const {changes}=this.db.prepare('INSERT INTO assets(id,bytes) VALUES(?,?) ON CONFLICT(id) DO NOTHING').run(this.id(id),bytes)
    return Number(changes)===1
  }
  remove(id:string){
    this.db.prepare('DELETE FROM assets WHERE id=?').run(this.id(id))
  }
}
