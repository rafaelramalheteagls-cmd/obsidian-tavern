import type {LibraryRemoval,RemovalResult} from '@tavern/contracts'
import {api} from './api.ts'
import type {Translator} from './workspace.tsx'

/** Asks first, then deletes for good. Returns the message to show, or undefined when the owner backed out. */
export async function removeItems(kind:LibraryRemoval['kind'],items:readonly {id:string;name:string}[],t:Translator){
  const question=items.length===1?t('Delete','Excluir')+' “'+items[0]!.name+'”?':
    t('Delete the selected items?','Excluir os itens selecionados?')+' ('+items.length+')'
  if(!window.confirm(question+'\n\n'+t('This cannot be undone. Chats that already use it keep working.',
    'Não dá para desfazer. Conversas que já usam continuam funcionando.')))return undefined
  const {kept}=await api<RemovalResult>('library/remove',{kind,ids:items.map(item=>item.id)})
  return kept?t('Deleted. Existing chats keep the copy they use.','Excluído. As conversas existentes mantêm a cópia que usam.'):t('Deleted.','Excluído.')
}
