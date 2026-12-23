import type {compile} from './css.ts'
import {Tokenizer,TokenizerMode,parseFragment,type Token,type DefaultTreeAdapterMap} from 'parse5'
import {bytes,candidates,check,drawn,fields,limits,receive,serialize,tagName,validateTree,type ElementData,type Part,type Passive,type Result} from './model.ts'

const reject=():never=>{throw 'markup'}

function attributes(list:readonly {name:string;value:string}[],exact=false){
  const out:Record<string,string>=Object.create(null)
  for(const {name,value} of list){
    const key=exact?name:name.toLowerCase()
    check(!Object.hasOwn(out,key))
    out[key]=value
  }
  return out
}

// Raw style tokens are consumed as data only and never become passive nodes.
// Build directly from located tokens so recovery cannot consume surrounding prose.
function island(input:string,budget:{nodes:number;tokens:number},classes:Map<string,string>,ids:Map<string,string>,compiler?:typeof compile){
  const blocks:string[]=[],inline:[number,string][]=[]
  let raw=false,index=0
  const token=()=>check(++budget.tokens<=limits.tokens,'limit')
  const node=()=>check(++budget.nodes<=limits.nodes,'limit')
  const stack:Array<ElementData & {children:Passive[]}>=[]
  let root:ElementData|undefined,end=0
  function characters({chars}:Token.CharacterToken){
    token()
    if(raw){blocks[blocks.length-1]+=chars;return}
    if(!stack.length&&blocks.length&&!chars.trim())return
    const parent=stack.at(-1)??reject()
    const last=parent.children.at(-1)
    if(typeof last==='string')parent.children[parent.children.length-1]=last+chars
    else{node();parent.children.push(chars)}
  }
  function close(tag:string,location:Token.Location|null){
    check(stack.pop()?.tag===tag&&location)
    if(!stack.length){end=location.endOffset;tokenizer.pause()}
  }
  const tokenizer=new Tokenizer({sourceCodeLocationInfo:true},{
    onParseError:reject,onComment:reject,onDoctype:reject,onNullCharacter:reject,
    onCharacter:characters,onWhitespaceCharacter:characters,onEof:reject,
    onStartTag(t){
      token();node()
      check(stack.length<limits.depth,'limit')
      check(!t.selfClosing||drawn(t.tagName))
      if(compiler&&t.tagName==='style'){
        check(!t.attrs.length&&!stack.some(n=>n.tag==='pre'||n.tag==='code'))
        raw=true
        blocks.push('')
        tokenizer.state=TokenizerMode.RAWTEXT
        return
      }
      const tag=tagName(t.tagName)
      const input=attributes(t.attrs)
      let id:string|undefined
      if(compiler){
        if(input.style!==undefined){
          inline.push([index,input.style])
          delete input.style
        }
        if(input.id!==undefined){
          check(/^[a-zA-Z_-][\w-]{0,63}$/.test(input.id))
          if(!ids.has(input.id))ids.set(input.id,'i'+ids.size)
          id=ids.get(input.id)!
          delete input.id
        }
      }
      index++
      const safe=fields(tag,input,classes)
      const attrs=id?{...safe,id}:safe
      const item={tag,attrs,children:[] as Passive[]}
      if(!stack.length)root=item
      else stack.at(-1)!.children.push(item)
      stack.push(item)
      if(t.selfClosing)close(t.tagName,t.location)
    },
    onEndTag(t){
      token()
      if(raw){check(t.tagName==='style');raw=false;return}
      close(t.tagName,t.location)
    }
  })
  tokenizer.write(input,true)
  check(root&&end&&/^[ \t]*(?:\r|\n|$)/.test(input.slice(end)))
  return {root,end,blocks,inline}
}

function normalized(node:DefaultTreeAdapterMap['childNode']):Passive {
  if('value' in node)return node.value
  check('tagName' in node&&node.namespaceURI===(drawn(node.tagName)?'http://www.w3.org/2000/svg':'http://www.w3.org/1999/xhtml'))
  return {tag:tagName(node.tagName),attrs:attributes(node.attrs,true),
    children:node.childNodes.map(normalized)}
}

export function project(source:string,compiler?:typeof compile):Result {
  try{
    check(typeof source==='string'&&source.length<=limits.input&&bytes(source)<=limits.input,'limit')
    const parts:Part[]=[],classes=new Map<string,string>(),budget={nodes:0,tokens:0}
    const ids=new Map<string,string>(),sheets:string[]=[]
    const panels:{part:number;inline:[number,string][]}[]=[]
    let cursor=0,count=0
    function narrative(end:number){
      if(cursor<end)parts.push({kind:'narrative',start:cursor,end,text:source.slice(cursor,end)})
    }
    for(const start of candidates(source)){
      if(start<cursor)continue
      const input=source.slice(start)
      const line=/^[^\r\n]*/.exec(input)![0]
      // A bare role-play marker is prose. Never skip an HTML container.
      if(/^<(?:texto|action|thought|fala|pensamento)>[^<>]*$/i.test(line))continue
      // Paired markers must occupy one line with no attributes or nested tags.
      if(/^<(texto|action|thought|fala|pensamento|system|ooc|char|narration)>[^<>]*<\/\1>[ \t]*$/i.test(line))continue
      check(++count<=limits.islands,'limit')
      try{
        const {root,end,blocks,inline}=island(input,budget,classes,ids,compiler)
        check(!/(?:\r|\n)[ \t]*(?:`{3}|~{3})/.test(input.slice(0,end)))
        validateTree(root,{nodes:0})
        const parsed=parseFragment(serialize(root),{onParseError:reject})
        check(parsed.childNodes.length===1&&JSON.stringify(normalized(parsed.childNodes[0]!))===JSON.stringify(root))
        narrative(start)
        cursor=start+end
        sheets.push(...blocks)
        panels.push({part:parts.length,inline})
        parts.push({kind:'panel',start,end:cursor,root})
      }catch(error){
        // Independent boundary proof for one simple, complete passive line.
        // No nested markup, quoted delimiters, raw text or parser recovery.
        if((error!=='markup'&&error!=='style')||
          !/^<(div|p|section|article|meter|progress)(?: +[a-z-]+="[^"<>]*")*>[^<>]*<\/\1> *$/i.test(line)||
          !start&&!input.slice(line.length).trim())throw error
        narrative(start)
        cursor=start+line.length
        parts.push({kind:'literal',start,end:cursor,text:line,reason:error})
      }
    }
    narrative(source.length)
    // Resolve selectors only after all balanced panels in this message are known.
    if(compiler)for(const [index,{part,inline}] of panels.entries()){
      const p=parts[part]!
      if(p.kind==='panel'&&(sheets.length||inline.length))
        parts[part]={...p,styling:compiler(sheets,inline,classes,ids,index)}
    }
    receive(source,parts,!!compiler)
    return parts
  }catch(error){return error==='limit'||error==='style'?error:'markup'}
}
