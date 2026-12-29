// How well facts of the memory and the messages they name tell what changed. See docs/plans/P1_1_MEMORY_EVIDENCE.md.
// Usage: node --import tsx scripts/measure-memory-evidence.mts [--holdout] [--stored] [--conflicts]    Sends nothing.
// --few-names repeats the first run, which did not tell the engine everybody in the story.
import {readFileSync,mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {activeSlots,evidenceIn,nameKey,newWorld,saidBefore,stepWorld,type ActiveReply,type Observation,type ObservationSource} from '../packages/world-engine/src/index.ts'
import type {Message} from '../packages/core/src/index.ts'
import {storyText} from '../packages/memory-engine/src/index.ts'
import {factCases,factCast,campaignTruth,conflicts,type FactCase} from '../test/fixtures/memory-facts.ts'
import {longCampaigns} from '../test/fixtures/long-campaigns.ts'
import {playCampaign} from '../test/campaign-run.ts'
import {memoryObservations,memorySource} from '../test/memory-facts-reader.ts'

const none={shared:new Set<string>(),players:new Set<string>()}
/** Stands for whatever the state was known from. */
const before:ObservationSource={contract:1,id:'before',version:1,authority:'keeper'}
const say=(source:ObservationSource,subject:Observation['subject'],attribute:string,value:string):Observation=>({source,subject,attribute,value,modality:'fact',time:'lasting',span:{start:0,end:0}})
const reply=(place:number,prose:string,observations:Observation[],people:string[]):ActiveReply=>({id:'m'+place,place,prose,observations,people})
const holds=(row:FactCase)=>row.truth?.kind==='dead'||/^\p{Lu}/u.test(row.name)?{subject:{kind:'person',name:row.name} as const,attribute:'condition',value:'well'}
  :{subject:{kind:'item',name:row.name} as const,attribute:'owner',value:row.from}
type Outcome='right'|'false change'|'missed'|'in doubt, happened'|'in doubt, did not happen'|'left alone'
/**
 * `reader`: the one under test. `trusting`: the same, but every sentence counts as a fact, so only the engine stops a lie.
 * `perfect`: knows the right answer, so what is missed is missed by the engine's rules for the text.
 */
type Way='reader'|'trusting'|'perfect'
const perfect=(row:FactCase):Observation[]=>{
  const {truth,name}=row
  if(!truth)return []
  const seen=truth.kind==='owner'?say(memorySource,{kind:'item',name},'owner',truth.to):{...truth.kind==='dead'?say(memorySource,{kind:'person',name},'condition','dead'):say(memorySource,{kind:'item',name},'quantity','0'),ends:truth.kind}
  return [{...seen,...(row.secret?{audience:'doubtful' as const}:{})}]
}
function judge(row:FactCase,way:Way='reader'){
  const world=newWorld(),had=holds(row),people=!process.argv.includes('--few-names')?factCast:[...new Set([row.from,...row.truth?.kind==='owner'?[row.truth.to]:[],...row.text.match(/(?<=\p{L}[,"]? )\p{Lu}\p{Ll}{2,}/gu)??[]])]
  stepWorld(world,reply(2,'',[say(before,had.subject,had.attribute,had.value),...had.subject.kind==='item'?[say(before,had.subject,'quantity','1')]:[]],people),none)
  const read=way==='perfect'?perfect(row):memoryObservations({text:row.fact,knows:row.knows},[row.name],way==='trusting');stepWorld(world,reply(4,row.text,read,people),none)
  const slots=activeSlots(world),changed=slots.filter(slot=>slot.since===4),waits=slots.filter(slot=>slot.waits)
  const fits=(slot:{name:string;attribute:string},value:string|undefined)=>nameKey(slot.name)===nameKey(row.name)&&(row.truth?.kind==='owner'?slot.attribute==='owner'&&nameKey(value??'').includes(nameKey(row.truth.to)):
    row.truth?.kind==='dead'?slot.attribute==='condition':row.truth?.kind==='gone'&&slot.attribute==='quantity')
  const outcome:Outcome=changed.some(slot=>!fits(slot,slot.value))?'false change':changed.length?'right':
    waits.length?(row.truth&&waits.some(slot=>fits(slot,slot.waits!.value))?'in doubt, happened':'in doubt, did not happen'):row.truth?'missed':'left alone'
  return {outcome,read:read.map(row=>`${row.modality}: ${row.subject.kind==='item'||row.subject.kind==='person'?row.subject.name:''} ${row.attribute} ${row.value}`),
    why:waits[0]?.waits?.why,leak:row.secret&&saidBefore(world,99).some(slot=>slot.since===4&&!slot.untold)}
}
/** The range in which the true rate lies, 19 times out of 20 (Wilson). */
const range=(hits:number,all:number)=>{if(!all)return '-';const z=1.96,p=hits/all,mid=p+z*z/(2*all),off=z*Math.sqrt(p*(1-p)/all+z*z/(4*all*all)),by=1+z*z/all;return `${Math.round((mid-off)/by*100)} to ${Math.round(Math.min(1,(mid+off)/by)*100)}%`}
function report(title:string,rows:readonly FactCase[]){
  console.log('\n== '+title)
  for(const language of ['en','pt'] as const){
    const mine=rows.filter(row=>row.language===language).map(row=>({row,...judge(row)})),count:Partial<Record<Outcome,number>>={}
    for(const {outcome} of mine)count[outcome]=(count[outcome]??0)+1
    const right=count.right??0,wrong=count['false change']??0,happened=mine.filter(({row})=>row.truth).length
    console.log(language,JSON.stringify(count),`precision ${right}/${right+wrong} (${range(right,right+wrong)}), coverage ${right}/${happened} (${range(right,happened)}), secrets that a prompt could be told ${mine.filter(row=>row.leak).length}`)
    for(const way of ['trusting','perfect'] as const){
      const all=rows.filter(row=>row.language===language).map(row=>({row,...judge(row,way)})),of=(outcome:Outcome)=>all.filter(row=>row.outcome===outcome).length
      console.log(`   ${way==='perfect'?'a perfect reader':'every sentence taken for a fact'}: right ${of('right')}, false changes ${of('false change')}, coverage ${of('right')}/${happened}`,all.filter(row=>row.outcome==='false change').map(({row})=>row.about).join(', '))
    }
    const about=new Map<string,Record<string,number>>()
    for(const {row,outcome} of mine){const all=about.get(row.about)??{};all[outcome]=(all[outcome]??0)+1;about.set(row.about,all)}
    for(const [name,all] of about)console.log('   '+name.padEnd(24)+JSON.stringify(all))
    for(const {row,outcome,read,why} of mine)if(outcome!=='right'&&outcome!=='left alone')console.log(`   ${outcome}${why?' ('+why+')':''} [${row.about}] ${read.join('; ')||'nothing read'} | ${row.fact} | ${row.text}`)
  }
}
report('Development',factCases.filter(row=>row.set==='development'))
if(process.argv.includes('--holdout'))report('Holdout',factCases.filter(row=>row.set==='holdout'))

if(process.argv.includes('--stored')){
  // The memory of the invented campaigns, as a real model wrote it. Each new or changed fact with the message it names.
  type Row={campaign:string;run:number;key:string;text?:string;finish?:string}
  const rows=(JSON.parse(readFileSync('test/fixtures/campaign-answers.json','utf8')) as {answers:Row[]}).answers,hash=(messages:readonly Message[])=>createHash('sha256').update(JSON.stringify(messages)).digest('hex').slice(0,16)
  const total={en:{facts:0,read:0,applied:[] as string[],waits:0,named:{'that message':0,'the other half of the turn':0,'another message':0}},'pt-BR':{facts:0,read:0,applied:[] as string[],waits:0,named:{'that message':0,'the other half of the turn':0,'another message':0}}}
  await Promise.all(longCampaigns.flatMap(campaign=>[1,2].map(async run=>{
    const trace=await playCampaign(mkdtempSync(join(tmpdir(),'evidence-')),campaign,request=>{
      const found=rows.find(row=>row.key===[campaign.id,run,request.line,request.turn,request.kind,hash(request.messages)].join('/'))
      if(!found)throw Error('No stored answer');return {text:found.text??'',finish:found.finish??'length'}},{context:8000,branch:true})
    const sum=total[campaign.language]
    // Does the message that a fact names speak of the same matter at all? By the words that the campaign gives for each matter.
    const flat=(text:string)=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase(),turns=[...campaign.turns,...campaign.branch.turns]
    for(const request of trace.requests)if(request.kind==='passage')for(const fact of request.stored??[]){
      if(request.before.some(old=>old.id===fact.id&&old.text===fact.text))continue
      const matters=Object.values(campaign.about).filter(about=>about.test(flat(fact.title+'. '+fact.text)));if(!matters.length)continue
      const named=storyText(trace.texts.get(fact.source)??''),turn=turns.find(turn=>storyText(turn.reply)===named||turn.user===named),speaks=(text:string)=>matters.some(about=>about.test(flat(text)))
      sum.named[speaks(named)?'that message':turn&&speaks(turn.user+'\n'+turn.reply)?'the other half of the turn':'another message']++
    }
    for(const request of trace.requests)if(request.kind==='passage')for(const fact of new Map([...request.stored??[],...request.reviewed??[]].map(fact=>[fact.id+fact.text,fact])).values()){
      if(request.before.some(old=>old.id===fact.id&&old.text===fact.text))continue
      sum.facts++
      const read=memoryObservations(fact).filter(row=>row.modality==='fact')
      if(!read.length)continue
      sum.read++
      const prose=storyText(trace.texts.get(fact.source)??''),tells=evidenceIn(prose,{players:new Set([nameKey(campaign.player)]),names:()=>campaign.cast.map(nameKey)})
      for(const row of read){
        const name=(row.subject as {name:string}).name,claim=row.attribute==='owner'?{kind:'owner',item:name,to:row.value} as const:{kind:'end',name,how:row.ends!} as const
        const truth=campaignTruth.find(one=>campaign.id.startsWith(one.campaign)&&one.thing.test(name)&&one.to.test(row.value)&&one.then.test(prose))
        if(tells(claim)==='told')sum.applied.push(`${truth?'right':'FALSE'} ${campaign.id}: ${name} ${row.attribute} ${row.value} | ${fact.text}`)
        else{sum.waits++;console.log(`   waits ${truth?'(in the list of truths)':'(not in the list)'} ${campaign.id}: ${name} | ${row.attribute} ${row.value} | ${fact.text.slice(0,110)}`)}
      }
    }
  })))
  for(const [language,{facts,read,applied,waits,named}] of Object.entries(total))console.log(`\n== Stored, ${language}: ${facts} facts, ${read} read as a change, ${waits} waiting, ${applied.length} applied. What the fact is about is told in ${JSON.stringify(named)}\n   `+applied.join('\n   '))
}

if(process.argv.includes('--conflicts')){
  const tracker:ObservationSource={contract:1,id:'tracker',version:1,authority:'keeper'},key={en:'Silver key',pt:'Chave de prata'}
  const ways=['trackers first','facts first','both together','the text decides','the text decides, after the owner'] as const
  console.log('\n== Conflicts. right: sure and true. false: a wrong change. old: a wrong old value that looks sure. doubt: something waits.')
  for(const way of ways)for(const language of ['en','pt'] as const){
    const count={right:0,false:0,old:0,doubt:0},notes:string[]=[]
    for(const row of conflicts){
      const world=newWorld(),people=['Marta','Edric','Lena'],item={kind:'item',name:key[language]} as const,prose=row[language]
      // Only the last rule knows what the owner wrote. For the others it is not there, as today.
      const known=way.endsWith('owner')&&row.owner||'Marta'
      stepWorld(world,reply(2,'',[say(before,item,'owner',known)],people),none)
      const seen=[...row.tracker?[say(tracker,item,'owner',row.tracker)]:[],...row.fact?[say(memorySource,item,'owner',row.fact)]:[]],tells=evidenceIn(prose,{players:none.players,names:()=>people.map(nameKey)})
      const told=seen.filter(one=>tells({kind:'owner',item:item.name,to:one.value})==='told')
      const use=way==='trackers first'?seen.slice(0,1):way==='facts first'?seen.slice(-1):way==='both together'?seen:told.length&&new Set(told.map(one=>one.value)).size===1?told.slice(0,1):seen
      stepWorld(world,reply(4,prose,use,people),none)
      const slot=activeSlots(world).find(slot=>slot.attribute==='owner')!,out=slot.waits||activeSlots(world).length>1?'doubt':slot.value===row.truth?'right':slot.since===4?'false':'old'
      count[out]++;if(out!=='right')notes.push(row.about+': '+out)
    }
    console.log(`${way}, ${language}: ${JSON.stringify(count)}${language==='en'?'\n   '+notes.join('; '):''}`)
  }
}
