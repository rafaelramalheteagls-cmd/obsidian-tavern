import type {SqlDatabase,SqlRow,SqlStatement,SqlValue} from '@tavern/database'

// SqlDatabase over the SQLite WASM "oo1" API, for a database in the OPFS SAH pool (dedicated worker only).
// Statements are cached per SQL text and reset after each use. A nested use of the same SQL (a callback
// inside a run) gets its own temporary statement; iterate always uses its own.

/** The part of sqlite-wasm's oo1 Stmt that this adapter uses. */
export type WasmStatement={
  bind(values:readonly SqlValue[]):unknown
  step():boolean
  get(target:Record<string,never>):SqlRow
  reset(clearBindings?:boolean):unknown
  finalize():unknown
}
/** The part of sqlite-wasm's oo1 DB that this adapter uses. */
export type WasmDb={
  exec(sql:string):unknown
  prepare(sql:string):WasmStatement
  changes(total?:boolean,sixtyFour?:boolean):number|bigint
  close():unknown
}

export function wasmDatabase(db:WasmDb):SqlDatabase{
  const cache=new Map<string,{statement:WasmStatement;busy:boolean}>()
  let open=true
  db.exec('PRAGMA foreign_keys=ON')
  function use<T>(sql:string,work:(statement:WasmStatement)=>T):T{
    if(!open)throw Error('database-closed')
    let entry=cache.get(sql)
    const temporary=!!entry?.busy
    if(!entry||temporary){
      const statement=db.prepare(sql)
      if(temporary)entry={statement,busy:false}
      else cache.set(sql,entry={statement,busy:false})
    }
    const current=entry
    current.busy=true
    try{return work(current.statement)}
    finally{
      current.busy=false
      current.statement.reset(true)
      if(temporary)current.statement.finalize()
    }
  }
  const bind=(statement:WasmStatement,params:SqlValue[])=>{if(params.length)statement.bind(params)}
  function statement(sql:string):SqlStatement{
    return {
      run:(...params)=>use(sql,s=>{bind(s,params);while(s.step()){/* drain */}return {changes:db.changes()}}),
      get:(...params)=>use(sql,s=>{bind(s,params);return s.step()?s.get({}):undefined}),
      all:(...params)=>use(sql,s=>{bind(s,params);const rows:SqlRow[]=[];while(s.step())rows.push(s.get({}));return rows}),
      // Lazy, on its own statement, finalized when the caller stops or finishes.
      iterate:function*(...params){
        if(!open)throw Error('database-closed')
        const s=db.prepare(sql)
        try{bind(s,params);while(s.step())yield s.get({})}
        finally{s.finalize()}
      }
    }
  }
  return {
    exec(sql){if(!open)throw Error('database-closed');db.exec(sql)},
    prepare:statement,
    close(){
      if(!open)return
      open=false
      for(const {statement} of cache.values())statement.finalize()
      cache.clear()
      db.close()
    }
  }
}
