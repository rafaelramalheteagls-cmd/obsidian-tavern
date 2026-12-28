import {expect,test} from '@playwright/test'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {ensureUnfiled,unfiledCampaign} from '../../packages/core/src/index.ts'
import type {CharacterFields,View} from '../../packages/contracts/src/index.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {ChronicleService} from '../../apps/server/src/chronicles.ts'
import {CharacterLibraryService} from '../../apps/server/src/characters.ts'
import {PersonaService} from '../../apps/server/src/personas.ts'
import {PresetLibrary} from '../../apps/server/src/presets.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {captureGateway,literalPreset} from '../fixtures/compilation.ts'
import {restrictNetwork} from '../network.ts'

test.beforeAll(()=>restrictNetwork())
test.use({viewport:{width:1920,height:1080},locale:'en-US'})
for(const bound of [false,true])for(const alternate of [false,true])test(
  (bound?'preset':'standard')+' '+(alternate?'alternate':'original')+' opening matches the Inspector and dispatched prompt',async({page,context})=>{
    page.setDefaultTimeout(6_000)
    const root=mkdtempSync(join(tmpdir(),'tavern-identity-opening-'))
    const repo=new SqliteRepository(join(root,'test.sqlite')),app=new Narrative(repo,()=>42)
    const cards=new CharacterLibraryService(repo,()=>false),personas=new PersonaService(repo,()=>false)
    const service=new ChronicleService(app,()=>false,()=>false),owner='test'
    repo.write(state=>{ensureUnfiled(state,0)})
    const fields:CharacterFields={name:'Iona',kind:'character',description:'Harbor keeper.',personality:'Calm.',scenario:'',
      exampleDialogue:'',firstMessage:'Original: {{char}} welcomes {{user}}.',alternateGreetings:['Alternate: {{char}} greets {{user}}.'],
      systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',
      lorebook:null,extensions:{},avatar:null,cover:null}
    const card=cards.save({fields,tags:[],collections:[]})
    const persona=(name:string)=>personas.save({fields:{name,description:'A courier.',background:'',appearance:'',
      personality:'',privateNotes:'',avatar:null},tags:[]})
    const initial=persona('Lark')
    const branch=alternate?service.create(owner,{key:'branch',title:'Identity review',campaign:unfiledCampaign,provider:null,
      characterRevision:card.revision.id,personaRevision:initial.revision.id,opening:{kind:'alternate',index:0},presetFree:true}).branch:
      app.createSession(owner,{key:'branch',title:'Identity review',characterRevision:card.revision.id,presetFree:true},
        {sessionOverride:initial.persona.id})
    if(bound){
      const lib=new PresetLibrary(repo),preset=literalPreset()
      lib.save('Review preset',preset)
      lib.bindSession(branch,app.view(branch).configuration!.id,{preset:preset.preset,revision:preset.id,strategy:'native',order:'main'})
    }
    const calls:Parameters<typeof captureGateway>[0]=[]
    const host=await openLocal(repo,captureGateway(calls,40000),true,root)
    const greeting=page.locator('.feed article.row').first()
    const raw=alternate?fields.alternateGreetings[0]!:fields.firstMessage
    const expected=(character:string,player:string)=>raw.replace('{{char}}',character).replace('{{user}}',player)
    const button=(name:string)=>page.getByRole('button',{name,exact:true})
    try{
      await context.route('**/*',r=>new URL(r.request().url()).origin===host.origin?r.continue():r.abort())
      await context.routeWebSocket('**/*',s=>s.close())
      await page.goto(host.link)
      await expect(greeting).toContainText(expected('Iona','Lark'))
      await page.locator('textarea[aria-describedby="composer-shortcuts"]').fill('What does the lantern mark?')
      const preview=page.waitForResponse(r=>r.url().endsWith('/api/inspect/preview'),{timeout:6_000})
      await button('Inspect prompt').click()
      const response=await preview
      const inspection=await response.json()
      expect(response.ok(),JSON.stringify(inspection.diagnostics??inspection.code??null)).toBe(true)
      const opening={role:'assistant',content:expected('Iona','Lark')}
      expect(inspection.messages).toContainEqual(opening)
      await button('Close').click()
      await button('Send').click()
      await expect(page.getByRole('main').getByText('A synthetic ferry reply.',{exact:false})).toBeVisible()
      await expect.poll(()=>app.view(branch).history.length).toBe(2)
      expect(calls).toHaveLength(1)
      expect(calls[0]!.content).toContainEqual(opening)
      await expect(greeting).toContainText(opening.content)
      const history=app.view(branch).history
      expect(history.map(r=>r.role)).toEqual(['user','assistant'])
      expect(history.every(r=>r.text!==opening.content)).toBe(true)
      const next=cards.save({fields:{...fields,name:'Neris',firstMessage:'A different card opening.'},tags:[],collections:[]})
      const mara=persona('Mara')
      service.update({id:branch,title:'Identity review',campaign:unfiledCampaign,provider:null,
        expectedConfiguration:app.view(branch).configuration!.id,characterRevision:next.revision.id,personaRevision:mara.revision.id})
      await page.reload()
      // Asked after the reload: a response still in flight from the old page has no readable body.
      const view:View=await page.evaluate(async id=>{
        const response=await fetch('/api/chats/'+id)
        if(!response.ok)throw Error('chat '+response.status)
        return response.json()
      },branch)
      expect(view.session?.openingText).toBe(expected('Neris','Mara'))
      await expect(greeting.locator('h3')).toContainText('Neris')
      await expect(greeting).toContainText(expected('Neris','Mara'))
      expect(view.history.at(-1)?.speaker?.name).toBe('Iona')
      expect(app.view(branch).configuration?.opening).toMatchObject({text:raw})
      expect(app.view(branch).history).toEqual(history)
    }finally{await host.close()}
  })
