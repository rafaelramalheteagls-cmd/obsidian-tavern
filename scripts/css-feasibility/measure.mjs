import {build} from 'vite'
import {resolve} from 'node:path'
import {gzipSync} from 'node:zlib'
import {writeFileSync} from 'node:fs'
import {restrictNetwork} from '../../test/network.ts'
import {author} from './card.mjs'
import assert from 'node:assert/strict'

restrictNetwork()
for(const [name,entry,api] of [
  ['postcss','node_modules/.pnpm/postcss@8.5.34/node_modules/postcss/lib/postcss.mjs','parse'],
  ['tree','.tmp/css-probe/node_modules/css-tree/lib/index.js','parse,walk,generate,tokenize,tokenTypes']
]){
  const result=await build({configFile:false,publicDir:false,logLevel:'error',
    resolve:{alias:{'source-map-js':resolve('node_modules/.pnpm/source-map-js@1.3.0/node_modules/source-map-js')}},
    plugins:[{name:'measure',resolveId:id=>id==='virtual:api'?id:null,
      load:id=>id==='virtual:api'?'export {'+api+'} from '+JSON.stringify(resolve(entry)):null}],
    build:{write:false,minify:true,rollupOptions:{input:'virtual:api',preserveEntrySignatures:'strict'}}})
  const [chunk]=result.output
  assert.equal(result.output.length,1)
  const paths=Object.keys(chunk.modules).map(p=>p.replaceAll('\\','/'))
  assert(!paths.some(p=>p.includes('css-probe/node_modules/source-map-js')))
  if(name==='tree')assert(paths.some(p=>p.includes('source-map-js@1.3.0/')))
  console.log(name,Buffer.byteLength(chunk.code),gzipSync(chunk.code).length)
  writeFileSync('.tmp/css-probe/'+name+'.mjs',chunk.code)
  const lib=await import('../../.tmp/css-probe/'+name+'.mjs')
  const ast=lib.parse(author,{parseCustomProperty:true})
  if(name==='postcss'){
    assert.equal(typeof ast.first.selector,'string')
    assert.equal(typeof ast.first.first.value,'string')
    assert.equal(ast.toString(),author)
  }else{
    const kinds=new Set()
    lib.walk(ast,n=>kinds.add(n.type))
    console.log([...kinds])
  }
}
