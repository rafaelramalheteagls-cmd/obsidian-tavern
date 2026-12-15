import {Fragment,memo,useMemo,type ReactNode} from 'react'
import {parseNarrative,type InlineText,type NarrativeBlock} from './narrative-markdown.ts'

function inlines(line:InlineText[]){
  return line.map((part,index)=>{
    const content=part.dialogue?<span key={index} className="narrativeDialogue">{part.text}</span>:part.text
    return part.kind==='emphasis'?<em key={index}>{content}</em>:
      part.kind==='strong'?<strong key={index}>{content}</strong>:
      part.kind==='code'?<code key={index}>{part.text}</code>:content
  })
}
function lines(rows:InlineText[][]){
  return rows.map((row,index)=><Fragment key={index}>{index>0&&'\n'}{inlines(row)}</Fragment>)
}
function block(node:NarrativeBlock,tail:ReactNode){
  switch(node.kind){
    case 'literal':return <span className="narrativeLiteral">{node.text}{tail}</span>
    case 'space':return <>{node.text}{tail}</>
    case 'paragraph':return <p dir="auto">{lines(node.lines)}{tail}</p>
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

export const NarrativeText=memo(function NarrativeText({text,streaming=false,colorQuotes=true,append,className=''}:{
  text:string;streaming?:boolean;colorQuotes?:boolean;append?:ReactNode;className?:string
}){
  const nodes=useMemo(()=>streaming?undefined:parseNarrative(text,colorQuotes),[text,streaming,colorQuotes])
  const last=nodes?.at(-1)?.kind
  const inlineTail=last==='paragraph'||last==='literal'||last==='space'
  return <div dir="auto" className={'prose narrativeText'+(className?' '+className:'')}>{nodes?
    nodes.map((node,index)=><Fragment key={index}>
      {index>0&&'\n'}{block(node,inlineTail&&index===nodes.length-1?append:null)}
    </Fragment>):<span className="narrativeLiteral">{text}</span>}{!inlineTail&&append}</div>
})
