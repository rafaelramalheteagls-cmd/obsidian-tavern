import {test,expect} from 'vitest'
import {appearanceLibrary,profileLimit,workspaceDefaults,workspacePreferences} from '../packages/contracts/src/index.ts'
import {applyProfile,builtins,classic,contrast,exportAppearance,fileLimit,initialLibrary,parseAppearance,removeProfile,saveProfile} from '../apps/web/src/appearance.ts'

const id='01c64f3b-09ae-45c3-8144-542259b540bf'
const custom={...classic,id,name:'Noite azul',reading:{...classic.reading,showAvatars:false}}
const saved=saveProfile(initialLibrary,custom).appearance
const encode=(v:unknown)=>new TextEncoder().encode(JSON.stringify(v))

test('legacy settings retain every nonvisual choice through apply and reset',()=>{
  const prefs=workspacePreferences.parse({...workspaceDefaults,narrative:'wide',exposedReasoning:true,accessExpanded:false,
    language:'pt-BR',ompHidden:['obs-T02'],ompRaw:true,autoRepairNexus:false,left:2})
  expect(prefs.narrative).toBe('wide')
  const next=workspacePreferences.parse({...prefs,...applyProfile(saved,id)})
  expect(next.showAvatars).toBe(false)
  expect(workspacePreferences.parse({...next,...applyProfile(saved,'classic')})).toMatchObject({...prefs,narrative:'standard'})
})
test('protects IDs, active snapshots, maximum count and bounded workspace payload',()=>{
  const many=Array.from({length:profileLimit},(_,i)=>({...custom,id:crypto.randomUUID(),name:'雨'.repeat(37)+i}))
  const library=appearanceLibrary.parse({...initialLibrary,profiles:many})
  expect(encode({...workspaceDefaults,appearance:library}).length).toBeLessThan(48*1024)
  for(const profiles of [[classic],[custom,custom],[...many,custom]])
    expect(appearanceLibrary.safeParse({...initialLibrary,profiles}).success).toBe(false)
  expect(()=>applyProfile(initialLibrary,id)).toThrow()
  expect(()=>removeProfile(saved,'classic')).toThrow()
  expect(()=>saveProfile(saved,{...custom,id:crypto.randomUUID()})).toThrow()
  expect(()=>saveProfile(saved,{...custom,name:'Midnight'})).toThrow()
  expect(()=>appearanceLibrary.parse({...saved,active:id})).toThrow()
  expect(()=>appearanceLibrary.parse({...saved,active:'classic',applied:classic.palette})).toThrow()
})
test('saving edits does not apply, deleting the active profile falls back safely',()=>{
  const active=applyProfile(saved,id).appearance
  const changed=saveProfile(active,{...custom,palette:{...custom.palette,bold:'#abcdef'}}).appearance
  expect(changed.applied).toEqual(classic.palette)
  expect(applyProfile(changed,id).appearance.applied?.bold).toBe('#abcdef')
  expect(removeProfile(changed,id)).toEqual(applyProfile(initialLibrary,'classic'))
})
test('round trips only versioned visuals and rejects unknown keys, malformed bytes, links and unsafe styles',()=>{
  const exported=exportAppearance(custom)
  const valid=parseAppearance(new TextEncoder().encode(exported))
  expect(valid.name).toBe(custom.name)
  expect(exported).not.toContain(id)
  for(const change of [{id:'classic'},{name:'https://localhost'},{name:'sk-private'},{version:2},{token:'invalid'},
    {palette:{...valid.palette,accent:'url(data:evil)'}},{palette:{...valid.palette,player:'#abc'}},
    {reading:{...valid.reading,autoRepairNexus:true}},{reading:{...valid.reading,narrativeFont:'<script>'}},
    {['__proto__']:{}},{constructor:{}},{css:'*{}'}])expect(()=>parseAppearance(encode({...valid,...change}))).toThrow()
  for(const bytes of [new Uint8Array([0xff]),new Uint8Array(fileLimit+1),new Uint8Array([123])])expect(()=>parseAppearance(bytes)).toThrow()
})
test('built-in palettes provide readable text and accent on both surfaces',()=>{
  for(const {palette} of builtins)for(const [key,hex] of Object.entries(palette)){
    if(['background','panel','border'].includes(key))continue
    for(const surface of [palette.background,palette.panel])expect(contrast(hex,surface)).toBeGreaterThanOrEqual(4.5)
  }
})

test('the paired file endpoint preserves profiles across legacy writes and rejects invalid replacements',async()=>{
  const {openLocal}=await import('../apps/server/src/http.ts')
  const {MemoryRepository}=await import('../packages/database/src/index.ts')
  const {join}=await import('node:path')
  const {mkdtempSync,readFileSync,writeFileSync}=await import('node:fs')
  const root=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'appearance-'))
  const file=join(root,'workspace-preferences.json')
  const old={...workspaceDefaults,language:'pt-BR',autoRepairNexus:false,left:2,ompHidden:['obs-T03']}
  writeFileSync(file,JSON.stringify(old))
  const host=await openLocal(new MemoryRepository(),undefined,false,root)
  try{
    const headers:Record<string,string>={origin:host.origin,'content-type':'application/json'}
    const local=(path:string,data?:unknown)=>fetch(host.origin+'/api/'+path,{headers,
      ...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)})})
    const paired=await local('pair',{code:host.link.split('=')[1]})
    headers.cookie=paired.headers.get('set-cookie')!.split(';')[0]!
    headers['x-csrf']=(await (await local('session')).json()).csrf
    const path='workspace/preferences'
    expect(await (await local(path)).json()).toEqual(old)
    const next={...old,appearance:saved}
    expect(await (await local(path,next)).json()).toEqual(next)
    expect(await (await local(path,{...old,left:1})).json()).toEqual({...next,left:1})
    const prior=readFileSync(file,'utf8')
    expect((await local(path,{...old,appearance:{...saved,active:'unknown'}})).ok).toBe(false)
    expect(readFileSync(file,'utf8')).toBe(prior)
    expect(JSON.parse(prior)).toEqual({...next,left:1})
  }finally{await host.close()}
})
