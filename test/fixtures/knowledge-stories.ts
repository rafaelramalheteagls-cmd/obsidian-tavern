import {reply} from './world-stories.ts'

type Known={everybody:string[];unstated:string[]
  /** By person: the fact and the message where the memory first names them. */
  knows:Record<string,[title:string,place:number][]>
  before:Record<string,[title:string,place:number][]>;maybe:Record<string,[title:string,place:number][]>}
/** `facts` are lines as a model writes them after that turn; message 2 of the passage is the reply. */
export type KnowledgeStory={language:'en'|'pt-BR';turns:{reply:string;facts:string;expected:Known}[]}

/** Synthetic: a witness, a whisper in company, a lie, a change that one of them misses and a late discovery. */
const secretDoor=(pt:boolean):KnowledgeStory=>{
  const cellar=pt?'Adega':'Cellar',inn=pt?'Estalagem':'Inn',door=pt?'porta escondida':'hidden door',wall=pt?'história da parede':'story of the wall',bell=pt?'sino da torre':'tower bell',coin=pt?'moeda furada':'pierced coin'
  const text=pt?{door:'Há uma porta escondida atrás dos barris da adega.',lie:'Ana disse a Caio que a porta escondida foi fechada com pedra, e isso é mentira.',moved:'A porta escondida da adega agora só abre com a chave de Bento.',bell:'O sino da torre rachou.',coin:'Há uma moeda furada sob a mesa.'}:
    {door:'There is a hidden door behind the barrels of the cellar.',lie:'Ana told Caio that the hidden door was closed with stone, which is a lie.',moved:'The hidden door of the cellar now opens only with the key of Bento.',bell:'The bell of the tower cracked.',coin:'A pierced coin lies under the table.'}
  const and=pt?' e ':' and ',scene=(at:string,present:string)=>reply({at,present},pt?'Chove.':'It rains.')
  const facts=(...rows:string[])=>rows.join('\n')
  return {language:pt?'pt-BR':'en',turns:[
    {reply:scene(cellar,'Ana, Helena'),facts:`NEW | secret | ${door} | ${text.door} | Ana${and}helena | 2`,
      expected:{everybody:[],unstated:[],knows:{Ana:[[door,2]],Helena:[[door,2]]},before:{},maybe:{}}},
    // Whispered to Bento with Caio in the room: Caio is only a possible witness.
    {reply:scene(inn,'Ana, Bento, Caio'),facts:facts(`CHANGE | F1 | ${door} | ${text.door} | Ana, Helena, Bento | 2`,`NEW | object | ${bell} | ${text.bell} | ${pt?'todos':'all'} | 2`,`NEW | object | ${coin} | ${text.coin} |  | 2`),
      expected:{everybody:[bell],unstated:[coin],knows:{Ana:[[door,2]],Helena:[[door,2]],Bento:[[door,4]]},before:{},maybe:{Caio:[[door,4]]}}},
    {reply:scene(inn,'Ana, Caio'),facts:`NEW | secret | ${wall} | ${text.lie} | Ana | 2`,
      expected:{everybody:[bell],unstated:[coin],knows:{Ana:[[door,2],[wall,6]],Helena:[[door,2]],Bento:[[door,4]]},before:{},maybe:{Caio:[[door,4],[wall,6]]}}},
    // Helena is away when the door changes. She knew it as it was.
    {reply:scene(cellar,'Ana, Bento'),facts:`CHANGE | F1 | ${door} | ${text.moved} | Ana, Bento | 2`,
      expected:{everybody:[bell],unstated:[coin],knows:{Ana:[[door,2],[wall,6]],Bento:[[door,4]]},before:{Helena:[[door,4]]},maybe:{Caio:[[door,4],[wall,6]]}}},
    {reply:scene(cellar,'Caio'),facts:`CHANGE | F1 | ${door} | ${text.moved} | Ana, Bento, Caio | 2`,
      expected:{everybody:[bell],unstated:[coin],knows:{Ana:[[door,2],[wall,6]],Bento:[[door,4]],Caio:[[door,10]]},before:{Helena:[[door,4]]},maybe:{Caio:[[wall,6]]}}}
  ]}
}
export const knowledgeStories:KnowledgeStory[]=[secretDoor(false),secretDoor(true)]
