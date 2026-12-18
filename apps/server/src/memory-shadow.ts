import {createHash} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {join} from 'node:path'
import {ensure,guardOf,matches,pathTo,type Guard,type Repository,type Revision,type State} from '@tavern/core'
import {normalizeShadow,shadowSignals,type ShadowEvidence,type ShadowSource} from '@tavern/memory-engine'
import type {MemoryShadowReport} from '@tavern/contracts'
import {historicalOmp,ompSource} from './omp-history.ts'

const indexFile='memory-shadow-v1.sqlite'
const windowSize=256
const budget=384
const maxSnippets=5
const same=(a:string,b:string)=>normalizeShadow(a)===normalizeShadow(b)
const keyOf=(r:ShadowEvidence)=>r.kind+':'+normalizeShadow(r.key)
function terms(value:string){
  return [...new Set(normalizeShadow(value).match(/[\p{L}\p{N}]{2,}/gu)??[])].filter(word=>!stop.has(word)).slice(0,24)
}
const stop=new Set('where is are the now what who has have owns holds holding does did was were of for at in and on to which this me tell please quest goal objective inventory possession location tem quem onde agora qual quais esta estar com das dos para que uma uns fica objetivo missao localizacao posse inventario'.split(' '))
type Row=ShadowEvidence&{revision:string;position:number}
type Scope={state:State;guard:Guard;story:string;scope:string;character:string;configuration:string;path:Revision[]}

export class ShadowMemory {
  private db:DatabaseSync|undefined
  constructor(private repo:Repository,private root:string,private enabled:()=>boolean){}
  close(){
    this.db?.close()
    this.db=undefined
  }
  private storage(){
    if(this.db)return this.db
    const db=new DatabaseSync(join(this.root,indexFile),{enableForeignKeyConstraints:true})
    try{
      db.exec(`PRAGMA trusted_schema=OFF; CREATE TABLE IF NOT EXISTS evidence (
        story TEXT NOT NULL, scope TEXT NOT NULL, revision TEXT NOT NULL, source TEXT NOT NULL, signals TEXT NOT NULL,
        PRIMARY KEY(story, scope, revision)
      ) STRICT;`)
      return this.db=db
    }catch(e){db.close();throw e}
  }
  private scope(branch:string):Scope|undefined{
    const window=this.repo.readMemoryWindow?.(branch,windowSize)
    const state=window?.state??this.repo.read(), b=state.branches[branch]
    ensure(b&&Object.hasOwn(state.branches,branch),'unknown-branch')
    const configuration=state.sessionConfigurations[state.sessions[b.story]?.configuration??'']
    const pin=configuration?.characterRevision
    const character=window?window.character:pin?this.repo.readLibrary?.().characterRevisions[pin]:undefined
    // There is no per-actor confidentiality model for group/world sessions.
    if(!configuration||!character||character.fields.kind!=='character')return
    const persona=configuration.persona?.revision??null
    return {state,guard:guardOf(b),story:b.story,scope:JSON.stringify([pin,persona]),character:character.fields.name,configuration:configuration.id,path:window?.path??pathTo(state,b.head).filter(revision=>revision.story===b.story&&revision.role==='assistant').slice(-windowSize)}
  }
  private accepted(s:Scope,revision:Revision){
    let source:Revision|undefined=revision
    for(let depth=0;source?.kind==='edit'&&depth<32;depth++){
      source=source.derived?s.state.revisions[source.derived]:undefined
    }
    const attempt=ompSource(s.state,source)
    const canonical=source?.kind==='repair-nexus'&&source.derived?s.state.revisions[source.derived]:source
    if(!attempt||!canonical||canonical.story!==s.story||attempt.status!=='accepted'||attempt.reason!=='stop'||attempt.mode==='impersonate'||
       attempt.compilation?.trigger==='group_chat'||s.state.candidates[attempt.id]?.revision!==canonical.id||
       s.state.branches[attempt.branch]?.story!==s.story)return
    const configuration=s.state.sessionConfigurations[attempt.configuration??'']
    if(!configuration||configuration.session!==s.story||JSON.stringify([configuration.characterRevision,configuration.persona?.revision??null])!==s.scope)return
    return {attempt,edited:source?.id!==revision.id}
  }
  private collect(s:Scope,rebuild=false){
    // All writes happen after acceptance and outside the canonical transaction.
    // Read and write only the current canonical ancestry, never search the cache globally.
    const db=this.storage(), read=db.prepare('SELECT signals FROM evidence WHERE story=? AND scope=? AND revision=? AND source=?')
    const write=db.prepare('INSERT OR REPLACE INTO evidence VALUES (?,?,?,?,?)')
    let presets:ReturnType<NonNullable<Repository['readPresets']>>|undefined
    const rows:{revision:string;source:ShadowSource}[]=[]
    let changed=false
    try{
      if(rebuild){db.exec('BEGIN');changed=true;db.prepare('DELETE FROM evidence WHERE story=? AND scope=?').run(s.story,s.scope)}
      for(const revision of s.path){
        const accepted=this.accepted(s,revision)
        if(!accepted)continue
        const plan=accepted.attempt.compilation
        if(!plan?.omp&&plan?.policy==='preset-3.4')presets??=this.repo.readPresets?.()
        const contract=historicalOmp(accepted.attempt,presets)
        const source=createHash('sha256').update(JSON.stringify([revision.text,contract,accepted.edited])).digest('hex')
        const cached=read.get(s.story,s.scope,revision.id,source)
        let signals:ShadowSource
        if(cached)signals=JSON.parse(String(cached.signals)) as ShadowSource
        else{
          signals=shadowSignals(revision.text,s.character,contract,!accepted.edited)
          if(!changed){db.exec('BEGIN');changed=true}
          write.run(s.story,s.scope,revision.id,source,JSON.stringify(signals))
        }
        rows.push({revision:revision.id,source:signals})
      }
      if(changed)db.exec('COMMIT')
      return rows
    }catch(error){if(changed)db.exec('ROLLBACK');throw error}
  }
  warm(branch:string){
    if(!this.enabled())return
    try{const scope=this.scope(branch);if(scope&&scope.path.length)this.collect(scope)}catch{/* Isolation: not a generation/operation failure. */}
  }
  inspect(branch:string,query:string,rulesOnly:boolean,rebuild:boolean):MemoryShadowReport{
    const started=performance.now()
    const finish=(reason:MemoryShadowReport['reason'],evidence:MemoryShadowReport['evidence']=[],tokens=0):MemoryShadowReport=>
      ({enabled:this.enabled(),strategy:rulesOnly?'deterministic':'hybrid',reason,evidence,tokens,elapsedMs:performance.now()-started,window:windowSize})
    if(!this.enabled())return finish('disabled')
    try{
      const scope=this.scope(branch)
      if(!scope)return finish('unsupported-scope')
      const state=new Map<string,Row>()
      const rows=this.collect(scope,rebuild)
      for(const [position,{revision,source}] of rows.entries()){
        const grouped=new Map<string,ShadowEvidence[]>()
        for(const row of rulesOnly?source.rules:[...source.rules,...source.tracker]){
          const key=keyOf(row)
          grouped.set(key,[...grouped.get(key)??[],row])
        }
        for(const [key,row] of state){
          if(source.uncertain.includes(row.kind)&&!grouped.has(key)&&row.state!=='contradictory')
            state.set(key,{...row,state:'possibly-stale'})
        }
        for(const [key,claims] of grouped){
          const prose=claims.filter(row=>row.origin==='prose'),tracker=claims.filter(row=>row.origin==='omp')
          // Different sequential lines of accepted narration can represent a transition.
          const direct=prose.at(-1), proposed=tracker.at(-1), prior=state.get(key)
          const row=direct??proposed!
          const distinct=new Set(tracker.map(x=>normalizeShadow(x.value))).size>1
          const conflict=distinct||!!(proposed&&direct&&!same(proposed.value,direct.value))
          if(conflict)state.set(key,{...row,value:'',state:'contradictory',origin:direct?'both':'omp',revision,position})
          else if(direct)state.set(key,{...direct,origin:proposed?'both':'prose',revision,position})
          // Tracker-only inventory must not expose an item name first seen in an untrusted tracker.
          else if((!prior&&row.kind==='possession')||prior?.state==='contradictory')continue
          else if(prior&&(!same(prior.value,row.value)||source.uncertain.includes(row.kind)))
            state.set(key,{...prior,state:'possibly-stale'})
          else if(!prior)state.set(key,{...row,revision,position})
        }
      }
      const question=terms(query)
      const q=normalizeShadow(query)
      const kind=/\b(?:where|location|onde|localizacao)\b/.test(q)?'location':
        /\b(?:quest|mission|objective|goal|missao|objetivo)\b/.test(q)?'goal':
        /\b(?:owns|custody|possession|holding|quem|posse|inventario)\b/.test(q)?'possession':undefined
      const ranked=[...state.values()].flatMap(row=>{
        if(kind&&row.kind!==kind)return []
        const key=terms(row.key), value=row.state==='confirmed'?terms(row.value):[]
        const typed=kind===row.kind&&key.length>0&&key.every(word=>question.includes(word))
        const matches=question.filter(word=>[...key,...value].includes(word)).length
        return !question.length||typed||(!rulesOnly&&matches>0&&matches>=Math.ceil(question.length*.5))
          ?[{row,score:typed?2:question.length?matches/question.length:0}]:[]
      }).sort((a,b)=>b.score-a.score||b.row.position-a.row.position)
      const evidence:MemoryShadowReport['evidence']=[]
      let tokens=0
      for(const {row} of ranked){
        // A withheld state supplies only provenance and reason, not the stale/tracker-only value.
        const value=row.state==='confirmed'?row.value:null
        const cost=Math.ceil(Buffer.byteLength([row.key,value].filter(Boolean).join(' '),'utf8')/3)+4
        if(tokens+cost>budget)continue
        evidence.push({kind:row.kind,key:row.key,value,state:row.state,origin:row.origin,revision:row.revision,
          span:{start:row.start,end:row.end}})
        tokens+=cost
        if(evidence.length===maxSnippets)break
      }
      const current=this.repo.readMemoryHead?this.repo.readMemoryHead(branch):(()=>{
        const state=this.repo.read(),guard=state.branches[branch]
        return guard&&{guard,configuration:state.sessions[scope.story]?.configuration}
      })()
      if(!current||!matches(current.guard,scope.guard)||current.configuration!==scope.configuration)return finish('stale-view')
      if(!evidence.length)return finish('no-match')
      return finish(evidence.some(row=>row.state==='confirmed')?'recovered':'withheld',evidence,tokens)
    }catch(error){
      if(error instanceof Error&&error.message==='unknown-branch')throw error
      return finish('unavailable')
    }
  }
}
