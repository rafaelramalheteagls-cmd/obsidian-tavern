import {describe,expect,it} from 'vitest'
import type {View} from '../packages/contracts/src/index.ts'
import {sceneReport,sceneScan} from '../apps/web/src/scene-report.ts'
import {closing,fixtureRecord,fullNexus,loomContract,minds,ompBlock,opening,prose} from './fixtures/omp.ts'

const prefs={ompRendering:true,ompRaw:false,ompHidden:[]}
const report=[opening,prose,fullNexus,closing].join('\n')
const row=(text:string,omp=loomContract,id='first')=>({id,text,omp,role:'assistant' as const})
function view(...history:View['history']):View{
  return {guard:{branch:'pier',head:history.at(-1)?.id??'root',epoch:1},history,coins:0,alternatives:[]}
}
const world={...loomContract,trackers:['obs-T01'],worldEnd:'off' as const}
const project=(...history:View['history'])=>sceneReport(view(...history),prefs)

describe('accepted scene projection',()=>{
  it('ignores drafts, users, system rows, unaccepted candidates and unbound edits',()=>{
    const current=view({...row(report),role:'user'},{...row(report),role:'system'})
    current.candidate={text:report,profile:'mock',attempt:'test',partial:true,omp:loomContract}
    expect(sceneReport(current,prefs)).toEqual({reason:'empty'})
    expect(project({role:'assistant',id:'edit',text:report})).toEqual({reason:'unbound'})
    expect(project(row(prose))).toEqual({reason:'absent'})
  })
  it('prefers closing and retains the distinct opening with exact spans and revision',()=>{
    const result=project(row(report)).source!
    expect(result).toMatchObject({branch:'pier',position:1,message:'first',revision:'loom-v1',later:0})
    expect(result.groups.slice(0,2).map(group=>group.placement)).toEqual(['closing','opening'])
    for(const [i,expected] of [closing,opening].entries()){
      const span=result.groups[i]!.panels[0]!.span
      expect(report.slice(span.start,span.end).trim()).toBe(expected)
    }
    expect(JSON.stringify(result)).not.toContain('Quietly alert')
    expect(result.groups.some(group=>group.id==='obs-T02')).toBe(false)
  })
  it('uses the historical contract after a preset change and never fills absent categories',()=>{
    const current=view(row(report),row(opening,{...world,revision:'world-only'},'second'))
    current.presetStatus={name:'Different',strategy:'compatibility',available:false}
    const result=sceneReport(current,prefs).source!
    expect(result.revision).toBe('world-only')
    expect(result.groups.map(group=>group.placement)).toEqual(['opening'])
    expect(sceneReport(current,{...prefs,ompHidden:['obs-T01']}).source).toMatchObject({message:'second',groups:[],hidden:true})
    expect(sceneReport(current,{...prefs,ompRendering:false})).toEqual({disabled:true})
    expect(sceneReport(current,{...prefs,ompRaw:true})).toEqual({disabled:true})
  })
  it.each(['None','Unknown','Inactive'])('retains explicit %s and distinct inventory identities',state=>{
    const extra=fixtureRecord('obs_inventory','Ivo')
    const text=report.replace(fixtureRecord('obs_quest'),ompBlock('obs_quest',[['State',state]]))
      .replace('<obs_inventory>',extra+'\n<obs_inventory>')
    const groups=project(row(text)).source!.groups
    expect(groups.find(group=>group.id==='obs-T06')!.panels[0]!.empty).toBe(state)
    expect(groups.find(group=>group.id==='obs-T05')!.panels.map(panel=>panel.records[0]!.fields[0]!.value)).toEqual(['Ivo','Rowan'])
  })
  it('counts only later accepted replies and explains the latest failure',()=>{
    expect(project(row(report),row(prose),{...row(report),role:'user'},row(opening))).toMatchObject({
      reason:'incomplete',source:{position:1,later:2,message:'first'}})
    expect(project(row(report.replace('Trust: 71','Trust: broken')))).toEqual({reason:'invalid'})
    expect(project(row(report.replace(closing,''),{...loomContract,worldEnd:'adaptive'}))).toEqual({reason:'uncertain'})
    expect(project(row(report.replace('</obs_nexus>',''))).source).toBeUndefined()
  })
  it('requires the closing world even if a non-sequenced parser accepts the opening',()=>{
    expect(project(row(opening,{...world,worldEnd:'required',sequence:false}))).toEqual({reason:'incomplete'})
  })
  it('rejects internal-only and diegetic-only reports and malformed wrappers',()=>{
    const optional={...world,opening:'off' as const,trackers:['obs-T02']}
    expect(project(row(['<obs_nexus>',minds,'</obs_nexus>'].join('\n'),optional))).toEqual({reason:'absent'})
    expect(project(row(fixtureRecord('obs_notice'),{...optional,trackers:[]}))).toEqual({reason:'absent'})
    expect(project(row(report.replace('obs_nexus','obs_other'))).source).toBeUndefined()
  })
  it('recomputes for changed text, contract and branch without retaining a previous value',()=>{
    const first=view(row(opening,world))
    expect(sceneReport(first,prefs).source).toBeDefined()
    const fork={...first,guard:{...first.guard,branch:'fork'},history:[row(opening.replace('Twilight','Dawn'),world)]}
    expect(sceneReport(fork,prefs).source).toMatchObject({branch:'fork'})
    expect(JSON.stringify(sceneReport(fork,prefs))).toContain('Dawn')
    expect(project(row(opening)).source).toBeUndefined()
  })
  it('stops at explicit scan limits and rejects hostile over-limit blocks',()=>{
    expect(project(row(report),...Array(sceneScan.rows).fill(row(prose)))).toMatchObject({limited:true})
    expect(project(row('x'.repeat(sceneScan.units+1)))).toMatchObject({limited:true})
    expect(project(row(report.replace('Twilight','x'.repeat(5000)))).source).toBeUndefined()
  })
})
