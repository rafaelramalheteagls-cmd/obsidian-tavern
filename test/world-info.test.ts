import {describe,expect,it,vi} from 'vitest'
import {decodeWorldInfo,projectWorldInfo,type WorldInfoBook,type WorldInfoDialect} from '../packages/compatibility/src/index.ts'

const st='sillytavern-1.19.1'
const v2='card-v2'
const v3='card-v3'
const text=new TextEncoder()
const json=(value:unknown)=>text.encode(JSON.stringify(value))
const standaloneEntry={uid:0,key:['névoa','灯台'],content:'',disable:true,order:0}
const cardEntry={id:0,keys:['névoa','灯台'],content:'',enabled:false,insertion_order:0,extensions:{}}
const standalone=(entry:object=standaloneEntry)=>json({entries:{0:entry}})
const embedded=(entries:object[],extensions:object={})=>json({extensions,entries})
const decode=(bytes:Uint8Array,dialect:WorldInfoDialect=st,id='synthetic-book')=>decodeWorldInfo(bytes,dialect,id)
function exportBook(book:WorldInfoBook,target=book.dialect,acceptLoss=false){
  const result=projectWorldInfo(book,target,acceptLoss)
  if(!result.ok)throw Error(JSON.stringify(result.diagnostics))
  return result
}

describe('World Info structural import',()=>{
  it('keeps standalone order and book-scoped identity with Unicode and disabled zero-valued entries',()=>{
    const raw=text.encode('{"entries":{"12":{"uid":12,"key":[],"content":"十二"},"0":{"uid":0,"key":["névoa","灯台"],"content":"","disable":true,"order":0}}}')
    const book=decode(raw)
    const secondBook=decode(raw,st,'another-artifact')
    expect(book.executionAllowed).toBe(false)
    expect(book.entries.map(entry=>entry.uid)).toEqual([12,0])
    expect(book.entries[0]).not.toHaveProperty('enabled')
    expect(book.entries[0]).not.toHaveProperty('order')
    expect(book.entries[1]).toMatchObject({identity:{bookId:'synthetic-book',entry:{kind:'uid',value:'0'}},
      enabled:false,order:0,content:'',keys:['névoa','灯台']})
    expect(book.entries[1]!.identity).not.toEqual(secondBook.entries[1]!.identity)
    expect(decode(exportBook(book).bytes)).toEqual(book)
  })

  it('normalizes the pinned placement, roles and explicit activation metadata as inert data',()=>{
    const entry={...standaloneEntry,disable:false,position:4,role:2,depth:0,
      keysecondary:[],comment:'',constant:false,selective:true,selectiveLogic:3,
      probability:0,useProbability:false,group:'',groupOverride:false,groupWeight:0,
      caseSensitive:null,matchWholeWords:false,sticky:0,cooldown:null,delay:0,
      excludeRecursion:true,preventRecursion:false,delayUntilRecursion:0,triggers:['normal']}
    const book=decode(standalone(entry))
    expect(book.entries[0]).toMatchObject({enabled:true,position:'at-depth',role:'assistant',secondaryKeys:[],
      shared:{comment:'',constant:false,selective:true},settings:{depth:0,selectiveLogic:3,probability:0,
        useProbability:false,group:'',groupOverride:false,groupWeight:0,caseSensitive:null,matchWholeWords:false,
        sticky:0,cooldown:null,delay:0,excludeRecursion:true,preventRecursion:false,delayUntilRecursion:0,triggers:['normal']}})
    expect(book.diagnostics).toEqual([])
    expect(decode(exportBook(book).bytes)).toEqual(book)
  })

  it('distinguishes V2 and V3 fields and keeps both embedded placement and case declarations',()=>{
    const item={...cardEntry,position:'before_char',case_sensitive:false,constant:false,secondary_keys:[],
      extensions:{position:4,role:1,depth:0,case_sensitive:null,scan_depth:0,cooldown:null,future:{mood:'静'}}}
    const book=decode(embedded([item],{custom:{empty:'',default:null}}),v2)
    expect(book.entries[0]).toMatchObject({enabled:false,cardPosition:'before_char',position:'at-depth',role:'user',
      card:{case_sensitive:false},settings:{caseSensitive:null,depth:0,scanDepth:0,cooldown:null},
      unmappedExtensions:{future:{mood:'静'}}})
    expect(decode(exportBook(book).bytes,v2)).toEqual(book)
    expect(decode(embedded([item]),v3).entries[0]?.useRegex).toBe(false)
    expect(()=>decode(embedded([{...item,id:'luz'}]),v2)).toThrow('/id')
    const bookV3=decode(embedded([{...item,id:'luz',use_regex:false}]),v3)
    expect(bookV3.entries[0]).toMatchObject({uid:'luz',useRegex:false})
    expect(decode(exportBook(bookV3).bytes,v3)).toEqual(bookV3)
    const {id:_,...idless}=item
    const mixed=decode(embedded([idless,item]),v2)
    expect(mixed.entries.map(entry=>entry.identity.entry)).toEqual([{kind:'index',value:0},{kind:'uid',value:'0'}])
    expect(mixed.entries[0]).not.toHaveProperty('uid')
    expect(decode(exportBook(mixed).bytes,v2)).toEqual(mixed)
  })

  it('preserves unsupported fields and enum values without inventing fallback placement or behavior',()=>{
    const raw={...standaloneEntry,position:7,role:40,vectorized:true,automationId:'fixture-run',outletName:'elsewhere',
      selectiveLogic:8,triggers:['future-event'], future:{value:null}}
    const book=decode(standalone(raw))
    expect(book.entries[0]).not.toHaveProperty('position')
    expect(book.entries[0]).not.toHaveProperty('role')
    expect(book.entries[0]!.settings).not.toHaveProperty('selectiveLogic')
    expect(book.entries[0]!.unmapped).toMatchObject({position:7,role:40,selectiveLogic:8,vectorized:true,future:{value:null}})
    expect(book.diagnostics).toContainEqual({path:'/entries/0/position',reason:'unsupported-value'})
    expect(book.diagnostics).toContainEqual({path:'/entries/0/triggers',reason:'unsupported-value'})
    expect(decode(exportBook(book).bytes)).toEqual(book)
  })

  it('leaves URLs, decorators and malformed pattern text inert and scrubs private and script fields',()=>{
    const fetch=vi.spyOn(globalThis,'fetch').mockRejectedValue(Error('unexpected network access'))
    try{
      const needle='ghp_syntheticcredentialmarker'
      const content='@@dont_activate\nhttps://offline.invalid/reference\n../synthetic/file'
      const bytes=embedded([{...cardEntry,use_regex:true,keys:['[','(a+)+$'],content,
        extensions:{script:'synthetic-script',nested:{'api_key':needle,url:'https://offline.invalid/',label:needle},
          automation_id:'fixture-action'}}],{private_notes:'fixture-private'})
      const book=decode(bytes,v3)
      expect(book.executionAllowed).toBe(false)
      expect(book.entries[0]).toMatchObject({useRegex:true,enabled:false,content,keys:['[','(a+)+$']})
      const exported=new TextDecoder().decode(exportBook(book).bytes)
      expect(exported).not.toMatch(/syntheticcredentialmarker|synthetic-script|fixture-private|api_key/)
      expect(exported).toContain('https://offline.invalid/')
      expect(book.diagnostics).toContainEqual({path:'/',reason:'private-data-removed'})
      expect(book.diagnostics).toContainEqual({path:'/',reason:'scripts-removed'})
      expect(book.diagnostics).toContainEqual({path:'/entries/0/use_regex',reason:'unsupported-value'})
      expect(JSON.stringify(book.diagnostics)).not.toMatch(/fixture-action|syntheticcredentialmarker/)
      expect(fetch).not.toHaveBeenCalled()
    }finally{fetch.mockRestore()}
  })

  it.each([
    ['duplicate escaped JSON key','{"entries":{},"entr\\u0069es":{}}','card-json-duplicate'],
    ['duplicate nested key','{"entries":{"0":{"uid":0,"uid":0}}}','card-json-duplicate'],
    ['unsafe object key','{"entries":{},"constructor":{}}','card-json-key'],
    ['ambiguous envelope','{"entries":{},"spec":"chara_card_v2"}','world-info-shape'],
    ['wrong entries type','{"entries":false}','world-info-shape'],
    ['mismatched UID','{"entries":{"0":{"uid":1,"key":[],"content":""}}}','world-info-uid-mismatch'],
    ['missing UID','{"entries":{"0":{"key":[],"content":""}}}','world-info-required'],
    ['scalar keys','{"entries":{"0":{"uid":0,"key":"a","content":""}}}','/key'],
    ['invalid enable bit','{"entries":{"0":{"uid":0,"key":[],"content":"","disable":0}}}','/disable'],
    ['malformed placement','{"entries":{"0":{"uid":0,"key":[],"content":"","position":[]}}}','/position'],
    ['malformed list','{"entries":{"0":{"uid":0,"key":[],"content":"","triggers":[2]}}}','/triggers']
  ])('rejects %s',(_case,raw,reason)=>expect(()=>decode(text.encode(raw))).toThrow(reason))

  it('rejects duplicate typed UIDs, ambiguous shapes, malformed card extensions and malformed declared values',()=>{
    expect(()=>decode(embedded([cardEntry,cardEntry]),v2)).toThrow('world-info-duplicate-uid /entries/1')
    expect(()=>decode(embedded([{...cardEntry,use_regex:false},{...cardEntry,id:'0',use_regex:true}]),v3))
      .toThrow('world-info-duplicate-uid /entries/1')
    expect(()=>decode(standalone(),v2)).toThrow('world-info-shape')
    expect(()=>decode(embedded([{...cardEntry,extensions:[]}]),v2)).toThrow('/extensions')
    expect(()=>decode(embedded([{...cardEntry,extensions:{depth:-1}}]),v2)).toThrow('/extensions/depth')
    expect(()=>decode(embedded([{...cardEntry,use_regex:null}]),v3)).toThrow('/use_regex')
  })

  it('fails closed on hostile size, nesting, entry/list counts, invalid UTF-8 and credential-like identities',()=>{
    expect(()=>decode(new Uint8Array(1024*1024+1))).toThrow('card-json-size')
    expect(()=>decode(text.encode(`{"entries":{},"tooDeep":${'['.repeat(40)}0${']'.repeat(40)}}`))).toThrow('card-json-complexity')
    expect(()=>decode(json({entries:{},wide:Array(24000).fill(null)}))).toThrow('card-json-complexity')
    expect(()=>decode(embedded(Array(1025).fill(cardEntry)),v2)).toThrow('world-info-entry-limit')
    expect(()=>decode(standalone({...standaloneEntry,key:Array(1025).fill('a')}))).toThrow('/key')
    expect(()=>decode(Uint8Array.from([0xc0,0xaf]))).toThrow('card-json')
    const secret='ghp_syntheticcredentialmarker'
    expect(()=>decode(json({entries:{[secret]:{...standaloneEntry,uid:secret}}}))).toThrow('world-info-entry /entries/0')
    expect(()=>decode(embedded([{...cardEntry,id:secret,use_regex:false}]),v3)).toThrow('/id')
  })
})

describe('World Info semantic export',()=>{
  it('reimports edited fields and projects equivalent definitions between standalone and V2',()=>{
    const original=decode(standalone({...standaloneEntry,position:0,role:0,sticky:null,keysecondary:['mar']}))
    original.entries[0]!.content='Farol aceso — 灯台'
    original.entries[0]!.enabled=true
    const converted=exportBook(original,v2)
    expect(converted.diagnostics).toEqual([])
    const card=decode(converted.bytes,v2)
    expect(card.entries[0]).toMatchObject({content:'Farol aceso — 灯台',enabled:true,order:0,role:'system',
      cardPosition:'before_char',settings:{sticky:null},secondaryKeys:['mar']})
    const back=exportBook(card,st)
    expect(decode(back.bytes)).toEqual(original)
  })

  it('requires loss acknowledgment and reports precise source paths without source values',()=>{
    const card=decode(embedded([{...cardEntry,id:'luz',use_regex:true,case_sensitive:false,position:'after_char',
      extensions:{position:4,depth:0,case_sensitive:null,future:'unmapped-sentinel'}}],{mark:'book-sentinel'}),v3)
    const refusal=projectWorldInfo(card,st)
    expect(refusal).toEqual({ok:false,diagnostics:[
      {path:'/extensions',reason:'unmapped-fields'},
      {path:'/entries/0/extensions',reason:'unmapped-fields'},
      {path:'/entries/0/use_regex',reason:'no-target-field'},
      {path:'/entries/0/position',reason:'no-target-field'},
      {path:'/entries/0/case_sensitive',reason:'no-target-field'}
    ]})
    const accepted=exportBook(card,st,true)
    expect(accepted.diagnostics).toEqual(refusal.diagnostics)
    expect(decode(accepted.bytes).entries[0]).toMatchObject({uid:'luz',position:'at-depth',
      settings:{depth:0,caseSensitive:null}})
    expect(projectWorldInfo(card,v2)).toMatchObject({ok:false,diagnostics:expect.arrayContaining([
      {path:'/entries/0/id',reason:'no-target-field'}
    ])})
  })

  it('requires callers to supply missing target fields and validates edited output again',()=>{
    const card=decode(embedded([cardEntry]),v2)
    expect(projectWorldInfo(card,v3,true)).toEqual({ok:false,diagnostics:[
      {path:'/entries/0/use_regex',reason:'required-target-field'}
    ]})
    card.entries[0]!.useRegex=false
    expect(decode(exportBook(card,v3).bytes,v3).entries[0]!.useRegex).toBe(false)
    const {id:_,...idless}=cardEntry
    expect(projectWorldInfo(decode(embedded([idless]),v2),st,true)).toMatchObject({ok:false,diagnostics:[
      {path:'/entries/0/uid',reason:'required-target-field'}
    ]})
    const original=decode(standalone())
    original.entries[0]!.content='x'.repeat(1024*1024)
    expect(()=>projectWorldInfo(original,st)).toThrow('card-json-size')
  })
})

it('preserves explicit null roles and unsupported placements without selecting a role or placement',()=>{
  const dialect='sillytavern-1.19.1'
  const entry={uid:9,key:['a'],content:'fixture',role:null,position:'after_char',unknown:42}
  const book=decodeWorldInfo(new TextEncoder().encode(JSON.stringify({entries:[entry]})),dialect,'book')
  expect(book.entries[0]).toMatchObject({position:'after-character',unmapped:{role:null,unknown:42}})
  expect(book.entries[0]).not.toHaveProperty('role')
  const result=projectWorldInfo(book,dialect)
  expect(result.ok&&JSON.parse(new TextDecoder().decode(result.bytes))).toEqual({entries:{9:{...entry,position:1}}})
  const raw={entries:[{keys:[],content:'inert',enabled:true,insertion_order:0,position:''}]}
  const item=decodeWorldInfo(new TextEncoder().encode(JSON.stringify(raw)),'card-v3','book').entries[0]
  expect(item).toMatchObject({useRegex:false,unmapped:{position:''}})
  expect(item).not.toHaveProperty('cardPosition')
})
