import {afterEach,expect,test} from 'vitest'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {decodeSillyTavernChat} from '@tavern/compatibility'
import {foldText,textExcerpt,type MessageHits} from '@tavern/contracts'
import {SqliteRepository} from '@tavern/database'
import {nodeTransport} from '@tavern/provider-gateway/node'
import {createHost} from './src/host.ts'
import {desktopAssets} from './src/desktop-asset-files.ts'
import {DesktopDocuments} from './src/desktop-documents.ts'
import {Narrative} from './src/index.ts'
import {starterFields,starters} from '../web/src/starters.ts'

const closers:(()=>Promise<void>)[]=[]
afterEach(async()=>{for(const close of closers.splice(0))await close()})

function launch(){
  const root=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'search-'))
  const repo=new SqliteRepository(join(root,'stories.sqlite')),story=new Narrative(repo,Date.now)
  const host=createHost(repo,{root,documents:new DesktopDocuments(root),assets:desktopAssets(root),transport:nodeTransport,regex:{run:async text=>({text})}})
  closers.push(()=>host.close())
  const session=host.pair('owner')
  const call=async<T=unknown>(method:'GET'|'POST',path:string,body?:unknown)=>await host.dispatch({method,path,session:()=>session,body}) as T
  const chat=async(name='Mira',greeting='Olá, {{user}}. O farol está aceso.')=>{
    const {character}=await call<{character:{id:string}}>('POST','/characters',
      {fields:{...starterFields(starters[0]!,'en').fields,name,firstMessage:greeting},tags:[],collections:[]})
    return (await call<{branch:string}>('POST','/characters/play',{id:character.id,key:crypto.randomUUID()})).branch
  }
  const turn=(branch:string,text:string,reply:string,mode:'normal'|'regenerate'='normal')=>{
    const id=story.execute('mock',{op:'begin',guard:story.view(branch).guard,key:crypto.randomUUID(),mode,...(mode==='normal'?{text}:{})} as Parameters<typeof story.execute>[1])
    story.finish('mock',id,reply,'stop')
    story.execute('mock',{op:'accept',attempt:id,key:crypto.randomUUID()})
  }
  const search=(query:string,scope='active',branch='none')=>call<MessageHits>('POST','/messages/search',{query,scope,branch})
  const save=async(branch:string,format:string)=>new TextDecoder().decode((await call<{body:Uint8Array}>('GET','/chats/'+branch+'/export/'+format)).body)
  return {repo,story,call,chat,turn,search,save}
}

test('an excerpt marks the original text, whatever the accents, case and spacing',()=>{
  const mark=(text:string,query:string)=>textExcerpt(text,foldText(query).split(' ')).match
  expect(mark('A  Canção   do MAR','cancao')).toBe('Canção')
  expect(mark('Straße','strasse')).toBe('Straße')
  expect(mark('Cafe\u0301 aberto','CAFÉ')).toBe('Cafe\u0301')
  expect(mark('🌊🌊 maré','mare')).toBe('maré')
  expect(textExcerpt('nada aqui',['ausente'])).toEqual({before:'',match:'',after:'nada aqui'})
  const long=textExcerpt('🌊'.repeat(100)+'alvo'+'🌊'.repeat(100),['alvo'],91)
  expect(long.match).toBe('alvo')
  expect(long.before+long.after).not.toMatch(/\p{Surrogate}/u)
  expect(long.before.startsWith('…')&&long.after.endsWith('…')).toBe(true)
})

test('the fast folding equals folding the whole text at once',()=>{
  const whole=(value:string)=>value.normalize('NFD').toLowerCase().replace(/(\p{Script=Latin})\p{M}+/gu,'$1')
    .replace(/ß/g,'ss').replace(/ς/g,'σ').replace(/\s+/gu,' ').trim()
  const parts=['a','E','i\u0301','É','ç','ã','İ','ß','ẞ','Σ','ς','ΟΔΟΣ ','العَرَبِية','が','か\u3099','한','🌊','\u0301','\u0323',' ','\u00a0','\n','\t ','.','x\u0323\u0307','Å','ﬁ']
  let seed=7
  const next=()=>seed=seed*48271%2147483647
  for(let n=0;n<4000;n++){
    const text=Array.from({length:next()%9+1},()=>parts[next()%parts.length]).join('')
    expect(foldText(text),JSON.stringify(text)).toBe(whole(text))
  }
})

test('finds messages by any words, once each, with the greeting and the branch that shows them',async()=>{
  const app=launch(),first=await app.chat(),second=await app.chat('Rui','Nothing here.')
  app.turn(first,'Onde fica a balsa?','A lanterna azul marca a travessia.')
  app.turn(first,'E depois?','Depois da travessia, silêncio.')
  app.turn(second,'Uma lanterna?','Não vi.')
  const guard=app.story.view(first).guard
  const fork=app.story.execute('mock',{op:'fork',key:'fork',target:guard.head,guard})
  app.turn(fork,'Só no ramo','Um corvo pousa.')

  const lantern=await app.search('LANTERNA')
  expect(lantern.total).toBe(2)
  expect(lantern.results.map(row=>[row.branch,row.role,row.excerpt.match])).toEqual([[second,'user','lanterna'],[first,'assistant','lanterna']])
  expect((await app.search('travessia azul')).results).toMatchObject([{title:'Mira',speaker:'Mira',excerpt:{before:'A lanterna ',match:'azul'}}])
  // Shared messages belong to the open branch, and the others to the branch that has them.
  expect((await app.search('silencio','active',fork)).results.map(row=>row.branch)).toEqual([fork])
  expect((await app.search('corvo')).results.map(row=>row.branch)).toEqual([fork])
  expect((await app.search('farol')).results).toMatchObject([{revision:null,speaker:'Mira',excerpt:{before:'Olá, User. O ',match:'farol'}}])
  expect((await app.search('lanterna','chat',fork)).results.map(row=>row.session)).toEqual([first])
  expect(await app.search('lanterna','archived')).toEqual({total:0,results:[]})
  expect(await app.search('a')).toEqual({total:0,results:[]})
  await expect(app.search('lanterna','chat','missing')).rejects.toThrow('unknown-branch')
})

test('a replaced reply is not found, and long result lists keep the newest',async()=>{
  const app=launch(),branch=await app.chat()
  app.turn(branch,'Pergunta','Primeira versão.')
  app.turn(branch,'','Segunda versão.','regenerate')
  expect((await app.search('primeira')).total).toBe(0)
  expect((await app.search('segunda')).total).toBe(1)
  // One write: sixty separate turns are slow on CI disks.
  const long=await app.chat('Rui','Nothing here.')
  app.story.execute('mock',{op:'import',key:'long',guard:app.story.view(long).guard,turns:Array.from({length:60},(_,n)=>
    ({role:n%2?'assistant' as const:'user' as const,texts:[(n%2?'eco resposta ':'eco ')+Math.floor(n/2)],selected:0,at:n+1}))})
  const found=await app.search('eco')
  expect(found.total).toBe(60)
  expect(found.results).toHaveLength(50)
  expect(found.results[0]!.excerpt.after).toContain('resposta 29')
})

test('exports the visible path as text, and as a SillyTavern chat with its swipes',async()=>{
  const app=launch(),branch=await app.chat()
  app.turn(branch,'Onde fica\na balsa?','Primeira versão.')
  app.turn(branch,'','Segunda versão.','regenerate')
  expect(await app.save(branch,'text')).toBe('Mira\n\nMira:\nOlá, User. O farol está aceso.\n\nUser:\nOnde fica\na balsa?\n\nMira:\nSegunda versão.\n')
  const file=await app.save(branch,'sillytavern')
  const lines=file.trimEnd().split('\n').map(line=>JSON.parse(line))
  expect(lines[0]).toMatchObject({user_name:'User',character_name:'Mira',chat_metadata:{}})
  expect(lines[3]).toMatchObject({is_user:false,mes:'Segunda versão.',swipe_id:1,swipes:['Primeira versão.','Segunda versão.']})
  const read=decodeSillyTavernChat(new TextEncoder().encode(file))
  expect(read).toMatchObject({userName:'User',characterName:'Mira',warnings:[]})
  expect(read.turns.map(turn=>[turn.role,turn.texts[turn.selected],turn.texts.length])).toEqual([
    ['assistant','Olá, User. O farol está aceso.',1],['user','Onde fica\na balsa?',1],['assistant','Segunda versão.',2]])
  await expect(app.save(branch,'html')).rejects.toThrow('invalid-request')
  await expect(app.save('missing','text')).rejects.toThrow('unknown-branch')
})
