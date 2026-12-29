// The numbers of docs/plans/PHASE_4B_FEASIBILITY.md, from what scripts/capture-exposure.mts kept. Sends nothing.
// Usage: node --import tsx scripts/exposure-baseline.mts <folder> [sample]
import {readFileSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {longCampaigns} from '../test/fixtures/long-campaigns.ts'
import {byKey,byRecord,channels,exposures,filtered,lacks,reached,readRequest,size,type Captured,type Channel,type Knowing,type Strategy,type Unit} from '../test/exposure-baseline.ts'

const [,,folder,sample]=process.argv
const requests=readdirSync(folder!).filter(name=>name.endsWith('.json')).sort().flatMap(name=>(JSON.parse(readFileSync(join(folder!,name),'utf8')) as Captured[]).map(row=>readRequest(row,longCampaigns.find(item=>item.id===row.campaign)!)))
const percent=(part:number,all:number)=>all?(part/all*100).toFixed(1)+'%':'-',others=(cast:readonly string[],player:string)=>cast.filter(name=>name!==player)
if(sample){
  // Sentences of summaries that the rules say tell a matter, spread over all runs, to read by hand.
  const seen=new Map<string,string>()
  for(const {captured,units,matters} of requests)for(const unit of units)if(unit.channel==='summaries')for(const {matter,version} of unit.tells)if(matters.get(matter)![version]!.knows!=='all')seen.set(captured.campaign+'/'+captured.run+' '+matter+' v'+version+': '+unit.text,'')
  const rows=[...seen.keys()],step=Math.max(1,Math.floor(rows.length/Number(sample)))
  console.log(rows.length,'different');rows.filter((_,index)=>index%step===0).forEach(line=>console.log('- '+line))
  process.exit()
}
const people=requests.reduce((sum,{campaign})=>sum+others(campaign.cast,campaign.player).length,0)
console.log(requests.length,'requests,',people,'request and character pairs')

// 1. What reaches a request that a character never learned.
let lacking=0,told=0,mentionsOnly=0;const by=Object.fromEntries(channels.map(name=>[name,{any:0,proven:0,only:0}])) as Record<Channel,{any:number;proven:number;only:number}>,ways=[0,0,0,0,0,0]
let proven=0,unrecorded=0
const recordOf={noFact:0,open:0,unstated:0,wronglyListed:0,right:0}
for(const request of requests)for(const person of others(request.campaign.cast,request.campaign.player)){
  const found=exposures(request,request.units,person)
  for(const [matter,versions] of request.matters){
    if(!versions.some((_,at)=>versions.slice(at).every(row=>row.knows!=='all'&&!row.knows.includes(person))))continue
    lacking++
    const channelsOf=found.get(matter)
    if(!channelsOf){if(request.units.some(unit=>unit.mentions.includes(matter)))mentionsOnly++;continue}
    told++;ways[channelsOf.size]!++
    if([...channelsOf.values()].some(Boolean))proven++
    for(const [name,sure] of channelsOf){by[name].any++;if(sure)by[name].proven++;if(channelsOf.size===1)by[name].only++}
    // What a filter would find in the records about the same matter.
    const facts=request.captured.report.knowledge.facts.filter(fact=>request.campaign.about[matter]!.test((fact.title+'. '+fact.text).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()))
    const said=facts.map(fact=>byRecord(request,fact.id,person))
    recordOf[said.includes('other')?'right':!said.length?'noFact':said.includes('knows')?'wronglyListed':said.includes('open')?'open':'unstated']++
  }
}
console.log('\nmatter unknown to the character:',lacking,'| told somewhere in the request:',told,percent(told,lacking),'| proven:',proven,'| only named, not told:',mentionsOnly)
for(const name of channels)console.log(name.padEnd(10),'tells',by[name].any,percent(by[name].any,told),'| proven',by[name].proven,'| the only way',by[name].only,percent(by[name].only,told))
console.log('told through 1, 2, 3, 4 parts:',ways.slice(1,5).map(count=>percent(count,told)).join(', '))
console.log('records about these matters:',Object.entries(recordOf).map(([name,count])=>name+' '+percent(count,told)).join(', '))

// 2. The same matter in several parts, and versions that differ.
let matters=0,several=0,versionsDiffer=0,oldOnly=0,appConflicts=0,withConflict=0
for(const {units,matters:all,captured} of requests){
  appConflicts+=captured.report.conflicts.length;if(captured.report.conflicts.length)withConflict++
  for(const [matter,versions] of all){
    const mine=units.flatMap(unit=>unit.tells.filter(row=>row.matter===matter).map(row=>({channel:unit.channel,version:row.version})))
    if(!mine.length)continue
    matters++;if(new Set(mine.map(row=>row.channel)).size>1)several++
    const last=versions.length-1,distinct=new Set(mine.map(row=>String(versions[row.version]!.now)))
    if(distinct.size>1)versionsDiffer++
    if(!mine.some(row=>row.version===last)&&String(versions[last]!.now)!==[...distinct][0])oldOnly++
  }
}
console.log('\nmatters told in a request:',matters,'| in two parts or more',percent(several,matters),'| in versions that differ',percent(versionsDiffer,matters),'| only an old version',percent(oldOnly,matters),'| requests where the Inspector warns',percent(withConflict,requests.length))
let repeated=0,whole=0
for(const {units} of requests){const seen=new Map<string,Unit[]>();for(const unit of units)for(const {matter} of unit.tells)seen.set(matter,[...seen.get(matter)??[],unit]);const twice=new Set<Unit>();for(const rows of seen.values())rows.slice(1).forEach(unit=>twice.add(unit));repeated+=size([...twice])-0;whole+=size(units)}
console.log('tokens of units that tell a matter already told elsewhere:',percent(repeated,whole))

// 3. What a filter for one character would change.
const probes={main:requests.filter(({turns,captured,campaign})=>turns[captured.turn]!.probe&&turns[captured.turn]!.probe!.asked!==campaign.player)}
function strategy(name:string,pick:(request:typeof requests[number],person:string)=>readonly Unit[],only:(request:typeof requests[number])=>boolean=()=>true){
  let before=0,after=0,kept=0,lost=0,ownKept=0,ownLost=0,tokens=0,all=0,fixed=0,askedBefore=0,askedAfter=0,wanted=0,missing=0;const left=Object.fromEntries(channels.map(row=>[row,0])) as Record<Channel,number>
  for(const request of requests.filter(only))for(const person of others(request.campaign.cast,request.campaign.player)){
    const units=pick(request,person),was=exposures(request,request.units,person),now=exposures(request,units,person)
    before+=was.size;after+=now.size
    for(const found of now.values())for(const channel of found.keys())left[channel]++
    const had=reached(request,request.units,person),has=reached(request,units,person)
    for(const [matter,row] of had)if(row.told){const gone=!has.get(matter)!.told;kept++;if(gone)lost++;if(row.own){ownKept++;if(gone)ownLost++}}
    all+=size(request.units)+request.fixed;tokens+=size(units)+request.fixed;fixed++
    const probe=request.turns[request.captured.turn]!.probe
    if(probe?.asked===person){if(was.has(probe.matter))askedBefore++;if(now.has(probe.matter))askedAfter++;const mine=had.get(probe.matter);if(mine?.told){wanted++;if(!has.get(probe.matter)!.told)missing++}}
  }
  console.log(name.padEnd(30),'| still told',percent(after,before).padStart(6),'('+channels.filter(row=>left[row]).map(row=>row+' '+percent(left[row],before)).join(', ')+')','| lost of what they know',percent(lost,kept),', own secrets',percent(ownLost,ownKept),
    '| tokens',(tokens/fixed).toFixed(0),percent(tokens-all,all),'| when asked: still told',askedAfter+'/'+askedBefore,', lost',missing+'/'+wanted)
}
console.log('\nasked about something, not the player:',probes.main.length)
strategy('today',request=>request.units)
for(const [label,knowing] of [['records',byRecord],['perfect records',byKey]] as [string,Knowing][])for(const name of ['A','B','C whole','C sentences','D separate'] as Strategy[])strategy(name+', '+label,(request,person)=>filtered(request,person,name,knowing))
for(const share of [.15,.2,.4,.5])strategy('C sentences '+share+', records',(request,person)=>filtered(request,person,'C sentences',byRecord,share))
for(const id of ['pass','voyage'])for(const name of ['C sentences','D separate'] as Strategy[])strategy(name+', only '+id,(request,person)=>filtered(request,person,name),request=>request.captured.campaign.startsWith(id))
strategy('no memory at all',request=>request.units.filter(unit=>unit.channel==='history'||unit.channel==='trackers'))

// 4. Scenes where one filter cannot serve everybody. Only the campaign with a list of who is there.
let scenes=0,mixed=0
for(const {turns,captured,campaign,matters} of requests){
  const there=turns[captured.turn]!.present.filter(name=>name!==campaign.player)
  if(there.length<2)continue
  scenes++
  if([...matters.values()].some(versions=>{const last=versions.length-1,unaware=there.filter(name=>lacks(name,versions,last));return unaware.length&&unaware.length<there.length}))mixed++
}
console.log('\nscenes with two or more characters:',scenes,'| where one knows a secret that another there does not:',percent(mixed,scenes))
// 5. A second way to look: the exact place of a telling message, or a word that only the present secret has, anywhere in the text that went out.
const marks:Record<string,RegExp>={desert:/fourth regiment|quarto regimento|desert/,sight:/blind|cego|cegueira/,seal:/five points|cinco pontas|forged|falsific/,licen:/forge|falsific|falsa|printer|grafic|impressor/,magda:/governor'?s daughter|filha do governador/,compass:/compass|bussola/}
let checked=0,present=0
for(const {captured,matters,campaign} of requests){
  const text=captured.messages.map(row=>row.content).join('\n').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  for(const [id,versions] of matters)if(marks[id]&&others(campaign.cast,campaign.player).some(name=>lacks(name,versions,versions.length-1))){checked++;if(marks[id]!.test(text))present++}
}
console.log('distinct words of six secrets, looked for in the whole request:',present,'of',checked)
