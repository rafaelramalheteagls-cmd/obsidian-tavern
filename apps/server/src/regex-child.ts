import {expanded,type PromptReply,type Reply} from './regex-profile.ts'
import {transform} from './regex-transform.ts'

// One private message in each direction. Never import this entry on the host.
async function readBatch():Promise<Reply|PromptReply>{
  const chunks:Buffer[]=[]
  let bytes=0
  for await(const chunk of process.stdin){
    bytes+=chunk.length
    if(bytes>expanded.requestBytes)return {failure:'budget-exceeded'}
    chunks.push(chunk)
  }
  return transform(JSON.parse(Buffer.concat(chunks).toString('utf8')))
}

try{
  const data=JSON.stringify(await readBatch())
  process.stdout.write(Buffer.byteLength(data)<=expanded.replyBytes?data:'{"failure":"budget-exceeded"}')
}catch{process.stdout.write('{"failure":"internal-failure"}')}
