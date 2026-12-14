import {Fragment,memo,useMemo,type ReactNode} from 'react'
import {parseNarrative,type InlineText,type NarrativeBlock} from './narrative-markdown.ts'

function inlines(line:InlineText[]){
  return line.map((part,index)=>part.kind==='emphasis'?<em key={index}>{part.text}</em>:
    part.kind==='strong'?<strong key={index}>{part.text}</strong>:
    part.kind==='code'?<code key={index}>{part.text}</code>:part.text)
}
function lines(rows:InlineText[][]){
  return rows.map((row,index)=><Fragment key={index}>{index>0&&'\n'}{inlines(row)}</Fragment>)
}
function dialogue(rows:InlineText[][]){
  if(rows.length!==1)return false
  const value=rows[0]!.map(part=>part.text).join('').trim()
  const ends:Record<string,string>={'“':'”','"':'"','«':'»','„':'“'}
  return value.length>1&&value.at(-1)===ends[value[0]!]
}
function block(node:NarrativeBlock,tail:ReactNode){
  switch(node.kind){
    case 'literal':return <span className="narrativeLiteral">{node.text}{tail}</span>
    case 'space':return <>{node.text}{tail}</>
    case 'paragraph':return <p dir="auto" className={dialogue(node.lines)?'narrativeDialogue':undefined}>{lines(node.lines)}{tail}</p>
    case 'quote':return <blockquote dir="auto">{lines(node.lines)}</blockquote>
    case 'code':return <pre dir="auto"><code>{node.text}</code></pre>
    case 'heading':{
      const Tag=node.level===1?'h4':node.level===2?'h5':'h6'
      return <Tag dir="auto">{inlines(node.line)}</Tag>
    }
    case 'list':{
      const Tag=node.ordered?'ol':'ul'
      return <Tag dir="auto">{node.items.map((item,index)=><li key={index} dir="auto"
        value={item.value??undefined}>{inlines(item.line)}</li>)}</Tag>
    }
  }
}

export const NarrativeText=memo(function NarrativeText({text,streaming=false,append,className=''}:{
  text:string;streaming?:boolean;append?:ReactNode;className?:string
}){
  const nodes=useMemo(()=>streaming?undefined:parseNarrative(text),[text,streaming])
  const last=nodes?.at(-1)?.kind
  const inlineTail=last==='paragraph'||last==='literal'||last==='space'
  return <div dir="auto" className={'prose narrativeText'+(className?' '+className:'')}>{nodes?
    nodes.map((node,index)=><Fragment key={index}>
      {index>0&&'\n'}{block(node,inlineTail&&index===nodes.length-1?append:null)}
    </Fragment>):<span className="narrativeLiteral">{text}</span>}{!inlineTail&&append}</div>
})
