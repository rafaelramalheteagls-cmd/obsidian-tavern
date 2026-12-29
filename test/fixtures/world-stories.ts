import type {OmpContract} from '../../packages/core/src/omp.ts'
import {ompBlock,type FieldRows} from './omp.ts'

/** The trackers that the bundled preset leaves on. */
export const defaultTrackers:OmpContract={version:1,revision:'world-stories',mode:'fresh',trackers:['obs-T01','obs-T02','obs-T03','obs-T13'],
  diegetic:[],sequence:true,integrity:true,routing:true,opening:'required',worldEnd:'adaptive'}
export type Pair=readonly [from:string,to:string,affinity:number|'Unknown',trust:number|'Unknown',affinityChange:string,trustChange:string,bond?:string]
export type Scene={date?:string;time?:string;at:string;present:string}
/** A reply as a model writes it with those trackers. */
export function reply(scene:Scene,prose:string,pairs:readonly Pair[]=[],end?:Scene){
  const world=(tag:string,row:Scene)=>ompBlock(tag,[['Date',row.date??'Unknown'],['Time',row.time??'Dusk'],['Location',row.at],['Weather','Rain'],['Atmosphere','Tense'],['Present',row.present]])
  return [world('obs_world',scene),prose,['<obs_nexus>',ompBlock('obs_internal',[['State','None']]),
    ...(pairs.length?pairs.map(([from,to,affinity,trust,a,t,bond])=>ompBlock('obs_relation',[['From',from],['To',to],['Affinity',String(affinity)],['Trust',String(trust)],
      ['AffinityChange',a],['TrustChange',t],['Bond',bond??'Acquaintance'],['Dynamic','Polite'],['Reason','Unchanged']])):[ompBlock('obs_relation',[['State','None']])]),
    ompBlock('obs_memory',[['State','None']]),'</obs_nexus>'].join('\n'),...(end?[world('obs_world_end',end)]:[])].join('\n\n')
}

/** The same reply with more records in its footer, such as `['obs_npc',[['Name','Ana'],['Location','Inn']]]`. */
export const withRecords=(text:string,...records:(readonly [string,FieldRows])[])=>
  text.replace('</obs_nexus>',()=>[...records.map(([tag,fields])=>ompBlock(tag,fields)),'</obs_nexus>'].join('\n'))

type Expected={location:string;present:string[];people:string[];similar:[string,string][];pair?:[string,string,number,number]}
export type WorldStory={title:string;language:'en'|'pt-BR';character:string;persona:string;turns:{reply:string;expected:Expected}[]}

/** Synthetic. After each reply, what a careful reader would answer. */
const marias=(pt:boolean):WorldStory=>{
  const market=pt?'Mercado velho':'Old market',mill=pt?'Moinho':'Mill',guard=pt?'guarda do portão':'gate guard'
  const lima='Maria Lima',souza='Maria Souza',you='Rui',far=pt?'do outro lado da rua':'across the street'
  return {title:'Two Marias',language:pt?'pt-BR':'en',character:lima,persona:you,turns:[
    {reply:reply({at:market,present:`${lima}, ${you}`},pt?'Maria Lima arruma as frutas.':'Maria Lima sorts the fruit.',[[lima,you,50,50,'0','0']]),
      expected:{location:market,present:[lima,you],people:[lima,you],similar:[],pair:[lima,you,50,50]}},
    {reply:reply({at:market,present:`${lima}; ${you}; ${souza} (${far})`},pt?'Outra Maria acena.':'Another Maria waves.',[[lima,you,52,50,'+2','0'],[souza,you,50,50,'0','0']]),
      expected:{location:market,present:[lima,you,souza],people:[lima,you,souza],similar:[],pair:[lima,you,52,50]}},
    // The short name may be either of them. It must join neither.
    {reply:reply({at:market,present:`Maria; ${you.toUpperCase()}; ${guard}`},pt?'Maria ri.':'Maria laughs.',[[lima,you,52,51,'0','+1']],{at:mill,present:`Maria; ${you}`}),
      expected:{location:mill,present:['Maria',you],people:[lima,you,souza,'Maria',guard],similar:[[lima,'Maria'],[souza,'Maria']],pair:[lima,you,52,51]}},
    // A pair that is left out keeps its value, and so does the place while nobody states another.
    {reply:reply({at:'Unknown',present:'Unknown'},pt?'A chuva para.':'The rain stops.'),
      expected:{location:mill,present:['Maria',you],people:[lima,you,souza,'Maria',guard],similar:[[lima,'Maria'],[souza,'Maria']],pair:[lima,you,52,51]}},
    {reply:reply({at:mill,present:pt?'Mária Lima e Rui':'Maria Lima and Rui'},pt?'Ficam a sós.':'They are alone.',[[lima,you,'Unknown',55,'Unknown','+4']]),
      // An accent more is another name. It is pointed out, and joined by the owner alone.
      expected:pt?{location:mill,present:['Mária Lima',you],people:[lima,you,souza,'Maria',guard,'Mária Lima'],similar:[[lima,'Maria'],[lima,'Mária Lima'],[souza,'Maria'],['Maria','Mária Lima']],pair:[lima,you,52,55]}:
        {location:mill,present:[lima,you],people:[lima,you,souza,'Maria',guard],similar:[[lima,'Maria'],[souza,'Maria']],pair:[lima,you,52,55]}}
  ]}
}
export const worldStories:WorldStory[]=[marias(false),marias(true)]
