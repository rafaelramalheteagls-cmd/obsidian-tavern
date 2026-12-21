import {expect,test} from 'vitest'
import {existsSync,readFileSync} from 'node:fs'
import {dirname,relative,resolve} from 'node:path'
import {parseSync} from 'oxc-parser'

// The Android app bundles the host composition (apps/server/src/host.ts) and everything it imports.
// Walk that import graph and require Web APIs only: no Node built-ins, no Node globals, no desktop adapters.
const root=resolve(import.meta.dirname,'..')
const packageEntry=(spec:string)=>{
  const [,name,...rest]=spec.split('/')
  const dir=[resolve(root,'packages',name!),resolve(root,'apps',name!)].find(candidate=>existsSync(resolve(candidate,'package.json')))!
  const manifest=JSON.parse(readFileSync(resolve(dir,'package.json'),'utf8')) as {exports?:string|Record<string,string>;main?:string}
  const key=rest.length?'./'+rest.join('/'):'.'
  const target=typeof manifest.exports==='string'?(key==='.'?manifest.exports:undefined):manifest.exports?.[key]
  if(!target)throw Error('unresolved '+spec)
  return resolve(dir,target)
}
/** Third-party packages the shared host may use; each must run in a WebView. */
const thirdParty=new Set(['zod','@sqlite.org'])

function graph(entry:string){
  const seen=new Set<string>(),bare=new Set<string>(),problems:string[]=[]
  const queue=[entry]
  while(queue.length){
    const file=queue.pop()!
    if(seen.has(file))continue
    seen.add(file)
    const source=readFileSync(file,'utf8')
    const ast=parseSync(file,source)
    const name=relative(root,file).replaceAll('\\','/')
    const visit=(node:unknown,parent?:{type?:string;computed?:boolean},key?:string):void=>{
      if(!node||typeof node!=='object')return
      const n=node as {type?:string;source?:{value?:unknown};importKind?:string;exportKind?:string;name?:string;callee?:{type?:string;name?:string}}
      const typeOnly=n.importKind==='type'||n.exportKind==='type'
      if((n.type==='ImportDeclaration'||n.type==='ImportExpression'||(n.type?.startsWith('Export')&&n.source))&&!typeOnly){
        const spec=n.source?.value
        if(typeof spec!=='string')problems.push(name+': dynamic import')
        else if(spec.startsWith('node:'))problems.push(name+': '+spec)
        else if(spec.startsWith('.'))queue.push(resolve(dirname(file),spec))
        else if(spec.startsWith('@tavern/'))queue.push(packageEntry(spec))
        else bare.add(spec.split('/')[0]!)
      }
      // Property and member names (such as a method called `require`) are not references to the global.
      const named=key==='key'&&!parent?.computed||key==='property'&&parent?.type==='MemberExpression'&&!parent.computed
      if(n.type==='Identifier'&&!named&&(n.name==='Buffer'||n.name==='process'||n.name==='__dirname'||n.name==='__filename'))
        problems.push(name+': '+n.name)
      if(n.type==='CallExpression'&&n.callee?.type==='Identifier'&&n.callee.name==='require')problems.push(name+': require')
      for(const [field,value] of Object.entries(node))
        if(Array.isArray(value))value.forEach(item=>visit(item,n as {type?:string},field))
        else visit(value,n as {type?:string;computed?:boolean},field)
    }
    visit(ast.program)
  }
  return {files:[...seen].map(file=>relative(root,file).replaceAll('\\','/')),bare:[...bare],problems}
}

test('the shared host composition imports only Web-safe code',()=>{
  const entry=resolve(root,'apps/server/src/host.ts')
  expect(existsSync(entry)).toBe(true)
  const {files,bare,problems}=graph(entry)
  expect(problems).toEqual([])
  expect(bare.filter(spec=>!thirdParty.has(spec))).toEqual([])
  const adapters=files.filter(file=>/desktop-|regex-sandbox|regex-child|sharp-codec|vault\.ts|node-transport|\/http\.ts|fastify|database\/src\/(index|node)\.ts/.test(file))
  expect(adapters).toEqual([])
  // Sanity: the walk reached the services, engines and the portable repository.
  for(const file of ['apps/server/src/live.ts','apps/server/src/card-transfer.ts','packages/database/src/repository.ts','packages/prompt-engine/src/index.ts'])
    expect(files).toContain(file)
})

test('the walk flags Node code, so a pass above means something',()=>{
  const {files,problems}=graph(resolve(root,'apps/server/src/http.ts'))
  expect(problems.some(problem=>problem.endsWith(': node:url'))).toBe(true)
  expect(problems.some(problem=>problem.includes('desktop-grant-store.ts: node:child_process'))).toBe(true)
  expect(problems.some(problem=>problem.endsWith(': Buffer'))).toBe(true)
  expect(files).toContain('apps/server/src/host.ts')
})

test('the Android host worker and its adapters are Web-only',()=>{
  const {files,bare,problems}=graph(resolve(root,'apps/android/src/worker/host-worker.ts'))
  expect(problems).toEqual([])
  expect(bare.filter(spec=>!thirdParty.has(spec))).toEqual([])
  expect(files).toContain('apps/server/src/host.ts')
  expect(files.filter(file=>/desktop-|regex-sandbox|sharp-codec|node-transport|database\/src\/(index|node)\.ts/.test(file))).toEqual([])
})
