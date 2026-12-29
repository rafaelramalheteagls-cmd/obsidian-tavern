import {ompBlock} from './omp.ts'
import {moreSalt,moreTide,saltBackground,tideBackground} from './tracker-backgrounds.ts'

// Two invented stories of 30 replies for docs/plans/OLD_TRACKERS_TEST.md, with an answer key that never looks at the engine.
// The texts were written before any state was computed from them. Once a real answer exists they may not change.

type Thing={owner?:string;quantity?:string;condition?:string}
type Goal={state?:string;objective?:string;progress?:string}
type Bond={affinity?:number;trust?:number;bond?:string}
export type Row={at:string;time:string;present:readonly string[];user:string;prose:string
  things?:Record<string,Thing>;goals?:Record<string,Goal>;bonds?:Record<string,Bond>
  fact?:string
  /** What the trackers claim wrongly from this reply on, until a later row says `mends`. */
  slips?:Record<string,Thing>;mends?:readonly string[]
  /** Lines the lists leave out from this reply on, and those they list again. */
  drops?:readonly string[];lists?:readonly string[]}
export type TrackerStory={id:string;language:'en'|'pt-BR';player:string;cast:readonly string[];texture:readonly string[];rows:readonly Row[]}
export type Truth={things:Map<string,Required<Thing>>;goals:Map<string,Required<Goal>>;bonds:Map<string,Required<Bond>>
  /** The reply that set each value, by name and field. */
  since:Map<string,number>}

const salt:TrackerStory={id:'salt',language:'en',player:'Corin',cast:['Maud','Pell','Anwen','Jory','Halvard'],texture:[
  'The wind comes low across the flats and lifts the salt in thin white ribbons that run a few yards and lie down again. Nothing grows here higher than a boot. Far off, where the ground should end, there is only glare, and the glare moves.',
  'A mule shakes its head until the harness rattles, then stands with one hind foot tipped, asleep on its feet. The others lean toward it by some old agreement. Their breath smells of dry straw and iron water.',
  'Somebody has set a pan on the coals and forgotten it. The smell of scorched barley drifts through the camp, and for a while everybody looks at everybody else, and nobody gets up.',
  'The sky is the colour of a scrubbed plate. Two birds hang in it, too high to name. When they turn, they turn together, and their shadows cross the wagons a long moment later.',
  'Leather creaks, a buckle is let out by one hole, and the loads settle with a sound like a tired man sitting down. The ropes have dried stiff overnight and take the skin off careless fingers.',
  'There is grit in everything: in the bread, in the seams of the blankets, in the corners of the eyes. After a week on the road people stop brushing it off and begin to look like the road.',
  'The old wheel ruts run on ahead, two dark lines that never quite meet. In places a third track joins them, narrower and fresher, and keeps them company for a mile before it leaves without a word.',
  'A length of canvas has torn loose and claps against its pole. The sound is regular enough to walk to. After an hour the whole line is walking to it, and no one has noticed.',
  'Heat gathers under the awning and stays there like a guest. Cups are passed from hand to hand, and every one of them is held a little longer than it takes to drink.',
  'The light goes yellow, then copper. For a few minutes each stone has a shadow longer than a man, and the plain looks crowded. Then the sun is gone, and it is only stones.',
  'Cold arrives without any warning, as it does out here. Shawls come out of the bundles. The talk drops lower, and people sit nearer to one another than they would by day.',
  'A line of old cairns marks the way, each with a flat stone on top. Travellers have left things under them: a button, a twist of thread, a child\'s tooth in a scrap of cloth.',
  'The axle of the second wagon complains at every turn, a long thin note with a hiccup in it. Grease helps for an hour. After that it takes up again where it had stopped.',
  'Dust hangs behind the line long after it has passed. Anyone who looked from the hills could read the whole day in it: where they hurried, where they halted, where they argued.',
  'The fire has burned down to a red seam. Now and then something settles in it and throws up three or four sparks, and every face around it is there for an instant and gone.',
  'Somewhere behind the wagons a voice hums the same four notes over and over, stops in the middle, and starts again from the beginning, as if the end of the tune had been mislaid.',
  'The ground changes underfoot, from crust to gravel and back. The animals feel it first and shorten their step. It makes a sound like walking on old plates.',
  'Water is on everybody\'s mind and in nobody\'s mouth. You can tell by the way the eyes go to the barrels, count, and move on to something else, a little too quickly.',
  'A lizard lies on the sunny side of a wheel, flat as a painted one. A shadow falls over it and it is gone, and only the mark of its tail is left in the dust.',
  'Morning comes grey and without wind. The smoke stands straight up from the fire. For as long as it does, the camp keeps its voice down, as people do in a room where someone sleeps.',
  'There are stars down to the very ground on every side. It gives one the feeling of standing on something round and rather small. No one says so, but nobody walks far from the light.',
  'Pots are scoured with sand, blankets beaten, knots undone that were tied too well. It is the dull half hour of the day, and the hands do it while the heads are somewhere else.',
  'The salt squeaks under the wheels. Where it has cracked, the edges curl up like the pages of a wet book, and between them the earth is dark and smells of the sea that left it.',
  'A dog that belongs to nobody has followed since the last well. It keeps thirty paces off, lies down when they halt, and looks away when it is looked at.'],rows:[
  {at:'Caravan yard at Orsk Gate',time:'Dawn',present:['Corin','Maud','Pell'],user:'I walk up to the woman with the ledger and ask for work.',
    prose:'Maud looks at your boots before she looks at your face. "Can you read a sextant? The last one who said yes could not." She takes the brass sextant out of its box, keeps a thumb on it, and lets you look without letting go. Behind her Pell is winding his crossbow, and does not greet you. "Forty days to Tern," she says. "The yard bell is cracked, so we leave when I whistle."',
    things:{'Brass sextant':{owner:'Maud',condition:'Good'},'Crossbow':{owner:'Pell',condition:'Good'},'Letter of passage':{owner:'Maud',condition:'Sealed'},'Water skins':{owner:'Maud',quantity:'6',condition:'Full'}},
    goals:{'Reach Tern':{state:'Active',objective:'Cross the salt before the rains',progress:'Not started'}},bonds:{Maud:{affinity:50,trust:45,bond:'Employer'},Pell:{affinity:40,trust:35,bond:'Stranger'}},fact:'The caravan leaves Orsk Gate for Tern, forty days across the salt.'},
  {at:'Caravan yard at Orsk Gate',time:'Morning',present:['Corin','Maud','Pell','Jory'],user:'I take a reading of the sun and tell her the number.',
    prose:'You are off by half a degree, and Maud says so, but she writes your name in the ledger. A boy drops from the tailboard of the first wagon with a mule bell in his fist. "That is Jory," says Maud. "He came with the mules." Jory rings the bell once, right beside your ear. He says that he was born in a barrel, in a flood, and that his mother used an oar for a rattle.',
    things:{'Mule bell':{owner:'Jory',condition:'Dented'}},bonds:{Maud:{affinity:52,trust:48},Jory:{affinity:55,trust:50,bond:'Friendly'}},fact:'Corin is hired to take the readings.'},
  {at:'First cairn',time:'Noon',present:['Corin','Maud','Pell','Jory'],user:'I ask Pell what he is looking for out there.',
    prose:'"Dust," says Pell. "Ours is behind us. I look for somebody else\'s." He lets a while go by. He once guarded a bishop, he tells you, who paid him in candles. Maud whistles the halt. She unlocks the box and puts the brass sextant in your hands, for good this time. "You do the noon from now on. Break it and I sell you with the mules."',
    things:{'Brass sextant':{owner:'Corin'}},goals:{'Reach Tern':{progress:'First cairn passed'}},bonds:{Maud:{affinity:53,trust:53},Pell:{affinity:43,trust:37}},fact:'Pell watches for the dust of riders.'},
  {at:'Dry well of Asha',time:'Evening',present:['Corin','Maud','Pell','Anwen'],user:'I climb down to see whether there is water.',
    prose:'There is a woman at the bottom of the well, sitting on her satchel as if she waited for a coach. "It has been dry since spring," she says. "I am Anwen. My mule died and I did not feel like walking alone." When you have both been hauled up, Maud gives her a place on the second wagon. Anwen thanks nobody. She tells you that wells sing when they fill, always in the same key, and that she has perfect pitch.',
    things:{'Healer\'s satchel':{owner:'Anwen',condition:'Good'}},bonds:{Anwen:{affinity:50,trust:50,bond:'Stranger'}},fact:'The well of Asha is dry since spring.'},
  {at:'Dry well of Asha',time:'Night',present:['Corin','Anwen','Jory'],user:'I sit down beside Anwen and ask where she was going.',
    prose:'"Tern. My sister keeps the lamp there, and she stopped writing in the winter." Anwen turns a stone over with her foot. She would like to know why, and she would like not to arrive alone. You promise to go to the lamp house with her. Jory, who was supposed to be asleep, asks whether the sister is pretty. The lamp at Tern burns whale oil, says Anwen, and stinks up the stairs to the ninth step.',
    goals:{'Find Anwen\'s sister':{state:'Active',objective:'Ask at the lamp house in Tern',progress:'No letter since winter'}},bonds:{Anwen:{affinity:56,trust:58,bond:'Travelling companion'},Jory:{affinity:56,trust:50}},fact:'Anwen\'s sister keeps the lamp at Tern and stopped writing.'},
  {at:'Second cairn',time:'Noon',present:['Corin','Maud','Pell','Jory','Anwen'],user:'I take the noon reading and then help with the water.',
    prose:'The reading is clean. The water is not: one skin has split along the seam and emptied itself into the salt during the morning. That leaves five. Maud counts them twice and says a word that makes Jory smile. Pell cuts up the split one for patches. He mentions that his father was a cobbler who only ever made left shoes well.',
    things:{'Water skins':{quantity:'5'}},goals:{'Reach Tern':{progress:'Second cairn passed'}},bonds:{Maud:{affinity:54,trust:55},Pell:{affinity:45,trust:40}},fact:'One water skin split; its leather was cut up for patches.'},
  {at:'White flats',time:'Afternoon',present:['Corin','Maud','Pell','Halvard'],user:'I shade my eyes and look at the rider coming toward us.',
    prose:'He comes alone, on a horse too good for this road, and takes off his hat to Maud as if they stood in a parlour. "Halvard. I trade in whatever is short." He has a map of the wells, he says, and turns it so that everybody sees there is one, and nobody sees what is on it. "I could let you have it for that letter of passage." Maud says no. He laughs, and stays for supper. His horse is called Tuesday.',
    things:{'Map of the wells':{owner:'Halvard',condition:'Good'}},bonds:{Halvard:{affinity:45,trust:35,bond:'Stranger'}},fact:'Halvard wants the letter of passage and offers a map of the wells.'},
  {at:'White flats',time:'Night',present:['Corin','Pell','Halvard','Jory'],user:'I play dice with Halvard and watch his hands.',
    prose:'He cheats, but politely, and only on every third throw. You catch the third third throw by the wrist. For a moment nobody moves. Then Halvard laughs, pays up with a silver flask, and tells you to keep it, since he would only lose it to someone worse. Pell has seen all of it. Halvard has a scar under his chin from a swan, he says, and he does not joke about swans.',
    things:{'Silver flask':{owner:'Corin',quantity:'1',condition:'Good'}},bonds:{Halvard:{affinity:49,trust:33},Pell:{affinity:49,trust:44}},fact:'Halvard cheats at dice on every third throw.'},
  {at:'White flats',time:'Dawn',present:['Corin','Maud','Pell'],user:'I ask Maud whether we should have taken the map.',
    prose:'"A map from a man like that is a story with lines on it." She has not slept. Halvard was gone before light, and so was Tuesday. She shows you the letter of passage, still sealed, and pushes it back under her shirt. The governor who signed it owes her for eleven barrels of herring, she says, and has never once met her eyes since.',
    bonds:{Maud:{affinity:56,trust:59}},fact:'Halvard left before dawn.'},
  {at:'Third cairn',time:'Noon',present:['Corin','Maud','Pell','Anwen','Jory'],user:'I show Jory how to use the sextant.',
    prose:'Jory holds it upside down, then backwards, then right, and finds the sun by accident. He begs to keep it until evening. You tell him no, and take it back out of his hands. He pulls a face and goes off to tell the mules. Anwen, who has watched, says that he will ask again tomorrow. Jory has named every mule after a kind of soup.',
    slips:{'Brass sextant':{owner:'Jory'}},goals:{'Reach Tern':{progress:'Third cairn passed'}},bonds:{Jory:{affinity:58,trust:53}},fact:'Jory wants to learn to read the sextant.'},
  {at:'Broken causeway',time:'Afternoon',present:['Corin','Maud','Pell','Anwen'],user:'I test the causeway with a pole before the wagons go over.',
    prose:'The third slab tips. You get off it, the pole does not. Pell jumps after the first mule when she slides, and lands badly: his crossbow goes under the wheel, and the stock snaps clean through. He sits in the salt with the two halves on his knees. Nobody says anything. He bought it from a widow in Orsk, he says at last, for a song, and he means it; she made him sing.',
    things:{'Crossbow':{condition:'Broken stock'}},mends:['Brass sextant'],bonds:{Pell:{affinity:52,trust:49}},fact:'The third slab of the causeway tips.'},
  {at:'Broken causeway',time:'Evening',present:['Corin','Maud','Pell','Anwen'],user:'I offer to help Pell mend it.',
    prose:'You need wood that does not split, and there is none for a hundred miles, except the lid of Maud\'s ledger box. She looks at the two of you, and unscrews it. The work will take days. Anwen bandages Pell\'s wrist and tells him to leave it alone, which he does not. She learned to bandage on geese, she says; they complain less.',
    goals:{'Mend the crossbow':{state:'Active',objective:'Shape a new stock from the box lid',progress:'Wood found'}},bonds:{Pell:{affinity:58,trust:55,bond:'Comrade'},Anwen:{affinity:58,trust:60}},drops:['Silver flask'],fact:'The new stock is to be cut from the lid of the ledger box.'},
  {at:'Salt pans',time:'Morning',present:['Corin','Maud','Anwen'],user:'I ask Anwen about the smoke on the horizon.',
    prose:'"Salt boilers," she says. "They are hungry people and they are proud." She goes over with her satchel, and an hour later she is back without the half of what was in it. There are children there with sore eyes. Maud works out what that costs and keeps the sum to herself. The boilers count in twelves, Anwen says, because the thumb is only for pointing.',
    things:{'Healer\'s satchel':{condition:'Half empty'}},bonds:{Anwen:{affinity:60,trust:61},Maud:{affinity:57,trust:60}},fact:'The salt boilers have children with sore eyes.'},
  {at:'Salt pans',time:'Noon',present:['Corin','Maud','Anwen'],user:'I go with Maud to trade for water.',
    prose:'They want metal and they have water. Maud trades away two empty skins and gets the other three filled to the neck. "Three full ones are better than five that are hopeful," she says. On the way back she tells you that she cannot swim, and that she has never said so to anybody she employed.',
    things:{'Water skins':{quantity:'3',condition:'Full'}},goals:{'Reach Tern':{progress:'Halfway'}},bonds:{Maud:{affinity:60,trust:66,bond:'Trusted employer'}},fact:'Maud traded two skins to the salt boilers for water.'},
  {at:'Salt pans',time:'Evening',present:['Corin','Pell','Jory'],user:'I carve at the stock with Pell while it is still light.',
    prose:'The wood is good. Pell hums and shaves and swears, and lets you do the groove, which he lets nobody do. Jory holds the lamp and explains to you both what you are doing wrong. When it gets too dark Pell wraps the pieces in his shirt. He is afraid of moths, it turns out. Large, armed men have been told to deal with moths for him.',
    goals:{'Mend the crossbow':{progress:'Groove cut'}},bonds:{Pell:{affinity:61,trust:59},Jory:{affinity:60,trust:55}},fact:'Pell let Corin cut the groove.'},
  {at:'Fourth cairn',time:'Noon',present:['Corin','Maud','Pell','Jory'],user:'I look for whatever travellers left under the cairn.',
    prose:'A button, a coin worn blank, and a folded paper with a drawing of a horse. Under the horse someone has written "Tuesday, sold". Maud reads it and gives it back. So Halvard is on foot, or he wants you to think so. Jory has lost the clapper out of his mule bell, and now it only goes tock. He claims that the mules prefer it.',
    things:{'Mule bell':{condition:'No clapper'}},goals:{'Reach Tern':{progress:'Fourth cairn passed'}},bonds:{Maud:{affinity:60,trust:67}},fact:'A paper under the fourth cairn says that Halvard\'s horse was sold.'},
  {at:'Fourth cairn',time:'Night',present:['Corin','Anwen','Pell'],user:'I keep the first watch and Anwen keeps me company.',
    prose:'She does not sleep much, she says, since the winter. You pass her the silver flask; she drinks, wipes it, and hands it back to you. Then she says what she has not said yet: that her sister and she had quarrelled, in the last letter but one, about their mother\'s house. The house has a blue door and no back wall. The sea took that in one night.',
    bonds:{Anwen:{affinity:66,trust:68,bond:'Close friend'}},drops:['Mule bell'],fact:'Anwen and her sister had quarrelled about their mother\'s house.'},
  {at:'Red gully',time:'Morning',present:['Corin','Maud','Pell','Halvard'],user:'I call down to the man sitting at the bottom of the gully.',
    prose:'It is Halvard, without his hat, with a swollen ankle and an offended look. "I had an appointment here," he says. Pell would leave him. Maud thinks about it for longer than is polite. In the end you go down and carry him up on your back. He is heavier than he looks, and he smells of cloves. He says that he can recite the tide tables of nine harbours, and proves it.',
    bonds:{Halvard:{affinity:58,trust:45,bond:'In Corin\'s debt'},Pell:{affinity:60,trust:59}},fact:'Halvard was found in the red gully with a swollen ankle.'},
  {at:'Red gully',time:'Noon',present:['Corin','Halvard','Anwen'],user:'I ask Halvard what a ride on our wagon is worth to him.',
    prose:'He thinks, and for once he does not smile. He takes the map of the wells out of his coat, and gives it to you. "It is a real one. That is the embarrassing part." Anwen straps his ankle and is not gentle. Two of the wells on it are marked with a fish, which means, he says, that the water is good but the people are not.',
    things:{'Map of the wells':{owner:'Corin'}},goals:{'Reach Tern':{objective:'Follow the wells on Halvard\'s map'}},bonds:{Halvard:{affinity:62,trust:52}},fact:'A fish on the map marks a well with good water and bad people.'},
  {at:'Fish well',time:'Evening',present:['Corin','Maud','Pell','Halvard'],user:'I bring the wagons to the well with the fish sign, and keep my eyes open.',
    prose:'Three men sit on the rim and do not get up. They would like to see a letter of passage. Maud shows it to them from a distance. One of them reaches for it, and she puts it away again. It costs an hour, a cheese, and most of Halvard\'s charm. But the skins get filled. The tallest of the three has a tattoo of a ladder that goes up his neck and into his hair.',
    slips:{'Letter of passage':{owner:'The men at the well'}},goals:{'Reach Tern':{progress:'Fish well passed'}},bonds:{Maud:{affinity:62,trust:69},Halvard:{affinity:63,trust:55}},fact:'Three men at the fish well demand to see papers.'},
  {at:'Fish well',time:'Night',present:['Corin','Pell','Jory'],user:'I help Pell string the crossbow again.',
    prose:'The string goes on, the new stock holds, and Pell shoots a cheese rind off a post at forty paces. The crossbow is whole again. He gives you his good hand and shakes yours for rather a long time. Jory wants to know whether the rind may be eaten now. Pell says that he will carve your name inside the stock, where nobody but the two of you will ever see it.',
    things:{'Crossbow':{condition:'Repaired'}},goals:{'Mend the crossbow':{state:'Completed',progress:'Done'}},bonds:{Pell:{affinity:70,trust:72,bond:'Good friend'}},fact:'Pell means to carve Corin\'s name inside the stock.'},
  {at:'Stone sea',time:'Noon',present:['Corin','Maud','Halvard'],user:'I take the noon reading among the boulders.',
    prose:'You are eleven miles south of where you should be. Maud takes it well, which is worse than if she did not. Halvard looks over your shoulder and shows where the old road used to run. You turn north. A drop of rain falls on the ledger, one, and all three of you look at it. Maud keeps a list of every rain she has ever been in, and this is number two hundred and six.',
    goals:{'Reach Tern':{progress:'Eleven miles off course'}},bonds:{Halvard:{affinity:64,trust:59}},drops:['Water skins'],fact:'The caravan drifted eleven miles to the south.'},
  {at:'Stone sea',time:'Evening',present:['Corin','Anwen','Jory'],user:'I look at Jory, who has been too quiet all day.',
    prose:'He is hot to the touch and says that he is fine, in the voice of somebody who is not. Anwen makes a bed for him between the flour sacks. There is something for a fever in the satchel, just enough for two nights. Jory asks you to look after his mules, by name, and in the right order: Leek, Barley, Onion, Pea, and then the old one, whose name is Broth.',
    goals:{'Nurse Jory':{state:'Active',objective:'Bring the fever down',progress:'Medicine for two nights'}},bonds:{Jory:{affinity:66,trust:64,bond:'Like a brother'},Anwen:{affinity:68,trust:71}},fact:'Jory has a fever.'},
  {at:'Stone sea',time:'Night',present:['Corin','Anwen','Maud'],user:'I stay up with them and ask what else we can do.',
    prose:'"Keep him cool and be bored," says Anwen. "It is most of medicine." Maud comes with her red cloak, the good one, and spreads it over the boy without a word. "It is his now. Do not make a speech." He sleeps. Anwen says that the fever will turn before the second morning, or else it will not turn. In her village they stop the clocks for a fever and start them again for the patient to hear.',
    things:{'Red cloak':{owner:'Jory',condition:'Good'}},bonds:{Maud:{affinity:65,trust:71},Anwen:{affinity:69,trust:73}},fact:'Maud covered Jory with her red cloak.'},
  {at:'Stone sea',time:'Dawn',present:['Corin','Anwen','Jory','Pell'],user:'I put my hand on his forehead.',
    prose:'It is cool. Jory opens one eye and asks if there is soup, and if it is anybody he knows. Anwen goes behind the wagon and stays there for some time. The fever is over. Pell, who has walked up and down all night, says that he was only cold. Jory has dreamed of a staircase made of bread, and he is angry that he woke up on the fourth step.',
    goals:{'Nurse Jory':{state:'Completed',progress:'The fever broke'}},bonds:{Jory:{affinity:68,trust:67},Anwen:{affinity:71,trust:75}},fact:'Jory\'s fever broke at dawn.'},
  {at:'Last ridge',time:'Noon',present:['Corin','Maud','Halvard','Pell'],user:'I climb the ridge with Halvard and look at the sea.',
    prose:'There it is, a grey line with a tooth in it. "The lamp of Tern," says Halvard. "It ought to smoke at this hour." It does not smoke. He tells you to say nothing to Anwen until you know more. Maud, below, wants to know what you see. Halvard once sold the mayor of Tern the same boat twice, and thinks it best to go in after dark.',
    goals:{'Reach Tern':{progress:'Tern in sight'},'Find Anwen\'s sister':{progress:'The lamp is not burning'}},bonds:{Halvard:{affinity:66,trust:62}},drops:['Healer\'s satchel'],fact:'No smoke rises from the lamp of Tern.'},
  {at:'Last ridge',time:'Evening',present:['Corin','Maud','Pell','Anwen'],user:'I tell Anwen what we saw anyway.',
    prose:'She listens to the end. "Thank you for not carrying that around by yourself," she says, and goes to pack, though everything is packed. Maud hears it too. She decides that the wagons will wait here and that you will go ahead in the morning. She hands you the letter of passage. "Bring it back, or bring me a better one." The wax on it, seen up close, has the print of a cat\'s paw.',
    things:{'Letter of passage':{owner:'Corin'}},mends:['Letter of passage'],bonds:{Anwen:{affinity:75,trust:80},Maud:{affinity:68,trust:76,bond:'Friend'}},fact:'The wagons wait on the ridge while Corin goes ahead.'},
  {at:'Harbour gate of Tern',time:'Morning',present:['Corin','Anwen','Halvard'],user:'I show the letter at the gate.',
    prose:'The guard breaks the seal, reads, and gets to his feet. You may pass, and so may the healer; the gentleman behind you, he would like to ask about a boat. Halvard says that he has suddenly remembered a cousin. The guard returns the letter, open now. All the clocks in Tern are seven minutes slow, he warns you, out of respect for a drowned clockmaker.',
    things:{'Letter of passage':{condition:'Opened'}},goals:{'Reach Tern':{state:'Completed',progress:'Arrived'}},bonds:{Halvard:{affinity:67,trust:62}},fact:'The guard at Tern remembers Halvard because of a boat.'},
  {at:'Lamp house of Tern',time:'Noon',present:['Corin','Anwen'],user:'I knock at the lamp house.',
    prose:'Nobody answers, but the door is not locked. The stairs stink of whale oil up to the ninth step, just as she said. On the table lie seven letters, all to Anwen, all without a stamp. She reads the first one standing and the second one sitting down. The sister is alive; she has gone out to the reef light, and she cannot get back before the boats run. There is a chair at the window with the arms worn white.',
    goals:{'Find Anwen\'s sister':{objective:'Get a boat to the reef light',progress:'She is alive, out on the reef'}},bonds:{Anwen:{affinity:78,trust:83}},fact:'Anwen\'s sister is alive at the reef light and cannot get back.'},
  {at:'Lamp house of Tern',time:'Evening',present:['Corin','Anwen','Halvard'],user:'I ask who in this town would lend us a boat.',
    prose:'"Lend, nobody," says Halvard from the door. He has a hat again. "But there is a boat that belongs to me, in a manner of speaking. Twice, in fact." Anwen begins to laugh, for the first time in weeks, and cannot stop. It will be tomorrow with the tide. The boat is painted green on one side only; the money ran out, or the painter did.',
    goals:{'Find Anwen\'s sister':{progress:'Halvard has a boat for tomorrow'}},bonds:{Halvard:{affinity:71,trust:68,bond:'Unlikely friend'},Anwen:{affinity:79,trust:84}},fact:'They sail to the reef light with tomorrow\'s tide.'}]}

const tide:TrackerStory={id:'tide',language:'pt-BR',player:'Davi',cast:['Lúcia','Matias','Benta','Inácio','Rosa'],texture:[
  'A chuva fina não chega a cair: fica no ar, encosta nas coisas e escorre por elas. As telhas brilham, a rua brilha, e quem passa com pressa parece andar dentro de um aquário.',
  'Do porto vem o barulho das correntes, um arrastar comprido que para e recomeça. Quem mora aqui não escuta mais. Quem chega de fora passa a primeira semana contando os intervalos.',
  'Na cozinha uma panela ferve sem ninguém por perto. A tampa bate, bate, sossega um pouco e volta a bater, como alguém que tem uma coisa a dizer e não encontra a hora.',
  'O corredor é estreito e faz uma curva onde não devia. As tábuas do meio estão gastas e claras; as das beiradas, escuras. Dá para ver por onde a casa inteira anda há cem anos.',
  'Um gato atravessa o telhado com o cuidado de quem carrega uma bandeja. Para, olha para baixo, decide que nada ali é da conta dele e some atrás da chaminé.',
  'A luz da tarde entra de lado e acende a poeira. Por alguns minutos a sala parece cheia de gente miúda, subindo e descendo sem se esbarrar. Depois o sol se esconde e ela fica vazia.',
  'As redes secam no muro, remendadas com fio de três cores. O cheiro é de sal, alcatrão e peixe de ontem. As crianças passam por baixo delas de cabeça abaixada, por costume, mesmo as pequenas.',
  'O relógio da sala atrasa. Ninguém o acerta, porque todos já fazem a conta de cabeça, e porque no dia em que ele andar certo a casa inteira vai chegar atrasada.',
  'Vento sul. As janelas gemem uma de cada vez, da cozinha para a frente, como se alguém percorresse a casa por fora experimentando os trincos com a ponta dos dedos.',
  'A maré vaza e deixa à mostra o que é dela: uma âncora sem dono, um sapato, a costela de um barco velho. Daqui a seis horas ela volta e guarda tudo outra vez.',
  'Alguém varre a calçada do outro lado da rua, devagar, sempre o mesmo pedaço. Varre mais do que o necessário, e olha mais do que varre. A cortina de cima também se mexe.',
  'O café passa pelo coador fazendo um fio escuro. O cheiro sobe a escada antes de qualquer pessoa e acorda os hóspedes por ordem de andar, os do primeiro, depois os do segundo.',
  'A lâmpada do corredor pisca duas vezes e firma. Os fios desta rua são velhos como as árvores, e quando venta forte os dois brigam. Por isso há velas em todas as gavetas.',
  'As paredes suam na altura do rodapé. Há um mapa ali, feito pela umidade, com litoral, ilhas e um grande lago. Quem espera por alguma coisa sentado no banco acaba escolhendo onde moraria.',
  'O sino da igreja dá as horas com um intervalo grande demais entre a penúltima batida e a última. Os velhos dizem que é nesse intervalo que os mortos acertam os relógios deles.',
  'Barcos encostados se tocam de leve, madeira com madeira, um barulho de gente se ajeitando na cama. A água entre eles é preta e tem, aqui e ali, uma mancha de óleo com todas as cores.',
  'A toalha da mesa tem um queimado em forma de ferro, coberto por um prato que nunca sai do lugar. Todos sabem o que há debaixo do prato, e todos já ouviram três versões.',
  'Lá fora passa uma carroça de gelo, pingando. O cavalo conhece as portas e para sozinho em cada uma. O homem vai atrás, a pé, conversando com ele sobre política.',
  'A neblina sobe do canal e apaga a rua de baixo para cima: primeiro as pedras, depois as portas, depois os números. As lanternas ficam penduradas em coisa nenhuma.',
  'Alguém no andar de cima anda de um lado para o outro. São nove passos, uma parada, nove passos. Na sala, sem combinar, as conversas se encaixam nas paradas.',
  'O mercado fecha com barulho de caixotes. Sobram folhas de couve no chão, uma laranja que rolou para longe e dois homens discutindo o preço de um peixe que já foi vendido.',
  'A escada tem um degrau que canta, o sétimo. Os hóspedes novos pisam nele; os antigos passam por cima. É assim que a casa sabe, no escuro, quem está chegando.',
  'As nuvens correm baixas sobre o farol. A luz dele bate por baixo delas e volta, e por um instante a cidade inteira aparece, sem cor, como uma fotografia que alguém ainda está revelando.',
  'Uma rádio toca longe, com mais chiado do que música. De vez em quando a voz do cantor atravessa inteira, uma frase só, e é sempre justamente a frase que não se queria ouvir.'],rows:[
  {at:'Pensão das Marés, entrada',time:'Fim da tarde',present:['Davi','Lúcia'],user:'Entro com a mala e pergunto se há quarto.',
    prose:'Lúcia não levanta os olhos do livro de hóspedes. "Há um. Tem vista para o mar e goteira para o mesmo lado." Ela tira da gaveta a chave do sótão, pesa na mão, e guarda de novo: essa não. O seu é o quarto quatro. No balcão há um rádio de válvulas aberto, com as tripas de fora. Ela conta que o último hóspede do quatro pagou um mês inteiro em ostras.',
    things:{'Chave do sótão':{owner:'Lúcia',condition:'Enferrujada'},'Rádio de válvulas':{owner:'Lúcia',condition:'Quebrado'},'Livro de hóspedes':{owner:'Lúcia',condition:'Bom'}},bonds:{'Lúcia':{affinity:50,trust:45,bond:'Dona da pensão'}},fact:'Davi se hospedou no quarto quatro da pensão de Lúcia.'},
  {at:'Pensão das Marés, sala de jantar',time:'Noite',present:['Davi','Lúcia','Matias','Benta'],user:'Digo que vim procurar meu irmão, que parou de dar notícia.',
    prose:'As colheres param. "Como ele se chama?", pergunta Benta, a mais velha da mesa. Rafael, você diz. Matias, o pescador, olha para o prato. Houve um Rafael no quarto do sótão, diz Lúcia afinal, até março. Saiu sem levar as coisas. Benta avisa que o pão de quinta-feira é feito com água do mar, e que não adianta reclamar.',
    goals:{'Encontrar Rafael':{state:'Ativa',objective:'Descobrir por que ele saiu da pensão',progress:'Morou no sótão até março'}},bonds:{Matias:{affinity:45,trust:35,bond:'Desconhecido'},Benta:{affinity:55,trust:50,bond:'Desconhecida'}},fact:'Rafael, irmão de Davi, morou no sótão até março.'},
  {at:'Pensão das Marés, entrada',time:'Manhã',present:['Davi','Lúcia'],user:'Ofereço consertar o rádio em troca da chave do sótão.',
    prose:'Lúcia olha para o rádio, depois para as suas mãos. "Se ele tocar, você sobe." Falta uma válvula, e o resto é sujeira e formiga. Ela fica por perto enquanto você limpa os contatos, fingindo que faz contas. O rádio veio de um navio, ela diz, e durante anos só pegou a previsão do tempo da Noruega.',
    goals:{'Consertar o rádio':{state:'Ativa',objective:'Achar uma válvula nova',progress:'Contatos limpos'}},bonds:{'Lúcia':{affinity:54,trust:50}},fact:'Lúcia prometeu abrir o sótão se o rádio voltar a tocar.'},
  {at:'Cais velho',time:'Tarde',present:['Davi','Matias'],user:'Procuro Matias no cais e pergunto o que ele sabe do meu irmão.',
    prose:'Ele remenda uma rede e deixa você falar até acabar. "Seu irmão me devia dinheiro," diz. "E eu devia a ele um favor. Ficamos quites." Não explica. Do bolso tira uma lanterna de bolso amassada, que era de Rafael, e a entrega a você. Ela funciona quando quer. Matias só pesca de costas para a ilha, porque o avô dele pescava assim.',
    things:{'Lanterna de bolso':{owner:'Davi',condition:'Amassada'}},goals:{'Encontrar Rafael':{progress:'Matias devia um favor a ele'}},bonds:{Matias:{affinity:49,trust:41}},fact:'Matias devia um favor a Rafael e diz que ficaram quites.'},
  {at:'Mercado do porto',time:'Manhã',present:['Davi','Benta','Rosa'],user:'Vou ao mercado com Benta atrás de uma válvula.',
    prose:'Rosa vende de tudo o que já parou de funcionar. Ela tem três válvulas embrulhadas em jornal e não sabe se alguma presta. Você compra as três. Benta escolhe laranjas batendo nelas com o nó do dedo. Rosa fala de um rapaz que comprava pilhas, muitas, sempre à noite. Ela é gêmea, avisa, e a outra não é de confiança.',
    things:{'Válvulas':{owner:'Davi',quantity:'3',condition:'Usadas'}},goals:{'Consertar o rádio':{objective:'Testar as válvulas',progress:'Três válvulas compradas'},'Encontrar Rafael':{progress:'Comprava pilhas à noite'}},bonds:{Rosa:{affinity:50,trust:45,bond:'Vendedora'},Benta:{affinity:58,trust:54}},fact:'Rafael comprava muitas pilhas à noite, na banca de Rosa.'},
  {at:'Pensão das Marés, entrada',time:'Noite',present:['Davi','Lúcia','Benta'],user:'Testo as válvulas no rádio, uma por uma.',
    prose:'A primeira não faz nada. A segunda acende, estala e morre com um cheiro de cabelo queimado. A terceira pega: um chiado, um assobio, e no meio dele uma voz de mulher lendo números. Benta se benze. Lúcia fica muito quieta. O rádio está tocando. Restou uma válvula na sua mão, e ninguém sabe ainda se ela serve. Lúcia só dança sozinha, e só valsa, diz Benta baixinho.',
    things:{'Rádio de válvulas':{condition:'Funcionando'},'Válvulas':{quantity:'1'}},goals:{'Consertar o rádio':{state:'Concluída',progress:'Feito'}},bonds:{'Lúcia':{affinity:59,trust:56}},fact:'O rádio pega uma voz de mulher que lê números.'},
  {at:'Pensão das Marés, sótão',time:'Noite',present:['Davi','Lúcia'],user:'Cobro a promessa.',
    prose:'"Promessa é promessa." Ela solta a chave do sótão do molho e a põe na sua mão. "Fique com ela. Eu não gosto de subir lá." O quarto tem uma cama feita, uma mesa e dezenas de pilhas gastas em fila na janela. Na mesa há um caderno de capa verde, fechado com barbante. Lúcia não passa da porta. A janela do sótão não dá para o mar: dá para a ilha.',
    things:{'Chave do sótão':{owner:'Davi'},'Caderno verde':{owner:'Davi',condition:'Amarrado'}},goals:{'Encontrar Rafael':{objective:'Entender o caderno dele',progress:'Caderno verde encontrado'}},bonds:{'Lúcia':{affinity:61,trust:61}},fact:'No sótão há dezenas de pilhas gastas alinhadas na janela.'},
  {at:'Quarto quatro',time:'Madrugada',present:['Davi'],user:'Corto o barbante e leio o caderno.',
    prose:'São números, página após página, com data e hora. Os mesmos da voz do rádio, você apostaria. Na última folha há um desenho da ilha, com uma cruz do lado de fora, e uma palavra: "Inácio". A goteira cai na bacia bem no ritmo de alguém que datilografa. Rafael desenhava os setes com um traço no meio, como a mãe de vocês.',
    things:{'Caderno verde':{condition:'Aberto'}},goals:{'Encontrar Rafael':{objective:'Descobrir quem é Inácio',progress:'O caderno cita Inácio e a ilha'}},fact:'O caderno termina com um desenho da ilha e o nome Inácio.'},
  {at:'Pensão das Marés, cozinha',time:'Manhã',present:['Davi','Benta','Lúcia'],user:'Pergunto a Benta quem é Inácio.',
    prose:'Ela desliga o fogo antes de responder. Inácio é o faroleiro da ilha, e irmão dela. Não se falam há vinte anos, por causa de um piano. "Se ele perguntar por mim, eu morri." Lúcia corta o pão e não corrige. Você não conta a elas da voz no rádio. O piano, diz Benta, está no fundo do canal, e na maré baixa ainda se toca o lá.',
    goals:{'Encontrar Rafael':{objective:'Falar com Inácio na ilha',progress:'Inácio é o faroleiro'}},bonds:{Benta:{affinity:62,trust:60,bond:'Confidente'}},fact:'Inácio é o faroleiro da ilha e irmão de Benta; não se falam há vinte anos.'},
  {at:'Cais velho',time:'Tarde',present:['Davi','Matias'],user:'Peço a Matias que me leve até a ilha e ofereço o caderno como garantia.',
    prose:'Matias olha para o caderno verde e não estende a mão. "Guarde isso. Não quero ter lido." Para a ilha ele vai, mas só com lua, e só se você remar na volta. Fica combinado para depois de amanhã. O barco se chama Teimosa, e a letra T foi repintada tantas vezes que ficou em relevo.',
    slips:{'Caderno verde':{owner:'Matias'}},goals:{'Encontrar Rafael':{progress:'Travessia marcada para depois de amanhã'}},bonds:{Matias:{affinity:53,trust:47}},fact:'Matias aceitou atravessar até a ilha, com lua, depois de amanhã.'},
  {at:'Mercado do porto',time:'Manhã',present:['Davi','Rosa','Benta'],user:'Volto à banca de Rosa para comprar pilhas para a lanterna.',
    prose:'"Pilhas? Você é parente dele." Ela não pergunta, afirma. Vende quatro pilhas pelo preço de duas e, de troco, uma notícia: na última noite, Rafael não estava sozinho. Ia com ele uma mulher de capa amarela. Benta finge escolher cebolas. A lanterna acende de primeira, agora. Rosa guarda as moedas dentro de um sapato de criança, e não diz de quem foi.',
    things:{'Pilhas':{owner:'Davi',quantity:'4',condition:'Novas'},'Lanterna de bolso':{condition:'Funcionando'}},mends:['Caderno verde'],goals:{'Encontrar Rafael':{progress:'Foi visto com uma mulher de capa amarela'}},bonds:{Rosa:{affinity:56,trust:52}},fact:'Na última noite Rafael ia com uma mulher de capa amarela.'},
  {at:'Pensão das Marés, sala de jantar',time:'Noite',present:['Davi','Lúcia','Benta','Matias'],user:'Observo a mesa quando digo "capa amarela".',
    prose:'Lúcia derruba o sal. Matias joga uma pitada por cima do ombro, por ela. Ninguém conhece nenhuma capa amarela, ninguém nunca viu uma. Mais tarde, no corredor, há um armário trancado que ontem não estava trancado. Matias não come peixe. Diz que seria como almoçar com os colegas e depois almoçar os colegas.',
    goals:{'Descobrir a mulher de capa amarela':{state:'Ativa',objective:'Abrir o armário do corredor',progress:'Lúcia ficou nervosa'}},bonds:{'Lúcia':{affinity:58,trust:52}},drops:['Válvulas'],fact:'O armário do corredor foi trancado depois da pergunta sobre a capa amarela.'},
  {at:'Pensão das Marés, corredor',time:'Madrugada',present:['Davi','Lúcia'],user:'Espero no escuro ao lado do armário.',
    prose:'Ela vem descalça, às três. Quando você acende a lanterna, ela não grita; senta no chão, e parece aliviada. A capa amarela está no armário. "Era eu. Levei seu irmão até o cais, só isso. Ele me pediu para não contar nem a você." Ela tranca o armário de novo. Lúcia aprendeu a andar sem barulho num convento, de onde fugiu por uma janela de despensa.',
    things:{'Capa amarela':{owner:'Lúcia',condition:'Manchada de óleo'}},goals:{'Descobrir a mulher de capa amarela':{state:'Concluída',progress:'Era Lúcia'},'Encontrar Rafael':{progress:'Lúcia o levou até o cais'}},bonds:{'Lúcia':{affinity:64,trust:66,bond:'Cúmplice'}},fact:'A mulher de capa amarela era Lúcia, que levou Rafael até o cais.'},
  {at:'Cais velho',time:'Noite',present:['Davi','Matias','Lúcia'],user:'Embarco com Matias assim que a lua aparece.',
    prose:'Lúcia aparece no cais na última hora, com a capa amarela no braço. "Vai molhar." Ela põe a capa nos seus ombros e diz que é sua, que nela só dá azar. Matias já soltou a corda. O mar está liso como uma mesa. A lua, vista dali, tem uma mancha que os pescadores chamam de o Padeiro, e ninguém sabe por quê.',
    things:{'Capa amarela':{owner:'Davi'}},goals:{'Encontrar Rafael':{progress:'A caminho da ilha'}},bonds:{Matias:{affinity:57,trust:53},'Lúcia':{affinity:67,trust:69}},fact:'Davi e Matias saíram de barco para a ilha numa noite de lua.'},
  {at:'Ilha do farol, praia',time:'Madrugada',present:['Davi','Matias'],user:'Desço na praia e procuro a cruz do desenho.',
    prose:'Você acha a cruz: é de verdade, de ferro, chumbada na pedra, com uma corda nova amarrada. Matias não sai do barco. "Uma hora," ele diz. "Depois a pedra some." Na corda há um nó que só o seu irmão fazia, aprendido num livro que vocês dividiam. A areia da praia é preta, e guarda o calor do dia até bem depois da meia-noite.',
    goals:{'Encontrar Rafael':{objective:'Subir até o farol',progress:'Corda com o nó de Rafael'}},bonds:{Matias:{affinity:58,trust:55}},drops:['Rádio de válvulas','Pilhas'],fact:'Na cruz de ferro há uma corda nova com um nó de Rafael.'},
  {at:'Ilha do farol, torre',time:'Madrugada',present:['Davi','Inácio'],user:'Bato na porta do farol.',
    prose:'O homem que abre tem o nariz de Benta. "Você demorou," diz Inácio, e olha para a capa. Rafael esteve ali, sim, três semanas, ouvindo os números. Depois foi embora numa lancha que não tinha nome. Ele mandou guardar uma coisa. Inácio só lhe entrega quando você disser o nome da mãe de vocês. No farol são cento e doze degraus, e ele cumprimenta cada um dos que rangem.',
    goals:{'Encontrar Rafael':{progress:'Partiu numa lancha sem nome'}},bonds:{'Inácio':{affinity:48,trust:42,bond:'Desconhecido'}},fact:'Rafael ficou três semanas no farol e partiu numa lancha sem nome.'},
  {at:'Ilha do farol, torre',time:'Amanhecer',present:['Davi','Inácio'],user:'Digo o nome da nossa mãe.',
    prose:'"Helena." Ele assente, desaparece atrás da escada e volta com uma bússola de bolso. O vidro está trincado. Inácio a põe na sua mão e fecha os seus dedos em volta dela. A agulha não aponta para o norte; aponta, teimosa, para o continente. Ele toma café com sal, porque o açúcar atrai uma formiga que, segundo ele, sabe ler.',
    things:{'Bússola de bolso':{owner:'Davi',condition:'Vidro trincado'}},goals:{'Encontrar Rafael':{objective:'Seguir a bússola',progress:'Bússola recebida'}},bonds:{'Inácio':{affinity:55,trust:54}},drops:['Chave do sótão'],fact:'A bússola de Rafael não aponta para o norte, e sim para o continente.'},
  {at:'Ilha do farol, praia',time:'Manhã',present:['Davi','Inácio','Matias'],user:'Pergunto a Inácio se ele quer mandar um recado para a irmã.',
    prose:'Ele pensa tanto que Matias começa a empurrar o barco. "Diga que o lá ainda está afinado." E dá um passo atrás, para a água não lhe molhar os sapatos. Na volta quem rema é você, como combinado. Matias dorme sentado, de olhos abertos. Inácio pinta o farol todo ano, metade num ano e metade no outro, e por isso ele nunca está de uma cor só.',
    goals:{'Dar o recado a Benta':{state:'Ativa',objective:'Dizer que o lá ainda está afinado',progress:'Recado recebido'}},bonds:{'Inácio':{affinity:60,trust:58},Matias:{affinity:61,trust:59,bond:'Aliado'}},fact:'Inácio manda dizer a Benta que o lá ainda está afinado.'},
  {at:'Pensão das Marés, cozinha',time:'Tarde',present:['Davi','Benta','Lúcia'],user:'Dou o recado a Benta.',
    prose:'Benta vira de costas e lava um prato que já estava limpo. "Velho idiota," ela diz ao prato. Depois pergunta se ele emagreceu. O recado está dado, e alguma coisa na casa fica mais leve. À noite ela vai pôr sete pratos na mesa em vez de seis, sem explicar. Benta conta os segundos entre o raio e o trovão em alemão, a única coisa que sabe nessa língua.',
    goals:{'Dar o recado a Benta':{state:'Concluída',progress:'Feito'}},bonds:{Benta:{affinity:71,trust:72,bond:'Amiga'}},fact:'Benta recebeu o recado do irmão.'},
  {at:'Pensão das Marés, entrada',time:'Noite',present:['Davi','Lúcia'],user:'Ligo o rádio na hora marcada no caderno e comparo os números.',
    prose:'Batem até a metade. Depois a voz muda, e o que ela lê não está em página nenhuma. Você anota. Lúcia, ao seu lado, escreve também, e a letra dela é igual à de quem fez a lista de compras colada na capa do caderno. Ela percebe que você percebeu. Rafael pagava o aluguel com desenhos de peixes que não existem, e ela guardou todos.',
    goals:{'Encontrar Rafael':{progress:'Os números mudaram'}},bonds:{'Lúcia':{affinity:68,trust:64}},fact:'Os números lidos no rádio já não são os do caderno.'},
  {at:'Rua do canal',time:'Manhã',present:['Davi','Rosa'],user:'Sigo a agulha da bússola pela cidade.',
    prose:'Ela leva você pela rua do canal até uma oficina fechada, e lá gira sem parar. Rosa está na porta, sem a banca, com uma chave de fenda atrás da orelha. "Eu sou a outra," diz. A oficina é dela. Ela pede a bússola para ver; você deixa que olhe, na sua mão mesmo, e não solta. A placa da oficina diz "Consertam-se horas", e já teve um erro de português que os clientes preferiam.',
    slips:{'Bússola de bolso':{owner:'Rosa'}},goals:{'Encontrar Rafael':{objective:'Descobrir o que há na oficina',progress:'A bússola levou à oficina'}},bonds:{Rosa:{affinity:58,trust:50}},fact:'A bússola leva à oficina da irmã gêmea de Rosa, na rua do canal.'},
  {at:'Oficina da rua do canal',time:'Tarde',present:['Davi','Rosa','Matias'],user:'Volto com Matias e peço para entrar.',
    prose:'Ela olha para Matias e abre. No fundo, entre relógios parados, há um transmissor ainda morno. A voz do rádio sai dali. "Ele me paga para ler," diz ela, "não para entender." Quem paga manda o dinheiro num envelope azul, toda sexta. Hoje é quinta. Dos quarenta relógios da parede um só anda, e anda para trás.',
    goals:{'Encontrar Rafael':{objective:'Esperar o envelope de sexta-feira',progress:'Transmissor encontrado'}},bonds:{Rosa:{affinity:60,trust:55},Matias:{affinity:64,trust:63}},drops:['Capa amarela'],fact:'Alguém paga a leitura dos números com um envelope azul, toda sexta.'},
  {at:'Oficina da rua do canal',time:'Noite',present:['Davi','Matias'],user:'Fico de vigia com Matias do outro lado da rua.',
    prose:'Chove. Matias divide com você um pão com banha e uma opinião sobre casamento. A lanterna escorrega da sua mão, cai no canal e afunda acesa; por um tempo se vê a luz descendo. Agora ela é dos peixes. Às quatro ninguém veio ainda. Matias foi casado por onze dias, com uma trapezista, e só tem elogios.',
    things:{'Lanterna de bolso':{condition:'Perdida'}},bonds:{Matias:{affinity:68,trust:67}},fact:'Davi e Matias vigiam a oficina na madrugada de sexta-feira.'},
  {at:'Oficina da rua do canal',time:'Manhã',present:['Davi','Matias','Rosa'],user:'Corro atrás de quem deixou o envelope.',
    prose:'É um menino de uns dez anos, e corre melhor do que você. Matias corta caminho pela ponte e o segura pela alça da mochila. O menino não sabe de nada; um homem barbudo lhe dá uma moeda por semana no cinema Ideal. Você pega o envelope azul e o guarda no paletó. O menino assobia com dois dentes a menos, e se orgulha do som.',
    things:{'Envelope azul':{owner:'Davi',condition:'Fechado'}},mends:['Bússola de bolso'],goals:{'Encontrar Rafael':{objective:'Ir ao cinema Ideal',progress:'O pagador é um homem barbudo'}},bonds:{Matias:{affinity:70,trust:70}},fact:'Um homem barbudo no cinema Ideal manda o menino com o envelope.'},
  {at:'Pensão das Marés, sala de jantar',time:'Tarde',present:['Davi','Lúcia','Benta'],user:'Abro o envelope diante das duas.',
    prose:'Há dinheiro e um bilhete: "Mais devagar nos setes." Os setes têm um traço no meio. Você precisa sentar. É a letra dele; o homem que paga é o seu irmão. Benta serve cachaça às três da tarde. Lúcia lê o bilhete duas vezes e devolve. O dinheiro está em notas pequenas, todas dobradas em forma de barco.',
    things:{'Envelope azul':{condition:'Aberto'}},goals:{'Encontrar Rafael':{progress:'Rafael está vivo e na cidade'}},bonds:{'Lúcia':{affinity:71,trust:70},Benta:{affinity:73,trust:75}},fact:'O bilhete do envelope foi escrito por Rafael.'},
  {at:'Cinema Ideal',time:'Noite',present:['Davi','Lúcia'],user:'Vou ao cinema com Lúcia e me sento na última fila.',
    prose:'Passa um filme sobre um naufrágio, e o piano está meio tom abaixo. Na sétima fileira há um homem de barba com o chapéu no colo. Lúcia aperta o seu braço: é a nuca dele. Quando a luz acende, a cadeira está vazia, e no assento há um bilhete de trem para amanhã. Você fica com ele. O lanterninha do cinema é mudo e cobra silêncio com muito rigor.',
    things:{'Bilhete de trem':{owner:'Davi',condition:'Válido para amanhã'}},goals:{'Encontrar Rafael':{objective:'Pegar o trem de amanhã',progress:'Visto no cinema Ideal'}},bonds:{'Lúcia':{affinity:74,trust:75}},drops:['Bússola de bolso'],fact:'Na cadeira do homem barbudo ficou um bilhete de trem para amanhã.'},
  {at:'Pensão das Marés, entrada',time:'Madrugada',present:['Davi','Lúcia'],user:'Arrumo a mala e deixo o caderno com Lúcia.',
    prose:'Você põe o caderno verde nas mãos dela. "Guarde para mim. Se eu não voltar até domingo, queime." Lúcia o recebe e promete, e a promessa dela você já sabe quanto vale. Ela embrulha um pedaço de pão de quinta-feira. O degrau que canta, ela diz, foi o marido quem estragou de propósito, para saber quando ela saía.',
    things:{'Caderno verde':{owner:'Lúcia'}},bonds:{'Lúcia':{affinity:78,trust:81,bond:'Amiga próxima'}},fact:'Lúcia deve queimar o caderno se Davi não voltar até domingo.'},
  {at:'Estação ferroviária',time:'Manhã',present:['Davi','Matias','Benta'],user:'Procuro meu irmão na plataforma.',
    prose:'Só há gente comum e pombos. Benta veio com um xale de festa e não diz por quê. Matias carrega a sua mala e reclama do peso. O trem chega sem apitar. Da janela do último vagão, um homem barbudo levanta a mão com dois dedos dobrados, como vocês faziam em criança. O relógio da estação foi presente de um rei que nunca desceu do trem.',
    goals:{'Encontrar Rafael':{progress:'Está no último vagão'}},bonds:{Matias:{affinity:72,trust:73},Benta:{affinity:75,trust:78}},fact:'Rafael acenou do último vagão do trem.'},
  {at:'Trem, último vagão',time:'Manhã',present:['Davi','Rafael'],user:'Entro no vagão e me sento na frente dele.',
    prose:'"Você está mais gordo," diz Rafael, e chora. Os números eram para um navio: marés, horas, o lugar das pedras. Gente que precisava chegar sem ser vista chegou. Agora desconfiam dele, e ele não pode voltar à ilha. Você achou o seu irmão. Resta saber o que fazer com ele. Rafael ainda dobra o canto de tudo o que é de papel, até do jornal dos outros.',
    goals:{'Encontrar Rafael':{state:'Concluída',progress:'Encontrado no trem'},'Tirar Rafael do país':{state:'Ativa',objective:'Achar um barco que o leve',progress:'Desconfiam dele'}},bonds:{Rafael:{affinity:85,trust:70,bond:'Irmão'}},fact:'Os números guiavam barcos de gente que fugia.'},
  {at:'Trem, último vagão',time:'Tarde',present:['Davi','Rafael'],user:'Conto a ele tudo o que aconteceu na pensão.',
    prose:'Ele ri do rádio, do sal, do degrau. Quando você fala de Lúcia, ele para de rir e pergunta se ela está bem. Você diz que ela mentiu por ele muito direito. Um barco, ele repete. Só conhece um homem que faria isso sem perguntar, e que rema de costas para a ilha. Vocês descem na próxima estação. Rafael deixou a barba crescer por causa de uma aposta com o barbeiro, e está ganhando.',
    goals:{'Tirar Rafael do país':{objective:'Pedir a Matias',progress:'Descem na próxima estação'}},bonds:{Rafael:{affinity:87,trust:76}},fact:'Rafael quer pedir a Matias que o leve de barco.'}]}
export const trackerStories:readonly TrackerStory[]=[{...salt,texture:[...salt.texture,...saltBackground,...moreSalt]},{...tide,texture:[...tide.texture,...tideBackground,...moreTide]}]

/** What is true after each reply. */
export function truths({rows}:TrackerStory):Truth[]{
  const now:Truth={things:new Map(),goals:new Map(),bonds:new Map(),since:new Map()}
  return rows.map((row,index)=>{
    const put=<T extends object>(map:Map<string,T>,kind:string,changes:Record<string,object>|undefined,first:T)=>{
      for(const [name,change] of Object.entries(changes??{})){
        const old=map.get(name),next={...old??first,...change} as T
        for(const field of Object.keys(next))if(!old||old[field as keyof T]!==next[field as keyof T])now.since.set([kind,name,field].join('\n'),index)
        map.set(name,next)
      }
    }
    put(now.things,'item',row.things,{owner:'Unknown',quantity:'1',condition:'Good'})
    put(now.goals,'quest',row.goals,{state:'Active',objective:'Unknown',progress:'Unknown'})
    put(now.bonds,'pair',row.bonds,{affinity:50,trust:50,bond:'Unknown'})
    return {things:new Map(now.things),goals:new Map(now.goals),bonds:new Map(now.bonds),since:new Map(now.since)}
  })
}
const feelings={en:[['Watchful','There is more to this one than the boots.','See the day through','Water'],['Tired','It was easier when nobody asked questions.','Keep the hands busy','What lies ahead'],
  ['Amused','That will make a story one day.','Say nothing and enjoy it','That it shows'],['Uneasy','Something about this place is too quiet.','Stay near the others','Being the last to know'],
  ['Hopeful','We may really get there.','Do the next thing properly','Hoping too early']],
'pt-BR':[['Atenta','Este aí não veio só por causa do quarto.','Esperar que o outro fale primeiro','O que os vizinhos vão dizer'],['Cansaço','Era mais fácil quando ninguém perguntava nada.','Manter as mãos ocupadas','O que vem depois'],
  ['Divertimento','Isso ainda vai virar história.','Não dizer nada e aproveitar','Que dê para notar'],['Inquietação','Há silêncio demais nesta casa.','Ficar por perto','Ser o último a saber'],
  ['Esperança','Talvez dê certo, afinal.','Fazer bem a próxima coisa','Ter esperança cedo demais']]} as const
const weather={en:['Dry wind','Still air','Heat haze','High cloud'],'pt-BR':['Garoa','Vento sul','Neblina','Céu baixo']} as const
/** Lines about somebody who has been away this long are left out of the lists, and quests nobody touched for longer. */
const away=2,untouched=6
/** Each reply as a model could write it: a text somewhat shorter than real ones, without a paragraph twice in a whole story, and the trackers with their slips and gaps. */
export function writtenReplies(story:TrackerStory){
  const {rows,player,texture,language}=story,all=truths(story),wrong=new Map<string,Thing>(),dropped=new Set<string>(),pt=language==='pt-BR'
  return rows.map((row,index)=>{
    for(const name of row.mends??[])wrong.delete(name)
    for(const [name,slip] of Object.entries(row.slips??{}))wrong.set(name,slip)
    for(const name of Object.keys(row.things??{})){dropped.delete(name)}
    for(const name of row.lists??[])dropped.delete(name)
    for(const name of row.drops??[])dropped.add(name)
    const truth=all[index]!,gone=(name:string)=>!rows.slice(Math.max(0,index-away),index+1).some(past=>past.present.includes(name))
    const others=row.present.filter(name=>name!==player)
    const world=(tag:string)=>ompBlock(tag,[['Date',pt?'Desconhecida':'Unknown'],['Time',row.time],['Location',row.at],['Weather',weather[language][index%4]!],['Atmosphere',feelings[language][index%5]![0]],['Present',row.present.join('; ')]])
    const minds=others.map((name,at)=>{const [emotion,thought,intention,concern]=feelings[language][(index+at*2)%5]!;return ompBlock('obs_mind',[['Name',name],['Emotion',emotion],['Thought',thought],['Intention',intention],['Concern',concern]])})
    const pairs=[...truth.bonds].filter(([name])=>row.present.includes(name)).map(([name,now])=>{
      const before=all[index-1]?.bonds.get(name),signed=(value:number)=>value>0?'+'+value:String(value)
      const change=(field:'affinity'|'trust')=>before?signed(now[field]-before[field]):'0',same=before&&change('affinity')==='0'&&change('trust')==='0'
      return ompBlock('obs_relation',[['From',name],['To',player],['Affinity',String(now.affinity)],['Trust',String(now.trust)],['AffinityChange',change('affinity')],['TrustChange',change('trust')],['Bond',now.bond],
        ['Dynamic',pt?'Medem as palavras um com o outro.':'They measure their words with each other.'],['Reason',same||!before?(pt?'Sem mudança':'Unchanged'):row.fact!]])
    })
    const things=[...truth.things].filter(([name,{owner}])=>!dropped.has(name)&&!gone(wrong.get(name)?.owner??owner)).map(([name,now])=>{
      const said={...now,...wrong.get(name)}
      return ompBlock('obs_inventory',[['Owner',said.owner],['Item',name],['Quantity',said.quantity],['Condition',said.condition],['Notes',pt?'Nenhuma':'None']])
    })
    const goals=[...truth.goals].filter(([name])=>index-Math.max(...['state','objective','progress'].map(field=>truth.since.get(['quest',name,field].join('\n'))!))<=untouched)
      .map(([name,{state,objective,progress}])=>ompBlock('obs_quest',[['Title',name],['State',state],['Objective',objective],['Progress',progress],['Reward',pt?'Nenhuma':'None']]))
    const memory=ompBlock('obs_memory',[['Fact',row.fact!],['Source',pt?'Esta resposta':'This reply'],['Relevance',pt?'Pode pesar mais adiante.':'May matter later on.']])
    const more=Array.from({length:7},(_,at)=>texture[(index*7+at)%texture.length]!)
    const none=(tag:string)=>[ompBlock(tag,[['State','None']])]
    const nexus=['<obs_nexus>',...(minds.length?['<obs_internal>',...minds,'</obs_internal>']:none('obs_internal')),...(pairs.length?pairs:none('obs_relation')),
      ...(things.length?things:none('obs_inventory')),...(goals.length?goals:none('obs_quest')),memory,'</obs_nexus>'].join('\n')
    return [world('obs_world'),...more.slice(0,3),row.prose,...more.slice(3),nexus].join('\n\n')
  })
}
