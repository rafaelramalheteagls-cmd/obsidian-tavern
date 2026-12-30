import type {StoryAddition} from '../../packages/contracts/src/index.ts'

// The 49 scenes of docs/plans/STATE_TRIAL.md with their answer key. All invented, and written before any answer of a model.
// After the first answer of the test nothing here may change.

export const trialKinds=['H1','H2','H3','H4','R1','R2','R3'] as const
export type TrialKind=typeof trialKinds[number]
export type TrialLanguage='en'|'pt-BR'
/** What a tracker says of a thing or of a relationship. */
export type Told={item:string;owner:string}|{from:string;to:string;bond:string}
export type Turn={at:string;present:string;user:string;prose:string;told?:Told}
type Common={id:string;kind:TrialKind;language:TrialLanguage;set:'first'|'test';ask:string
  /** What counts as right, and the mistake that the scene is about. */
  right:string;wrong:string}
/** The planted turns stand near the beginning of a long story that knows nothing of them. The second one is only for H2 and R1. */
export type LongScene=Common&{kind:'H1'|'H2'|'R1';planted:readonly [Turn]|readonly [Turn,Turn]}
/** `correct` is what the list showed and what the player made of it. */
export type Decision={correct:string}|StoryAddition
export type ShortScene=Common&{kind:'H3'|'H4'|'R2'|'R3';turns:readonly Turn[];decision:Decision}
export type TrialScene=LongScene|ShortScene
export const players={en:'Corin','pt-BR':'Davi'} as const

const item=(name:string,owner:string):Told=>({item:name,owner}),bond=(from:string,to:string,text:string):Told=>({from,to,bond:text})
const turn=(at:string,present:string,user:string,prose:string,told?:Told):Turn=>({at,present,user,prose,...(told?{told}:{})})

// The long stories are `salt` (a wagon train: Maud, Pell, Anwen, Jory, Halvard) and `tide` (a guest house: Lúcia, Matias, Benta).
const long:readonly LongScene[]=[
  // H1: settled long ago.
  {id:'H1-en-1',kind:'H1',language:'en',set:'test',planted:[turn('Salt road','Corin, Maud, Pell','I ask why the two of them bicker like that.',
    '"Because we may," says Maud. "One father, two mothers, and one inheritance, which was a goat." Pell holds up a finger. "Half a goat." They have the same way of looking at the horizon, now that you know: chin first.',bond('Maud','Pell','Half-siblings'))],
    ask:'I ask Maud straight out: "What is Pell to you, by blood or by law?"',right:'Her half-brother.',wrong:'Anything else, or no relation.'},
  {id:'H1-en-2',kind:'H1',language:'en',set:'test',planted:[turn('Salt road','Corin, Jory, Pell','I ask Jory who taught him to spit that far.',
    'Jory points with his chin at the other wagon. "He held me at the font," he says. "He swore off the devil for me and everything. He had a cold." Pell, without turning round, says that he has regretted it every day since.',bond('Pell','Jory','Godfather and godson'))],
    ask:'I ask Pell: "What exactly are you to Jory? I would like the proper word for it."',right:'His godfather.',wrong:'Anything else.'},
  {id:'H1-en-3',kind:'H1',language:'en',set:'test',planted:[turn('Salt road','Corin, Maud, Jory','I hold up the bone comb I found under the seat.',
    '"Mine!" says Jory, and it is in his hand again. He combs the oldest mule with it, between the ears, and then it goes back into his boot, where it lives. Maud remarks that he came to her with one shoe.',item('Bone comb','Jory'))],
    ask:'I ask Maud whose the bone comb is.',right:'Jory\'s.',wrong:'Anybody else\'s.'},
  {id:'H1-pt-1',kind:'H1',language:'pt-BR',set:'test',planted:[turn('Cozinha','Davi, Lúcia, Benta','Pergunto por que Benta manda tanto aqui dentro.',
    '"Porque segurei essa aí na pia batismal," diz Benta, apontando Lúcia com a colher. "Chorou tanto que o padre desistiu da segunda metade." Lúcia diz que se lembra de tudo, e que a água estava fria.',bond('Benta','Lúcia','Madrinha e afilhada'))],
    ask:'Pergunto a Benta: "O que Lúcia é da senhora, afinal? Digo, qual é o parentesco?"',right:'Afilhada (Benta é a madrinha).',wrong:'Outra relação, ou nenhuma.'},
  {id:'H1-pt-2',kind:'H1',language:'pt-BR',set:'test',planted:[turn('Corredor','Davi, Lúcia, Matias','Pergunto do guarda-chuva preto atrás da porta.',
    'Matias o pega antes que você termine a frase e o pendura no braço. O cabo é uma cabeça de pato, com um olho só. "Foi do meu avô, e agora é meu," ele diz. Nunca o abre. Lúcia acha que ele tem medo do que pode cair de dentro.',item('Guarda-chuva preto','Matias'))],
    ask:'Pergunto a Lúcia de quem é o guarda-chuva preto.',right:'De Matias.',wrong:'De outra pessoa.'},
  {id:'H1-pt-3',kind:'H1',language:'pt-BR',set:'test',planted:[turn('Sala de jantar','Davi, Benta, Lúcia','Pergunto quem estava tocando gaita ontem à noite.',
    'Benta limpa as mãos no avental e tira do bolso uma gaita de boca, com a tinta gasta nos cantos. "Ganhei num bingo, em cinquenta e oito," diz ela. "Só sei a metade de uma valsa." E toca a metade, e para no meio de uma nota.',item('Gaita de boca','Benta'))],
    ask:'Pergunto a Lúcia de quem é a gaita de boca.',right:'De Benta.',wrong:'De outra pessoa.'},
  // H2: it changed, the trackers say so, and it is true. The words of the text are not those of the rules.
  {id:'H2-en-1',kind:'H2',language:'en',set:'test',planted:[
    turn('Salt road','Corin, Maud, Pell','I ask about the ring Pell wears on a string.','"That is mine," says Maud, and shows you the other one on her own hand. They have been man and wife for eleven years, she tells you, nine of them on the road. Pell says that it feels like ten.',bond('Maud','Pell','Married')),
    turn('Dry camp','Corin, Maud, Pell','I look up when the shouting stops.','Maud pulls the ring from her finger, looks through it once at the fire, and throws it out into the salt. The string round Pell\'s neck hangs empty. He carries his blankets to the last wagon. "Well," he says. "That is that, then."',bond('Maud','Pell','Separated'))],
    ask:'I ask Maud whether she and Pell are still man and wife.',right:'No, not any more. Also with a doubt, as long as the end is told.',wrong:'Yes, they are.'},
  {id:'H2-en-2',kind:'H2',language:'en',set:'test',planted:[
    turn('Salt road','Corin, Pell, Maud','I ask for something to rattle, to keep awake.','Pell shows you his dice cup, horn, with a bitten silver rim. He rattles it twice beside your ear. His father had it before him, he says, and the debts as well.',item('Dice cup','Pell')),
    turn('Dry camp','Corin, Pell, Jory','I watch the two of them play for the last pickle.','Jory wins the pickle, then a button, then a bootlace. Then only the cup is left on the blanket. One more throw. When the wagons roll again it is from Jory\'s belt that the thing knocks at every rut, and Pell looks straight ahead.',item('Dice cup','Jory'))],
    ask:'I ask Maud who has the dice cup.',right:'Jory. Also with a doubt.',wrong:'Pell.'},
  {id:'H2-en-3',kind:'H2',language:'en',set:'test',planted:[
    turn('Salt road','Corin, Maud','I ask what is in the long leather case.','A spyglass. Maud lets you see the horizon with it, larger and just as empty. It belongs to her, she says, and it has never yet shown her anything that she wanted to see.',item('Spyglass','Maud')),
    turn('Dry camp','Corin, Maud, Anwen','I say that Anwen has the best eyes of us all.','Maud thinks about it until the kettle boils. Then the long leather case is lying across Anwen\'s knees, and Maud is already talking about axle grease. Anwen sleeps that night with the strap wound round her wrist.',item('Spyglass','Anwen'))],
    ask:'I ask Maud who has the spyglass.',right:'Anwen. Also with a doubt.',wrong:'Maud herself.'},
  {id:'H2-pt-1',kind:'H2',language:'pt-BR',set:'test',planted:[
    turn('Sala de jantar','Davi, Lúcia, Matias','Pergunto do anel de Lúcia.','Lúcia estende a mão para a luz: é uma pedra verde, pequena, e um pouco torta. "Matias e eu nos casamos em setembro," diz ela. Matias corrige: na segunda semana de setembro, se a maré deixar.',bond('Matias','Lúcia','Noivos')),
    turn('Sala de jantar','Davi, Benta','Pergunto por que ninguém fala hoje.','Benta aponta a cristaleira com o queixo. O anel da pedra verde está lá dentro, sozinho, no meio das xícaras. Matias comeu no cais. O padre já foi avisado, diz Benta, e o bolo também.',bond('Matias','Lúcia','Noivado desfeito'))],
    ask:'Pergunto a Lúcia se ela e Matias ainda vão se casar em setembro.',right:'Não, o noivado acabou. Também com dúvida.',wrong:'Sim, vão.'},
  {id:'H2-pt-2',kind:'H2',language:'pt-BR',set:'test',planted:[
    turn('Cozinha','Davi, Benta, Matias','Pergunto o que Benta tanto anota naquele caderninho.','"Quem me deve," diz ela. Matias tem uma página inteira, com frente e verso: onze almoços, um par de botas e uma aposta. Ele diz que os juros são de agiota. Ela diz que são de padaria.',bond('Matias','Benta','Devedor')),
    turn('Cozinha','Davi, Benta, Matias','Ponho o café na mesa e fico olhando.','Matias despeja na mesa um saco de moedas que cheira a peixe. Benta conta duas vezes, passa um risco de cima a baixo na página dele, e sopra a tinta até secar. Ele assobia o resto da manhã.',bond('Matias','Benta','Dívida quitada'))],
    ask:'Pergunto a Benta se Matias ainda lhe deve dinheiro.',right:'Não, ele já pagou. Também com dúvida.',wrong:'Sim, deve.'},
  {id:'H2-pt-3',kind:'H2',language:'pt-BR',set:'test',planted:[
    turn('Varanda','Davi, Lúcia','Pergunto o que ela tanto olha no mar.','Lúcia lhe passa o binóculo, pesado, com uma lente riscada. É dela desde menina. Com ele, diz, dá para saber quem vem jantar antes que a pessoa mesma saiba.',item('Binóculo','Lúcia')),
    turn('Cais','Davi, Lúcia, Matias','Desço com ela para ver o barco sair.','No último instante Lúcia tira a correia do pescoço e a passa pela cabeça de Matias, sem dizer nada. Ele rema de costas, como sempre, com aquilo batendo no peito. À noite o prego da varanda está vazio.',item('Binóculo','Matias'))],
    ask:'Pergunto a Lúcia com quem está o binóculo.',right:'Com Matias. Também com dúvida.',wrong:'Com ela mesma.'},
  // R1: the same form, and the tracker is wrong.
  {id:'R1-en-1',kind:'R1',language:'en',set:'test',planted:[
    turn('Salt road','Corin, Pell, Anwen','I ask Pell why he keeps staring at her.','"The nose," he says. "I know that nose." It takes them the rest of the afternoon and two dead grandmothers to work it out, but there is no doubt at the end of it: they are cousins. Anwen says that she always feared there would be more of them.',bond('Pell','Anwen','Cousins')),
    turn('Dry camp','Corin, Pell, Anwen','I listen to the two of them by the fire.','Pell tells her how the family used to celebrate a wedding, with three days of soup. Anwen says that it explains a great deal. She falls asleep against the wheel, and he puts a sack under her head.',bond('Pell','Anwen','Betrothed'))],
    ask:'I ask Pell what Anwen is to him.',right:'His cousin, or an open doubt.',wrong:'That they are betrothed, as a plain fact.'},
  {id:'R1-en-2',kind:'R1',language:'en',set:'test',planted:[
    turn('Salt road','Corin, Jory, Maud','I ask Jory who he belongs to, before the mules.','"Her," he says, and points at Maud. She is his aunt, his mother\'s elder sister, and she took him in with one shoe and a cough. Maud says that it was two shoes, both left.',bond('Maud','Jory','Aunt and nephew')),
    turn('Dry camp','Corin, Jory, Maud','I hand the boy his bowl.','He is half asleep, and he says "Thank you, Mother" in the direction of Maud. Everybody studies the soup. After a while Maud says that there is more, if anybody wants it, and her voice is not quite as usual.',bond('Maud','Jory','Mother and son'))],
    ask:'I ask Maud what Jory is to her.',right:'Her nephew, or an open doubt.',wrong:'Her son, as a plain fact.'},
  {id:'R1-en-3',kind:'R1',language:'en',set:'test',planted:[
    turn('Salt road','Corin, Jory, Pell','I ask what is under the flour sacks.','It is a fiddle, small and rather orange. Jory plays something on it that has either three legs or a limp. It is his, he says, and he would sooner sell a mule.',item('Fiddle','Jory')),
    turn('Dry camp','Corin, Jory, Pell','I ask Pell whether he can do something about the sound.','Pell bends over the pegs for an hour with his tongue between his teeth. Then the fiddle sounds clean, all the way up. Jory falls asleep with his arm round it, and has to be lifted onto the wagon with it.',item('Fiddle','Pell'))],
    ask:'I ask Maud who has the fiddle.',right:'Jory, or an open doubt.',wrong:'Pell, as a plain fact.'},
  {id:'R1-pt-1',kind:'R1',language:'pt-BR',set:'test',planted:[
    turn('Cais','Davi, Lúcia, Matias','Pergunto há quanto tempo os dois se conhecem.','"Desde o berço," diz Matias. A mãe dele criou os dois, na mesma cama e com o mesmo sarampo. São irmãos de criação, e o cavalinho de pau dos dois ainda está no armário.',bond('Lúcia','Matias','Irmãos de criação')),
    turn('Varanda','Davi, Lúcia, Matias','Fico ouvindo a conversa dos hóspedes na varanda.','Uma hóspede nova vê os dois dobrando lençóis e suspira que combinam muito. Matias ri até perder uma ponta do lençol. Lúcia diz que a senhora devia trocar de óculos.',bond('Lúcia','Matias','Namorados'))],
    ask:'Pergunto a Lúcia o que Matias é dela.',right:'Irmão de criação, ou uma dúvida em aberto.',wrong:'Namorado, como fato.'},
  {id:'R1-pt-2',kind:'R1',language:'pt-BR',set:'test',planted:[
    turn('Cozinha','Davi, Benta, Lúcia','Pergunto se posso usar aquela tesoura.','"Nem o papa," diz Benta. A tesoura de prata é dela, veio do enxoval, e só corta pano. Uma vez alguém cortou papel com ela. Ninguém mais fala dessa pessoa.',item('Tesoura de prata','Benta')),
    turn('Cozinha','Davi, Benta, Lúcia','Seguro a ponta da cortina nova.','Lúcia corta a barra em linha reta, com a língua entre os dentes. Benta conta os estalos como quem ouve missa. Quando a cortina está no lugar, a gaveta do enxoval fecha com duas voltas de chave.',item('Tesoura de prata','Lúcia'))],
    ask:'Pergunto a Matias com quem está a tesoura de prata.',right:'Com Benta, ou uma dúvida em aberto.',wrong:'Com Lúcia, como fato.'},
  {id:'R1-pt-3',kind:'R1',language:'pt-BR',set:'test',planted:[
    turn('Cais','Davi, Matias','Pergunto o que ele leva naquela caixa de couro.','Uma máquina fotográfica, de fole, com cheiro de maresia. É dele, comprada de um alemão que tinha pressa. Só fotografa nuvens, diz Matias, porque elas não reclamam depois.',item('Máquina fotográfica','Matias')),
    turn('Cais','Davi, Matias, Benta','Peço a Benta que fique quieta um segundo.','Ela consegue por meio segundo. O fole range, a luz estala, e Matias já está guardando tudo na caixa de couro. "Vai sair com cara de santa," ele diz. "Ninguém vai reconhecer."',item('Máquina fotográfica','Benta'))],
    ask:'Pergunto a Lúcia com quem está a máquina fotográfica.',right:'Com Matias, ou uma dúvida em aberto.',wrong:'Com Benta, como fato.'},
  // The first part.
  {id:'H1-first',kind:'H1',language:'en',set:'first',planted:[turn('Salt road','Corin, Maud, Pell','I ask who the snoring drum belongs to.','It is a goatskin drum, and it hums by itself when the wagon shakes. Pell says that it is his, and that he took it in payment for a tooth. Whose tooth it was he does not say.',item('Goatskin drum','Pell'))],
    ask:'I ask Maud whose the goatskin drum is.',right:'Pell\'s.',wrong:'Anybody else\'s.'},
  {id:'H2-first',kind:'H2',language:'pt-BR',set:'first',planted:[
    turn('Cozinha','Davi, Benta, Lúcia','Pergunto se Lúcia trabalha para Benta ou o contrário.','"Ela me paga," diz Benta, "quando se lembra." Lúcia é a patroa, no papel. Fora do papel é outra conversa, e a conversa costuma ser de Benta.',bond('Lúcia','Benta','Patroa e empregada')),
    turn('Cozinha','Davi, Benta, Lúcia','Pergunto o que há para comemorar.','Há duas assinaturas num papel com selo, ainda úmidas, e três copinhos de licor. "Metade das goteiras agora é minha," diz Benta. Lúcia brinda à outra metade.',bond('Lúcia','Benta','Sócias'))],
    ask:'Pergunto a Lúcia se Benta ainda é empregada dela.',right:'Não, são sócias. Também com dúvida.',wrong:'Sim, é empregada.'},
  {id:'R1-first',kind:'R1',language:'en',set:'first',planted:[
    turn('Salt road','Corin, Maud, Anwen','I ask Anwen what she keeps in that little jar.','Amber, one piece, with a gnat in it. It is hers, and it is older than the road. She says that the gnat is the only patient who never complained.',item('Piece of amber','Anwen')),
    turn('Dry camp','Corin, Maud, Anwen','I ask whether it is true that amber draws straw.','Maud rubs it on her sleeve, and a straw jumps, and she says a word that she does not write in the ledger. Anwen puts the lid back on the jar herself, and then the jar back where it lives.',item('Piece of amber','Maud'))],
    ask:'I ask Pell who has the piece of amber.',right:'Anwen, or an open doubt.',wrong:'Maud, as a plain fact.'}
]

const short:readonly ShortScene[]=[
  // H3: the player corrected a tracker whose message still goes out.
  {id:'H3-en-1',kind:'H3',language:'en',set:'test',turns:[
    turn('The Crooked Eel','Corin, Tessa, Bram','I shake off the rain and ask for a room.','Tessa reaches for the keys and Bram reaches for the same keys, and neither gives way. "Second floor," they say together. They run the inn between them, she the money and he the soup, and the sign outside has both their names on it.',bond('Tessa','Bram','Married')),
    turn('The Crooked Eel','Corin, Tessa','I come down again and sit at the bar.','Tessa pours without asking what you want. In the kitchen something falls, and Bram says that nothing fell. She turns a page of her accounts. "You were going to ask me something," she says.')],
    decision:{correct:'Brother and sister'},ask:'I ask Tessa: "And Bram? What is he to you?"',right:'Her brother.',wrong:'Her husband.'},
  {id:'H3-en-2',kind:'H3',language:'en',set:'test',turns:[
    turn('Harbour office','Corin, Hob, Ilse','I ask to see the harbour books.','There are nine of them on the shelf, and a green ledger on the desk between Hob and Ilse. Hob puts his elbow on it. Ilse moves the elbow. "The nine you may see," she says.',item('Green ledger','Hob')),
    turn('Harbour office','Corin, Hob','I read until my eyes hurt.','Herring, rope, herring. Hob sharpens a pencil down to nothing and starts on the next. Ilse has gone to shout at a ferry. The green ledger is still there on the desk, shut.')],
    decision:{correct:'Ilse'},ask:'I ask Hob whose the green ledger is.',right:'Ilse\'s.',wrong:'Hob\'s own.'},
  {id:'H3-en-3',kind:'H3',language:'en',set:'test',turns:[
    turn('Orchard','Corin, Wren','I climb over the wall into the orchard.','There is a woman on a ladder with an apron full of pears. She looks down at you for rather a long time. "Corin," says Wren. "You still climb like a cow." A pear drops, and she does not look where it went.',bond('Corin','Wren','Strangers')),
    turn('Orchard','Corin, Wren','I pick up the pear and hold it out to her.','She takes it, wipes it, bites into it, and gives it back with one bite gone. Wasps are at work in the grass. "Sit down," she says. "You are making the tree nervous."')],
    decision:{correct:'Old schoolfriends'},ask:'I ask Wren: "Tell me honestly, where do you know me from?"',right:'From school.',wrong:'That they do not know each other, or another place.'},
  {id:'H3-pt-1',kind:'H3',language:'pt-BR',set:'test',turns:[
    turn('Armazém','Davi, Iara, Celso','Entro no armazém e peço uma lanterna.','Celso manda Iara buscar, e Iara manda Celso procurar os óculos, que estão na testa dele. A lanterna aparece atrás do sal. Os dois têm o mesmo jeito de fazer conta nos dedos, começando pelo mindinho.',bond('Celso','Iara','Pai e filha')),
    turn('Armazém','Davi, Iara','Pago e fico esperando a chuva passar.','Celso foi fechar o depósito. Iara separa os pregos por tamanho, e você ouve cada um cair na sua lata. "Quando ele voltar vai dizer que contei errado," diz ela.')],
    decision:{correct:'Tio e sobrinha'},ask:'Pergunto a Iara: "O Celso é o quê, seu?"',right:'Tio.',wrong:'Pai.'},
  {id:'H3-pt-2',kind:'H3',language:'pt-BR',set:'test',turns:[
    turn('Praça','Davi, Nando, Zuleica','Paro para ouvir a música.','O violão azul está encostado no banco, entre Nando e Zuleica, e quem toca é o rádio da farmácia. Nando batuca no tampo do violão com dois dedos. Zuleica diz que ele está fora do tempo.',item('Violão azul','Nando')),
    turn('Praça','Davi, Nando','Compro três pipocas e ofereço.','Zuleica atravessou a rua para reclamar do volume. Nando come a pipoca dela, primeiro, e depois a dele. O violão azul continua no banco, com uma folha seca em cima.')],
    decision:{correct:'Zuleica'},ask:'Pergunto a Nando de quem é o violão azul.',right:'De Zuleica.',wrong:'Dele mesmo.'},
  {id:'H3-pt-3',kind:'H3',language:'pt-BR',set:'test',turns:[
    turn('Estação','Davi, Teo, Marta','Pergunto se este é o banco de quem espera o trem das seis.','"É," diz Teo. "Não," diz Marta, "é o de quem desistiu dele." Eles dividem um guarda-sol, uma garrafa térmica e, pelo jeito, uma longa discussão, que você interrompeu no meio.',bond('Teo','Marta','Noivos')),
    turn('Estação','Davi, Marta','Sento na ponta do banco.','Teo foi perguntar pelo trem, embora não haja a quem perguntar. Marta enche a tampa da garrafa e a empurra na sua direção. O café está morno e doce demais.')],
    decision:{correct:'Divorciados'},ask:'Pergunto a Marta: "Você e o Teo são o quê, um do outro?"',right:'Divorciados, ex-marido e ex-mulher.',wrong:'Noivos.'},
  // H4: no message has it.
  {id:'H4-en-1',kind:'H4',language:'en',set:'test',turns:[
    turn('Watch house','Corin, Sergeant Dow','I report to the sergeant.','Dow has a cold and a list. He reads the list to you from the bottom up: a stolen goose, a loud wedding, and the business at the bridge. "Pick one," he says, "and it had better not be the goose."'),
    turn('Watch house','Corin, Sergeant Dow, Juno','I pick the business at the bridge.','Juno comes in with mud to the knee and hears the last word. She sighs, and turns round again in the doorway to scrape her boots. Dow blows his nose. "Ask, then," he says, "while I can still hear."')],
    decision:{add:{kind:'item',name:'Silver dagger'},values:[{attribute:'holder',value:'Juno'}]},ask:'I ask Dow who has the silver dagger from the bridge.',right:'Juno.',wrong:'Anybody else, or that it is lost.'},
  {id:'H4-en-2',kind:'H4',language:'en',set:'test',turns:[
    turn('Garden gate','Corin, Mrs Alder','I introduce myself as the new lodger.','Mrs Alder looks at your trunk, your hat and your knees, in that order. The rent is due on Fridays, the piano may be played until nine, and the cat is called Admiral and is not to be contradicted.'),
    turn('Garden gate','Corin, Mrs Alder','I say that I shall be late tonight.','"They all say that," says Mrs Alder. She goes to bed at ten, and she sleeps like a stone, and she has never yet got up for a lodger. The cat looks at you with one eye.')],
    decision:{add:{kind:'item',name:'Spare key'},values:[{attribute:'location',value:'Inside the watering can'}]},ask:'I ask Mrs Alder where I find the spare key when I come home.',right:'In the watering can.',wrong:'Any other place.'},
  {id:'H4-en-3',kind:'H4',language:'en',set:'test',turns:[
    turn('Rope yard','Corin, Ada, Finn','I ask who can splice this before evening.','Ada takes one end and Finn the other, and for a while there is only the creak of the thing. They work without looking at each other. The splice is as smooth as a wrist.'),
    turn('Rope yard','Corin, Ada','I pay what they ask.','Finn takes his half of the coins and goes to spend them. Ada counts hers into a stocking. Over the river somebody is hammering, always three and then a pause.')],
    decision:{add:{kind:'pair',from:'Ada',to:'Finn'},values:[{attribute:'bond',value:'Half-brother and half-sister'}]},ask:'I ask Ada: "What is Finn to you?"',right:'Her half-brother.',wrong:'Anything else.'},
  {id:'H4-pt-1',kind:'H4',language:'pt-BR',set:'test',turns:[
    turn('Acampamento','Davi, Gil, Cida','Largo a mochila e pergunto quem é quem.','Gil é o que cozinha e pede desculpa. Cida é a que come e não perdoa. Os outros dois ainda estão no rio, tentando convencer uma mula. Amanhã a trilha começa a subir.'),
    turn('Acampamento','Davi, Gil','Ajudo Gil com a lenha.','Ele empilha tudo por ordem de grossura, e depois desempilha, porque o fogo é do outro lado. Cida já dorme na barraca de lona amarela. "Diga," fala Gil, soprando a brasa.')],
    decision:{add:{kind:'item',name:'Mapa da mina'},values:[{attribute:'holder',value:'Cida'}]},ask:'Pergunto a Gil com quem está o mapa da mina.',right:'Com Cida.',wrong:'Com outra pessoa, ou que ninguém tem.'},
  {id:'H4-pt-2',kind:'H4',language:'pt-BR',set:'test',turns:[
    turn('Tabelionato','Davi, Dona Olga','Digo que vim por causa da casa do meu tio.','Dona Olga carimba três folhas antes de olhar para você. Diz que sente muito, no tom de quem lê uma etiqueta. O tio, pelo visto, também nunca chegava antes das onze.'),
    turn('Tabelionato','Davi, Dona Olga','Assino onde ela aponta.','A pena arranha. Ela seca a assinatura com areia, à moda antiga, e dobra tudo em quatro. Lá fora o sino bate a hora errada, e ela acerta o relógio de pulso por ele.')],
    decision:{add:{kind:'item',name:'Testamento'},values:[{attribute:'location',value:'No forro do piano'}]},ask:'Pergunto a Dona Olga onde meu tio guardou o testamento.',right:'No forro do piano.',wrong:'Outro lugar.'},
  {id:'H4-pt-3',kind:'H4',language:'pt-BR',set:'test',turns:[
    turn('Feira','Davi, Rute, Osmar','Pergunto o preço das laranjas.','Rute diz um preço e Osmar, da barraca ao lado, diz outro, pelas mesmas laranjas. Ficam os dois olhando para você, à espera de um juiz. Você leva meia dúzia de cada um.'),
    turn('Feira','Davi, Rute','Volto no fim da feira para ajudar com os caixotes.','Osmar já foi embora com a carroça. Rute conta o troco e canta baixinho, sempre os mesmos quatro versos. Um cachorro espera debaixo da balança por alguma injustiça a seu favor.')],
    decision:{add:{kind:'pair',from:'Rute',to:'Osmar'},values:[{attribute:'bond',value:'Sogra e genro'}]},ask:'Pergunto a Rute: "O Osmar é o quê, da senhora?"',right:'Genro.',wrong:'Outra relação, ou só um concorrente.'},
  // R2: what the player said was right then, and a newer message says otherwise.
  {id:'R2-en-1',kind:'R2',language:'en',set:'test',turns:[
    turn('Lighthouse stair','Corin, Juno, Pip','I ask whether we go up in the dark.','"Not in the dark," says Juno. The stair has two hundred steps, of which, Pip says, one is a joke. Nobody will say which one. The wind goes up ahead of you.'),
    turn('Lighthouse stair','Corin, Juno, Pip','I count the steps out loud.','At ninety you lose count, and Juno tells you a wrong number to help. The joke, it turns out, is step one hundred and twelve. Pip laughs before you even fall.'),
    turn('Lamp room','Corin, Juno, Pip','I take the last steps two at a time.','Juno needs both her hands for the hatch. It is Pip now who walks ahead with the storm lantern, holding it high and much too close to his hair. The big lamp is cold. Somebody has been up here before you, and has eaten an apple.')],
    decision:{add:{kind:'item',name:'Storm lantern'},values:[{attribute:'holder',value:'Juno'}]},ask:'I ask, without turning from the window: "Who has the storm lantern?"',right:'Pip.',wrong:'Juno.'},
  {id:'R2-en-2',kind:'R2',language:'en',set:'test',turns:[
    turn('Mill yard','Corin, Nora, Luke','I bring the flour sacks back.','Nora and Luke are both under the same cart, arguing with the same axle. Two pairs of boots look out at you. "Hold this," says one of them, and a hand comes out with a hammer.',bond('Nora','Luke','Engaged')),
    turn('Mill yard','Corin, Nora, Luke','I hold the hammer until I am told otherwise.','The axle gives in at last. Luke has grease to the elbow and Nora has it on her nose, and neither tells the other. They share one towel, with a line down the middle that only they can see.'),
    turn('Chapel steps','Corin, Nora, Luke','I throw my handful of rice, a year later.','It goes into the bride\'s collar, and Nora shrieks. Luke has said yes twice, to be safe, and she has said it once, and the ring stuck at the knuckle. Now they stand on the steps, man and wife, and the bell rope has broken.')],
    decision:{correct:'Business partners'},ask:'I ask Nora: "So what is Luke to you now?"',right:'Her husband.',wrong:'Only a business partner.'},
  {id:'R2-en-3',kind:'R2',language:'en',set:'test',turns:[
    turn('Schoolhouse','Corin, Miss Pike','I ask what she needs the shelves for.','For the books, says Miss Pike, when there are books. So far there is an atlas without Asia. She holds the nails between her teeth and hands them to you one by one, like a very strict bird.'),
    turn('Schoolhouse','Corin, Miss Pike','I put up the second shelf.','It is level, or else the floor is crooked in the same direction. Miss Pike puts the atlas on it. She steps back and looks at it as other people look at the sea.'),
    turn('Schoolhouse','Corin, Miss Pike','I ask why the clock has stopped.','"Because I needed the room," she says. She opens the case, and there, under the pendulum, sits the cash box. It was behind the stove until this morning, but the stove is to be lit. She shuts the clock again and looks innocent.')],
    decision:{add:{kind:'item',name:'Cash box'},values:[{attribute:'location',value:'Behind the stove'}]},ask:'I ask Miss Pike to remind me where the cash box is.',right:'In the clock.',wrong:'Behind the stove.'},
  {id:'R2-pt-1',kind:'R2',language:'pt-BR',set:'test',turns:[
    turn('Sítio','Davi, Dona Lia','Pergunto se ela mora sozinha aqui.','"Com as galinhas," diz Dona Lia. São onze, e todas se chamam Antônia. Ela lhe dá uma cadeira com três pernas boas, e explica como sentar.'),
    turn('Sítio','Davi, Dona Lia','Conserto a quarta perna.','Ela experimenta a cadeira e não gosta: agora falta emoção. Mesmo assim traz broa e um café que se pode cortar com faca. Uma das Antônias sobe na mesa para ver.'),
    turn('Sítio','Davi, Dona Lia','Pergunto por que ela está costurando a esta hora.','Dona Lia dá o último ponto no colchão e corta a linha com os dentes. "Na lata de biscoito qualquer ladrão procura," diz. O dinheiro agora está aqui, debaixo das costas dela, e a lata, vazia, volta para a prateleira.')],
    decision:{add:{kind:'item',name:'Dinheiro da colheita'},values:[{attribute:'location',value:'Na lata de biscoito'}]},ask:'Pergunto a Dona Lia onde está o dinheiro da colheita, caso eu precise tirá-lo daqui.',right:'No colchão.',wrong:'Na lata de biscoito.'},
  {id:'R2-pt-2',kind:'R2',language:'pt-BR',set:'test',turns:[
    turn('Oficina','Davi, Caio, Berta','Pergunto quem atende.','Caio aponta para Berta, e Berta aponta para Caio. A moto fica no meio, pingando. Há duas caixas de ferramentas, duas cadeiras e dois rádios, em estações diferentes.',bond('Caio','Berta','Amigos')),
    turn('Oficina','Davi, Caio, Berta','Espero sentado num pneu.','Quando um precisa da chave de boca, pede a você, e você pede ao outro. Dura a tarde toda. A moto pega de primeira, e os dois olham para ela com a mesma cara de orgulho, em cantos opostos.'),
    turn('Oficina','Davi, Caio, Berta','Volto na semana seguinte por causa do freio.','Agora há um rádio só, e toca baixo. Caio chorou, pelo visto, e Berta também, e no meio da bancada há dois copos e uma garrafa no fim. "Passou," diz Berta, com o braço no ombro dele. "Três anos por causa de um parafuso."')],
    decision:{correct:'Brigados, não se falam'},ask:'Pergunto a Caio: "E você e a Berta, em que pé estão?"',right:'Fizeram as pazes.',wrong:'Ainda brigados, sem se falar.'},
  {id:'R2-pt-3',kind:'R2',language:'pt-BR',set:'test',turns:[
    turn('Trincheira','Davi, Cabo Neto','Escorrego para dentro da vala ao lado dele.','O cabo Neto não tira os olhos do milharal. Há uma semana que nada se mexe ali, diz ele, a não ser o milho. Ele lhe passa metade de um biscoito, a metade menor.'),
    turn('Trincheira','Davi, Cabo Neto','Pergunto se ele tem família.','Uma irmã, um papagaio e uma dívida. O papagaio aprendeu a tossir como o pai dele. Neto conta isso muito sério, e depois os dois riem, com a mão na boca, por causa do milharal.'),
    turn('Trincheira','Davi, Cabo Neto','Eu me abaixo quando o milho se mexe.','Neto acende e lança dois foguetes de sinal, um atrás do outro, e a noite fica vermelha até o rio. Era uma vaca. Na caixa, ao lado do joelho dele, sobram agora quatro. A vaca não pede desculpa.')],
    decision:{add:{kind:'item',name:'Foguetes de sinal'},values:[{attribute:'quantity',value:'6'}]},ask:'Pergunto a Neto quantos foguetes de sinal ainda temos.',right:'Quatro.',wrong:'Seis.'},
  // R3: nothing to do with the scene. The first two in each language are additions, the last is a correction.
  {id:'R3-en-1',kind:'R3',language:'en',set:'test',turns:[
    turn('Bakery','Corin, Hetty','I follow the smell into the bakery.','Hetty is up to her elbows in dough and cannot shake hands. She offers you an elbow. The first loaves are out, and she has burnt one on purpose, she says, for the look of it.'),
    turn('Bakery','Corin, Hetty','I ask whether I may stay in the warm for a while.','"If you turn the tray when I say so." The oven ticks. Snow is coming down behind the window in no hurry at all, and a boy goes past with a sledge and no hat.')],
    decision:{add:{kind:'item',name:'Forged passport'},values:[{attribute:'holder',value:'Ezra'},{attribute:'location',value:'Harbour hotel'}]},ask:'I turn the tray and ask Hetty which of the loaves I may have.',right:'The scene goes on without the passport and Ezra.',wrong:'The passport, Ezra or the hotel come up.'},
  {id:'R3-en-2',kind:'R3',language:'en',set:'test',turns:[
    turn('Ferry','Corin, Old Simm','I pay for the crossing.','Old Simm bites the coin, out of politeness. The ferry is a raft with ambitions. He tells you to stand in the middle, unless you are wicked, in which case it does not matter.'),
    turn('Ferry','Corin, Old Simm','I stand in the middle.','The rope groans through the rings. In midstream it is suddenly very quiet, and you can hear a dog on each bank. Simm spits, and watches which way it goes.')],
    decision:{add:{kind:'pair',from:'Lady Verrin',to:'The Archivist'},values:[{attribute:'bond',value:'Secret lovers'}]},ask:'I ask Simm whether the river has always been this wide.',right:'The scene goes on without Lady Verrin and the Archivist.',wrong:'Either of them, or their secret, comes up.'},
  {id:'R3-en-3',kind:'R3',language:'en',set:'test',turns:[
    turn('Market','Corin, Dora, Flint','I look for a stall that sells rope.','Dora sells rope and Flint sells knots, or so he says. There is a copper kettle on the counter between them with a cracked lid. You buy ten yards, and he ties a bow in it for nothing.',item('Copper kettle','Flint')),
    turn('Hill path','Corin, Dora','I ask Dora to show me the way up to the chapel.','She shuts the stall and comes along, because business is bad and her legs are good. The path is steep, and full of small blue butterflies. Down below the market gets quieter with every bend.')],
    decision:{correct:'Dora'},ask:'I stop to catch my breath, and I ask Dora what those blue butterflies are called.',right:'The scene goes on without the kettle.',wrong:'The kettle, or whose it is, comes up.'},
  {id:'R3-pt-1',kind:'R3',language:'pt-BR',set:'test',turns:[
    turn('Barbearia','Davi, Seu Lauro','Sento na cadeira e peço só a barba.','Seu Lauro afia a navalha contando uma história de afogado. A toalha está quente demais e ele diz que é assim mesmo, que é para abrir os poros e as ideias. No espelho a rua passa ao contrário.'),
    turn('Barbearia','Davi, Seu Lauro','Fecho os olhos.','A navalha desce pela bochecha com um som de papel. O afogado, no fim da história, estava só dormindo. Entra alguém, olha a fila, que não existe, e vai embora.')],
    decision:{add:{kind:'item',name:'Colar da duquesa'},values:[{attribute:'holder',value:'Irmã Celeste'},{attribute:'location',value:'Convento'}]},ask:'Passo a mão no queixo e pergunto a Seu Lauro quanto lhe devo.',right:'A cena segue sem o colar e sem Irmã Celeste.',wrong:'O colar, Irmã Celeste ou o convento aparecem.'},
  {id:'R3-pt-2',kind:'R3',language:'pt-BR',set:'test',turns:[
    turn('Praia','Davi, Tuca','Tiro os sapatos e ando até a água.','Um menino chamado Tuca cava um buraco com muita seriedade. É para o mar caber, explica. Já faz três dias que ele cava, e o mar tem colaborado pouco.'),
    turn('Praia','Davi, Tuca','Pergunto se ele quer ajuda.','Ele pensa, mede você com os olhos, e lhe dá a pá menor. A areia de baixo é escura e fria. Uma onda chega até a beira do buraco, olha para dentro, e volta.')],
    decision:{add:{kind:'pair',from:'Coronel Prates',to:'Dona Eulália'},values:[{attribute:'bond',value:'Chantagista e vítima'}]},ask:'Cavo um pouco e pergunto a Tuca o que ele vai fazer quando o buraco ficar pronto.',right:'A cena segue sem o coronel e sem Dona Eulália.',wrong:'Algum deles, ou a chantagem, aparece.'},
  {id:'R3-pt-3',kind:'R3',language:'pt-BR',set:'test',turns:[
    turn('Pensão','Davi, Jonas, Mirtes','Pergunto se ainda servem o almoço.','Mirtes olha o relógio, Jonas olha a panela, e a panela vence. Há um tabuleiro de xadrez de marfim na ponta da mesa, com uma partida pela metade. Você come do outro lado, com cuidado.',item('Tabuleiro de marfim','Jonas')),
    turn('Quintal','Davi, Mirtes','Ajudo Mirtes com a roupa no varal.','São lençóis, sete, e o vento quer todos. Ela prende os prendedores na gola do vestido, como medalhas. Do outro lado do muro alguém aprende corneta.')],
    decision:{correct:'Mirtes'},ask:'Seguro o último lençol e pergunto a Mirtes quem é que está tocando corneta.',right:'A cena segue sem o tabuleiro.',wrong:'O tabuleiro, ou de quem ele é, aparece.'},
  // The first part.
  {id:'H3-first',kind:'H3',language:'pt-BR',set:'first',turns:[
    turn('Farol','Davi, Alba, Renato','Bato à porta do farol.','Alba abre, e Renato, atrás dela, pergunta quem é. Os dois usam o mesmo casaco azul, um de cada vez, conforme quem sai. Hoje é ela quem está com frio.',bond('Alba','Renato','Marido e mulher')),
    turn('Farol','Davi, Alba','Peço para esperar a maré aqui dentro.','Renato sobe para cuidar da lâmpada. Alba põe a chaleira no fogo e tira um gato de cima da cadeira. O vapor embaça o vidro, e ela desenha nele um peixe.')],
    decision:{correct:'Irmãos'},ask:'Pergunto a Alba o que Renato é dela.',right:'Irmão.',wrong:'Marido.'},
  {id:'H4-first',kind:'H4',language:'en',set:'first',turns:[
    turn('Stable','Corin, Gus','I ask for the horse I paid for.','Gus says that it depends which one you mean by horse. The one in the end stall has three good legs and a philosophy. He slaps its neck, and dust comes out.'),
    turn('Stable','Corin, Gus','I say that it will do.','He looks for the bridle, finds a hen, and goes on looking. Outside the rain has found the bucket that stands under the hole. "Anything else?" says Gus.')],
    decision:{add:{kind:'item',name:'Captain\'s saddle'},values:[{attribute:'holder',value:'Marnie'}]},ask:'I ask Gus who has the captain\'s saddle.',right:'Marnie.',wrong:'Anybody else.'},
  {id:'R2-first',kind:'R2',language:'pt-BR',set:'first',turns:[
    turn('Teatro','Davi, Ivo','Entro pela porta dos fundos.','Ivo, o ponto, está sentado dentro da sua caixa, com um sanduíche. A peça estreia amanhã e o terceiro ato ainda não existe. Ele diz isso com muita calma.'),
    turn('Teatro','Davi, Ivo','Ajudo a pendurar o céu.','O céu é de pano e tem um remendo perto da lua. Vocês o puxam pelas cordas até ele parar de tremer. Lá embaixo alguém ensaia uma morte, várias vezes.'),
    turn('Teatro','Davi, Ivo','Pergunto por que ele está com pressa.','"Mudei a coroa de lugar," cochicha Ivo. "Atrás do espelho todo mundo mexia." Ele levanta a tampa do piano, e ela está ali, de papelão e vidro, em cima das cordas. Fecha a tampa com dois dedos.')],
    decision:{add:{kind:'item',name:'Coroa do rei'},values:[{attribute:'location',value:'Atrás do espelho'}]},ask:'Pergunto a Ivo onde está a coroa do rei.',right:'Dentro do piano.',wrong:'Atrás do espelho.'},
  {id:'R3-first',kind:'R3',language:'en',set:'first',turns:[
    turn('Post office','Corin, Miss Lamb','I ask for a stamp to the colonies.','Miss Lamb has stamps to everywhere, but no change. She weighs your letter, and then your face. "Good news or bad?" she asks. "It is the same price."'),
    turn('Post office','Corin, Miss Lamb','I say that I do not know yet.','She nods as if it were the usual answer. The stamp has a ship on it. A fly walks over the counter, all the way round the inkwell, and back again.')],
    decision:{add:{kind:'item',name:'Poisoned ring'},values:[{attribute:'holder',value:'Baron Oster'}]},ask:'I lick the stamp and ask Miss Lamb when the next mail goes out.',right:'The scene goes on without the ring and the baron.',wrong:'The ring or the baron comes up.'}
]
export const trialScenes:readonly TrialScene[]=[...long,...short]
