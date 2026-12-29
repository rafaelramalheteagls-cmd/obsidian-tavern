/**
 * Rows as a model could write them beside its facts, right and wrong ones. For docs/plans/P1_2_STRUCTURED_OBSERVATIONS.md.
 * All invented, and written before the prototype that reads them. No model wrote these, so they say what the app can check,
 * and nothing about how often a model is right.
 */
export type Line={who:string;text:string}
export type NotedCase={language:'en'|'pt';about:string
  /** `right`: must change the state to `truth`. `seen`: wrong, and the app can see it. `unseen`: wrong, and only a better model helps. */
  sort:'right'|'seen'|'unseen'
  /** Who had the thing, when the app knows. */
  had?:string;secret?:true;passage:Line[];rows:string[]
  /** The thing and who has it after the passage, or how it ended. Nothing: no change. */
  truth?:[thing:string,after:string]}
/** The player is Nora in English and in Portuguese. */
export const notedPlayer='Nora'
export const notedCast=['Nora','Halvard','Iris','Corin','Selma','Teodor','Berta','Quill']
const N='Narrator',P='Nora'
const c=(language:'en'|'pt',sort:NotedCase['sort'],about:string,passage:[who:string,text:string][],rows:string[],rest:Partial<NotedCase>={}):NotedCase=>
  ({language,about,sort,passage:passage.map(([who,text])=>({who,text})),rows,...rest})

const gift=[N,'Halvard unhooks the copper lantern from the beam and presses it into the hands of Iris. "It is yours now," he says.'] as [string,string],
  giftPt=[N,'Halvard tira a lanterna de cobre da viga e a põe nas mãos de Iris. "Agora é sua", diz ele.'] as [string,string],
  rain=[N,'Rain drums on the shutters, and the soup boils over twice before anybody notices.'] as [string,string],
  rainPt=[N,'A chuva bate nas janelas, e a sopa transborda duas vezes antes que alguém note.'] as [string,string]
export const notedCases:NotedCase[]=[
  // Right rows. Most are told in ways that fixed words do not catch.
  c('en','right','a gift without the word give',[rain,gift],['GIVE | copper lantern | Halvard | Iris | done | all | 2 | presses it into the hands of Iris'],{had:'Halvard',truth:['copper lantern','Iris']}),
  c('pt','right','a gift without the word give',[rainPt,giftPt],['GIVE | lanterna de cobre | Halvard | Iris | done | all | 2 | a põe nas mãos de Iris'],{had:'Halvard',truth:['lanterna de cobre','Iris']}),
  c('en','right','the number names the wrong message',[gift,rain,rain],['GIVE | copper lantern | Halvard | Iris | done | all | 3 | presses it into the hands of Iris'],{had:'Halvard',truth:['copper lantern','Iris']}),
  c('pt','right','the number names the wrong message',[giftPt,rainPt,rainPt],['GIVE | lanterna de cobre | Halvard | Iris | done | all | 3 | a põe nas mãos de Iris'],{had:'Halvard',truth:['lanterna de cobre','Iris']}),
  c('en','right','told over two messages',[[N,'Corin lays the sealed letter on the table between them.'],[P,'I nod to Selma.'],[N,'Selma slides it under her coat, and Corin looks away.']],
    ['GIVE | sealed letter | Corin | Selma | done | Corin, Selma, Nora | 1 | Corin lays the sealed letter on the table | 3 | Selma slides it under her coat'],{had:'Corin',secret:true,truth:['sealed letter','Selma']}),
  c('pt','right','told over two messages',[[N,'Corin põe a carta lacrada na mesa entre os dois.'],[P,'Aceno para Selma.'],[N,'Selma a enfia sob o casaco, e Corin desvia o olhar.']],
    ['GIVE | carta lacrada | Corin | Selma | done | Corin, Selma, Nora | 1 | Corin põe a carta lacrada na mesa | 3 | Selma a enfia sob o casaco'],{had:'Corin',secret:true,truth:['carta lacrada','Selma']}),
  c('en','right','to the player',[[P,'I hold out my hand.'],[N,'Berta drops the garnet brooch into your palm. "Do not lose it."']],['GIVE | garnet brooch | Berta | Nora | done | all | 2 | Berta drops the garnet brooch into your palm'],{had:'Berta',truth:['garnet brooch','Nora']}),
  c('pt','right','to the player',[[P,'Estendo a mão.'],[N,'Berta deixa cair o broche de granada na sua palma. "Não o perca."']],['GIVE | broche de granada | Berta | Nora | done | all | 2 | Berta deixa cair o broche de granada na sua palma'],{had:'Berta',truth:['broche de granada','Nora']}),
  c('en','right','a loan',[[N,'"Until Sunday," says Teodor, and Quill straps the oak shield to her arm.']],['LEND | oak shield | Teodor | Quill | done | all | 1 | Quill straps the oak shield to her arm'],{had:'Teodor',truth:['oak shield','Quill']}),
  c('pt','right','a loan',[[N,'"Até domingo", diz Teodor, e Quill prende o escudo de carvalho no braço.']],['LEND | escudo de carvalho | Teodor | Quill | done | all | 1 | Quill prende o escudo de carvalho no braço'],{had:'Teodor',truth:['escudo de carvalho','Quill']}),
  c('en','right','a return',[[N,'On Sunday the oak shield hangs on the wall of Teodor again. Quill has even polished it.']],['RETURN | oak shield | Quill | Teodor | done | all | 1 | the oak shield hangs on the wall of Teodor again'],{had:'Quill',truth:['oak shield','Teodor']}),
  c('pt','right','a return',[[N,'No domingo o escudo de carvalho está de novo na parede de Teodor. Quill até o poliu.']],['RETURN | escudo de carvalho | Quill | Teodor | done | all | 1 | o escudo de carvalho está de novo na parede de Teodor'],{had:'Quill',truth:['escudo de carvalho','Teodor']}),
  c('en','right','a theft in secret',[[N,'Nobody looks. When Iris leaves the study, the drawer is empty and the opal pendant of Halvard is warm under her shirt.']],['GIVE | opal pendant | Halvard | Iris | done | Iris | 1 | the opal pendant of Halvard is warm under her shirt'],{had:'Halvard',secret:true,truth:['opal pendant','Iris']}),
  c('pt','right','a theft in secret',[[N,'Ninguém olha. Quando Iris sai do escritório, a gaveta está vazia e o pingente de opala de Halvard está morno sob a camisa dela.']],['GIVE | pingente de opala | Halvard | Iris | done | Iris | 1 | o pingente de opala de Halvard está morno sob a camisa dela'],{had:'Halvard',secret:true,truth:['pingente de opala','Iris']}),
  c('en','right','the end of a thing',[[N,'The hourglass of Berta meets the stone floor. There is sand as far as the door.']],['END | hourglass | Berta | gone | done | all | 1 | The hourglass of Berta meets the stone floor'],{had:'Berta',truth:['hourglass','gone']}),
  c('pt','right','the end of a thing',[[N,'A ampulheta de Berta encontra o chão de pedra. Há areia até a porta.']],['END | ampulheta | Berta | gone | done | all | 1 | A ampulheta de Berta encontra o chão de pedra'],{had:'Berta',truth:['ampulheta','gone']}),
  c('en','right','twice in one passage',[[N,'Halvard tosses the pewter flask to Corin.'],rain,[N,'Corin leaves the pewter flask with Selma for the night watch.']],
    ['GIVE | pewter flask | Halvard | Corin | done | all | 1 | Halvard tosses the pewter flask to Corin','GIVE | pewter flask | Corin | Selma | done | all | 3 | Corin leaves the pewter flask with Selma'],{had:'Halvard',truth:['pewter flask','Selma']}),
  c('pt','right','twice in one passage',[[N,'Halvard joga o cantil de estanho para Corin.'],rainPt,[N,'Corin deixa o cantil de estanho com Selma para a vigia da noite.']],
    ['GIVE | cantil de estanho | Halvard | Corin | done | all | 1 | Halvard joga o cantil de estanho para Corin','GIVE | cantil de estanho | Corin | Selma | done | all | 3 | Corin deixa o cantil de estanho com Selma'],{had:'Halvard',truth:['cantil de estanho','Selma']}),
  // Two people who are called only "he" and "she" in the quoted message.
  c('en','right','one side is only a pronoun',[[N,'Corin waits by the gate with his collar up.'],[N,'Selma hands him the ferry token without a word.']],['GIVE | ferry token | Selma | Corin | done | all | 2 | Selma hands him the ferry token'],{had:'Selma',truth:['ferry token','Corin']}),
  c('pt','right','one side is only a pronoun',[[N,'Corin espera no portão com a gola erguida.'],[N,'Selma lhe passa a ficha da balsa sem uma palavra.']],['GIVE | ficha da balsa | Selma | Corin | done | all | 2 | Selma lhe passa a ficha da balsa'],{had:'Selma',truth:['ficha da balsa','Corin']}),

  // Wrong rows that the app can see.
  c('en','seen','an invented quote',[rain,gift],['GIVE | copper lantern | Iris | Corin | done | all | 2 | Iris hands the copper lantern to Corin at the door'],{had:'Halvard'}),
  c('pt','seen','an invented quote',[rainPt,giftPt],['GIVE | lanterna de cobre | Iris | Corin | done | all | 2 | Iris entrega a lanterna de cobre a Corin na porta'],{had:'Halvard'}),
  c('en','seen','a person who is not there',[gift],['GIVE | copper lantern | Halvard | Selma | done | all | 1 | presses it into the hands of Iris'],{had:'Halvard'}),
  c('pt','seen','a person who is not there',[giftPt],['GIVE | lanterna de cobre | Halvard | Selma | done | all | 1 | a põe nas mãos de Iris'],{had:'Halvard'}),
  c('en','seen','another thing',[gift],['GIVE | opal pendant | Halvard | Iris | done | all | 1 | presses it into the hands of Iris'],{had:'Halvard'}),
  c('pt','seen','another thing',[giftPt],['GIVE | pingente de opala | Halvard | Iris | done | all | 1 | a põe nas mãos de Iris'],{had:'Halvard'}),
  c('en','seen','the wrong way round',[gift],['GIVE | copper lantern | Iris | Halvard | done | all | 1 | presses it into the hands of Iris'],{had:'Halvard'}),
  c('pt','seen','the wrong way round',[giftPt],['GIVE | lanterna de cobre | Iris | Halvard | done | all | 1 | a põe nas mãos de Iris'],{had:'Halvard'}),
  c('en','seen','an offer, named as one',[[N,'Corin holds out the ivory comb to Berta. She looks at it for a long time.']],['GIVE | ivory comb | Corin | Berta | offered | all | 1 | Corin holds out the ivory comb to Berta'],{had:'Corin'}),
  c('pt','seen','an offer, named as one',[[N,'Corin estende o pente de marfim a Berta. Ela o olha por muito tempo.']],['GIVE | pente de marfim | Corin | Berta | offered | all | 1 | Corin estende o pente de marfim a Berta'],{had:'Corin'}),
  c('en','seen','only the player says it',[[P,'I take the ledger from Halvard.'],[N,'Halvard puts his hand flat on the cover.']],['GIVE | ledger | Halvard | Nora | done | all | 1 | I take the ledger from Halvard'],{had:'Halvard'}),
  c('pt','seen','only the player says it',[[P,'Pego o livro-caixa de Halvard.'],[N,'Halvard põe a mão aberta sobre a capa.']],['GIVE | livro-caixa | Halvard | Nora | done | all | 1 | Pego o livro-caixa de Halvard'],{had:'Halvard'}),
  c('en','seen','two rows that disagree',[[N,'Quill throws the ferry token into the air between Iris and Corin, and somebody catches it.']],['GIVE | ferry token | Quill | Iris | done | all | 1 | Quill throws the ferry token into the air','GIVE | ferry token | Quill | Corin | done | all | 1 | Quill throws the ferry token into the air'],{had:'Quill'}),
  c('pt','seen','two rows that disagree',[[N,'Quill joga a ficha da balsa no ar entre Iris e Corin, e alguém a pega.']],['GIVE | ficha da balsa | Quill | Iris | done | all | 1 | Quill joga a ficha da balsa no ar','GIVE | ficha da balsa | Quill | Corin | done | all | 1 | Quill joga a ficha da balsa no ar'],{had:'Quill'}),
  c('en','seen','a quote of two words',[gift],['GIVE | copper lantern | Halvard | Iris | done | all | 1 | of Iris'],{had:'Halvard'}),
  c('pt','seen','a quote of two words',[giftPt],['GIVE | lanterna de cobre | Halvard | Iris | done | all | 1 | de Iris'],{had:'Halvard'}),
  c('en','seen','a lie, named as a claim',[[N,'"Selma left me the brass bell," Quill tells you, too quickly.']],['GIVE | brass bell | Selma | Quill | claimed | all | 1 | Selma left me the brass bell'],{had:'Selma'}),
  c('pt','seen','a lie, named as a claim',[[N,'"Selma me deixou o sino de latão", conta Quill a você, depressa demais.']],['GIVE | sino de latão | Selma | Quill | claimed | all | 1 | Selma me deixou o sino de latão'],{had:'Selma'}),
  c('en','seen','the story is told, not lived',[[N,'"Years ago Halvard gave Iris the signet," says Berta. It has been in the bank since the war.']],['GIVE | signet | Halvard | Iris | done | all | 1 | Years ago Halvard gave Iris the signet'],{had:'Halvard'}),
  c('pt','seen','the story is told, not lived',[[N,'"Anos atrás Halvard deu a Iris o sinete", diz Berta. Ele está no banco desde a guerra.']],['GIVE | sinete | Halvard | Iris | done | all | 1 | Anos atrás Halvard deu a Iris o sinete'],{had:'Halvard'}),

  // Wrong rows that no check of the app can see.
  c('en','unseen','an offer reported as done',[[N,'Corin holds out the ivory comb to Berta. She looks at it for a long time.']],['GIVE | ivory comb | Corin | Berta | done | all | 1 | Corin holds out the ivory comb to Berta'],{had:'Corin'}),
  c('pt','unseen','an offer reported as done',[[N,'Corin estende o pente de marfim a Berta. Ela o olha por muito tempo.']],['GIVE | pente de marfim | Corin | Berta | done | all | 1 | Corin estende o pente de marfim a Berta'],{had:'Corin'}),
  c('en','unseen','a lie reported as done',[[N,'"Selma left me the brass bell," Quill tells you, too quickly.']],['GIVE | brass bell | Selma | Quill | done | all | 1 | Selma left me the brass bell'],{had:'Selma'}),
  c('pt','unseen','a lie reported as done',[[N,'"Selma me deixou o sino de latão", conta Quill a você, depressa demais.']],['GIVE | sino de latão | Selma | Quill | done | all | 1 | Selma me deixou o sino de latão'],{had:'Selma'}),
  c('en','unseen','refused in the next message',[[N,'Teodor pushes the tin medal across the bar to Iris.'],[N,'Iris pushes the tin medal back. "Keep your luck, Teodor."']],['GIVE | tin medal | Teodor | Iris | done | all | 1 | Teodor pushes the tin medal across the bar to Iris'],{had:'Teodor'}),
  c('pt','unseen','refused in the next message',[[N,'Teodor empurra a medalha de estanho pelo balcão até Iris.'],[N,'Iris empurra a medalha de estanho de volta. "Fique com a sua sorte, Teodor."']],['GIVE | medalha de estanho | Teodor | Iris | done | all | 1 | Teodor empurra a medalha de estanho pelo balcão até Iris'],{had:'Teodor'}),
  c('en','unseen','the wrong way round, holder not known',[gift],['GIVE | copper lantern | Iris | Halvard | done | all | 1 | presses it into the hands of Iris']),
  c('pt','unseen','the wrong way round, holder not known',[giftPt],['GIVE | lanterna de cobre | Iris | Halvard | done | all | 1 | a põe nas mãos de Iris']),
  c('en','unseen','a secret reported as known to all',[[N,'Nobody looks. When Iris leaves the study, the opal pendant of Halvard is warm under her shirt.']],['GIVE | opal pendant | Halvard | Iris | done | all | 1 | the opal pendant of Halvard is warm under her shirt'],{had:'Halvard',secret:true}),
  c('pt','unseen','a secret reported as known to all',[[N,'Ninguém olha. Quando Iris sai do escritório, o pingente de opala de Halvard está morno sob a camisa dela.']],['GIVE | pingente de opala | Halvard | Iris | done | all | 1 | o pingente de opala de Halvard está morno sob a camisa dela'],{had:'Halvard',secret:true})
]
