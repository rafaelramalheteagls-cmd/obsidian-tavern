import {expect,test} from 'vitest'
import {streamInflate} from '../android/src/worker/stream-inflate.ts'
import {existsSync,mkdtempSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {crc32,deflateSync} from 'node:zlib'
import sharp from 'sharp'
import {attachCard,decodeCard,projectCard,cardFileLimit} from '@tavern/compatibility'
import {MemoryRepository,SqliteRepository} from '@tavern/database'
import {v2Fixture,v3Fixture} from '../../test/fixtures/card-fixtures.ts'
import {LorebookStudio} from './src/lorebooks.ts'
import {CardTransfer} from './src/card-transfer.ts'
import {desktopAssets} from './src/desktop-asset-files.ts'
import {nodeInflate} from './src/desktop-platform.ts'
import {CharacterLibraryService} from './src/characters.ts'
import {Narrative} from './src/index.ts'
import {plan} from './src/planner.ts'
import {openLocal} from './src/http.ts'
import {errorReply} from './src/http-errors.ts'
import type {CardSource} from '@tavern/core'

const bytes=(value:unknown)=>Buffer.from(JSON.stringify(value),'utf8')
const png=(width=32,height=16)=>sharp({create:{width,height,channels:3,background:'#664f58'}}).png().toBuffer()
const root=()=>mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'cards-'))
function projection(decoded:ReturnType<typeof decodeCard>):CardSource {
  const {format,container,origin,outer,extra,warnings}=decoded
  return {digest:'fixture',format,container,origin,outer,extra,warnings}
}
function cardPng(pixels:Buffer,kind:'chara'|'ccv3',payload:unknown){
  return Buffer.from(attachCard(pixels,kind,JSON.stringify(payload)))
}
function dual(clean:Buffer,v2:Buffer,v3:Buffer){
  const split=clean.length-12
  return Buffer.concat([clean.subarray(0,split),v2.subarray(split,-12),v3.subarray(split,-12),clean.subarray(-12)])
}

test('V2 JSON round trip preserves Unicode, nested metadata and lore rules through a greeting edit',()=>{
  const fixture=v2Fixture()
  const value=decodeCard(bytes({...fixture,name:'Conflicting legacy name'}))
  expect(value).toMatchObject({format:'v2',container:'json',warnings:['legacy-conflict']})
  expect(value.fields.alternateGreetings).toEqual(fixture.data.alternate_greetings)
  expect(value.fields.lorebook).toEqual(fixture.data.character_book)
  value.fields.firstMessage='“A lanterna acendeu.”'
  const result=projectCard(value.fields,value.tags,projection(value),'v2-json')
  const shared=JSON.parse(result.text)
  expect(shared.name).toBe(fixture.data.name)
  expect(shared.data.first_mes).toBe(value.fields.firstMessage)
  expect(shared.catalog_hint).toEqual(fixture.catalog_hint)
  expect(shared.data.unknown_detail).toEqual(fixture.data.unknown_detail)
  expect(shared.data.extensions.sample_vendor).toEqual(fixture.data.extensions.sample_vendor)
  expect(shared.data.extensions.regex_scripts).toBeUndefined()
  expect(result.warnings).toContain('scripts-excluded')
  expect(decodeCard(Buffer.from(result.text)).fields.lorebook).toEqual(value.fields.lorebook)
})

test('V3 JSON preserves required and optional descriptors in V3 and native, and reports V2 losses',()=>{
  const fixture=v3Fixture()
  const decoded=decodeCard(bytes(fixture))
  const source=projection(decoded)
  const v3=projectCard(decoded.fields,decoded.tags,source,'v3-json')
  const data=JSON.parse(v3.text).data
  expect(data.group_only_greetings).toEqual(fixture.data.group_only_greetings)
  expect(data.creator_notes_multilingual).toEqual(fixture.data.creator_notes_multilingual)
  expect(data.assets).toEqual(fixture.data.assets)
  expect(data.character_book).toEqual(fixture.data.character_book)
  expect(data.source).toEqual(fixture.data.source)
  expect(data.character_version).toBe(fixture.data.character_version)
  const native=projectCard({...decoded.fields,kind:'world',privateNotes:'MY PRIVATE NOTES'},decoded.tags,source,'native')
  const restored=decodeCard(Buffer.from(native.text))
  expect(restored.fields.kind).toBe('world')
  expect(restored.fields.privateNotes).toBe('')
  expect(restored.extra.nickname).toBe('Célia')
  expect(restored.extra.asset).toBeUndefined()
  expect(restored.extra.assets).toEqual(fixture.data.assets)
  expect(native.text).not.toContain('MY PRIVATE NOTES')
  const downgrade=projectCard(decoded.fields,decoded.tags,source,'v2-json')
  const lowered=JSON.parse(downgrade.text).data
  expect(downgrade.warnings).toEqual(expect.arrayContaining(['omit:group_only_greetings','omit:assets','lore-v2-regex','lore-v2-string-id']))
  expect(lowered.character_book.entries[0]).toMatchObject({enabled:false})
  expect(lowered.character_book.entries[0].id).toBeUndefined()
  expect(lowered.assets).toBeUndefined()
  expect(decodeCard(Buffer.from(downgrade.text)).format).toBe('v2')
  const upgrade=projectCard(decodeCard(bytes(v2Fixture())).fields,[],undefined,'v3-json')
  expect(JSON.parse(upgrade.text).data.character_book.entries[0].use_regex).toBe(false)
  expect(decodeCard(Buffer.from(upgrade.text)).extra.group_only_greetings).toEqual([])
})

test('PNG identifies verified V2 and V3 payloads, validates preference and offers explicit recovery',async()=>{
  const image=await png()
  const v2=cardPng(image,'chara',v2Fixture())
  const valid=cardPng(image,'ccv3',v3Fixture('Célia da Travessia'))
  const markerOnly=cardPng(image,'ccv3',{...v2Fixture(),data:{name:42},spec:'chara_card_v3',spec_version:'3.0'})
  expect(decodeCard(v2).container).toBe('png')
  expect(decodeCard(valid).format).toBe('v3')
  const combined=dual(image,v2,valid)
  expect(decodeCard(combined)).toMatchObject({format:'v3',fields:{name:'Célia da Travessia'}})
  expect(decodeCard(combined).warnings).toContain('dual-conflict')
  expect(()=>decodeCard(combined,true)).toThrow('card-format')
  const recovery=dual(image,v2,markerOnly)
  expect(()=>decodeCard(recovery)).toThrow('card-v2-recovery')
  const recovered=decodeCard(recovery,true)
  expect(recovered.warnings).toContain('explicit-v2-fallback')
  expect(await sharp(Buffer.from(recovered.image!)).metadata()).toMatchObject({width:32,height:16})
  expect(decodeCard(dual(image,v2,v2)).warnings).toContain('duplicate-payload')
})

test('refuses malformed, ambiguous, oversized or unsafe card data',async()=>{
  expect(()=>decodeCard(Buffer.from('{broken'))).toThrow('card-json')
  expect(()=>decodeCard(Buffer.from('{"spec":"a","s\\u0070ec":"b"}'))).toThrow('card-json-duplicate')
  expect(()=>decodeCard(Buffer.from('{"nested":{"__proto__":{}}}'))).toThrow('card-json-key')
  expect(()=>decodeCard(Buffer.from('['.repeat(40)+'0'+']'.repeat(40)))).toThrow('card-json-complexity')
  expect(()=>decodeCard(Buffer.alloc(2*1024*1024+1))).toThrow('card-json-size')
  expect(()=>decodeCard(new Uint8Array(cardFileLimit+1))).toThrow('card-file-size')
  expect(()=>decodeCard(bytes({...v3Fixture(),spec_version:'3.1'}))).toThrow('card-version')
  const malformed=v3Fixture()
  expect(()=>decodeCard(bytes({...malformed,data:{...malformed.data,group_only_greetings:[42]}}))).toThrow('card-shape')
  const image=await png()
  expect(()=>decodeCard(image)).toThrow('card-png-missing')
  const card=cardPng(image,'chara',v2Fixture())
  const broken=Buffer.from(card)
  broken[broken.length-1]!^=1
  expect(()=>decodeCard(broken)).toThrow('card-png-crc')
  expect(()=>decodeCard(Buffer.concat([card,Buffer.from('junk')]))).toThrow('card-png')
  const badBase64=Buffer.from(card)
  const textStart=image.length-12+8
  badBase64[textStart+6]=33
  badBase64.writeUInt32BE(crc32(badBase64.subarray(textStart-4,-16)),badBase64.length-16)
  expect(()=>decodeCard(badBase64)).toThrow('card-base64')
  const wide=Buffer.from(card)
  wide.writeUInt32BE(8193,16)
  wide.writeUInt32BE(crc32(wide.subarray(12,29)),29)
  expect(()=>decodeCard(wide)).toThrow('asset-dimensions')
})

test('import preview is inert, revision update and duplicate creation are explicit, and export is scoped',async()=>{
  const dir=root(),path=join(dir,'cards.sqlite')
  let repo=new SqliteRepository(path)
  const assets=desktopAssets(dir),library=new CharacterLibraryService(repo,id=>assets.has(id))
  let time=1
  const transfer=new CardTransfer(library,assets,id=>library.usesAsset(id),()=>time)
  const input=cardPng(await png(),'chara',v2Fixture())
  const first=await transfer.preview('owner',input)
  expect(first.duplicates).toEqual([])
  expect(first.image).toBe(true)
  expect(library.list().characters).toEqual([])
  expect(existsSync(join(dir,'character-assets'))).toBe(false)
  expect(()=>transfer.confirm('another',{ticket:first.ticket,mode:'new'})).toThrow('card-stage-expired')
  const saved=transfer.confirm('owner',{ticket:first.ticket,mode:'new'})
  expect(()=>transfer.confirm('owner',{ticket:first.ticket,mode:'new'})).toThrow('card-stage-expired')
  const original=library.editor(saved.id)
  expect(original.revision.fields.firstMessage).toBe(v2Fixture().data.first_mes)
  const app=new Narrative(repo,()=>time)
  const branch=app.createSession('owner',{key:'card-session',title:'Imported card',characterRevision:original.revision.id})
  const attempt=app.execute('owner',{op:'begin',key:'card-turn',mode:'normal',guard:app.view(branch).guard,text:'What is here?'})
  const planText=JSON.stringify(plan(app.context('owner',attempt)).messages)
  expect(planText).not.toMatch(/THE INERT LAMP ENTRY|unexecuted/)
  // The card's own instructions go to the model, as in SillyTavern.
  expect(planText).toMatch(/IMPORTED SYSTEM.*IMPORTED POST/s)
  const local=library.save({id:saved.id,expectedRevision:original.revision.id,fields:{...original.revision.fields,privateNotes:'LOCAL JOURNAL'},
    tags:[],collections:[]})
  const same=await transfer.preview('owner',input)
  expect(same.duplicates).toMatchObject([{id:saved.id,revision:local.revision.id,match:'same-file'}])
  expect(()=>transfer.confirm('owner',{ticket:same.ticket,mode:'revision',id:saved.id,expectedRevision:original.revision.id})).toThrow('card-target-mismatch')
  const update=transfer.confirm('owner',{ticket:same.ticket,mode:'revision',id:saved.id,expectedRevision:local.revision.id})
  expect(update.revision).toBe(3)
  expect(library.editor(saved.id).revision.fields.privateNotes).toBe('LOCAL JOURNAL')
  expect(app.view(branch).character?.id).toBe(original.revision.id)
  const copied=await transfer.preview('owner',input)
  expect(transfer.confirm('owner',{ticket:copied.ticket,mode:'new'}).id).not.toBe(saved.id)
  expect(library.list().characters).toHaveLength(2)
  const latest=library.editor(saved.id)
  const review=await transfer.reviewExport('owner',{id:saved.id,revision:latest.revision.id,target:'v2-png'})
  expect(()=>transfer.download('another',{ticket:review.ticket})).toThrow('card-stage-expired')
  const downloaded=transfer.download('owner',{ticket:review.ticket})
  expect(downloaded.type).toBe('image/png')
  expect(decodeCard(downloaded.body).fields.privateNotes).toBe('')
  expect(()=>transfer.download('owner',{ticket:review.ticket})).toThrow('card-stage-expired')
  const v3Review=await transfer.reviewExport('owner',{id:saved.id,revision:latest.revision.id,target:'v3-png'})
  const v3=decodeCard(transfer.download('owner',{ticket:v3Review.ticket}).body)
  expect(v3).toMatchObject({format:'v3',container:'png',extra:{group_only_greetings:[]}})
  const expired=await transfer.preview('owner',input)
  time+=5*60*1000
  expect(()=>transfer.confirm('owner',{ticket:expired.ticket,mode:'new'})).toThrow('card-stage-expired')
  repo.close()
  repo=new SqliteRepository(path)
  try{
    expect(repo.readLibrary().characterRevisions[latest.revision.id]?.source).toMatchObject({format:'v2',origin:'v2'})
    expect(repo.readLibrary().characterRevisions[latest.revision.id]?.source?.extra.unknown_detail).toEqual(v2Fixture().data.unknown_detail)
  }finally{repo.close()}
})

test('card HTTP access requires pairing and CSRF, filters credentials and confirms only reviewed exports',async()=>{
  const host=await openLocal(new MemoryRepository(),undefined,false,root())
  const route=(path:string,options?:RequestInit)=>fetch(host.origin+'/api/'+path,options)
  try{
    const headers:Record<string,string>={origin:host.origin,'content-type':'application/json'}
    const post=(path:string,body:unknown)=>route(path,{method:'POST',headers,body:JSON.stringify(body)})
    expect((await post('cards/export/preview',{})).status).toBe(401)
    const paired=await post('pair',{code:new URL(host.link).hash.slice(6)})
    headers.cookie=paired.headers.get('set-cookie')!.split(';')[0]!
    const file=v3Fixture()
    const unsafe={...file,settings:{api_key:'CANARY SECRET'},data:{...file.data,
      extensions:{...file.data.extensions,headers:{Authorization:'Bearer CANARYSECRET'},public_note:'safe'},
      private_notes:'HIDDEN NOTES',source:['https://example.invalid/file?token=CANARYSECRET']}}
    const upload=()=>route('cards/import/preview',{method:'POST',headers:{...headers,'content-type':'application/octet-stream'},
      body:new Uint8Array(bytes(unsafe))})
    expect((await upload()).status).toBe(403)
    headers['x-csrf']=(await (await route('session',{headers})).json() as {csrf:string}).csrf
    const staged=await upload()
    expect(staged.ok).toBe(true)
    const {ticket}=await staged.json() as {ticket:string}
    const saved=await (await post('cards/import/confirm',{ticket,mode:'new'})).json() as {id:string}
    const editor=await (await route('characters/'+saved.id,{headers})).json() as {revision:{id:string}}
    const preview=await (await post('cards/export/preview',{id:saved.id,revision:editor.revision.id,target:'v3-json'})).json() as {ticket:string;warnings:string[]}
    expect(preview.warnings).toContain('scripts-excluded')
    const exported=await post('cards/export/download',{ticket:preview.ticket})
    expect(exported.headers.get('content-disposition')).toContain('.json')
    const result=await exported.text()
    expect(result).not.toMatch(/CANARY|HIDDEN NOTES|regex_scripts|Authorization|providerProfiles/)
    expect(JSON.parse(result).data.extensions.public_note).toBe('safe')
  }finally{await host.close()}
})

test('V1 and incomplete V3 normalize without changing authored text or accepting malformed fields',()=>{
  const legacy={name:'Beacon',description:'  coast\r\n',first_mes:'Welcome',creatorcomment:'Credit'}
  expect(decodeCard(bytes(legacy))).toMatchObject({format:'v2',warnings:['v1-upgrade','community-defaults'],
    fields:{description:legacy.description,creatorNotes:'Credit',alternateGreetings:[],extensions:{},lorebook:null}})
  const data={name:'Sky',description:'a'.repeat(17565),character_book:null}
  expect(decodeCard(bytes({spec:'chara_card_v3',data}))).toMatchObject({
    fields:{description:data.description,alternateGreetings:[],lorebook:null},extra:{group_only_greetings:[]}})
  expect(()=>decodeCard(bytes({spec:'chara_card_v3',data:{...data,alternate_greetings:'x'}}))).toThrow('card-shape')
  expect(()=>decodeCard(bytes({name:'unrelated',description:'book',entries:[]}))).toThrow('card-format')
})

test('large community cards keep embedded entries on one revision and reject invalid books before writes',async()=>{
  const dir=root(),repo=new SqliteRepository(join(dir,'isolated.sqlite'))
  try{
    const assets=desktopAssets(dir),library=new CharacterLibraryService(repo,id=>assets.has(id))
    const transfer=new CardTransfer(library,assets,id=>library.usesAsset(id)),studio=new LorebookStudio(repo)
    const item={...v2Fixture().data.character_book.entries[0],position:1,extensions:{role:null,vendor:0}}
    const data={name:'Sky',description:'🌊'.repeat(9000),alternate_greetings:Array(95).fill('x'.repeat(12000)),
      tags:Array.from({length:29},(_,i)=>'tag'+i),extensions:{vendor:{test:false},regex_scripts:[{script:'never'}]},
      character_book:{entries:{18:item}}}
    const card=(patch:object)=>bytes({spec:'chara_card_v3',data:{...data,...patch}})
    await expect(transfer.preview('owner',card({character_book:{entries:[item,item]}}))).rejects.toThrow('card-lorebook')
    await expect(transfer.preview('owner',card({description:'x'.repeat(131073)}))).rejects.toThrow()
    expect(Object.keys(repo.readLibrary().characters)).toHaveLength(0)
    const preview=await transfer.preview('owner',card({}))
    expect(preview).toMatchObject({loreEntries:1,greetings:95})
    const saved=transfer.confirm('owner',{ticket:preview.ticket,mode:'new'})
    const {revision}=library.editor(saved.id)
    expect(revision.fields.extensions).toEqual(data.extensions)
    expect(studio.catalog().books).toHaveLength(0)
    expect(studio.extract('owner',{character:saved.id,revision:revision.id,dialect:'card-v3'}).count).toBe(1)
    const review=await transfer.reviewExport('owner',{id:saved.id,revision:revision.id,target:'v3-json'})
    expect(review.warnings).toContain('scripts-excluded')
    const result=decodeCard(transfer.download('owner',{ticket:review.ticket}).body)
    expect(result.tags).toEqual(data.tags)
    expect(result.fields).toMatchObject({description:data.description,alternateGreetings:data.alternate_greetings,
      extensions:{vendor:{test:false}},lorebook:{entries:[{...item,position:'after_char',use_regex:false}]}})
  }finally{repo.close()}
})

// Desktop inflates with node:zlib; the Android WebView only has an asynchronous DecompressionStream.
for(const zlib of ['desktop','android'] as const)test('server decodes bounded zTXt and international text and keeps first matching PNG chunk, '+zlib,async()=>{
  const image=await png(),dir=root(),assets=desktopAssets(dir)
  const transfer=new CardTransfer(new CharacterLibraryService(new MemoryRepository(),()=>false),assets,()=>false,Date.now,null,
    zlib==='desktop'?nodeInflate:undefined,zlib==='android'?streamInflate:undefined)
  function embedded(type:string,header:number[],body:Buffer){
    const data=Buffer.concat([Buffer.from(type+'ccv3\0'),Buffer.from(header),body])
    const size=Buffer.alloc(4),crc=Buffer.alloc(4)
    size.writeUInt32BE(data.length-4);crc.writeUInt32BE(crc32(data))
    return Buffer.concat([image.subarray(0,-12),size,data,crc,image.subarray(-12)])
  }
  const raw=Buffer.from(bytes(v3Fixture('First')).toString('base64')),zip=deflateSync(raw)
  const first=embedded('zTXt',[0],zip)
  for(const card of [first,embedded('iTXt',[0,0,101,110,0,0],raw),embedded('iTXt',[1,0,0,0],zip)])
    expect(await transfer.preview('owner',card)).toMatchObject({name:'First',image:true})
  const second=cardPng(image,'ccv3',v3Fixture('Second'))
  expect(await transfer.preview('owner',dual(image,first,second))).toMatchObject({name:'First',warnings:expect.arrayContaining(['duplicate-payload'])})
  const bad=embedded('zTXt',[0],Buffer.from('bad'))
  await expect(transfer.preview('owner',bad)).rejects.toThrow('card-png-metadata')
  await expect(transfer.preview('owner',embedded('iTXt',[1,0],zip))).rejects.toThrow('card-png-metadata')
  await expect(transfer.preview('owner',embedded('zTXt',[0],deflateSync(Buffer.alloc(3*1024*1024))))).rejects.toThrow('card-png-metadata')
  const mixed=dual(image,bad,cardPng(image,'chara',v2Fixture()))
  await expect(transfer.preview('owner',mixed)).rejects.toThrow('card-v2-recovery')
  expect((await transfer.preview('owner',mixed,true)).warnings).toContain('explicit-v2-fallback')
})

test('keyed embedded entries keep wire order and identity, including a single legacy V3 PNG chunk',async()=>{
  const entry={keys:[],enabled:false,insertion_order:0,content:'lamp',position:4,extensions:{role:2}}
  const data={name:'Buoy',character_book:{entries:{first:entry,second:entry}}}
  const text=JSON.stringify({spec:'chara_card_v3',data}).replace('"first":','"12":').replace('"second":','"2":')
  const decoded=decodeCard(attachCard(await png(),'chara',text))
  expect(decoded.warnings).toContain('v3-chara')
  expect(decoded.fields.lorebook?.entries).toMatchObject([{id:12,extensions:{position:4,role:2}},{id:2}])
})

test('a failed library write leaves no card, extracted book or newly stored avatar',async()=>{
  const dir=root(),repo=new MemoryRepository(),assets=desktopAssets(dir)
  const library=new CharacterLibraryService(repo,id=>assets.has(id),Date.now,()=>{throw Error('synthetic failure')})
  const transfer=new CardTransfer(library,assets,id=>library.usesAsset(id))
  const preview=await transfer.preview('owner',cardPng(await png(),'ccv3',v3Fixture()))
  expect(preview.loreEntries).toBe(1)
  expect(()=>transfer.confirm('owner',{ticket:preview.ticket,mode:'new'})).toThrow('synthetic failure')
  expect(Object.keys(repo.readLibrary().characterRevisions)).toHaveLength(0)
  expect(Object.keys(repo.readLorebooks().lorebooks)).toHaveLength(0)
  expect(readdirSync(join(dir,'character-assets'))).toEqual([])
})

test('long version and creator lines import whole, and a field that does not fit is named with its size',async()=>{
  const files=root(),repo=new MemoryRepository(),assets=desktopAssets(files)
  const library=new CharacterLibraryService(repo,id=>assets.has(id)),transfer=new CardTransfer(library,assets,()=>false)
  const card=(data:object)=>bytes({...v2Fixture(),data:{...v2Fixture().data,...data}})
  for(const length of [79,80,81,100,500]){
    const version='v'.repeat(length),preview=await transfer.preview('owner',card({character_version:version,creator:version}))
    const saved=transfer.confirm('owner',{ticket:preview.ticket,mode:'new'}) as {id:string}
    expect(library.editor(saved.id).revision.fields).toMatchObject({characterVersion:version,creator:version})
  }
  const problem=async(data:object)=>{
    const reply=errorReply(await transfer.preview('owner',card(data)).then(()=>undefined,(error:unknown)=>error))
    expect(reply.body.code).toBe('card-field')
    return (reply.body as {field?:unknown}).field
  }
  expect(await problem({character_version:'v'.repeat(501)})).toEqual({name:'characterVersion',length:501,limit:500})
  expect(await problem({name:'n'.repeat(101)})).toEqual({name:'name',length:101,limit:100})
  expect(await problem({tags:['ok','t'.repeat(60)]})).toEqual({name:'tags',length:60,limit:48})
  expect(await problem({alternate_greetings:Array.from({length:129},()=>'Hi')})).toEqual({name:'alternateGreetings',length:129,limit:128})
  // The reply never carries the text itself.
  expect(JSON.stringify(await problem({description:'secret'.repeat(30_000)}))).toBe('{"name":"description","length":180000,"limit":131072}')
})
