import type {Translator} from './workspace.tsx'

// The server creates the built-in "unfiled" campaign with a fixed English title.
// Show it in the interface language until the owner renames it.
const unfiled='unfiled'
const unfiledTitle='Unfiled chronicles'

export function campaignTitle(id:string,title:string,t:Translator){
  return id===unfiled&&title===unfiledTitle?t('Chats without a campaign','Conversas sem campanha'):title
}
