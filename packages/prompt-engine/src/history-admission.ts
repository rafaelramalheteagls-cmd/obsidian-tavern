import type {Message,TokenEstimator} from '@tavern/core'

type Member={position:number;message:Message}
type Run={
  members:Member[];message:Message;locked:boolean;cost:number
  before:Run|undefined;after:Run|undefined
}

// Maintain the exact projected runs, not a heuristic over the unprojected history.
// A locked item is always a singleton, including between same-role runs.
export function historyAdmission(
  initial:readonly {message:Message;index:number[];locked:boolean}[],
  messages:readonly Message[],counter:TokenEstimator,
  merge:boolean,
  input:number
){
  const positions=new Map<number,Run>()
  let first:Run|undefined,last:Run|undefined,count=0,total=input
  for(const {message,index,locked} of initial){
    const run:Run={members:index.map(position=>({position,message:messages[position]!})),
      message,locked,cost:counter.additive?counter.message(message):0,before:last,after:undefined}
    if(last)last.after=run
    else first=run
    last=run
    count++
    for(const member of run.members)positions.set(member.position,run)
  }
  function unlink(run:Run){
    if(run.before)run.before.after=run.after
    else first=run.after
    if(run.after)run.after.before=run.before
    count--
    total-=run.cost
  }
  function replace(run:Run,content:string){
    total-=run.cost
    run.message={role:run.message.role,content}
    run.cost=counter.additive?counter.message(run.message):0
    total+=run.cost
  }
  function remove(position:number){
    const run=positions.get(position)!
    positions.delete(position)
    if(run.members.length>1){
      run.members=run.members.filter(member=>member.position!==position)
      // Joining the remaining items recreates the original separator at every boundary.
      // Roles are already normalized in run.message and normalization never changes text.
      replace(run,run.members.map(member=>member.message.content).join('\n\n'))
      return
    }
    const {before,after}=run
    unlink(run)
    if(!merge||!before||!after||before.locked||after.locked||before.message.role!==after.message.role)return
    for(const member of after.members)positions.set(member.position,before)
    before.members=before.members.concat(after.members)
    replace(before,before.message.content+'\n\n'+after.message.content)
    unlink(after)
  }
  return {
    remove,
    get count(){return count},
    input(){
      if(counter.additive)return total // input = fixed framing + sum of projected message costs.
      // An opaque counter can depend on global order/roles/content. It must see
      // each still-eligible candidate; no binary search or additive assumption.
      const retained:Message[]=[]
      for(let run=first;run;run=run.after)retained.push(run.message)
      return counter.input(retained)
    }
  }
}
