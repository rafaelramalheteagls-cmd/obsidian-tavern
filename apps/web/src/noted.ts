import type {Translator} from './workspace.tsx'

/** The message something was noted in. With `from` the memory did not say which one, so it names the first and the last it can be. */
export const notedIn=({place,from}:{place:number;from?:number},t:Translator)=>from===undefined?t('message','mensagem')+' '+place:
  t(`somewhere in messages ${from} to ${place}`,`entre as mensagens ${from} e ${place}`)
