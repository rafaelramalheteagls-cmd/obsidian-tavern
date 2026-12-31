import {expect,test} from '@playwright/test'
import {mkdtempSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import type {Gateway} from '../../packages/core/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {CharacterLibraryService} from '../../apps/server/src/characters.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {PresetLibrary} from '../../apps/server/src/presets.ts'
import {reviewOmpPreset} from '../fixtures/omp-reference.ts'
import {restrictNetwork} from '../network.ts'

const blank={kind:'character' as const,description:'',personality:'',scenario:'',firstMessage:'',alternateGreetings:[],exampleDialogue:'',
  systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null}

test.beforeAll(()=>restrictNetwork())
for(const [viewport,language,interfaceMode] of [[{width:1280,height:900},'en','advanced'],[{width:375,height:760},'pt-BR','simple']] as const)
test('starts a group, takes turns, stops, mutes and goes back to one character · '+language,async({page})=>{
  const t=(en:string,pt:string)=>language==='en'?en:pt
  await page.setViewportSize(viewport)
  const root=mkdtempSync(join(tmpdir(),'tavern-group-'))
  const repo=new SqliteRepository(join(root,'ui.sqlite'),undefined,true),story=new Narrative(repo,Date.now)
  story.createSession('mock',{key:'scene',title:'Harbor',presetFree:true})
  const library=new CharacterLibraryService(repo,()=>false)
  for(const name of ['Mira Vale','Rowan','Ash'])library.save({fields:{...blank,name,firstMessage:name+' waves.'},tags:[],collections:[]})
  writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode}))
  const speakers:string[]=[]
  let hold:Promise<void>|undefined,fail=0
  const gateway:Gateway={capabilities:{model:'synthetic-model',contextLimit:8192,maxOutput:256,streaming:false,maxChoices:1},responseTokens:128,
    async discoverModels(){return ['synthetic-model']},
    async *generate(request,signal){
      const speaker=/only as (.+)\.\]/.exec(request.messages.map(item=>item.content).join('\n'))?.[1]??'nobody'
      speakers.push(speaker)
      if(fail&&!--fail)throw Error('network')
      yield {version:1,id:request.id,seq:1,type:'textDelta',choice:0,text:speaker+': Reply '+speakers.length+'.'}
      if(hold)await Promise.race([hold,new Promise<void>(done=>signal.addEventListener('abort',()=>done(),{once:true}))])
      yield {version:1,id:request.id,seq:2,type:'choiceEnd',choice:0,reason:'stop'}
      yield {version:1,id:request.id,seq:3,type:'completed'}
    }}
  const host=await openLocal(repo,gateway,true,root)
  try{
    await page.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
    await page.goto(host.link)
    await expect(page.locator('footer textarea')).toBeVisible()
    await page.evaluate(()=>{location.hash='characters'})
    await expect(page.getByRole('heading',{name:t('Character library','Biblioteca de personagens')})).toBeVisible()
    const start=page.getByRole('button',{name:t('Start group chat','Iniciar conversa em grupo')})
    const pick=(name:string)=>page.getByRole('checkbox',{name:t('Select','Selecionar')+' '+name,exact:true}).check()
    await pick('Mira Vale')
    await expect(start).toBeDisabled()
    await pick('Rowan')
    const greetings=page.getByRole('combobox',{name:t('Greetings of the group','Saudações do grupo')})
    await expect(greetings).toHaveValue('first')
    await expect(greetings).toContainText(t('Only the first character (Mira Vale)','Só o primeiro personagem (Mira Vale)'))
    await greetings.scrollIntoViewIfNeeded()
    const box=(await greetings.boundingBox())!
    expect(box.x>=0&&box.x+box.width<=viewport.width).toBe(true)
    if(process.env.TAVERN_SHOT)await page.screenshot({path:process.env.TAVERN_SHOT+viewport.width+'-group-start.png'})
    await start.click()

    const names=page.locator('.feed .row[data-message]:not([data-message=opening]) h3')
    await expect(page.locator('.scene h2')).toHaveText('Mira Vale, Rowan')
    await expect(page.locator('[data-message=opening]')).toContainText('Mira Vale waves.')
    const panel=page.getByRole('region',{name:t('Characters in this chat','Personagens desta conversa')})
    const details=()=>page.getByRole('button',{name:t('Session details','Detalhes da sessão'),exact:true}).filter({visible:true}).first().click()
    const close=()=>page.getByRole('button',{name:t('Close session details','Fechar detalhes da sessão')}).click()
    const order=panel.getByRole('combobox',{name:t('Who replies','Quem responde')})
    // A new group starts with who fits.
    await details()
    await expect(order).toHaveValue('natural')
    await order.selectOption('list')
    await expect(order).toHaveValue('list')
    await expect(order).toBeEnabled()
    await expect(panel.getByRole('combobox',{name:t('joins in','entra na conversa')})).toHaveCount(0)
    await close()
    const send=async(text:string)=>{await page.locator('footer textarea').fill(text);await page.locator('footer .composerRow .primary').click()}
    const you=await (async()=>{await send('Hello');await expect(names).toHaveCount(3);return names.first().innerText()})()
    await expect(names).toHaveText([you,'Mira Vale','Rowan'])
    await expect(page.locator('.feed')).toContainText('Reply 2.')
    await expect(page.locator('.feed')).not.toContainText('Rowan: Reply')
    expect(speakers).toEqual(['Mira Vale','Rowan'])

    // A third character joins from the details and speaks when asked.
    await details()
    await panel.getByRole('combobox',{name:t('Character to add','Personagem para adicionar')}).selectOption({label:'Ash'})
    await panel.getByRole('button',{name:t('Add','Adicionar'),exact:true}).click()
    await expect(panel.getByRole('listitem')).toHaveCount(3)
    await expect(panel).toHaveCount(1)
    await panel.getByRole('button',{name:t('Move up','Mover para cima')+' Ash'}).click()
    await expect(panel.locator('.groupName')).toContainText(['Mira Vale','Ash','Rowan'])
    await panel.getByRole('checkbox',{name:/^Rowan/}).uncheck()
    await expect(panel.getByRole('checkbox',{name:/^Rowan/})).not.toBeChecked()
    expect(await panel.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true)
    if(process.env.TAVERN_SHOT)await page.screenshot({path:process.env.TAVERN_SHOT+viewport.width+'-group-panel.png'})
    await close()
    await page.getByRole('button',{name:t('Ask Rowan to reply','Pedir a Rowan para responder')}).click()
    await expect(names).toHaveCount(4)
    await expect(names.last()).toHaveText('Rowan')
    // Ash still owes a reply to the last message. Asking one character does not start the others.
    const go=page.getByRole('button',{name:t('Continue with','Continuar com')+' Ash'})
    await expect(go).toBeVisible()
    // The label keeps clear of the button's edge.
    // Simple mode has no Inspector.
    if(interfaceMode==='simple')await expect(page.getByRole('button',{name:t('Inspect last attempt','Inspecionar última tentativa')})).toHaveCount(0)
    else{
      await page.getByRole('button',{name:/^Quick Inspector/}).click()
      const inspect=page.getByRole('button',{name:t('Inspect last attempt','Inspecionar última tentativa')})
      expect(await inspect.evaluate(node=>{
        const range=document.createRange()
        range.selectNodeContents(node)
        return range.getBoundingClientRect().left-node.getBoundingClientRect().left
      })).toBeGreaterThan(5)
    }
    if(process.env.TAVERN_SHOT)await page.screenshot({path:process.env.TAVERN_SHOT+viewport.width+'-group-chat.png'})
    await go.click()
    await expect(names).toHaveCount(5)
    await expect(go).toHaveCount(0)
    expect(speakers).toEqual(['Mira Vale','Rowan','Rowan','Ash'])

    // Stop ends the round, not only the reply being written, whose words stay.
    let release=()=>{}
    hold=new Promise(done=>{release=done})
    await send('Wait')
    await expect(page.locator('.groupBar')).toHaveText(t('Next','Em seguida')+': Ash')
    await expect(page.locator('.row[aria-busy=true]')).toContainText('Mira Vale')
    await expect(page.locator('.row[aria-busy=true] .writing')).toHaveText('Reply 5.')
    if(process.env.TAVERN_SHOT)await page.screenshot({path:process.env.TAVERN_SHOT+viewport.width+'-group-round.png'})
    await page.locator('footer .stop').click()
    await expect(page.locator('footer .stop')).toHaveCount(0)
    release();hold=undefined
    await page.waitForTimeout(400)
    expect(speakers).toHaveLength(5)
    await expect(names).toHaveCount(7)
    await expect(page.locator('.feed .row[data-message]').last()).toContainText('Reply 5.')
    await page.getByRole('button',{name:t('Continue with','Continuar com')+' Ash',exact:true}).click()
    await expect(names).toHaveCount(8)
    expect(speakers.slice(5)).toEqual(['Ash'])

    // Who fits: only the one the message calls.
    await details()
    await order.selectOption('natural')
    for(const name of ['Mira Vale','Ash']){
      const joins=panel.getByRole('combobox',{name:name+' '+t('joins in','entra na conversa')})
      await joins.selectOption({label:t('Only when called','Só quando chamado')})
      await expect(joins).toHaveValue('0')
      await expect(joins).toBeEnabled()
    }
    expect(await panel.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true)
    if(process.env.TAVERN_SHOT)await page.screenshot({path:process.env.TAVERN_SHOT+viewport.width+'-group-who.png'})
    await close()
    hold=new Promise(done=>{release=done})
    await send('Ash, look!')
    await expect(page.locator('.row[aria-busy=true] h3')).toHaveText('Ash')
    await expect(page.locator('.groupBar')).toHaveCount(0)
    release();hold=undefined
    await expect(names).toHaveCount(10)
    await expect(page.locator('footer textarea')).toBeEnabled()
    expect(speakers.slice(6)).toEqual(['Ash'])
    // Let them talk: exactly as many replies as the button says, and never the same one twice in a row.
    const talk=page.getByRole('button',{name:new RegExp('^'+t('Let them talk','Deixar conversarem'))})
    const many=page.getByRole('combobox',{name:t('How many replies','Quantas respostas')})
    await expect(talk).toHaveText(t('Let them talk: 3 replies','Deixar conversarem: 3 respostas'))
    await talk.scrollIntoViewIfNeeded()
    if(process.env.TAVERN_SHOT)await page.screenshot({path:process.env.TAVERN_SHOT+viewport.width+'-group-talk.png'})
    hold=new Promise(done=>{release=done})
    await talk.click()
    await expect(page.locator('.groupBar')).toContainText(t('2 more after this one','faltam 2 depois desta'))
    if(process.env.TAVERN_SHOT)await page.screenshot({path:process.env.TAVERN_SHOT+viewport.width+'-group-talking.png'})
    release();hold=undefined
    await expect(names).toHaveCount(13)
    await expect(talk).toBeEnabled()
    await page.waitForTimeout(400)
    expect(speakers).toHaveLength(10)
    expect(speakers.slice(6).every((name,index,all)=>name!==all[index-1])).toBe(true)
    // Writing something ends it after the reply under way, and the text stays.
    const field=page.locator('footer textarea')
    await many.selectOption('10')
    hold=new Promise(done=>{release=done})
    await talk.click()
    await expect.poll(()=>speakers.length).toBe(11)
    await field.fill('Wait, I have an idea')
    await expect(page.locator('.groupBar')).toContainText(t('stops after this reply','para depois desta resposta'))
    release();hold=undefined
    await expect(names).toHaveCount(14)
    await expect(field).toBeEnabled()
    await page.waitForTimeout(400)
    expect(speakers).toHaveLength(11)
    await expect(field).toHaveValue('Wait, I have an idea')
    await expect(talk).toBeDisabled()
    await field.fill('')
    // Stop ends it at once, and what was written stays.
    hold=new Promise(done=>{release=done})
    await talk.click()
    await expect.poll(()=>speakers.length).toBe(12)
    await expect(page.locator('.row[aria-busy=true] .writing')).toHaveText('Reply 12.')
    await page.locator('footer .stop').click()
    await expect(page.locator('footer .stop')).toHaveCount(0)
    release();hold=undefined
    await page.waitForTimeout(400)
    expect(speakers).toHaveLength(12)
    await expect(names).toHaveCount(15)
    // So does an error, also in the middle.
    fail=2
    await talk.click()
    await expect.poll(()=>speakers.length).toBe(14)
    await expect(talk).toBeEnabled()
    await page.waitForTimeout(400)
    expect(speakers).toHaveLength(14)
    await expect(names).toHaveCount(16)
    // Only when asked: the message goes in, and a tap gets the reply.
    await details()
    await order.selectOption('asked')
    await expect(order).toHaveValue('asked')
    await expect(order).toBeEnabled()
    await expect(panel.getByRole('checkbox')).toHaveCount(0)
    await close()
    await send('Is anybody here?')
    await expect(names).toHaveCount(17)
    await expect(names.last()).toHaveText(you)
    await expect(page.locator('footer textarea')).toHaveValue('')
    await expect(page.getByRole('button',{name:t('Get the reply to the last message','Pedir a resposta da última mensagem')})).toHaveCount(0)
    expect(speakers).toHaveLength(14)
    if(process.env.TAVERN_SHOT)await page.screenshot({path:process.env.TAVERN_SHOT+viewport.width+'-group-asked.png'})
    await page.getByRole('button',{name:t('Ask Mira Vale to reply','Pedir a Mira Vale para responder')}).click()
    await expect(names).toHaveCount(18)
    await expect(names.last()).toHaveText('Mira Vale')
    expect(speakers.slice(14)).toEqual(['Mira Vale'])

    await details()
    for(const name of ['Mira Vale','Ash']){
      await panel.getByRole('button',{name:t('Remove from the chat','Retirar da conversa')+' '+name}).click()
      await expect(panel.locator('.groupName').filter({hasText:name})).toHaveCount(0)
    }
    await expect(page.locator('.groupBar')).toHaveCount(0)
    await close()
    await expect(page.locator('.scene h2')).toHaveText('Rowan')
    await expect(names.nth(1)).toHaveText('Mira Vale')

    // Another group, where everybody greets.
    await page.evaluate(()=>{location.hash='characters'})
    await pick('Rowan');await pick('Ash')
    await greetings.selectOption('all')
    await start.click()
    await expect(page.locator('.scene h2')).toHaveText('Rowan, Ash')
    await expect(page.locator('[data-message=opening]')).toContainText('Rowan waves.')
    await expect(names).toHaveText(['Ash'])
    await expect(page.locator('.feed .row[data-message]:not([data-message=opening])')).toContainText('Ash waves.')
    await expect(page.getByRole('button',{name:new RegExp('^'+t('Continue with','Continuar com'))})).toHaveCount(0)
    if(process.env.TAVERN_SHOT)await page.screenshot({path:process.env.TAVERN_SHOT+viewport.width+'-group-greetings.png'})
    // With a preset that asks for trackers, a greeting is no reply that was cut off.
    const presets=new PresetLibrary(repo),{preset}=reviewOmpPreset(),state=repo.read()
    const pair=Object.keys(state.sessions).find(id=>story.view(id).configuration?.group?.length===2&&story.view(id).history.at(-1)?.text==='Ash waves.')!
    presets.save('Structures',preset)
    presets.bindSession(pair,story.view(pair).configuration!.id,{preset:preset.preset,revision:preset.id,strategy:'native',order:preset.orders[0]!.id})
    await page.reload()
    const note=page.locator('#omp-continue-note')
    await expect(note).toHaveText(t('The AI did not write this message here, so there is nothing to continue.','A IA não escreveu esta mensagem aqui, então não há o que continuar.'))
    await expect(note).toBeHidden()
  }finally{await page.close();await host.close()}
})
