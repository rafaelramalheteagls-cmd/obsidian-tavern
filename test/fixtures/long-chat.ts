import {createServer,type ServerResponse} from 'node:http'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {defaults} from '../../packages/contracts/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {PresetLibrary} from '../../apps/server/src/presets.ts'
import {ensureUnfiled} from '../../packages/core/src/index.ts'

type Body={messages:{role:string;content:string}[];max_tokens:number}
/** A synthetic provider, and a chat of `turns` whole turns that nearly fills the context of its model.
 * `online` reaches the provider as an HTTPS service, which can answer a message and a summary at once. */
export async function longChat(root:string,turns=14,page=false,online=false,instructions?:string[]){
  const replies:Body[]=[],summaries:Body[]=[],reviews:Body[]=[],translations:Body[]=[]
  const say=(res:ServerResponse,content:string,finish='stop')=>{
    res.setHeader('Content-Type','text/event-stream')
    res.end('data: '+JSON.stringify({choices:[{index:0,delta:{content},finish_reason:finish}]})+'\n\ndata: [DONE]\n\n')
  }
  const answers={
    reply:(res:ServerResponse)=>say(res,'The keeper nods.'),
    summary:(res:ServerResponse,at:number)=>say(res,'SUMMARY:\nChapter '+at+': Mira hid the copper key.'),
    review:(res:ServerResponse,_at:number)=>say(res,'NONE'),
    translation:(res:ServerResponse,_at:number)=>say(res,'TRANSLATION:\n*Mira* escondeu a "chave".')
  }
  const provider=createServer(async(req,res)=>{
    // One connection for each request, as the app does. A kept one may close just as a busy test sends the next request.
    res.setHeader('Connection','close')
    let raw=''
    for await(const part of req)raw+=part
    const body=JSON.parse(raw) as Body
    if(body.messages[0]!.content.startsWith('You keep the memory'))answers.summary(res,summaries.push(body))
    else if(body.messages[0]!.content.startsWith('You check the list'))answers.review(res,reviews.push(body))
    else if(body.messages[0]!.content.startsWith('You translate messages'))answers.translation(res,translations.push(body))
    else{replies.push(body);answers.reply(res)}
  })
  provider.listen(0,'127.0.0.1');await once(provider,'listening')
  const address=provider.address()
  if(!address||typeof address==='string')throw Error('address')
  const repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true),app=new Narrative(repo,Date.now)
  if(instructions){
    // A preset that takes part of every prompt, as large ones do.
    const library=new PresetLibrary(repo),prompts=instructions.map((content,index)=>({identifier:'part'+index,name:'Part '+index,role:'system',content}))
    const order=[...prompts,{identifier:'chatHistory',name:'History',marker:true}]
    const preset=library.save('Large',library.stage(new TextEncoder().encode(JSON.stringify({prompts:order,
      prompt_order:[100000,100001].map(character_id=>({character_id,order:order.map(({identifier})=>({identifier,enabled:true}))}))}))))
    repo.write(state=>{ensureUnfiled(state,1).defaultPreset={preset:preset.id,revision:preset.revision,order:'100001',strategy:'native'}})
  }
  const branch=app.createSession('synthetic',{key:'long',title:'Copper watch',...(instructions?{}:{presetFree:true})})
  app.execute('synthetic',{op:'import',key:'history',guard:app.view(branch).guard,turns:Array.from({length:turns*2},(_,index)=>
    ({role:index%2?'assistant' as const:'user' as const,texts:['Letter '+index+'. '+'Old text here. '.repeat(40)],selected:0,at:index}))})
  const host=await openLocal(repo,undefined,page,root,undefined,[],online?{transport:{request:({path,method,headers,body,signal})=>
    fetch('http://127.0.0.1:'+address.port+'/v1'+path,{method,headers,signal,...(body===undefined?{}:{body})})}}:{})
  const profile={...defaults(randomUUID()),name:'Lab',auth:'keyless' as const,base:online?'https://synthetic.example/v1':'http://127.0.0.1:'+address.port+'/v1',model:'synthetic',
    contextLimit:8000,maxOutput:1000}
  return {host,repo,app,branch,profile,replies,summaries,reviews,translations,answers,say,
    close:async()=>{await host.close();provider.closeAllConnections();provider.close()}}
}
