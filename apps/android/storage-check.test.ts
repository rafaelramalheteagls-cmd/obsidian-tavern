import {describe,expect,test} from 'vitest'
import {describeFile,examine,judge,openingProblem,type Stored,type Trace} from './src/worker/storage-check.ts'
import {recoveryText,type Problem} from './src/recovery.ts'

const file=(name:string,kind:Stored['kind']='database',change:Partial<Stored>={}):Stored=>({name,kind,data:true,kept:true,...change})
const library=file('/tavern.sqlite3'),settings=file('/files.sqlite3'),free=file('','other',{data:false})
const nothing={note:null,copies:[],folders:[],remains:false},note:Trace={...nothing,note:{chats:3,opened:1}}
const state=(files:Stored[],trace:Trace=nothing,earlier=false)=>judge(examine(files),trace,earlier)

describe('what the storage tells before it is opened',()=>{
  test('a first installation, a used one and an empty library open without a question',()=>{
    expect(state([])).toBeNull()
    expect(state([free,free])).toBeNull()
    expect(state([library,settings,free],note)).toBeNull()
    // An app from before the note, and one stopped in the middle of its first start.
    expect(state([library,settings,free])).toBeNull()
    expect(state([settings,free])).toBeNull()
    // The end of a save leaves a journal without a name; a stopped save leaves one with it.
    expect(state([library,settings,file('','journal',{kept:false}),file('/tavern.sqlite3-journal','journal')],note)).toBeNull()
  })
  test('any sign of an earlier library stops an empty start',()=>{
    for(const trace of [note,{...nothing,copies:['a']},{...nothing,folders:['content://x']},{...nothing,remains:true}] as Trace[]){
      expect(state([],trace)).toBe('lost')
      expect(state([free,settings],trace)).toBe('lost')
      expect(state([file('/tavern.sqlite3','other',{data:false}),settings],trace)).toBe('lost')
    }
    expect(state([],nothing,true)).toBe('lost')
    expect(state([],null)).toBe('unavailable')
  })
  test('files that the SQLite library would empty or miss are never opened',()=>{
    expect(state([file('','database',{kept:false}),settings])).toBe('damaged')
    expect(state([library,settings,file('','database',{kept:false})])).toBe('damaged')
    expect(state([file('/tbvern.sqlite3'),settings])).toBe('damaged')
    expect(state([file('','other',{kept:false}),settings])).toBe('damaged')
    expect(state([library,library,settings])).toBe('damaged')
    expect(state([library],note)).toBe('settings')
  })
  test('a header is read as the SQLite library reads it',()=>{
    const bytes=new Uint8Array(4112)
    bytes.set(new TextEncoder().encode('/tavern.sqlite3'));bytes.set(new TextEncoder().encode('SQLite format 3\0'),4096)
    new DataView(bytes.buffer).setUint32(512,0x186)
    expect(describeFile(9000,bytes)).toEqual(library)
    expect(describeFile(4096,bytes.subarray(0,4096))).toEqual({name:'/tavern.sqlite3',data:false,kept:true,kind:'other'})
    new DataView(bytes.buffer).setUint32(512,0x8)
    expect(describeFile(9000,bytes).kept).toBe(false)
    bytes.fill(0,0,4096)
    expect(describeFile(9000,bytes)).toEqual({name:'',data:true,kept:false,kind:'database'})
    expect(describeFile(0,new Uint8Array())).toMatchObject({name:'',data:false,kept:true})
  })
  test('errors while opening',()=>{
    expect(openingProblem(new DOMException('held','NoModificationAllowedError'))).toBe('blocked')
    expect(openingProblem(new DOMException('gone','InvalidStateError'))).toBe('unavailable')
    expect(openingProblem(Error('SQLITE_IOERR: disk'))).toBe('unavailable')
    expect(openingProblem(Error('unsupported-version'))).toBe('newer')
    for(const message of ['SQLITE_NOTADB: file is not a database','integrity','invalid-root'])expect(openingProblem(Error(message))).toBe('damaged')
  })
})
test('every message exists in both languages, and only a lost or damaged library offers to start again',()=>{
  for(const kind of ['blocked','unavailable','lost','damaged','settings','newer','space','failed'] as const){
    const problem:Problem={kind,detail:'',chats:2,opened:Date.UTC(2026,11,26,12),copies:0,newest:null}
    const en=recoveryText(problem,'en'),pt=recoveryText(problem,'pt-BR')
    expect(en.lines).toHaveLength(pt.lines.length)
    expect(new Set([...en.lines,...pt.lines,en.title,pt.title]).size).toBe(en.lines.length*2+2)
    expect(en.choice?.choice).toBe(kind==='settings'?'continue':kind==='lost'||kind==='damaged'?'fresh':undefined)
  }
  const lost:Problem={kind:'lost',detail:'',chats:15,opened:Date.UTC(2026,11,26,12),copies:0,newest:null}
  expect(recoveryText(lost,'pt-BR').lines.join(' ')).toMatch(/15 conversas.*26 de dezembro de 2026.*Nenhuma cópia automática/)
  expect(recoveryText({...lost,copies:2,newest:'2026-12-25'},'en').lines.join(' ')).toContain('2 automatic copies on this phone, the newest from December 25, 2026')
})
