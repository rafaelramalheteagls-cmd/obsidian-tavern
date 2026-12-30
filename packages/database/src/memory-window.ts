import {transaction} from './transaction.ts'
import type {SqlDatabase,SqlValue} from './sql.ts'
import {asEdited,emptyState,ensure,guardOf,type CharacterRevision,type MemoryWindow,type Revision,type State} from '@tavern/core'

type Table='branches'|'sessions'|'sessionConfigurations'|'revisions'|'attempts'|'candidates'|'characterRevisions'
type RecordFor<T extends Table>=T extends keyof State?State[T][string]:CharacterRevision
function reader(db:SqlDatabase){
  const queries={branches:db.prepare('SELECT data FROM branches WHERE id=?'),sessions:db.prepare('SELECT data FROM sessions WHERE id=?'),
    sessionConfigurations:db.prepare('SELECT data FROM sessionConfigurations WHERE id=?'),revisions:db.prepare('SELECT data FROM revisions WHERE id=?'),
    attempts:db.prepare('SELECT data FROM attempts WHERE id=?'),candidates:db.prepare('SELECT data FROM candidates WHERE id=?'),
    characterRevisions:db.prepare('SELECT data FROM characterRevisions WHERE id=?')}
  return function read<T extends Table>(table:T,id:string){
    const row=queries[table].get(id)
    return row?JSON.parse(String(row.data)) as RecordFor<T>:undefined
  }
}

export function readMemoryHead(db:SqlDatabase,branch:string){
  const row=db.prepare(`SELECT b.data AS branch, json_extract(s.data,'$.configuration') AS configuration
    FROM branches b JOIN sessions s ON s.id=json_extract(b.data,'$.story') WHERE b.id=?`).get(branch)
  if(!row)return
  const b=JSON.parse(String(row.branch)) as State['branches'][string]
  return {guard:guardOf(b),configuration:String(row.configuration),story:b.story}
}

// Production storage is JSON rows keyed by immutable IDs. Select only a bounded ancestry,
// with no schema change or scan of candidates belonging to other branches/sessions.
export function readMemoryWindow(db:SqlDatabase,branch:string,limit:number):MemoryWindow{
  ensure(Number.isSafeInteger(limit)&&limit>0&&limit<=256,'invalid-memory-limit')
  return transaction(db,'read',()=>{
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
        state.revisions[r.id]=r
        const version=b.edited&&Object.hasOwn(b.edited,r.id)?read('revisions',b.edited[r.id]!):undefined
        if(version)state.revisions[version.id]=version
        path.push(asEdited(state,r,b.edited))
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
    return {state,path:path.reverse(),...(character?{character}:{})}
  })
}

// Metadata only: no narrative/candidate body is returned to the catalog. Each
// page is taken from one canonical read transaction and has its own context check.
export function readMemoryReferences(db:SqlDatabase, branch:string, cursor:string, stop:string|null){
  return transaction(db,'read',()=>{
    const head=readMemoryHead(db,branch)
    const configuration=db.prepare(`SELECT json_extract(data,'$.characterRevision') AS character,
      json_extract(data,'$.persona.revision') AS persona, json_extract(data,'$.session') AS session,
      json_extract(data,'$.group') AS members
      FROM sessionConfigurations WHERE id=?`)
    const binding=head&&configuration.get(head.configuration)
    const character=binding&&db.prepare("SELECT json_extract(data,'$.fields.kind') AS kind FROM characterRevisions WHERE id=?").get(binding.character??null)
    if(!head||!binding||binding.session!==head.story||binding.members!==null||character?.kind!=='character'){
      return
    }
    const revision=db.prepare(`SELECT id, story, parent, derived, attempt, json_extract(data,'$.kind') AS kind,
      json_extract(data,'$.role') AS role FROM revisions WHERE id=?`)
    const attempt=db.prepare(`SELECT a.status, a.reason, a.mode, a.configuration, a.trigger, b.story, c.revision
      FROM (SELECT branch, json_extract(data,'$.status') AS status, json_extract(data,'$.reason') AS reason,
        json_extract(data,'$.mode') AS mode, json_extract(data,'$.configuration') AS configuration,
        json_extract(data,'$.compilation.trigger') AS trigger FROM attempts WHERE id=?) a
      JOIN branches b ON b.id=a.branch JOIN candidates c ON c.id=?`)
    const refs:{revision:string;source:string}[]=[]
    const visited:string[]=[]
    let next:string|null=cursor
    for(let i=0;next!==null&&next!==stop&&i<128;i++){
      const r:Record<string,SqlValue>|undefined=revision.get(next)
      ensure(r?.story===head.story,'invalid-lineage')
      visited.push(next)
      next=r.parent===null?null:String(r.parent)
      if(r.role!=='assistant')continue
      let origin:typeof r|undefined=r
      for(let depth=0;origin?.kind==='edit'&&depth<32;depth++)
        origin=origin.derived===null?undefined:revision.get(origin.derived!)
      if(origin?.kind==='repair-nexus')origin=origin.derived===null?undefined:revision.get(origin.derived!)
      if(!origin||origin.kind==='edit'||origin.story!==head.story||origin.role!=='assistant'||origin.attempt===null)continue
      const a=attempt.get(origin.attempt!,origin.attempt!)
      if(!a||a.revision!==origin.id||a.story!==head.story||a.status!=='accepted'||a.reason!=='stop'||a.mode==='impersonate'||a.trigger==='group_chat')continue
      const scope=a.configuration===head.configuration?binding:configuration.get(a.configuration??null)
      if(scope?.session===head.story&&scope.members===null&&scope.character===binding.character&&scope.persona===binding.persona)
        refs.push({revision:String(r.id),source:String(origin.id)})
    }
    return {head,refs,visited,next}
  })
}
