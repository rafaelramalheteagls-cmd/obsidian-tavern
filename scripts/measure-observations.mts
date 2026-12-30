// What the app could check in structured observations, and which form survives. See docs/plans/P1_2_STRUCTURED_OBSERVATIONS.md.
// Usage: node --import tsx scripts/measure-observations.mts [--holdout] [--forms] [--sources] [--simple]    Sends nothing.
import {createHash} from 'node:crypto'
import {mkdtempSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fallback,type Message} from '../packages/core/src/index.ts'
import {readFactsReply,storyText} from '../packages/memory-engine/src/index.ts'
import {activeSlots,nameKey,newWorld,saidBefore,stepWorld,type Observation,type ObservationSource} from '../packages/world-engine/src/index.ts'
import {playCampaign} from '../test/campaign-run.ts'
import {longCampaigns} from '../test/fixtures/long-campaigns.ts'
import {factCases,factCast} from '../test/fixtures/memory-facts.ts'
import {notedCases,notedCast,notedPlayer,type NotedCase} from '../test/fixtures/memory-observations.ts'
import {changesIn} from '../test/memory-facts-reader.ts'
import {checkRows,holderFits,notedInstruction,proven,simpleFits,simpleForm,simpleInstruction,splitAnswer,standIn} from '../test/observations-reader.ts'

const before:ObservationSource={contract:1,id:'before',version:1,authority:'keeper'},none={shared:new Set<string>(),players:new Set<string>()}
const say=(name:string,attribute:string,value:string):Observation=>({source:before,subject:{kind:'item',name},attribute,value,modality:'fact',time:'lasting',span:{start:0,end:0}})
const range=(hits:number,all:number)=>{if(!all)return '-';const z=1.96,p=hits/all,mid=p+z*z/(2*all),off=z*Math.sqrt(p*(1-p)/all+z*z/(4*all*all)),by=1+z*z/all;return `${Math.round(Math.max(0,(mid-off)/by)*100)} to ${Math.round(Math.min(1,(mid+off)/by)*100)}%`}
const veto=(process.argv.find(arg=>arg.startsWith('--veto='))?.slice(7)??'quote') as 'message'|'quote'|'none'
/** The same rows in the second form, which says less. */
const simple=process.argv.includes('--simple'),shorter=(line:string)=>{const f=line.split('|').map(field=>field.trim()),done=f[4]==='done',number=f.length>7?f[f.length-2]!:'0'
  return [done?f[0]==='END'?'GONE':f[0]==='HAS'?'GIVE':f[0]:'TALK',f[1],f[0]==='END'?f[2]:f[3],number].join(' | ')}
type Case=NotedCase&{people:readonly string[];players:ReadonlySet<string>}
function judge(row:Case){
  const world=newWorld(),thing=row.rows[0]?.split('|')[1]!.trim()??'',passage=row.passage.map((line,at)=>({id:'m'+at,narrator:line.who==='Narrator',text:line.text}))
  if(row.had)stepWorld(world,{id:'before',place:0,prose:'',people:row.people,observations:[say(thing,'owner',row.had),say(thing,'quantity','1')]},none)
  const checked=checkRows(simple?splitAnswer('EVENTS:\n'+row.rows.map(shorter).join('\n'),false,simpleForm).noted.map(one=>proven(one,passage,row.players)):splitAnswer('EVENTS:\n'+row.rows.join('\n')).noted,passage,{...row,veto}),why=checked.map(one=>one.why??'').filter(Boolean)
  for(const [at,{text}] of passage.entries()){
    const holder=()=>activeSlots(world).find(slot=>slot.attribute==='owner'&&nameKey(slot.name)===nameKey(thing))?.value
    const use=checked.filter(one=>one.at===at&&one.observation&&((simple?simpleFits:holderFits)(one,holder())||(why.push('holder'),false)))
    stepWorld(world,{id:'m'+at,place:at+1,prose:[text,...use.map(one=>standIn(one.observation!))].join('\n'),people:row.people,observations:use.map(one=>one.observation!)},{shared:none.shared,players:row.players})
  }
  const slots=activeSlots(world),changed=slots.filter(slot=>slot.since!==undefined&&slot.since>0),[name,after]=row.truth??[]
  const right=!!row.truth&&changed.some(slot=>nameKey(slot.name)===nameKey(name!)&&(slot.over?after==='gone'||after==='dead':nameKey(slot.value!)===nameKey(after!)))
  return {outcome:right?'right':changed.length?'false change':row.truth?'missed':'nothing',why:why.join(','),leak:!!row.secret&&saidBefore(world,99).some(slot=>slot.since!>0&&!slot.untold)}
}
function report(title:string,rows:readonly Case[]){
  console.log('\n== '+title)
  for(const language of ['en','pt'] as const)for(const sort of ['right','seen','unseen'] as const){
    const mine=rows.filter(row=>row.language===language&&row.sort===sort).map(row=>({row,...judge(row)})),of=(outcome:string)=>mine.filter(row=>row.outcome===outcome).length
    if(!mine.length)continue
    console.log(`${language} ${sort}: ${mine.length} cases, right ${of('right')}${sort==='right'?` (${range(of('right'),mine.length)})`:''}, false changes ${of('false change')}, nothing ${of('missed')+of('nothing')}, secrets a prompt could be told ${mine.filter(row=>row.leak).length}`)
    for(const {row,outcome,why,leak} of mine)if(sort==='right'?outcome!=='right':outcome==='false change'||leak)console.log(`   ${outcome}${leak?', secret told':''} (${why||'no check failed'}) [${row.about}] ${(simple?row.rows.map(shorter):row.rows).join(' // ')}`)
  }
}
/** The P1.1 cases, answered by a model that is always right, and by one that takes every sentence for something that happened. */
const sentence=(text:string,name:string)=>text.split(/(?<=[.!?]["”]?)\s+/u).find(part=>nameKey(part).includes(nameKey(name)))??text
const development:Case[]=factCases.flatMap(row=>{
  const line=(operation:string,from:string,to:string)=>[operation,row.name,from,to,'done',row.knows==='*'?'all':row.knows.join(', '),'1',sentence(row.text,row.name)].join(' | ')
  const base={language:row.language,about:row.about,had:row.from,passage:[{who:'Narrator',text:row.text}],people:factCast,players:new Set<string>(),...(row.secret?{secret:true as const}:{})}
  if(row.truth?.kind==='dead')return []
  if(row.truth)return [{...base,sort:'right' as const,rows:[row.truth.kind==='owner'?line(row.about==='loan'?'LEND':row.about==='return'?'RETURN':'GIVE',row.from,row.truth.to):line('END',row.from,row.truth.kind)],truth:[row.name,row.truth.kind==='owner'?row.truth.to:'gone'] as [string,string]}]
  const wrong=changesIn(row.fact,true).filter(change=>change.to)
  return wrong.length?[{...base,sort:'unseen' as const,rows:wrong.map(change=>line('GIVE',row.from,change.to!))}]:[]
})
report('Development: the P1.1 cases',development)
if(process.argv.includes('--holdout'))report('Holdout: the new cases',notedCases.map(row=>({...row,people:notedCast,players:new Set([nameKey(notedPlayer)])})))

type Stored={campaign:string;run:number;key:string;kind:string;text?:string;finish?:string}
const stored=(JSON.parse(readFileSync('test/fixtures/campaign-answers.json','utf8')) as {answers:Stored[]}).answers
if(process.argv.includes('--forms')){
  const passages=stored.filter(row=>row.kind==='passage'&&row.text&&row.finish!=='length'),events=notedCases.filter(row=>row.sort==='right').flatMap(row=>row.rows)
  const known=Array.from({length:60},(_,at)=>({id:'f'+at,kind:'object' as const,title:'matter '+at,text:'Known sentence number '+at+'.',knows:'*' as const,source:'s0'}))
  const read=(text:string,cut=false)=>{let next=0;const reply=readFactsReply(text,{known,all:known,sources:Array.from({length:30},(_,at)=>'s'+at),source:'',cut,id:()=>'n'+next++});return {summary:reply?.summary??'',facts:JSON.stringify(reply?.facts??null),ended:JSON.stringify([...reply?.ended??[]])}}
  const same=(a:ReturnType<typeof read>,b:ReturnType<typeof read>)=>a.summary===b.summary&&a.facts===b.facts&&a.ended===b.ended
  const with_=(text:string,at:number)=>[events[at*2%events.length]!,events[(at*2+7)%events.length]!]
  const variants:Record<string,(text:string,rows:string[])=>string>={
    'after the facts':(text,rows)=>text+'\n\nEVENTS:\n'+rows.join('\n'),'NONE':text=>text+'\n\nEVENTS:\nNONE','missing':text=>text,
    'heading in bold, rows as a list':(text,rows)=>text+'\n\n**EVENTS:**\n'+rows.map(row=>'- '+row).join('\n'),
    'translated heading':(text,rows)=>text+'\n\nEVENTOS:\n'+rows.join('\n'),'broken rows':(text,rows)=>text+'\n\nEVENTS:\n'+rows.map(row=>row.split('|').slice(0,4).join('|')).join('\n')+'\nGIVE | F1 |',
    'before the facts':(text,rows)=>text.replace(/\n(?=\s*[*#]*FACTS)/,'\nEVENTS:\n'+rows.join('\n')+'\n\n'),'cut in the last row':(text,rows)=>(text+'\n\nEVENTS:\n'+rows.join('\n')).slice(0,-9)
  }
  console.log(`\n== A new part beside ${passages.length} stored answers: read as today?`)
  for(const [name,change] of Object.entries(variants)){
    let kept=0,plain=0
    for(const [at,{text}] of passages.entries()){
      const cut=name.startsWith('cut'),answer=change(text!,simple?with_(text!,at).map(shorter):with_(text!,at)),split=simple?splitAnswer(answer,cut,simpleForm):splitAnswer(answer,cut)
      if(same(read(text!),read(split.rest,split.cut)))kept++
      if(same(read(text!),read(answer,cut)))plain++
    }
    console.log(`   ${name}: ${kept} of ${passages.length} the same. Without taking it out first: ${plain}`)
  }
  // The same content as JSON. `ops` are the lines of the facts, so that both forms carry the same.
  const parts=passages.map(({text},at)=>{const cut=/^[ \t#*]*FACTS[ \t*]*:?[ \t*]*$/m.exec(text!)!;return {summary:text!.slice(0,cut.index).replace(/^\s*[#*]*SUMMARY[*]*:\s*/,'').trim(),facts:text!.slice(cut.index+cut[0].length).trim().split('\n').filter(line=>line.includes('|')),events:with_(text!,at)}})
  const fieldNames:Record<string,string[]>={KEEP:['op','fact'],END:['op','fact','message'],CHANGE:['op','fact','title','text','knows','message'],NEW:['op','kind','title','text','knows','message']}
  const object=(line:string)=>{const fields=line.split('|').map(field=>field.trim());return Object.fromEntries((fieldNames[fields[0]!]??fields.map((_,at)=>'f'+at)).flatMap((name,at)=>fields[at]===undefined?[]:[[name,fields[at]!]]))}
  const event=(line:string)=>{const f=line.split('|').map(field=>field.trim());return {operation:f[0],thing:f[1],from:f[2],to:f[3],status:f[4],knows:f[5],evidence:f.slice(6).flatMap((_,at)=>at%2?[]:[{message:Number(f[6+at]),words:f[7+at]}])}}
  const formA=parts.map(({summary,facts,events})=>'SUMMARY:\n'+summary+'\n\nFACTS:\n'+facts.join('\n')+'\n\nEVENTS:\n'+events.join('\n'))
  const formB=parts.map(({summary,facts,events})=>JSON.stringify({summary,facts:facts.map(object),events:events.map(event)}))
  type Read={summary:boolean;facts:number;events:number}
  const linesOf=(text:string,part:{facts:string[]})=>text.split('\n').filter(line=>part.facts.includes(line)).length
  const readA=(text:string,part:typeof parts[number],cut:boolean):Read=>{const split=splitAnswer(text,cut),at=/^[ \t#*]*FACTS/m.exec(split.rest)
    return {summary:split.rest.includes(part.summary),facts:at?linesOf(split.rest.slice(at.index),part):0,events:split.noted.length}}
  const bodyOf=(text:string)=>text.slice(Math.max(0,text.indexOf('{')),Math.max(text.lastIndexOf('}')+1,0)||undefined)
  const sizes=(value:unknown,part:typeof parts[number]):Read=>{const all=value as {summary?:string;facts?:unknown[];events?:unknown[]}
    const whole=new Set(part.facts.map(line=>JSON.stringify(object(line)))),rows=new Set(part.events.map(line=>JSON.stringify(event(line))))
    return {summary:all.summary===part.summary,facts:(all.facts??[]).filter(row=>whole.has(JSON.stringify(row))).length,events:(all.events??[]).filter(row=>rows.has(JSON.stringify(row))).length}}
  const strict=(text:string,part:typeof parts[number]):Read=>{try{return sizes(JSON.parse(bodyOf(text)),part)}catch{return {summary:false,facts:0,events:0}}}
  /** Closes what is open after the last complete value. */
  const mended=(text:string,part:typeof parts[number]):Read=>{
    const from=text.indexOf('{'),body=text.slice(from<0?0:from),stack:string[]=[],stops:[number,string][]=[];let quoted=false
    for(let at=0;at<body.length;at++){const sign=body[at]!
      if(quoted){if(sign==='\\')at++;else if(sign==='"')quoted=false;continue}
      if(sign==='"')quoted=true
      else if(sign==='{'||sign==='[')stack.push(sign==='{'?'}':']')
      else if(sign==='}'||sign===']'){stack.pop();stops.push([at+1,stack.toReversed().join('')])}
      else if(sign===',')stops.push([at,stack.toReversed().join('')])}
    for(const [end,close] of stops.toReversed())try{return sizes(JSON.parse(body.slice(0,end)+close),part)}catch{/* An earlier place. */}
    return {summary:false,facts:0,events:0}}
  const damages:[string,(text:string,json:boolean)=>string,boolean][]=[['whole',text=>text,false],...[95,85,70,50].map(share=>['cut at '+share+'%',(text:string)=>text.slice(0,Math.floor(text.length*share/100)),true] as [string,(text:string)=>string,boolean]),
    ['words before and a code fence',text=>'Here is the memory:\n```\n'+text+'\n```',false],
    ['a quotation mark not escaped',(text,json)=>json?text.replace(/("text":"[^"]*?) (?=[a-z])/,'$1 "well" '):text.replace(/(NEW [^\n]*?) (?=[a-z])/,'$1 "well" '),false],
    ['a line break inside a fact',(text,json)=>json?text.replace(/("text":"[^"]{20}[^" ]*) /,'$1\n'):text.replace(/(NEW \|[^|\n]*\|[^|\n]*\| \S+ \S+) /,'$1\n'),false],
    ['a comma too many',(text,json)=>json?text.replace(/\]\}$/,',]}'):text,false]]
  console.log('\n== Forms. Average share that is still there: summaries, facts, events.')
  for(const [name,damage,cut] of damages){
    const sum=(texts:string[],reader:(text:string,part:typeof parts[number])=>Read,json:boolean)=>{const all=texts.map((text,at)=>({part:parts[at]!,...reader(damage(text,json),parts[at]!)})),share=(part:number,whole:number)=>Math.round(part/whole*100)+'%'
      return [share(all.filter(row=>row.summary).length,all.length),share(all.reduce((n,row)=>n+row.facts,0),parts.reduce((n,row)=>n+row.facts.length,0)),share(all.reduce((n,row)=>n+row.events,0),parts.reduce((n,row)=>n+row.events.length,0))].join(' / ')}
    console.log(`   ${name}: A text ${sum(formA,(text,part)=>readA(text,part,cut),false)} | B JSON ${sum(formB,strict,true)} | B mended ${sum(formB,mended,true)}`)
  }
  const cost=(texts:string[])=>texts.reduce((n,text)=>n+fallback.output(text),0)/texts.length,today=cost(passages.map(row=>row.text!))
  console.log(`\n== Tokens of an answer, estimated: today ${today.toFixed()}, A ${cost(formA).toFixed()}, B ${cost(formB).toFixed()}. Two events: ${cost(parts.map(part=>'\n\nEVENTS:\n'+part.events.join('\n'))).toFixed()}, NONE ${fallback.output('\n\nEVENTS:\nNONE')}. The instruction for A: ${fallback.output(notedInstruction)}, for the second form ${fallback.output(simpleInstruction)}; two of its rows ${fallback.output(events.slice(0,2).map(shorter).join('\n'))}`)
}
if(process.argv.includes('--sources')){
  const flat=(text:string)=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase(),hash=(messages:readonly Message[])=>createHash('sha256').update(JSON.stringify(messages)).digest('hex').slice(0,16)
  const table:Record<string,{facts:number;'tells of it':number;'does not':number}>={}
  await Promise.all(longCampaigns.flatMap(campaign=>[1,2].map(async run=>{
    const trace=await playCampaign(mkdtempSync(join(tmpdir(),'sources-')),campaign,request=>{
      const found=stored.find(row=>row.key===[campaign.id,run,request.line,request.turn,request.kind,hash(request.messages)].join('/'))
      if(!found)throw Error('No stored answer');return {text:found.text??'',finish:found.finish??'length'}},{context:8000,branch:true})
    for(const request of trace.requests)if(request.kind==='passage')for(const fact of request.stored??[]){
      if(request.before.some(old=>old.id===fact.id&&old.text===fact.text))continue
      const matters=Object.values(campaign.about).filter(about=>about.test(flat(fact.title+'. '+fact.text)));if(!matters.length)continue
      const size=[...request.messages.at(-1)!.content.split('<passage>').at(-1)!.matchAll(/^\[(\d+)\] /gm)].length
      const line=request.answer!.text.split('\n').find(line=>line.replace(/\s+/g,' ').includes(fact.text.slice(0,60))),last=line?.split('|').at(-1)?.trim()??'',number=/^\D{0,12}\d+\D?$/.test(last)?Number(/\d+/.exec(last)![0]):undefined
      const kind=line===undefined?'line not found':number===undefined?'no number, so the app took the last message':number>size||number<1?'a number outside the passage, so the last message':number===size?'the last message, written by the model':'another number'
      const row=table[kind]??={facts:0,'tells of it':0,'does not':0};row.facts++
      row[matters.some(about=>about.test(flat(storyText(trace.texts.get(fact.source)??''))))?'tells of it':'does not']++
    }
  })))
  console.log('\n== Which message a fact names, and whether that message has words of its matter');console.table(table)
}
