import {expect,test} from 'vitest'
import {randomUUID} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {MemoryRepository,SqliteRepository} from '@tavern/database'
import {runtimePlan} from './src/runtime-lore.ts'
import {openLocal} from './src/http.ts'
import {fallback,parseOmp} from '@tavern/core'
import {closing,opening,ompPreset} from '../../test/fixtures/omp.ts'
import {PresetLibrary} from './src/presets.ts'
import {nexusRecoveryFixture} from '../../test/fixtures/vfi-nexus.ts'

test('HTTP keeps known malformed OMP canonical; later Normal, Regenerate, alternatives, fork and rollback remain usable',async()=>{
  const dir=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'vfi-r1-'))
  const repo=new SqliteRepository(join(dir,'story.sqlite')), f=nexusRecoveryFixture(repo)
  const host=await openLocal(repo,f.gateway,false,dir)
  const headers:Record<string,string>={origin:host.origin,'content-type':'application/json',connection:'close'}
  const call=(endpoint:string,body?:unknown)=>fetch(host.origin+'/api/'+endpoint,{headers,signal:AbortSignal.timeout(8000),
    ...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})})
  try{
    const pairing=await call('pair',{code:host.link.split('=')[1]})
    expect(pairing.ok).toBe(true)
    headers.cookie=pairing.headers.get('set-cookie')!.split(';')[0]!
    headers['x-csrf']=(await (await call('session')).json()).csrf
    const start=(mode:string,text='',branch=f.branch)=>({mode,text,key:randomUUID(),guard:f.guard(branch),configuration:f.cfg(branch)})
    const dispatch=async(mode:string,text='',branch=f.branch)=>{
      const next=await call('generate',start(mode,text,branch))
      expect(next.status).toBe(200)
      expect(await next.text()).toContain('"status":"accepted"')
      return f.guard(branch).head
    }
    const bad=await dispatch('normal','Inspect the quay.')
    expect(repo.read().revisions[bad]?.text).toBe(f.bad)
    const cont=await call('generate',start('continue'))
    expect(cont.ok).toBe(false)
    const refused=await cont.json()
    expect(refused.inspection?.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({code:'omp-continuation-ambiguous'})]))
    const next=await call('inspect/preview',start('normal','Find the blue-lamp.'))
    expect(next.ok).toBe(true)
    const inspection=await next.json()
    expect(inspection.diagnostics).toContainEqual({code:'lore-history-omp-skipped',severity:'limited'})
    expect(inspection.runtimeLore.decisions.map((x:{final:string})=>x.final).sort()).toEqual(['included','no-match'])
    expect(f.calls).toHaveLength(1)
    const fork=await call('action',{op:'fork',key:randomUUID(),guard:f.guard(),target:bad})
    expect(fork.ok).toBe(true)
    await fork.text()
    const sibling=Object.keys(repo.read().branches).find(b=>b!==f.branch)!
    f.setOutput(f.good)
    await dispatch('normal','Find the blue-lamp.',sibling)
    expect(f.calls.at(-1)?.some(x=>x.content==='VFI_LORE_GOOD')).toBe(true)
    expect(f.calls.at(-1)?.some(x=>x.content==='VFI_LORE_FORBIDDEN')).toBe(false)
    const regenerated=await dispatch('regenerate')
    const alternate=await dispatch('alternative')
    expect(alternate).not.toBe(regenerated)
    const swipe=await call('action',{op:'select',key:randomUUID(),guard:f.guard(),target:bad})
    expect(swipe.ok).toBe(true)
    await swipe.text()
    expect(f.guard().head).toBe(bad)
    const rollback=await call('action',{op:'rollback',key:randomUUID(),guard:f.guard(),target:repo.read().revisions[bad]!.parent})
    expect(rollback.ok).toBe(true)
    await rollback.text()
    const clean=await call('inspect/preview',start('normal','Find the blue-lamp.'))
    expect(clean.ok).toBe(true)
    expect((await clean.json()).diagnostics?.some((x:{code:string})=>x.code==='lore-history-omp-skipped')).not.toBe(true)
    expect(repo.read().revisions[bad]?.text).toBe(f.bad)
    expect(f.studio.binding({kind:'session',id:f.branch}).runtime).toBe(true)
  }finally{await host.close()}
},30_000)

test('long OMP keeps the full verified prose search without admitting trackers or hiding limit notices',async()=>{
  const dir=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'vfi-r2-'))
  const repo=new SqliteRepository(join(dir,'story.sqlite')),f=nexusRecoveryFixture(repo)
  const host=await openLocal(repo,f.gateway,false,dir)
  const headers:Record<string,string>={origin:host.origin,'content-type':'application/json',connection:'close'}
  const call=(route:string,body:unknown)=>fetch(host.origin+'/api/'+route,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(8000)})
  const phrase='Synthetic quay narration.'
  type Where='start'|'middle'|'end'|'tracker'
  const long=(size:number,where:Where)=>{
    const text=f.good.replace(/\n/g,'\r\n').replace('West Lantern',where==='tracker'?'tracker-only-mark':'West Lantern')
    const length=size-(text.length-phrase.length)
    const key=where==='tracker'?'':' blue-lamp '
    const prefix='🛶 Rain at dusk.\r\n'
    const fill='x'.repeat(length-prefix.length-key.length)
    const at=where==='start'?0:where==='middle'?Math.floor(fill.length/2):fill.length
    return text.replace(phrase,prefix+fill.slice(0,at)+key+fill.slice(at))
  }
  const start=(mode:string,text='',branch=f.branch)=>({mode,text,key:randomUUID(),guard:f.guard(branch),configuration:f.cfg(branch)})
  const preview=(branch=f.branch,text='Listen by the quay.')=>call('inspect/preview',start('normal',text,branch))
  const observation=(p:{runtimeLore:{decisions:{final:string}[]};diagnostics:{code:string}[]})=>({
    decisions:p.runtimeLore.decisions.map(x=>x.final).sort(),codes:p.diagnostics.map(x=>x.code)
  })
  const bind=(branch:string)=>{
    const preset=ompPreset()
    new PresetLibrary(repo).bindSession(branch,f.cfg(branch),{preset:preset.preset,revision:preset.id,strategy:'native',order:preset.orders[0]!.id})
    f.studio.bind({kind:'session',id:branch,expectedRevision:f.cfg(branch),pins:f.pins})
    f.studio.bind({kind:'session',id:branch,expectedRevision:f.cfg(branch),pins:f.pins,runtime:true})
  }
  const dispatch=async(branch:string,output:string)=>{
    f.setOutput(output)
    const r=await call('generate',start('normal','Listen by the quay.',branch))
    expect(r.status).toBe(200)
    expect(await r.text()).toContain('"status":"accepted"')
    const head=f.guard(branch).head!
    expect(repo.read().revisions[head]?.text).toBe(output)
    return head
  }
  try{
    const pairing=await call('pair',{code:host.link.split('=')[1]})
    expect(pairing.ok).toBe(true)
    headers.cookie=pairing.headers.get('set-cookie')!.split(';')[0]!
    headers['x-csrf']=(await (await fetch(host.origin+'/api/session',{headers,signal:AbortSignal.timeout(8000)})).json()).csrf
    for(const size of [8191,8192,8193,11944])for(const where of ['start','middle','end','tracker'] as const){
      const branch=f.app.createSession('fixture',{key:randomUUID(),title:'Length and keyword position',presetFree:true})
      bind(branch)
      const plan=await (await preview(branch)).json()
      const output=long(size,where)
      expect(output).toHaveLength(size)
      expect(parseOmp(output,plan.omp).structure).toBe('valid')
      await dispatch(branch,output)
      const following=await preview(branch)
      expect(following.status).toBe(200)
      expect(observation(await following.json()),size+' '+where).toEqual({
        decisions:where==='tracker'?['no-match','no-match']:['included','no-match'],codes:[]
      })
    }
    const branch=f.branch
    const first=await dispatch(branch,long(11944,'end'))
    await dispatch(branch,long(11944,'tracker'))
    expect(observation(await (await preview()).json()).decisions).toEqual(['included','no-match'])
    expect(repo.read().revisions[first]?.text).toBe(long(11944,'end'))

    // Isolate each classification from past valid matches.
    for(const [output,code] of [
      [long(11944,'start').replace('</obs_nexus>','</obs_WRONG>'),'lore-history-omp-skipped'],
      [long(11944,'start').replace(' blue-lamp ',' <obs_inventory> blue-lamp </obs_inventory> '),'lore-history-omp-skipped'],
      [long(11944,'start').replace('</obs_nexus>\r\n\r\n'+closing.replace(/\n/g,'\r\n'),'<obs_nex'),'lore-history-omp-skipped'],
      [long(11944,'start').replace('Borrowed from the inn','Borrowed from the inn\r\nUnknown Field: bad'),'lore-history-omp-skipped'],
      [long(11944,'start').replace('Borrowed from the inn','x'.repeat(4200)),'lore-history-omp-processing-limit'],
      [long(23000,'start'),'lore-history-omp-search-limit']
    ] as const){
      const candidate=f.app.createSession('fixture',{key:randomUUID(),title:'OMP classification',presetFree:true})
      bind(candidate)
      await dispatch(candidate,output)
      expect(observation(await (await preview(candidate)).json())).toEqual({decisions:['no-match','no-match'],codes:[code]})
    }
    const repairable=f.app.createSession('fixture',{key:randomUUID(),title:'Repairable long prose',presetFree:true})
    bind(repairable)
    await dispatch(repairable,opening+'\r\n\r\nblue-lamp '+('Rain on the quay.\r\n'.repeat(450)))
    expect(observation(await (await preview(repairable)).json())).toEqual({decisions:['included','no-match'],codes:[]})
    const cont=await call('inspect/preview',start('continue','',repairable))
    expect((await cont.json()).dispatchEligible).toBe(true)
  }finally{await host.close()}
},75_000)
test('aggregate lore budget falls back once without recasting verified slots as empty text',()=>{
  const repo=new MemoryRepository(),f=nexusRecoveryFixture(repo)
  const view=f.app.view(f.branch)
  const ancestry=Array.from({length:70},()=>({verifiedOmpProse:'x'.repeat(15989)+' blue-lamp'}))
  const runtime=runtimePlan({loreInput:{consent:view.configuration!.loreConsent!,pins:f.pins,ancestry,
    books:repo.readLorebooks(),effects:[],position:ancestry.length,seed:'r2-budget',note:null}},fallback,8000)
  expect(runtime?.historyLimited).toBe(true)
  expect(runtime?.blocks).toEqual([])
})
