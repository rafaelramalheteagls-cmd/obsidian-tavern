import {generate,parse,tokenize,tokenTypes as T,walk,type Ast} from 'css-tree'
import type {Styling} from './model.ts'

const words=(text:string)=>new Set(text.split(/\s+/))
const functions=words('var calc min max clamp rgb rgba hsl hsla hwb oklch oklab lab lch color color-mix linear-gradient radial-gradient conic-gradient repeating-linear-gradient repeating-radial-gradient repeating-conic-gradient repeat minmax fit-content translate translatex translatey translatez translate3d rotate rotatex rotatey rotatez scale scalex scaley scale3d skew skewx skewy matrix perspective blur brightness contrast drop-shadow grayscale hue-rotate invert opacity saturate sepia cubic-bezier steps inset circle ellipse polygon')
const properties=words('display box-sizing width height min-width min-height max-width max-height aspect-ratio position top bottom left right z-index isolation visibility opacity color accent-color background box-shadow text-shadow line-height letter-spacing word-spacing white-space overflow-wrap word-break vertical-align gap row-gap column-gap order direction writing-mode float clear object-fit transform transform-origin translate scale rotate perspective filter backdrop-filter clip-path content cursor list-style-type table-layout border-collapse border-spacing fill fill-opacity stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset')
const family=/^(?:background|border|margin|padding|inset|overflow|text|font|flex|grid|align|justify|place|animation|transition|container|outline|column|list-style|block-size|inline-size)(?:-[a-z]+)*$/
const valueNodes=words('Value Function Identifier Number Percentage Dimension Operator Hash String Parentheses Brackets')
const selectorNodes=words('SelectorList Selector NestingSelector TypeSelector ClassSelector IdSelector Combinator PseudoElementSelector PseudoClassSelector AttributeSelector Identifier String Nth AnPlusB')
const pseudos=words('hover active focus focus-visible focus-within first-child last-child only-child first-of-type last-of-type only-of-type nth-child nth-last-child nth-of-type nth-last-of-type empty is where not has')
const queryNodes=words('AtrulePrelude MediaQueryList MediaQuery Condition Feature Identifier Dimension Number Percentage Ratio')
function requireSafe(ok:unknown):asserts ok {if(!ok)throw Error('unsupported')}

function read(text:string,context:string){
  requireSafe(!/[\\\0]/.test(text))
  let depth=0,count=0
  tokenize(text,type=>{
    requireSafe(++count<=4096)
    if([T.Function,T.LeftParenthesis,T.LeftCurlyBracket,T.LeftSquareBracket].includes(type))requireSafe(++depth<=16)
    if([T.RightParenthesis,T.RightCurlyBracket,T.RightSquareBracket].includes(type))requireSafe(--depth>=0)
  })
  requireSafe(depth===0)
  return parse(text,{context,parseCustomProperty:true})
}

const timing=words('ease linear ease-in ease-out ease-in-out step-start step-end infinite normal reverse alternate alternate-reverse forwards backwards both running paused auto')
const reserved=words('none initial unset default inherit revert revert-layer')
type Dependencies=Map<string,string[][]>

// Count repeated references too, including fallback branches and inline overrides.
// Take the worst definition across the cascade without expanding any token stream.
function bounded(graph:Dependencies){
  const memo=new Map<string,{depth:number;cost:number}>(),active=new Set<string>()
  function visit(key:string):{depth:number;cost:number}{
    requireSafe(!active.has(key)&&active.size<12)
    const known=memo.get(key)
    if(known)return known
    active.add(key)
    let depth=1,cost=1
    for(const refs of graph.get(key)??[]){
      let total=1
      for(const ref of refs){
        const child=visit(ref)
        depth=Math.max(depth,1+child.depth)
        total+=child.cost
        requireSafe(depth<=12&&total<=128)
      }
      cost=Math.max(total,cost)
    }
    active.delete(key)
    memo.set(key,{depth,cost})
    return {depth,cost}
  }
  for(const key of graph.keys())visit(key)
}

function pass(text:string,inline:boolean,prefix:string,maps?:[Map<string,string>,Map<string,string>],graph?:Dependencies){
  let loss=false,rules=0,declarations=0
  const vars=new Set<string>()
  const tree=read(text,inline?'declarationList':'stylesheet')
  const list:[string,string,boolean][]=[]
  function collect(parent:Ast,emit:(node:Ast)=>string){
    const out:string[]=[]
    for(const child of parent.children){
      try{out.push(emit(child))}catch{loss=true}
    }
    return out.join('')
  }
  function declaration(d:Ast){
    requireSafe(++declarations<=192&&d.type==='Declaration'&&d.value.type==='Value')
    const custom=d.property.startsWith('--')
    let key=custom?d.property:d.property.toLowerCase()
    if(custom){
      requireSafe(/^--[\w-]{1,64}$/.test(key))
      if(maps)key='--ot-'+key.slice(2)
      vars.add(key)
    }else requireSafe(properties.has(key)||family.test(key))
    requireSafe(!d.important||d.important===true||String(d.important).toLowerCase()==='important')
    const refs:string[]=[]
    const animation=key==='animation'||key==='animation-name'
    if(animation&&maps)for(const token of d.value.children){
      if(token.type!=='Identifier')continue
      const word=token.name.toLowerCase()
      if(reserved.has(word)||key==='animation'&&timing.has(word))continue
      requireSafe(/^[a-z_][\w-]*$/i.test(token.name)&&!timing.has(word))
      token.name=prefix+token.name
    }
    let nodes=0
    walk(d.value,n=>{
      requireSafe(++nodes<=128&&valueNodes.has(n.type))
      if(n.type==='String')requireSafe(key==='content'||key==='font-family'||key==='font')
      if(n.type==='Identifier')requireSafe(!(custom?/^(inherit|revert|revert-layer|url|src|image-set)$/i:/^(revert|revert-layer|url|src|image-set)$/i).test(n.name))
      if(n.type==='Function'){
        const name=n.name.toLowerCase()
        requireSafe(functions.has(name))
        if(name==='var'){
          const ref=n.children.first
          requireSafe(!animation&&ref?.type==='Identifier'&&/^--[\w-]{1,64}$/.test(ref.name))
          if(maps)ref.name='--ot-'+ref.name.slice(2)
          refs.push(ref.name)
          vars.add(ref.name)
        }
        if(name==='repeat')requireSafe(/^repeat\((?:[1-9]|[1-5]\d|6[0-4]|auto-fit|auto-fill),/i.test(generate(n)))
        if(name==='blur')requireSafe(/^blur\((?:\d|[12]\d|3[0-2])px\)$/i.test(generate(n)))
      }
      if(['Number','Percentage','Dimension'].includes(n.type))requireSafe(Math.abs(Number(n.value))<=4096)
    })
    const value=generate(d.value)
    requireSafe(value&& !/[\\{};]/.test(value))
    if(custom&&graph){
      if(!graph.has(key))graph.set(key,[])
      graph.get(key)!.push(refs)
    }
    if(inline)list.push([key,value,!!d.important])
    return key+':'+value+(d.important?'!important':'')+';'
  }
  function mapped(name:string,id:boolean){
    if(!maps)return name
    const map=maps[id?1:0]
    if(!map.has(name))map.set(name,'unused'+map.size)
    return map.get(name)!
  }
  function attribute(n:Ast){
    const attr=generate(n)
    if(/^\[(open|scope|aria-label|min|max|value)(?:\]|[~|^$*]?=)/.test(attr))return
    requireSafe(/^\[(class|id)(?:\]|[~=])/.test(attr)&&!n.flags)
    if(!n.matcher)return
    const id=attr.startsWith('[id')
    requireSafe(n.matcher==='='||!id&&n.matcher==='~=')
    const string=n.value.type==='String'
    const names=String(string?n.value.value:n.value.name).split(' ')
    requireSafe(names.length<=8&&(names.length===1||!id&&n.matcher==='='))
    const value=names.map(name=>{
      requireSafe(/^[a-z_-][\w-]{0,63}$/i.test(name))
      return mapped(name,id)
    }).join(' ')
    if(string)Object.assign(n.value,{value})
    else n.value.name=value
  }
  function rule(node:Ast,frames=false,depth=0):string{
    requireSafe(++rules<=96)
    if(node.type==='Atrule'){
      if(node.name==='layer'){
        requireSafe(!frames&&!depth&&node.prelude)
        const name=generate(node.prelude)
        requireSafe(/^[a-z_][\w.-]*(?:,[a-z_][\w.-]*)*$/i.test(name))
        requireSafe(!node.block||!name.includes(','))
        return '@layer '+name+(node.block?'{'+collect(node.block,n=>rule(n))+'}':';')
      }
      requireSafe(!depth&&!frames&&node.block&&node.prelude&&['keyframes','media','container'].includes(node.name))
      const animation=node.name==='keyframes'
      walk(node.prelude,n=>requireSafe(queryNodes.has(n.type)))
      let prelude=generate(node.prelude)
      if(animation){
        requireSafe(/^[a-z_][\w-]*$/i.test(prelude)&&!timing.has(prelude.toLowerCase())&&!reserved.has(prelude.toLowerCase()))
        if(maps)prelude=prefix+prelude
      }
      return '@'+node.name+' '+prelude+'{'+collect(node.block,n=>rule(n,animation))+'}'
    }
    requireSafe(node.type==='Rule'&&node.prelude.type==='SelectorList')
    if(frames)requireSafe(/^(?:from|to|\d+(?:\.\d+)?%)(?:,(?:from|to|\d+(?:\.\d+)?%))*$/.test(generate(node.prelude)))
    else {
      let count=0,has=0,anchors=0
      walk(node.prelude,n=>{
        requireSafe(++count<=48&&selectorNodes.has(n.type))
        if(n.type==='NestingSelector')requireSafe(depth>0&&++anchors<=2)
        if(n.type==='PseudoClassSelector'){
          requireSafe(pseudos.has(n.name))
          if(n.name==='has')requireSafe(++has<=1)
        }
        if(n.type==='PseudoElementSelector')requireSafe(['before','after','marker','first-letter','first-line'].includes(n.name))
        if(n.type==='AttributeSelector')attribute(n)
        if(n.type==='ClassSelector'||n.type==='IdSelector')n.name=mapped(n.name,n.type==='IdSelector')
      })
    }
    return generate(node.prelude)+'{'+collect(node.block,n=>{
      if(n.type==='Declaration')return declaration(n)
      requireSafe(!frames&&depth<3&&n.type==='Rule')
      return rule(n,false,depth+1)
    })+'}'
  }
  const css=collect(tree,inline?declaration:rule)
  return {css,loss,list,vars}
}

export function compile(blocks:string[],attributes:[number,string][],classes:Map<string,string>,ids:Map<string,string>,panel=0):Styling{
  const prefix='ot'+panel+'-',graph:Dependencies=new Map()
  let sheet='',loss=false
  const inline:[number,string,string,boolean][]=[],names=new Set<string>()
  function validate(text:string,index?:number){
    try{
      const first=pass(text,index!==undefined,prefix,[new Map(classes),new Map(ids)])
      const second=pass(first.css,index!==undefined,prefix,undefined,graph)
      requireSafe(!second.loss&&first.css===second.css)
      loss||=first.loss
      for(const name of second.vars)names.add(name)
      if(index===undefined)sheet+=second.css
      else for(const [key,value,important] of second.list)inline.push([index,key,value,important])
    }catch{loss=true}
  }
  for(const block of blocks)validate(block)
  for(const [index,text] of attributes)validate(text,index)
  try{bounded(graph)}catch{return {sheet:'',inline:[],loss:true}}
  // Trusted reset only. Author selectors never have access to :host.
  if(names.size)sheet=':host{'+[...names].map(name=>name+':initial!important;').join('')+'}'+sheet
  return {sheet,inline,loss}
}
