import {expect,test} from 'vitest'
import {randomUUID} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {SqliteRepository} from '@tavern/database'
import {openLocal} from './src/http.ts'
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
