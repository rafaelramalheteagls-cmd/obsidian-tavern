import {scenes} from './custody-scenes.ts'
// Written to build the reader of docs/plans/F0_ADMISSION.md with. All invented.
export const custodyDevelopment=[...scenes('en',`
d-en-1 | Nora | Nora, Piet, Halvard, Iris | brass bell = Piet; tin cup = Iris
> I come in from the rain.
Piet gives Halvard the brass bell and goes back to his soup. Iris turns the tin cup in her fingers.
> Iris, may I have that cup?
Iris shakes her head. The tin cup was her mother's.
> I sit by the fire.
Halvard sets the brass bell in your lap. "Ring it if they come."
+ GIVE | brass bell | Piet>Halvard | 2 | told
+ GIVE | brass bell | Halvard>Nora | 6 | indirect
- refused | tin cup | Nora | 4

d-en-2 | Tobias | Tobias, Greta, Wim, Sela | bone comb = Greta; oak staff = Wim
> Good morning to all of you.
Greta lends Sela the bone comb until the wedding.
> And the staff, Wim?
Wim holds the oak staff out to you, laughs, and pulls it back. "When you are taller."
> I laugh too.
Two days later Sela returns the bone comb to Greta.
+ LEND | bone comb | Greta>Sela | 2 | told
+ RETURN | bone comb | Sela>Greta | 6 | told
- offer | oak staff | Tobias | 4

d-en-3 | Anselm | Anselm, Rike, Dorit, Paul | iron key = Rike; blue scarf = Dorit
> Who has the key?
Rike says that she gave Paul the iron key last winter. It hangs from her own belt.
> I say nothing.
Paul takes the blue scarf from the hook while Dorit counts the coins, and tucks it under his coat.
> I follow him out.
In your dream that night Rike gives you the iron key. You wake with empty hands.
+ GIVE | blue scarf | Dorit>Paul | 4 | told
- lie | iron key | Paul | 2
- dream | iron key | Anselm | 6

d-en-4 | Mirel | Mirel, Jost, Lene, Oda | clay pipe = Jost; map tube = Oda
> I put my pack on the table.
Jost wraps the clay pipe in a cloth, and Lene slips it into her apron without a word.
> Oda, where are you going?
Oda hands Lene the map tube. "Keep it dry."
> I look at the sky.
Lene gives the map tube back to Oda before the rain begins.
+ GIVE | clay pipe | Jost>Lene | 2 | indirect
+ GIVE | map tube | Oda>Lene | 4 | told
+ RETURN | map tube | Lene>Oda | 6 | told

d-en-5 | Kaya | Kaya, Bruno, Hedda, Sven | glass eye = Bruno; pewter dish = Hedda
> What did you find?
Bruno is going to give Hedda the glass eye tomorrow, or so he tells everyone.
> And you, Sven?
Sven buys the pewter dish from Hedda for nine coins.
> I nod.
Hedda would give anything to have the pewter dish again. Sven polishes it on his sleeve.
+ GIVE | pewter dish | Hedda>Sven | 4 | told
- plan | glass eye | Hedda | 2
- wish | pewter dish | Hedda | 6

d-en-6 | Falk | Falk, Ute, Benno, Carla | red ledger = Ute; silver spoon = Carla
> I knock twice.
If Benno wins the bet, Ute gives him the red ledger. The dice have not been thrown.
> Throw them!
Benno loses. The red ledger stays under Ute's elbow, and Carla puts the silver spoon in front of you. "Then this is for you."
- condition | red ledger | Benno | 2
+ GIVE | silver spoon | Carla>Falk | 4 | indirect

d-en-7 | Ines | Ines, Rolf, Tamar, Gil | hunting knife = Rolf
> I hold the rope.
Tamar takes the hunting knife, cuts the rope and gives it back to Rolf in the same breath.
> Thank you both.
Gil asks for the hunting knife. Rolf looks at him for a long time and hands it over.
- use | hunting knife | Tamar | 2
+ GIVE | hunting knife | Rolf>Gil | 4 | indirect

d-en-8 | Marta | Marta, Ewald, Sofie, Lars | wax seal = Ewald; wool cloak = Sofie
> Trade with him, Sofie.
Sofie gives Ewald the wool cloak, and Ewald gives Sofie the wax seal.
> A fair trade.
Lars believes that you have the wax seal now.
+ GIVE | wool cloak | Sofie>Ewald | 2 | told
+ GIVE | wax seal | Ewald>Sofie | 2 | told
- belief | wax seal | Marta | 4

d-en-9 | Odo | Odo, Vera, Klaus, Nils | ink horn = Vera; small drum = Klaus
> I listen at the door.
"Nils took the ink horn," says Klaus. Vera pats her pocket, where it is.
> I open it.
Vera drops the ink horn into your open hand and leaves.
> I look at Klaus.
The small drum has changed its place. It leans against the chair of Nils now, and he beats it with two fingers.
- accused | ink horn | Nils | 2
+ GIVE | ink horn | Vera>Odo | 4 | indirect
? GIVE | small drum | Klaus>Nils | 6

d-en-10 | Lotte | Lotte, Emmerich, Judit, Pia | copper ring = Judit; green bottle = Emmerich
> What a mess.
Judit throws the copper ring at Emmerich. He catches it and does not give it back.
> And the bottle?
Pia receives the green bottle from Emmerich and carries it upstairs.
+ GIVE | copper ring | Judit>Emmerich | 2 | indirect
+ GIVE | green bottle | Emmerich>Pia | 4 | told
`),...scenes('pt',`
d-pt-1 | Caio | Caio, Benta, Jairo, Lúcia | sino de prata = Benta; caneca azul = Jairo
> Entro devagar.
Benta entrega o sino de prata a Jairo e volta para a janela.
> Peço um pouco de água.
Jairo enche a caneca azul e a empurra pela mesa até você. "Fique com ela, tenho outra."
+ GIVE | sino de prata | Benta>Jairo | 2 | told
+ GIVE | caneca azul | Jairo>Caio | 4 | indirect

d-pt-2 | Rita | Rita, Osvaldo, Nair, Téo | facão velho = Osvaldo; rede verde = Nair
> Bom dia.
Osvaldo empresta o facão velho a Téo por uma semana.
> E a rede, Nair?
Nair nem levanta os olhos. A rede verde não sai da casa dela.
> Volto na semana seguinte.
Téo devolve o facão velho a Osvaldo, limpo e afiado.
+ LEND | facão velho | Osvaldo>Téo | 2 | told
- refused | rede verde | Rita | 4
+ RETURN | facão velho | Téo>Osvaldo | 6 | told

d-pt-3 | Dalva | Dalva, Ramiro, Inácio, Célia | relógio de bolso = Ramiro; livro preto = Célia
> Onde está o relógio?
Inácio jura que Ramiro lhe deu o relógio de bolso. Ramiro o abre, vê as horas e o guarda no colete.
> Não digo nada.
Quando Célia se distrai, Inácio pega o livro preto e o esconde debaixo da camisa.
- lie | relógio de bolso | Inácio | 2
+ GIVE | livro preto | Célia>Inácio | 4 | told

d-pt-4 | Ivo | Ivo, Marlene, Quim, Sandra | anel de cobre = Marlene; viola = Quim
> Sento na calçada.
Marlene tira o anel de cobre do dedo e o fecha na mão de Sandra.
> Toque, Quim!
Quim vai dar a viola a Sandra um dia, quando não tocar mais. Hoje ainda toca.
+ GIVE | anel de cobre | Marlene>Sandra | 2 | indirect
- plan | viola | Sandra | 4

d-pt-5 | Alma | Alma, Severo, Dina, Bento | lampião = Severo; saco de sal = Dina
> Está escuro.
Severo passa o lampião para Bento. "Vá na frente."
> Vou atrás.
Na saída da gruta, Bento devolve o lampião a Severo.
> E o sal?
Dina troca o saco de sal pela bússola de Bento. Ele joga o saco no ombro.
+ GIVE | lampião | Severo>Bento | 2 | told
+ RETURN | lampião | Bento>Severo | 4 | told
+ GIVE | saco de sal | Dina>Bento | 6 | indirect

d-pt-6 | Hugo | Hugo, Zulmira, Pedro, Lia | carta lacrada = Zulmira; pente de osso = Lia
> Espero.
Se Pedro vier antes da noite, Zulmira entrega a carta lacrada a ele. A noite cai e Pedro não vem.
> E agora?
Zulmira põe a carta lacrada nas suas mãos. "Leve você."
- condition | carta lacrada | Pedro | 2
+ GIVE | carta lacrada | Zulmira>Hugo | 4 | indirect

d-pt-7 | Tina | Tina, Abel, Rosa, Vito | martelo = Abel; chapéu de couro = Vito
> Ajudo no telhado.
Rosa pega o martelo de Abel, bate dois pregos e o põe de volta na mão dele.
> Falta muito?
Vito sonha que Abel lhe rouba o chapéu de couro. Acorda, e o chapéu está na cabeça.
- use | martelo | Rosa | 2
- dream | chapéu de couro | Abel | 4

d-pt-8 | Nilo | Nilo, Ester, Fausto, Gilda | mapa da mina = Ester; colar de contas = Fausto
> Façam a troca.
Ester dá o mapa da mina a Fausto, e Fausto dá o colar de contas a Ester.
> Justo.
Gilda acha que o mapa da mina ficou com você.
+ GIVE | mapa da mina | Ester>Fausto | 2 | told
+ GIVE | colar de contas | Fausto>Ester | 2 | told
- belief | mapa da mina | Nilo | 4

d-pt-9 | Sara | Sara, Mário, Olga, Ciro | chave do celeiro = Mário; faca de pão = Olga
> Quem tem a chave?
"Ciro ficou com a chave do celeiro", diz Olga. Mário balança a chave no ar e ri dela.
> Peço a faca.
Olga recebe um olhar de Mário e lhe passa a faca de pão pelo cabo.
- accused | chave do celeiro | Ciro | 2
+ GIVE | faca de pão | Olga>Mário | 4 | indirect

d-pt-10 | Joel | Joel, Amália, Davi, Noêmia | baralho = Davi; xale roxo = Amália
> Vamos jogar.
Noêmia ganha o baralho de Davi na última rodada.
> Que sorte.
O xale roxo de Amália agora esquenta os ombros de Noêmia. Ninguém viu quando isso aconteceu.
+ GIVE | baralho | Davi>Noêmia | 2 | told
? GIVE | xale roxo | Amália>Noêmia | 4
`)]
