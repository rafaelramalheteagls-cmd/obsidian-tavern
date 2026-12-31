import {expect,test,type Page} from '@playwright/test'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import type {ModuleRevision,PresetRevision,ProviderEvent} from '../../packages/core/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {PresetLibrary} from '../../apps/server/src/presets.ts'
import {ompPreset} from '../fixtures/omp.ts'
import {restrictNetwork} from '../network.ts'

test.beforeAll(()=>restrictNetwork())

function preset():PresetRevision{
  const source=ompPreset()
  const template=(id:string,name:string,changes:Partial<ModuleRevision>={}):ModuleRevision=>({id,name,revision:source.id,category:'uncategorized',
    kind:'template',role:'system',template:'Write in the manner of '+name+'.',dependencies:[],source:{identifier:id,name},...changes})
  const heading=(id:string,name:string)=>template(id,name,{kind:'separator',template:''})
  const modules=[heading('h-style','━━ 03 · NARRATIVE STYLE ━━'),template('noir','Noir'),template('copper','Copper light'),
    heading('h-length','━━ 04 · RESPONSE LENGTH ━━'),template('short','Concise · 100–250 words'),template('long','Detailed · 500–900 words'),
    heading('h-trackers','━━ 15 · NEXUS TRACKERS ━━'),...source.modules.map(module=>({...module,
      ...(module.id==='obs-T05'?{name:'T05 · Inventory'}:{}),source:{identifier:module.id,name:module.name}})),
    template('random','Random mood',{template:'Mood: {{unheardof::calm::tense}}'})]
  return {...source,modules,conflicts:[{id:'length',kind:'rank',shortestFirst:['short','long']}],
    orders:[{...source.orders[0]!,id:'100001',entries:modules.map(module=>({module:module.id,
      enabled:!['noir','copper','long','random','obs-T05'].includes(module.id),source:{}}))}]}
}

for(const [viewport,language] of [[{width:1280,height:850},'pt-BR'],[{width:384,height:832},'pt-BR'],[{width:384,height:832},'en']] as const)
test('the preset is a list of switches that count from the next message · '+viewport.width+' '+language,async({page})=>{
  test.setTimeout(60000);page.setDefaultTimeout(8000)
  const t=(en:string,pt:string)=>language==='en'?en:pt
  const phone=viewport.width<900
  await page.setViewportSize(viewport)
  const root=mkdtempSync(join(tmpdir(),'tavern-chat-preset-'))
  writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode:'simple'}))
  const repo=new SqliteRepository(join(root,'ui.sqlite'),undefined,true)
  const story=new Narrative(repo,Date.now),library=new PresetLibrary(repo)
  const real=process.env.TAVERN_PRESET,revision=real?library.stage(readFileSync(real)):preset()
  library.save('Obsidian',revision)
  const chat=story.execute('synthetic',{op:'create',key:'chat',title:'Copper Quay'})
  const peer=story.execute('synthetic',{op:'create',key:'peer',title:'Second Watch'})
  const binding={preset:revision.preset,revision:revision.id,order:'100001',strategy:'native' as const}
  for(const id of [chat,peer])library.bindSession(id,id,binding)
  const sent:string[]=[]
  let release=()=>{}
  const held=new Promise<void>(done=>{release=done})
  const host=await openLocal(repo,{capabilities:{model:'copper',contextLimit:120000,maxOutput:4096,streaming:true,maxChoices:1},responseTokens:1024,
    async discoverModels(){return []},
    async *generate(request):AsyncGenerator<ProviderEvent>{
      sent.push(JSON.stringify(request.messages))
      yield {version:1,id:request.id,seq:1,type:'textDelta',choice:0,text:'The quay is quiet. '}
      if(sent.length===1)await held
      yield {version:1,id:request.id,seq:2,type:'textDelta',choice:0,text:'A lamp goes out.'}
      yield {version:1,id:request.id,seq:3,type:'choiceEnd',choice:0,reason:'stop'}
      yield {version:1,id:request.id,seq:4,type:'completed'}
    }},true,root)
  const errors:string[]=[]
  page.on('pageerror',error=>errors.push(error.message))
  const shot=async(name:string)=>{if(process.env.TAVERN_SHOT)await page.screenshot({path:process.env.TAVERN_SHOT+viewport.width+language+'-'+name+'.png'})}
  const pinned=(id=chat)=>{const state=repo.read();return state.sessionConfigurations[state.sessions[id]!.configuration]!.preset!}
  const enabled=(module:string,id=chat)=>pinned(id).changes?.switches?.[module]??repo.readPresets().presetRevisions[pinned(id).revision]!.orders
    .find(order=>order.id==='100001')!.entries.find(row=>row.module===module)!.enabled
  try{
    await page.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
    await page.addInitScript(id=>localStorage.setItem('branch',id),chat)
    await page.goto(host.link)
    const trigger=page.locator('.quickPresetsTrigger'),panel=page.locator('.chatPreset')
    const switches=(name:string|RegExp)=>panel.getByRole('switch',{name,exact:true})
    const section=(name:string)=>panel.getByRole('button',{name:new RegExp('^'+name)})
    const composer=page.locator('footer.composer textarea, .composer textarea').first()
    await expect(trigger).toBeVisible()
    await expect(trigger).toContainText('Preset')
    await trigger.click()
    await expect(section(t('Response length','Tamanho da resposta'))).toBeVisible()
    await shot('open')
    // Beside the chat on a computer, over all of it on a phone.
    const box=(await panel.boundingBox())!
    if(phone)expect(box).toEqual({x:0,y:0,...viewport})
    else{
      expect(box.width).toBe(380)
      const field=(await composer.boundingBox())!
      expect(field.x+field.width).toBeLessThanOrEqual(box.x)
    }
    await section(t('Response length','Tamanho da resposta')).click()
    if(real){
      await shot('length')
      await section(t('Nexus trackers','Rastreadores')).click()
      await switches(t('Inventory','Inventário')).last().click()
      await expect(panel.locator('.presetFoot')).toContainText(t('Counts from','Vale a partir'))
      await shot('tracker');await panel.getByRole('searchbox').fill('com');await shot('search')
      return
    }
    // One press turns a tracker on; two lengths never stay on together.
    await switches(t('Detailed · 500–900 words','Detalhada · 500–900 palavras')).click()
    await expect(switches(t('Concise · 100–250 words','Concisa · 100–250 palavras'))).not.toBeChecked()
    await expect(panel.locator('.presetFoot')).toContainText(t('Turned off with it','Desligado junto'))
    await section(t('Nexus trackers','Rastreadores')).click()
    await switches(t('Inventory','Inventário')).click()
    await expect(panel.locator('.presetFoot')).toContainText(t('Counts from the next message','Vale a partir da próxima mensagem'))
    expect([enabled('long'),enabled('short'),enabled('obs-T05')]).toEqual([true,false,true])
    // Nothing of the preset was copied, and the other chat keeps its own.
    expect(Object.keys(repo.readPresets().presetRevisions)).toHaveLength(1)
    expect(pinned(peer)).toEqual(binding)
    await shot('pressed')
    await panel.getByRole('button',{name:t('Undo','Desfazer')}).click()
    await expect(switches(t('Inventory','Inventário'))).not.toBeChecked()
    await expect.poll(()=>enabled('obs-T05')).toBe(false)
    expect(enabled('long')).toBe(true)
    // A module the app could not send says why instead of blocking the replies.
    await expect(switches('Random mood')).toBeDisabled()
    await expect(panel).toContainText('{{unheardof}}')
    // The text is one press away.
    await section(t('Narrative style','Estilo narrativo')).click()
    await panel.getByRole('button',{name:'Noir',exact:true}).click()
    await panel.getByRole('textbox',{name:/Noir$/}).fill('Rain, brass and long shadows.')
    await panel.getByRole('button',{name:t('Save text','Salvar texto')}).click()
    await expect(panel.locator('.presetFoot')).toContainText(t('text saved','texto salvo'))
    await expect(panel.locator('.presetFoot')).toContainText(t('Counts from the next message','Vale a partir da próxima mensagem'))
    await shot('text')
    // A text that is refused stays in its field, with the reason.
    await section(t('Response length','Tamanho da resposta')).scrollIntoViewIfNeeded()
    const long=t('Detailed · 500–900 words','Detalhada · 500–900 palavras')
    await panel.getByRole('button',{name:long,exact:true}).click()
    const field=panel.getByRole('textbox',{name:new RegExp(long.slice(0,8))})
    await field.fill('Written by hand. {{unheardof}}')
    await panel.getByRole('button',{name:t('Save text','Salvar texto')}).click()
    await expect(panel.getByRole('alert')).toContainText(t('Not saved','Não foi salvo'))
    await expect(field).toHaveValue('Written by hand. {{unheardof}}')
    await expect(field).toBeEditable()
    await shot('refused')
    await panel.getByRole('button',{name:t('Cancel','Cancelar')}).click()
    // Closing right after a press keeps it.
    await switches('Noir').click()
    await panel.getByRole('button',{name:t('Close preset','Fechar preset')}).click()
    await expect(panel).toHaveCount(0)
    await expect.poll(()=>enabled('noir')).toBe(true)
    await expect(trigger).toBeFocused()
    // The next message takes all of it.
    await composer.fill('I look at the lamps.')
    await page.getByRole('button',{name:t('Send','Enviar'),exact:true}).click()
    await expect.poll(()=>sent.length).toBe(1)
    expect(sent[0]).toContain('Rain, brass and long shadows.')
    expect(sent[0]).toContain('manner of Detailed')
    expect(sent[0]).not.toContain('manner of Concise')
    // While a reply comes in, the switches wait and say so.
    await trigger.click()
    await expect(panel).toContainText(t('Wait for the reply to finish','Espere a resposta terminar'))
    release()
    await expect(panel).not.toContainText(t('Wait for the reply to finish','Espere a resposta terminar'))
    await panel.getByRole('button',{name:t('Use like this in new chats','Usar assim nas novas conversas')}).click()
    await expect(panel.getByRole('button',{name:t('Use like this in new chats','Usar assim nas novas conversas')})).toHaveCount(0)
    expect(repo.read().campaigns['unfiled']?.defaultPreset??Object.values(repo.read().campaigns).find(item=>item.defaultPreset)?.defaultPreset).toEqual(pinned())
    // Into the preset itself only when asked.
    const keep=panel.getByRole('button',{name:t('Save these changes in the preset','Guardar estas mudanças no preset')})
    await keep.scrollIntoViewIfNeeded()
    await shot('keep')
    await keep.click()
    await expect(panel.locator('.presetFoot')).toContainText(t('Saved in the preset','Guardado no preset'))
    await expect(keep).toHaveCount(0)
    expect(pinned().changes).toBeUndefined()
    expect(repo.readPresets().presetRevisions[pinned().revision]!.number).toBe(2)
    expect(enabled('noir')).toBe(true)
    expect(pinned(peer)).toEqual(binding)
    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    // From a chat without a preset, choosing one is enough.
    await trigger.click()
    const pick=panel.getByRole('combobox',{name:'Preset'})
    await pick.selectOption('')
    await expect(panel).toContainText(t('Without a preset','Sem preset'))
    await expect.poll(()=>pinned()).toBeNull()
    await pick.selectOption({label:'Obsidian'})
    await expect(section(t('Response length','Tamanho da resposta'))).toBeVisible()
    expect(enabled('noir')).toBe(true)
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(viewport.width)
    expect(errors).toEqual([])
  }finally{
    release()
    await host.close()
    rmSync(root,{recursive:true,force:true})
  }
})
