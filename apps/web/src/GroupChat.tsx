import {useEffect,useId,useState} from 'react'
import {groupLimit,type CharacterLibrary,type GroupView,type ReplyOrder} from '@tavern/contracts'
import {api} from './api.ts'
import {assetUrl} from './CharacterEditor.tsx'
import {Icon} from './icons.tsx'
import type {Translator} from './workspace.tsx'
import './manual-memory.css'
import './group-chat.css'

type Face={name:string;avatar:string|null}
const GroupFace=({name,avatar}:Face)=><span className="groupFace" aria-hidden="true">{avatar?<img src={assetUrl(avatar)} alt=""/>:[...name][0]}</span>

/** The name the AI may copy in front of a reply. The saved reply comes without it, so the preview does too. */
export function withoutName(text:string,name:string){
  const start=text.trimStart()
  return start.toLowerCase().startsWith(name.toLowerCase()+':')?start.slice(name.length+1).trimStart():text
}

const talkSizes=[3,6,10]
/** Above the composer: who is replying, who is next, and the buttons to ask one character or let them all talk. */
export function GroupBar({group,round,talk,typed,most,t,blocked,onContinue,onAsk,onTalk}:{
  group:GroupView;t:Translator;blocked:boolean
  /** Set while the characters talk among themselves: how many replies come after this one. */
  talk:number|undefined
  /** The player wrote something, which ends the talk. */
  typed:boolean
  /** The most replies that can be asked for now; none when every request has to be reviewed. */
  most:number
  /** Set while a reply is being written: who comes after it. */
  round:string[]|undefined
  onContinue:()=>void;onAsk:(revision:string)=>void;onTalk:(replies:number)=>void
}){
  const [size,setSize]=useState(talkSizes[0]!)
  const sizes=talkSizes.filter(item=>item<=most),replies=sizes.includes(size)?size:sizes[0]
  const names=(revisions:readonly string[])=>revisions.flatMap(revision=>group.members.find(item=>item.revision===revision)?.name??[]).join(', ')
  if(talk!==undefined)return <div className="groupBar" role="status"><span>{t('Talking among themselves','Conversando entre si')} · {
    typed&&talk?t('stops after this reply, because you wrote something','para depois desta resposta, porque você escreveu algo'):
    talk===0?t('last reply','última resposta'):talk===1?t('1 more after this one','falta 1 depois desta'):t(talk+' more after this one','faltam '+talk+' depois desta')}</span></div>
  if(round)return round.length?<div className="groupBar"><span>{t('Next','Em seguida')}: {names(round)}</span></div>:null
  // Where nobody replies by themselves, asking one is what the player does most, so that comes first.
  const silent=group.order==='asked'
  const together=group.talker&&replies&&<span className="groupTalk"><button type="button" className="outline" disabled={blocked||typed} onClick={()=>onTalk(replies)}
    title={t('Each reply is one request to the AI. Stop or write something to end it.','Cada resposta é um pedido à IA. Toque em Parar ou escreva algo para encerrar.')}>
    {t('Let them talk','Deixar conversarem')}: {replies} {t('replies','respostas')}</button>
    <select aria-label={t('How many replies','Quantas respostas')} value={replies} disabled={blocked} onChange={event=>setSize(Number(event.target.value))}>
      {sizes.map(item=><option key={item} value={item}>{item}</option>)}</select></span>
  return <div className="groupBar" role="group" aria-label={t('Ask for a reply','Pedir uma resposta')}>
    {!!group.waiting.length&&<button type="button" className="primary" disabled={blocked} onClick={onContinue}>{t('Continue with','Continuar com')} {names(group.waiting)}</button>}
    {!silent&&together}
    <span>{t('Reply from','Resposta de')}</span>
    {group.members.map(member=><button type="button" className="outline" key={member.revision} disabled={blocked}
      aria-label={t('Ask','Pedir a')+' '+member.name+' '+t('to reply','para responder')} onClick={()=>onAsk(member.revision)}>
      <GroupFace {...member}/>{member.name}</button>)}
    {silent&&together}
  </div>
}

type Row=Face&{revision:string;character?:string;talk?:number;muted?:true}
const problems=(code:string,t:Translator)=>
  code==='stale'?t('The chat settings changed. Check the list and try again.','A configuração da conversa mudou. Confira a lista e tente novamente.'):
  code==='session-busy'?t('Wait for the reply before changing the characters.','Aguarde a resposta antes de mudar os personagens.'):
  code==='archived-character'?t('This character is archived.','Este personagem está arquivado.'):
  t('The characters could not be changed.','Não foi possível mudar os personagens.')

/** Session details: who takes part in the chat and in which order they reply. Every change is saved at once. */
export function GroupPanel({session,configuration,group,alone,t,blocked,saving,reload}:{
  session:string;configuration:string;group:GroupView|undefined
  /** The character of a chat that is not a group yet. */
  alone:(Face&{revision:string})|undefined
  t:Translator;blocked:boolean;saving:(value:boolean)=>void;reload:()=>Promise<unknown>
}){
  const title=useId()
  const [library,setLibrary]=useState<CharacterLibrary['characters']>()
  const [adding,setAdding]=useState('')
  const [pending,setPending]=useState(false)
  const [error,setError]=useState('')
  useEffect(()=>{
    let alive=true
    void api<CharacterLibrary>('characters').then(value=>{if(alive)setLibrary(value.characters.filter(item=>!item.archived))},()=>{if(alive)setLibrary([])})
    return()=>{alive=false}
  },[])
  // The new list shows at once, while it is saved.
  const [draft,setDraft]=useState<{members:Row[];order:ReplyOrder}>()
  const order=draft?.order??group?.order??'natural'
  const rows:Row[]=draft?.members??group?.members??(alone?[alone]:[])
  const character=(row:Row)=>row.character??library?.find(item=>item.revision===row.revision)?.id
  const present=new Set(rows.map(character))
  const options=(library??[]).filter(item=>!present.has(item.id)&&!rows.some(row=>row.revision===item.revision))
  const disabled=blocked||pending
  const active=rows.filter(row=>!row.muted).length
  /** `talk` goes along only for the character it was chosen for: the others keep what their cards say. */
  async function save(members:Row[],{replies,talk}:{replies?:ReplyOrder;talk?:Row}={}){
    if(disabled)return
    setPending(true);saving(true);setError('');setDraft({members:talk?members.map(row=>row.revision===talk.revision?talk:row):members,order:replies??order})
    try{
      await api('sessions/group',{session,expectedConfiguration:configuration,
        ...(replies?{order:replies}:{}),
        members:members.map(({revision,muted})=>({revision,...(muted?{muted}:{}),...(talk?.revision===revision?{talk:talk.talk}:{})}))})
      setAdding('')
      await reload()
    }catch(failure){
      const code=failure instanceof Error?failure.message:''
      setError(problems(code,t))
      if(code==='stale')await reload().catch(()=>undefined)
    }finally{setPending(false);saving(false);setDraft(undefined)}
  }
  const move=(from:number,to:number)=>{
    const next=[...rows],[row]=next.splice(from,1)
    next.splice(to,0,row!)
    void save(next)
  }
  return <section className="manualMemory groupPanel" aria-labelledby={title}>
    <h3 id={title}>{t('Characters in this chat','Personagens desta conversa')}</h3>
    {group&&<label className="groupReplies">{t('Who replies','Quem responde')}
      <select value={order} disabled={disabled} onChange={event=>void save(rows,{replies:event.target.value as ReplyOrder})}>
        <option value="natural">{t('Who fits','Quem fizer sentido')}</option>
        <option value="list">{t('Everybody, in order','Todos, em ordem')}</option>
        <option value="asked">{t('Only when I ask','Só quando eu pedir')}</option>
      </select></label>}
    <p>{group?order==='asked'?t('Your message is sent and nobody replies by themselves. Tap a character above the message box to get a reply.',
        'Sua mensagem é enviada e ninguém responde sozinho. Toque em um personagem acima da caixa de mensagem para pedir a resposta.'):
      order==='natural'?t('Whoever your message names replies first. The others may join in, as you choose below. A character out of the round replies only when you ask.',
        'Quem sua mensagem citar pelo nome responde primeiro. Os outros podem entrar, como você escolher abaixo. Um personagem fora da rodada só responde quando você pedir.'):
      t('After your message, each one replies in this order. A character out of the round replies only when you ask.',
      'Depois da sua mensagem, cada um responde nesta ordem. Um personagem fora da rodada só responde quando você pedir.'):
      t('Add another character to make this a group chat.','Adicione outro personagem para transformar esta conversa em grupo.')}</p>
    {!!rows.length&&<ol className="groupMembers">{rows.map((row,index)=><li key={row.revision}>
      <span className="groupName"><GroupFace {...row}/>{row.name}</span>
      {group&&<><span className="groupOrder">
        <button type="button" className="icon up" disabled={disabled||index===0} aria-label={t('Move up','Mover para cima')+' '+row.name}
          onClick={()=>move(index,index-1)}><Icon name="right"/></button>
        <button type="button" className="icon down" disabled={disabled||index===rows.length-1} aria-label={t('Move down','Mover para baixo')+' '+row.name}
          onClick={()=>move(index,index+1)}><Icon name="right"/></button>
        <button type="button" className="icon" disabled={disabled||rows.length>2&&!row.muted&&active===1} aria-label={t('Remove from the chat','Retirar da conversa')+' '+row.name}
          onClick={()=>void save(rows.filter(item=>item!==row))}><Icon name="close"/></button></span>
      {order!=='asked'&&<label className="memoryToggle"><input type="checkbox" checked={!row.muted} disabled={disabled||!row.muted&&active===1}
        aria-label={row.name+' '+t('replies in the round','responde na rodada')}
        onChange={event=>void save(rows.map(item=>{
          const {muted:_muted,...rest}=item
          return item!==row?item:event.target.checked?rest:{...rest,muted:true}
        }))}/>
        {t('Replies in the round','Responde na rodada')}</label>}
      {order==='natural'&&!row.muted&&row.talk!==undefined&&<label className="groupReplies">{t('Joins in','Entra na conversa')}
        <select aria-label={row.name+' '+t('joins in','entra na conversa')} value={row.talk} disabled={disabled}
          onChange={event=>void save(rows,{talk:{...row,talk:Number(event.target.value)}})}>
          <option value={0}>{t('Only when called','Só quando chamado')}</option>
          <option value={50}>{t('Sometimes','Às vezes')}</option>
          <option value={100}>{t('Always','Sempre')}</option>
          {![0,50,100].includes(row.talk)&&<option value={row.talk}>{t('As in the card','Como na ficha')} ({row.talk}%)</option>}
        </select></label>}</>}
    </li>)}</ol>}
    {rows.length<groupLimit&&(options.length?<div className="groupAdd">
      <select aria-label={t('Character to add','Personagem para adicionar')} value={adding} disabled={disabled} onChange={event=>setAdding(event.target.value)}>
        <option value="">{t('Choose a character','Escolha um personagem')}</option>
        {options.map(item=><option key={item.id} value={item.revision}>{item.name}</option>)}
      </select>
      <button type="button" className="outline" disabled={disabled||!adding} onClick={()=>void save([...rows,...options.filter(item=>item.revision===adding).map(({name,avatar,revision})=>({name,avatar,revision}))])}>{t('Add','Adicionar')}</button>
    </div>:library&&<p>{t('There is no other character in your library.','Não há outro personagem na sua biblioteca.')}</p>)}
    <p role="status">{pending?t('Saving…','Salvando…'):error}</p>
  </section>
}
