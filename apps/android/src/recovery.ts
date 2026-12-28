import type {Choice,Trouble} from './protocol.ts'

// Shown instead of the app when its library did not open. The app itself cannot load yet, so this is plain HTML.
type Kind=Trouble['kind']|'failed'
export type Problem=Omit<Trouble,'kind'>&{kind:Kind}
type T=(en:string,pt:string)=>string

export function savedLanguage(){
  let saved:string|null=null
  try{saved=localStorage.getItem('locale')}catch{/* The language of the phone is used. */}
  return (saved??navigator.language).startsWith('pt')?'pt-BR':'en'
}
const date=(value:number|string,language:string)=>new Date(typeof value==='string'?value+'T12:00:00':value).toLocaleDateString(language,{day:'numeric',month:'long',year:'numeric'})

export function recoveryText(problem:Problem,language:string){
  const t:T=(en,pt)=>language==='en'?en:pt,{kind,chats,opened,copies,newest}=problem
  const text:{title:string;lines:string[];choice?:{choice:Choice;label:string}}={
    blocked:{title:t('Your library is still in use','Sua biblioteca ainda está em uso'),lines:[
      t('Another copy of the app has not let go of it yet. This can happen right after an update. Nothing was changed.','Outra cópia do app ainda não a liberou. Isso pode acontecer logo depois de uma atualização. Nada foi alterado.'),
      t('Close the app completely, wait a few seconds and open it again. If it still happens, restart the phone.','Feche o app por completo, espere alguns segundos e abra de novo. Se continuar, reinicie o celular.')]},
    unavailable:{title:t('Your library could not be read now','Não foi possível ler sua biblioteca agora'),lines:[
      t('The storage of the phone did not answer as expected. Nothing was changed.','O armazenamento do celular não respondeu como esperado. Nada foi alterado.'),
      t('Check that the phone has free space, then restart it and open the app again.','Confira se o celular tem espaço livre, depois reinicie-o e abra o app de novo.')]},
    newer:{title:t('This library is from a newer version','Esta biblioteca é de uma versão mais nova'),lines:[
      t('This version of the app cannot read it. Nothing was changed. Install the newest version over this one, without uninstalling.','Esta versão do app não consegue lê-la. Nada foi alterado. Instale a versão mais nova por cima desta, sem desinstalar.')]},
    settings:{title:t('Your chats are here, but settings and images are missing','Suas conversas estão aqui, mas faltam configurações e imagens'),lines:[
      t('The file with images, connections, keys and preferences is missing or damaged. The chats are in another file, which is still there.','O arquivo com imagens, conexões, chaves e preferências sumiu ou está danificado. As conversas ficam em outro arquivo, que continua lá.'),
      t('You can open them now. You will have to connect the AI again. Images can only come back from a backup.','Você pode abri-las agora. Vai ser preciso conectar a IA de novo. As imagens só voltam com um backup.')],
      choice:{choice:'continue' as const,label:t('Open my chats','Abrir minhas conversas')}},
    lost:{title:t('Your library was not found','Sua biblioteca não foi encontrada'),lines:[
      chats&&opened?t(`This app had ${chats} ${chats===1?'chat':'chats'} when it was last opened, on ${date(opened,language)}. They are not in its storage now.`,`Este app tinha ${chats} ${chats===1?'conversa':'conversas'} na última vez que abriu, em ${date(opened,language)}. Agora elas não estão no armazenamento.`):
        t('This app was used here before, but its library is not in the storage now.','Este app já foi usado aqui, mas agora a biblioteca não está no armazenamento.'),
      t('The app cannot bring back chats by itself. First restart the phone and try again.','O app não consegue trazer as conversas de volta sozinho. Primeiro reinicie o celular e tente de novo.')]},
    damaged:{title:t('Your library cannot be opened safely','Não é seguro abrir sua biblioteca'),lines:[
      t('Its files are here, but part of them is damaged. The app stopped before touching them, because opening them could erase more.','Os arquivos estão aqui, mas parte deles está danificada. O app parou antes de mexer neles, porque abri-los poderia apagar mais.'),
      t('The app cannot repair them. Do not uninstall it or clear its data: that would delete them.','O app não consegue consertá-los. Não desinstale o app nem limpe os dados dele: isso os apagaria.')]},
    space:{title:t('The old files could not be set aside','Não foi possível guardar os arquivos antigos'),lines:[
      t('Files of your earlier library are still on the phone. Starting an empty one could write over them, so the app did not start it.','Arquivos da sua biblioteca anterior ainda estão no celular. Começar uma vazia poderia gravar por cima deles, então o app não começou.'),
      t('Free some space on the phone and try again.','Libere espaço no celular e tente de novo.')]},
    failed:{title:t('Obsidian Tavern could not start','O Obsidian Tavern não conseguiu iniciar'),lines:[
      t('Close the app completely and open it again. Do not uninstall it: that would delete your chats.','Feche o app por completo e abra de novo. Não desinstale: isso apagaria suas conversas.')]}
  }[kind]
  if(kind==='lost'||kind==='damaged'){
    text.lines.push(copies?t(`There ${copies===1?'is 1 automatic copy':'are '+copies+' automatic copies'} on this phone${newest?', the newest from '+date(newest,language):''}. A copy brings back what it has, not what came after it.`,
      `Há ${copies===1?'1 cópia automática':copies+' cópias automáticas'} neste celular${newest?'; a mais nova é de '+date(newest,language):''}. Uma cópia traz de volta o que está nela, não o que veio depois.`):
      t('No automatic copy was found on this phone. Only a backup that you saved somewhere else can bring the chats back.','Nenhuma cópia automática foi encontrada neste celular. Só um backup que você salvou em outro lugar pode trazer as conversas de volta.'))
    text.lines.push(t('To restore a backup, start an empty library. '+(kind==='damaged'?'The damaged files stay on the phone, untouched.':'Nothing on the phone is deleted.'),
      'Para restaurar um backup, comece uma biblioteca vazia. '+(kind==='damaged'?'Os arquivos danificados continuam no celular, sem alteração.':'Nada no celular é apagado.')))
    text.choice={choice:'fresh',label:t('Start empty and open Backup','Começar vazia e abrir o Backup')}
  }
  return {...text,retry:t('Try again','Tentar de novo'),detail:t('Technical detail','Detalhe técnico'),waiting:t('Opening…','Abrindo…')}
}

export function showRecovery(root:HTMLElement,problem:Problem,choose:(choice:Choice)=>void,language=savedLanguage()){
  const text=recoveryText(problem,language)
  document.documentElement.lang=language
  const make=<K extends keyof HTMLElementTagNameMap>(tag:K,content='',className='')=>{
    const element=document.createElement(tag)
    element.textContent=content;element.className=className
    return element
  }
  const page=make('main','','recovery'),title=make('h1',text.title)
  title.tabIndex=-1
  page.dataset.kind=problem.kind
  page.append(title,...text.lines.map(line=>make('p',line)))
  const actions=make('div','','recoveryActions'),retry=make('button',text.retry,'primary')
  retry.onclick=()=>location.reload()
  actions.append(retry)
  if(text.choice){
    const {choice,label}=text.choice,button=make('button',label)
    button.onclick=()=>{
      page.replaceChildren(Object.assign(make('p',text.waiting),{role:'status'}))
      choose(choice)
    }
    if(problem.kind==='settings')actions.prepend(button);else actions.append(button)
  }
  page.append(actions)
  if(problem.detail){
    const more=make('details')
    more.append(make('summary',text.detail),make('code',problem.kind+': '+problem.detail))
    page.append(more)
  }
  root.replaceChildren(page)
  title.focus()
}
