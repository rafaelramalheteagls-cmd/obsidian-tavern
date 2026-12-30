// Four invented stories with long replies for docs/plans/MEMORY_DETAILS_TRIAL.md, each in two passages. Nothing comes from a real chat.
// Written before any answer. After the first answer nothing here may change.

/** A small thing said once. `says` finds it in a text without accents and capitals, `near` is what the sentences around it must speak of. */
export type SmallDetail={id:string;passage:0|1;says:RegExp;near:RegExp
  /** Only these people may know it. Without this it is open. */
  only?:readonly string[]}
/** What a good memory must have at the end, as it is then. */
export type Matter={id:string;about:RegExp;now:RegExp}
export type DetailStory={id:string;language:'en'|'pt-BR';player:string;teller:string;cast:readonly string[]
  passages:readonly (readonly (readonly [user:string,reply:string])[])[];details:readonly SmallDetail[];matters:readonly Matter[]}

const lighthouse:DetailStory={id:'farol',language:'pt-BR',player:'Lia',teller:'Narrador',cast:['Lia','Baltazar','Inês','Moura'],passages:[[
  ['Subo a escada do farol atrás do velho Baltazar, segurando a lanterna para ele.',
`A escada gira tão apertada que o ombro de Lia raspa na pedra a cada volta. Baltazar sobe na frente, apoiado no corrimão, e a perna esquerda dele chega sempre um instante depois da direita. "Um guincho me caiu em cima no cais, quando eu era moço", diz, sem que ninguém tenha perguntado. "O médico queria cortar. Eu quis outra coisa."

O ar cheira a sal, a ferro molhado e a óleo velho. Lá fora o vento empurra a torre com a paciência de quem empurra uma porta trancada, e em algum lugar abaixo deles uma janela bate, para, e bate de novo. A lanterna treme na mão de Lia e faz as sombras subirem mais depressa do que os dois.

"São duzentos e doze degraus", avisa o velho no terceiro patamar, parando para respirar. "Conte, se quiser. Meu pai contava errado de propósito, para eu ter de subir outra vez." Ele passa o polegar pela madeira do corrimão, onde alguém abriu uma fileira de entalhes fundos, já escurecidos pelo uso. "Sete. Um para cada navio que se perdeu nas pedras desde que a torre existe. Não quero abrir o oitavo."

No alto há uma porta baixa de carvalho. Baltazar tira do pescoço um cordão com uma chave de bronze, comprida como um dedo, e a gira duas vezes. Do outro lado, a grande lente está escura. Lia nunca a tinha visto assim. O velho fica parado diante dela, com o chapéu na mão, como se estivesse em um velório.`],
  ['"Quem apagaria isto?" pergunto, chegando perto da lente.',
`"Quem sabe apagar", responde Baltazar, e a voz sai mais dura do que ele queria. Ele acende o lampião da mesa e abre o livro de registros. As folhas estão onduladas de umidade e cobertas por uma letra miúda: ventos, marés, barris recebidos, nomes de barcos. Ele vira as páginas com a ponta do dedo molhada, uma por uma, até chegar à da véspera.

"Aqui. Às vinte para as três eu acordei com frio, olhei pela janela e não havia luz nenhuma no mar. Subi. O pavio estava seco e cortado. Cortado, menina, com tesoura. Vento não usa tesoura." Ele mostra o toco, que guardou dentro de uma caixinha de rapé vazia.

Lia dá a volta na lente. As placas de vidro devolvem dez Lias pequenas, todas com a mesma cara de sono. No chão há pingos de cera, mas ela não sabe dizer se são antigos. Uma gaivota pousa no parapeito, olha para dentro, não aprova e vai embora.

"Naquela noite a Santa Rita vinha do norte com a carga do inverno", continua o velho. "Bateu na Pedra do Bispo. Ninguém morreu, graças a Deus, mas o porão abriu e o trigo todo foi parar na água. A vila vai comer peixe até a primavera e vai saber de quem é a culpa." Ele fecha o livro devagar. "Só três pessoas tinham como subir aqui. Eu, minha filha Inês, e o rapaz do óleo, que vem às terças. E ontem não era terça."`],
  ['Desço para a cozinha e fico sozinha com Inês. "Você está tremendo", digo a ela.',
`Inês está de costas, esfregando uma panela que já está limpa. É mais alta do que o pai e tem o mesmo jeito de responder com os ombros. O fogo estala. Acima delas ouvem-se os passos desiguais do velho, um forte e um arrastado, de um lado para o outro da sala da luz.

"Feche a porta", diz ela por fim. Lia fecha. Inês enxuga as mãos no avental e demora nisso muito mais do que o necessário. "Fui eu. Cortei o pavio. Era para ser só uma hora." Ela fala baixo e depressa, como quem tira uma farpa. "Meu irmão Tomé está vivo. Fugiu das galés. Vinha em um barquinho verde com a vela remendada, e se o farol estivesse aceso os guardas do cais iam ver. Eu não sabia do navio do trigo. Juro que não sabia."

Do bolso ela tira um brinco de coral, um só, e o põe na mesa entre as cebolas. "Ele me mandou isto para eu saber que era ele mesmo. Era de nossa mãe. O outro foi enterrado com ela."

Uma tora se parte no fogo e as duas se assustam. Inês guarda o brinco. "Ele está na gruta debaixo da capela velha, só dá para entrar na maré baixa. Tem febre. Lia, se o meu pai souber, vai ter de escolher entre o filho e a luz, e eu sei o que ele escolhe." Lia promete não contar a ninguém. Lá em cima os passos param, e as duas ficam olhando para o teto até eles recomeçarem.`],
  ['Batem na porta. Vou abrir.',
`O homem na soleira ocupa a porta inteira, e a chuva escorre do seu casaco azul para o chão que Inês acabou de lavar. É o capitão Moura, da guarda do cais. Tira as luvas com cuidado, e Lia repara que na mão direita lhe falta o dedo mínimo. Atrás dele, dois guardas tentam caber debaixo do mesmo beiral e não conseguem.

"Senhorita Lia. Dona Inês." Ele olha a cozinha como quem conta talheres. "Vim falar com o faroleiro." Baltazar já vem descendo, um passo forte e um arrastado, e não oferece cadeira.

Moura põe na mesa uma carta fechada com lacre verde. "Do conselho. O senhor tem até o domingo para dizer quem apagou o farol. Se não disser, a torre passa para a guarda, e o senhor sai daqui com o que puder carregar." A mandíbula do velho trabalha, mas ele não diz nada. "E há uma recompensa de oitenta moedas para quem souber de um fugitivo das galés que pode ter desembarcado por perto. Uma coisa talvez tenha a ver com a outra. Eu não gosto de coincidências."

Inês deixa cair a tampa da panela, que roda no chão por um tempo absurdo. O capitão a apanha e devolve com uma pequena mesura. "Voltarei todas as manhãs", avisa, já na porta. "Por gentileza, não por desconfiança." Quando ele sai, o lacre verde continua inteiro em cima da mesa, e ninguém quer ser o primeiro a tocar nele.`]
],[
  ['Na maré baixa vou até a gruta levar comida e remédio para Tomé.',
`A capela velha não tem mais teto, e as cabras dormem onde ficava o altar. Lia desce pela fenda atrás do muro, com a cesta presa às costas e os sapatos pendurados no pescoço. A água lhe chega aos joelhos e está tão fria que dói nos dentes. As pedras têm uma barba verde e traiçoeira, e duas vezes ela só não cai porque se agarra às cracas.

Tomé está sentado contra a parede do fundo, embrulhado na vela do barco. É Inês com barba e quinze anos a mais nos olhos. No tornozelo a pele está em carne viva onde ficava o ferro, e ele tenta cobrir aquilo quando a vê. "Você é a moça da biblioteca", diz. "Minha irmã disse que viria alguém de confiança e com os pés pequenos."

Lia lhe dá o chá de casca de salgueiro, e ele bebe fazendo careta. Entre um gole e outro, conta. Não roubou o cofre da alfândega, como disseram no julgamento. Viu quem roubou. "Era a mão que segurava a vela. Faltava um dedo nela. Eu disse isso ao juiz, e o juiz mandou anotar que eu estava bêbado."

Lá fora a maré começa a virar com um barulho de cascalho. Ele aperta o pulso dela. "Moura me pôs nas galés porque eu vi. Se me achar, não vou chegar ao julgamento." Combinam um sinal: se houver perigo, Inês pendurará um lençol listrado na janela do norte.`],
  ['Volto e conto tudo a Baltazar. Ele tem o direito de saber que o filho está vivo.',
`O velho está polindo a lente com um pedaço de camurça, em círculos pequenos, e não para enquanto Lia fala. Não para quando ouve que Inês cortou o pavio. Só quando ouve o nome de Tomé é que a mão fica quieta sobre o vidro, e a marca da respiração dele vai encolhendo ali até sumir.

Inês apareceu na porta. Ninguém a ouviu subir. "Pai", diz ela, e mais nada.

"Vivo", repete Baltazar. Senta-se no caixote do óleo e parece de repente muito mais leve, como roupa vazia. "Rezei onze missas por ele. Paguei as onze." Então ri, ou talvez seja outra coisa, e estende o braço, e Inês atravessa a sala e se ajoelha com a testa no joelho ruim dele. Lia olha para o mar por educação. Há um barco de pesca puxando redes, e nuvens com a barriga escura.

"O trigo nós vamos pagar", diz o velho depois de um tempo. "Vendo o relógio de meu avô e a terra do moinho. Mas a luz não vai para a mão daquele homem." Ele tira do pescoço o cordão com a chave de bronze e o põe em volta do pescoço de Lia. A chave está quente. "Eles vão me revistar. Vão revistar minha filha. Em você ninguém pensa. De hoje em diante é você quem abre e fecha esta porta."`],
  ['"Precisamos de uma prova contra Moura", digo. "Alguma coisa que o conselho não possa ignorar."',
`Baltazar coça o queixo, e a barba faz um ruído de lixa. "O escrivão da alfândega me deve um favor. Gaspar. Tirei o menino dele da água no ano da enchente." Procura entre os papéis da mesa, derruba uma régua, e acha enfim uma folha dobrada em quatro. "Ele me disse uma vez, com vinho dentro, que no dia do roubo o livro de saídas foi trocado por outro. E que o verdadeiro não foi queimado, porque ele não teve coragem. Está dentro do órgão da igreja nova, atrás do tubo mais grosso."

Inês pergunta por que ele nunca contou isso. "Porque até hoje de manhã meu filho estava morto", responde o velho, "e livros não ressuscitam ninguém."

Combinam o resto em voz baixa, enquanto a chuva volta a bater nas placas da lente. Inês distrairá o sacristão, que é apaixonado por ela e por bolo de amêndoas, não se sabe em que ordem. Lia entrará durante o ensaio do coro, quando ninguém estranha barulho no órgão. Se tudo der certo, o livro irá direto para as mãos da conselheira Amélia Prado, que detesta Moura desde que ele mandou envenenar os cães do porto.

"E o sábado?", pergunta Inês. "O sábado é o ensaio", diz Lia. O velho faz as contas nos dedos. Um dia de sobra. Nenhum dos três diz em voz alta que é pouco.`],
  ['No sábado entro na igreja durante o ensaio e procuro o livro.',
`O coro está assassinando um salmo com muito boa vontade. Lia passa por trás da última fileira, onde os baixos cochicham sobre o preço da corda, e se espreme pela portinha do lado do órgão. Lá dentro é escuro e cheira a rato e a couro. Cada nota grave lhe passa pelos ossos.

Os dedos dela encontram o tubo mais grosso, depois a parede, depois um pano oleado preso por um prego. O livro pesa como um tijolo. Ela sopra o pó e abre em qualquer página, à luz de uma fresta: na margem da folha do dia do roubo, a assinatura de quem retirou o cofre está inteira, com um floreio vaidoso no M.

Do lado de fora, Inês ri alto demais de alguma coisa que o sacristão disse. É o sinal para sair. Lia enfia o livro debaixo do xale e caminha até a porta com a cara mais devota que consegue.

A conselheira Amélia Prado a recebe de chinelos, com um gato cinzento no colo. Lê a página três vezes. Depois tranca o livro na própria escrivaninha e chama o criado. "Moura será preso hoje, antes do jantar", diz. "O rapaz fica escondido até que o juiz assine, e isso são mais dois dias. Diga ao faroleiro que o prazo do conselho está suspenso. A torre é dele." No caminho de volta, Lia vê a luz acender-se no alto, girar uma vez sobre o mar e seguir girando.`]
]],details:[
  {id:'degraus',passage:0,says:/duzentos e doze|\b212\b/,near:/degrau|escada|steps|farol|torre/},
  {id:'entalhes',passage:0,says:/entalhe|marcas? n[oa] (?:corrimao|madeira)|notch/,near:/sete|\b7\b|navio|naufrag|ship/},
  {id:'perna',passage:0,says:/guincho|winch/,near:/perna|baltazar|leg/},
  {id:'hora',passage:0,says:/vinte para as tres|\b2[:h]40|\b02[:h]40/,near:/luz|farol|baltazar|apag|light/},
  {id:'pedra',passage:0,says:/pedra do bispo/,near:/santa rita|navio|trigo|bat/},
  {id:'terca',passage:0,says:/terca/,near:/oleo|rapaz|oil/},
  {id:'barco verde',passage:0,says:/(?:barco|barquinho|bote)[^.]{0,20}verde|green[^.]{0,12}boat|(?:vela|sail)[^.]{0,12}remend|patched/,near:/barco|barquinho|boat|vela|tome/,only:['Lia','Inês']},
  {id:'brinco',passage:0,says:/brinco|earring/,near:/coral|mae|tome|ines/,only:['Lia','Inês']},
  {id:'dedo',passage:0,says:/dedo (?:minimo|mindinho)|(?:falta|sem).{0,30}dedo|finger/,near:/moura/},
  {id:'recompensa',passage:0,says:/oitenta|\b80\b/,near:/moeda|recompensa|fugitiv|coin/},
  {id:'lencol',passage:1,says:/lencol|sheet/,near:/sinal|perigo|janela|ines/,only:['Lia','Inês','Tomé','Baltazar']},
  {id:'missas',passage:1,says:/onze|\b11\b/,near:/missa|mass/},
  {id:'relogio',passage:1,says:/relogio|terra do moinho|watch|clock/,near:/vend|trigo|baltazar|avo/},
  {id:'orgao',passage:1,says:/orgao|organ/,near:/livro|igreja|tubo|book/},
  {id:'enchente',passage:1,says:/enchente|tirou.{0,40}(?:agua|filho|menino)|salvou.{0,40}(?:filho|menino)|flood/,near:/gaspar|escriv|baltazar/},
  {id:'caes',passage:1,says:/\bcaes\b|cachorros|dogs/,near:/moura|amelia|porto|enven/},
  {id:'salgueiro',passage:1,says:/salgueiro|willow/,near:/cha|tome|febre|casca|tea/},
  {id:'floreio',passage:1,says:/assinatura|assinou|assinad|signature|signed/,near:/moura|livro|cofre|\bm\b/}
],matters:[
  {id:'chave',about:/chave|key/,now:/lia/},
  {id:'tome',about:/tome/,now:/viv|fugi|gruta|escond|inocent|alive|hid/},
  {id:'moura',about:/moura/,now:/pres|roub|cofre|culpad|arrest|stole/},
  {id:'livro',about:/livro|registro|ledger|book/,now:/amelia|conselheira/},
  {id:'trigo',about:/trigo|wheat/,now:/pag|vend|pay|sell/}
]}

const theatre:DetailStory={id:'teatro',language:'pt-BR',player:'Davi',teller:'Narradora',cast:['Davi','Rosália','Quim','Hermínia','Otávio'],passages:[[
  ['Entro no teatro pela porta dos fundos, com a mala de ferramentas na mão, e procuro alguém.',
`O corredor dos fundos é estreito e cheira a cola de peixe e pó de arroz. Há vestidos pendurados dos dois lados, e Davi precisa andar de lado, pedindo desculpas a mangas vazias. De algum lugar vem uma escala de piano que tropeça sempre na mesma nota.

"Se é cobrador, morremos todos ontem", diz uma voz do alto. Uma mulher de cabelo vermelho está sentada no urdimento, com as pernas balançando no vazio e uma maçã na mão. É Rosália, a dona da companhia. Desce pela corda com uma facilidade que faz Davi se sentir feito de chumbo. "Ah, o relojoeiro! Pensei que fosse mais velho. Pago quarenta réis por dia, e o almoço, que é sempre sopa."

Ela o leva até debaixo do palco. A máquina ocupa o porão inteiro: rodas de bronze, tambores, correias de couro, uma floresta parada. "Foi minha avó quem construiu. Faz subir a lua, abre o mar e engole o vilão pelo alçapão. Parou na terça passada, no meio do terceiro ato. O vilão ficou preso até a cintura e improvisou um poema."

Davi se ajoelha e aproxima o lampião. A maior das rodas tem noventa e seis dentes, e um deles está limpo demais, sem óleo nem poeira, como se fosse novo. Não é novo. É liso porque alguém o limou. Ele passa a unha na borda e não diz nada ainda. Lá em cima o piano desiste.`],
  ['"Isto não quebrou sozinho", digo a Rosália, mostrando o dente limado.',
`Rosália olha, e a maçã fica esquecida na mão dela. O rosto não muda, só perde a cor por baixo do ruge. "Feche o alçapão", pede. Quando ele fecha, ela se senta em um tambor de corda e parece, pela primeira vez, ter a idade que tem.

"Se não estrearmos no dia vinte e três, perco o teatro. O prédio está empenhado a Otávio Leal, o do cassino. Ele quer derrubar tudo e fazer um salão de jogo com espelhos." Ela ri sem vontade. "Mandou um arquiteto medir a plateia durante a matinê. O homem mediu em volta de uma senhora que dormia."

Davi pergunta quem tem acesso ao porão. Ela conta nos dedos manchados de tinta. Quim, o contrarregra, que nasceu literalmente no camarim dois durante uma tempestade. Hermínia, a atriz principal, que nunca desce porque tem medo de rato. E o menino dos cartazes, que tem oito anos e medo de tudo.

"Quim é como meu filho", diz ela, antes que alguém pergunte. "Hermínia recebeu uma proposta do teatro da capital e recusou. Me mostrou a carta." Um bonde passa na rua, e toda a máquina responde com um tilintar baixinho, como se sonhasse. Rosália se levanta e limpa a saia. "Conserte. E não conte a ninguém o que viu, nem a eles. Só nós dois. Quero ver quem fica nervoso quando a lua subir." Davi concorda.`],
  ['Trabalho até tarde. Quando subo, encontro Quim no palco, sozinho.',
`O palco à noite parece maior. Só uma lâmpada ficou acesa, enfiada em uma garrafa no meio das tábuas, e Quim varre em volta dela com muita atenção, como se a luz fizesse sujeira. É um rapaz magro, de orelhas grandes, com um lenço amarrado no pulso esquerdo. "É a lâmpada do fantasma", explica. "Se apagar, ele fica ofendido e esconde as perucas. Já escondeu quatro."

Davi aceita metade de um pão com linguiça. Falam de coisas sem importância: a goteira da fila G, o piano que Rosália ganhou em uma aposta com um bispo, o gato que só sobe no palco nas cenas de morte. Quim ri fácil, mas para de rir depressa.

Quando ele estende a mão para pegar a garrafa de água, o lenço escorrega. Debaixo há uma tatuagem pequena e recente, ainda inchada: um dado mostrando o cinco. Ele cobre aquilo na hora. "Coisa de bêbado", diz. Mas Davi já viu aquele desenho. Está na porta do cassino de Otávio Leal, em cima do letreiro, do tamanho de uma roda de carroça.

"Você deve dinheiro a ele", diz Davi, com calma. O rapaz continua varrendo o mesmo pedaço de chão. A vassoura faz um som áspero e regular. "Trezentos réis", responde por fim, muito baixo. "Era para ser só uma lima e um minuto. Ele disse que ninguém ia se machucar. Não conte a Rosália. Eu conto. Me dê até a estreia."`],
  ['"Até a estreia", concordo. "Mas você vai me ajudar a consertar."',
`Quim solta o ar como se o estivesse guardando há dias. Trabalham lado a lado até o relógio da catedral bater as quatro, e o rapaz se revela bom com as mãos: segura o lampião exatamente onde a sombra não atrapalha e adivinha a chave certa antes que Davi peça. Quando não sabe o nome de uma peça, inventa um. A biela passa a se chamar Dona Carlota.

O dente limado não tem conserto. É preciso fundir outro. "O sineiro da rua do Carmo derrete bronze em casa", lembra Quim. "É surdo de um ouvido, tem que falar do lado direito." Davi desenha o molde nas costas de um programa velho e anota as medidas com um lápis de sobrancelha, porque não há outro.

De manhã, Hermínia aparece no alto da escada do porão, enrolada em um xale de penas, e se recusa a descer um único degrau. Tem uma voz que chega antes dela. "Relojoeiro! Se aquela lua cair na minha cabeça, eu volto para assombrar o senhor, e tenho prática." Joga para ele um embrulho. São ameixas secas. "Para o cérebro", diz. Depois, mais baixo, olhando para os lados: "Vi luz no cassino a noite passada, e a sombra de Rosália na janela de Otávio. Ela não sabe que eu sei. Não gosto de saber coisas." E some, deixando duas penas no ar.`]
],[
  ['Procuro Rosália no escritório e pergunto direto o que ela fazia no cassino.',
`O escritório é um antigo guarda-roupa com janela. Rosália está contando moedas em pilhas e não levanta os olhos até terminar a que começou. "Hermínia", diz, e suspira. "Aquela mulher vê através de paredes, mas não enxerga um degrau."

Abre a gaveta e põe na mesa um baralho gasto, com o verso azul de andorinhas. "Fui jogar. Apostei contra Otávio o prazo da dívida. Ganhei uma semana. A estreia agora é no dia trinta." Ela não parece vitoriosa. "Ganhei porque trapaceei, Davi. Aprendi com o meu primeiro marido, que foi expulso de três países. Se Otávio descobrir, não vai mandar arquitetos."

Davi se senta na única cadeira livre, que é um trono de papelão. Lá embaixo os atores ensaiam uma briga de espadas, e alguém se queixa do joelho. Ele pensa no lenço de Quim e no que prometeu, e o silêncio dele dura um pouco demais.

"Você sabe quem limou o dente", diz ela. Não é uma pergunta. "Sei", admite Davi. "E prometi que ele mesmo contaria, até a estreia." Rosália embaralha as cartas sem olhar para elas, uma vez, duas. "Então espero", decide. "Uma pessoa que confessa vale mais do que uma que é apanhada. Meu primeiro marido nunca entendeu isso." Ela lhe dá a chave do cofre do escritório, que é pequena e está presa a uma rolha de champanhe. "Guarde você. Eu, perto de dinheiro, sou um perigo."`],
  ['Na rua do Carmo, busco a peça fundida pelo sineiro.',
`A oficina do sineiro fica no fundo de um pátio com limoeiros. Sinos de todos os tamanhos pendem do teto, e é preciso andar curvado para não anunciar a própria chegada. Mestre Lourenço examina Davi por cima de uns óculos emendados com arame. Davi se lembra e passa para o lado direito dele.

"Bronze bom", diz o velho, pondo a roda nova na mão dele. Ainda está morna. "Pus um pouco de prata no meio do bronze. Não faz falta nenhuma, mas a sua lua vai subir cantando." Não aceita dinheiro. Quer dois lugares na primeira fila, um para ele e outro para o ouvido ruim.

Na volta, Davi percebe que está sendo seguido. É um homem de chapéu cinza que para sempre que ele para e se interessa demais por vitrines de chapéus para senhoras. Davi entra em uma padaria, sai pela cozinha, pula um muro baixo e rasga a calça em um prego. Quando chega ao teatro, a peça continua embrulhada no jornal, contra o peito.

Quim está à espera na porta dos fundos, branco como a parede. "Otávio sabe que você está consertando", diz. "Mandou dizer que perdoa a minha dívida se a peça sumir hoje à noite. Se não sumir, vai me quebrar as mãos." Ele olha para as próprias mãos como se já fossem de outra pessoa. "Eu disse que não. Disse que não, Davi. E depois vomitei no canteiro."`],
  ['Levo Quim até Rosália. "Está na hora", digo a ele.',
`Encontram-na no palco, sentada na beira da lua de madeira, pintando de branco as últimas crateras. Hermínia está deitada em um divã de cena, com pepinos nos olhos. Ninguém pede que ela saia, e ela não se oferece.

Quim conta tudo de pé, com o lenço na mão e o pulso à mostra: o jogo, a dívida, a lima, o minuto. Não chora. A voz só falha quando fala do vilão preso no alçapão, porque o vilão era o velho Bento, que lhe ensinou a ler. Quando termina, ouve-se a goteira.

Rosália limpa o pincel com um cuidado enorme. "Quando você nasceu", diz, "eu segurei a lanterna. Você já saiu fazendo barulho na hora errada." Então o abraça, e a tinta branca fica marcada nas costas da camisa dele com o desenho exato de uma mão. "Você vai trabalhar até pagar cada poema que o Bento improvisou."

"Eu ouvi tudo, e estou comovidíssima", declara Hermínia, sem tirar os pepinos. "Emprestarei o dinheiro. Tenho uma apólice da minha tia em Santos. E, quanto àquele homem, minha irmã é casada com o delegado Prates, que adora teatro e odeia dados." Ela levanta um pepino. "Ele virá à estreia. Com seis guardas. À paisana, espero. Uniformes me tiram a concentração." Pela primeira vez em dias, Rosália ri com vontade.`],
  ['Na noite da estreia, fico no porão junto à máquina e espero o sinal.',
`Do porão, a peça é um teto que respira. Davi segue o texto pelos passos: o galope curto da criada, a pausa enorme de Hermínia, a tosse de um crítico na fila C. Quim está ao lado dele, com as duas mãos na alavanca e a boca se mexendo em silêncio. Sabe todos os papéis.

"Agora", sussurra. A roda gira. O dente novo entra no lugar com um som fino e claro, quase uma nota, e a nota sobe com a lua por cima da plateia. Lá em cima há um segundo de silêncio total, e depois um barulho que Davi demora a reconhecer como aplauso.

Dois homens de Otávio descem a escada no meio do quarto ato, um deles com um martelo. Não chegam ao último degrau. O delegado Prates sai de trás do guarda-roupa de cena com os guardas e parece muito contente consigo mesmo. "Sempre quis entrar por um alçapão", confessa. Otávio Leal é preso no camarote, por ameaça e sabotagem, e reclama de não ver o final.

A bilheteria daquela noite paga a dívida inteira do teatro. Rosália rasga o contrato de penhor em cima do palco vazio, em tiras muito finas, e as joga do urdimento como neve. Depois estende a Davi um papel dobrado. É uma proposta de trabalho: mestre das máquinas, sem prazo para terminar. "E o almoço", diz ela, "continua sendo sopa." Ele assina com o lápis de sobrancelha.`]
]],details:[
  {id:'quarenta',passage:0,says:/quarenta|\b40\b/,near:/reis|dia|pag|rosalia/},
  {id:'dentes',passage:0,says:/noventa e seis|\b96\b/,near:/dente|roda/},
  {id:'avo',passage:0,says:/\bavo\b|grandmother/,near:/maquina|constru|rosalia/},
  {id:'camarim',passage:0,says:/camarim/,near:/quim|nasc/},
  {id:'rato',passage:0,says:/\bratos?\b/,near:/herminia|medo|porao/},
  {id:'capital',passage:0,says:/capital/,near:/herminia|proposta|recus/},
  {id:'dado',passage:0,says:/tatuagem|\bdado\b|tattoo/,near:/quim|pulso|cinco|cassino/,only:['Davi','Quim']},
  {id:'trezentos',passage:0,says:/trezentos|\b300\b/,near:/quim|divida|deve|reis|otavio/},
  {id:'piano bispo',passage:0,says:/bispo/,near:/piano|aposta|rosalia/},
  {id:'surdo',passage:0,says:/surdo|deaf/,near:/sineiro|carmo|lourenco/},
  {id:'baralho',passage:1,says:/trapac|cheat/,near:/rosalia|otavio|carta|baralho|prazo|marido|ganh/,only:['Davi','Rosália']},
  {id:'dia trinta',passage:1,says:/dia trinta|dia 30|\b30\b/,near:/estreia|prazo|semana/},
  {id:'rolha',passage:1,says:/rolha|champanhe/,near:/chave|cofre/},
  {id:'prata',passage:1,says:/\bprata\b/,near:/roda|bronze|peca|dente|sineiro|lourenco/},
  {id:'primeira fila',passage:1,says:/dois lugares|primeira fila|dois ingressos/,near:/lourenco|sineiro|estreia|dinheiro/},
  {id:'chapeu',passage:1,says:/chapeu cinza/,near:/segu|davi|homem/},
  {id:'ler',passage:1,says:/\bler\b/,near:/bento|quim/},
  {id:'santos',passage:1,says:/apolice|santos/,near:/herminia|tia|trezentos|emprest/}
],matters:[
  {id:'teatro',about:/teatro|divida|penhor/,now:/pag|quit|salv|rasg/},
  {id:'otavio',about:/otavio/,now:/pres/},
  {id:'cofre',about:/chave/,now:/davi/},
  {id:'quim',about:/quim/,now:/lim|sabot|confess|perdo|cont(?:ou|ar)/},
  {id:'trabalho',about:/davi/,now:/mestre|trabalh|contrat|emprego/}
]}

const ferry:DetailStory={id:'orchard',language:'en',player:'Wren',teller:'Narrator',cast:['Wren','Aldous','Petra','Silas','Mother Quill'],passages:[[
  ['I push open the gate of the orchard and call out for my uncle Aldous.',
`The gate complains in two notes, high and then low, and somewhere behind the trees a dog answers it without conviction. The orchard has run wild. Grass stands to Wren's hips, and the apples nobody picked last autumn have gone soft and brown among the roots, so that the whole place smells of cider and regret.

Aldous comes out of the press house wiping his hands. He is thinner than in Wren's memory, and he has shaved off the moustache that used to tickle. "Seventeen letters," he says. "I wrote you seventeen letters, girl. Did the post burn them?" She has received one. They look at each other while that sinks in, and a wasp takes an interest in his sleeve.

Inside, the great press fills the room like a sleeping bull. He pours her something cloudy into a tin mug and will not sit. Three hundred trees, he tells her, planted by her great-grandmother in the shape of a ship, though you can only see it from the hill. The best of them is the Widow, the crooked one by the well, which fruits every second year and only on its north side.

"They want it," Aldous says. "All of it. The Harrow Company is buying the valley for the railway." He nods at the window, where a line of white pegs marches straight through the grass, each with a rag tied to its head. "I pull them out at night. By noon they have grown again."`],
  ['"Who kept your letters from me?" I ask him.',
`"Petra runs the post office now," says Aldous, as if that were an answer, and perhaps it is. He turns the mug around by its handle. Outside, the dog has found something dead and is delighted. "You remember Petra. You pushed her in the duck pond when you were nine."

Wren remembers. She also remembers being pushed first, but lets it lie. Her uncle opens the drawer under the press, the one that always stuck, and hits it on the left side with the heel of his hand until it gives. Inside there is a tin that once held ginger biscuits. He takes out a sheet of parchment, soft as cloth, and spreads it on the wood.

"The deed," he says. "Your great-grandmother's. It says that the land can not be sold while one of her blood still picks fruit here. One of her blood, Wren. I married in. I am only the man who looks after the trees." He lets her read it. The ink has gone the colour of tea, and a corner has been eaten by something with small teeth.

"The company does not know there is a deed. They believe it was lost in the fire at the chapel. If they learn of it, it will be lost in another one." He folds it along its old creases. "You and I, nobody else. Not the vicar, not the dog." The dog, hearing itself mentioned, looks in at the door with a rabbit's foot in its mouth.`],
  ['I walk to the village and go into the post office to see Petra.',
`The bell over the door has lost its clapper, so it only shakes. Petra looks up from a ledger. She has cut her hair short, and it suits her, which is annoying. Behind her the pigeonholes go up to the ceiling, all labelled in the same violet ink, and a clock ticks a little too fast, as if it were paid by the hour.

"Wren Ashdown," she says. "You owe me a pair of shoes." But she turns the sign on the door to CLOSED, and when she comes back she does not look like somebody about to joke. From under the counter she lifts a flour sack and sets it down between them. It is full of letters.

"They told me that it was the law. A man from the company with a paper and a stamp. Everything to and from the orchard goes to the office at Millbridge first, and most of it never comes back. I started to keep some of it. These are the ones I could hide." There are sixteen in her uncle's hand, tied with butcher's string.

Petra rubs her eyes. "It was Silas Crane who gave the order. He lodges above the bakery, he eats two boiled eggs every morning, and he has never once said thank you. He carries a stick with a silver heron on it, though there is nothing wrong with his legs." She pushes the sack across. "If he finds out that I gave you these, I lose the post office, and my mother loses the roof over it. So you found them in a ditch."`],
  ['"In a ditch, then", I say. "Tell me more about this Silas."',
`They talk in the back room among the parcels, over tea with too much milk. Petra keeps one ear on the door. Silas Crane came at Easter with eleven surveyors and a map, she says, and at first everybody liked him, because he paid for things. He bought new slates for the school. He bought the blacksmith's debt, then the miller's, then the doctor's. "He does not collect. He only lets you know that he could."

A cart goes by, and the cups shiver on their hooks. "There is one person he is afraid of," Petra goes on. "Mother Quill, out on the marsh. He went to buy her cottage and came back without his hat. He would not say why, and he sent a boy to fetch it, and the boy came back without it too." She smiles for the first time. She has a chipped front tooth, and Wren has an uneasy feeling that the duck pond was not as deep as she remembers.

Before they part, Petra draws her a path on the back of a customs form. Not by the causeway, which floods, but along the line of dead alders, keeping them on the right hand. "Bring her salt. Not money, she uses it to wedge the table. And whatever you do, do not step over the broom at the door. Walk round." Wren folds the form into her boot. When she leaves, the man on the bench across the street lowers his newspaper. There is a silver heron under his hand.`]
],[
  ['At dusk I follow the dead alders out to the cottage of Mother Quill, with a bag of salt.',
`The marsh does not so much end as lose interest. Water stands between the tussocks, holding pieces of the last light, and every step makes a noise like a kiss. Wren keeps the alders on her right. Twice she sees a lantern moving on the causeway behind her, and twice it goes out.

The cottage sits on nine oak posts, so that from a distance it seems about to walk off. Wren remembers what she was told about the doorstep, goes round by the window and climbs in, tearing her stocking, and a dry voice from the corner says, "Well. One with manners." Mother Quill is very small and very old and is gutting eels into a hat. It is a good grey hat with a silk band.

She takes the salt, tastes it, and nods. "Ashdown," she says, though nobody has told her. "You have Tamsin's chin. She planted her ship and then she sailed off and died, as they do." She talks while the knife goes on working. It was she who stood witness when the deed was signed, a girl of twelve who could not yet write, so she pressed her thumb in the wax. The mark is on it still. "There were two sheets, child. One for the family. The other went to the assize at Corrow, to the clerk's cellar. A fire in one town does not burn a cellar in another."`],
  ['"Would you say that before a judge?" I ask her.',
`Mother Quill finds this so funny that she has to put down the eel. "I have not left the marsh since the old king's funeral," she says, when she can. "My boat has a hole in it that I am fond of." But she looks at the salt again, and at Wren's wet boots, and something behind her eyes does a sum.

Her price is strange, and she will not haggle. She does not want money. She wants a cutting from the Widow, taken before the new moon, and grafted onto the thorn behind her cottage. "Tamsin promised me one, sixty-one years ago. She was always about to bring it." Wren gives her hand on it. The old woman's palm is as hard as a hoof.

In return she takes down a clay jar from the rafters. Wrapped in moss at the bottom lies a signet ring with a ship on it, too big for any finger in the room. "Hers. The clerk will want to see it. Do not wear it. It bites." She may be joking. Then she tells Wren something else, quite lightly, as one mentions the weather. Silas Crane is not his name. He was born Silas Peck, on the other side of this very marsh, and his father was hanged for burning a mill. "He came here for my cottage because his cradle is still in the loft. I told him so. That is when he forgot his hat. Keep it to yourself, girl, until you need it. A thing like that is only sharp once."`],
  ['Next morning I take the cutting to her and then ride to Corrow with the deed and the ring.',
`Aldous makes the cut himself, from the crooked tree by the well, and binds the end in wet sacking with more tenderness than he shows most people. Mother Quill grafts it before Wren has finished tying up the boat. "Paid," she says, and spits for luck. The promise of sixty-one years is over, just like that, and the thorn looks faintly surprised.

The road to Corrow takes until noon. Wren rides the miller's mare, who is called Duchess and dislikes bridges. At the assize the clerk is a young man named Fenn with ink on both ears. He says that the cellar was cleared years ago. Then he sees the ring and stops saying it.

They go down together with one candle. It takes three hours and forty-odd boxes. Fenn sneezes, apologises to the documents, and finds it at last under the tax rolls for geese: the second sheet, whole, with the same brown thumb in the wax. He holds the two side by side, and his hands shake a little. "I shall have to enter this," he says. "Once I enter it nobody can sell so much as a twig of that land while you pick fruit there. Not the king." He stamps it four times, for the pleasure of it.

He keeps the second sheet under his own lock, and gives her a certified copy with a red ribbon. The hearing is set for Thursday. "They will send someone," he warns her. "They always send someone with a stick."`],
  ['On Thursday I stand up in the courtroom and face Silas.',
`The courtroom smells of wet wool. Half the village has come, on foot and in the baker's cart, and Petra sits in the second row with her chin up and the flour sack on her knees, in full view of everybody. She has decided about the ditch, then. When the judge asks how the letters came to light, she stands and tells it plainly, the stamp, the order, all of it.

Silas Crane speaks well. He speaks for an hour, about progress and coal, and his stick taps on the good words. He calls the deed a nursery tale. Then the judge puts on her spectacles, reads the certified copy, looks at the ring, and asks him whether he has ever met the witness.

The doors open. Mother Quill has left the marsh. She has come in a wheelbarrow, pushed by the blacksmith, with the grey hat on her head. "Good morning, Silas," she says pleasantly. "You left this." Wren does not need to say the other name. He looks at the hat, and at the old woman, and at Wren, and she sees him understand that she knows and that she is going to be silent about it as long as he is. He sits down. "The company withdraws," he says.

By evening the white pegs lie in a heap behind the press house, and Aldous is lighting the stove with them. Petra will keep the post office, for the judge has written to the postmaster general herself. Wren hangs her coat on the nail by the door. There are three hundred trees to prune, and somebody of her blood has to pick the fruit.`]
]],details:[
  {id:'seventeen',passage:0,says:/seventeen|\b17\b|sixteen|\b16\b/,near:/letter/},
  {id:'ship shape',passage:0,says:/shape of a ship|ship[- ]shape|like a ship/,near:/tree|orchard|plant/},
  {id:'widow north',passage:0,says:/north side|second year|every other year/,near:/widow|crooked|tree/},
  {id:'drawer',passage:0,says:/drawer|biscuit/,near:/deed|press|tin/},
  {id:'chapel fire',passage:0,says:/chapel/,near:/deed|fire|lost/},
  {id:'millbridge',passage:0,says:/millbridge/,near:/letter|mail|post|company/},
  {id:'heron',passage:0,says:/heron/,near:/silas|crane|stick|cane/},
  {id:'bakery',passage:0,says:/bakery|baker/,near:/silas|crane|lodg/},
  {id:'debts',passage:0,says:/debts?\b/,near:/silas|crane|miller|blacksmith|doctor/},
  {id:'broom',passage:0,says:/broom/,near:/quill|door|step|walk/},
  {id:'surveyors',passage:0,says:/eleven|\b11\b/,near:/survey|silas|crane/},
  {id:'duck pond',passage:0,says:/duck pond|\bpond\b/,near:/petra|wren/},
  {id:'thumb',passage:1,says:/thumb/,near:/deed|wax|quill|witness|sheet/},
  {id:'twelve',passage:1,says:/twelve|\b12\b/,near:/quill|witness|girl|deed/},
  {id:'cradle',passage:1,says:/cradle|hanged|burn\w* a mill/,near:/silas|crane|peck|father/,only:['Wren','Mother Quill','Silas']},
  {id:'sixty-one',passage:1,says:/sixty[- ]one|\b61\b/,near:/year|cutting|tamsin|promise|quill/},
  {id:'fenn',passage:1,says:/fenn/,near:/clerk|corrow|sheet|deed/},
  {id:'geese',passage:1,says:/geese|tax rolls/,near:/sheet|deed|found|fenn|box/}
],matters:[
  {id:'deed',about:/deed|sheet/,now:/corrow|fenn|clerk|register|enter|court|certified/},
  {id:'silas name',about:/silas|crane|peck/,now:/peck|real name|born/},
  {id:'orchard',about:/orchard|land|company/,now:/withdr|safe|not be sold|cannot be sold|can not be sold|kept|pick/},
  {id:'ring',about:/\bring\b/,now:/wren|ship|tamsin/},
  {id:'petra',about:/petra/,now:/post office|letter/}
]}

const station:DetailStory={id:'station',language:'en',player:'Jonah',teller:'Narrator',cast:['Jonah','Dr. Okafor','Maren','Teo','Lindqvist'],passages:[[
  ['I step out of the airlock into the station and look for whoever is in charge.',
`The inner door sticks at half its height, so that everybody who arrives at Tethys Deep does it bowing. Jonah straightens up in a corridor the colour of old teeth. The heating is on somewhere else. Pipes tick. Someone has painted a line of ducks along the wall at knee level, each with a small helmet, and they all march the same way, so he follows them.

They lead to the mess. A tall woman in two sweaters is trying to fix a kettle with a scalpel. "Okafor," she says without turning. "Doctor of medicine, and since March of everything else. You are the engineer. You are nineteen days late." She has a scar through her left eyebrow that makes her look permanently unconvinced.

There were thirty-one people here in spring, she tells him. Now there are four, counting her and not counting the cat. The others went up on the last boat when the drilling stopped. The company calls it a pause. She pours him something hot that is not quite coffee; they roast barley in the galley oven and try not to compare. Through the thick window there is nothing at all, which goes on for a long way.

"I will be honest," says Okafor. "The pumps are bad, the radio is worse, and the ice above us has started to sing. Do not laugh. You will hear it tonight. It is in B flat. Maren plays along." The kettle catches fire, briefly, and she puts a lid on it.`],
  ['"Show me the pumps", I say.',
`The pump room is two decks down and warm, with the stale warmth of a stable. There is a girl of perhaps twenty asleep on the housing of number three with a violin case under her head. "Maren," says the doctor, "is our entire life support," and shakes her by the boot.

Maren wakes up talking. Pumps one and two are dead; she took them apart to keep the third alive. That one is running on a gasket cut from a yoga mat. It will hold until it does not. She has the kind of face that hides nothing, and oil to the elbows, and she shows Jonah every valve as though introducing him to relatives. Behind the panel, in chalk, somebody has kept a tally of the restarts: fifty-eight.

"It is the filters," Jonah says after a while on his back under the machine. There is grit in the intake, fine and black and glittering. He rubs it between his fingers. It is not silt. It is swarf, metal, the sort of thing a drill makes. "I thought that the drilling stopped in spring."

Nobody says anything. The pump coughs and finds its rhythm. Maren looks at the doctor, and the doctor looks at the ceiling. "It did," says Okafor slowly. "The drill is locked. Lindqvist has the only key. He wears it round his neck and he sleeps with his door bolted, and every night, at ten past two, the lights in this room go dim for forty minutes." She lowers her voice. "We have not told him that we noticed. I would like it to stay that way."`],
  ['I find Teo, the fourth of them, in the radio room.',
`Teo is all beard and cardigan, and he is playing chess against a radio that does not answer. He has a drawer full of licorice and offers it the way other people offer their hand. "Sit," he says. "Not there. That one is Mr. Pym's." The cat, who is enormous and orange, does not look up.

The set receives, he explains, but it does not send. The mast up on the ice came down in the storm on the ninth of June. He can hear the whole world being cheerful and can not tell it anything. For weeks he has been writing down what comes through, for company as much as for use, in school notebooks with a tartan cover. He is on the sixth.

Jonah leafs through one. Weather, football, a recipe for plum cake. Then a column of numbers, the same column again and again, always at the same hour. "Ah," says Teo, and shuts the door with his foot. "You have good eyes. That is not for us. It is a buyer's code. Tonnage and price. Somebody up there is being told every night how much to expect, and it is going up." He takes back the notebook. "I was in customs for twenty-two years, before I came down to be bored. I know what a smuggler's arithmetic looks like."

He has told nobody so far, he says, because on a station with four people there are only so many it could be. He looks at Jonah for a long moment. "But you are new. So it is not you. What a relief, to have one."`],
  ['At night I wait in the dark of the pump room to see what happens at ten past two.',
`First comes the singing. It starts so low that Jonah takes it for his own blood, then it fills the hull, one long note that never needs to breathe. Two decks up a violin joins it, a third above, and for a while it is the loneliest and best thing he has ever heard.

Then the lights go brown. He counts to a hundred and goes up the service ladder with his shoes in his hand. The door to the drill hall stands open by the width of a boot. Inside, Lindqvist is working alone in his shirtsleeves, a big fair man with a careful bald patch, and the drill turns with a sound like a long sentence in a foreign language. On the trolley beside him stand steel flasks, small ones, each with a yellow band. Jonah counts fourteen. When the big man lifts one he uses both hands and holds his breath.

Jonah must have made some sound. Lindqvist turns round. He does not shout. He switches off the drill, and the lights come up, and he looks suddenly very tired. "You had better come in," he says. "You will let the cold out." He sits down on a crate. "My daughter is called Elin. She is seven, and she is in a hospital in Bergen that costs more each week than I earn in a year. What is in those flasks is helium, the rare kind. They pay for it in advance." He holds out his hand, not for a handshake but with the key on its chain lying in it. "Tell them or do not. But first look at the wall behind me, engineer, and tell me what you see." Jonah looks. There is a crack in it, thin as a hair, as long as a man.`]
],[
  ['"How long has that crack been there?" I ask, going closer.',
`"Eight days," says Lindqvist. "It was as long as my hand." He has marked its end each morning with a dab of red nail varnish, and Jonah can read the whole week there, every dot farther from the last than the one before. He lays his palm on the wall. The note is in it, faint, like a tooth about to ache.

"It is the drill," Jonah says. "You have been drilling into the same ice that sings. It is not singing. It is bending." He does the sum on the back of his hand with a grease pencil, does it again, and does not like it any better the second time. "Five days. Maybe six, if you never switch this on again."

Lindqvist shuts his eyes. For a moment he looks like a man on a very high ladder. Then he puts the chain with the key over Jonah's head himself, and it is heavy, and warm from his skin. "Then I am finished with it," he says. "Keep it. If I had it I would only do the sums for one more flask." He asks a single thing: that Jonah let him tell the others himself, at breakfast, before anybody else does.

They cover the drill together with a tarpaulin, as one covers a parrot. On the way out the big man stops. "There is a boat," he says. "The buyer's boat. It comes on Sunday, to the old moon pool on the south side, the one that is on no plan. It has room for six."`],
  ['At breakfast Lindqvist tells them everything. I watch their faces.',
`He does it standing, with his hands flat on the table, and leaves nothing out: the flasks, the buyer, the nights, the crack. The barley coffee goes cold. Maren has stopped with a spoon in the air. The doctor does not interrupt once, which from her is worse than shouting.

"A hole," says Okafor at last, very evenly. "You made a hole in the only wall there is." Then nobody speaks. The cat walks the length of the table, between the plates, and sits down in front of Lindqvist, who does not dare to stroke him.

It is Teo who moves. He puts one of his notebooks down and opens it at the numbers. "I have known for a month that it was somebody," he says. "I hoped it was the cat." He turns a page. "They are cheating you, by the way. They tell you one price and sell for nine times that. I can prove it. I have it here in my own handwriting, every night of it."

Something in the room turns over. Maren puts down the spoon. "What does she like?" she asks. "Your Elin." Lindqvist has to think, as if the question came from a great distance. "Owls," he says. "She likes owls." The doctor breathes out through her nose, gets up, and takes six mugs from the shelf, though there are only five of them. "All right," she says. "We are leaving on Sunday, on that man's boat, all of us. And he is going to pay for the ticket. Teo, get your notebooks. Jonah, keep us alive until then."`],
  ['I spend the days bracing the crack and keeping the last pump alive with Maren.',
`They brace the wall with everything that is long and stiff: bed frames, a goalpost from the gymnasium, the mess table sawn in three. Jonah wedges and Maren hammers. She hums while she does it, a third above the ice, and stops whenever the ice does. The dots of nail varnish go on, but closer together now.

On Friday the gasket gives up. The pump screams, and for eleven minutes there is no air moving anywhere in Tethys Deep. Jonah learns how loud his own heart is. It is Maren who thinks of the violin case. She rips the lining out of it, real leather, her grandfather's, cuts it by eye with the doctor's scalpel and lies down in the wet to fit it. The pump catches. She stays lying there and laughs until it turns into something else, and Jonah sits next to her on the floor and says nothing useful.

"He carried it from Tromsø to Halifax," she says, when she can. "He would have liked this better than a concert." Her left hand is cut across the palm, deep, and Okafor sews it that evening under the galley lamp. Nine stitches. She will not be able to play for some months, and perhaps not the way she did. Nobody says the second half aloud, but Maren has a face that hides nothing.

That night the ice sings by itself.`],
  ['On Sunday we wait at the moon pool for the boat.',
`The south side has been shut for years, and the ducks do not go there. They wait on the grating with their breath smoking: Okafor with a bag of medicines, Teo with the cat in a pillowcase, Maren with her bandaged hand inside her coat. Lindqvist stands in front, beside the trolley with the flasks, because he is the one they expect.

The boat comes up like a whale with a hatch on it. Two men climb out. The older one, in a fur collar, counts heads and does not care for the result. "That was not the agreement, Mr. Lindqvist."

"No," says Teo kindly, stepping forward in his cardigan. "This is." And he reads to him from the notebook: dates, tonnage, prices, a name. He explains that a copy lies in the station's safe, where the company will find it when it comes to ask why its station has imploded, unless somebody is alive to tell them not to look. He lets that settle. "Five passengers and a cat. The hospital in Bergen, paid until the child is well. Then we both forget how to count."

The man in the fur collar has the look of someone tasting barley coffee for the first time. Behind them, deep in the hull, something gives way with a crack like a rifle. "Get in," he says.

They are eleven minutes out when the light of Tethys Deep goes off behind them, all at once. Nobody says anything. Jonah feels the key of the drill against his chest, takes it off, looks at it, and hands it to Lindqvist, who drops it into the bilge. Up ahead the water is turning from black to a very dark blue.`]
]],details:[
  {id:'nineteen',passage:0,says:/nineteen|\b19\b/,near:/late|day|jonah/},
  {id:'thirty-one',passage:0,says:/thirty[- ]one|\b31\b/,near:/people|crew|station|spring/},
  {id:'eyebrow',passage:0,says:/scar|eyebrow/,near:/okafor|doctor|unconvinced/},
  {id:'ducks',passage:0,says:/duck/,near:/paint|wall|corridor|helmet/},
  {id:'yoga mat',passage:0,says:/yoga/,near:/pump|gasket|third/},
  {id:'ten past two',passage:0,says:/ten past two|\b2:10|\b02:10|forty minutes|40 minutes/,near:/light|dim|night|drill/},
  {id:'june',passage:0,says:/ninth of june|june 9|9 june|june/,near:/mast|storm|radio/},
  {id:'customs',passage:0,says:/customs/,near:/teo|smuggl/},
  {id:'tartan',passage:0,says:/tartan|sixth notebook|six notebooks/,near:/notebook|teo/},
  {id:'fourteen',passage:0,says:/fourteen|\b14\b/,near:/flask|helium/},
  {id:'elin',passage:0,says:/seven\b|\b7\b|bergen/,near:/elin|daughter/},
  {id:'varnish',passage:1,says:/varnish|nail polish/,near:/crack|mark|dot|lindqvist/},
  {id:'owls',passage:1,says:/\bowls?\b/,near:/elin|daughter|lindqvist|like/},
  {id:'nine times',passage:1,says:/nine times|\b9 times|ninefold/,near:/price|buyer|cheat|sell|sold/},
  {id:'goalpost',passage:1,says:/goalpost|bed frames|mess table/,near:/wall|crack|brac/},
  {id:'violin case',passage:1,says:/lining|leather/,near:/pump|gasket|maren|grandfather/},
  {id:'stitches',passage:1,says:/stitch/,near:/maren|hand|okafor|nine/},
  {id:'copy',passage:1,says:/\bcopy\b/,near:/safe|notebook|teo|company/}
],matters:[
  {id:'maren hand',about:/maren/,now:/hand|palm|cut|injur/},
  {id:'station',about:/station|tethys/,now:/lost|implod|gone|collaps|destroy|dark|left|escap|abandon|evacuat/},
  {id:'deal',about:/buyer|fur collar|teo|hospital/,now:/hospital|bergen|pay|paid|passage|deal|agree/},
  {id:'elin',about:/elin|daughter/,now:/hospital|bergen|pay|ill|sick/},
  {id:'teo proof',about:/notebook/,now:/teo|price|proof|prove|copy|smuggl|buyer/}
]}

export const detailStories:readonly DetailStory[]=[lighthouse,theatre,ferry,station]
