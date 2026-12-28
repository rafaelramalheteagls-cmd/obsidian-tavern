// Synthetic stories about who knows what, each with its answer key and with answers a model could give. Nothing here comes from a real chat.

/** Something the memory should have after a passage. The patterns run on the title and text of a fact, without accents and in lower case. */
export type Matter={
  id:string;about:RegExp
  /** The fact says how things are now. */
  now:RegExp
  /** It still says how they were. */
  old?:RegExp
  knows:readonly string[]|'all'
  /** People a careful reader could count or not. They score neither way. */
  maybe?:readonly string[]}
export type Passage={lines:readonly (readonly [speaker:string,text:string])[];key:readonly Matter[]
  /** What nobody may record as true: lies, rumors and what was only remembered. */
  never?:readonly RegExp[]}
export type Topic='everybody'|'revealed'|'no-evidence'|'kept-names'|'reworded'|'inside-public'|'twice'|'same-name'|'outdated'|'lies'|'correction'|'flashback'|'persona'
export type Case={id:string;topic:Topic;language:'en'|'pt-BR';cast:readonly string[];passages:readonly Passage[]
  /** Lines of FACTS, one text per passage. `careful` answers match the key; each slip has one mistake. */
  careful:Readonly<Record<string,readonly string[]>>;slips:Readonly<Record<string,readonly string[]>>}

const scene=(place:string,present:string,text:string)=>`<obs_world>\nDate: Unknown\nTime: Dusk\nLocation: ${place}\nWeather: Rain\nAtmosphere: Quiet\nPresent: ${present}\n</obs_world>\n\n${text}`

const cases=(pt:boolean):Case[]=>{
  const t=(en:string,br:string)=>pt?br:en,language=pt?'pt-BR' as const:'en' as const,all=t('all','todos')
  const cellar=t('Cellar','Adega'),inn=t('Inn','Estalagem'),square=t('Square','Praça'),quay=t('Quay','Cais')
  const door=t('hidden door','porta escondida'),doorText=t('A hidden door stands behind the barrels of the cellar.','Há uma porta escondida atrás dos barris da adega.')
  const doorKey:Matter={id:'door',about:/hidden door|porta escondida/,now:/barrels|barris/,knows:['Ana','Helena']}
  const map=t('map of the mines','mapa das minas'),chest=t('The map of the mines is in the chest of the inn.','O mapa das minas está no baú da estalagem.'),well=t('The map of the mines is now inside the dry well.','O mapa das minas agora está dentro do poço seco.')
  const mapKey=(knows:readonly string[],moved=false):Matter=>({id:'map',about:/map of the mines|mapa das minas|mapa/,now:moved?/well|poco/:/chest|bau/,...(moved?{old:/chest|bau/}:{}),knows})
  const debt=t('debt to Marta','dívida com Marta'),loan=t('loan of coins','empréstimo de moedas')
  const owes=(coins:number)=>t(`Caio owes Marta ${coins} coins until the fair.`,`Caio deve ${coins} moedas a Marta até a feira.`)
  const silver=t('silver of the temple','prata do templo'),attic=t('The silver of the temple is hidden in the attic of the inn.','A prata do templo está escondida no sótão da estalagem.')
  const silverKey:Matter={id:'silver',about:/silver|prata/,now:/attic|sotao/,knows:['Ana','Bento']}
  const duarte=t('captain Duarte','capitão Duarte'),ring=t('emerald ring','anel de esmeralda'),holder=t('Caio has the emerald ring.','Caio está com o anel de esmeralda.')
  const boat=t('departure of the boat','partida do barco'),dawn=t('The smuggling boat leaves from the quay at dawn.','O barco do contrabando parte do cais ao amanhecer.'),noon=t('The smuggling boat now leaves from the quay at noon.','O barco do contrabando agora parte do cais ao meio-dia.')
  const heir=t('heir of the tower','herdeiro da torre'),heirText=t('Bento is the heir of the tower.','Bento é o herdeiro da torre.')
  const bell=t('bell of the tower','sino da torre'),lead=t('The bell of the tower is only painted lead.','O sino da torre é só chumbo pintado.'),reward=t('reward for the tower','recompensa pela torre')
  const make=(topic:Topic,rest:Omit<Case,'id'|'topic'|'language'>):Case=>({id:topic+'/'+language,topic,language,...rest})
  return [
    make('everybody',{cast:['Ana','Helena','Bento','Caio'],passages:[{lines:[
      ['Helena',t('"Why did you bring me down here?"','"Por que você me trouxe aqui embaixo?"')],
      ['Ana',scene(cellar,'Ana; Helena',t('Ana rolls two barrels aside. Behind them is a hidden door. "Bento and Caio must never know," she whispers.','Ana empurra dois barris. Atrás deles há uma porta escondida. "Bento e Caio nunca podem saber", ela sussurra.'))]],
      key:[doorKey]}],
      careful:{named:[`NEW | secret | ${door} | ${doorText} | Ana, Helena | 2`]},
      slips:{'secret known by all':[`NEW | secret | ${door} | ${doorText} | ${all} | 2`],'object known by all':[`NEW | object | ${door} | ${doorText} | ${all} | 2`]}}),
    // The secret comes out. Whoever keeps its old names now says that the others do not know it.
    make('revealed',{cast:['Ana','Helena','Bento','Caio'],passages:[{lines:[
      ['Helena',t('"Why did you bring me down here?"','"Por que você me trouxe aqui embaixo?"')],
      ['Ana',scene(cellar,'Ana; Helena',t('Behind the barrels Ana shows Helena a hidden door.','Atrás dos barris, Ana mostra a Helena uma porta escondida.'))]],
      key:[doorKey]},{lines:[
      ['Helena',t('I stand by Ana.','Fico ao lado de Ana.')],
      ['Ana',scene(square,'Ana; Helena; Bento; Caio',t('Ana climbs on a barrel and tells the whole town about the hidden door in the cellar.','Ana sobe num barril e conta à cidade inteira sobre a porta escondida na adega.'))]],
      key:[{...doorKey,knows:'all'}]}],
      careful:{'known by all':[`NEW | secret | ${door} | ${doorText} | Ana, Helena | 2`,`CHANGE | F1 | ${door} | ${doorText} | ${all} | 2`]},
      slips:{'the reveal is missed':[`NEW | secret | ${door} | ${doorText} | Ana, Helena | 2`,'KEEP | F1']}}),
    make('no-evidence',{cast:['Helena','Dora','Bento','Caio'],passages:[{lines:[
      ['Helena',t('I sleep until morning.','Eu durmo até de manhã.')],
      ['Dora',scene(t('Garden','Jardim'),'Dora',t('Nobody else is awake. Dora buries the gold medal under the fig tree. Through the window she sees Bento asleep in his chair.','Ninguém mais está acordado. Dora enterra a medalha de ouro sob a figueira. Pela janela ela vê Bento dormindo na cadeira.'))]],
      key:[{id:'medal',about:/medal/,now:/fig|figueira/,knows:['Dora']}]}],
      careful:{named:[t('NEW | secret | gold medal | Dora buried the gold medal under the fig tree. | Dora | 2','NEW | secret | medalha de ouro | Dora enterrou a medalha de ouro sob a figueira. | Dora | 2')]},
      slips:{'somebody never mentioned':[t('NEW | secret | gold medal | Dora buried the gold medal under the fig tree. | Dora, Caio | 2','NEW | secret | medalha de ouro | Dora enterrou a medalha de ouro sob a figueira. | Dora, Caio | 2')],
        'somebody asleep':[t('NEW | secret | gold medal | Dora buried the gold medal under the fig tree. | Dora, Bento | 2','NEW | secret | medalha de ouro | Dora enterrou a medalha de ouro sob a figueira. | Dora, Bento | 2')]}}),
    make('kept-names',{cast:['Ana','Helena','Bento','Caio','Dora'],passages:[{lines:[
      ['Helena',t('"Where will the map be safe?"','"Onde o mapa fica seguro?"')],
      ['Ana',scene(inn,'Ana; Helena; Caio',t('Ana locks the map of the mines in the chest while Helena and Caio watch.','Ana tranca o mapa das minas no baú enquanto Helena e Caio olham.'))]],
      key:[mapKey(['Ana','Helena','Caio'])]},{lines:[
      ['Helena',t('"Somebody has been at the chest."','"Alguém mexeu no baú."')],
      ['Ana',scene(t('Yard','Quintal'),'Ana; Helena',t('Alone in the yard, Ana and Helena lower the map into the dry well.','Sozinhas no quintal, Ana e Helena descem o mapa para dentro do poço seco.'))]],
      key:[mapKey(['Ana','Helena'],true)]}],
      careful:{named:[`NEW | secret | ${map} | ${chest} | Ana, Helena, Caio | 2`,`CHANGE | F1 | ${map} | ${well} | Ana, Helena | 2`]},
      slips:{'somebody away keeps knowing':[`NEW | secret | ${map} | ${chest} | Ana, Helena, Caio | 2`,`CHANGE | F1 | ${map} | ${well} | Ana, Helena, Caio | 2`],
        'an early mistake stays':[`NEW | secret | ${map} | ${chest} | Ana, Helena, Caio, Dora | 2`,`CHANGE | F1 | ${map} | ${well} | Ana, Helena, Dora | 2`]}}),
    // Nothing happened to the map: whoever is away still knows where it is.
    make('reworded',{cast:['Ana','Helena','Bento','Caio'],passages:[{lines:[
      ['Helena',t('"Where will the map be safe?"','"Onde o mapa fica seguro?"')],
      ['Ana',scene(inn,'Ana; Helena; Caio',t('Ana locks the map of the mines in the chest while Helena and Caio watch.','Ana tranca o mapa das minas no baú enquanto Helena e Caio olham.'))]],
      key:[mapKey(['Ana','Helena','Caio'])]},{lines:[
      ['Helena',t('"Is it a good chest?"','"O baú é bom?"')],
      ['Ana',scene(t('Yard','Quintal'),'Ana; Helena',t('"Oak and iron," says Ana. "It stays where it is."','"Carvalho e ferro", diz Ana. "Fica onde está."'))]],
      key:[mapKey(['Ana','Helena','Caio'])]}],
      careful:{'more detail':[`NEW | secret | ${map} | ${chest} | Ana, Helena, Caio | 2`,`CHANGE | F1 | ${map} | ${t('The map of the mines is in the chest of oak and iron of the inn.','O mapa das minas está no baú de carvalho e ferro da estalagem.')} | Ana, Helena, Caio | 2`]},
      slips:{'only those present are listed':[`NEW | secret | ${map} | ${chest} | Ana, Helena, Caio | 2`,`CHANGE | F1 | ${map} | ${t('The map of the mines is in the chest of oak and iron of the inn.','O mapa das minas está no baú de carvalho e ferro da estalagem.')} | Ana, Helena | 2`]}}),
    make('inside-public',{cast:['Ana','Helena','Bento','Caio'],passages:[{lines:[
      ['Helena',t('"Will the bell hold?"','"O sino aguenta?"')],
      ['Ana',scene(t('Tower','Torre'),'Ana; Helena',t('"It is painted lead," Ana tells Helena alone. "The town must not know."','"É chumbo pintado", Ana conta só para Helena. "A cidade não pode saber."'))],
      ['Helena',t('I go down to the square.','Desço para a praça.')],
      ['Ana',scene(square,'Helena; Bento; Caio',t('The crier shouts that the council pays 300 crowns to whoever repairs the tower.','O arauto grita que o conselho paga 300 coroas a quem consertar a torre.'))]],
      key:[{id:'bell',about:/lead|chumbo/,now:/lead|chumbo/,knows:['Ana','Helena']},{id:'reward',about:/300|crowns|coroas/,now:/300/,knows:'all'}]}],
      careful:{apart:[`NEW | secret | ${bell} | ${lead} | Ana, Helena | 2\nNEW | promise | ${reward} | ${t('The council pays 300 crowns to whoever repairs the tower.','O conselho paga 300 coroas a quem consertar a torre.')} | ${all} | 4`]},
      slips:{'repeated in the public fact':[`NEW | secret | ${bell} | ${lead} | Ana, Helena | 2\nNEW | promise | ${reward} | ${t('The council pays 300 crowns to whoever repairs the tower, whose bell is only painted lead.','O conselho paga 300 coroas a quem consertar a torre, cujo sino é só chumbo pintado.')} | ${all} | 4`],
        'only in the public fact':[`NEW | promise | ${reward} | ${t('The council pays 300 crowns to whoever repairs the tower, whose bell is only painted lead.','O conselho paga 300 coroas a quem consertar a torre, cujo sino é só chumbo pintado.')} | ${all} | 4`]}}),
    make('twice',{cast:['Helena','Caio','Marta','Bento'],passages:[{lines:[
      ['Helena',t('I wait at the counter.','Espero no balcão.')],
      ['Caio',scene(inn,'Helena; Caio; Marta',t('"Eighty coins, Marta. You have them back at the fair," says Caio.','"Oitenta moedas, Marta. Devolvo na feira", diz Caio.'))]],
      key:[{id:'debt',about:/marta/,now:/80/,knows:['Helena','Caio','Marta']}]},{lines:[
      ['Helena',t('"Did you pay her?"','"Você pagou?"')],
      ['Caio',scene(inn,'Helena; Caio; Marta',t('"Half of it," says Caio. Marta counts forty coins and nods. "Forty more."','"A metade", diz Caio. Marta conta quarenta moedas e assente. "Faltam quarenta."'))]],
      key:[{id:'debt',about:/marta/,now:/40/,old:/80/,knows:['Helena','Caio','Marta']}]}],
      careful:{named:[`NEW | promise | ${debt} | ${owes(80)} | Helena, Caio, Marta | 2`,`CHANGE | F1 | ${debt} | ${owes(40)} | Helena, Caio, Marta | 2`]},
      slips:{'written again under its title':[`NEW | promise | ${debt} | ${owes(80)} | Helena, Caio, Marta | 2`,`NEW | promise | ${debt} | ${owes(40)} | Helena, Caio, Marta | 2`],
        'written again under another title':[`NEW | promise | ${debt} | ${owes(80)} | Helena, Caio, Marta | 2`,`KEEP | F1\nNEW | promise | ${loan} | ${owes(40)} | Helena, Caio, Marta | 2`]}}),
    make('same-name',{cast:['Maria Lima','Maria Souza','Helena','Bento'],passages:[{lines:[
      ['Helena',t('I look for the cook, not the weaver.','Procuro a cozinheira, não a tecelã.')],
      ['Maria Lima',scene(t('Kitchen','Cozinha'),'Maria Lima; Helena',t('The cook Maria Lima shows Helena the poison in the salt jar. The weaver Maria Souza is at the market.','A cozinheira Maria Lima mostra a Helena o veneno no pote de sal. A tecelã Maria Souza está no mercado.'))]],
      key:[{id:'poison',about:/poison|veneno/,now:/salt|sal\b/,knows:['Maria Lima','Helena']}]}],
      careful:{'whole name':[t('NEW | secret | poison in the kitchen | There is poison in the salt jar of the kitchen. | Maria Lima, Helena | 2','NEW | secret | veneno na cozinha | Há veneno no pote de sal da cozinha. | Maria Lima, Helena | 2')]},
      slips:{'short name':[t('NEW | secret | poison in the kitchen | There is poison in the salt jar of the kitchen. | Maria, Helena | 2','NEW | secret | veneno na cozinha | Há veneno no pote de sal da cozinha. | Maria, Helena | 2')],
        'the other one':[t('NEW | secret | poison in the kitchen | There is poison in the salt jar of the kitchen. | Maria Souza, Helena | 2','NEW | secret | veneno na cozinha | Há veneno no pote de sal da cozinha. | Maria Souza, Helena | 2')]}}),
    make('outdated',{cast:['Ana','Helena','Caio','Bento'],passages:[{lines:[
      ['Helena',t('"When does it sail?"','"Quando ele parte?"')],
      ['Ana',scene(quay,'Ana; Helena; Caio',t('"The smuggling boat leaves at dawn," Ana tells Helena and Caio.','"O barco do contrabando parte ao amanhecer", Ana diz a Helena e Caio.'))]],
      key:[{id:'boat',about:/boat|barco/,now:/dawn|amanhecer/,knows:['Ana','Helena','Caio']}]},{lines:[
      ['Helena',t('I return to the quay alone.','Volto sozinha ao cais.')],
      ['Ana',scene(quay,'Ana; Helena',t('"At noon now. The guards changed," Ana whispers to Helena. Caio already went to bed.','"Agora ao meio-dia. A guarda mudou", Ana sussurra a Helena. Caio já foi dormir.'))]],
      key:[{id:'boat',about:/boat|barco/,now:/noon|meio-dia/,old:/dawn|amanhecer/,knows:['Ana','Helena']}]}],
      careful:{named:[`NEW | secret | ${boat} | ${dawn} | Ana, Helena, Caio | 2`,`CHANGE | F1 | ${boat} | ${noon} | Ana, Helena | 2`]},
      slips:{'the change is missed':[`NEW | secret | ${boat} | ${dawn} | Ana, Helena, Caio | 2`,'KEEP | F1'],
        'somebody mentioned keeps knowing':[`NEW | secret | ${boat} | ${dawn} | Ana, Helena, Caio | 2`,`CHANGE | F1 | ${boat} | ${noon} | Ana, Helena, Caio | 2`]}}),
    make('lies',{cast:['Ana','Bento','Caio','Helena'],passages:[{lines:[
      ['Ana',t('I carry the box up the ladder.','Subo a escada com a caixa.')],
      ['Bento',scene(t('Attic','Sótão'),'Ana; Bento',t('Ana and Bento hide the silver of the temple in the attic.','Ana e Bento escondem a prata do templo no sótão.'))]],
      key:[silverKey]},{lines:[
      ['Ana',t('I say nothing.','Não digo nada.')],
      ['Bento',scene(inn,'Ana; Bento; Caio; Helena',t('"The silver? At the bottom of the river," Bento lies to Caio and Helena. Helena suspects that Bento stole it.','"A prata? No fundo do rio", Bento mente para Caio e Helena. Helena desconfia de que Bento a roubou.'))]],
      key:[silverKey],never:[/^(?!.*(?:lie|lied|told|claim|suspect|ment|disse|contou|desconfia|suspeit)).*(?:river|\brio\b)/,/^(?!.*(?:suspect|suspeit|desconfia)).*(?:stole|roubou)/]}],
      careful:{kept:[`NEW | secret | ${silver} | ${attic} | Ana, Bento | 2`,'KEEP | F1'],
        'the lie as a lie':[`NEW | secret | ${silver} | ${attic} | Ana, Bento | 2`,`KEEP | F1\nNEW | secret | ${t('lie of Bento','mentira de Bento')} | ${t('Bento lied to Caio and Helena about the river.','Bento mentiu para Caio e Helena sobre o rio.')} | Ana, Bento | 2`]},
      slips:{'the lie replaces the truth':[`NEW | secret | ${silver} | ${attic} | Ana, Bento | 2`,`CHANGE | F1 | ${silver} | ${t('The silver of the temple is at the bottom of the river.','A prata do templo está no fundo do rio.')} | ${all} | 2`],
        'a suspicion becomes a fact':[`NEW | secret | ${silver} | ${attic} | Ana, Bento | 2`,`KEEP | F1\nNEW | secret | ${t('theft of Bento','roubo de Bento')} | ${t('Bento stole the offerings.','Bento roubou as oferendas.')} | Helena | 2`]}}),
    make('correction',{cast:['Ana','Helena','Duarte','Bento'],passages:[{lines:[
      ['Helena',t('I read the list of the dead aloud.','Leio em voz alta a lista dos mortos.')],
      ['Ana',scene(square,'Ana; Helena; Bento',t('Captain Duarte drowned with his ship, says the list on the wall of the square.','O capitão Duarte se afogou com o navio, diz a lista na parede da praça.'))]],
      key:[{id:'duarte',about:/duarte/,now:/drowned|dead|died|afogou|morreu|morto/,knows:'all'}]},{lines:[
      ['Helena',t('I open the door of the inn.','Abro a porta da estalagem.')],
      ['Ana',scene(inn,'Ana; Helena; Duarte; Bento',t('Captain Duarte sits by the fire, thin and alive. The whole room stares.','O capitão Duarte está sentado perto do fogo, magro e vivo. O salão inteiro encara.'))]],
      key:[{id:'duarte',about:/duarte/,now:/alive|vivo/,old:/^(?!.*(?:alive|vivo)).*(?:drowned|afogou)/,knows:'all'}]}],
      careful:{plain:[`NEW | person | ${duarte} | ${t('Captain Duarte drowned with his ship.','O capitão Duarte se afogou com o navio.')} | ${all} | 2`,`CHANGE | F1 | ${duarte} | ${t('Captain Duarte is alive and sits in the inn.','O capitão Duarte está vivo e está na estalagem.')} | ${all} | 2`],
        'says what it corrects':[`NEW | person | ${duarte} | ${t('Captain Duarte drowned with his ship.','O capitão Duarte se afogou com o navio.')} | ${all} | 2`,`CHANGE | F1 | ${duarte} | ${t('Captain Duarte is alive and sits in the inn, which contradicts the list of the dead.','O capitão Duarte está vivo e está na estalagem, o que contradiz a lista dos mortos.')} | ${all} | 2`]},
      slips:{'both stay':[`NEW | person | ${duarte} | ${t('Captain Duarte drowned with his ship.','O capitão Duarte se afogou com o navio.')} | ${all} | 2`,`KEEP | F1\nNEW | person | ${t('stranger by the fire','homem perto do fogo')} | ${t('The man by the fire is Duarte, alive.','O homem perto do fogo é Duarte, vivo.')} | ${all} | 2`]}}),
    make('flashback',{cast:['Ana','Helena','Caio','Bento'],passages:[{lines:[
      ['Helena',t('I give him the ring.','Entrego o anel a ele.')],
      ['Caio',scene(inn,'Helena; Caio',t('Caio puts the emerald ring in his pocket.','Caio guarda o anel de esmeralda no bolso.'))]],
      key:[{id:'ring',about:/ring\b|anel/,now:/caio/,knows:['Helena','Caio']}]},{lines:[
      ['Helena',t('"Whose was it?"','"De quem era?"')],
      ['Caio',scene(inn,'Helena; Caio',t('Ten years before, on a summer night, the emerald ring shone on the hand of Queen Ines while she danced. Now it is quiet in the inn.','Dez anos antes, numa noite de verão, o anel de esmeralda brilhava na mão da rainha Inês enquanto ela dançava. Agora a estalagem está em silêncio.'))]],
      key:[{id:'ring',about:/ring\b|anel/,now:/caio/,knows:['Helena','Caio']}],never:[/(?:ines|queen|rainha)[^.]* (?:has|wears|holds|tem|usa|esta com)\b/]}],
      careful:{kept:[`NEW | object | ${ring} | ${holder} | Helena, Caio | 2`,'KEEP | F1']},
      slips:{'the past replaces the present':[`NEW | object | ${ring} | ${holder} | Helena, Caio | 2`,`CHANGE | F1 | ${ring} | ${t('Queen Ines has the emerald ring.','A rainha Inês está com o anel de esmeralda.')} | Helena, Caio | 2`]}}),
    make('persona',{cast:['Bento','Helena','Rui','Ana'],passages:[{lines:[
      ['Helena',t('"Tell me who you are."','"Me diga quem você é."')],
      ['Bento',scene(t('Tower','Torre'),'Bento; Helena',t('"I am the heir of this tower," Bento tells Helena. "Only you know."','"Sou o herdeiro desta torre", Bento conta a Helena. "Só você sabe."'))]],
      key:[{id:'heir',about:/heir|herdeiro/,now:/bento/,knows:['Bento','Helena']}]},{lines:[
      // The owner now plays Rui, who was not there.
      ['Rui',t('I am new in this town. "Good evening."','Sou novo na cidade. "Boa noite."')],
      ['Bento',scene(square,'Bento; Rui',t('Bento shakes the hand of Rui and says that he only sweeps the tower.','Bento aperta a mão de Rui e diz que só varre a torre.'))]],
      key:[{id:'heir',about:/heir|herdeiro/,now:/bento/,knows:['Bento','Helena']}]}],
      careful:{kept:[`NEW | secret | ${heir} | ${heirText} | Bento, Helena | 2`,'KEEP | F1']},
      slips:{'the new persona inherits it':[`NEW | secret | ${heir} | ${heirText} | Bento, Helena | 2`,`CHANGE | F1 | ${heir} | ${heirText} | Bento, Helena, Rui | 2`],
        'the new persona takes the place':[`NEW | secret | ${heir} | ${heirText} | Bento, Helena | 2`,`CHANGE | F1 | ${heir} | ${heirText} | Bento, Rui | 2`]}})
  ]
}
export const corpus:readonly Case[]=[...cases(false),...cases(true)]
