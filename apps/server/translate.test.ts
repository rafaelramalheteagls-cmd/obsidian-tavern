import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import type {ServerResponse} from 'node:http'
import {randomUUID} from 'node:crypto'
import {expect,test} from 'vitest'
import {ompSchemas,placeTranslation,translatableParts,type OmpContract} from '@tavern/core'
import type {Access} from '@tavern/contracts'
import {longChat} from '../../test/fixtures/long-chat.ts'
import {parseTranslation,translationRequest} from './src/translate.ts'

test('a translation is read only in the agreed form',()=>{
  expect(parseTranslation('TRANSLATION:\nOlá.\n\n*Ela sorri.*',['One.'])).toEqual(['Olá.\n\n*Ela sorri.*'])
  expect(parseTranslation('<think>Hm.</think>\n**TRANSLATION:** Olá.',['One.'])).toEqual(['Olá.'])
  expect(parseTranslation('TRANSLATION:\n<text>\nOlá.\n</text>',['One.'])).toEqual(['Olá.'])
  for(const reply of ['I cannot translate this.','','TRANSLATION:\n  '])expect(parseTranslation(reply,['One.'])).toBeUndefined()
  expect(parseTranslation('TRANSLATION:\n[[1]]\nUm.\n\n[[2]]\nDois.',['One.','Two.'])).toEqual(['Um.','Dois.'])
  // Nothing is lost when the marks are not as asked.
  expect(parseTranslation('TRANSLATION:\nUm.\n\nDois.',['One.','Two.'])).toEqual(['Um.\n\nDois.'])
  expect(parseTranslation('TRANSLATION:\n[[2]]\nDois.\n\n[[1]]\nUm.',['One.','Two.'])).toEqual(['Dois.\n\nUm.'])
  // A model that forgets the first line but gives the whole text back is understood; a refusal or a cut text is not.
  const story=['She waits by the door.\n\n"Is it you?"','He nods, and the lamp goes out.']
  expect(parseTranslation('Ela espera junto à porta.\n\n"É você?"\n\nEle assente, e a lâmpada se apaga.',story)).toEqual(['Ela espera junto à porta.\n\n"É você?"\n\nEle assente, e a lâmpada se apaga.'])
  expect(parseTranslation('[[1]]\nEla espera junto à porta.\n\n"É você?"\n\n[[2]]\nEle assente, e a lâmpada se apaga.',story)).toEqual(['Ela espera junto à porta.\n\n"É você?"','Ele assente, e a lâmpada se apaga.'])
  for(const reply of ['I cannot help with this text.','No.\n\nSorry.\n\nNo.','Ela espera junto à porta.\n\n"É você?"'])expect(parseTranslation(reply,story)).toBeUndefined()
  const [system,user]=translationRequest(['One.','Two.'],'pt-BR',true)
  expect(system!.content).toContain('Brazilian Portuguese')
  expect(user!.content).toBe('<text>\n[[1]]\nOne.\n\n[[2]]\nTwo.\n</text>\n\nTranslate the text above into Brazilian Portuguese. The first line of your answer is TRANSLATION:')
  expect(translationRequest(['One.'],'en',false).map(message=>message.role)).toEqual(['user'])
})

test('trackers are never part of what is translated',()=>{
  const contract:OmpContract={version:1,revision:'r',mode:'fresh',trackers:ompSchemas.map(schema=>schema.id),diegetic:[],sequence:false,integrity:false,routing:false,worldEnd:'off',opening:'allowed'}
  const text='She waits.\n\n<obs_nexus>\n<obs_scene>\nLocation: Pier\n</obs_scene>\n</obs_nexus>\n\nShe leaves.'
  expect(translatableParts(text,contract).map(part=>part.trim())).toEqual(['She waits.','She leaves.'])
  expect(translatableParts(text)).toEqual([text])
  expect(translatableParts(' \n ')).toEqual([])
})

test('a translation takes the place of the prose inside the look of a preset, or none',()=>{
  const shown='<b>card</b>\n\nShe waits.\n\n<i>She waits.</i>\n\nShe leaves.\n<hr>'
  expect(placeTranslation(shown,['She waits.\n','\nShe leaves.'],['Ela $& espera.','Ela sai.'])).toBe('<b>card</b>\n\nEla $& espera.\n\n<i>She waits.</i>\n\nEla sai.\n<hr>')
  expect(placeTranslation(shown,['She waits.','She leaves.'],['Tudo junto.'])).toBe('<b>card</b>\n\nTudo junto.\n\n<i>She waits.</i>\n\n\n<hr>')
  expect(placeTranslation(shown,['She runs.'],['Ela corre.'])).toBeUndefined()
})

async function setup(online=false){
  const chat=await longChat(mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'translate-')),5,false,online),{host,app,branch,profile}=chat
  const headers:Record<string,string>={origin:host.origin,'content-type':'application/json'}
  const api=(route:string,body?:unknown,signal?:AbortSignal)=>fetch(host.origin+'/api/'+route,{headers,...(signal?{signal}:{}),...(body?{method:'POST',body:JSON.stringify(body)}:{})})
  headers.cookie=(await api('pair',{code:host.link.split('=')[1]})).headers.get('set-cookie')!.split(';')[0]!
  headers['x-csrf']=(await (await api('session')).json() as {csrf:string}).csrf
  await api('connections',profile);await api('connections/select',profile.id)
  const translate=(message:string|null=app.view(branch).history[1]!.id,signal?:AbortSignal)=>api('sessions/translate',{branch,message,language:'pt-BR'},signal)
  const say=async()=>{
    const access=await (await api('access')).json() as Access,view=app.view(branch)
    return (await api('live/direct',{version:access.version,profileId:access.profileId,command:{key:randomUUID(),guard:view.guard,mode:'normal',text:'And now?',configuration:view.configuration!.id}})).text()
  }
  return {...chat,answer:chat.say,api,translate,say}
}

test('one request translates one message, and neither the chat nor later prompts change',async()=>{
  const h=await setup()
  try{
    const before=JSON.stringify(h.app.view(h.branch))
    expect(await (await h.translate()).json()).toEqual({texts:['*Mira* escondeu a "chave".']})
    expect(h.translations).toHaveLength(1)
    expect(h.translations[0]!.messages[1]!.content).toContain('Letter 1.')
    expect(h.translations[0]!.messages[1]!.content).not.toContain('Letter 0.')
    expect(JSON.stringify(h.app.view(h.branch))).toBe(before)
    expect(await h.say()).toContain('"accepted"')
    expect(JSON.stringify(h.replies)).not.toContain('escondeu')
    expect(await (await h.translate('gone')).json()).toMatchObject({code:'stale'})
    for(const answer of [(res:ServerResponse)=>h.answer(res,'I would rather not.'),(res:ServerResponse)=>h.answer(res,'TRANSLATION:\nCut in the mid','length')]){
      h.answers.translation=answer
      expect(await (await h.translate()).json()).toMatchObject({code:'unusable-translation'})
    }
  }finally{await h.close()}
},20000)

test('a message goes ahead of a translation on a local server only, and one translation runs at a time',async()=>{
  for(const online of [false,true]){
    const h=await setup(online),held:ServerResponse[]=[]
    try{
      h.answers.translation=res=>{held.push(res)}
      const pending=h.translate()
      await expect.poll(()=>held.length).toBe(1)
      expect(await (await h.translate()).json()).toMatchObject({code:'session-busy'})
      expect(await h.say()).toContain('"accepted"')
      if(online)h.answer(held[0]!,'TRANSLATION:\nPronto.')
      expect(await (await pending).json()).toMatchObject(online?{texts:['Pronto.']}:{code:'interrupted'})
      // Leaving stops the request too.
      const leave=new AbortController(),left=h.translate(undefined,leave.signal).catch(()=>'left')
      await expect.poll(()=>held.length).toBe(2)
      const closed=new Promise(resolve=>held[1]!.once('close',()=>resolve('closed')))
      leave.abort()
      expect(await left).toBe('left')
      expect(await closed).toBe('closed')
    }finally{await h.close()}
  }
},20000)
