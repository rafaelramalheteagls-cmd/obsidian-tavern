import {parse,walk,generate,tokenize,tokenTypes as T} from '../../.tmp/css-probe/tree.mjs'
import {classes} from './card.mjs'

// Temporary fixture coverage. No raw pass-through for unsupported CSS.
const properties = new Set(`--jade color background border border-radius padding font display
 align-items justify-content gap letter-spacing margin position overflow content top right text-shadow
 animation opacity font-size grid-template-columns white-space margin-top height width border-top
 padding-top font-weight cursor transition flex transform filter`.split(/\s+/))
const nodes = new Set(`StyleSheet Rule SelectorList Selector ClassSelector Block Declaration Value Hash
 Function Dimension Operator Identifier Combinator Number Percentage PseudoElementSelector String
 Atrule AtrulePrelude TypeSelector PseudoClassSelector MediaQueryList MediaQuery Condition Feature`.split(/\s+/))
function check(ok){if(!ok)throw Error('unsupported or unsafe stylesheet')}

function validate(css,project){
  check(typeof css==='string' && css.length<=4096 && new TextEncoder().encode(css).length<=4096 && !/[\\<\0]/.test(css))
  let depth=0,count=0,rules=0,decls=0
  tokenize(css,type=>{
    check(++count<=2048)
    if([T.Function,T.LeftParenthesis,T.LeftCurlyBracket,T.LeftSquareBracket].includes(type))check(++depth<=12)
    if([T.RightParenthesis,T.RightCurlyBracket,T.RightSquareBracket].includes(type))check(--depth>=0)
  })
  check(depth===0)
  const ast=parse(css,{parseCustomProperty:true,onParseError(){check(false)}})
  walk(ast,n=>{
    check(nodes.has(n.type))
    switch(n.type){
      case 'Rule': check(++rules<=48);break
      case 'Atrule':
        check(++rules<=48 && n.block && n.prelude && ['@keyframes glow','@media (max-width:520px)','@media (prefers-reduced-motion:reduce)']
          .includes('@'+n.name+' '+generate(n.prelude)));break
      case 'Selector': check(n.children.size<=10);break
      case 'ClassSelector': {
        const i=classes.indexOf(n.name)
        if(project){check(i>=0);n.name='c'+i}
        else check(classes.some((_,j)=>n.name==='c'+j))
        break
      }
      case 'TypeSelector': check(['p','h2','summary','span','strong','from','to'].includes(n.name));break
      case 'PseudoClassSelector':
        check(!n.children && ['last-child','last-of-type','hover','focus-visible'].includes(n.name));break
      case 'PseudoElementSelector':check(n.name==='before'&&!n.children);break
      case 'Declaration':
        check(++decls<=128 && properties.has(n.property) && !n.important)
        if(n.property==='--jade')check(/^#[a-f\d]{6}$/i.test(generate(n.value)))
        if(n.property==='position')check(['relative','absolute'].includes(generate(n.value)))
        if(n.property==='grid-template-columns')check(['1fr','1fr 1fr'].includes(generate(n.value)))
        break
      case 'Function':
        check(['radial-gradient','linear-gradient','rotate','drop-shadow','var'].includes(n.name))
        if(n.name==='var')check(generate(n)==='var(--jade)')
        break
      case 'String':check(n.value==='✦');break
      case 'Number':case 'Percentage':case 'Dimension':
        check(Math.abs(Number(n.value))<=1024)
        if(n.type==='Dimension')check(['deg','px','fr','s','ms'].includes(n.unit))
    }
  })
  return generate(ast)
}
export function compile(css){
  const output=validate(css,true)
  check(validate(output,false)===output)
  return output
}
