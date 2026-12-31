import { asEdited, ensure, guardOf, matches, move, pathTo, snapshot, tipOf, withoutOmitted, type Attempt, type Branch, type Omission,
  type Guard, type Mode, type Revision, type Snapshot, type State } from '@tavern/core'

export * from './group.ts'

export type Reduce = (base: Snapshot, id: string, role: string, text: string) => Snapshot
export function active(s: State, g: Guard) {
  const b = s.branches[g.branch]
  ensure(b && matches(b,g), 'stale')
  return b
}
export function create(s: State, id: string, title: string, at: number) {
  ensure(title.trim() && title.length <= 120 && !s.stories[id], 'invalid-title')
  const root = 'r-'+id
  s.stories[id] = {id,root,title,created:at,version:1}
  s.branches[id] = {story:id,branch:id,name:'Main',fork:root,source:null,head:root,epoch:0}
  s.revisions[root] = {id:root,story:id,slot:root,kind:'root',role:'system',actor:'system',text:'',at,
    parent:null,derived:null,attempt:null}
  s.snapshots[root] = snapshot(root,10)
  return id
}
function storeTurn(s:State,revision:Revision,reduce:Reduce) {
  ensure(revision.parent && !s.revisions[revision.id], 'invalid-turn')
  const base = s.snapshots[revision.parent]
  ensure(base,'invalid-base')
  s.snapshots[revision.id] = reduce(base,revision.id,revision.role,revision.text)
  s.revisions[revision.id] = revision
}
function writeTurn(s:State, b:Branch, revision:Revision, reduce:Reduce) {
  storeTurn(s,revision,reduce)
  return move(s,b,revision.id)
}
/** The user message a chat ends with, sent, edited, branched or rolled back to, while no reply to it is on its way. */
export function retryableTurn(s:State,g:Guard){
  const turn=s.revisions[g.head]
  if(!turn?.parent||turn.role!=='user')return undefined
  return Object.values(s.attempts).some(attempt=>attempt.branch===g.branch&&attempt.base===turn.id&&attempt.mode==='normal'&&
    ['running','ready','partial'].includes(attempt.status))?undefined:turn.id
}
export function begin(s:State, g:Guard, mode:Mode, id:string, owner:string, at:number, text:string, reduce:Reduce,retryTurn?:string) {
  let b = active(s,g)
  ensure(!s.attempts[id], 'duplicate-attempt')
  if(retryTurn)ensure(mode==='normal'&&!text&&retryableTurn(s,g)===retryTurn,'stale')
  if (mode === 'normal' && text.length) {
    const user = 'u-'+id
    b = writeTurn(s,b,{id:user,story:b.story,parent:b.head,slot:user,derived:null,kind:'send',
      role:'user',actor:'traveler',text,at,attempt:null},reduce)
  } else ensure(!text, 'unexpected-input')
  const replace = mode !== 'normal' && mode !== 'impersonate'
  const target = replace ? s.revisions[b.head] : null
  ensure(!replace || (target?.role === 'assistant' && target.parent), 'assistant-required')
  s.attempts[id] = { ...guardOf(b), id,mode,owner,created:at,base:target?.parent ?? b.head,
    target:target?.id ?? null, prefix:mode === 'continue' ? target!.text : '',
    status:'running',reason:'',profile:'offline-v1' }
  return id
}
/** Stores what the user says without asking for a reply. */
export function say(s:State,g:Guard,id:string,text:string,at:number,reduce:Reduce){
  const b=active(s,g),user='u-'+id
  ensure(text.trim()&&text.length<=8000,'invalid-text')
  writeTurn(s,b,{id:user,story:b.story,parent:b.head,slot:user,derived:null,kind:'send',role:'user',actor:'traveler',text,at,attempt:null},reduce)
  return b.branch
}
export function owned(s:State, id:string, owner:string) {
  const a = s.attempts[id]
  ensure(a && a.owner === owner,'unknown-attempt')
  return a
}
function clear(s:State, a:Attempt) {
  a.prefix = ''
  if (s.candidates[a.id]) s.candidates[a.id]!.text = ''
}
export function cancel(s:State, id:string, owner:string) {
  const a = owned(s,id,owner)
  if (a.status === 'running' || a.status === 'ready') {
    a.status = 'cancelled'
    clear(s,a)
  }
  return a.status
}
export type End = 'stop' | 'length' | 'interrupted' | 'failed'
export function finish(s:State, id:string, owner:string, suffix:string, end:End, retain:boolean,assembled?:string) {
  const a = owned(s,id,owner)
  if (a.status !== 'running') return a.status
  if (!matches(s.branches[a.branch]!,a)) { clear(s,a); return a.status = 'stale' }
  const text = assembled??a.prefix + suffix
  a.reason = end
  if (!suffix.trim() || text.includes('\0') || text.length > 32000 || end === 'failed' ||
    (end !== 'stop' && !retain)) {
    clear(s,a)
    return a.status = end === 'interrupted' ? 'interrupted' : 'failed'
  }
  if(a.completeTrackers&&assembled)a.trackerRecoveryRaw=suffix
  s.candidates[id] = {attempt:id,text,revision:null}
  return a.status = a.mode === 'impersonate' ? 'draft' : end === 'stop' ? 'ready' : 'partial'
}
export function revisePartial(s:State, id:string, owner:string, text:string) {
  const a = owned(s,id,owner)
  active(s,a)
  ensure(a.status === 'partial' && text.startsWith(a.prefix) && text.trim() && text.length <= 32000 && !text.includes('\0'),'invalid-partial')
  s.candidates[id]!.text = text
  return id
}
export function resume(s:State, id:string, owner:string, next:string, at:number) {
  const a = owned(s,id,owner)
  active(s,a)
  ensure(a.status === 'partial' && !s.attempts[next], 'invalid-partial')
  const {compilation:_previousCompilation,modelPlan:_previousModelPlan,lorePlan:_previousLore,manualMemoryPlan:_previousMemoryPlan,worldPlan:_previousWorld,...source}=a
  s.attempts[next] = {...source,id:next,resumedFrom:id,created:at,prefix:s.candidates[id]!.text,status:'running',reason:''}
  return next
}
export function discard(s:State, id:string, owner:string) {
  const a = owned(s,id,owner)
  ensure(['partial','ready','draft'].includes(a.status),'invalid-discard')
  clear(s,a)
  return a.status = 'discarded'
}
export function accept(s:State, id:string, owner:string, partial:boolean, at:number, reduce:Reduce,repaired?:string) {
  const a = owned(s,id,owner)
  const b = active(s,a)
  const candidate = s.candidates[id]
  ensure(candidate && a.status === (partial ? 'partial' : 'ready'), 'invalid-accept')
  const target = a.target ? s.revisions[a.target] : undefined
  const revision = 'a-'+id
  const accepted:Revision={id:revision,story:b.story,parent:a.base,derived:a.target,slot:target?.slot ?? revision,
    role:'assistant',actor:'guide',kind:a.mode,attempt:id,text:candidate.text,at}
  storeTurn(s,accepted,reduce)
  a.status = 'accepted'
  candidate.revision = revision
  if(repaired!==undefined){
    const fix={...accepted,id:'n-'+id,derived:revision,kind:'repair-nexus' as const,attempt:null,text:repaired,automaticRepair:true as const}
    writeTurn(s,b,fix,(_base,key)=>snapshot(key,s.snapshots[revision]!.coins))
    return fix.id
  }
  move(s,b,revision)
  return revision
}
export function select(s:State, g:Guard, id:string) {
  const b = active(s,g)
  const current = s.revisions[b.head]!
  const next = s.revisions[id]
  ensure(next && next.role === 'assistant' && next.slot === current.slot && next.parent === current.parent,'invalid-swipe')
  if (id !== b.head) move(s,b,id)
  return id
}
/** How a branch looks when it ends at one of its messages: with the marks of what is left, and with a correction of the last one as its own message. */
function ending(s:State,b:Branch,target:string){
  const head=tipOf(b.edited,target),ids=pathTo(s,target).map(row=>row.id)
  const left=<T,>(marks:Record<string,T>|undefined)=>Object.fromEntries(ids.flatMap(id=>marks&&Object.hasOwn(marks,id)?[[id,marks[id]!]]:[])) as Record<string,T>
  const omitted=left(b.omitted),{[target]:_own,...edited}=left(b.edited)
  // Correcting a hidden message does not show it to the AI.
  if(head!==target&&Object.hasOwn(omitted,target))omitted[head]=omitted[target]!
  return {head,marks:{...(Object.keys(omitted).length?{omitted}:{}),...(Object.keys(edited).length?{edited}:{})}}
}
export function fork(s:State,g:Guard,target:string,id:string,name:string) {
  const b = active(s,g)
  ensure(!s.branches[id] && pathTo(s,b.head).some(r=>r.id === target),'invalid-fork')
  const {head,marks}=ending(s,b,target)
  const branch: Branch = {branch:id,story:b.story,source:b.branch,name,fork:target,head,epoch:0,...marks}
  s.branches[id] = branch
  return branch
}
export function rollback(s:State,g:Guard,target:string,recovery:string) {
  const b = active(s,g)
  ensure(target !== b.head && pathTo(s,b.head).some(r=>r.id === target),'invalid-rollback')
  fork(s,g,b.head,recovery,'Recovery')
  if(b.edited){
    const {head,marks}=ending(s,b,target),{omitted:_omitted,edited:_edited,...rest}=b
    s.branches[b.branch]={...rest,...marks}
    move(s,g,head)
  }else move(s,g,target)
  return recovery
}
function mark(s:State,b:Branch,omitted:Record<string,Omission>){
  const {omitted:_before,...rest}=b
  s.branches[b.branch]={...rest,...(Object.keys(omitted).length?{omitted}:{})}
  return move(s,b,b.head)
}
/** Leaves a message out of what the AI gets, or takes it back in. The message, its replies and other branches stay as they are. */
export function hide(s:State,g:Guard,target:string,hidden:boolean){
  const b=active(s,g),{[target]:before,...others}=b.omitted??{}
  ensure(before!=='removed'&&pathTo(s,b.head).some(r=>r.id===target&&r.parent),'invalid-message')
  mark(s,b,hidden?{...others,[target]:'hidden'}:others)
  return b.branch
}
/** Takes one message out of the chat. The newest one is undone instead, like a rollback, so that the chat never ends with a message nobody sees. */
export function remove(s:State,g:Guard,target:string,recovery:string){
  const b=active(s,g),path=pathTo(s,b.head),omitted=b.omitted??{}
  ensure(omitted[target]!=='removed'&&path.some(r=>r.id===target&&r.parent),'invalid-message')
  if(target===b.head)rollback(s,g,path.findLast(r=>r.id!==target&&omitted[r.id]!=='removed')!.id,recovery)
  else mark(s,b,{...omitted,[target]:'removed'})
  return b.branch
}
/** Brings every removed message of this branch back. */
export function restoreRemoved(s:State,g:Guard){
  const b=active(s,g)
  mark(s,b,Object.fromEntries(Object.entries(b.omitted??{}).filter(([,how])=>how!=='removed')))
  return b.branch
}
export function renameBranch(s:State,g:Guard,label:string){
  const b=active(s,g)
  s.branches[b.branch]={...b,label}
  move(s,b,b.head)
}
export function edit(s:State,g:Guard,target:string,id:string,text:string,at:number,reduce:Reduce) {
  const b = active(s,g)
  const prior = s.revisions[target]
  ensure(prior?.parent,'invalid-edit')
  const dest = target === b.head ? b : fork(s,g,target,'fork-'+id,'Edit')
  const moved=writeTurn(s,dest,{...prior,id,derived:target,kind:'edit',attempt:null,text,at},reduce)
  // Correcting a hidden message does not show it to the AI.
  if(moved.omitted?.[target]==='hidden')s.branches[moved.branch]={...moved,omitted:{...moved.omitted,[id]:'hidden'}}
  return dest.branch
}
/**
 * Corrects an older message where it is: the messages after it stay, and so do other branches. The message itself is never changed.
 * Its own text again takes the correction away. The newest message is edited as always.
 */
export function correct(s:State,g:Guard,target:string,id:string,text:string,at:number,reduce:Reduce){
  const b=active(s,g),prior=s.revisions[target]
  if(target===b.head)return edit(s,g,target,id,text,at,reduce)
  ensure(prior?.parent&&b.omitted?.[target]!=='removed'&&pathTo(s,b.head).some(r=>r.id===target),'invalid-edit')
  if(text===asEdited(s,prior,b.edited).text)return b.branch
  const {edited:before,...rest}=b,{[target]:_own,...others}=before??{}
  const back=text===prior.text,edited=back?others:{...others,[target]:id}
  if(!back)storeTurn(s,{...prior,id,derived:target,kind:'edit',attempt:null,text,at},reduce)
  s.branches[b.branch]={...rest,...(Object.keys(edited).length?{edited}:{})}
  move(s,b,b.head)
  return b.branch
}
export function repairNexus(s:State,g:Guard,id:string,text:string,at:number) {
  const branch=active(s,g),prior=s.revisions[branch.head]!
  ensure(prior.role==='assistant'&&prior.attempt&&prior.parent,'repair-unavailable')
  const coins=s.snapshots[prior.id]!.coins
  writeTurn(s,branch,{...prior,id,derived:prior.id,kind:'repair-nexus',attempt:null,text,at},(_base,revision)=>snapshot(revision,coins))
  return branch.branch
}
export function inputs(s:State, a:Attempt) {
  const {omitted,edited}=active(s,a)
  ensure(a.status === 'running','inactive')
  return { history:withoutOmitted(pathTo(s,a.base).slice(1).map(row=>asEdited(s,row,edited)),omitted), prefix:a.prefix, base:a.base,
    mode:a.prefix ? 'continue' as const : a.mode, actor:a.mode === 'impersonate' ? 'traveler' : 'guide' }
}

export type ImportTurn={role:'user'|'assistant';texts:readonly string[];selected:number;at:number;speaker?:string;author?:string}
/**
 * Writes an already-validated external transcript onto an empty branch as accepted history.
 * Assistant alternatives share a slot and parent, so they behave like native swipes.
 */
export function importTurns(s:State,g:Guard,id:string,turns:readonly ImportTurn[],reduce:Reduce){
  const b=active(s,g)
  ensure(b.head===s.stories[b.story]?.root&&turns.length>0,'invalid-import')
  let alternatives=0,head=b.head
  for(const [index,turn] of turns.entries()){
    ensure(turn.texts.length>0&&turn.selected>=0&&turn.selected<turn.texts.length,'invalid-import')
    const parent=head,slot=id+'-'+index
    let chosen=''
    for(const [option,text] of turn.texts.entries()){
      const revision=option===0?slot:slot+'-'+option
      storeTurn(s,{id:revision,story:b.story,parent,slot,derived:option===0?null:slot,
        kind:turn.role==='user'?'send':option===0?'normal':'alternative',role:turn.role,
        actor:turn.role==='user'?'traveler':'guide',text,at:turn.at,attempt:null,...(turn.speaker?{speaker:turn.speaker}:turn.author?{author:turn.author}:{})},reduce)
      if(option===turn.selected)chosen=revision
    }
    alternatives+=turn.texts.length-1
    head=chosen
  }
  // One move keeps a single publication job for the whole transcript.
  return {head:move(s,b,head).head,alternatives}
}
