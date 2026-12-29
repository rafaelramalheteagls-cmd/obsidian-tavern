import {randomUUID} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {expect,test} from 'vitest'
import type {Access,AutomaticMemoryStatus,MemoryFactSearch,MemoryFactView} from '@tavern/contracts'
import type {ServerResponse} from 'node:http'
import type {RangeFacts,StoryFact} from '@tavern/core'
import {SqliteRepository} from '@tavern/database'
import {changedFacts,factEnds,factsAt,replayed,factsRequest,readFactsReply,readReview,reviewRequest,selectFacts} from '@tavern/memory-engine'
import {Narrative} from './src/index.ts'
import {longChat} from '../../test/fixtures/long-chat.ts'

const fact=(id:string,title:string,text:string,extra:Partial<StoryFact>={}):StoryFact=>({id,kind:'object',title,text,knows:'*',source:'m1',...extra})
const story='Mira hides the copper key in the harbor clock. Ari owes Tomas forty coins. Lia guards the map.'
const read=(list:string,known:StoryFact[]=[],extra:Partial<Parameters<typeof readFactsReply>[1]>={})=>{
  let next=0
  return readFactsReply('SUMMARY:\nMira hid the key.\n\nFACTS:\n'+list,{known,all:known,sources:['m5','m6','m7'],source:story,cut:false,id:()=>'n'+ ++next,...extra})
}

test('an answer gives the summary and what changed in the facts',()=>{
  const known=[fact('a','copper key','Mira has the copper key.'),fact('b','debt to Tomas','Ari owes Tomas forty coins.',{kind:'promise'}),fact('c','old map','Lia guards the map.')]
  const result=read('KEEP | F3\nCHANGE | F1 | copper key | The copper key is in the harbor clock. | Mira and Lia | 2\nEND | F2 | 3\nNEW | secret | hidden door | Mira found a door. | Mira, Lia | 3',known)!
  expect(result.summary).toBe('Mira hid the key.')
  expect(result.facts).toEqual([
    {...known[0]!,text:'The copper key is in the harbor clock.',knows:['Mira','Lia'],source:'m6'},known[2],
    {id:'n1',kind:'secret',title:'hidden door',text:'Mira found a door.',knows:['Mira','Lia'],source:'m7'}])
  expect(changedFacts(known,result.facts!)).toEqual([{end:'b'},{set:result.facts![0]},{set:result.facts![2]}])
  // Without a line a fact stays, and a number that is no message names none of them: the last one stands for all.
  expect(read('NEW | person | lost hand | Ari lost a hand. | all | 99',known)!.facts!.map(row=>[row.id,row.source])).toEqual([['a','m1'],['b','m1'],['c','m1'],['n1','m7']])
  expect(read('CHANGE | F1 | Lia has the copper key. | all | 1',known)!.facts![0]).toMatchObject({id:'a',title:'copper key',text:'Lia has the copper key.'})
})

test('an end keeps the message that the answer names, in a form every release reads as the end it is',()=>{
  const debt:StoryFact={id:'a',kind:'promise',title:'debt to Ada',text:'Mira owes Ada six coins.',knows:'*',source:'m1'},key:StoryFact={id:'b',kind:'object',title:'copper key',text:'Mira has the copper key.',knows:'*',source:'m2'}
  const known=[debt,key],ends=(list:string)=>{const got=read(list,known)!;return changedFacts(known,got.facts!,got.ended)}
  const marked=ends('END | F1 | 2\nKEEP | F2')
  expect(marked).toEqual([{set:{...debt,source:'m6'}},{end:'a'}])
  expect(ends('END | F1 | message 2')).toEqual(marked)
  // The replay of installed apps gives the same list with it and without.
  expect(replayed(known,marked)).toEqual(replayed(known,[{end:'a'}]))
  expect(factEnds(marked)).toEqual(new Map([['a','m6']]))
  // No number, or one that is not in the passage: nothing is made up.
  for(const line of ['END | F1','END | F1 | 9','END | F1 | 0','END | F1 | it was paid'])expect(ends(line)).toEqual([{end:'a'}])
  // A change to another fact, or of the same one without an end after it, is not such a mark.
  expect(factEnds([{set:debt},{end:'b'},{set:key}])).toEqual(new Map())
  // The changes come first when a record is full.
  const many=Array.from({length:150},(_,index)=>({...debt,id:'d'+index})),full=changedFacts(many,[],new Map(many.map(fact=>[fact.id,'m5'])))
  expect(full).toHaveLength(200);expect(full.filter(change=>'end' in change)).toHaveLength(150)
})

test('titles keep two matters apart and one matter together',()=>{
  const known=[fact('a','debt to Sabela','Ari owes Sabela twelve coins.',{kind:'promise'}),fact('b','black wax candle','Lia has the candle.')]
  // A secret about the same person written over the debt, which is then paid: only the debt ends.
  const mixed=read('CHANGE | F1 | secret work of Sabela | Sabela works for Mira. | Ari | 1\nEND | F1 | 2',known)!.facts!
  expect(mixed.map(row=>row.text)).toEqual(['Lia has the candle.','Sabela works for Mira.'])
  const again=read('NEW | secret | black wax candle | The candle is inside the clock. | Mira | 2',known)!.facts!
  expect(again).toHaveLength(2)
  expect(again[1]).toMatchObject({id:'b',text:'The candle is inside the clock.',knows:['Mira']})
  expect(read('NEW | promise | debt to Marta | Ari owes Marta two coins. | all | 2',known)!.facts).toHaveLength(3)
})

test('somebody who tells the past differently does not change who a person is',()=>{
  // Happened in a long story with a real model: a character misremembered, and the memory believed them.
  const known=[fact('a',"Helena's death",'Helena died falling off a pier while measuring it backwards in front of nineteen counting children.',{kind:'person'}),
    fact('b','morte de Caio','Caio morreu no naufrágio do Maré Alta.',{kind:'person'}),fact('c','copper key','Mira has the copper key.')]
  const wrong='Helena died falling off a pier leaning out to draw the water, and Tomas says nobody was counting children, contradicting her memory of nineteen counting children.'
  expect(read("CHANGE | F1 | Helena's death | "+wrong+' | all | 2',known)!.facts).toEqual(known)
  expect(read("NEW | person | Helena's death | "+wrong+' | all | 2',known)!.facts).toEqual(known)
  expect(read('CHANGE | F2 | morte de Caio | Caio não morreu no naufrágio, e Bento afirma que o viu vivo. | all | 2',known)!.facts).toEqual(known)
  const review=(row:string)=>readReview('CHANGE | '+row+' | all | proof: "nobody was counting"',{known,all:known,summary:'Tomas said nobody was counting.',read:['m9'],position:()=>1})
  expect(review('F1 | '+wrong)).toEqual(known)
  // What the story shows still counts, and an object changes hands even in a sentence with a claim.
  expect(read('CHANGE | F2 | morte de Caio | Caio sobreviveu ao naufrágio do Maré Alta e voltou para casa. | all | 2',known)!.facts![1]).toMatchObject({id:'b',source:'m6'})
  expect(read('CHANGE | F3 | copper key | Ari has the copper key and claims that it was a gift. | all | 2',known)!.facts![2]).toMatchObject({id:'c',source:'m6'})
})

test('a person is corrected by what the story shows, also when the sentence names what it corrects',()=>{
  const known=[fact('a','captain Duarte','Captain Duarte drowned with his ship.',{kind:'person'}),fact('b','capitão Duarte','O capitão Duarte se afogou com o navio.',{kind:'person'})]
  const says=(row:number,said:string)=>read('CHANGE | F'+row+' | '+known[row-1]!.title+' | '+said+' | all | 2',known)!.facts![row-1]!.text===said
  for(const said of ['Captain Duarte is alive and sits in the inn, which contradicts the list of the dead.','Captain Duarte survived the wreck, contradicting the earlier reports of his death.',
    'Captain Duarte came home on foot. This contradicts the rumors.','Captain Duarte lives at the mill, contradicting the town records.'])expect(says(1,said),said).toBe(true)
  for(const said of ['O capitão Duarte está vivo e está na estalagem, o que contradiz a lista dos mortos.','O capitão Duarte sobreviveu ao naufrágio, contradizendo as notícias da sua morte.',
    'O capitão Duarte voltou a pé, contrariando os boatos.','O capitão Duarte mora no moinho, o que contradiz o registro da cidade.'])expect(says(2,said),said).toBe(true)
  // Somebody's word, a memory, a guess. Nothing in the story shows it.
  for(const said of ['Rui says Captain Duarte is alive, contradicting the list of the dead.','Captain Duarte is alive according to Rui, which contradicts the reports.',
    'Captain Duarte may be alive, which contradicts the list of the dead.','Captain Duarte is rumored to be alive, contradicting the list.','Rui swears that Captain Duarte lives, contradicting the news.',
    'Captain Duarte never sailed, contradicting her memory of the wreck.','Captain Duarte is alive, contradicting what Ana told.','Captain Duarte died in bed, contradicting the version of Ana.'])expect(says(1,said),said).toBe(false)
  for(const said of ['Rui diz que o capitão Duarte está vivo, contradizendo a lista dos mortos.','Segundo Rui, o capitão Duarte está vivo, o que contradiz as notícias.',
    'O capitão Duarte talvez esteja vivo, contrariando a lista dos mortos.','O capitão Duarte teria sobrevivido, o que contradiz os boatos.','Rui jura que o capitão Duarte vive, contrariando as notícias.',
    'O capitão Duarte nunca navegou, contradizendo a memória de Ana.','O capitão Duarte está vivo, contradizendo o relato de Ana.','Parece que o capitão Duarte está vivo, o que contradiz a lista.'])expect(says(2,said),said).toBe(false)
})
test('another matter written under a copied title does not replace the fact',()=>{
  // Both happened in a long story with a real model.
  const known=[fact('a','Ilha da Ferradura','A Ilha da Ferradura fica a três horas de remo e tem uma vila nova.'),
    fact('b','farol apagou junto com Caio','O farol apagou na mesma semana em que Caio sumiu.',{kind:'secret'}),
    fact('c','caderno vermelho de Helena','Helena desenha as ilhas no caderno vermelho.'),
    fact('d','ilha sem nome','A ilha sem nome não aparece em mapa nenhum e Caio procurou por ela.'),
    fact('e','carta do farol','A carta lacrada só pode ser aberta dentro do farol.'),fact('f','moedas de Bento','Helena deve seis moedas a Bento.',{kind:'promise'})]
  const change=(row:string)=>read('CHANGE | '+row+' | all | 2',known)!.facts!
  const island=change('F1 | Ilha da Ferradura | O Andorinha chegou de remo ao norte da ilha sem nome antes do amanhecer.')
  expect(island.slice(0,6)).toEqual(known)
  expect(island[6]).toMatchObject({id:'n1',title:'O Andorinha chegou de remo ao norte da ilha',text:'O Andorinha chegou de remo ao norte da ilha sem nome antes do amanhecer.'})
  expect(change('F2 | farol apagou junto com Caio | A luz do farol era uma conta de devedores.')).toHaveLength(7)
  // The same matter in other words is still one fact.
  for(const row of ['F3 | caderno vermelho de Helena | Helena arrancou as páginas do caderno e as prendeu na parede do poço.',
    'F1 | Ilha da Ferradura | A Ferradura foi abandonada depois do vento grande.','F6 | moedas de Bento | Helena pagou as moedas, e as contas estão quites.'])
    expect(change(row),row).toHaveLength(6)
  const review=(row:string)=>readReview('CHANGE | '+row+' | all | proof: "o barco chegou de remo"',{known,all:known,summary:'De madrugada o barco chegou de remo à ilha.',read:['m9'],position:()=>1})
  expect(review('F1 | O barco chegou de remo ao norte da ilha sem nome.')).toEqual(known)
  expect(review('F1 | O barco chegou de remo à Ilha da Ferradura.')[0]).toMatchObject({id:'a',source:'m9'})
})

test('a new amount updates the fact whose title has the old one',()=>{
  // All happened in a comparison with a real model.
  const debt=fact('a','dívida de oitocentos florins','A quinta deve oitocentos florins à cooperativa e, sem pagamento até sábado, dia catorze, a colheita vai a leilão.',{kind:'threat'})
  const reward=fact('b','300 crowns reward','The council promised 300 crowns to whoever repairs the bell tower before the Feast of Lanterns, nine days from Day 2.',{kind:'promise'})
  const known=[debt,reward,fact('c','torn page','Tomas has the page.')]
  const change=(row:string)=>read('CHANGE | '+row+' | all | 2',known)!.facts!
  for(const text of ['A quinta deve novecentos florins à cooperativa, com juros, e o leilão da colheita foi antecipado para quinta-feira, dia doze, ao meio-dia.','A quinta deve 900 florins à cooperativa.'])
    expect(change('F1 | '+debt.title+' | '+text)).toEqual([expect.objectContaining({id:'a',title:debt.title,text}),known[1],known[2]])
  const raised='The council raised the reward to 400 crowns, and the tower must stand in five days because the Feast of Lanterns was moved three days sooner.'
  expect(change('F2 | '+reward.title+' | '+raised)).toEqual([debt,expect.objectContaining({id:'b',text:raised}),known[2]])
  expect(readReview('CHANGE | F2 | '+raised+' | all | proof: "raised the reward"',{known,all:known,summary:'The council raised the reward to 400 crowns.',read:['m9'],position:()=>1})[1]).toMatchObject({text:raised,source:'m9'})
  const only=fact('d','debt of 800','Ari owes Tomas 800 coins since the harvest.')
  expect(read('CHANGE | F1 | debt of 800 | Ari now owes Tomas 900 coins. | all | 2',[only])!.facts).toHaveLength(1)
  // Another matter with another amount still leaves the fact alone.
  expect(change('F2 | '+reward.title+' | Marta stole 40 crowns from the smith.')).toHaveLength(4)
  expect(change('F1 | '+debt.title+' | Lucio achou noventa moedas no poço velho.')).toHaveLength(4)
})

test('a new fact without its message number or without who knows it is kept',()=>{
  expect(read('NEW | secret | iron ruins the bell | One touch of iron cracks the silver bell. | Odile, Isolde')!.facts)
    .toEqual([expect.objectContaining({kind:'secret',title:'iron ruins the bell',knows:['Odile','Isolde'],source:'m7'})])
  expect(read('NEW | secret | iron ruins the bell | One touch of iron cracks the silver bell. | 2')!.facts![0]).toMatchObject({knows:['?'],source:'m6'})
  expect(read('NOVO | segredo | ferro racha o sino | O ferro racha o sino de prata. | Odile')!.facts![0]).toMatchObject({kind:'secret',knows:['Odile']})
  // Without a title, who knows it would become the text.
  expect(read('NEW | secret | One touch of iron cracks the silver bell. | Odile, Isolde | 2')!.facts).toEqual([])
  expect(read('NEW | secret | iron ruins the bell | One touch of iron cracks',[],{cut:true})!.facts).toEqual([])
})

test('translated words of the format still count, but a refusal never becomes memory',()=>{
  const options={known:[] as StoryFact[],all:[] as StoryFact[],sources:['m5'],source:story,cut:false,id:()=>'n1'}
  expect(readFactsReply('RESUMO:\nMira escondeu a chave.\n\nFATOS:\nNOVO | objeto | chave de cobre | A chave está no relógio. | todos | 1',options))
    .toEqual({summary:'Mira escondeu a chave.',facts:[{id:'n1',kind:'object',title:'chave de cobre',text:'A chave está no relógio.',knows:'*',source:'m5'}]})
  expect(readFactsReply('**SUMMARY:**\nMira hid the key.\n\n**FACTS:**\n',options)).toEqual({summary:'Mira hid the key.',facts:[]})
  expect(readFactsReply('SUMMARY:\nMira hid the key.',options)).toEqual({summary:'Mira hid the key.',facts:undefined})
  expect(readFactsReply('Summary:\nMira hid the key.\nNEW | object | copper key | Mira has it. | all | 1',options)).toMatchObject({summary:'Mira hid the key.',facts:[{title:'copper key'}]})
  for(const refusal of ['SORRY: I cannot help with that.','I cannot help with that.\n\nFACTS:\nNEW | none','SORRY:\nI cannot.\n\nNOTE:\nPlease | ask | again'])expect(readFactsReply(refusal,options)).toBeUndefined()
})

test('unreadable lines are left out, a cut answer loses its last one, and invented names are marked',()=>{
  const known=[fact('a','copper key','Mira has the copper key.')]
  expect(read('END | F7 | 1\nNEW | animal | grey cat | A cat. | all | 1\nCHANGE | F1\nNEW | object | '+'x'.repeat(90)+' | Long. | all | 1\nsome comment',known)!.facts).toEqual(known)
  expect(read('KEEP | F1\nEND | F1 | 1',known,{cut:true})!.facts).toEqual(known)
  const facts=read('NEW | object | coins | Ari owes Zoltan forty coins. | all | 1\nNEW | object | tower | The tower has 345 steps. | all | 1\nNEW | object | chart | Lia guards the map for Ari. | all | 1')!.facts!
  expect(facts.map(row=>row.unsure)).toEqual([true,true,undefined])
})

test('a number that the story writes in words is not an invented one',()=>{
  // The memory held back a true fact in a long story: "thirty-four" had become "34".
  const unsure=(source:string,text:string)=>!!read('NEW | person | who Helena is | '+text+' | all | 1',[],{source:source+' Helena'})!.facts![0]!.unsure
  for(const [source,text] of [["I'm thirty-four and nineteen children counted.",'Somebody of 34 was seen by 19 children.'],['Two hundred a night, or seven-fifty.','The room costs 200 and the case 750 coins.'],
    ['Twelve thousand eris, then two thousand four hundred each.','The reward is 12,000 eris, or 2,400 each.'],['Trinta e quatro anos, mil e duzentas moedas.','Tem 34 anos e 1.200 moedas.'],
    ['Cento e vinte e cinco passos e seiscentos eris.','São 125 passos e 600 eris.'],['A hundred and one steps.','There are 101 steps.'],['The reward is 12.000.','The reward is 12,000 eris.']] as const)expect(unsure(source,text),source).toBe(false)
  for(const [source,text] of [["I'm thirty-four.",'Somebody of 43 is here.'],['Two, three, forty.','The room costs 230 coins.'],['Twenty. Four.','There are 24 rooms.'],['Two hundred a night.','The room costs 2,000 coins.']] as const)
    expect(unsure(source,text),source).toBe(true)
})

test('a review changes only what it proves',()=>{
  const known=[fact('a','fatal secret','Mira will die.',{kind:'secret',knows:['Mira','Ari']}),fact('b','torn page','Tomas has the page.',{source:'m2'}),fact('c','page','Lia has the page.',{source:'m4'}),fact('d','map','Lia guards the map.')]
  const position=(id:string)=>Number(id.slice(1)),summary='Ari told Lia that Mira will die. They went on.'
  const review=(reply:string)=>readReview(reply,{known,all:known,summary,read:['m9'],position})
  expect(review('CHANGE | F1 | Mira will die, and Lia knows. | Mira, Ari and Lia | proof: "told Lia that Mira will die"\nEND | F2 | F3'))
    .toEqual([{...known[0]!,text:'Mira will die, and Lia knows.',knows:['Mira','Ari','Lia'],source:'m9'},known[2],known[3]])
  for(const reply of ['NONE','NENHUM','END | F4 | the map burned','END | F4 | Lia','END | F3 | F2','END | F4 | F4','END | F9 | They went on'])expect(review(reply),reply).toEqual(known)
})

test('a fact that does not say who knows it is not known by everybody',()=>{
  const secret=fact('a','fatal secret','Mira will die.',{kind:'secret',knows:['Mira']})
  for(const empty of ['','?','not stated','Unknown.','não informado','ninguém']){
    const written=read('NEW | object | copper key | Mira has it. | '+empty+' | 1')!.facts!
    expect(written[0]!.knows,empty).toEqual(['?'])
    expect(factsRequest([],[],written,true).at(-1)!.content).toContain('Mira has it. | not stated')
    // What is left out does not erase a list that was there.
    expect(read('CHANGE | F1 | fatal secret | Mira will die soon. | '+empty+' | 2',[secret])!.facts![0]).toMatchObject({text:'Mira will die soon.',knows:['Mira']})
  }
  expect(read('NEW | object | copper key | Mira has it. | all | 1')!.facts![0]!.knows).toBe('*')
  expect(read('NEW | object | copper key | Mira has it. | '+Array.from({length:21},(_,index)=>'Person '+index).join(', ')+' | 1')!.facts![0]!.knows).toEqual(['?'])
})

test('nobody forgets a fact whose text stays the same',()=>{
  const secret=fact('a','fatal secret','Mira will die.',{kind:'secret',knows:['Mira','Ari']})
  const knows=(who:string,text='Mira will die.',old=secret)=>read('CHANGE | F1 | fatal secret | '+text+' | '+who+' | 2',[old])!.facts![0]!.knows
  expect(knows('Lia')).toEqual(['Mira','Ari','Lia'])
  expect(knows('ari, Lia')).toEqual(['Mira','Ari','Lia'])
  expect(knows('all')).toBe('*')
  // Older records say everybody also where nobody said who knows it.
  expect(knows('Mira',undefined,{...secret,knows:'*'})).toEqual(['Mira'])
  expect(knows('Mira',undefined,{...secret,knows:['?']})).toEqual(['Mira'])
  // Somebody who was away does not know what is new.
  expect(knows('Mira, Lia','Mira will die at dawn.')).toEqual(['Mira','Lia'])
  // A record holds 20 names. The latest list counts when both do not fit.
  const many=Array.from({length:20},(_,index)=>'Person '+index)
  expect(knows('Lia',undefined,{...secret,knows:many})).toEqual(['Lia'])
  const review=readReview('CHANGE | F1 | Mira will die. | Lia | Lia heard that Mira will die',{known:[secret],all:[secret],summary:'Lia heard that Mira will die.',read:['m9'],position:()=>1})
  expect(review[0]).toMatchObject({knows:['Mira','Ari','Lia'],source:'m9'})
})

test('a new detail that fewer people know does not replace the secret they share',()=>{
  const shared=fact('a','hidden door','There is a hidden door in the cellar.',{kind:'secret',knows:['Mira','Ari']})
  const add=(title:string,who:string,kind='secret',old=shared)=>read('NEW | '+kind+' | '+title+' | The hidden door leads to the vault. | '+who+' | 2',[old])!.facts!
  expect(add('hidden door exit','Mira')).toEqual([shared,expect.objectContaining({id:'n1',title:'hidden door exit',knows:['Mira']})])
  expect(add('hidden door exit','Mira','secret',{...shared,knows:'*'})).toHaveLength(2)
  // The same matter written as a new one stays one fact.
  expect(add('hidden door','Mira')).toHaveLength(1)
  expect(add('hidden door exit','Mira, Ari')).toHaveLength(1)
  expect(add('hidden door exit','Mira, Lia')).toHaveLength(1)
  expect(add('hidden door exit','')).toHaveLength(1)
  expect(add('hidden door exit','Mira','object',{...shared,kind:'object'})).toHaveLength(1)
})

test('the request says how to record who knows a fact',()=>{
  const asked=factsRequest([{name:'Mira',text:'<obs_world>\nPresent: Mira; Ari\n</obs_world>\nMira whispers.'}],[],[],true)
  // Where a reply lists who is there, the memory gets that list.
  expect(asked[1]!.content).toContain('Present: Mira; Ari')
  expect(asked[0]!.content).toContain('"Present"')
  expect(asked[0]!.content).toContain('never a group')
})

test('a repeated title does not push the text into who knows it',()=>{
  const key=fact('key','copper key','Mira has the key.',{knows:['Mira']}),moved='Ari threw the copper key into the lake.'
  const changed=(row:string)=>read('CHANGE | F1 | '+row,[key])!.facts![0]
  expect(changed('copper key | '+moved+' | 2')).toMatchObject({title:'copper key',text:moved,knows:['Mira'],source:'m6'})
  expect(changed('copper key | '+moved+' | Ari, Mira')).toMatchObject({text:moved,knows:['Ari','Mira'],source:'m7'})
  expect(changed('Ari has it. | Ari, Mira (who saw it from the old tower, at night) | 2')).toMatchObject({text:'Ari has it.',source:'m6'})
  expect(changed('copper key | copper key | all | 2')).toEqual(key)
  const review=(row:string)=>readReview('CHANGE | F1 | '+row,{known:[key],all:[key],summary:moved,read:['m9'],position:()=>1})[0]
  expect(review('copper key | '+moved+' | threw the copper key')).toMatchObject({text:moved,knows:['Mira'],source:'m9'})
  expect(review('copper key of Ari | '+moved+' | threw the copper key')).toMatchObject({title:'copper key',text:moved,knows:['Mira']})
  expect(review('copper key | '+moved+' | Ari | threw the copper key')).toMatchObject({text:moved,knows:['Ari']})
  expect(review('Ari threw it. | Ari, Mira | threw the copper key')).toMatchObject({text:'Ari threw it.',knows:['Ari','Mira']})
  expect(review('copper key | all | threw the copper key')).toEqual(key)
})

test('a review takes away a name that the newest passage added by mistake, and nobody else',()=>{
  const text='Irene and Celia plan to marry.',plan=(knows:StoryFact['knows'],said=text)=>fact('plan','wedding plan',said,{kind:'secret',knows})
  const review=(now:StoryFact,before:StoryFact[]|undefined,row:string)=>
    readReview('CHANGE | F1 | '+row+' | Rita overheard everything',{known:[now],all:[now],...(before?{before}:{}),summary:'Rita overheard everything.',read:['m9'],position:()=>1})[0]!.knows
  const listed=plan(['Irene','Celia','Rita','Duarte (through Rita)'])
  // New in this passage, or known before it by fewer people.
  expect(review(listed,[],text+' | Irene, Celia, Rita')).toEqual(['Irene','Celia','Rita'])
  expect(review(listed,[plan(['Irene','Celia'])],text+' | Irene, Celia, Rita')).toEqual(['Irene','Celia','Rita'])
  // Whoever knew it before the passage still does, also when the review leaves them out.
  expect(review(listed,[plan(['Irene','Celia'])],text+' | Rita')).toEqual(['Irene','Celia','Rita'])
  expect(review(listed,[listed],text+' | Irene, Celia, Rita')).toEqual(listed.knows)
  expect(review(listed,undefined,text+' | Irene, Celia, Rita')).toEqual(listed.knows)
  expect([...review(listed,[plan('*')],text+' | Irene')].sort()).toEqual([...listed.knows].sort())
  // A line that brings somebody new may just leave out the others.
  expect(review(plan(['Irene','Celia']),[],text+' | Rita')).toEqual(['Irene','Celia','Rita'])
  // Without a readable list nobody goes.
  expect(review(listed,[],text+' | none')).toEqual(listed.knows)
})

test('requests stay within the limits of a message and put related facts first',()=>{
  const facts=Array.from({length:200},(_,index)=>fact('f'+index,'thing number '+index,'Somebody left it there. '.repeat(8)))
  facts[3]=fact('f3','copper key','Mira has the copper key.')
  const known=selectFacts(facts,story,()=>true)
  expect(known[0]!.id).toBe('f3')
  expect(known.at(-1)!.id).toBe('f199')
  expect(known.length).toBeLessThan(40)
  const passage=Array.from({length:80},()=>({name:'Mira',text:'x'.repeat(400)})),earlier=Array.from({length:8},()=>'m'.repeat(4000))
  const short=Array.from({length:600},()=>({name:'Mira',text:'x'.repeat(60)}))
  for(const role of [true,false]){
    for(const lines of [passage,short])for(const memory of [earlier,[]])
      expect(Math.max(...factsRequest(lines,memory,known,role).map(row=>row.content.length))).toBeLessThan(32000)
    expect(Math.max(...reviewRequest(selectFacts(facts,story,()=>true,20000),'s'.repeat(8000),()=>1,role).map(row=>row.content.length))).toBeLessThan(32000)
  }
})

async function setup(output=2048,online=false){
  const root=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'facts-')),chat=await longChat(root,40,false,online),{host,app,branch}=chat
  const profile={...chat.profile,contextLimit:16000,maxOutput:output}
  const headers:Record<string,string>={origin:host.origin,'content-type':'application/json'}
  const api=(route:string,body?:unknown)=>fetch(host.origin+'/api/'+route,{headers,...(body?{method:'POST',body:JSON.stringify(body)}:{})})
  headers.cookie=(await api('pair',{code:host.link.split('=')[1]})).headers.get('set-cookie')!.split(';')[0]!
  headers['x-csrf']=(await (await api('session')).json() as {csrf:string}).csrf
  expect((await api('connections',profile)).status).toBe(200)
  expect((await api('connections/select',profile.id)).status).toBe(200)
  const status=async()=>await (await api('sessions/automatic-memory/'+branch)).json() as AutomaticMemoryStatus
  const toggle=(enabled:boolean)=>api('sessions/automatic-memory',{session:app.view(branch).story,branch,expectedConfiguration:app.view(branch).configuration!.id,enabled})
  const say=async(text='What now?')=>{
    const access=await (await api('access')).json() as Access
    const stream=await (await api('live/direct',{version:access.version,profileId:access.profileId,command:{key:randomUUID(),guard:app.view(branch).guard,mode:'normal',text,configuration:app.view(branch).configuration!.id}})).text()
    expect(stream).toContain('"accepted"')
  }
  const records=()=>Object.values(chat.repo.read().memories).filter((row):row is RangeFacts=>row.version===3)
  const facts=(on=branch)=>{const view=app.view(on);return factsAt(chat.repo.read(),view.story,view.history)}
  return {...chat,root,api,status,toggle,send:say,records,facts}
}

test('a line that calls something a secret does not give it to everybody, and a secret can still come out',()=>{
  const door='hidden door | A hidden door is behind the barrels.',held=fact('a','hidden door','A hidden door is behind the barrels.',{kind:'secret',knows:['Mira','Ari']})
  const knows=(row:string,known:StoryFact[]=[])=>read(row,known,{source:'Mira Ari Lia hidden door barrels'})!.facts!.map(({knows})=>knows)
  for(const row of ['NEW | secret | '+door+' | all | 1','NEW | segredo | '+door+' | todos | 1']){
    expect(knows(row)).toEqual([['?']])
    expect(knows(row,[held])).toEqual([['Mira','Ari']])
    // What the memory or the owner already opened to everybody stays open.
    expect(knows(row,[{...held,knows:'*'}])).toEqual(['*'])
  }
  expect(knows('NEW | object | '+door+' | all | 1')).toEqual(['*'])
  expect(knows('CHANGE | F1 | '+door+' | all | 1',[held])).toEqual(['*'])
  // A later answer can still name who knows it.
  expect(knows('CHANGE | F1 | '+door+' | Mira, Lia | 1',[{...held,knows:['?']}])).toEqual([['Mira','Lia']])
})
test('facts are saved with each summary, reviewed, and follow the branch',async()=>{
  const h=await setup()
  let saved:{first:RangeFacts;history:{id:string}[];facts:StoryFact[]}
  try{
    h.answers.summary=(res,at)=>h.say(res,'SUMMARY:\nPart '+at+'. Mira moved the key.\n\nFACTS:\n'+(at===1?
      'NEW | object | copper key | Mira has the copper key. | all | 1\nNEW | secret | hidden door | Mira found a door. | Mira | 2':'KEEP | F1\nKEEP | F2'))
    h.answers.review=(res,at)=>h.say(res,at===1?'NONE':'CHANGE | F1 | Mira moved the copper key to the clock. | all | Mira moved the key')
    await h.send()
    const {offer}=await h.status()
    expect(h.summaries.length+h.reviews.length).toBe(0)
    await h.toggle(true)
    await expect.poll(async()=>[(await h.status()).covered,(await h.status()).state],{timeout:15000}).toEqual([offer!.messages,'idle'])
    // The offer said how many requests this takes, reviews included.
    expect(h.summaries.length).toBeGreaterThan(1)
    expect(h.summaries.length+h.reviews.length).toBe(offer!.requests)
    expect(h.summaries[1]!.messages[1]!.content).toContain('F1 | object | copper key | Mira has the copper key. | all')
    expect(h.reviews[0]!.messages[1]!.content).toContain('Part 1.')
    expect(h.facts().map(row=>row.text)).toEqual(['Mira moved the copper key to the clock.','Mira found a door.'])
    expect(h.facts()[1]).toMatchObject({knows:['Mira'],source:h.app.view(h.branch).history[1]!.id})
    // The next reply gets them, as notes with their message and who knows them.
    await h.send('More.')
    const sent=JSON.stringify(h.replies.at(-1))
    expect(sent).toContain('[message 2] Mira found a door. (known by: Mira)')
    expect(sent).toMatch(/\[message \d+\] Mira moved the copper key to the clock\.\\n/)
    // Going back before a passage takes its changes back.
    const first=h.records().find(row=>row.changes.length===2)!,history=h.app.view(h.branch).history
    expect(factsAt(h.repo.read(),first.story,history.slice(0,first.sources.length)).map(row=>row.text)).toEqual(['Mira has the copper key.','Mira found a door.'])
    expect(factsAt(h.repo.read(),first.story,history.slice(0,first.sources.length-1))).toEqual([])
    expect(factsAt(h.repo.read(),first.story,history.slice(2))).toHaveLength(1)
    saved={first,history,facts:h.facts()}
  }finally{await h.close()}
  // They survive a restart, never change, and must belong to the messages of their record.
  const {first,history,facts}=saved,again=new SqliteRepository(join(h.root,'stories.sqlite'))
  try{
    expect(factsAt(again.read(),first.story,history)).toEqual(facts)
    expect(()=>again.write(state=>{(state.memories[first.id] as RangeFacts).changes=[]})).toThrow('immutable')
    expect(()=>again.write(state=>{state.memories.bad={...first,id:'bad',sources:first.sources.slice(2)}})).toThrow('invalid-facts')
    expect(()=>again.write(state=>{state.memories.bad={...first,id:'bad',sources:[first.sources[0]!,first.sources[2]!],changes:[]}})).toThrow('invalid-facts')
    again.removeSession(first.story)
    expect(again.read().memories).toEqual({})
  }finally{again.close()}
},40000)

test('a failed review or an unreadable list costs neither the summary nor the facts',async()=>{
  const h=await setup()
  try{
    h.answers.summary=(res,at)=>h.say(res,'SUMMARY:\nPart '+at+'. Mira moved the key.'+(at===1?'\n\nFACTS:\nNEW | object | copper key | Mira has the copper key. | all | 1\nNEW | bond | old friends | Mira and Ari are friends. | all | 2\nNEW | obj':''),at===1?'length':'stop')
    h.answers.review=res=>{res.statusCode=500;res.end()}
    await h.send()
    const {offer}=await h.status()
    await h.toggle(true)
    await expect.poll(async()=>[(await h.status()).covered,(await h.status()).state],{timeout:15000}).toEqual([offer!.messages,'idle'])
    expect(h.reviews).toHaveLength(1)
    expect(h.facts().map(row=>row.title)).toEqual(['copper key','old friends'])
  }finally{await h.close()}
},40000)

test('a saved memory loses only the name that its own passage listed by mistake',async()=>{
  const h=await setup()
  try{
    h.answers.summary=(res,at)=>h.say(res,'SUMMARY:\nPart '+at+'. Mira moved the key.'+(at===1?'\n\nFACTS:\nNEW | object | copper key | Mira has the copper key. | Mira, Lia, Ari | 1\nNEW | bond | old friends | Mira and Ari are friends. | all | 2':''))
    h.answers.review=res=>h.say(res,'CHANGE | F1 | Mira has the copper key. | Mira, Lia | Mira moved the key')
    await h.send()
    const {offer}=await h.status()
    await h.toggle(true)
    await expect.poll(async()=>[(await h.status()).covered,(await h.status()).state],{timeout:15000}).toEqual([offer!.messages,'idle'])
    expect(h.reviews).toHaveLength(1)
    expect(h.facts().find(row=>row.title==='copper key')!.knows).toEqual(['Mira','Lia'])
  }finally{await h.close()}
},40000)

test('a summary that is cut is refused, and a small answer limit leaves the facts out',async()=>{
  const cut=await setup(),small=await setup(1000)
  try{
    cut.answers.summary=res=>cut.say(res,'SUMMARY:\nMira moved the',"length")
    await cut.send();await cut.toggle(true)
    await expect.poll(async()=>(await cut.status()).state).toBe('failed')
    expect(Object.keys(cut.repo.read().memories)).toEqual([])
    await small.send()
    const {offer}=await small.status()
    await small.toggle(true)
    await expect.poll(async()=>[(await small.status()).covered,(await small.status()).state],{timeout:15000}).toEqual([offer!.messages,'idle'])
    expect(small.summaries).toHaveLength(offer!.requests)
    expect(small.summaries[0]!.messages[0]!.content).not.toContain('FACTS')
    expect(small.reviews).toHaveLength(0)
    expect(small.records()).toHaveLength(0)
  }finally{await cut.close();await small.close()}
},40000)

test('a review that arrives after the owner turned memory off changes nothing',async()=>{
  const h=await setup()
  try{
    h.answers.summary=res=>h.say(res,'SUMMARY:\nMira moved the key.\n\nFACTS:\nNEW | object | copper key | Mira has the copper key. | all | 1\nNEW | object | old map | Lia guards the map. | all | 1')
    h.answers.review=()=>{}
    await h.send();await h.toggle(true)
    await expect.poll(()=>h.reviews.length,{timeout:15000}).toBe(1)
    expect(h.records()).toHaveLength(1)
    await h.toggle(false)
    expect((await h.status()).state).toBe('idle')
    const record=h.records()[0]!,app=new Narrative(h.repo,Date.now)
    expect(app.correctFacts(h.branch,record.id,{id:'late',changes:[]})).toBe('stale')
    expect(app.correctFacts(h.branch,'unknown',{id:'late',changes:[]})).toBe('stale')
    expect(h.records()).toHaveLength(1)
  }finally{await h.close()}
},40000)

test('an answer without message numbers is saved as not stated, and requests stay as they were',async()=>{
  const h=await setup()
  try{
    h.answers.summary=(res,at)=>h.say(res,'SUMMARY:\nPart '+at+'.\n\nFACTS:\n'+(at===1?
      'NEW | object | copper key | Mira has the copper key. | all\nNEW | object | old map | Lia guards the map. | all | 1':'KEEP | F1\nKEEP | F2'))
    h.answers.review=res=>h.say(res,'NONE')
    await h.send();await h.toggle(true)
    await expect.poll(async()=>(await h.status()).state,{timeout:15000}).toBe('idle')
    const rows=await (await h.api('sessions/automatic-memory/'+h.branch+'/facts')).json() as MemoryFactView[],last=h.records()[0]!.sources.length
    expect(rows.map(row=>[row.title,row.from,row.message])).toEqual([['copper key',1,last],['old map',undefined,1]])
    await h.send('More.')
    expect(JSON.stringify(h.replies.at(-1))).toContain('[message '+last+'] Mira has the copper key.')
  }finally{await h.close()}
},40000)

test('the owner corrects, pins, ends and restores facts, and the AI only suggests after that',async()=>{
  const h=await setup(),view=async()=>await (await h.api('sessions/automatic-memory/'+h.branch+'/facts')).json() as MemoryFactView[]
  const choose=(row:MemoryFactView,choice:unknown,seen=row.seen)=>h.api('sessions/automatic-memory/fact',{branch:h.branch,fact:row.id,seen,choice})
  const ids=()=>h.app.view(h.branch).history.map(row=>row.id)
  const publish=(from:number,to:number,changes:RangeFacts['changes'])=>
    expect(h.app.summarize(h.branch,{id:'s'+from,sources:ids().slice(from,to),text:'Part.',origin:'model'},{id:'r'+from,changes})).toBe('published')
  const key=(text:string,at:number):StoryFact=>fact('key','copper key',text,{source:ids()[at]!})
  try{
    expect(await view()).toEqual([])
    await h.toggle(true)
    publish(0,4,[{set:key('Mira has the key.',1)},{set:fact('map','old map','Zoltan has the map.',{source:ids()[2]!,unsure:true,knows:['Ari']})}])
    let [first,map]=await view()
    expect(first).toMatchObject({text:'Mira has the key.',knows:'*',message:2,owner:false,pinned:false,ended:false,unsure:false,proposal:null})
    expect(map).toMatchObject({unsure:true,message:3,knows:['Ari']})
    expect((await choose(first!,{title:'copper key',text:'Lia has the key.',knows:['Lia','Mira']})).status).toBe(200)
    expect((await choose(first!,'pin')).status).toBe(200)
    expect((await choose(map!,{title:'old map',text:'Zoltan has the map.',knows:['Ari']})).status).toBe(200)
    ;[first,map]=await view()
    expect(first).toMatchObject({text:'Lia has the key.',knows:['Lia','Mira'],owner:true,pinned:true,proposal:null})
    expect(map).toMatchObject({owner:true,unsure:false})
    // The next summary moves the key: the owner's text stays, and requests get that one.
    publish(4,8,[{set:key('Ari has the key.',6)},{end:'map'}])
    const old=first!
    ;[first,map]=await view()
    expect(first).toMatchObject({text:'Lia has the key.',pinned:true,proposal:{text:'Ari has the key.',knows:'*'}})
    expect(map!.proposal).toBe('ended')
    expect(h.facts().map(row=>row.text)).toEqual(['Lia has the key.','Zoltan has the map.'])
    expect((await choose(first!,'end',old.seen)).ok).toBe(false)
    expect((await choose(first!,{title:'copper key',text:'Lia has the key.',knows:'*'})).status).toBe(200)
    expect((await view())[0]!.proposal).toBeNull()
    expect((await choose(first!,'release')).status).toBe(200)
    expect((await view())[0]).toMatchObject({text:'Ari has the key.',owner:false,pinned:true})
    // Before the second summary, only what the owner said by then holds.
    const state=h.repo.read(),story=h.app.view(h.branch).story,early=factsAt(state,story,h.app.view(h.branch).history.slice(0,4))
    expect(early.map(row=>row.text)).toEqual(['Lia has the key.','Zoltan has the map.'])
    expect((await choose((await view())[0]!,'end')).status).toBe(200)
    expect(h.facts().map(row=>row.id)).toEqual(['map'])
    expect((await view())[0]).toMatchObject({id:'key',ended:true})
    expect((await choose((await view())[0]!,'restore')).status).toBe(200)
    expect(h.facts().map(row=>row.id)).toEqual(['key','map'])
    // Bad input and a memory that is off change nothing.
    const before=Object.keys(h.repo.read().memories).length,row=(await view())[0]!
    for(const choice of ['delete',{title:'',text:'x',knows:'*'},{title:'a',text:'x'.repeat(501),knows:'*'},{title:'a',text:'two\nlines',knows:'*'},{title:'a',text:'x',knows:[]}])
      expect((await choose(row,choice)).ok).toBe(false)
    expect((await choose({...row,id:'unknown'},'end')).ok).toBe(false)
    await h.toggle(false)
    expect((await choose(row,'end')).ok).toBe(false)
    expect(await view()).toHaveLength(2)
    expect(Object.keys(h.repo.read().memories)).toHaveLength(before)
  }finally{await h.close()}
},40000)

/** Facts of an old passage stay in the library, including while its summary is off. */
async function visibilityChat(){
  const h=await setup(2048,true),{app,branch}=h,ids=app.view(branch).history.map(row=>row.id)
  await h.toggle(true)
  const part=(from:number,to:number,changes?:RangeFacts['changes'])=>{
    const id=randomUUID()
    expect(app.summarize(branch,{id,sources:ids.slice(from,to),text:'Part '+from+'.',origin:'model'},
      changes?{id:randomUUID(),changes}:undefined)).toBe('published')
    return id
  }
  const secret=fact('lantern','private lantern','The lantern is aquamarine.',{kind:'secret',knows:['Livia'],source:ids[1]!})
  let first:string=part(0,4,[{set:secret}])
  const toggleFirst=async(use:'auto'|'never')=>{
    const response=await h.api('sessions/automatic-memory/summary',{branch,summary:first,text:'Part 0.',use})
    expect(response.status).toBe(200)
    first=(await response.json() as {id:string}[])[0]!.id
  }
  part(4,8,[{set:fact('map','harbor map','The map is blue.',{source:ids[5]!})},
    {set:fact('key','silver key','Ari has the key.',{source:ids[7]!})}])
  h.answers.summary=res=>h.say(res,'SUMMARY:\nThey talked.\n\nFACTS:\nKEEP | F1\nKEEP | F2')
  return {...h,ids,part,secret,toggleFirst}
}

test.each(['automatic','search'])('an off summary keeps its facts out of %s requests and reviews until restored',async mode=>{
  const h=await visibilityChat()
  try{
    if(mode==='search'){
      h.part(8,40)
      h.part(40,60,[{set:fact('ring','old ring','Ari found a ring.',{source:h.ids[43]!})}])
    }
    await h.toggleFirst('never')
    await h.send()
    if(mode==='search'){
      const look=async()=>await (await h.api('sessions/automatic-memory/'+h.branch+'/search')).json() as MemoryFactSearch
      const {requests}=await look()
      expect((await h.api('sessions/automatic-memory/search',{branch:h.branch,requests})).status).toBe(200)
      await expect.poll(async()=>(await look()).state,{timeout:15000}).toBe('idle')
      expect(JSON.stringify(h.reviews)).toContain('Part 40.')
      expect(h.summaries.length+h.reviews.length).toBeLessThanOrEqual(requests)
    }else await expect.poll(async()=>(await h.status()).state,{timeout:15000}).toBe('idle')
    for(const requests of [h.replies,h.summaries,h.reviews]){
      expect(requests.length).toBeGreaterThan(0)
      for(const body of requests){
        const text=JSON.stringify(body)
        expect(text).toContain('The map is blue.')
        expect(text).not.toMatch(/aquamarine|private lantern|Livia|Part 0\.|Letter 1\./)
      }
    }
    expect(h.facts()).toContainEqual(h.secret)
    await h.toggleFirst('auto')
    await h.send()
    expect(JSON.stringify(h.replies.at(-1))).toContain('The lantern is aquamarine.')
  }finally{await h.close()}
},40000)

test.each(['automatic','search'])('a matter hidden from the AI and written again by the %s work is one fact once shown',async mode=>{
  const h=await visibilityChat()
  try{
    if(mode==='search')h.part(8,60)
    await h.toggleFirst('never')
    h.answers.summary=res=>h.say(res,'SUMMARY:\nThey talked.\n\nFACTS:\nKEEP | F1\nKEEP | F2\nNEW | secret | private lantern | The lantern is broken. | all | 2')
    if(mode==='search'){
      const look=async()=>await (await h.api('sessions/automatic-memory/'+h.branch+'/search')).json() as MemoryFactSearch
      expect((await h.api('sessions/automatic-memory/search',{branch:h.branch,requests:(await look()).requests})).status).toBe(200)
      await expect.poll(async()=>(await look()).state,{timeout:15000}).toBe('idle')
    }else{
      await h.send()
      await expect.poll(async()=>(await h.status()).state,{timeout:15000}).toBe('idle')
    }
    expect(JSON.stringify([...h.replies,...h.summaries,...h.reviews])).not.toContain('aquamarine')
    for(const use of ['never','auto'] as const){
      if(use==='auto')await h.toggleFirst(use)
      await h.send()
      const sent=JSON.stringify(h.replies.at(-1))
      expect(sent).toContain('The lantern is broken.')
      expect(sent).not.toContain('aquamarine')
      expect(h.facts().filter(row=>row.title==='private lantern')).toMatchObject([{id:'lantern',text:'The lantern is broken.'}])
    }
  }finally{await h.close()}
},40000)

test('a branch that divides the shared messages in another way does not hide the facts of the first one',()=>{
  const history=Array.from({length:12},(_,index)=>({id:'m'+index})),record=(id:string,from:number,to:number,created:number)=>({id,version:3 as const,kind:'facts' as const,story:'s',created,
    sources:history.slice(from,to).map(row=>row.id),changes:[{set:fact(id,id+' map','Mira has the map of '+id+'.',{source:'m'+(to-1)})}]})
  const known=(...rows:ReturnType<typeof record>[])=>factsAt({memories:Object.fromEntries(rows.map(row=>[row.id,row]))} as unknown as Parameters<typeof factsAt>[0],'s',history).map(row=>row.id)
  const first=record('first',0,8,1),late=record('late',10,12,2),branch=record('branch',0,4,3)
  expect(known(first,late,branch)).toEqual(['first','late'])
  expect(known(late,branch)).toEqual(['branch','late'])
  // A corrected version of the same messages still wins.
  expect(known(first,record('corrected',0,8,4),late)).toEqual(['corrected','late'])
})

test('a fact that hidden messages changed or ended is as it was before them',async()=>{
  const h=await visibilityChat()
  try{
    const later=h.part(8,12,[{set:{...h.secret,text:'The lantern is broken.',source:h.ids[9]!}},{end:'key'}])
    const hide=async(summary:string,use:'auto'|'never')=>
      ((await (await h.api('sessions/automatic-memory/summary',{branch:h.branch,summary,text:'Part 8.',use})).json()) as {id:string}[])[2]!.id
    const sent=async()=>{await h.send();return JSON.stringify(h.replies.at(-1))}
    const off=await hide(later,'never'),without=await sent()
    expect(without).toContain('The lantern is aquamarine.')
    expect(without).toContain('Ari has the key.')
    expect(without).not.toContain('The lantern is broken.')
    await expect.poll(async()=>(await h.status()).state,{timeout:15000}).toBe('idle')
    expect(JSON.stringify(h.summaries)).toContain('The lantern is aquamarine.')
    expect(JSON.stringify([...h.summaries,...h.reviews])).not.toContain('The lantern is broken.')
    await hide(off,'auto')
    const again=await sent()
    expect(again).toContain('The lantern is broken.')
    expect(again).not.toMatch(/aquamarine|Ari has the key/)
  }finally{await h.close()}
},40000)

test('the text and the decisions of the owner hold while messages are hidden',async()=>{
  const h=await visibilityChat()
  try{
    h.part(8,12,[{set:{...h.secret,text:'The lantern is broken.',source:h.ids[9]!}}])
    const {story,history}=h.app.view(h.branch),hidden=new Set(h.ids.slice(8,12))
    const rows=(off:ReadonlySet<string>=hidden)=>factsAt(h.repo.read(),story,history,off).find(row=>row.id==='lantern')?.text
    const choose=(seen:string,choice:Parameters<typeof h.app.chooseFact>[1]['choice'])=>
      expect(h.app.chooseFact(h.branch,{fact:'lantern',seen,choice})).toBe('published')
    expect(rows()).toBe('The lantern is aquamarine.')
    // Their own text about the hidden version is hidden, and what it corrected does not come back.
    choose(h.ids[9]!,{title:'private lantern',text:'The lantern is lost.',knows:'*'})
    expect(rows()).toBeUndefined()
    expect(rows(new Set())).toBe('The lantern is lost.')
    // Newer messages that are not hidden say what is known now.
    h.part(12,16,[{set:{...h.secret,text:'The lantern is found.',source:h.ids[13]!}}])
    expect(rows()).toBe('The lantern is found.')
    choose(h.ids[13]!,'end')
    expect(rows()).toBeUndefined()
  }finally{await h.close()}
},30000)

test('an old chat search skips the parts of an off chapter, including their later reviews',async()=>{
  const h=await visibilityChat()
  try{
    h.part(8,20)
    h.part(20,30,[{set:fact('ring','old ring','Ari found a ruby.',{source:h.ids[23]!})}])
    h.part(30,40,[{set:fact('note','old note','The note is yellow.',{source:h.ids[33]!})}])
    const chapter=h.part(20,40)
    h.part(40,60)
    expect((await h.api('sessions/automatic-memory/summary',{branch:h.branch,summary:chapter,text:'Part 20.',use:'never'})).status).toBe(200)
    const look=async()=>await (await h.api('sessions/automatic-memory/'+h.branch+'/search')).json() as MemoryFactSearch
    const {requests,messages}=await look()
    expect(messages).toBe(32)
    expect((await h.api('sessions/automatic-memory/search',{branch:h.branch,requests})).status).toBe(200)
    await expect.poll(async()=>(await look()).state,{timeout:15000}).toBe('idle')
    const sent=JSON.stringify([...h.summaries,...h.reviews])
    expect(sent).toContain('Letter 8.')
    expect(sent).toContain('Letter 40.')
    expect(sent).not.toMatch(/ruby|yellow|Part [23]0\.|Letter [23]\d\./)
    expect((await look()).requests).toBe(0)
    expect(h.facts().map(row=>row.id)).toEqual(expect.arrayContaining(['ring','note']))
  }finally{await h.close()}
},30000)

test.each(['summary','review','search'])('hiding a source stops an in-flight %s without publishing a late change',async stage=>{
  const h=await visibilityChat(),held:ServerResponse[]=[]
  try{
    if(stage==='review')h.answers.review=res=>{held.push(res)}
    else h.answers.summary=res=>{held.push(res)}
    if(stage==='search'){
      h.part(8,60)
      const {requests}=await (await h.api('sessions/automatic-memory/'+h.branch+'/search')).json() as MemoryFactSearch
      expect((await h.api('sessions/automatic-memory/search',{branch:h.branch,requests})).status).toBe(200)
    }else await h.send()
    await expect.poll(()=>held.length,{timeout:15000}).toBe(1)
    const before=h.records(),calls=h.summaries.length+h.reviews.length
    const closed=new Promise<void>(resolve=>held[0]!.once('close',resolve))
    await h.toggleFirst('never')
    await closed
    h.say(held[0]!,stage==='review'?'END | F1 | They talked.':'SUMMARY:\nLate.\n\nFACTS:\nEND | F1 | 1')
    expect((await h.status()).state).toBe('idle')
    expect(h.records()).toEqual(before)
    expect(h.summaries.length+h.reviews.length).toBe(calls)
    expect(h.facts()).toContainEqual(h.secret)
  }finally{await h.close()}
},30000)

/** Eighty messages: the first forty were summarized before there were facts, the next twenty with them. */
async function oldChat(online=false){
  const h=await setup(2048,online),ids=h.app.view(h.branch).history.map(row=>row.id)
  await h.toggle(true)
  const part=(from:number,to:number,facts?:Parameters<typeof h.app.summarize>[2])=>
    expect(h.app.summarize(h.branch,{id:'s'+from,sources:ids.slice(from,to),text:'Old part '+from+'.',origin:'model'},facts)).toBe('published')
  part(0,20);part(20,40)
  part(40,60,{id:'f40',changes:[{set:fact('late-key','copper key','Ari has the copper key.',{source:ids[45]!})},{set:fact('door','hidden door','Mira found a door.',{source:ids[50]!,kind:'secret'})}]})
  const look=async()=>await (await h.api('sessions/automatic-memory/'+h.branch+'/search')).json() as MemoryFactSearch
  const search=(requests:number)=>h.api('sessions/automatic-memory/search',{branch:h.branch,requests})
  const sent=()=>h.summaries.length+h.reviews.length
  const list=(rows:string)=>'SUMMARY:\nThey talked.\n\nFACTS:\n'+rows
  return {...h,ids,look,search,sent,list,texts:()=>h.facts().map(row=>row.text).sort()}
}

test('facts of old messages are read only when asked, join the later ones and are checked against them',async()=>{
  const h=await oldChat()
  try{
    const before=await h.look(),summaries=Object.values(h.repo.read().memories).filter(row=>row.version===2)
    expect(before).toMatchObject({state:'idle',available:true,messages:40})
    await h.send()
    expect(h.sent()).toBe(0)
    // The owner decided about the later facts before the older ones are known.
    const view=async()=>await (await h.api('sessions/automatic-memory/'+h.branch+'/facts')).json() as MemoryFactView[]
    const choose=async(id:string,choice:unknown)=>{
      const row=(await view()).find(row=>row.id===id)!
      expect((await h.api('sessions/automatic-memory/fact',{branch:h.branch,fact:id,seen:row.seen,choice})).status).toBe(200)
    }
    await choose('late-key',{title:'copper key',text:'Lia has the copper key.',knows:'*'})
    await choose('door','end')
    h.answers.summary=(res,at)=>h.say(res,h.list(at===1?'NEW | object | copper key | Mira has the copper key. | all | 1\nNEW | object | old map | Zoltan has the old map. | all | 2\nNEW | promise | debt to Marta | Ari owes Marta ten coins. | all | 3':'KEEP | F1\nKEEP | F2\nKEEP | F3'))
    h.answers.review=(res)=>h.say(res,JSON.stringify(h.reviews.at(-1)).includes('Old part 40.')?'END | F2 | Old part 40.':'NONE')
    expect((await h.search(before.requests-1)).ok).toBe(false)
    expect(h.sent()).toBe(0)
    expect((await h.search(before.requests)).status).toBe(200)
    await expect.poll(async()=>(await h.look()).state,{timeout:15000}).toBe('idle')
    expect(await h.look()).toMatchObject({messages:0,requests:0})
    expect(h.sent()).toBeLessThanOrEqual(before.requests)
    expect(h.reviews.some(body=>body.messages[1]!.content.includes('Old part 40.'))).toBe(true)
    // One key, as the owner wrote it; the map ended with what the later summary says; the door stays ended.
    expect(h.texts()).toEqual(['Ari owes Marta ten coins.','Lia has the copper key.'])
    expect((await view()).find(row=>row.id==='late-key')).toMatchObject({owner:true,proposal:null})
    expect((await view()).find(row=>row.id==='door')).toMatchObject({ended:true})
    // Before the later summary the key is where it was then.
    const story=h.app.view(h.branch).story,early=factsAt(h.repo.read(),story,h.app.view(h.branch).history.slice(0,40))
    expect(early.map(row=>[row.id,row.text])).toContainEqual(['late-key','Mira has the copper key.'])
    expect(Object.values(h.repo.read().memories).filter(row=>row.version===2)).toEqual(summaries)
    const spent=h.sent()
    await h.send('More.')
    expect(h.sent()).toBe(spent)
  }finally{await h.close()}
},40000)

test('a search can be stopped and continued, and gives up only the passage nobody could read',async()=>{
  const h=await oldChat(true),held:ServerResponse[]=[]
  try{
    const first=await h.look()
    h.answers.summary=(res,at)=>{if(at===2)held.push(res);else h.say(res,h.list('NEW | object | map '+at+' of the harbor | Zoltan has map number '+at+'. | all | 1'))}
    await h.search(first.requests)
    await expect.poll(()=>held.length,{timeout:15000}).toBe(1)
    expect(await h.look()).toMatchObject({state:'reading'})
    expect((await h.status()).state).toBe('idle')
    const left=new Promise(resolve=>held[0]!.once('close',()=>resolve('left')))
    const stopped=await (await h.api('sessions/automatic-memory/search/stop',{branch:h.branch})).json() as MemoryFactSearch
    expect(await left).toBe('left')
    expect(stopped.state).toBe('idle')
    expect(stopped.messages).toBeGreaterThan(0)
    expect(stopped.messages).toBeLessThan(first.messages)
    expect(h.texts()).toContain('Zoltan has map number 1.')
    const spent=h.sent()
    await h.send()
    expect(h.sent()).toBe(spent)
    // A refusal costs its own passage; the others are still read.
    h.answers.summary=(res,at)=>h.say(res,at===3?'I cannot help with that.':h.list('KEEP | F1'))
    await h.search(stopped.requests)
    await expect.poll(async()=>(await h.look()).state,{timeout:15000}).toBe('failed')
    const refused=await h.look()
    expect(refused.messages).toBeGreaterThan(0)
    expect(h.sent()-spent).toBeLessThanOrEqual(stopped.requests)
    h.answers.summary=res=>h.say(res,h.list('KEEP | F1'))
    await h.search(refused.requests)
    await expect.poll(async()=>(await h.look()).state,{timeout:15000}).toBe('idle')
    expect(await h.look()).toMatchObject({messages:0,requests:0})
  }finally{await h.close()}
},40000)

test('a search reads smaller passages after an answer without text, within the requests the owner agreed to',async()=>{
  const h=await oldChat(true)
  try{
    const first=await h.look(),passage=(at:number)=>h.summaries[at]!.messages[1]!.content.split('<passage>')[1]!.match(/Letter \d+/g)!.length
    h.answers.summary=(res,at)=>passage(at-1)>6?h.say(res,'','length'):h.say(res,h.list('NEW | object | map '+at+' of the harbor | Zoltan has map number '+at+'. | all | 1'))
    await h.search(first.requests)
    await expect.poll(async()=>(await h.look()).state,{timeout:15000}).toBe('failed')
    expect(h.sent()).toBeLessThanOrEqual(first.requests)
    const rest=await h.look()
    expect(rest.messages).toBeGreaterThan(0)
    expect(rest.messages).toBeLessThan(first.messages)
    const spent=h.sent()
    await h.search(rest.requests)
    await expect.poll(async()=>(await h.look()).state,{timeout:15000}).toBe('idle')
    expect(await h.look()).toMatchObject({messages:0,requests:0})
    expect(h.sent()-spent).toBeLessThanOrEqual(rest.requests)
  }finally{await h.close()}
},40000)

test('a search never reads what the owner keeps from the AI, and ends with the connection or the memory',async()=>{
  const h=await oldChat()
  try{
    expect(h.app.reviseSummary(h.branch,{replaces:'s0',text:'Old part 0.',use:'never'})).toBe('published')
    const work=await h.look()
    expect(work.messages).toBe(20)
    h.answers.summary=res=>h.say(res,h.list('KEEP | F1'))
    await h.search(work.requests)
    await expect.poll(async()=>(await h.look()).state,{timeout:15000}).toBe('idle')
    expect(JSON.stringify(h.summaries)).not.toMatch(/Letter (?:\d|1\d)\./)
    expect(JSON.stringify(h.summaries)).toContain('Letter 20.')
    expect(await h.look()).toMatchObject({messages:0,requests:0})
    expect(h.app.reviseSummary(h.branch,{replaces:Object.values(h.repo.read().memories).find(row=>row.version===2&&row.use==='never')!.id,text:'Old part 0.',use:'auto'})).toBe('published')
    const more=await h.look(),held:ServerResponse[]=[]
    expect(more.messages).toBe(20)
    h.answers.summary=res=>{held.push(res)}
    await h.search(more.requests)
    await expect.poll(()=>held.length).toBe(1)
    const left=new Promise(resolve=>held[0]!.once('close',()=>resolve('left')))
    await h.toggle(false)
    expect(await left).toBe('left')
    expect((await h.look()).available).toBe(false)
    expect((await h.search(more.requests)).ok).toBe(false)
  }finally{await h.close()}
},40000)
