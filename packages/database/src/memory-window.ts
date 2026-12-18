import type {DatabaseSync} from 'node:sqlite'
import {emptyState,ensure,guardOf,type CharacterRevision,type MemoryWindow,type Revision,type State} from '@tavern/core'

type Table='branches'|'sessions'|'sessionConfigurations'|'revisions'|'attempts'|'candidates'|'characterRevisions'
type RecordFor<T extends Table>=T extends keyof State?State[T][string]:CharacterRevision
function reader(db:DatabaseSync){
  const queries={branches:db.prepare('SELECT data FROM branches WHERE id=?'),sessions:db.prepare('SELECT data FROM sessions WHERE id=?'),
    sessionConfigurations:db.prepare('SELECT data FROM sessionConfigurations WHERE id=?'),revisions:db.prepare('SELECT data FROM revisions WHERE id=?'),
    attempts:db.prepare('SELECT data FROM attempts WHERE id=?'),candidates:db.prepare('SELECT data FROM candidates WHERE id=?'),
    characterRevisions:db.prepare('SELECT data FROM characterRevisions WHERE id=?')}
  return function read<T extends Table>(table:T,id:string){
    const row=queries[table].get(id)
    return row?JSON.parse(String(row.data)) as RecordFor<T>:undefined
  }
}

export function readMemoryHead(db:DatabaseSync,branch:string){
  const row=db.prepare(`SELECT b.data AS branch, json_extract(s.data,'$.configuration') AS configuration
    FROM branches b JOIN sessions s ON s.id=json_extract(b.data,'$.story') WHERE b.id=?`).get(branch)
  if(!row)return
  const b=JSON.parse(String(row.branch)) as State['branches'][string]
  return {guard:guardOf(b),configuration:String(row.configuration),story:b.story}
}

// Production storage is JSON rows keyed by immutable IDs. Select only a bounded ancestry,
// with no schema change or scan of candidates belonging to other branches/sessions.
export function readMemoryWindow(db:DatabaseSync,branch:string,limit:number):MemoryWindow{
  ensure(Number.isSafeInteger(limit)&&limit>0&&limit<=256,'invalid-memory-limit')
  db.exec('BEGIN')
  try{
    const read=reader(db),state=emptyState(),path:Revision[]=[]
    const b=read('branches',branch)
    ensure(b,'unknown-branch')
    state.branches[b.branch]=b
    const session=read('sessions',b.story)
    const configuration=session&&read('sessionConfigurations',session.configuration)
    const character=configuration?.characterRevision?read('characterRevisions',configuration.characterRevision):undefined
    if(session&&configuration&&character?.fields.kind==='character'){
      state.sessions[b.story]=session
      state.sessionConfigurations[configuration.id]=configuration
      const seen=new Set<string>()
      let current:string|null=b.head
      for(let step=0;current&&step<limit*4&&path.length<limit;step++){
        const r:Revision|undefined=read('revisions',current)
        ensure(r&&r.story===b.story&&!seen.has(current),'invalid-lineage')
        seen.add(current);current=r.parent
        if(r.role!=='assistant')continue
        path.push(r);state.revisions[r.id]=r
        let origin:Revision|undefined=r
        for(let depth=0;origin?.kind==='edit'&&depth<32;depth++){
          origin=origin.derived?read('revisions',origin.derived):undefined
          if(origin)state.revisions[origin.id]=origin
        }
        if(origin?.kind==='repair-nexus'&&origin.derived){
          origin=read('revisions',origin.derived)
          if(origin)state.revisions[origin.id]=origin
        }
        if(!origin?.attempt||origin.story!==b.story)continue
        const a=read('attempts',origin.attempt)
        if(!a||a.status!=='accepted')continue
        const authorBranch=state.branches[a.branch]??read('branches',a.branch)
        if(authorBranch?.story!==b.story)continue
        const sourceConfiguration=a.configuration?(state.sessionConfigurations[a.configuration]??read('sessionConfigurations',a.configuration)):undefined
        if(sourceConfiguration?.session!==b.story)continue
        const candidate=read('candidates',a.id)
        if(candidate?.revision!==origin.id)continue
        state.attempts[a.id]=a;state.branches[a.branch]=authorBranch;state.sessionConfigurations[sourceConfiguration.id]=sourceConfiguration
        // No candidate content is needed, only the accepted revision link.
        state.candidates[a.id]={attempt:a.id,revision:candidate.revision,text:''}
      }
    }
    db.exec('COMMIT')
    return {state,path:path.reverse(),...(character?{character}:{})}
  }catch(error){db.exec('ROLLBACK');throw error}
}
