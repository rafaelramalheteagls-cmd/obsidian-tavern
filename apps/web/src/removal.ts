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

/** Asks first, then deletes a chat with all its branches for good. False when the owner backed out. */
export async function removeChat(chat:{session:string;title:string;branches:number},t:Translator){
  if(!window.confirm(t('Delete the chat','Excluir a conversa')+' “'+chat.title+'”?\n\n'+
    (chat.branches>1?t('All its messages and its','Todas as mensagens e as')+' '+chat.branches+' '+t('branches are erased.','ramificações serão apagadas.'):
      t('All its messages are erased.','Todas as mensagens serão apagadas.'))+' '+
    t('This cannot be undone. The characters stay in your library.','Não dá para desfazer. Os personagens continuam na sua biblioteca.')))return false
  await api('sessions/remove',{id:chat.session})
  return true
}
