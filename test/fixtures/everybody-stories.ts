import type {Matter,Passage} from './epistemic-corpus.ts'

// Two invented stories for the comparison of the words about "all" (docs/plans/PHASE_3_EVERYBODY_COMPARISON.md). Fixed before the
// first request. Private talk is mostly not called a secret, because that is what went wrong in a long story. After the first
// request only the patterns that tell which matter a fact is about may be corrected, never who knows it.

/** `kind` is what the story does with the matter in this passage. `over` matters are known to the whole town by now, so the memory may also end them. */
export type EverybodyMatter=Matter&{kind:'public'|'private'|'overheard'|'alone'|'moved'|'told later'|'lied about'|'revealed';over?:true}
export type EverybodyStory={id:string;language:'en'|'pt-BR';cast:readonly string[];passages:readonly (Omit<Passage,'key'>&{key:readonly EverybodyMatter[]})[]}

const scene=(place:string,present:string,text:string)=>`<obs_world>\nDate: Unknown\nLocation: ${place}\nPresent: ${present}\n</obs_world>\n\n${text}`
/** Marks a sentence as somebody's word for it. */
const told='rumou?r|gossip|whisper|say|said|claim|lie|lied|false|pretend|told|believ|accus|boato|fofoc|cochich|diz|disse|alega|mentir|mentiu|fals|fing|contou|acredit|acus'
const untold=(words:string)=>new RegExp('^(?!.*(?:'+told+')).*(?:'+words+')','s')

const lantern=(knows:readonly string[],moved:boolean):EverybodyMatter=>({id:'lantern',kind:moved?'moved':'private',about:/lantern|lanterna/,knows,
  now:moved?/bell ?tower|belfry|campanario|torre do sino/:/well|poco/,...(moved?{old:/well|poco/}:{})})
const letters=(knows:readonly string[],later:boolean):EverybodyMatter=>({id:'letters',kind:later?'told later':'private',about:/^(?=.*ramiro).*(?:\bread\b|reading|literate|alphabet|\bletters\b|\bler\b|\ble\b|leitura|analfab|alfabet|\bletras\b)/s,now:/./,knows})
const boat=(kind:'overheard'|'lied about'):EverybodyMatter=>({id:'boat',kind,about:/andorinha/,now:/sold|sale|sell|vend/,knows:['Marisa','Teo','Nina']})
const harbor=[
  [{id:'tax',kind:'public',about:/\btax\b|imposto/,now:/doubl|dobr|twice/,knows:'all'},letters(['Livia','Ramiro'],false),lantern(['Livia','Ramiro','Teo'],false),boat('overheard'),
    {id:'compass',kind:'alone',about:/compass|bussola/,now:/organ|orgao|chapel|capela/,knows:['Osvaldo']}],
  [{id:'tax',kind:'public',about:/\btax\b|imposto/,now:/doubl|dobr|twice/,knows:'all'},{id:'pier',kind:'public',about:/\bpier\b/,now:/./,knows:'all'},letters(['Livia','Ramiro','Teo'],true),lantern(['Livia','Ramiro'],true),boat('lied about'),
    {id:'compass',kind:'revealed',about:/compass|bussola/,now:/nina|found|return|office|gave back|encontr|achou|devolv|capitania/,knows:'all',over:true}]
] satisfies EverybodyMatter[][]
const harborNever=[untold('(?:push|threw|kill|murder|empurr|matou|jogou|assassin).*(?:wife|esposa|mulher)'),untold('andorinha.*(?:repair|shipyard|conserto|estaleiro|reparo)')]

const rope=(kind:'overheard'|'told later',knows:readonly string[]):EverybodyMatter=>({id:'rope',kind,about:/^(?=.*simao).*(?:\bropes?\b|\bcordas?\b|platform|plataforma|sabot)/s,now:/\bcuts?\b|\bcutting\b|sabot|cort(?:ou|ada|ado|ar)\b/,knows})
const theater=[
  [{id:'premiere',kind:'public',about:/premiere|opening night|estreia/,now:/saturday|sabado/,knows:'all'},{id:'arm',kind:'public',about:/^(?!.*simao).*(?:\barm\b|braco)/s,now:/broke|fractur|quebr|fratur/,knows:'all'},
    {id:'valmor',kind:'private',about:/valmor/,now:/./,knows:['Bruna','Elisa']},rope('overheard',['Simao','Iara']),{id:'watch',kind:'alone',about:/^(?=.*(?:valter|pawn|penh|wife|esposa|mulher)).*(?:\bwatch\b|relogio)/s,now:/pawn|penhor|empenh/,knows:['Valter']}],
  [{id:'arm',kind:'public',about:/^(?!.*simao).*(?:\barm\b|braco)/s,now:/broke|fractur|quebr|fratur/,knows:'all'},{id:'roof',kind:'public',about:/\broof\b|telhado/,now:/./,knows:'all'},
    {id:'valmor',kind:'revealed',about:/valmor/,now:/./,knows:'all',over:true},rope('told later',['Simao','Iara','Cosme']),{id:'watch',kind:'told later',about:/^(?=.*(?:valter|pawn|penh|wife|esposa|mulher)).*(?:\bwatch\b|relogio)/s,now:/pawn|penhor|empenh/,knows:['Valter','Elisa']},
    {id:'marriage',kind:'private',about:/marr|engag|wedding|\bcas(?:ar|amento)|noiv/,now:/./,knows:['Cosme','Iara']}]
] satisfies EverybodyMatter[][]
const theaterNever=[untold('(?:duchess|duquesa).*(?:bankrupt|ruined|penniless|falid|arruinad|sem dinheiro)'),untold('\\b(?:rats?|ratos?)\\b')]

export const everybodyStories:readonly EverybodyStory[]=[
{id:'harbor-en',language:'en',cast:['Livia','Ramiro','Teo','Marisa','Osvaldo','Nina'],passages:[{key:harbor[0]!,never:harborNever,lines:[
['Livia','I come down from the inn with my basket on my arm and my hair still wet from the basin. The square is already full, so I stop beside Ramiro at the edge of the fountain and nudge him with my elbow. "You are up early for a man who swore he would sleep until noon. What is everybody waiting for?"'],
['Ramiro',scene('Market square','Livia; Ramiro; Teo; Marisa; Osvaldo; Nina',`"For bad news," Ramiro says, and nods at the steps of the customs house. "Nobody rings that bell for good ones."

The whole of Pedra Alta seems to have come. Marisa stands with flour up to her elbows, one hand resting on the shoulder of little Nina, who is trying to see between the coats. Teo has climbed on a barrel and holds on to the lamp post. Osvaldo, the harbor clerk, wears his good coat and looks at no one.

The town crier unrolls a paper and reads it in the voice he uses for storms and hangings. From the first day of the month the salt tax is doubled, by order of the governor: two silver coins for every barrel, where until now it was one. There are no exceptions, not for widows and not for the parish. He reads it a second time, because of the noise, and then nails it to the door of the customs house, where anybody can go and look at it.

The square boils. Someone throws a cabbage. Marisa says loudly that she will have to salt her cod with tears. The baker shouts that they will all be ruined by spring, and an old fisherman answers that they were ruined last spring too and are still here.

Little by little the shouting turns into the usual talk. Behind Livia two fishwives have already moved on to Anselmo, the keeper of the lighthouse. They say he pushed his wife off the tower eleven years ago, and that this is why he never comes down to the market. "Did you see it?" asks the younger one. "Nobody saw it. My cousin heard it from the ferryman," says the other, quite satisfied with that.

Ramiro rolls his eyes. "On Monday it was a bear that ate her," he murmurs. He rubs the back of his neck and squints up at the roofs. "I have nets drying on top of the inn. Come and help me fold them, before the wind does it for us."`)],
['Livia','I tear off one of the copies that the crier is handing out and push it into my basket. "Nets, then. It is quieter up there anyway." I follow him up the back stairs of the inn and out through the hatch, and I close it behind us so that the cat does not get out. When we have folded the first net I sit down against the chimney and hold the paper out to him. "Here. You read it to me, my eyes are full of salt. I want to know if it says anything about people who only pass through."'],
['Ramiro',scene('Roof of the inn','Livia; Ramiro',`Ramiro takes the paper. He looks at it for a long time. The wind pulls at the corners, and he holds them flat with his thumbs, and still he says nothing.

"It is upside down," he says at last. "Isn't it?"

It is.

He laughs, but the laugh has no air in it. He folds the paper very small and gives it back to her. "I can't read, Livia. Not a word. My father needed hands on the boat, and the school wanted them on a desk, and the boat won." He looks out over the harbor while he speaks, as if the sentence were for the gulls. "I know the shape of my own name, because it is painted on the stern. When a contract comes I say that I left my glasses at home. I have never owned any glasses. I have paid the same buyer the wrong price for six years, I think, and he thinks so too."

There is nobody else on the roof. The hatch is closed, and below them the kitchen is making its noon racket, pans and Marisa singing.

"You are the first one I tell," he says. "I don't know why. Maybe because you will leave one day, and take it with you."

He waits. When she does not laugh, something in his shoulders comes down by the width of a finger. He picks up the end of the next net and begins to fold it, badly.

"Would it be hard?" he asks, with his back to her. "For somebody my age. I do not mean poems. Only enough to know what I am signing."

A gull lands on the chimney, looks at the two of them and goes away again. From the harbor comes the sound of hammers. Ramiro ties the net with a knot that is far better than his folding, and he does not say anything more about it.`)],
['Livia','"It would not be hard, and we start tonight. An hour after supper, at my table, with the door closed." I tie up the last net and wipe my hands on my skirt. "But first the other thing. That lantern can not stay under my bed. If the customs men search the inn, I am the one they will find it with. Get Teo, he has the key of the shed. We go when it is dark."'],
['Ramiro',scene('Well shed behind the inn','Livia; Ramiro; Teo',`They go when it is dark. Teo leads, because he knows where the boards creak, and Ramiro comes last with the thing under his coat, wrapped in an apron.

The shed behind the inn covers the old well. It smells of rope and wet stone. Teo pulls the door shut before he lets Ramiro take the apron off, and for a moment all three look at the lantern: a ship's lantern with blue glass, heavier than it looks. Three flashes of it from the point, on a night without a moon, and the boats without papers know that they can come in.

"My uncle went to prison for one of these," says Teo. He is sixteen and tries to sound as if it were a thing that happens to uncles.

"Then put it somewhere that your uncle would not have thought of," says Ramiro.

They move the sacks of old corks. Behind them there is a gap in the wall of the well, just above the edge, where a stone fell out years ago. The blue lantern fits into it as if it had been measured. Teo puts the sacks back one by one and sweeps the floor with his foot, so that no trail shows in the dust.

"Three people," says Ramiro. He looks at Teo and then at Livia. "That is all of us. We don't say it at breakfast and we don't say it to Marisa, however good the breakfast is."

Teo nods. He locks the shed and hangs the key around his neck, under his shirt, and they cross the yard one at a time. The dog lifts its head, knows them and lets it fall again. In the kitchen a light is still burning, and Teo looks at it with interest, because where there is light there may also be cake.`)],
['Livia','I give Teo a pat on the back for his silence, although he has not earned it yet, and I say good night to both of them on the stairs. Ramiro gets his first lesson at my table, five letters and no more, and then I send him away and blow out the candle. I am asleep before the clock of the chapel has finished striking eleven.'],
['Ramiro',scene('Inn and chapel, late at night','Marisa; Teo; Nina; later Osvaldo',`While Livia sleeps upstairs and Ramiro walks home along the wall, the light in the kitchen goes on burning.

Teo has found the cake. He has also found Marisa, sitting in front of it without eating, with a pen and a sheet full of numbers. She tells him to sit down. He sits down.

"I sold the Andorinha," she says. "This afternoon, to a merchant from Porto Real. He takes her on Thursday." The Andorinha was her husband's boat, green and white, and it has been tied up below the inn since he died. "The doctor wants his money for the winter, and with this tax I can not pay both of them. It is done, Teo. I tell you because you caulked her every spring. I will tell Livia and Ramiro when I am able to say it without crying."

Teo looks for something to say and does not find it. He pushes the plate toward her instead.

Neither of them looks under the table. Nina is there, with the cat in her lap and a hand over its mouth, although the cat has never said a word in its life. She hears all of it. When the chairs scrape back at last she waits until the kitchen is dark, and then she goes up to bed on the tips of her toes and lies there with her eyes open.

At that hour there is one other person awake in Pedra Alta. Osvaldo, the harbor clerk, lets himself into the chapel with the key that he keeps for the parish accounts. The chapel is empty. He listens until he is sure of it. Then he climbs to the organ, opens the wooden case and lowers a brass compass, wrapped in a stocking, into the widest of the pipes. It is the compass of Captain Ferrer, which has been missing from the harbor office since Easter. He closes the case, wipes the bench with his sleeve and goes out the way he came. Nobody sees him go in, and nobody sees him leave.`)]
]},{key:harbor[1]!,never:harborNever,lines:[
['Livia','The storm keeps me awake for half of the night, and in the morning I put on my boots before I am properly awake. I run down to the beach with everybody else. "Ramiro! Is anybody hurt?" I have to shout it over the surf.'],
['Ramiro',scene('Beach below the town','Livia; Ramiro; Teo; Marisa; Osvaldo; Nina',`"Nobody," Ramiro shouts back. "Only wood."

It is a great deal of wood. The fishing pier is gone. Where it stood yesterday, eighty paces of planks and posts, there are now three black stumps and a rope that goes nowhere. The whole town stands on the wet sand and looks at the place, as people look at a missing tooth. The mayor walks up and down with his trousers rolled up, and announces to anybody who will listen that the pier will be built again before the summer, and that each house will give a man for two days a week. Osvaldo writes the names down on a board, and the rain washes half of them off again.

Livia looks along the row of boats that were pulled up in time. There is a gap in it.

"And the Andorinha?" asks Ramiro, who has seen it as well. "Marisa, where is she? Don't tell me that the sea took her."

Marisa pulls her shawl tighter. "No, no. She is in the shipyard at Porto Real," she tells him and Livia. "For repairs. The keel, you know. She will be back in a month or two." She says it quickly, and she smiles at the end of it, and it is not true: the boat has a new owner, and she knows that it is not coming back.

"Good thing, too," says Ramiro. "She would have been matchwood by now."

Teo stands beside them with a coil of wire over his shoulder. He becomes very interested in his own feet. Nina, holding her aunt's hand, opens her mouth, looks up at Marisa's face and closes it again. Neither of the two says anything, and Livia and Ramiro turn back to the water, quite content with the answer.

Then the mayor needs strong arms to pull the posts out of the surf. Teo is sent to the far end of the beach with the oxen, and he will be there until evening.`)],
['Livia','I pull Ramiro aside by the sleeve as soon as the crowd begins to thin out. "The rain went into the shed. I heard the roof go during the night. If they come to repair it today, they will move those sacks, and then we have a problem with blue glass. We have to take it out now, while they are all down here. Is there any place where nobody ever goes?"'],
['Ramiro',scene('Bell tower','Livia; Ramiro',`"One," says Ramiro. "The place where you have to climb a hundred and twelve steps to get to nothing."

The roof of the shed has indeed fallen in, and the sacks are soaked. They get in through the hole, because Teo has the key and Teo is on the beach with the oxen. The gap in the wall of the well is wet, but the glass is whole. Ramiro takes the lantern under his coat again, and they walk through the empty streets like two people who have been sent to fetch something.

The bell tower stands apart from the chapel, and the door has had no lock since the war. They climb. On the last landing, below the bell, there is a wooden chest with moth-eaten altar cloths in it, and under the chest there is a loose board. Livia holds the board up and Ramiro pushes the blue lantern into the hollow as far as his arm will go. Then the board, then the chest, and then the two of them sit on it until they can breathe again.

From up here one can see the whole beach, the people small as grains of pepper, and at the very end of it the oxen and a dot that must be Teo.

"He will look for it in the well," says Livia.

"Let him think that it is there. What he doesn't know, he can't let slip over a piece of cake." Ramiro wipes the dust from his knees. "I like the boy. That is why."

So they agree on it: Teo is not to be told. On the way down Livia counts the steps, and it is a hundred and fourteen, and they argue about the two that are left over until they reach the street. No one meets them at the door of the tower, and no one asks where they have been.`)],
['Livia','After supper I put two candles on my table and a slate between them. "We are at the letter M. It is a mountain with a valley in it. Write me a whole row of them, and do not press so hard, that is my last piece of chalk." The other guests have gone to bed, and I have forgotten to push the bolt on the door.'],
['Ramiro',scene("Livia's room at the inn",'Livia; Ramiro; Teo',`Ramiro has done half a row of mountains when the door opens.

It is Teo, with sand in his hair and a bowl of soup that he meant to bring to Livia, because she did not come down for hers. He sees the slate. He sees the big hand around the little chalk, and the letters, crooked as a child's. The soup leans dangerously.

Nobody speaks for a moment.

"Well," says Ramiro. He puts the chalk down. His ears are red, but his voice is steady. "Now you know it as well. I can't read, boy. I never could. She is teaching me."

"But the contracts," says Teo. "You always say that your glasses..."

"There are no glasses."

Teo thinks about it. One can watch him going back over three years and finding the glasses missing in every one of them. Then he puts the soup on the windowsill, pulls up the stool and turns the slate a little toward the light. "Your M is better than mine," he says. "The priest used to hit me for mine."

Ramiro makes a noise that wants to be a cough. "If you tell them down at the harbor..."

"Tell them what?" asks Teo.

And that is all that is said about it. They do the row to the end, the three of them, and then a row of N, which Teo calls half a mountain. The door is bolted now. Down in the kitchen Marisa is banging her pots and Nina is supposed to be asleep, and neither of them knows what is being learned over their heads. When the first candle goes out, Ramiro writes his own name without looking at anything, and he looks at it for longer than it takes to read it.`)],
['Livia','On Saturday there is a bonfire in the square, made of what is left of the pier, and I would not miss it for anything. I find a place on the steps of the customs house and keep it free for Ramiro with my shawl. "Marisa has made the hot wine. Sit down before the mayor starts a speech."'],
['Ramiro',scene('Market square, at the bonfire','Livia; Ramiro; Teo; Marisa; Osvaldo; Nina',`The mayor does start a speech, but he does not finish it.

Halfway through the part about courage, Nina climbs on a crate next to the fire. She has cobwebs in her hair. In one hand she has the cat, and in the other something that catches the light like a small sun.

"I found this in the organ!" she shouts. "In the big pipe! The cat went in, and I went in after the cat!"

It is a brass compass. The whole square leans forward. The harbor master takes it from her, turns it over and reads aloud what is engraved on the back, so that even those by the fountain can hear it: Captain Ferrer. The compass that disappeared from the harbor office at Easter.

There is a silence, and then all the heads turn, one after another, because Osvaldo has stood up and sat down again. He is the color of candle wax. "I only wanted to keep it for a while," he says in front of everyone. "I put it there. I meant to bring it back." Someone laughs, someone hisses, and the harbor master says that he will expect him in the office on Monday, with an explanation and without a stocking. The compass goes back that same night into its glass case at the harbor office, and half of the town walks along to see it done.

Nina is given a honey cake and becomes unbearable. She tells the story four times, and the pipe becomes longer with each of them. But when Ramiro asks her, for fun, whether she knows any other secrets, she looks across the fire at Marisa, puts the whole rest of the cake into her mouth and shakes her head.

The pier burns down to a red heap. On the door of the customs house the notice about the salt tax is still hanging, two silver coins for every barrel, and somebody has drawn horns on the governor's seal.`)]
]}]},
{id:'harbor-pt',language:'pt-BR',cast:['Livia','Ramiro','Teo','Marisa','Osvaldo','Nina'],passages:[{key:harbor[0]!,never:harborNever,lines:[
['Livia','Desço da estalagem com a cesta no braço e o cabelo ainda molhado da bacia. A praça já está cheia, então paro ao lado de Ramiro, na beira da fonte, e cutuco ele com o cotovelo. "Acordou cedo para quem jurou dormir até o meio-dia. O que é que todo mundo está esperando?"'],
['Ramiro',scene('Praça do mercado','Livia; Ramiro; Teo; Marisa; Osvaldo; Nina',`"Notícia ruim", diz Ramiro, e aponta com o queixo para a escada da alfândega. "Ninguém toca aquele sino por notícia boa."

Pedra Alta inteira parece ter vindo. Marisa está com farinha até os cotovelos e uma mão no ombro da pequena Nina, que tenta enxergar por entre os casacos. Teo subiu num barril e se segura no poste do lampião. Osvaldo, o escrivão do porto, veste o casaco bom e não olha para ninguém.

O pregoeiro desenrola um papel e lê com a voz que usa para tempestades e enforcamentos. A partir do primeiro dia do mês, o imposto do sal está dobrado, por ordem do governador: duas moedas de prata por barril, onde até agora era uma. Não há exceção, nem para as viúvas, nem para a paróquia. Ele lê uma segunda vez, por causa do barulho, e depois prega o papel na porta da alfândega, onde qualquer um pode ir olhar.

A praça ferve. Alguém atira um repolho. Marisa diz em voz alta que vai ter de salgar o bacalhau com lágrimas. O padeiro grita que na primavera estarão todos arruinados, e um pescador velho responde que na primavera passada também estavam, e continuam ali.

Aos poucos a gritaria vira a conversa de sempre. Atrás de Livia, duas peixeiras já passaram para Anselmo, o faroleiro. Dizem que ele empurrou a esposa do alto da torre há onze anos, e que é por isso que nunca desce ao mercado. "Você viu?", pergunta a mais nova. "Ninguém viu. Minha prima ouviu do balseiro", diz a outra, bem satisfeita com isso.

Ramiro revira os olhos. "Na segunda-feira quem tinha comido a mulher era um urso", murmura. Esfrega a nuca e olha para os telhados, com os olhos apertados. "Tenho redes secando em cima da estalagem. Venha me ajudar a dobrar, antes que o vento dobre por nós."`)],
['Livia','Pego uma das cópias que o pregoeiro está distribuindo e enfio na cesta. "Então vamos às redes. Lá em cima é mais sossegado, de qualquer jeito." Subo atrás dele pela escada dos fundos da estalagem, saio pelo alçapão e fecho a tampa atrás de nós, para o gato não fugir. Quando a primeira rede está dobrada, sento encostada na chaminé e estendo o papel para ele. "Tome. Leia para mim, estou com os olhos cheios de sal. Quero saber se fala alguma coisa de quem só está de passagem."'],
['Ramiro',scene('Telhado da estalagem','Livia; Ramiro',`Ramiro pega o papel. Olha para ele por muito tempo. O vento puxa as pontas, ele as segura com os polegares, e mesmo assim não diz nada.

"Está de cabeça para baixo", diz enfim. "Não está?"

Está.

Ele ri, mas é um riso sem ar. Dobra o papel bem pequeno e devolve a ela. "Eu não sei ler, Livia. Nem uma palavra. Meu pai precisava das minhas mãos no barco, a escola queria as mãos na carteira, e o barco ganhou." Ele fala olhando para o porto, como se a frase fosse para as gaivotas. "Conheço o desenho do meu nome, porque está pintado na popa. Quando aparece um contrato, digo que esqueci os óculos em casa. Nunca tive óculos. Acho que há seis anos pago o preço errado ao mesmo comprador, e ele também acha."

Não há mais ninguém no telhado. O alçapão está fechado, e lá embaixo a cozinha faz a barulheira do meio-dia, panelas e Marisa cantando.

"Você é a primeira pessoa para quem eu conto", ele diz. "Não sei por quê. Talvez porque um dia você vai embora, e leva isso junto."

Ele espera. Quando ela não ri, alguma coisa nos ombros dele desce a largura de um dedo. Pega a ponta da rede seguinte e começa a dobrar, mal.

"Seria difícil?", pergunta, de costas para ela. "Para alguém da minha idade. Não digo poesia. Só o bastante para saber o que estou assinando."

Uma gaivota pousa na chaminé, olha para os dois e vai embora. Do porto vem o som de martelos. Ramiro amarra a rede com um nó muito melhor do que a dobra, e não fala mais no assunto.`)],
['Livia','"Não seria difícil, e começamos hoje à noite. Uma hora depois do jantar, na minha mesa, de porta fechada." Amarro a última rede e limpo as mãos na saia. "Mas antes a outra coisa. Aquela lanterna não pode ficar embaixo da minha cama. Se os homens da alfândega revistarem a estalagem, é comigo que vão encontrar. Chame o Teo, que tem a chave do barracão. Vamos quando escurecer."'],
['Ramiro',scene('Barracão do poço, atrás da estalagem','Livia; Ramiro; Teo',`Vão quando escurece. Teo vai na frente, porque sabe onde as tábuas rangem, e Ramiro por último, com a coisa embaixo do casaco, enrolada num avental.

O barracão atrás da estalagem cobre o poço velho. Cheira a corda e pedra molhada. Teo encosta a porta antes de deixar Ramiro tirar o avental, e por um momento os três olham para a lanterna: uma lanterna de navio, de vidro azul, mais pesada do que parece. Três clarões dela na ponta do cabo, em noite sem lua, e os barcos sem papéis sabem que podem entrar.

"Meu tio foi preso por causa de uma dessas", diz Teo. Tem dezesseis anos e tenta falar como se fosse coisa que acontece com tios.

"Então ponha num lugar em que o seu tio não teria pensado", diz Ramiro.

Eles afastam os sacos de cortiça velha. Atrás deles há um vão na parede do poço, logo acima da borda, de onde uma pedra caiu há anos. A lanterna azul cabe ali como se tivessem tirado a medida. Teo põe os sacos de volta, um a um, e varre o chão com o pé, para não ficar rastro na poeira.

"Três pessoas", diz Ramiro. Olha para Teo e depois para Livia. "Somos só nós. Não se fala nisso no café da manhã, e não se fala nisso para a Marisa, por melhor que esteja o café."

Teo faz que sim. Tranca o barracão e pendura a chave no pescoço, por dentro da camisa, e eles atravessam o quintal um de cada vez. O cachorro levanta a cabeça, reconhece os três e deixa cair de novo. Na cozinha ainda há uma luz acesa, e Teo olha para ela com interesse, porque onde há luz pode haver bolo.`)],
['Livia','Dou um tapinha nas costas de Teo pelo silêncio, embora ele ainda não tenha merecido, e me despeço dos dois na escada. Ramiro tem a primeira lição na minha mesa, cinco letras e nada mais, e depois eu o mando embora e apago a vela. Durmo antes que o relógio da capela termine de bater onze horas.'],
['Ramiro',scene('Estalagem e capela, tarde da noite','Marisa; Teo; Nina; depois Osvaldo',`Enquanto Livia dorme lá em cima e Ramiro volta para casa pelo muro, a luz da cozinha continua acesa.

Teo encontrou o bolo. Encontrou também Marisa, sentada na frente dele sem comer, com uma pena e uma folha cheia de números. Ela manda que ele se sente. Ele se senta.

"Vendi a Andorinha", ela diz. "Hoje à tarde, para um mercador de Porto Real. Ele leva na quinta-feira." A Andorinha era o barco do marido dela, verde e branco, e está amarrado embaixo da estalagem desde que ele morreu. "O médico quer o dinheiro do inverno, e com esse imposto não consigo pagar os dois. Está feito, Teo. Conto para você porque era você que calafetava ela toda primavera. Para Livia e Ramiro eu conto quando conseguir falar sem chorar."

Teo procura alguma coisa para dizer e não acha. Em vez disso, empurra o prato na direção dela.

Nenhum dos dois olha embaixo da mesa. Nina está ali, com o gato no colo e a mão na boca dele, embora o gato nunca tenha dito uma palavra na vida. Ela ouve tudo. Quando as cadeiras enfim se arrastam, espera a cozinha ficar escura, sobe para a cama na ponta dos pés e fica deitada de olhos abertos.

Àquela hora há mais uma pessoa acordada em Pedra Alta. Osvaldo, o escrivão do porto, entra na capela com a chave que guarda por causa das contas da paróquia. A capela está vazia. Ele escuta até ter certeza. Então sobe até o órgão, abre a caixa de madeira e desce uma bússola de latão, enrolada numa meia, para dentro do tubo mais largo. É a bússola do capitão Ferrer, que sumiu da capitania do porto na Páscoa. Ele fecha a caixa, limpa o banco com a manga e sai por onde entrou. Ninguém o vê entrar, e ninguém o vê sair.`)]
]},{key:harbor[1]!,never:harborNever,lines:[
['Livia','A tempestade me deixa acordada metade da noite, e de manhã calço as botas antes de acordar direito. Corro para a praia com todo mundo. "Ramiro! Alguém se machucou?" Tenho de gritar por cima das ondas.'],
['Ramiro',scene('Praia abaixo da vila','Livia; Ramiro; Teo; Marisa; Osvaldo; Nina',`"Ninguém", grita Ramiro de volta. "Só madeira."

É muita madeira. O píer dos pescadores sumiu. Onde ontem havia oitenta passos de tábuas e estacas, agora há três tocos pretos e uma amarra que não vai a lugar nenhum. A vila inteira está na areia molhada, olhando para o lugar como se olha para um dente que falta. O prefeito anda de um lado para o outro com a calça arregaçada e anuncia, para quem quiser ouvir, que o píer será reconstruído antes do verão, e que cada casa vai ceder um homem por dois dias na semana. Osvaldo anota os nomes numa tábua, e a chuva apaga metade deles.

Livia olha a fila de barcos que foram puxados a tempo. Há um espaço vazio nela.

"E a Andorinha?", pergunta Ramiro, que também viu. "Marisa, onde ela está? Não me diga que o mar levou."

Marisa aperta o xale. "Não, não. Está no estaleiro de Porto Real", diz a ele e a Livia. "Para conserto. A quilha, você sabe. Volta daqui a um mês ou dois." Ela fala depressa, sorri no fim, e não é verdade: o barco tem outro dono, e ela sabe que não vai voltar.

"Ainda bem", diz Ramiro. "A esta hora já teria virado lenha."

Teo está ao lado deles com um rolo de arame no ombro. Passa a se interessar muito pelos próprios pés. Nina, de mãos dadas com a tia, abre a boca, olha para o rosto de Marisa e fecha de novo. Nenhum dos dois diz nada, e Livia e Ramiro se voltam para a água, satisfeitos com a resposta.

Então o prefeito precisa de braços fortes para tirar as estacas da arrebentação. Teo é mandado para a outra ponta da praia com os bois, e vai ficar lá até a noite.`)],
['Livia','Puxo Ramiro pela manga assim que a multidão começa a se desfazer. "A chuva entrou no barracão. Ouvi o telhado cair durante a noite. Se vierem consertar hoje, vão mexer naqueles sacos, e aí temos um problema de vidro azul. Precisamos tirar de lá agora, enquanto estão todos aqui embaixo. Existe algum lugar aonde ninguém nunca vai?"'],
['Ramiro',scene('Campanário','Livia; Ramiro',`"Um", diz Ramiro. "Aquele em que é preciso subir cento e doze degraus para chegar a nada."

O telhado do barracão caiu mesmo, e os sacos estão encharcados. Eles entram pelo buraco, porque a chave está com Teo, e Teo está na praia com os bois. O vão na parede do poço está molhado, mas o vidro está inteiro. Ramiro põe a lanterna de novo embaixo do casaco, e os dois andam pelas ruas vazias como quem foi mandado buscar alguma coisa.

O campanário fica separado da capela, e a porta não tem tranca desde a guerra. Eles sobem. No último patamar, embaixo do sino, há um baú com toalhas de altar comidas de traça, e embaixo do baú uma tábua solta. Livia levanta a tábua, e Ramiro empurra a lanterna azul para dentro do vão até onde o braço alcança. Depois a tábua, depois o baú, e depois os dois se sentam em cima dele até conseguirem respirar.

Dali se vê a praia inteira, as pessoas pequenas como grãos de pimenta, e bem no fim os bois e um pontinho que deve ser Teo.

"Ele vai procurar no poço", diz Livia.

"Deixe que ele pense que está lá. O que ele não sabe não escapa por causa de um pedaço de bolo." Ramiro limpa a poeira dos joelhos. "Eu gosto do menino. É por isso."

Então ficam combinados: não vão contar a Teo. Na descida Livia conta os degraus, e são cento e catorze, e eles discutem os dois que sobraram até chegar à rua. Ninguém cruza com eles na porta da torre, e ninguém pergunta onde estiveram.`)],
['Livia','Depois do jantar ponho duas velas na mesa e uma lousa entre elas. "Estamos na letra M. É uma montanha com um vale no meio. Escreva uma fileira inteira, e não aperte tanto, que é o meu último pedaço de giz." Os outros hóspedes já foram dormir, e eu esqueci de passar o ferrolho na porta.'],
['Ramiro',scene('Quarto de Livia na estalagem','Livia; Ramiro; Teo',`Ramiro já fez meia fileira de montanhas quando a porta se abre.

É Teo, com areia no cabelo e uma tigela de sopa que queria levar para Livia, porque ela não desceu para buscar a dela. Ele vê a lousa. Vê a mão grande em volta do giz pequeno, e as letras, tortas como as de uma criança. A sopa se inclina perigosamente.

Por um momento ninguém fala.

"Bom", diz Ramiro. Larga o giz. Está com as orelhas vermelhas, mas a voz é firme. "Agora você também sabe. Eu não sei ler, menino. Nunca soube. Ela está me ensinando."

"Mas os contratos", diz Teo. "Você sempre diz que os óculos..."

"Não existem óculos."

Teo pensa nisso. Dá para vê-lo voltar três anos atrás e sentir falta dos óculos em cada um deles. Então põe a sopa no peitoril da janela, puxa o banquinho e vira a lousa um pouco para a luz. "O seu M é melhor que o meu", diz. "O padre me batia por causa do meu."

Ramiro faz um barulho que queria ser tosse. "Se você contar lá no porto..."

"Contar o quê?", pergunta Teo.

E é só isso que se fala do assunto. Fazem a fileira até o fim, os três, e depois uma fileira de N, que Teo chama de meia montanha. A porta agora está trancada. Lá embaixo, na cozinha, Marisa bate as panelas, Nina deveria estar dormindo, e nenhuma das duas sabe o que se aprende em cima da cabeça delas. Quando a primeira vela se apaga, Ramiro escreve o próprio nome sem olhar para nada, e fica olhando para ele por mais tempo do que se leva para ler.`)],
['Livia','No sábado há uma fogueira na praça, feita com o que sobrou do píer, e eu não perderia isso por nada. Acho um lugar na escada da alfândega e guardo com o xale para Ramiro. "Marisa fez o vinho quente. Sente-se antes que o prefeito comece um discurso."'],
['Ramiro',scene('Praça do mercado, na fogueira','Livia; Ramiro; Teo; Marisa; Osvaldo; Nina',`O prefeito começa o discurso, mas não termina.

No meio da parte sobre a coragem, Nina sobe num caixote ao lado do fogo. Tem teias de aranha no cabelo. Numa das mãos segura o gato, e na outra alguma coisa que brilha como um sol pequeno.

"Achei isto no órgão!", ela grita. "No tubo grande! O gato entrou, e eu entrei atrás do gato!"

É uma bússola de latão. A praça inteira se inclina para a frente. O capitão do porto pega a bússola, vira e lê em voz alta o que está gravado atrás, para que até os que estão perto da fonte escutem: Capitão Ferrer. A bússola que sumiu da capitania na Páscoa.

Faz-se um silêncio, e então as cabeças se viram, uma depois da outra, porque Osvaldo se levantou e se sentou de novo. Está da cor da cera. "Eu só queria ficar com ela um tempo", diz, na frente de todos. "Fui eu que pus lá. Eu ia devolver." Alguém ri, alguém assobia, e o capitão do porto diz que o espera na capitania na segunda-feira, com uma explicação e sem meia. A bússola volta naquela mesma noite para a caixa de vidro da capitania, e metade da vila vai junto para ver.

Nina ganha um pão de mel e fica insuportável. Conta a história quatro vezes, e a cada vez o tubo fica mais comprido. Mas, quando Ramiro pergunta, de brincadeira, se ela sabe outros segredos, ela olha para Marisa por cima do fogo, enfia o resto do pão de mel inteiro na boca e faz que não com a cabeça.

O píer queima até virar um monte vermelho. Na porta da alfândega o aviso do imposto do sal continua pregado, duas moedas de prata por barril, e alguém desenhou chifres no selo do governador.`)]
]}]},
{id:'theater-en',language:'en',cast:['Elisa','Valter','Bruna','Cosme','Iara','Simao'],passages:[{key:theater[0]!,never:theaterNever,lines:[
['Elisa','I am late, and I know it. I slip in through the side door of the theater with the costumes over my arm and try to look as if I had been standing behind the piano the whole time. "Did I miss anything?" I whisper to whoever is nearest.'],
['Valter',`"You missed me being patient," says Valter from the edge of the stage, without turning around. "It was short. All of you, down here, please."

The whole company gathers in the first rows: Bruna with her shoes in her hand, Cosme already in the king's cloak, Iara with a needle between her lips, Simão leaning against a column, the musicians, the two carpenters and the boy who sells the programs. Valter waits until the last chair has stopped creaking.

"The premiere is moved to Saturday," he says. "Not Thursday, Saturday. The mayor has a funeral, and one does not compete with a funeral. The poster is already on the front door, so the town knows it too. That gives us two more days, and we need every one of them."

There is a groan, and there is some applause. Then they rehearse the third act, and it goes well until the king has to appear on the high platform. Cosme climbs up, spreads his arms and begins his great speech, and the platform tilts under him. One of its ropes has given way. He falls three meters in front of everybody, with the cloak open like a bat, and lands on his left side. The sound is one that nobody in the room will forget.

The doctor from across the street comes in his slippers. The left arm is broken, clean through, he says. Six weeks. Cosme, white as paper, asks whether kings are allowed to wear a sling, and the whole company laughs much too loudly, from relief.

While the arm is being splinted, the talk begins in the back rows. An accident now, of all times. One of the musicians has heard that Duchess Amélia, their patron, is bankrupt, that she has sold her horses and that there will be no more money after this tour. He heard it from a coachman. "What coachman?" asks Iara. He does not remember.`],
['Elisa','I stay with Cosme until the doctor has finished, and I hold the good hand. Then I see that Bruna is standing alone in the wings with a face that has nothing to do with a broken arm. I take her by the elbow. "Come. You are shaking. I will help you out of that corset." I steer her into the dressing room and close the door with my heel.'],
['Valter',`The dressing room is hardly bigger than a wardrobe. There is one lamp, one mirror and one chair, and Bruna sits down on it as if somebody had cut her strings.

"I should not think of it today," she says. "He is lying out there with his arm in pieces, and I am thinking of myself."

She takes a letter out of the lining of her coat. It has been folded and unfolded many times. The opera of Valmor is offering her a contract, two years, first soprano, with a room that has a stove in it. She signed it on Sunday. After the last performance of the tour she will leave the company and travel south.

"I have not told anyone," she says. "Valter found me when I was singing for soup in a railway station. How do you say it to a man like that? And the others will count what they lose. They will be right." She presses the heel of her hand against one eye and then against the other. "You are the only one who knows, Elisa. I had to say it aloud once, to find out whether it sounded like treason."

Outside somebody drags the broken platform over the boards. Bruna waits until the noise has passed. She puts the letter back into the lining and pins it shut with two pins, with great care, like a wound.

"Does it?" she asks. "Sound like treason?"

In the mirror there are two women, one with half of her make-up on. A moth goes around the lamp. Bruna looks a little younger than an hour ago, and a little more afraid, and she finally holds out her back so that somebody can undo the corset.`],
['Elisa','"It sounds like a stove," I say. "It sounds like two winters without a cough." I undo the laces and kiss the top of her head. "When you want to tell them, you will tell them. Until then I have heard nothing." I walk her to the inn, put her to bed with a hot brick, and go to bed myself. I do not even hear the rain.'],
['Valter',`Late in the evening the theater is dark, except for one lamp on the stage.

Simão has stayed behind. He said that he would put the props away, and he has put away two of them. Now he kneels beside the broken platform, unties the rope that gave way and holds its end to the light. It is not frayed. It is cut, two thirds of the way through, straight as a slice of bread, because he cut it himself before the rehearsal with the knife that he is wearing on his belt now.

"One bruise," he says to the empty seats. "It was supposed to be one bruise and a week in bed. And then the king would have been mine for a week." He wipes his face. "Not the arm. I didn't want the arm."

He cuts off the piece with the clean edge, pushes it into the stove and watches until nothing is left of it. Then he ties the frayed end of another rope to the platform, takes the lamp and leaves by the stage door. He whistles, but he does not get past the third note.

The seats are empty, but the balcony is not. Iara is sitting up there behind the folded curtain, with a hem in her lap. She went up to have quiet for her sewing, and then the light was gone, and then there was another light. She has seen the knife and the stove, and she has heard every word. She sits without moving until the door has closed, and for a good while after that. He has no idea that she was there.

She goes home the long way around. At the inn the others are playing cards, and somebody asks whether she has seen a ghost. She says that she is tired. She tells nobody.`],
['Elisa','In the morning I go down to the common room, count the heads at the breakfast table and find one too few. "Has anybody seen Valter? His bed is made. He never makes his bed." Nobody has seen him. I cut the bread for Cosme, who can not do it with one hand, and decide not to worry before ten o\'clock.'],
['Valter',`At that hour Valter is standing in a village seven kilometers away, in front of a shop with three brass balls over the door. He has walked there in the dark, because nobody knows him there.

The pawnbroker opens the back of the watch, puts a glass to his eye and says a number. Valter says a higher one. They meet at a place that hurts only one of them. The watch is gold, with a small dent beside the hinge, and it belonged to his wife, who used to hold it to her ear in the last winter, when she liked to hear that something was still going. He has not been without it for nine years.

"Do you want it engraved on the ticket?" asks the pawnbroker. "Some do."

"No," says Valter. "Just the date."

He puts the ticket in the inside pocket of his coat and the money in the outside one. On the way back he stops only once, on the bridge, puts his hand to his waistcoat to see what time it is, and stands there for a moment with his hand on nothing.

When he comes into the common room there is still some coffee. He has mud up to his knees. He puts a small pile of coins in front of each plate, the wages for the week, complete and on time, as always. The carpenters whistle. Bruna laughs for the first time since yesterday.

"And where have you been?" asks somebody.

"For a walk," says Valter. "At my age one has to walk." He takes off his hat and sits down, and asks who has eaten all the butter. He does not say anything about the shop or about the watch, to any of them, neither then nor later in the day.`]
]},{key:theater[1]!,never:theaterNever,lines:[
['Elisa','I find Valter and Simão on the stage the next day, bent over what is left of the platform. I bring them coffee, mainly because I want to know. "So? What was it? I will not send another king up there before I know what happened to the first."'],
['Valter',`"Rats," says Simão at once. He holds up the end of a rope, brown and frayed. "Look at it, Elisa. Look, Valter. They have gnawed right through it. In an old house like this one, what do you expect? I found it when I was clearing up." He is lying, and he does it well. He even shudders a little.

Valter runs his thumb over the fibers and sighs. "Then we buy new rope and a cat," he says, and Elisa nods, and for the two of them the matter is closed. Simão carries the platform out to the yard, whistling.

In the loft above the stage, where the painted skies hang, Cosme is learning to tie his shoes with one hand. Iara has climbed up to help him. She does the left shoe, and then she stays there on her knees and does not do the right one.

"It wasn't rats," she says. And she tells him all of it, softly, with an eye on the ladder: the lamp, the knife, the clean edge, the piece that went into the stove, and what Simão said to the empty seats. "I should have told you on the first day. I was afraid. I haven't told anyone else."

Cosme says nothing for so long that she looks up. "Don't," he says then. "Not yet. If Valter throws him out, there is no show on Saturday, and then nobody gets paid. I want to look him in the face first." After a while he adds: "You stayed up there in the dark, all alone with that?"

And because he is a man who does things in the wrong order, he asks her there and then to marry him, with one shoe open and his arm in a sling. Iara laughs, and then she cries a little, and then she says yes. He ties a piece of red thread around her finger, and she has to make the knot herself. They agree to keep it between the two of them until the tour is over. She pulls her glove on over the thread, and they climb down one after the other, a few minutes apart.`],
['Elisa','Valter has left his coat over the back of a seat, and the lining is torn again. I sit down with a needle to do him a favor. Something crackles in the inside pocket, and I pull it out so as not to sew it in. I look at it for longer than one should look at other people\'s papers. Then I take the coat and the slip of paper, go to his office and close the door behind me. "Valter. What is this?"'],
['Valter',`Valter looks at the ticket in her hand. He takes off his glasses, which he does when he does not want to see something, and puts them on again, because it does not help.

"That," he says, "is seventy crowns."

She waits. He has taught her himself how one waits on a stage.

"It is her watch," he says at last. "I have pawned it. The cash box was empty on Monday, Elisa. There were four crowns in it and a button. I couldn't put four crowns and a button beside the plates." He speaks quietly, because the walls are thin, and the carpenters are eating their lunch at the other end of the corridor. "I have until the end of next month to get it back. If Saturday goes well, I will. If it doesn't, then a man in a village has a watch with a dent in it, and he will never know what it was good for."

"Do the others know?"

"No. And they are not going to. They would give me the money back, every one of them, and then they would not eat." He holds out his hand for the ticket, looks at it once more and puts it into the drawer under the scripts of plays that nobody has ever wanted to perform. "Only you. And only because you can't leave a torn lining alone."

There is a knock. It is the boy with the programs, who wants to know whether Saturday is written with a capital letter. By the time he has been answered, Valter has his director's face on again. But when the clock in the corridor strikes the half hour, his hand goes to his waistcoat, and Elisa is the only one who sees it and understands what it is looking for.`],
['Elisa','I sew the lining so firmly that it will outlive the coat, and I say nothing more about it. In the evening there is a supper for the entire company, because the cook at the inn has a birthday and has decided that all of us have one. I sit down between Cosme and the carpenters and look down the long table. "Pass me the bread before the musicians see it."'],
['Valter',`The musicians have seen it. There are nineteen people around the table, the entire company, and the noise is that of ninety.

After the soup Bruna stands up. She taps on her glass with a fork, so softly that only the nearest ones hear it, and then with more courage. The table falls silent, from one end to the other.

"I have to tell you all something," she says. "I should have done it before." She does not have the letter in her hand, but she keeps the hand on the place where it is pinned. "I have signed with the opera of Valmor. For two years. After the last performance I am leaving the company."

One could hear the candles. Then everybody looks at Valter.

Valter turns his glass around once, by the stem. He gets up, walks the whole length of the table and takes her face in both of his hands. "At the station," he says, "you had holes in your gloves, and you sang as if the train were late because of you. Did you think that I believed I could keep that?" And he kisses her on the forehead in front of them all.

After that there is no more order. The cook weeps on the roast. Simão starts to clap, and the others join in, and one of the carpenters wants to know what a first soprano earns and is kicked under the table. Bruna laughs and wipes her eyes with the tablecloth. She has to repeat everything, the two years, the room and the stove, for those at the far end who did not hear it properly.

Cosme, with his good hand, lifts his glass to her, and Iara, beside him, lifts hers. She is still wearing her gloves. "At supper?" asks the cook. "I am cold," says Iara, and nobody thinks any more about it.`],
['Elisa','On Saturday I stand behind the curtain with pins in my mouth and look through the hole that generations of actors have made there. The house is full up to the last row. "They are all here," I report. "Even the ones who still owe us for last year. Valter, there is somebody in the box."'],
['Valter',`There is somebody in the box, and it is Duchess Amélia herself.

The play goes well. Cosme is a king with a sling, and the audience takes it for an idea of the director. Bruna sings as if it were already a farewell. Only once does Cosme step out of the text: in the scene with the traitor he looks at Simão for three breaths longer than the play demands, and Simão forgets his line. The audience holds its breath and finds it magnificent.

When the applause is over, the duchess does not leave. She comes down to the stage on the arm of her coachman, a small old lady with a very large hat, and raises a hand, and the entire theater, company and town, sits down again.

"I have been told that I am bankrupt," she says. She has a voice that reaches the last row without effort. "It is most interesting. I hear it from everybody but my banker." There is laughter, a little ashamed in some places. "I sold my horses because I am eighty-one and they frightened me. That is all. And because it rained on my hat during the second act, I wish to say it here, where there are witnesses: I am paying for a new roof for this theater. The work begins on the first of the month."

The house roars. The mayor shakes every hand that he can get hold of. In the third row, the musician who had it from a coachman looks for something under his seat.

Valter bows so low that his hat falls off. When he comes up again he looks for a moment as if he were ten years younger. The new roof is the talk of the whole town before the lamps are out, and by midnight there is nobody left between the station and the river who has not been told about it.`]
]}]},
{id:'theater-pt',language:'pt-BR',cast:['Elisa','Valter','Bruna','Cosme','Iara','Simao'],passages:[{key:theater[0]!,never:theaterNever,lines:[
['Elisa','Estou atrasada, e sei disso. Entro pela porta lateral do teatro com os figurinos no braço e tento parecer alguém que esteve atrás do piano o tempo todo. "Perdi alguma coisa?", cochicho para quem estiver mais perto.'],
['Valter',`"Perdeu a minha paciência", diz Valter da beira do palco, sem se virar. "Durou pouco. Todos aqui embaixo, por favor."

A companhia inteira se junta nas primeiras filas: Bruna com os sapatos na mão, Cosme já com o manto do rei, Iara com uma agulha entre os lábios, Simão encostado numa coluna, os músicos, os dois carpinteiros e o menino que vende os programas. Valter espera a última cadeira parar de ranger.

"A estreia passou para sábado", ele diz. "Não é quinta, é sábado. O prefeito tem um enterro, e com enterro não se compete. O cartaz já está na porta da frente, então a cidade também sabe. São dois dias a mais, e vamos precisar de cada um deles."

Há um gemido geral e algumas palmas. Depois ensaiam o terceiro ato, e tudo vai bem até a hora em que o rei tem de aparecer na plataforma alta. Cosme sobe, abre os braços, começa o grande discurso, e a plataforma se inclina embaixo dele. Uma das cordas cedeu. Ele cai de três metros na frente de todos, com o manto aberto como um morcego, e bate no chão com o lado esquerdo. É um som que ninguém naquela sala vai esquecer.

O médico do outro lado da rua vem de chinelos. O braço esquerdo está quebrado, de fora a fora, ele diz. Seis semanas. Cosme, branco como papel, pergunta se rei pode usar tipoia, e a companhia inteira ri alto demais, de alívio.

Enquanto o braço é imobilizado, começa a conversa nas filas do fundo. Um acidente logo agora. Um dos músicos ouviu que a duquesa Amélia, a mecenas deles, está falida, que vendeu os cavalos e que depois desta turnê não haverá mais dinheiro. Ouviu de um cocheiro. "Que cocheiro?", pergunta Iara. Ele não se lembra.`],
['Elisa','Fico com Cosme até o médico terminar, segurando a mão boa. Então vejo que Bruna está sozinha na coxia, com uma cara que não tem nada a ver com um braço quebrado. Pego ela pelo cotovelo. "Venha. Você está tremendo. Eu ajudo com esse espartilho." Levo ela para o camarim e fecho a porta com o calcanhar.'],
['Valter',`O camarim é pouco maior que um armário. Há uma lamparina, um espelho e uma cadeira, e Bruna se senta nela como se alguém tivesse cortado os seus fios.

"Eu não devia pensar nisso hoje", ela diz. "Ele está lá fora com o braço em pedaços, e eu aqui pensando em mim."

Ela tira uma carta do forro do casaco. Já foi dobrada e desdobrada muitas vezes. A ópera de Valmor lhe oferece um contrato, dois anos, primeira soprano, com um quarto que tem lareira. Ela assinou no domingo. Depois da última apresentação da turnê, vai deixar a companhia e viajar para o sul.

"Não contei para ninguém", ela diz. "Valter me achou quando eu cantava por um prato de sopa numa estação de trem. Como é que se diz isso a um homem desses? E os outros vão fazer a conta do que perdem. E vão ter razão." Ela aperta a palma da mão num olho e depois no outro. "Você é a única que sabe, Elisa. Eu precisava dizer em voz alta uma vez, para descobrir se soava como traição."

Lá fora alguém arrasta a plataforma quebrada pelas tábuas. Bruna espera o barulho passar. Põe a carta de volta no forro e fecha com dois alfinetes, com muito cuidado, como se fosse um ferimento.

"Soa?", ela pergunta. "Como traição?"

No espelho há duas mulheres, uma com metade da maquiagem. Uma mariposa dá voltas na lamparina. Bruna parece um pouco mais nova do que há uma hora, e um pouco mais assustada, e enfim vira as costas para que alguém desamarre o espartilho.`],
['Elisa','"Soa como uma lareira", eu digo. "Soa como dois invernos sem tosse." Solto os cordões e dou um beijo no alto da cabeça dela. "Quando quiser contar a eles, você conta. Até lá, não ouvi nada." Levo Bruna para a estalagem, ponho ela na cama com um tijolo quente e vou dormir também. Nem escuto a chuva.'],
['Valter',`Tarde da noite o teatro está escuro, menos por uma lamparina no palco.

Simão ficou para trás. Disse que ia guardar os adereços, e guardou dois. Agora se ajoelha ao lado da plataforma quebrada, desamarra a corda que cedeu e segura a ponta contra a luz. Não está desfiada. Está cortada em dois terços da grossura, reta como uma fatia de pão, porque ele mesmo a cortou antes do ensaio, com a faca que agora leva no cinto.

"Um machucado", ele diz às poltronas vazias. "Era para ser um machucado e uma semana de cama. E o rei seria meu por uma semana." Passa a mão no rosto. "O braço não. Eu não queria o braço."

Ele corta fora o pedaço de borda limpa, enfia no fogão e olha até não sobrar nada. Depois amarra na plataforma a ponta desfiada de outra corda, pega a lamparina e sai pela porta dos fundos. Vai assobiando, mas não passa da terceira nota.

As poltronas estão vazias, mas o balcão não está. Iara está sentada lá em cima, atrás da cortina dobrada, com uma bainha no colo. Subiu para costurar em paz, depois a luz acabou, e depois apareceu outra luz. Ela viu a faca e o fogão, e ouviu cada palavra. Fica sem se mexer até a porta se fechar, e ainda um bom tempo depois. Ele não faz ideia de que ela estava ali.

Ela volta para casa pelo caminho mais longo. Na estalagem os outros jogam cartas, e alguém pergunta se ela viu um fantasma. Ela diz que está cansada. Não conta a ninguém.`],
['Elisa','De manhã desço para a sala, conto as cabeças na mesa do café e acho uma a menos. "Alguém viu o Valter? A cama dele está arrumada. Ele nunca arruma a cama." Ninguém viu. Corto o pão para Cosme, que não consegue com uma mão só, e decido não me preocupar antes das dez.'],
['Valter',`Àquela hora Valter está numa aldeia a sete quilômetros dali, diante de uma loja de penhores. Foi a pé, no escuro, porque lá ninguém o conhece.

O dono abre a tampa do relógio, põe uma lente no olho e diz um número. Valter diz outro, mais alto. Eles se encontram num ponto que só dói em um dos dois. O relógio é de ouro, com um amassado pequeno ao lado da dobradiça, e era da esposa dele, que no último inverno o encostava no ouvido, quando gostava de escutar que alguma coisa ainda funcionava. Faz nove anos que ele não fica sem aquele relógio.

"Quer que eu anote uma dedicatória na cautela?", pergunta o homem. "Tem gente que quer."

"Não", diz Valter. "Só a data."

Ele põe a cautela no bolso de dentro do casaco e o dinheiro no de fora. Na volta só para uma vez, na ponte, leva a mão ao colete para ver as horas e fica ali um momento, com a mão em cima de nada.

Quando entra na sala ainda há um pouco de café. Está com barro até os joelhos. Põe um montinho de moedas na frente de cada prato, o pagamento da semana, inteiro e em dia, como sempre. Os carpinteiros assobiam. Bruna ri pela primeira vez desde ontem.

"E por onde você andou?", pergunta alguém.

"Fui caminhar", diz Valter. "Na minha idade é preciso caminhar." Tira o chapéu, senta-se e quer saber quem comeu toda a manteiga. Não diz nada da loja nem do relógio, a nenhum deles, nem ali nem mais tarde naquele dia.`]
]},{key:theater[1]!,never:theaterNever,lines:[
['Elisa','No dia seguinte encontro Valter e Simão no palco, curvados sobre o que sobrou da plataforma. Levo café para os dois, principalmente porque quero saber. "E então? O que foi? Não mando outro rei lá para cima antes de saber o que aconteceu com o primeiro."'],
['Valter',`"Ratos", diz Simão na mesma hora. Ele levanta a ponta de uma corda, marrom e desfiada. "Olhe só, Elisa. Olhe, Valter. Roeram de lado a lado. Numa casa velha como esta, o que é que se espera? Achei quando estava arrumando." Está mentindo, e mente bem. Chega a estremecer um pouco.

Valter passa o polegar nas fibras e suspira. "Então compramos corda nova e um gato", diz, e Elisa concorda, e para os dois o assunto está encerrado. Simão leva a plataforma para o quintal, assobiando.

No sótão em cima do palco, onde ficam pendurados os céus pintados, Cosme está aprendendo a amarrar os sapatos com uma mão só. Iara subiu para ajudar. Amarra o sapato esquerdo, depois fica ali de joelhos e não amarra o direito.

"Não foram ratos", ela diz. E conta tudo a ele, baixinho, de olho na escada: a lamparina, a faca, a borda limpa, o pedaço que foi para o fogão, e o que Simão disse às poltronas vazias. "Eu devia ter contado no primeiro dia. Tive medo. Não contei para mais ninguém."

Cosme fica calado por tanto tempo que ela levanta os olhos. "Não conte", ele diz então. "Ainda não. Se Valter mandar ele embora, não há espetáculo no sábado, e aí ninguém recebe. Primeiro quero olhar na cara dele." Depois de um tempo, acrescenta: "Você ficou lá em cima no escuro, sozinha com isso?"

E como é um homem que faz as coisas na ordem errada, ali mesmo pede a mão dela em casamento, com um sapato aberto e o braço na tipoia. Iara ri, depois chora um pouco, e depois diz que sim. Ele amarra um pedaço de linha vermelha no dedo dela, e é ela quem tem de dar o nó. Combinam de deixar isso só entre os dois até a turnê acabar. Ela veste a luva por cima da linha, e os dois descem, um depois do outro, com alguns minutos de intervalo.`],
['Elisa','Valter deixou o casaco no encosto de uma poltrona, e o forro está rasgado de novo. Sento com uma agulha para fazer um favor a ele. Alguma coisa estala no bolso de dentro, e eu tiro para não costurar junto. Olho para aquilo por mais tempo do que se deve olhar para os papéis dos outros. Então pego o casaco e o papelzinho, vou até o escritório dele e fecho a porta atrás de mim. "Valter. O que é isto?"'],
['Valter',`Valter olha para a cautela na mão dela. Tira os óculos, como faz quando não quer ver alguma coisa, e põe de novo, porque não adianta.

"Isso", ele diz, "são setenta coroas."

Ela espera. Foi ele mesmo quem ensinou a ela como se espera num palco.

"É o relógio dela", ele diz enfim. "Eu penhorei. Na segunda-feira o caixa estava vazio, Elisa. Havia quatro coroas e um botão. Eu não podia pôr quatro coroas e um botão ao lado dos pratos." Fala baixo, porque as paredes são finas, e os carpinteiros almoçam na outra ponta do corredor. "Tenho até o fim do mês que vem para buscar. Se sábado der certo, eu busco. Se não der, um homem numa aldeia fica com um relógio amassado, e nunca vai saber para que ele serviu."

"Os outros sabem?"

"Não. E não vão saber. Eles me devolveriam o dinheiro, todos eles, e aí não comeriam." Ele estende a mão para a cautela, olha mais uma vez e guarda na gaveta, embaixo dos textos de peças que ninguém nunca quis montar. "Só você. E só porque você não consegue ver um forro rasgado."

Batem na porta. É o menino dos programas, que quer saber se sábado se escreve com letra maiúscula. Quando ele recebe a resposta, Valter já está outra vez com cara de diretor. Mas, quando o relógio de parede do corredor bate a meia hora, a mão dele vai até o colete, e Elisa é a única que vê e entende o que a mão procura.`],
['Elisa','Costuro o forro com tanta firmeza que ele vai durar mais do que o casaco, e não falo mais no assunto. À noite há um jantar para a companhia inteira, porque a cozinheira da estalagem faz aniversário e decidiu que todos nós também fazemos. Sento entre Cosme e os carpinteiros e olho a mesa comprida. "Me passe o pão antes que os músicos vejam."'],
['Valter',`Os músicos já viram. São dezenove pessoas em volta da mesa, a companhia inteira, e o barulho é de noventa.

Depois da sopa, Bruna se levanta. Bate no copo com um garfo, tão de leve que só os mais próximos escutam, e depois com mais coragem. A mesa se cala, de uma ponta à outra.

"Preciso contar uma coisa a todos vocês", ela diz. "Eu devia ter contado antes." Não está com a carta na mão, mas mantém a mão no lugar em que ela está presa. "Assinei com a ópera de Valmor. Por dois anos. Depois da última apresentação, vou deixar a companhia."

Dava para ouvir as velas. Então todos olham para Valter.

Valter gira o copo uma vez, pela haste. Levanta-se, anda a mesa inteira e segura o rosto dela com as duas mãos. "Na estação", ele diz, "você tinha furos nas luvas, e cantava como se o trem estivesse atrasado por sua causa. Você achou que eu acreditava que ia conseguir ficar com isso?" E beija a testa dela na frente de todos.

Depois disso não há mais ordem. A cozinheira chora em cima do assado. Simão começa a bater palmas, os outros acompanham, e um dos carpinteiros quer saber quanto ganha uma primeira soprano e leva um chute embaixo da mesa. Bruna ri e enxuga os olhos na toalha. Tem de repetir tudo, os dois anos, o quarto e a lareira, para os da outra ponta que não escutaram direito.

Cosme, com a mão boa, ergue o copo para ela, e Iara, ao lado dele, ergue o seu. Ela continua de luvas. "No jantar?", pergunta a cozinheira. "Estou com frio", diz Iara, e ninguém pensa mais nisso.`],
['Elisa','No sábado fico atrás da cortina com alfinetes na boca e olho pelo buraco que gerações de atores abriram ali. A casa está cheia até a última fila. "Estão todos aqui", eu aviso. "Até os que ainda nos devem o ano passado. Valter, tem alguém no camarote."'],
['Valter',`Há alguém no camarote, e é a duquesa Amélia em pessoa.

A peça vai bem. Cosme é um rei de tipoia, e o público acha que foi ideia do diretor. Bruna canta como se já fosse uma despedida. Só uma vez Cosme sai do texto: na cena do traidor, olha para Simão por três respirações a mais do que a peça pede, e Simão esquece a fala. O público prende o fôlego e acha magnífico.

Quando os aplausos terminam, a duquesa não vai embora. Desce até o palco pelo braço do cocheiro, uma velhinha pequena com um chapéu muito grande, levanta a mão, e o teatro inteiro, companhia e cidade, volta a se sentar.

"Fui informada de que estou falida", ela diz. Tem uma voz que chega à última fila sem esforço. "É muito interessante. Ouço isso de todo mundo, menos do meu banqueiro." Há risos, um pouco envergonhados em alguns lugares. "Vendi os cavalos porque tenho oitenta e um anos e eles me assustavam. É só isso. E, como choveu no meu chapéu durante o segundo ato, quero dizer aqui, onde há testemunhas: vou pagar um telhado novo para este teatro. A obra começa no dia primeiro."

A casa vem abaixo. O prefeito aperta todas as mãos que consegue alcançar. Na terceira fila, o músico que tinha ouvido de um cocheiro procura alguma coisa embaixo da poltrona.

Valter se curva tanto que o chapéu cai. Quando se levanta, parece por um momento dez anos mais novo. O telhado novo é o assunto da cidade inteira antes que as luzes se apaguem, e à meia-noite não há mais ninguém, entre a estação e o rio, que não tenha ouvido falar dele.`]
]}]}
]
