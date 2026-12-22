import {describe,it,expect} from 'vitest'
import {characters,chronicles,personas,presets,prepareRows,searchRows,pageSize,queryLimit,type SearchRow} from '../apps/web/src/library-search.ts'
import {campaignTitle} from '../apps/web/src/campaign-title.ts'

const campaign:SearchRow={id:'pier',kind:'campaign',labels:[],name:'São Tomé',archived:false}
const rows=prepareRows([campaign,{...campaign,id:'quay',name:'Straße العربية',archived:true}])
describe('saved metadata search',()=>{
  it('normalizes accents, spaces and Unicode case while preserving original names',()=>{
    expect(searchRows(rows,'  SAO  \t ToME\u0301 ','all',false,0).results[0]?.item.name).toBe('São Tomé')
    expect(searchRows(rows,'STRASSE العربية','campaign',true,0).total).toBe(1)
    expect(searchRows(rows,'العربية','campaign',false,0).total).toBe(0)
  })
  it('uses literal bounded terms and deterministic pages across reordered catalogs',()=>{
    const input=Array.from({length:506},(_,i)=>({...campaign,id:'shared-prefix-'+i,name:'x'.repeat(queryLimit)}))
    const first=prepareRows(input)
    expect(prepareRows(input.reverse())).toEqual(first)
    expect(searchRows(first,'[.*','all',false,0).total).toBe(0)
    const page=searchRows(first,'x'.repeat(queryLimit)+'suffix','all',false,0)
    expect(page.total).toBe(506)
    expect(page.results).toHaveLength(pageSize)
    expect(new Set(page.results.map(item=>item.short)).size).toBe(pageSize)
    expect(searchRows(first,'','campaign',false,900).results).toHaveLength(506%pageSize)
  })
  it('resolves collection names and tags without adding private fields',()=>{
    const card={id:'iris',name:'Iris',revision:'rev-c',number:2,archived:false,description:'Vale',avatar:null,
      created:1,updated:2,tags:['Água'],privateNotes:'excluded'}
    const data=prepareRows([...characters({collections:[{id:'set',name:'Forest'}],characters:[
      {...card,kind:'world',collections:['set'],cover:null,lastPlayed:null,favorite:false}
    ]}),...personas({defaultId:null,personas:[card]})])
    expect(searchRows(data,'agua vale','all',false,0).total).toBe(2)
    expect(searchRows(data,'forest world','character',false,0).total).toBe(1)
    expect(searchRows(data,'Forest','persona',false,0).total).toBe(0)
    expect(JSON.stringify(data)).not.toContain('excluded')
  })
  it('keeps duplicate presets and exact revision metadata distinct',()=>{
    const data=prepareRows(presets(['a','b'].map(id=>({id,name:'Dawn',revision:'rev-'+id,number:1,archived:false}))))
    expect(searchRows(data,'rev-b','preset',false,0).results[0]?.item.id).toBe('b')
    expect(searchRows(data,'Dawn','all',false,0).total).toBe(2)
  })
  it('inherits campaign archive status, maps exact branches and ignores unrelated session data',()=>{
    const data=chronicles({characters:[],personas:[],campaigns:[{id:'c',archived:true,title:'Port',description:'',
      recent:1,sessionCount:1,cover:null,character:null,defaultCharacterRevision:null,defaultPersonaRevision:null}],
      sessions:[{id:'s',title:'Mira',campaign:'c',configuration:{id:'cfg',number:1,created:1,characterRevision:null,
        personaRevision:null,personaMode:'none',opening:'empty'},configurations:[],provider:'excluded',lastOpened:0,
        branches:[{id:'s',name:'Main'},{id:'f',name:'Branch'}]}]},(_,pt)=>pt)
    expect(searchRows(prepareRows(data),'port mira ramificacao','branch',true,0).results[0]?.item)
      .toMatchObject({id:'f',session:'s',configuration:'cfg',name:'Ramificação'})
    expect(JSON.stringify(data)).not.toContain('excluded')
  })
  it('localizes the built-in unfiled campaign title until the owner renames it',()=>{
    const pt=(_:string,b:string)=>b, en=(a:string)=>a
    expect(campaignTitle('unfiled','Unfiled chronicles',pt)).toBe('Conversas sem campanha')
    expect(campaignTitle('unfiled','Unfiled chronicles',en)).toBe('Chats without a campaign')
    expect(campaignTitle('unfiled','Minhas histórias',pt)).toBe('Minhas histórias')
    expect(campaignTitle('other','Unfiled chronicles',pt)).toBe('Unfiled chronicles')
    const base={archived:false,description:'',recent:1,sessionCount:1,cover:null,character:null,
      defaultCharacterRevision:null,defaultPersonaRevision:null}
    const data=chronicles({characters:[],personas:[],campaigns:[{...base,id:'unfiled',title:'Unfiled chronicles'}],
      sessions:[{id:'s',title:'Mira',campaign:'unfiled',configuration:{id:'cfg',number:1,created:1,characterRevision:null,
        personaRevision:null,personaMode:'none',opening:'empty'},configurations:[],provider:null,lastOpened:0,
        branches:[{id:'s',name:'Main'}]}]},pt)
    expect(data.find(row=>row.kind==='campaign')?.name).toBe('Conversas sem campanha')
    expect(data.find(row=>row.kind==='session')?.labels).toEqual(['Conversas sem campanha'])
  })
})
