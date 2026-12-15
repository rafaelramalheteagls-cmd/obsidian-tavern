import {readFileSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {createRequire} from 'node:module'
import {expect,it,vi} from 'vitest'
import {checkSpelling} from '../apps/web/src/spelling-engine.ts'
import {localWriting} from '../apps/web/src/writing-adapter.ts'
import {checkInput,scan,correct,validate,type Check,type Locale,type Result} from '../apps/web/src/spelling.ts'

const web=createRequire(resolve('apps/web/package.json'))
const draft=(text:string,locale:Locale='en-US',dictionary:string[]=[]):Check=>({text,locale,dictionary})
function run(input:Check){
  const dir=dirname(web.resolve({'en-US':'dictionary-en','en-GB':'dictionary-en-gb','pt-BR':'dictionary-pt'}[input.locale]))
  return validate(input,checkSpelling(input,readFileSync(join(dir,'index.aff'),'utf8'),readFileSync(join(dir,'index.dic'),'utf8')))
}

it('checks real VERO accents, decomposed lookups and inflected forms',()=>{
  expect(run(draft('viajnte','pt-BR')).issues[0]?.alternatives[0]).toBe('viajante')
  const result=run(draft('viajantes chegaram atravessávamos coração ônibus voce coracao viajnte','pt-BR'))
  expect(result.issues.map(i=>[i.original,i.alternatives[0]])).toEqual([['voce','você'],['coracao','coração'],['viajnte','viajante']])
})
it('uses different SCOWL dialects without claiming grammar support',()=>{
  const text="She don't know me. We won’t. color colour center centre"
  expect(run(draft(text)).issues.map(i=>i.original)).toEqual(['colour','centre'])
  expect(run(draft(text,'en-GB')).issues.map(i=>i.original)).toEqual(['color','center'])
})
it('protects whole opaque structures and locale words, including multiline RP syntax',()=>{
  const tick=String.fromCharCode(96)
  const text=['/send lantren','  /roll lantren','    lantren','{{macro','lantren','}}',
    '<obs_world>','Place: lantren','</obs_world><obs_time>','Bell: lantren','</obs_time>', 'lantren.invalid',tick.repeat(3)+'js','lantren',tick.repeat(3),
    tick+'inline','lantren'+tick,'[lantren](https://example.invalid)','www.invalid/lantren',
    'AELTHARYN half-elf **lantren**','~~~','lantren'].join('\r\n')
  const result=run(draft(text,'en-US',['Aeltharyn']))
  expect(result.skipped).toBe(true)
  expect(result.issues.map(i=>[i.start,i.alternatives[0]])).toEqual([[text.indexOf('**')+2,'lantern']])
  expect(run(draft('Aeltharyn')).issues[0]?.original).toBe('Aeltharyn')
})
it('applies only exact selected UTF-16 spans in reverse order, preserving mixed scripts and line breaks',()=>{
  const input=draft('🙂 שלום  *knigt*\r\n\tcode\r\n e\u0301 — **freind**  ')
  const result=run(input)
  const changes=new Map(result.issues.filter(i=>['knigt','freind'].includes(i.original)).map(i=>[i.start,i.alternatives[0]!]))
  expect(correct(input,result,changes)).toBe('🙂 שלום  *knight*\r\n\tcode\r\n e\u0301 — **friend**  ')
})
it('rejects malformed ranges, overlapping or unauthorized edits and excessive output',()=>{
  const input=draft('🙂 e\u0301 **knigt**')
  const word=scan(input).words.at(-1)!
  const issue={...word,alternatives:['knight'],category:'spelling',source:'nspell'} as const
  const result={issues:[{...issue}],limited:false,skipped:false} as unknown as Result
  for(const edit of [{start:1},{start:3,end:4,original:'e'},{start:word.start+1},{end:word.end+1},
    {original:'wrong'},{source:'unknown'},{alternatives:['<script>']},{alternatives:['a'.repeat(49)]},
    {alternatives:Array(6).fill('word')}]){
    expect(()=>validate(input,{...result,issues:[{...issue,...edit}]})).toThrow()
  }
  expect(()=>validate(input,{...result,issues:[issue,issue]})).toThrow()
  expect(()=>correct(input,result,new Map([[word.start,'other']]))).toThrow()
  expect(()=>correct(draft(input.text.padEnd(8000)),result,new Map([[word.start,'knight']]))).toThrow('length')
  expect(()=>validate({...input,dictionary:['knigt']},result)).toThrow()
})
it('bounds input, protected names and result counts on real long drafts',()=>{
  for(const invalid of [draft('x'.repeat(8001)),draft('x','en-US',['a b']),draft('x','en-US',Array(101).fill('word')),
    draft('x','../en' as Locale)])expect(()=>checkInput(invalid)).toThrow()
  const result=run(draft('lantren '.repeat(1000)))
  expect(result.limited).toBe(true)
  expect(result.issues).toHaveLength(24)
})
it('terminates the sole request on timeout or cancellation and rejects a forged worker result',async()=>{
  const terminate=vi.fn()
  let reply!:(event:unknown)=>void
  vi.useFakeTimers()
  vi.stubGlobal('Worker',class {
    terminate=terminate
    set onmessage(handler:(event:unknown)=>void){reply=handler}
    postMessage(){}
  })
  try{
    const abort=new AbortController()
    const check=()=>localWriting.check(draft('knigt'),abort.signal)
    const timeout=expect(check()).rejects.toThrow('timeout')
    await vi.advanceTimersByTimeAsync(10000)
    await timeout
    const bad=check()
    reply({data:{issues:[{start:-1}],skipped:false,limited:false}})
    await expect(bad).rejects.toThrow('failed')
    const pending=check()
    abort.abort()
    await expect(pending).rejects.toThrow('cancelled')
    await expect(check()).rejects.toThrow()
    expect(terminate).toHaveBeenCalledTimes(3)
    expect(vi.getTimerCount()).toBe(0)
  }finally{vi.unstubAllGlobals();vi.useRealTimers()}
})
