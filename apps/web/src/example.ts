import type {CharacterEditor as EditorData,CharacterLibrary as LibraryData,SillyTavernChatReceipt,View} from '@tavern/contracts'
import {api} from './api.ts'
import {addStarter,starters} from './starters.ts'

// A short story written in advance, so a new owner can see versions and branches before connecting an AI.
// It is an ordinary chat with a starter character: it can be edited, continued with an AI or deleted.
type Turn=string|readonly string[]
type Story={title:string;turns:readonly Turn[];otherPath:string}

// Turns after Ilsa's greeting alternate between the reader and Ilsa. A list holds versions of one reply; the first is open.
// `otherPath` replaces her first reply in a branch of its own.
const story:{en:Story;pt:Story}={
  en:{title:'Example: the sealed crate',turns:[
    'I unroll the chart and point at a gap between two storm fronts. "There. It\'s narrow, but we can make it through."',
    '*Ilsa leans over the chart, then grins.* "Narrow. I\'ve parked in worse." *She spins the wheel and the Gilded Wren groans into the wind.* "Hold on to something that isn\'t me!"\n\n*Lightning cracks on both sides of the hull. Below deck, something heavy slides across the hold and knocks twice, from the inside.*',
    'I look at the hatch. "Captain, did the crate just knock?"',
    ['*The smile leaves her face.* "Crates don\'t knock." *She locks the wheel, draws her pistol and hands you the lantern.* "You open the hatch. I\'ll be right behind you, looking brave."',
      '*Ilsa doesn\'t turn around.* "Knock back." *She waits, listening to the thunder.* "Twice, slowly. If it answers three times, we are carrying a passenger, and I am charging extra."'],
  ],otherPath:'*Ilsa studies the gap, then shakes her head.* "Not with that thing in the hold. We go around." *She turns the ship toward the pale edge of the clouds.* "We\'ll be late, and the client will shout. I\'d rather be shouted at than struck by lightning."\n\n*For an hour there is only wind. Then a second airship slips out of the storm, no lights, on exactly the course you chose first.*'},
  pt:{title:'Exemplo: o caixote lacrado',turns:[
    'Desenrolo o mapa e aponto para uma brecha entre duas frentes de tempestade. "Ali. É estreito, mas dá para passar."',
    '*Ilsa se debruça sobre o mapa e abre um sorriso.* "Estreito. Já estacionei em lugar pior." *Ela gira o timão, e o Corruíra Dourada geme contra o vento.* "Segure em alguma coisa que não seja eu!"\n\n*Raios estalam dos dois lados do casco. Lá embaixo, algo pesado desliza pelo porão e bate duas vezes, pelo lado de dentro.*',
    'Olho para a escotilha. "Capitã, o caixote acabou de bater?"',
    ['*O sorriso some do rosto dela.* "Caixotes não batem." *Ela trava o timão, saca a pistola e entrega a lanterna a você.* "Você abre a escotilha. Eu vou logo atrás, fazendo cara de coragem."',
      '*Ilsa nem se vira.* "Bata de volta." *Ela espera, ouvindo os trovões.* "Duas vezes, devagar. Se responder com três, estamos levando um passageiro, e eu vou cobrar a mais."'],
  ],otherPath:'*Ilsa examina a brecha e balança a cabeça.* "Não com aquela coisa no porão. Vamos dar a volta." *Ela vira a nave para a borda clara das nuvens.* "Vamos chegar tarde, e o cliente vai gritar. Prefiro ouvir gritos a levar um raio."\n\n*Durante uma hora, só há vento. Então um segundo dirigível sai da tempestade, sem luzes, exatamente na rota que você escolheu primeiro.*'}
}

/** Adds the example story and its character, and returns the branch to open. */
export async function createExample(language:string){
  const {title,turns,otherPath}=language==='pt-BR'?story.pt:story.en
  const starter=starters[0]!
  const {characters}=await api<LibraryData>('characters')
  const id=await addStarter(starter,language,characters)
  const {revision}=await api<EditorData>('characters/'+id)
  const lines=[{is_user:false,mes:revision.fields.firstMessage},...turns.map((turn,index)=>typeof turn==='string'?
    {is_user:index%2===0,mes:turn}:{is_user:false,mes:turn[0],swipes:turn,swipe_id:0})]
  const {branch}=await api<SillyTavernChatReceipt>('sessions/import/sillytavern',{key:crypto.randomUUID(),title,
    text:lines.map(line=>JSON.stringify(line)).join('\n'),characterRevision:revision.id})
  const view=await api<View>('chats/'+branch)
  await api('action',{key:crypto.randomUUID(),guard:view.guard,op:'edit',target:view.history[2]!.id,text:otherPath})
  return branch
}
