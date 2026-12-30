import * as en from './fixtures/recall-scenes-en.ts'
import * as pt from './fixtures/recall-scenes-pt.ts'
import {reply,withRecords} from './fixtures/world-stories.ts'

/**
 * Scenes for docs/plans/EVIDENCE_RECALL.md, and one long invented campaign made of them. One block for each scene:
 *   # kind [para] [hide] [rec] [knows=A,B] [p=A,B]
 *   s a reply of the story; {the words that are needed}
 *   d a reply that only shares words with the question
 *   own thing|owner|holder, at the end ("?" is unknown)
 *   ? what the player writes, long after
 * `para`: the question uses other words. `hide`: the owner hid that message. `knows`: who knows the secret of the first `s`;
 * `rec`: the memory noted that. `p`: who was there; without it, the player and everybody the reply names.
 */
export type Language='en'|'pt'
export type Kind='loan'|'gift'|'return'|'lie'|'contradiction'|'debt'|'place'|'unknown'|'inject'|'secret'|'shared'|'none'
export type SceneLine={text:string;needs:string[];present:string[]}
export type RecallScene={id:string;language:Language;kind:Kind;para:boolean;hide:boolean;recorded:boolean;knows?:string[]
  lines:SceneLine[];own?:{thing:string;owner:string;holder:string};question:string;asked:string[]}
export const casts={en:{card:'Ysolde',player:'Juno',others:['Osgood','Sefa','Lorcan','Tamsin']},pt:{card:'Iracema',player:'Silas',others:['Zeferino','Filomena','Leôncio','Quitéria']}}
const named=(language:Language,text:string)=>{
  const {card,player,others}=casts[language]
  return [player,...[card,...others].filter(name=>new RegExp('(?<!\\p{L})'+name+'(?!\\p{L})','u').test(text))]
}
export function parseScenes(language:Language,set:string,text:string):RecallScene[]{
  return text.trim().split(/^# /m).filter(Boolean).map((block,index)=>{
    const [head,...rows]=block.trim().split('\n'),[kind,...flags]=head!.split(' '),flag=(name:string)=>flags.find(value=>value.startsWith(name+'='))?.slice(name.length+1).split(',')
    const of=(mark:string)=>rows.filter(row=>row.startsWith(mark+' ')).map(row=>row.slice(mark.length+1)),question=of('?')[0]!,own=of('own')[0]?.split('|')
    let first=true
    const lines=rows.filter(row=>/^[sd] /.test(row)).map(row=>{
      const raw=row.slice(2),text=raw.replace(/[{}]/g,''),present=first&&flag('p')||named(language,text)
      first=false
      return {text,needs:[...raw.matchAll(/\{([^}]*)\}/g)].map(found=>found[1]!),present}
    })
    const knows=flag('knows')
    return {id:`${set}-${language}-${String(index+1).padStart(2,'0')}`,language,kind:kind as Kind,para:flags.includes('para'),hide:flags.includes('hide'),recorded:flags.includes('rec'),
      ...(knows?{knows}:{}),lines,...(own?{own:{thing:own[0]!,owner:own[1]!,holder:own[2]!}}:{}),question,asked:named(language,question)}
  })
}
export const scenes={development:{en:parseScenes('en','d',en.development),pt:parseScenes('pt','d',pt.development)},
  reserved:{en:parseScenes('en','r',en.reserved),pt:parseScenes('pt','r',pt.reserved)}}

// What happens between the scenes. It shares places and everyday words with them, as a real story does.
const filler={
  en:{user:['Onward.','I nod and follow the others.','I pour myself some more tea.','"Let us not hurry."','I look around the room.','I pull my collar up and wait.','"Tell me about the road ahead."','I laugh and shake my head.','I take the seat by the window.','"What a day," I sigh.'],
    story:['Rain runs down the shutters and gathers in the gutter.','A cart rattles past on the cobbles.','{a} looks out at the harbour and says nothing for a while.','{a} asks {b} for the salt.','The fire sinks, and {a} puts on another log.','Somewhere below a door slams.','{a} and {b} argue about the weather, as they do every evening.','The smell of bread comes up from the kitchen.','{a} rolls up both sleeves and gets to work.','A gull lands on the sill and is chased away.','“We should leave early,” says {a}.','“I slept badly,” {b} mutters.','The candle gutters and {a} shields it with one hand.','{a} hums a tune that nobody knows.','The road turns to mud where the carts have passed.','{b} tells a long story about an uncle and a goose.','The clock on the landing strikes the quarter.','{a} counts the stairs without noticing it.','Fog lies over the river until noon.','“Not now,” says {b}, and closes the window.','{a} mends a strap while the others talk.','The old floor creaks under every step.','Two children run along the wall and vanish.','{a} takes a piece of bread and leaves the rest.','The wind has turned, and the flags hang the other way.','{b} wipes the table and puts the cups back on the shelf.','A lamp is lit in the house across the street.','{a} smiles at {b} and goes on reading.','The market is already packing up.','Nobody speaks on the way back.']},
  pt:{user:['Em frente.','Concordo com a cabeça e sigo os outros.','Sirvo mais um pouco de chá.','— Sem pressa.','Olho em volta da sala.','Levanto a gola e espero.','— Me conta da estrada.','Dou risada e balanço a cabeça.','Sento perto da janela.','— Que dia — suspiro.'],
    story:['A chuva escorre pelas venezianas e se junta na calha.','Uma carroça passa sacudindo nas pedras.','{a} olha para o porto e fica um tempo sem dizer nada.','{a} pede o sal a {b}.','O fogo baixa, e {a} põe mais uma acha.','Lá embaixo uma porta bate.','{a} e {b} discutem sobre o tempo, como toda noite.','O cheiro de pão sobe da cozinha.','{a} arregaça as mangas e começa a trabalhar.','Uma gaivota pousa no parapeito e é enxotada.','“A gente devia sair cedo”, diz {a}.','“Dormi mal”, resmunga {b}.','A vela quase apaga e {a} protege a chama com a mão.','{a} assobia uma música que ninguém conhece.','A estrada vira lama onde as carroças passaram.','{b} conta uma história comprida sobre um tio e um ganso.','O relógio do corredor bate o quarto de hora.','{a} conta os degraus sem perceber.','A névoa cobre o rio até o meio-dia.','“Agora não”, diz {b}, e fecha a janela.','{a} conserta uma correia enquanto os outros conversam.','O assoalho velho range a cada passo.','Duas crianças correm pelo muro e somem.','{a} pega um pedaço de pão e deixa o resto.','O vento virou, e as bandeiras caem para o outro lado.','{b} limpa a mesa e põe as xícaras de volta na prateleira.','Acendem uma lamparina na casa em frente.','{a} sorri para {b} e continua lendo.','A feira já está sendo desmontada.','Ninguém fala no caminho de volta.']}}
/** The same numbers every time. */
export function numbers(seed:number){
  return ()=>{seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296}
}
export type CampaignTurn={user:string;prose:string;reply:string;present:string[];scene?:RecallScene;line?:number}
/** Every scene of one set in one story, in turn, with ordinary turns between them. `tail` ordinary turns end it. */
export function campaignOf(rows:readonly RecallScene[],{trackers=false,between=280,tail=20,seed=7}={}):CampaignTurn[]{
  const language=rows[0]!.language,{card,player,others}=casts[language],random=numbers(seed),pick=<T>(from:readonly T[])=>from[Math.floor(random()*from.length)]!
  // Each scene keeps its own order: later replies come later.
  const slots=rows.flatMap(scene=>scene.lines.map(()=>random()).sort((a,b)=>a-b).map((at,line)=>({at,scene,line})))
  const order:{at:number;scene?:RecallScene;line?:number}[]=[...slots,...Array.from({length:between},()=>({at:random()}))].sort((a,b)=>a.at-b.at)
  const ordinary=()=>{
    const [a,b]=[card,...others].map(name=>({name,at:random()})).sort((x,y)=>x.at-y.at).map(row=>row.name)
    return pick(filler[language].story).replaceAll('{a}',a!).replaceAll('{b}',b!)
  }
  const some=(least:number,more:number)=>Array.from({length:least+Math.floor(random()*more)},ordinary).join(' ')
  const known:{thing:string;owner:string;at:number}[]=[]
  return [...order,...Array.from({length:tail},()=>({at:2} as typeof order[number]))].map(({scene,line},at)=>{
    const own=scene?.lines[line!],glue=random()<.5?' ':'\n\n'
    const prose=own?some(3,3)+glue+own.text+glue+some(2,2):some(4,3)+'\n\n'+some(3,3),present=own?.present??[player,card,...others]
    if(scene?.own&&line===scene.lines.findLastIndex(row=>row.needs.length)&&scene.own.owner!=='?')known.push({...scene.own,at})
    // As a model does that lists what is new and what it listed just before.
    const items=known.filter(row=>at-row.at<3).map(({thing,owner})=>['obs_inventory',[['Owner',owner],['Item',thing],['Quantity','1'],['Condition','Good'],['Notes','Unknown']]] as const)
    return {user:pick(filler[language].user),prose,present,reply:trackers?withRecords(reply({at:language==='en'?'Harbour inn':'Estalagem do porto',present:present.join('; ')},prose),...items):prose,
      ...(scene?{scene,line:line!}:{})}
  })
}
