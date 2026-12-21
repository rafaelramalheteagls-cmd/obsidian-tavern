import {expanded} from '@tavern/server/regex-profile'
import {transform} from '@tavern/server/regex-transform'

// One display regex batch per worker. The host terminates this worker at the deadline or on cancel,
// so a runaway pattern cannot hold the lane. No network: the app CSP refuses every connection.
onmessage=({data})=>{
  let reply:string
  try{
    const text=typeof data==='string'?data:''
    reply=new TextEncoder().encode(text).length>expanded.requestBytes?'{"failure":"budget-exceeded"}':JSON.stringify(transform(JSON.parse(text)))
  }catch{reply='{"failure":"internal-failure"}'}
  postMessage(new TextEncoder().encode(reply).length<=expanded.replyBytes?reply:'{"failure":"budget-exceeded"}')
  close()
}
