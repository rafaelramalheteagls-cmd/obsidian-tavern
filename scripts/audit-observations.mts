// The audit in docs/plans/F0_ADMISSION.md of the published numbers of P1.2. It reads stored answers, asks no model and changes no number.
import {readFileSync} from 'node:fs'
import {activeSlots,nameKey,newWorld,recentTransitions,stepWorld,type Observation,type ObservationSource} from '../packages/world-engine/src/index.ts'
import {observationStories,type ObservationStory} from '../test/fixtures/observation-stories.ts'
import {checkRows,holderFits,proven,simpleFits,simpleForm,splitAnswer,standIn} from '../test/observations-reader.ts'
import {scoreNotes,thingOf,trialRequests} from '../test/observation-trial.ts'
const before:ObservationSource={contract:1,id:'before',version:1,authority:'keeper'}
const {answers}=JSON.parse(readFileSync('test/fixtures/observation-answers.json','utf8'))
function run(a:any,{alias,stand}:{alias:boolean;stand:boolean}){
  const story=observationStories.find(s=>s.id===a.story)! as ObservationStory,L=a.language==='en'?0:1,simple=a.way==='simple'
  const passage=story.lines.map((l,i)=>({id:'m'+(i+1),narrator:i%2===1,text:l[L]})),players=new Set([nameKey(story.player)])
  let rows=(simple?splitAnswer(a.text,false,simpleForm):splitAnswer(a.text)).noted
  if(alias)rows=rows.map(r=>{const t=thingOf(story,a.language,r.thing);return t?{...r,thing:story.things[t]!.name[L]}:r})
  const checked=checkRows(simple?rows.map(r=>proven(r,passage,players)):rows,passage,{players,people:story.cast}),world=newWorld()
  const say=(name:string,attribute:string,value:string):Observation=>({source:before,subject:{kind:'item',name},attribute,value,modality:'fact',time:'lasting',span:{start:0,end:0}})
  stepWorld(world,{id:'before',place:0,prose:'',people:story.cast,observations:story.facts.flatMap(({thing})=>[say(story.things[thing]!.name[L],'owner',story.things[thing]!.had),say(story.things[thing]!.name[L],'quantity','1')])},{shared:new Set(),players})
  for(const [i,m] of passage.entries()){
    const here=checked.filter(c=>c.at===i&&c.observation&&(simple?simpleFits:holderFits)(c,activeSlots(world).find(s=>s.attribute==='owner'&&nameKey(s.name)===nameKey(c.row.thing))?.value))
    stepWorld(world,{id:m.id,place:i+1,prose:stand?[m.text,...here.map(c=>standIn(c.observation!))].join('\n'):m.text,people:story.cast,observations:here.map(c=>c.observation!)},{shared:new Set(),players})
  }
  return {rows,log:recentTransitions(world).filter(t=>t.place>0).map(t=>`${t.result}${t.why?'('+t.why+')':''} ${t.name}->${t.to}`),story,L}
}
for(const a of answers){
  const s=scoreNotes(observationStories.find(x=>x.id===a.story)!,a.language,a.text,a.way),h=run(a,{alias:true,stand:true}),noAlias=run(a,{alias:false,stand:true}),bare=run(a,{alias:true,stand:false})
  const exact=h.story.events.filter(e=>h.rows.some(r=>thingOf(h.story,a.language,r.thing)===e.thing&&r.operation===e.operation&&r.status==='done'&&nameKey(r.to)===nameKey(e.to)&&(!r.from||nameKey(r.from)===nameKey(e.from)))).length
  console.log(a.way,a.story,a.language,`used ${s.used}/${s.events} exactType ${exact}`,'\n   standIn ',h.log,'\n   noAlias ',noAlias.log,'\n   original',bare.log)
}
// The ceiling with perfect rows, with and without the made-up sentence.
let n=0,up:any={en:[0,0],pt:[0,0]};for(const st of observationStories)for(const language of ['en','pt'] as const){const L=language==='en'?0:1
  const text='EVENTS:\n'+st.events.map(e=>[e.operation==='END'?'GONE':e.operation,st.things[e.thing]!.name[L],e.operation==='END'?e.from:e.to,e.at.at(-1)].join(' | ')).join('\n')
  const c=(stand:boolean)=>run({story:st.id,language,way:'simple',text},{alias:false,stand}).log.filter(l=>l.startsWith('applied')).length;up[language][0]+=c(true);up[language][1]+=c(false);n+=language==='en'?st.events.length:0}
console.log('ceiling of',n,'per language [standIn, original prose]',up)
// Order of the two ways inside a scene and language.
const rq=trialRequests().filter(r=>r.set==='test'),first:Record<string,string[]>={};for(let i=0;i<rq.length;i+=2)(first[rq[i]!.story+' '+rq[i]!.language]??=[]).push(rq[i]!.way);console.log('first way per run',JSON.stringify(first))
// Same type for the judge?
const mill=observationStories[0]!;for(const op of ['GIVE','LEND','RETURN'])console.log('judge takes',op,'for the loan:',scoreNotes(mill,'en',`SUMMARY:\nx\n\nFACTS:\nKEEP | F1\n\nEVENTS:\n${op} | almanac | Ada | 6`).used)
