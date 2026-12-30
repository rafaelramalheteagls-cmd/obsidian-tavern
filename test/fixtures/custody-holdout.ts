import {scenes} from './custody-scenes.ts'
// Reserved for the one evaluation of docs/plans/F0_ADMISSION.md. Written after the reader, by the same author, and not run until everything was frozen.
// The scenes of the two languages are not translations of each other. All invented.
export const custodyHoldout=[...scenes('en',`
h-en-1 | Agnes | Agnes, Corin, Tilda, Mose | brass compass = Corin; salt box = Tilda; fur hat = Mose
> We should leave before noon.
Corin hands Tilda the brass compass and points at the hills. Mose pulls the fur hat over his ears.
> Mose, lend me the hat.
"Not for all the wine in the valley." Mose holds the fur hat down with both hands.
> Fine, I freeze.
Tilda laughs and pushes the salt box across the table to you. "Then at least eat well."
> I pack.
At the bridge Tilda gives the brass compass back to Corin.
+ GIVE | brass compass | Corin>Tilda | 2 | told
- refused | fur hat | Agnes | 4
+ GIVE | salt box | Tilda>Agnes | 6 | indirect
+ RETURN | brass compass | Tilda>Corin | 8 | told

h-en-2 | Bram | Bram, Yrsa, Colm, Dell | whale tooth = Yrsa; net needle = Colm; oil lamp = Dell
> Is the tide in?
Colm swears that Yrsa gave him the whale tooth. Yrsa opens her fist, and there it lies.
> I look at the boats.
Dell lends Yrsa the oil lamp for the night watch.
> I sleep.
You dream that Colm presses the net needle into your hand. The gulls wake you.
> Morning.
Yrsa brings the oil lamp back to Dell, half empty and still warm.
- lie | whale tooth | Colm | 2
+ LEND | oil lamp | Dell>Yrsa | 4 | told
- dream | net needle | Bram | 6
+ RETURN | oil lamp | Yrsa>Dell | 8 | told

h-en-3 | Cato | Cato, Fenna, Ruud, Ilse | grey ledger = Fenna; wax candle = Ruud; copper pot = Ilse
> What did he steal?
While Fenna sleeps, Ruud lifts the grey ledger off her knees and slips out with it.
> After him!
Ilse blocks the door with the copper pot raised. She does not throw it.
> Let me through.
She lowers it at last. Outside, Ruud has left the wax candle on the step for you, with a note that says your name.
> I read it.
Fenna wakes. If she catches him, she will take the grey ledger back.
+ GIVE | grey ledger | Fenna>Ruud | 2 | indirect
- threat | copper pot | Ruud | 4
? GIVE | wax candle | Ruud>Cato | 6
- condition | grey ledger | Fenna | 8

h-en-4 | Dagny | Dagny, Osric, Hanne, Pell | silver thimble = Hanne; willow basket = Osric; pocket knife = Pell
> Good day.
Osric trades the willow basket for the silver thimble. Hanne hooks the basket over her arm and he drops the thimble in his purse.
> What a bargain.
Pell offers you the pocket knife. You have not taken it yet, and he waits.
> I shake my head.
Pell shrugs and folds the pocket knife away.
> And you, Hanne?
Hanne promises to give Pell the willow basket when the apples are in.
+ GIVE | willow basket | Osric>Hanne | 2 | indirect
+ GIVE | silver thimble | Hanne>Osric | 2 | indirect
- offer | pocket knife | Dagny | 4
- refused | pocket knife | Dagny | 6
- promise | willow basket | Pell | 8

h-en-5 | Elian | Elian, Morwen, Tuck, Sabine | jade frog = Morwen; bread knife = Tuck; linen map = Sabine
> Who begins?
Sabine passes the linen map to Morwen. Morwen reads it with her nose almost on the cloth.
> And?
Morwen passes the linen map to Tuck.
> Tuck?
Tuck passes the linen map to you. "North, I would say."
> North it is.
The jade frog has been in the family of Morwen for ages. Once, long ago, a thief took it, and the thief brought it back in tears.
+ GIVE | linen map | Sabine>Morwen | 2 | told
+ GIVE | linen map | Morwen>Tuck | 4 | told
+ GIVE | linen map | Tuck>Elian | 6 | told
- past | jade frog | Sabine | 8

h-en-6 | Frida | Frida, Joss, Alba, Nye | tin whistle = Joss; horn cup = Alba; bird cage = Nye
> Play something.
Joss lets Alba try the tin whistle. She blows one terrible note and he snatches it back.
> Enough!
Nye sells Alba the bird cage for a kiss and two pennies.
> Sold cheap.
Alba thinks that Joss has stolen her horn cup. It stands behind the flour.
> I find it.
You put the horn cup in front of her, and she kisses the rim.
- use | tin whistle | Alba | 2
+ GIVE | bird cage | Nye>Alba | 4 | told
- belief | horn cup | Joss | 6
- moved | horn cup | Frida | 8

h-en-7 | Gerrit | Gerrit, Wilma, Oake, Thea | steel file = Oake; red shawl = Wilma; dice cup = Thea
> Deal me in.
Oake loses three rounds and then the steel file. Thea sweeps it to her side of the table.
> Cruel game.
Wilma takes the red shawl from her shoulders and lays it around Thea's. "Keep it. Red suits you."
> And the dice?
Thea keeps the dice cup close. Oake asks for it, and asks again.
> I yawn.
"Give Oake the dice cup," says Wilma. Nobody moves.
+ GIVE | steel file | Oake>Thea | 2 | indirect
+ GIVE | red shawl | Wilma>Thea | 4 | indirect
- asked | dice cup | Oake | 6
- order | dice cup | Oake | 8

h-en-8 | Hild | Hild, Amos, Bettina, Crane | signet ring = Amos; ash bow = Crane; honey jar = Bettina
> I bow.
Amos draws the signet ring from his finger and gives it to Bettina.
> A great honour.
Crane says he would sooner give his arm than give Bettina the ash bow.
> I believe him.
Bettina gives you the honey jar and a wooden spoon.
> I taste it.
Before supper Bettina returns the signet ring to Amos. It never fitted.
+ GIVE | signet ring | Amos>Bettina | 2 | indirect
- refused | ash bow | Bettina | 4
+ GIVE | honey jar | Bettina>Hild | 6 | told
+ RETURN | signet ring | Bettina>Amos | 8 | told

h-en-9 | Isak | Isak, Runa, Teodor, Vill | iron tongs = Teodor; blue ribbon = Runa; goat bell = Vill
> The forge is cold.
Teodor lends you the iron tongs. "By Friday, mind."
> By Friday.
The cat drags the blue ribbon under the stove. Runa fishes it out with a broom.
> Clever cat.
In the story Vill tells, the king gives a shepherd a goat bell just like his own.
> Friday comes.
You return the iron tongs to Teodor, oiled.
+ LEND | iron tongs | Teodor>Isak | 2 | told
- cat | blue ribbon | Vill | 4
- story | goat bell | Isak | 6
+ RETURN | iron tongs | Isak>Teodor | 8 | told

h-en-10 | Jorun | Jorun, Perrin, Maud, Eskil | glass bead = Maud; leather purse = Perrin; pine flute = Eskil
> Show me.
Eskil will give Maud the pine flute at midsummer. He carves another ring into it.
> A fine gift.
Perrin picks the pocket of Maud. The glass bead is in his palm before she has finished her sentence.
> Did she notice?
Maud notices nothing and accepts the leather purse that Perrin offers her with a bow.
> I cough.
Perrin winks at you.
- plan | pine flute | Maud | 2
+ GIVE | glass bead | Maud>Perrin | 4 | indirect
+ GIVE | leather purse | Perrin>Maud | 6 | told

h-en-11 | Kell | Kell, Anouk, Barto, Signe | bone dice = Barto; green cloak = Signe; clay lamp = Anouk
> Cold night.
Signe throws the green cloak over you while you pretend to sleep.
> I keep my eyes shut.
Barto almost gives Anouk the bone dice, then thinks better of it.
> I peek.
Anouk takes the bone dice anyway.
> Ha!
She sets the clay lamp down between them. Neither of them owns the light, she says.
+ GIVE | green cloak | Signe>Kell | 2 | indirect
- almost | bone dice | Anouk | 4
+ GIVE | bone dice | Barto>Anouk | 6 | told
- shared | clay lamp | Barto | 8

h-en-12 | Liv | Liv, Haldor, Prue, Simeon | amber comb = Prue; short spear = Haldor; ink stone = Simeon
> Ready?
Haldor tosses Simeon the short spear. Simeon catches it with his left hand.
> Good catch.
Prue combs her hair with the amber comb and hums. Simeon buys nothing today.
> I wait.
Simeon gives Prue the ink stone, and Prue gives Simeon the amber comb.
> Even trade.
By evening the short spear stands beside the bed of Haldor again.
+ GIVE | short spear | Haldor>Simeon | 2 | indirect
- nothing | amber comb | Simeon | 4
+ GIVE | ink stone | Simeon>Prue | 6 | told
+ GIVE | amber comb | Prue>Simeon | 6 | told
? RETURN | short spear | Simeon>Haldor | 8

h-en-13 | Magnus | Magnus, Orla, Finch, Dorte | pearl button = Orla; coal shovel = Finch; prayer book = Dorte
> Let us pray.
Dorte opens the prayer book and lets Finch read the last line aloud. She shuts it again.
> Amen.
Orla has lost a wager. She cuts the pearl button from her sleeve and pays Finch with it.
> A costly wager.
"Orla, you gave me the coal shovel!" Finch lies badly, and everyone can see him holding it.
> I smile.
Dorte leaves the prayer book to you in front of witnesses, and puts it into your hands.
- use | prayer book | Finch | 2
+ GIVE | pearl button | Orla>Finch | 4 | indirect
- lie | coal shovel | Orla | 6
+ GIVE | prayer book | Dorte>Magnus | 8 | indirect

h-en-14 | Nele | Nele, Ragnar, Ossi, Tove | walnut chest = Ragnar; sheep shears = Tove; bee smoker = Ossi
> Who needs shears?
Ossi borrows the sheep shears from Tove.
> For how long?
Ossi says he wants to buy them. Tove says the sheep shears are not for sale.
> I count sheep.
Ragnar heaves the walnut chest onto your cart. "Yours, as agreed. Mind the hinge."
> Thank you.
Perhaps Ossi will let Ragnar have the bee smoker. Perhaps not.
+ LEND | sheep shears | Tove>Ossi | 2 | told
- refused | sheep shears | Ossi | 4
+ GIVE | walnut chest | Ragnar>Nele | 6 | indirect
- perhaps | bee smoker | Ragnar | 8

h-en-15 | Ottar | Ottar, Bridie, Lenz, Mab | gold locket = Bridie; rope ladder = Lenz; milk jug = Mab
> Up we go.
Lenz delivers the rope ladder to Bridie at the foot of the tower.
> I climb.
From the top you see Mab carry the milk jug to the well and home again.
> Peaceful.
Bridie shows Lenz the gold locket. He holds it to the light and hands it back.
> And then?
Then she closes his fingers around it. The gold locket is his.
+ GIVE | rope ladder | Lenz>Bridie | 2 | told
- carried | milk jug | Ottar | 4
- use | gold locket | Lenz | 6
+ GIVE | gold locket | Bridie>Lenz | 8 | indirect

h-en-16 | Petra | Petra, Uwe, Cilla, Rook | black glove = Uwe; tea tin = Cilla; sun dial = Rook
> A duel?
Uwe drops the black glove at the feet of Rook. Rook lets it lie.
> Pick it up.
Uwe picks the black glove up himself, red in the face.
> Tea, then.
Cilla shares the tea and keeps the tin. Rook receives the sun dial bill, not a gift.
> I drink.
Rook gives Uwe the sun dial to make peace.
- challenge | black glove | Rook | 2
- none | tea tin | Rook | 6
+ GIVE | sun dial | Rook>Uwe | 8 | told

h-en-17 | Quill | Quill, Astrid, Bo, Nettie | fox mask = Astrid; paper lantern = Bo; sugar tongs = Nettie
> The feast begins.
Astrid ties the fox mask onto Nettie and steps back to admire it.
> It suits her.
Bo gave Astrid the paper lantern last year, he tells you, and took it home when she grew bored.
> I nod.
Nettie takes off the fox mask and gives it back.
> Dance?
Bo steals the sugar tongs from Nettie and hides them in his boot.
+ LEND | fox mask | Astrid>Nettie | 2 | indirect
- past | paper lantern | Astrid | 4
+ RETURN | fox mask | Nettie>Astrid | 6 | indirect
+ GIVE | sugar tongs | Nettie>Bo | 8 | told

h-en-18 | Rafe | Rafe, Ingrid, Tam, Ulla | quartz egg = Ulla; hemp sack = Tam; old violin = Ingrid
> Play for us.
Ingrid gets the old violin from the wall, plays, and hangs it up again.
> Lovely.
Tam inherits nothing, he says, while Ulla inherits it all. For now she only has the quartz egg.
> Poor Tam.
Ulla sighs and rolls the quartz egg over to Tam. "There. Now you have inherited something."
> A good sister.
Tam stuffs the egg into the hemp sack and gives you neither.
- use | old violin | Tam | 2
- wish | quartz egg | Tam | 4
+ GIVE | quartz egg | Ulla>Tam | 6 | indirect
- refused | hemp sack | Rafe | 8

h-en-19 | Sunna | Sunna, Edda, Marek, Voss | bell rope = Voss; plum cake = Edda; war horn = Marek
> Sound the horn!
Marek gives Voss the war horn, for his own lungs are done.
> Blow!
Voss blows the war horn until the dogs howl.
> They come.
Voss gives the war horn to Edda and draws his sword.
> Edda, once more!
Edda gives Marek the war horn again. "I have no breath either."
+ GIVE | war horn | Marek>Voss | 2 | told
+ GIVE | war horn | Voss>Edda | 6 | told
+ RETURN | war horn | Edda>Marek | 8 | told

h-en-20 | Tyr | Tyr, Beata, Conn, Gisla | crab trap = Conn; sealskin boots = Gisla; tar bucket = Beata
> Mend the boat.
Beata sets the tar bucket down between Conn and the boat. It is still hers, and she says so twice.
> We heard you.
Conn wins the sealskin boots from Gisla at arm wrestling.
> Again!
Gisla wins the sealskin boots back.
> Fair.
Conn would like you to believe that he gave you the crab trap. You are standing beside it, and he is tying it to his belt.
- lent | tar bucket | Conn | 2
+ GIVE | sealskin boots | Gisla>Conn | 4 | told
+ GIVE | sealskin boots | Conn>Gisla | 6 | told
- lie | crab trap | Tyr | 8

h-en-21 | Una | Una, Dirk, Fay, Lothar | witch bottle = Fay; brass key = Dirk; dog collar = Lothar
> The house is dark.
Dirk hands you the brass key without a word.
> I open the door.
Fay whispers that Lothar took the witch bottle. Lothar hears it and turns out his empty pockets.
> I search.
You find the witch bottle under the pillow of Fay. She takes it from you before you can ask.
> Strange.
Lothar buckles the dog collar around the neck of the new hound.
+ GIVE | brass key | Dirk>Una | 2 | told
- accused | witch bottle | Lothar | 4
- moved | witch bottle | Una | 6
- worn | dog collar | Dirk | 8

h-en-22 | Vidar | Vidar, Hester, Jory, Klara | snow goggles = Jory; map case = Klara; rum flask = Hester
> A storm.
Klara entrusts the map case to Hester and ties the rope around her own waist.
> Hold on.
Jory takes one swallow from the rum flask of Hester and gives it back.
> Me too.
Hester tucks the rum flask into your coat. "You will need it more than I do."
> The wind drops.
Klara asks Hester for the map case. Her hand stays empty, for Hester has gone snow-blind and does not see it.
+ GIVE | map case | Klara>Hester | 2 | told
- use | rum flask | Jory | 4
+ GIVE | rum flask | Hester>Vidar | 6 | indirect
- asked | map case | Klara | 8

h-en-23 | Wren | Wren, Abbot, Lise, Theo | relic box = Abbot; garden hoe = Lise; psalm scroll = Theo
> Bless us.
Abbot blesses you with the relic box and carries it back to the altar.
> Amen.
Theo gives Lise the psalm scroll. Lise gives Theo the garden hoe.
> Trading places?
"For one day," says Theo, and starts to dig.
> And tomorrow?
The next day the garden hoe is with Lise and the psalm scroll with Theo, as it always was.
- blessing | relic box | Wren | 2
+ LEND | psalm scroll | Theo>Lise | 4 | told
+ LEND | garden hoe | Lise>Theo | 4 | told
? RETURN | garden hoe | Theo>Lise | 8
? RETURN | psalm scroll | Lise>Theo | 8

h-en-24 | Ylva | Ylva, Grim, Sunniva, Tor | hand axe = Grim; wolf pelt = Tor; bone needle = Sunniva
> Winter is near.
Tor drapes the wolf pelt over Sunniva and will hear no thanks.
> Kind of him.
Grim throws the hand axe. It sticks in the post beside Tor, who does not even blink.
> Stop that.
Grim pulls the hand axe out and hangs it on his belt.
> I sew.
Sunniva cannot find the bone needle. You had better not tell her that Tor uses it to clean his teeth.
+ GIVE | wolf pelt | Tor>Sunniva | 2 | indirect
- thrown | hand axe | Tor | 4
? GIVE | bone needle | Sunniva>Tor | 8

h-en-25 | Zeno | Zeno, Carys, Dunstan, Ebba | star chart = Carys; opal pin = Ebba; cork vest = Dunstan
> Which star is that?
Carys unrolls the star chart in front of you and rolls it up when you have looked.
> The dog star.
Ebba pins the opal pin on Dunstan. "For courage," she says, "and for good."
> He blushes.
Dunstan offers Ebba the cork vest. She takes it.
> We sail.
If the boat goes down, Ebba gives you the cork vest. She has sworn it.
- use | star chart | Zeno | 2
+ GIVE | opal pin | Ebba>Dunstan | 4 | indirect
+ GIVE | cork vest | Dunstan>Ebba | 6 | indirect
- condition | cork vest | Zeno | 8

h-en-26 | Arlo | Arlo, Mina, Stig, Dove | toy horse = Mina; fish hook = Stig; pie tin = Dove
> Children!
Mina gives Stig the toy horse. Mina cries. Stig gives Mina the toy horse back.
> Peace at last.
Dove gives you the pie tin to wash.
> I wash it.
You hand the pie tin back to Dove, shining.
> Fishing?
Stig pretends to give you the fish hook, and laughs when you reach for it.
+ GIVE | toy horse | Mina>Stig | 2 | told
+ RETURN | toy horse | Stig>Mina | 2 | told
+ LEND | pie tin | Dove>Arlo | 4 | told
+ RETURN | pie tin | Arlo>Dove | 6 | told
- joke | fish hook | Arlo | 8

h-en-27 | Birk | Birk, Selma, Otho, Jutta | court seal = Selma; pewter mug = Otho; travel pass = Jutta
> I need papers.
Jutta refuses to give Otho the travel pass.
> And me?
Jutta stamps the travel pass, blows on the ink and slides it under the grille to you.
> Finally.
Otho bribes the clerk with the pewter mug. Nobody will say which clerk.
> I walk on.
Selma surrenders the court seal to Jutta and leaves the hall.
- refused | travel pass | Otho | 2
+ GIVE | travel pass | Jutta>Birk | 4 | indirect
- unknown | pewter mug | Jutta | 6
+ GIVE | court seal | Selma>Jutta | 8 | told

h-en-28 | Cleo | Cleo, Hakon, Rhea, Milo | storm glass = Rhea; oak bucket = Milo; tide table = Hakon
> Will it rain?
Rhea reads the storm glass and says yes. Milo reads it and says no.
> Helpful.
Hakon gives Milo the tide table. Milo gives Rhea the tide table. Rhea gives it to you.
> Now I have it.
Milo leaves the oak bucket with Hakon until spring.
> Farewell.
Everyone says that Rhea gave Hakon the storm glass when they were young. She has it still.
- use | storm glass | Milo | 2
+ GIVE | tide table | Hakon>Milo | 4 | told
+ GIVE | tide table | Milo>Rhea | 4 | told
+ GIVE | tide table | Rhea>Cleo | 4 | indirect
+ LEND | oak bucket | Milo>Hakon | 6 | told
- rumour | storm glass | Hakon | 8

h-en-29 | Dain | Dain, Freya, Knut, Lys | rune stone = Knut; mead horn = Freya; hawk hood = Lys
> Drink with me.
Freya fills the mead horn, and it goes round the table and ends in her hands again.
> Skol.
Knut trusts Lys with the rune stone. She closes her hand on it.
> Wise?
Lys drops the rune stone into the fire pit by accident, and Freya rakes it out and keeps it.
> Trouble.
Knut demands that Freya hand him the rune stone. She turns it in the light and says nothing.
- round | mead horn | Knut | 2
+ GIVE | rune stone | Knut>Lys | 4 | indirect
+ GIVE | rune stone | Lys>Freya | 6 | indirect
- demand | rune stone | Knut | 8

h-en-30 | Eir | Eir, Balder, Nan, Sten | crutch = Sten; herb pouch = Nan; blood charm = Balder
> Let me see the leg.
Nan gives you the herb pouch and holds the light.
> I bind it.
Sten hands Balder the crutch and stands without it for the first time.
> Slowly.
Sten falls. Balder gives Sten the crutch at once.
> Rest now.
Balder imagines giving you the blood charm. He has imagined it for three winters.
+ GIVE | herb pouch | Nan>Eir | 2 | told
+ GIVE | crutch | Sten>Balder | 4 | told
+ RETURN | crutch | Balder>Sten | 6 | told
- imagined | blood charm | Eir | 8
`),...scenes('pt',`
h-pt-1 | Anita | Anita, Baltazar, Cora, Donato | bússola rachada = Baltazar; saia bordada = Cora; canivete = Donato
> A trilha some aqui.
Baltazar olha para você e lhe entrega a bússola rachada. "Serve para o norte, pelo menos."
> Obrigada.
Cora quer dar a saia bordada a uma prima, mas a prima nunca aparece.
> Seguimos.
Donato corta uma corda com o canivete e o devolve ao próprio bolso.
> À noite, junto ao fogo...
Você devolve a bússola rachada a Baltazar.
+ LEND | bússola rachada | Baltazar>Anita | 2 | told
- wish | saia bordada | Anita | 4
- use | canivete | Baltazar | 6
+ RETURN | bússola rachada | Anita>Baltazar | 8 | told

h-pt-2 | Breno | Breno, Elza, Firmino, Guida | tacho de cobre = Elza; sela nova = Firmino; rosário = Guida
> Que cheiro bom.
Elza vende o tacho de cobre a Guida por três galinhas.
> Só três?
Firmino monta. A sela nova range, e ele não a empresta a ninguém.
> Nem a mim?
Guida reza e depois põe o rosário no pescoço de Firmino, para a viagem e para sempre.
> Boa viagem.
Dizem na vila que Firmino deu a sela nova a Elza. Ele acaba de partir montado nela.
+ GIVE | tacho de cobre | Elza>Guida | 2 | told
- refused | sela nova | Breno | 4
+ GIVE | rosário | Guida>Firmino | 6 | indirect
- rumour | sela nova | Elza | 8

h-pt-3 | Clara | Clara, Honório, Iolanda, Jaci | flauta de osso = Jaci; lenço amarelo = Iolanda; espelho = Honório
> Toque de novo.
Jaci passa a flauta de osso a Honório, que não sabe tocar e devolve a flauta a ele.
> Que pena.
Iolanda deixa cair o lenço amarelo. Honório o apanha e fica com ele, sem dizer nada.
> Eu vi.
Honório finge que vai lhe dar o espelho, e o esconde nas costas.
> Muito engraçado.
Jaci lhe dá a flauta de osso.
- use | flauta de osso | Honório | 2
+ GIVE | lenço amarelo | Iolanda>Honório | 4 | indirect
- joke | espelho | Clara | 6
+ GIVE | flauta de osso | Jaci>Clara | 8 | told

h-pt-4 | Davi | Davi, Lurdes, Moacir, Neide | remo = Moacir; tarrafa = Neide; cachimbo = Lurdes
> O rio subiu.
Moacir empresta o remo a Neide.
> E a tarrafa?
Neide joga a tarrafa na água e a puxa vazia.
> Azar.
Neide devolve o remo a Moacir e senta na proa.
> Posso fumar?
"Moacir, dê o cachimbo a ele", manda Lurdes, mas o cachimbo está na boca dela.
+ LEND | remo | Moacir>Neide | 2 | told
- use | tarrafa | Moacir | 4
+ RETURN | remo | Neide>Moacir | 6 | told
- order | cachimbo | Davi | 8

h-pt-5 | Eva | Eva, Otávio, Palmira, Quirino | caixa de música = Palmira; bengala = Otávio; selo raro = Quirino
> Boa tarde.
Quirino troca o selo raro pela caixa de música de Palmira. Cada um guarda o seu tesouro novo.
> Que troca!
Otávio esquece a bengala na cadeira. Volta correndo e a pega.
> Cuidado com o degrau.
Palmira já se arrependeu. Quer a caixa de música de volta, e Quirino assobia.
> Fico de fora.
Otávio lhe estende a bengala para você descer, e a recolhe quando você chega embaixo.
+ GIVE | selo raro | Quirino>Palmira | 2 | indirect
+ GIVE | caixa de música | Palmira>Quirino | 2 | indirect
- forgot | bengala | Palmira | 4
- wish | caixa de música | Palmira | 6
- use | bengala | Eva | 8

h-pt-6 | Flora | Flora, Raul, Selma, Tadeu | broche = Selma; machado = Tadeu; bilhete = Raul
> Alguém bateu?
Raul enfia o bilhete por baixo da porta de Selma. Ela o lê, dobra e guarda no seio.
> O que diz?
Selma jura que Raul lhe deu também o broche. O broche é da avó dela.
> Sei.
Tadeu racha a lenha e crava o machado no tronco de Raul.
> Entrem.
Selma tira o broche e o prende na sua gola. "É seu, Flora."
+ GIVE | bilhete | Raul>Selma | 2 | indirect
- lie | broche | Raul | 4
- left | machado | Raul | 6
+ GIVE | broche | Selma>Flora | 8 | indirect

h-pt-7 | Gael | Gael, Úrsula, Valdo, Xavier | pá = Valdo; lanterna azul = Úrsula; dente de ouro = Xavier
> Cavamos aqui.
Úrsula segura a lanterna azul enquanto Valdo cava.
> Mais fundo.
Valdo entrega a pá a Xavier, exausto.
> Continue.
Xavier entrega a pá a você depois de dois golpes.
> Eu cavo.
Xavier perdeu o dente de ouro na terra. Úrsula o acha e o mete na bolsa, calada.
- light | lanterna azul | Valdo | 2
+ GIVE | pá | Valdo>Xavier | 4 | told
+ GIVE | pá | Xavier>Gael | 6 | told
+ GIVE | dente de ouro | Xavier>Úrsula | 8 | indirect

h-pt-8 | Hilda | Hilda, Zeca, Alzira, Bruno | rádio velho = Zeca; toalha de renda = Alzira; bola de gude = Bruno
> Aumente o som.
Zeca vai dar o rádio velho a Bruno no Natal. Por enquanto só deixa que ele gire o botão.
> Já é alguma coisa.
Bruno ganha uma bronca de Alzira, não a toalha de renda.
> Coitado.
Alzira compra a bola de gude de Bruno por uma fatia de bolo.
> Negócio fechado.
Bruno rouba a bola de gude de Alzira enquanto ela lava o prato.
- plan | rádio velho | Bruno | 2
- none | toalha de renda | Bruno | 4
+ GIVE | bola de gude | Bruno>Alzira | 6 | told
+ GIVE | bola de gude | Alzira>Bruno | 8 | told

h-pt-9 | Igor | Igor, Celeste, Dirceu, Emília | violão = Dirceu; anel de noivado = Celeste; leque = Emília
> A festa começou.
Celeste arranca o anel de noivado e o joga aos pés de Dirceu. Ele não se abaixa.
> Que clima.
Emília se abaixa, pega o anel de noivado e o entrega a Dirceu.
> E o violão?
Dirceu deixa o violão com Emília e sai para a chuva.
> Vou atrás dele.
Se Dirceu pedisse perdão, Celeste aceitaria o anel de noivado outra vez.
- thrown | anel de noivado | Dirceu | 2
+ RETURN | anel de noivado | Celeste>Dirceu | 4 | indirect
+ GIVE | violão | Dirceu>Emília | 6 | told
- condition | anel de noivado | Celeste | 8

h-pt-10 | Júlia | Júlia, Fábio, Glória, Heitor | luneta = Glória; caderno = Heitor; boné = Fábio
> Quantas estrelas!
Glória deixa você olhar pela luneta por um minuto e a toma de volta.
> Só mais um pouco.
Heitor sonhou que Fábio lhe roubava o caderno. Dormiu em cima dele.
> Coitado.
Fábio põe o boné na cabeça de Glória. Ela o usa pelo resto da noite.
> E de manhã?
De manhã Glória devolve o boné a Fábio.
- use | luneta | Júlia | 2
- dream | caderno | Fábio | 4
+ LEND | boné | Fábio>Glória | 6 | indirect
+ RETURN | boné | Glória>Fábio | 8 | told

h-pt-11 | Kátia | Kátia, Ícaro, Joana, Lauro | punhal = Lauro; medalha = Ícaro; vela preta = Joana
> Ninguém se mexe.
Lauro entrega o punhal a você, com o cabo para a frente.
> Agora a medalha.
Ícaro se recusa a entregar a medalha a você.
> Ícaro!
Joana toma a medalha dele e a joga para você.
> Boa.
Joana apaga a vela preta. No escuro, ninguém sabe quem a levou.
+ GIVE | punhal | Lauro>Kátia | 2 | told
- refused | medalha | Kátia | 4
+ GIVE | medalha | Ícaro>Kátia | 6 | indirect
- unknown | vela preta | Lauro | 8

h-pt-12 | Léo | Léo, Marta, Norberto, Odete | receita = Odete; colher de pau = Marta; avental = Norberto
> Que fome.
Odete confia a receita a Marta e manda que ela a queime depois.
> Segredo?
Marta decora a receita e não a queima. Dá a receita a Norberto.
> Traição!
Norberto amarra o avental em você. "Quem fala, cozinha."
> Está bem.
Marta lhe passaria a colher de pau, se a achasse.
+ GIVE | receita | Odete>Marta | 2 | told
+ GIVE | receita | Marta>Norberto | 4 | told
+ GIVE | avental | Norberto>Léo | 6 | indirect
- condition | colher de pau | Léo | 8

h-pt-13 | Maia | Maia, Plínio, Querubina, Rufo | tambor = Rufo; coroa de lata = Plínio; estandarte = Querubina
> Lá vem o cortejo.
Querubina passa o estandarte para Rufo, e Rufo passa o tambor para Querubina.
> Trocaram!
Plínio quase deixa a coroa de lata com você, mas o cortejo o chama.
> Ele corre.
Na praça, Rufo passa o estandarte a Plínio.
> E o tambor?
Querubina ainda bate o tambor. Rufo o pede com os olhos.
+ GIVE | estandarte | Querubina>Rufo | 2 | told
+ GIVE | tambor | Rufo>Querubina | 2 | told
- almost | coroa de lata | Maia | 4
+ GIVE | estandarte | Rufo>Plínio | 6 | told
- asked | tambor | Rufo | 8

h-pt-14 | Nuno | Nuno, Sílvia, Tomé, Vanda | garrafa verde = Tomé; peneira = Vanda; tesoura = Sílvia
> Alguém tem sede?
Tomé oferece a garrafa verde a Sílvia. Sílvia agradece e não aceita.
> Eu aceito!
Tomé dá um gole a você e fica com a garrafa verde.
> Pão-duro.
Vanda pega a tesoura de Sílvia, corta a linha e a põe de volta na mesa dela.
> Costurando?
Sílvia recebe a peneira de Vanda, como paga pela costura.
- refused | garrafa verde | Sílvia | 2
- sip | garrafa verde | Nuno | 4
- use | tesoura | Vanda | 6
+ GIVE | peneira | Vanda>Sílvia | 8 | told

h-pt-15 | Olívia | Olívia, Armando, Berta, Cícero | mala = Armando; passagem = Berta; guarda-chuva = Cícero
> O trem já vem.
Berta me disse, conta Cícero, que entregou a passagem a Armando. A passagem está no colo de Berta.
> Decidam.
Berta suspira e entrega a passagem a Armando.
> Suba!
Armando sobe e lhe joga a mala pela janela. "Não preciso mais dela. Fique!"
> Está chovendo.
Cícero abre o guarda-chuva sobre vocês dois.
- hearsay | passagem | Armando | 2
+ GIVE | passagem | Berta>Armando | 4 | told
+ GIVE | mala | Armando>Olívia | 6 | indirect
- shared | guarda-chuva | Olívia | 8

h-pt-16 | Paulo | Paulo, Dora, Euclides, Fátima | cofre = Euclides; brinco = Dora; pião = Fátima
> Quem perdeu isto?
Você mostra o brinco. Dora o reconhece e o tira da sua mão.
> Era seu, então.
Fátima empresta o pião a Euclides, que tem setenta anos e nunca teve um.
> Gire!
Euclides gira o pião a tarde toda e, antes do jantar, o devolve a Fátima.
> E o cofre?
Euclides planeja deixar o cofre para Fátima no testamento.
- moved | brinco | Paulo | 2
+ LEND | pião | Fátima>Euclides | 4 | told
+ RETURN | pião | Euclides>Fátima | 6 | indirect
- plan | cofre | Fátima | 8

h-pt-17 | Rosa | Rosa, Getúlio, Hermínia, Isaías | berrante = Isaías; chaleira = Hermínia; esporas = Getúlio
> Bom dia, gente.
Isaías deu o berrante a Getúlio na semana passada, e o tomou de volta no domingo. Está com ele na cintura.
> Que confusão.
Getúlio perde as esporas para Hermínia no truco.
> Bem feito.
Hermínia lhe dá as esporas. "Não tenho cavalo."
> Nem eu!
O gato derruba a chaleira. Isaías a põe de novo no fogão de Hermínia.
- past | berrante | Getúlio | 2
+ GIVE | esporas | Getúlio>Hermínia | 4 | indirect
+ GIVE | esporas | Hermínia>Rosa | 6 | told
- cat | chaleira | Isaías | 8

h-pt-18 | Saulo | Saulo, Jurema, Klaus, Lídia | amuleto = Jurema; corda = Klaus; cantil = Lídia
> A subida é longa.
Klaus joga a corda para Lídia. Ela a amarra na cintura.
> Firme?
Lídia pede água a Klaus, embora o cantil esteja com ela.
> Rio alto.
Jurema tira o amuleto e o pendura em você. "Ele já me protegeu bastante."
> No topo...
Lídia desamarra a corda e a entrega a Klaus.
+ GIVE | corda | Klaus>Lídia | 2 | indirect
- none | cantil | Klaus | 4
+ GIVE | amuleto | Jurema>Saulo | 6 | indirect
+ RETURN | corda | Lídia>Klaus | 8 | indirect

h-pt-19 | Teresa | Teresa, Mauro, Nádia, Orestes | contrato = Orestes; caneta = Nádia; relógio de parede = Mauro
> Assinem logo.
Nádia empresta a caneta a Mauro. Mauro assina e lhe passa a caneta.
> Assino também.
Você devolve a caneta a Nádia.
> E o contrato?
Orestes entrega o contrato a Nádia.
> Fim.
Mauro acredita que o relógio de parede agora é de Orestes. Ninguém o tirou da parede de Mauro.
+ LEND | caneta | Nádia>Mauro | 2 | told
? LEND | caneta | Mauro>Teresa | 2
+ RETURN | caneta | Teresa>Nádia | 4 | told
+ GIVE | contrato | Orestes>Nádia | 6 | told
- belief | relógio de parede | Orestes | 8

h-pt-20 | Ulisses | Ulisses, Perpétua, Quintino, Rosana | arpão = Quintino; concha rara = Rosana; farol de mão = Perpétua
> Mar bravo.
Perpétua levanta o farol de mão para que Quintino veja a rede.
> Puxem!
Quintino atira o arpão, erra e o puxa de volta pela corda.
> De novo!
Quintino cede o arpão a Rosana, que acerta de primeira.
> Que mira!
Rosana ri e lhe põe a concha rara na palma da mão. "Para dar sorte. Leve."
- light | farol de mão | Quintino | 2
- thrown | arpão | Rosana | 4
+ GIVE | arpão | Quintino>Rosana | 6 | told
+ GIVE | concha rara | Rosana>Ulisses | 8 | indirect

h-pt-21 | Vera | Vera, Sebastião, Tarsila, Urbano | pincel = Tarsila; moldura = Urbano; tinta azul = Sebastião
> Posso ver o quadro?
Sebastião pega o pincel de Tarsila e o quebra ao meio diante dela.
> Por quê?
Urbano doa a moldura a Tarsila, com pena.
> Bonito gesto.
Tarsila diz que aceitaria a tinta azul de Sebastião como desculpa.
> Sebastião?
Sebastião entrega a tinta azul a Tarsila e baixa a cabeça.
+ GIVE | moldura | Urbano>Tarsila | 4 | told
- condition | tinta azul | Tarsila | 6
+ GIVE | tinta azul | Sebastião>Tarsila | 8 | told

h-pt-22 | Wagner | Wagner, Abigail, Bento, Clotilde | bandeja = Clotilde; cartola = Bento; luvas = Abigail
> O número vai começar.
Bento tira da cartola um pombo, e o pombo pousa em Abigail.
> Bravo!
Abigail veste as luvas em Clotilde, dedo por dedo. "Presente de estreia."
> E o jantar?
Clotilde equilibra a bandeja e a passa a Bento sem derramar nada.
> Aplausos.
Todos aplaudem. A cartola de Bento passa de mão em mão pela plateia e volta cheia de moedas para ele.
- none | cartola | Abigail | 2
+ GIVE | luvas | Abigail>Clotilde | 4 | indirect
+ GIVE | bandeja | Clotilde>Bento | 6 | indirect
- round | cartola | Wagner | 8

h-pt-23 | Yasmin | Yasmin, Damião, Eulália, Frederico | crucifixo = Eulália; chave mestra = Damião; diário = Frederico
> O convento dorme.
Damião esconde a chave mestra na sua manga e segue andando.
> Disfarço.
Frederico escreve no diário que deu o crucifixo a Eulália. O crucifixo sempre foi dela.
> Ele mente.
Eulália furta o diário de Frederico na hora da missa.
> Que coragem.
Eulália lê a página, ri e devolve o diário a Frederico.
+ GIVE | chave mestra | Damião>Yasmin | 2 | indirect
- lie | crucifixo | Frederico | 4
+ GIVE | diário | Frederico>Eulália | 6 | told
+ RETURN | diário | Eulália>Frederico | 8 | told

h-pt-24 | Zilda | Zilda, Gonçalo, Helena, Ismael | bisturi = Helena; frasco = Ismael; manta = Gonçalo
> Segurem o braço dele.
Ismael entrega o frasco a Helena, e Helena entrega o bisturi a você.
> Respire fundo.
Gonçalo treme. Helena quer cobri-lo, mas a manta já é dele.
> Pronto.
Você devolve o bisturi a Helena.
> E o frasco?
O frasco está vazio. Helena o deixa na pia de Ismael.
+ GIVE | frasco | Ismael>Helena | 2 | told
+ LEND | bisturi | Helena>Zilda | 2 | told
- none | manta | Helena | 4
+ RETURN | bisturi | Zilda>Helena | 6 | told

h-pt-25 | Abel | Abel, Judite, Lázaro, Mafalda | baú = Lázaro; véu = Mafalda; trompete = Judite
> Que casamento!
Mafalda atira o véu para trás. Judite o agarra no ar e dança com ele.
> E agora?
Lázaro talvez dê o baú aos noivos. Talvez.
> Toquem!
Judite deixa Lázaro soprar o trompete uma vez. Ele quase desmaia.
> Acudam!
Mafalda ganha o trompete de Judite como presente de casamento.
+ GIVE | véu | Mafalda>Judite | 2 | indirect
- perhaps | baú | Mafalda | 4
- use | trompete | Lázaro | 6
+ GIVE | trompete | Judite>Mafalda | 8 | told

h-pt-26 | Bia | Bia, Nestor, Ofélia, Pascoal | enxada = Pascoal; cesto = Ofélia; chapéu de palha = Nestor
> Sol forte.
Nestor enterra o chapéu de palha na sua cabeça e ri. "Fique com ele."
> Obrigada!
Pascoal emprestou a enxada a Nestor ontem? Ofélia acha que sim. Pascoal capina com ela agora mesmo.
> Vejo a horta.
Ofélia larga o cesto, e Pascoal o carrega até a casa dela.
> Boa colheita.
Pascoal entrega a enxada a Ofélia e vai dormir.
+ GIVE | chapéu de palha | Nestor>Bia | 2 | indirect
- belief | enxada | Nestor | 4
- carried | cesto | Pascoal | 6
+ GIVE | enxada | Pascoal>Ofélia | 8 | told

h-pt-27 | Caetano | Caetano, Rute, Salomão, Tânia | balança = Salomão; pepita = Rute; alforje = Tânia
> Quanto pesa?
Rute põe a pepita na balança de Salomão e não tira os olhos dela.
> E então?
Salomão compra a pepita de Rute.
> Rico!
Tânia assalta Salomão na estrada e leva a pepita no alforje.
> Atrás dela!
Tânia lhe promete a pepita se você a deixar passar.
- weighed | pepita | Salomão | 2
+ GIVE | pepita | Rute>Salomão | 4 | told
+ GIVE | pepita | Salomão>Tânia | 6 | indirect
- promise | pepita | Caetano | 8

h-pt-28 | Diana | Diana, Ubaldo, Violeta, Wilson | partitura = Violeta; batuta = Ubaldo; banquinho = Wilson
> Silêncio.
Violeta entrega a partitura a Wilson. Wilson entrega a partitura a Ubaldo. Ubaldo a fecha e entrega a batuta a você.
> Eu?
"Eu nunca lhe daria o banquinho", diz Wilson a Violeta, de pé ao lado dele.
> Comecem.
Violeta senta no banquinho mesmo assim. Wilson bufa e o recupera na pausa.
> Fim do ensaio.
Ubaldo toma a batuta de você.
+ GIVE | partitura | Violeta>Wilson | 2 | told
+ GIVE | partitura | Wilson>Ubaldo | 2 | told
+ GIVE | batuta | Ubaldo>Diana | 2 | told
- refused | banquinho | Violeta | 4
- use | banquinho | Violeta | 6
+ RETURN | batuta | Diana>Ubaldo | 8 | told

h-pt-29 | Enzo | Enzo, Adélia, Bonifácio, Conrado | mapa do tesouro = Conrado; papagaio = Bonifácio; pistola = Adélia
> Terra à vista!
O papagaio de Bonifácio repete que Conrado deu o mapa do tesouro a Adélia. O papagaio mente muito.
> Cale esse bicho.
Bonifácio dá o papagaio a Conrado, cansado dele.
> Enfim.
Adélia aponta a pistola para Conrado e fica com o mapa do tesouro.
> Motim!
Conrado implora. Adélia não lhe devolve o mapa do tesouro.
- parrot | mapa do tesouro | Adélia | 2
+ GIVE | papagaio | Bonifácio>Conrado | 4 | told
+ GIVE | mapa do tesouro | Conrado>Adélia | 6 | indirect
- refused | mapa do tesouro | Conrado | 8

h-pt-30 | Fia | Fia, Delfim, Estela, Gaspar | boneca de pano = Estela; estilingue = Gaspar; gibi = Delfim
> Vamos brincar.
Estela dá a boneca de pano a você. "Cuide dela até amanhã."
> Cuido.
Gaspar troca o estilingue pelo gibi de Delfim.
> E amanhã?
No dia seguinte você entrega a boneca de pano a Estela.
> Tudo certo.
Delfim já quebrou uma janela. O pai dele tira o estilingue dele e o tranca na gaveta.
+ LEND | boneca de pano | Estela>Fia | 2 | told
+ GIVE | estilingue | Gaspar>Delfim | 4 | indirect
+ GIVE | gibi | Delfim>Gaspar | 4 | indirect
+ RETURN | boneca de pano | Fia>Estela | 6 | told
`)]
