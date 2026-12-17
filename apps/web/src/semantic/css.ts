import {generate,parse,tokenize,tokenTypes as T,walk,type Ast} from 'css-tree'
import type {Styling} from './model.ts'

const words=(text:string)=>new Set(text.split(/\s+/))
const functions=words('var calc min max clamp rgb rgba hsl hsla hwb oklch oklab lab lch color color-mix linear-gradient radial-gradient conic-gradient repeating-linear-gradient repeating-radial-gradient repeating-conic-gradient repeat minmax fit-content translate translatex translatey translatez translate3d rotate rotatex rotatey rotatez scale scalex scaley scale3d skew skewx skewy matrix perspective blur brightness contrast drop-shadow grayscale hue-rotate invert opacity saturate sepia cubic-bezier steps inset circle ellipse polygon')
const properties=words('display box-sizing width height min-width min-height max-width max-height aspect-ratio position top bottom left right z-index isolation visibility opacity color accent-color background box-shadow text-shadow line-height letter-spacing word-spacing white-space overflow-wrap word-break vertical-align gap row-gap column-gap order direction writing-mode float clear object-fit transform transform-origin translate scale rotate perspective filter backdrop-filter clip-path content cursor list-style-type table-layout border-collapse border-spacing')
const family=/^(?:background|border|margin|padding|inset|overflow|text|font|flex|grid|align|justify|place|animation|transition|container|outline|column|list-style|block-size|inline-size)(?:-[a-z]+)*$/
const valueNodes=words('Value Function Identifier Number Percentage Dimension Operator Hash String Parentheses Brackets')
const selectorNodes=words('SelectorList Selector TypeSelector ClassSelector IdSelector Combinator PseudoElementSelector PseudoClassSelector AttributeSelector Identifier String Nth AnPlusB')
const pseudos=words('hover active focus focus-visible focus-within first-child last-child only-child first-of-type last-of-type only-of-type nth-child nth-last-child nth-of-type nth-last-of-type empty is where not')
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

function pass(text:string,inline:boolean,maps?:[Map<string,string>,Map<string,string>]){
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
    let nodes=0
    walk(d.value,n=>{
      requireSafe(++nodes<=128&&valueNodes.has(n.type))
      if(n.type==='String')requireSafe(key==='content'||key==='font-family'||key==='font')
      if(n.type==='Identifier')requireSafe(!/^(inherit|revert|revert-layer|url|src|image-set)$/i.test(n.name))
      if(n.type==='Function'){
        const name=n.name.toLowerCase()
        requireSafe(functions.has(name))
        if(name==='var'){
          const ref=n.children.first
          // No chains/cycles or ambient host variables. Reset every referenced name at the host.
          requireSafe(!custom&&ref?.type==='Identifier'&&/^--[\w-]{1,64}$/.test(ref.name))
          if(maps)ref.name='--ot-'+ref.name.slice(2)
          vars.add(ref.name)
        }
        if(name==='repeat')requireSafe(/^repeat\((?:[1-9]|[1-5]\d|6[0-4]|auto-fit|auto-fill),/i.test(generate(n)))
        if(name==='blur')requireSafe(/^blur\((?:\d|[12]\d|3[0-2])px\)$/i.test(generate(n)))
      }
      if(['Number','Percentage','Dimension'].includes(n.type))requireSafe(Math.abs(Number(n.value))<=4096)
    })
    const value=generate(d.value)
    requireSafe(value&& !/[\\{};]/.test(value))
    if(inline)list.push([key,value,!!d.important])
    return key+':'+value+(d.important?'!important':'')+';'
  }
  function rule(node:Ast,frames=false):string{
    requireSafe(++rules<=96)
    if(node.type==='Atrule'){
      requireSafe(!frames&&node.block&&node.prelude&&['keyframes','media','container'].includes(node.name))
      const animation=node.name==='keyframes'
      walk(node.prelude,n=>requireSafe(queryNodes.has(n.type)))
      const prelude=generate(node.prelude)
      if(animation)requireSafe(/^[a-z_][\w-]*$/i.test(prelude))
      return '@'+node.name+' '+prelude+'{'+collect(node.block,n=>rule(n,animation))+'}'
    }
    requireSafe(node.type==='Rule'&&node.prelude.type==='SelectorList')
    if(frames)requireSafe(/^(?:from|to|\d+(?:\.\d+)?%)(?:,(?:from|to|\d+(?:\.\d+)?%))*$/.test(generate(node.prelude)))
    else {
      let count=0
      walk(node.prelude,n=>{
        requireSafe(++count<=48&&selectorNodes.has(n.type))
        if(n.type==='PseudoClassSelector')requireSafe(pseudos.has(n.name))
        if(n.type==='PseudoElementSelector')requireSafe(['before','after','marker','first-letter','first-line'].includes(n.name))
        if(n.type==='AttributeSelector')requireSafe(/^\[(open|scope|aria-label|min|max|value)(?:\]|[~|^$*]?=)/.test(generate(n)))
        if(maps&&(n.type==='ClassSelector'||n.type==='IdSelector')){
          const map=maps[n.type==='ClassSelector'?0:1]
          if(!map.has(n.name))map.set(n.name,'unused'+map.size)
          n.name=map.get(n.name)!
        }
      })
    }
    return generate(node.prelude)+'{'+collect(node.block,declaration)+'}'
  }
  const css=collect(tree,inline?declaration:rule)
  return {css,loss,list,vars}
}

export function compile(blocks:string[],attributes:[number,string][],classes:Map<string,string>,ids:Map<string,string>):Styling{
  let sheet='',loss=false
  const inline:[number,string,string,boolean][]=[],names=new Set<string>()
  function validate(text:string,index?:number){
    try{
      const first=pass(text,index!==undefined,[new Map(classes),new Map(ids)])
      const second=pass(first.css,index!==undefined)
      requireSafe(!second.loss&&first.css===second.css)
      loss||=first.loss
      for(const name of second.vars)names.add(name)
      if(index===undefined)sheet+=second.css
      else for(const [key,value,important] of second.list)inline.push([index,key,value,important])
    }catch{loss=true}
  }
  for(const block of blocks)validate(block)
  for(const [index,text] of attributes)validate(text,index)
  // Trusted reset only. Author selectors never have access to :host.
  if(names.size)sheet=':host{'+[...names].map(name=>name+':initial!important;').join('')+'}'+sheet
  return {sheet,inline,loss}
}
