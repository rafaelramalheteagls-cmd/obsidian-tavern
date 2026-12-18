// Linear-time matcher for untrusted lorebook activation keys. It never runs imported patterns on the native
// backtracking engine: the pattern is parsed into an NFA and simulated (Pike VM), so the work is bounded by
// text length × program size. Native RegExp only validates syntax and tests single characters against one atom.
// Backreferences, lookaround and inline modifiers are rejected as unsupported instead of approximated.

type Test=(char:string)=>boolean
type Node=
  |{t:'char';test:Test}
  |{t:'assert';kind:'^'|'$'|'b'|'B'}
  |{t:'seq';items:Node[]}
  |{t:'alt';items:Node[]}
  |{t:'rep';node:Node;min:number;max:number}
type Op=
  |{op:'char';test:Test}
  |{op:'assert';kind:'^'|'$'|'b'|'B'}
  |{op:'split';a:number;b:number}
  |{op:'jmp';to:number}
  |{op:'match'}

export type LoreRegex={readonly program:readonly Op[];readonly unicode:boolean;readonly multiline:boolean;readonly word:Test}
export class UnsupportedRegex extends Error {}

const programLimit=4096,repeatLimit=256,atomLimit=512,buildLimit=32768
const atomMemoLimit=128,scopeMemoLimit=8192
// A scope belongs to one projection only. No cross-session or process-wide user pattern cache.
export function regexScope(){
  return {programs:new Map<string,LoreRegex|null>(),memoEntries:0}
}
const unsupported=():never=>{throw new UnsupportedRegex('unsupported-regex')}

/** SillyTavern syntax: `/pattern/flags`, with no unescaped slash inside the pattern. */
export function regexKey(key:string){
  const match=/^\/([\w\W]+?)\/([gimsuy]*)$/.exec(key)
  if(!match||/(^|[^\\])\//.test(match[1]!))return null
  return {source:match[1]!.replace('\\/','/'),flags:match[2]!}
}

export function compileRegex(source:string,flags:string,scope=regexScope(),charge:(n:number)=>void=()=>{}):LoreRegex{
  const normalized=[...new Set(flags.replace(/[gy]/g,''))].sort().join('')
  const key=normalized+'\0'+source
  const cached=scope.programs.get(key)
  if(cached===null)return unsupported()
  if(cached)return cached
  try{
    const program=compile(source,normalized,scope,charge)
    scope.programs.set(key,program)
    return program
  }catch(error){
    if(error instanceof UnsupportedRegex)scope.programs.set(key,null)
    throw error
  }
}

function compile(source:string,flags:string,scope:ReturnType<typeof regexScope>,charge:(n:number)=>void):LoreRegex{
  // Activation is an unanchored boolean search unless the pattern anchors itself.
  if(!/^[imsu]*$/.test(flags)||source.length>1024)unsupported()
  try{new RegExp(source,flags)}catch{unsupported()}
  const unicode=flags.includes('u'),atomFlags=flags.replace('m','')
  // Capture and named-group counts decide, as Annex B does outside u mode, whether \N is a backreference
  // (unsupported) or a legacy octal / identity escape, and whether \k is an escape or a plain 'k'.
  let captures=0,named=false
  for(let i=0,inClass=false;i<source.length;i++){
    const c=source[i]
    if(c==='\\'){i++;continue}
    if(inClass){if(c===']')inClass=false;continue}
    if(c==='[')inClass=true
    else if(c==='('&&source[i+1]!=='?')captures++
    else if(c==='('&&source.startsWith('?<',i+1)&&source[i+3]!=='='&&source[i+3]!=='!'){captures++;named=true}
  }
  let at=0,atoms=0
  const cache=new Map<string,Test>()
  function atom(raw:string):Test{
    if(++atoms>atomLimit)unsupported()
    const known=cache.get(raw)
    if(known)return known
    const native=new RegExp('^(?:'+raw+')$',atomFlags),seen=new Map<string,boolean>()
    const test=(char:string)=>{
      let hit=seen.get(char)
      if(hit===undefined){
        hit=native.test(char)
        if(seen.size<atomMemoLimit&&scope.memoEntries<scopeMemoLimit){
          seen.set(char,hit)
          scope.memoEntries++
        }
      }
      return hit
    }
    cache.set(raw,test)
    return test
  }
  const peek=()=>source[at]
  function codePoint(){
    const point=unicode?source.codePointAt(at)!:source.charCodeAt(at)
    const text=String.fromCodePoint(point)
    at+=text.length
    return text
  }
  function escape():Node{
    const start=at
    at++ // backslash
    const c=source[at]
    if(c===undefined)unsupported()
    if(c==='b'||c==='B'){at++;return {t:'assert',kind:c}}
    if(/[0-9]/.test(c!)){
      const digits=/^[0-9]+/.exec(source.slice(at))![0]
      if(c==='0'&&!/[0-9]/.test(source[at+1]??''))at++ // NUL
      else if(unicode||c!=='0'&&captures>0&&Number(digits)<=captures)unsupported() // backreference
      else if(c==='8'||c==='9')at++ // identity escape
      else{
        // Legacy octal: one digit, two, or three when the first is 0-3 (Annex B LegacyOctalEscapeSequence).
        let end=at+1
        if(/[0-7]/.test(source[end]??'')){end++;if(c!<='3'&&/[0-7]/.test(source[end]??''))end++}
        at=end
      }
      return {t:'char',test:atom(source.slice(start,at))}
    }
    if(c==='k'&&(unicode||named))unsupported()
    // In u mode an escaped surrogate pair is one code point, as the text is split by code points.
    if(unicode&&c==='u'&&/^u[dD][89abAB][0-9a-fA-F]{2}\\u[dD][c-fC-F][0-9a-fA-F]{2}/.test(source.slice(at))){
      at+=11
      return {t:'char',test:atom(source.slice(start,at))}
    }
    if((c==='p'||c==='P')&&unicode){
      const end=source.indexOf('}',at)
      if(end<0)unsupported()
      at=end+1
    }else if(c==='x'&&/^[0-9a-fA-F]{2}/.test(source.slice(at+1)))at+=3
    else if(c==='u'&&unicode&&source[at+1]==='{'){
      const end=source.indexOf('}',at)
      if(end<0)unsupported()
      at=end+1
    }else if(c==='u'&&/^[0-9a-fA-F]{4}/.test(source.slice(at+1)))at+=5
    else if(c==='c'&&/^[a-zA-Z]/.test(source.slice(at+1)))at+=2
    else codePoint()
    return {t:'char',test:atom(source.slice(start,at))}
  }
  function charClass():Node{
    const start=at
    at++
    if(peek()==='^')at++
    // Outside u mode `[]` and `[^]` are valid; a leading `]` closes the class.
    while(at<source.length&&source[at]!==']'){
      // The whole class is tested natively, where digits are octal escapes and never backreferences.
      if(source[at]==='\\'){
        if(source[at+1]===undefined)unsupported()
        at+=2
      }else at++
    }
    if(source[at]!==']')unsupported()
    at++
    return {t:'char',test:atom(source.slice(start,at))}
  }
  function group():Node{
    at++
    if(peek()==='?'){
      const next=source.slice(at,at+3)
      if(next.startsWith('?:'))at+=2
      else if(next.startsWith('?<')&&next!=='?<='&&next!=='?<!'){
        const end=source.indexOf('>',at)
        if(end<0)unsupported()
        at=end+1
      }else unsupported() // lookaround and inline modifiers
    }
    const inner=alternation()
    if(peek()!==')')unsupported()
    at++
    return inner
  }
  function quantifier(node:Node):Node{
    let min:number,max:number
    const c=peek()
    if(c==='*'){min=0;max=Infinity;at++}
    else if(c==='+'){min=1;max=Infinity;at++}
    else if(c==='?'){min=0;max=1;at++}
    else if(c==='{'){
      const counted=/^\{(\d+)(,(\d*))?\}/.exec(source.slice(at))
      if(!counted)return node
      min=Number(counted[1]);max=counted[2]===undefined?min:counted[3]===''?Infinity:Number(counted[3])
      at+=counted[0].length
    }else return node
    if(peek()==='?')at++ // laziness does not change whether a match exists
    if(node.t==='assert')return min===0?{t:'seq',items:[]}:node
    if(min>repeatLimit||max!==Infinity&&max>repeatLimit)unsupported()
    // Captures are not exposed and backreferences are unsupported. A truly
    // empty expression or a zero repetition does not need to be expanded.
    if(max===0||node.t==='seq'&&!node.items.length)return {t:'seq',items:[]}
    return {t:'rep',node,min,max}
  }
  function term():Node{
    const c=peek()!
    let node:Node
    if(c==='(')node=group()
    else if(c==='[')node=charClass()
    else if(c==='\\'&&!unicode&&source[at+1]==='c'&&!/[a-zA-Z]/.test(source[at+2]??'')){
      // Annex B: a backslash before a 'c' without a control letter is a literal backslash; the 'c' follows as its own atom.
      at++
      return {t:'char',test:atom('\\\\')}
    }
    else if(c==='\\')node=escape()
    else if(c==='^'||c==='$'){at++;node={t:'assert',kind:c}}
    else if(c==='.'){at++;node={t:'char',test:atom('.')}}
    else{
      const start=at
      codePoint()
      node={t:'char',test:atom(source.slice(start,at).replace(/[\\^$.*+?()[\]{}|/]/g,'\\$&'))}
    }
    return quantifier(node)
  }
  function sequence():Node{
    const items:Node[]=[]
    while(at<source.length&&peek()!=='|'&&peek()!==')'){
      const node=term()
      if(node.t!=='seq'||node.items.length)items.push(node)
    }
    if(items.length===1)return items[0]!
    return {t:'seq',items}
  }
  function alternation():Node{
    const items=[sequence()]
    while(peek()==='|'){at++;items.push(sequence())}
    if(items.every(item=>item.t==='seq'&&!item.items.length))return {t:'seq',items:[]}
    return items.length===1?items[0]!:{t:'alt',items}
  }
  const tree=alternation()
  if(at!==source.length)unsupported()

  const program:Op[]=[]
  const emit=(op:Op)=>{
    if(program.length>=programLimit)unsupported()
    program.push(op)
    return program.length-1
  }
  let visits=0
  function build(node:Node){
    charge(1)
    if(++visits>buildLimit)unsupported()
    switch(node.t){
      case 'char':emit({op:'char',test:node.test});break
      case 'assert':emit({op:'assert',kind:node.kind});break
      case 'seq':for(const item of node.items)build(item);break
      case 'alt':{
        const exits:number[]=[]
        node.items.forEach((item,index)=>{
          if(index===node.items.length-1){build(item);return}
          const split=emit({op:'split',a:0,b:0})
          ;(program[split] as {a:number}).a=program.length
          build(item)
          exits.push(emit({op:'jmp',to:0}))
          ;(program[split] as {b:number}).b=program.length
        })
        for(const exit of exits)(program[exit] as {to:number}).to=program.length
        break
      }
      case 'rep':{
        for(let i=0;i<node.min;i++)build(node.node)
        if(node.max===Infinity){
          const split=emit({op:'split',a:0,b:0})
          ;(program[split] as {a:number}).a=program.length
          build(node.node)
          emit({op:'jmp',to:split})
          ;(program[split] as {b:number}).b=program.length
        }else{
          const exits:number[]=[]
          for(let i=node.min;i<node.max;i++){
            const split=emit({op:'split',a:0,b:0})
            exits.push(split)
            ;(program[split] as {a:number}).a=program.length
            build(node.node)
          }
          for(const exit of exits)(program[exit] as {b:number}).b=program.length
        }
      }
    }
  }
  build(tree)
  emit({op:'match'})
  const word=atom(unicode&&flags.includes('i')?'\\w':'[A-Za-z0-9_]')
  return {program,unicode,multiline:flags.includes('m'),word}
}

const lineBreak=(char:string|undefined)=>char==='\n'||char==='\r'||char==='\u2028'||char==='\u2029'

/** Returns whether the pattern occurs in the text. `charge` receives the simulated thread steps. */
export function testRegex(regex:LoreRegex,text:string,charge:(steps:number)=>void){
  const {program,multiline,word}=regex
  const units=regex.unicode?Array.from(text):text.split('')
  const size=program.length
  const marks=new Int32Array(size).fill(-1)
  let current:number[]=[],next:number[]=[],stamp=0,steps=0
  const isWord=(char:string|undefined)=>char!==undefined&&word(char)
  function add(list:number[],start:number,position:number){
    const stack=[start]
    while(stack.length){
      const pc=stack.pop()!
      if(marks[pc]===stamp)continue
      marks[pc]=stamp
      steps++
      const op=program[pc]!
      switch(op.op){
        case 'jmp':stack.push(op.to);break
        case 'split':stack.push(op.b,op.a);break
        case 'assert':{
          const before=units[position-1],after=units[position]
          const ok=op.kind==='^'?position===0||multiline&&lineBreak(before):
            op.kind==='$'?position===units.length||multiline&&lineBreak(after):
            (isWord(before)!==isWord(after))===(op.kind==='b')
          if(ok)stack.push(pc+1)
          break
        }
        default:list.push(pc)
      }
    }
  }
  try{
    add(current,0,0)
    for(let position=0;;position++){
      if(current.some(pc=>program[pc]!.op==='match'))return true
      const char=units[position]
      if(char===undefined)return false
      stamp++
      next=[]
      for(const pc of current){
        const op=program[pc]!
        if(op.op==='char'&&op.test(char))add(next,pc+1,position+1)
      }
      // Unanchored search: a new thread starts at every position; marks deduplicate it against survivors.
      add(next,0,position+1)
      current=next
      if(steps>65536){charge(steps);steps=0}
    }
  }finally{charge(steps)}
}
