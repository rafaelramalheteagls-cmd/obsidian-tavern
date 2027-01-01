import {useEffect,useId,useRef,useState} from 'react'
import type {StoryPath} from '@tavern/contracts'
import {api} from './api.ts'
import {shortTime} from './ChatList.tsx'
import {Icon} from './icons.tsx'
import {Modal} from './Modal.tsx'
import type {Translator} from './workspace.tsx'
import './story-map.css'

/** The paths of a chat, each one under the message where it leaves another. */
export function StoryMap({branch,title,t,language,blocked,close,name,open,rename}:{
  branch:string;title:string;t:Translator;language:string;blocked:boolean;close:()=>void
  /** Without a message the path opens where it stopped. */
  name:(path:StoryPath)=>string;open:(branch:string,message?:string)=>void;rename:(branch:string)=>void
}){
  const id=useId(),[paths,setPaths]=useState<StoryPath[]>(),[failed,setFailed]=useState(false)
  useEffect(()=>{
    let gone=false
    api<StoryPath[]>('chats/'+encodeURIComponent(branch)+'/map').then(rows=>{if(!gone)setPaths(rows)},()=>{if(!gone)setFailed(true)})
    return ()=>{gone=true}
  },[branch])
  // A long map opens at the path on screen.
  const current=useRef<HTMLDivElement>(null)
  useEffect(()=>{current.current?.scrollIntoView({block:'nearest'})},[paths])
  const quote=(text:string)=>text?'“'+text+'”':t('Message without text','Mensagem sem texto')
  const versions=(count:number|undefined)=>count?' · '+count+' '+t('versions','versões'):''
  const draw=(path:StoryPath,level:number)=>{
    // Paths that leave at the same message stand under it together, in the order of the story.
    const forks=new Map<string,StoryPath[]>()
    for(const row of (paths??[]).filter(row=>row.parent===path.branch).sort((a,b)=>(a.split?.number??0)-(b.split?.number??0))){
      const point=row.split?.message??''
      forks.set(point,[...forks.get(point)??[],row])
    }
    const label=name(path),here=path.branch===branch,about=id+path.branch,start=path.split?.message??path.first?.message
    return <div className="mapPath" data-here={here||undefined}>
      <div className="mapCard" ref={here?current:undefined}>
        <button type="button" className="mapOpen" disabled={blocked} aria-current={here?'true':undefined} aria-label={t('Open','Abrir')+' '+label} aria-describedby={about} onClick={()=>open(path.branch)}>
          <strong>{label}{here&&<em>{t('You are here','Você está aqui')}</em>}</strong>
          <span id={about}><span>{path.first||path.greeting!==undefined?quote((path.first?.text??path.greeting)!)+versions(path.first?.versions):t('Nothing new here yet','Ainda sem mensagens próprias')}</span>
            <small>{path.messages} {path.messages===1?t('message','mensagem'):t('messages','mensagens')}{path.parent===null?'':' '+t('of its own','só deste caminho')} · <time dateTime={new Date(path.at).toISOString()}>{shortTime(path.at,language)}</time></small></span>
        </button>
        <div className="mapActions">
          {path.parent!==null&&start&&<button type="button" className="outline" disabled={blocked} aria-label={t('Where it leaves','Onde se separa')+': '+label} onClick={()=>open(path.branch,start)}><Icon name="branch"/>{t('Where it leaves','Onde se separa')}</button>}
          <button type="button" className="outline" disabled={blocked} aria-label={t('Rename','Renomear')+' '+label} onClick={()=>rename(path.branch)}><Icon name="edit"/>{t('Rename','Renomear')}</button>
        </div>
      </div>
      {forks.size>0&&<ol className="mapForks" data-deep={level>2||undefined}>{[...forks].map(([point,rows])=>{
        const split=rows[0]!.split
        return <li key={point}><p className="mapPoint">{split?<>{t('After message','Depois da mensagem')} {split.number}: <q>{split.text||t('no text','sem texto')}</q>{versions(split.versions)}</>:t('From the beginning','Desde o começo')}</p>
          {rows.map(row=><div key={row.branch}>{draw(row,level+1)}</div>)}</li>
      })}</ol>}
    </div>
  }
  const main=paths?.find(path=>path.parent===null)
  return <Modal title={t('Story map','Mapa da história')} close={close} className="storyMap">
    <p className="mapChat">{title}</p>
    {failed?<p role="alert">{t('The map could not be loaded.','Não foi possível carregar o mapa.')}</p>:!paths?<p role="status">{t('Loading map…','Carregando mapa…')}</p>:<>
      {paths.length===1&&<p>{t('This chat has only one path. To start another, use “Branch here” on a message.','Esta conversa tem só um caminho. Para começar outro, use “Criar ramificação” em uma mensagem.')}</p>}
      {main&&draw(main,1)}</>}
    <div className="end"><button type="button" className="outline" onClick={close}>{t('Close','Fechar')}</button></div>
  </Modal>
}
