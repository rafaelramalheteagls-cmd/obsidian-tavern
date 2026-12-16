// Manual, digest-pinned compatibility evidence. Never print source rows, text or raw errors.
import {reviewOmpPreset} from '../test/fixtures/omp-reference.ts'
import {completeOmp,fullNexus,footerRecords,prose,allInterfaces,opening} from '../test/fixtures/omp.ts'
import {projectPresetRegex} from '../packages/compatibility/src/index.ts'
import {inspectVisual} from '../apps/server/src/regex-profile.ts'
import {runDisplay} from '../apps/server/src/regex-service.ts'

// Overlapping lexical indicators only. Native syntax checks run in the child.
function features(pattern:string){
  const tags=new Set<string>()
  let inside=false
  for(let i=0;i<pattern.length;i++){
    const c=pattern[i]
    if(c==='\\'){
      const escaped=pattern[++i]
      if(!inside&&escaped&&/[1-9]/u.test(escaped))tags.add('numeric')
      if(!inside&&escaped==='k'&&pattern[i+1]==='<')tags.add('namedRef')
    }else if(inside){
      if(c===']')inside=false
    }else if(c==='[')inside=true
    else if(c==='('){
      const next=pattern.slice(i+1,i+4)
      if(next.startsWith('?:'))tags.add('noncapture')
      else if(/^\?[=!]/u.test(next))tags.add('ahead')
      else if(/^\?<[=!]/u.test(next))tags.add('behind')
      else if(next.startsWith('?<'))tags.add('named')
      else tags.add('capture')
    }else if(c==='{'&&/^\{\d+(?:,\d*)?\}/u.test(pattern.slice(i)))tags.add('counted')
  }
  return tags
}

async function audit(){
  if(process.argv[2]!=='--synthetic-only'||!process.env.TAVERN_ENGINE_REFERENCE)throw Error()
  const {preset,actual}=reviewOmpPreset()
  if(!actual)throw Error()
  const {definitions}=projectPresetRegex(preset)
  const context={placement:2,operation:'display',depth:0} as const
  const profile='synthetic-display-v2' as const
  const counts:Record<string,number>={}
  for(const d of definitions){
    const tags=features(d.pattern)
    if(!d.flags?.includes('u'))tags.add('withoutU')
    if(d.pattern.length>512)tags.add('longPattern')
    if(d.source.replaceString.length>2048)tags.add('longReplacement')
    if(/\$\d/u.test(d.source.replaceString))tags.add('numberedReplacement')
    if(d.source.replaceString.includes('$<'))tags.add('namedReplacement')
    for(const tag of tags)counts[tag]=(counts[tag]??0)+1
  }
  const candidates=(expanded:boolean)=>definitions.filter(d=>typeof inspectVisual(d,context,expanded)==='object').length
  const before=candidates(false),after=candidates(true)
  if(definitions.length!==125||before!==1||after!==120)throw Error()
  console.log({before,after,counts})
  for(const [label,input,expected] of [
    ['plain','The lamps dimmed.',0],['opening',opening,4],['records',fullNexus,46],
    ['interfaces',allInterfaces,20],['complete',completeOmp,71]
  ] as const){
    const result=await runDisplay({...context,profile,input,definitions})
    const count=(reason:string)=>result.trace.filter(d=>d.reason===reason).length
    const applied=count('applied'),missed=count('no-match')
    const matches=result.trace.reduce((sum,d)=>sum+d.matches,0)
    console.log({label,status:result.status,applied,missed,matches})
    if(result.status!=='ok'||count('disabled')!==5||applied!==expected||missed!==120-expected)throw Error()
    if(label==='plain'&&result.text!==input)throw Error()
    if(label!=='complete')continue
    if(matches!==94||!result.text.includes(prose))throw Error()
    // Verify one exact independent expectation using only our synthetic record boundaries.
    const deletion=definitions.filter(d=>d.source.replaceString===''&&result.trace[d.index]?.matches===2)
    if(deletion.length!==1||!input.includes(fullNexus))throw Error()
    const isolated=await runDisplay({...context,profile,input,definitions:deletion})
    const expectedText=input.split(fullNexus).join(footerRecords.join('\n'))
    if(isolated.status!=='ok'||isolated.trace[0]?.matches!==2||isolated.text!==expectedText)throw Error()
    console.log('Exact synthetic wrapper removal passed')
  }
}

audit().catch(()=>{console.error('Pinned synthetic audit failed');process.exitCode=1})
