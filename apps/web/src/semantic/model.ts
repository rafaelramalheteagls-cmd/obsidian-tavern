// Provisional experiment budgets, shared by both consumers.
// A reply where a preset draws every tracker with icons and scenery fits with room to spare.
export const limits=Object.freeze({input:131072,islands:64,tokens:16384,nodes:8192,depth:32,disclosures:4,rows:20,columns:6,output:524288,processMs:1000})
export const bytes=(s:string)=>new TextEncoder().encode(s).length
export type Loss='limit'|'markup'|'style'|'timeout'|'unavailable'
export function check(ok:unknown,reason:Loss='markup'):asserts ok {
  if(!ok)throw reason
}

const inline=['span','strong','b','em','i','small','code','meter','progress'] as const
const blocks=['div','section','article','p','h1','h2','h3','h4','h5','h6','pre','ul','ol','table','details'] as const
// Drawn shapes only: no text, links, images, references, animation or embedded documents.
const shapes=['g','path','circle','ellipse','rect','line','polyline','polygon'] as const
const tags=['svg',...shapes,...inline,...blocks,'li','summary','caption','thead','tbody','tfoot','tr','td','th'] as const
type Tag=typeof tags[number]
type Fields=Readonly<{class?:string;id?:string;scope?:'row'|'col';open?:'';min?:string;max?:string;value?:string;'aria-label'?:string}&Record<string,string>>
export type ElementData={readonly tag:Tag;readonly attrs:Fields;readonly children:readonly Passive[]}
export type Passive=string|ElementData
export type Styling={sheet:string;inline:readonly [number,string,string,boolean][];loss:boolean}
export type Part=Readonly<{start:number;end:number}&({kind:'narrative';text:string}|{kind:'literal';text:string;reason:'markup'|'style'}|{kind:'panel';root:ElementData;styling?:Styling})>
export type Result=readonly Part[]|Loss
const has=(list:readonly string[],key:string)=>list.includes(key)

export const drawn=(tag:string)=>tag==='svg'||has(shapes,tag)
const number='[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d{1,2})?'
const exact=(pattern:string)=>new RegExp('^(?:'+pattern+')$','i')
const length=exact(number+'(?:px|%)?'),plain=exact(number),list=exact('[\\d\\s.,e+-]+')
const paint=exact('#[\\da-f]{3,8}|[a-z]{3,24}|(?:rgb|hsl)a?\\([\\d\\s.,%]+\\)')
// Every value is a closed grammar, so none can name a resource or another element.
const drawing:Record<string,RegExp>={
  viewBox:list,preserveAspectRatio:/^(?:none|x(?:Min|Mid|Max)Y(?:Min|Mid|Max)(?: (?:meet|slice))?)$/,'aria-hidden':/^(?:true|false)$/,
  d:/^[\d\s.,e+\-MZLHVCSQTA]{1,8192}$/i,points:list,
  transform:/^(?:(?:translate|rotate|scale|skewX|skewY|matrix)\([\d\s.,e+-]+\)[\s,]*){1,8}$/,
  fill:paint,stroke:paint,'stroke-dasharray':/^(?:none|[\d\s.,]+)$/,'stroke-linecap':/^(?:butt|round|square)$/,
  'stroke-linejoin':/^(?:miter|round|bevel)$/,'fill-rule':/^(?:nonzero|evenodd)$/,
  ...Object.fromEntries(['x','y','x1','y1','x2','y2','cx','cy','r','rx','ry','width','height','stroke-width'].map(key=>[key,length])),
  ...Object.fromEntries(['opacity','fill-opacity','stroke-opacity','stroke-miterlimit','stroke-dashoffset'].map(key=>[key,plain]))
}
const spelling:Record<string,string>={viewbox:'viewBox',preserveaspectratio:'preserveAspectRatio'}

export function tagName(name:string):Tag {
  check(name!=='style','style')
  check(has(tags,name))
  return name as Tag
}

export function fields(tag:Tag,input:Record<string,string>,classes?:Map<string,string>):Fields {
  const out:Record<string,string>=Object.create(null)
  for(const [name,value] of Object.entries(input)){
    const key=drawn(tag)?spelling[name]??name:name
    check(typeof value==='string'&&!/[\x00-\x1f]/.test(value))
    check(key!=='style','style')
    if(key==='id'&&!classes){
      check(/^i\d+$/.test(value))
      out.id=value
    }else if(key==='class'){
      const names=value.trim().split(/\s+/)
      check(names.length<=8,'limit')
      out.class=names.map(name=>{
        check(name.length<=64,'limit')
        check(/^[a-zA-Z_-][\w-]{0,63}$/.test(name))
        if(!classes){check(/^c\d+$/.test(name));return name}
        if(!classes.has(name))classes.set(name,'c'+classes.size)
        return classes.get(name)!
      }).join(' ')
    }else if(drawn(tag)){
      check(Object.hasOwn(drawing,key)&&value.length<=8192&&drawing[key]!.test(value))
      out[key]=value
    }else if(tag==='details'&&key==='open')out.open=''
    else if(tag==='th'&&key==='scope'&&has(['row','col'],value))out.scope=value
    else if(tag==='meter'||tag==='progress'){
      if(key==='aria-label'){check(value.trim());out[key]=value}
      else{
        check(key==='value'||key==='max'||key==='min'&&tag==='meter')
        check(/^-?\d+(\.\d+)?$/.test(value)&&Number.isFinite(Number(value)))
        out[key]=value
      }
    }else check(false)
  }
  if(tag==='th')check(out.scope)
  if(tag==='meter'||tag==='progress'){
    const min=Number(out.min??0),max=Number(out.max??1),value=Number(out.value)
    check((out['aria-label']||tag==='progress')&&min<max&&min<=value&&value<=max)
  }
  return Object.freeze(out)
}

const flow=(node:ElementData)=>node.tag==='svg'||has(inline,node.tag)||has(blocks,node.tag)
export function validateTree(root:ElementData,budget:{nodes:number}){
  function visit(node:Passive,depth:number,disclosures:number){
    check(++budget.nodes<=limits.nodes,'limit')
    if(typeof node==='string')return
    check(depth<=limits.depth,'limit')
    const tag=tagName(node.tag)
    fields(tag,node.attrs)
    check(Array.isArray(node.children))
    const children=node.children.filter((n):n is ElementData=>typeof n!=='string')
    const sequence=children.map(c=>c.tag).join(' ')
    const structural=has(['table','thead','tbody','tfoot','tr','ul','ol'],tag)
    if(structural)check(node.children.every(n=>typeof n!=='string'||!/[^ \r\n\t]/.test(n)))
    switch(tag){
      case 'table':
        check(/^(caption )?(thead )?tbody( tbody)*( tfoot)?$/.test(sequence))
        check(children.reduce((count,c)=>count+(c.tag==='caption'?0:c.children.filter(n=>typeof n!=='string').length),0)<=limits.rows,'limit')
        break
      case 'thead':case 'tbody':case 'tfoot':check(/^tr( tr)*$/.test(sequence));break
      case 'tr':
        check(children.length<=limits.columns,'limit')
        check(/^(td|th)( (td|th))*$/.test(sequence));break
      case 'ul':case 'ol':check(/^(li( li)*)?$/.test(sequence));break
      case 'meter':case 'progress':check(!children.length);break
      case 'details':
        check(++disclosures<=limits.disclosures,'limit')
        check(node.children.find(c=>typeof c!=='string'||c.trim())===children[0]&&children[0]?.tag==='summary')
        check(children.slice(1).every(flow));break
      case 'div':case 'section':case 'article':case 'li':case 'td':case 'th':check(children.every(flow));break
      default:
        if(drawn(tag))check(children.every(c=>has(shapes,c.tag))&&node.children.every(n=>typeof n!=='string'||!n.trim()))
        else check(children.every(c=>c.tag==='svg'||has(inline,c.tag)))
    }
    for(const child of node.children)visit(child,depth+1,disclosures)
    Object.freeze(node.attrs);Object.freeze(node.children);Object.freeze(node)
  }
  check(has(blocks,root.tag)||root.tag==='meter'||root.tag==='progress')
  visit(root,1,0)
}

const escape=(text:string)=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll('\r','&#13;')
export function serialize(node:Passive):string {
  if(typeof node==='string')return escape(node)
  const attrs=Object.entries(node.attrs).map(([key,value])=>' '+key+'="'+escape(value)+'"').join('')
  return '<'+node.tag+attrs+'>'+node.children.map(serialize).join('')+'</'+node.tag+'>'
}
export function envelope(root:ElementData,lang:'en'|'pt-BR'){
  return '<!doctype html><html lang="'+lang+'"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; base-uri \'none\'; form-action \'none\'"></head><body>'+serialize(root)+'</body></html>'
}

// Lines beginning with prose, escapes or inline code cannot start an island.
export function* candidates(source:string){
  let fence=''
  for(const match of source.matchAll(/[^\r\n]+/g)){
    const line=match[0].replace(/^ {0,3}/,'')
    const content=line.replace(/^(?:(?:>|[-+*]|\d{1,9}[.)])[ \t]+)+/,'')
    const run=/^(\x60{3,}|~{3,})/.exec(content)?.[0]
    if(fence){
      if(run?.startsWith(fence)&&!content.slice(run.length).trim())fence=''
    }else if(run)fence=run
    else if(/^<[a-z]/i.test(line))yield match.index+match[0].length-line.length
  }
}

export function receive(source:string,result:Result,css=false):Result {
  if(typeof result==='string'){
    check(has(['limit','markup','style','timeout','unavailable'],result))
    return result
  }
  check(Array.isArray(result)&&result.length<=limits.islands*2+1)
  let offset=0,count=0,size=0
  const budget={nodes:0}
  for(const part of result){
    check(part.start===offset&&Number.isInteger(part.end)&&part.end>offset&&part.end<=source.length)
    if(part.kind==='panel'){
      check(++count<=limits.islands,'limit')
      validateTree(part.root,budget)
      const style:Styling|undefined=part.styling
      if(style){
        check(css&&typeof style.sheet==='string'&&typeof style.loss==='boolean'&&Array.isArray(style.inline),'style')
        size+=bytes(JSON.stringify(style))
        for(const entry of style.inline){
          const [index,key,value,important]=entry
          check(Number.isInteger(index)&&index>=0&&index<limits.nodes&&typeof key==='string'&&typeof value==='string'&&typeof important==='boolean','style')
          Object.freeze(entry)
        }
        Object.freeze(style.inline);Object.freeze(style)
      }
      size+=bytes(envelope(part.root,'pt-BR'))
      check(size<=limits.output,'limit')
    }else check((part.kind==='narrative'||part.kind==='literal'&&(part.reason==='style'||part.reason==='markup'))&&part.text===source.slice(offset,part.end))
    Object.freeze(part)
    offset=part.end
  }
  check(offset===source.length)
  return Object.freeze(result)
}
