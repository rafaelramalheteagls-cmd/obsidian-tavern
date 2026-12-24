// Starts a packaged server in a temporary data folder and checks what bundling can break:
// the web files, SQLite, the native image library and the separate regex worker.
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {createRequire} from 'node:module'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

function must(ok,what){if(!ok)throw Error('Packaged app check failed: '+what)}

export async function checkPackage(stage){
  const home=mkdtempSync(join(tmpdir(),'tavern package '))
  const child=spawn(join(stage,'node.exe'),[join(stage,'app','server','src','desktop.mjs')],
    {cwd:home,env:{SystemRoot:process.env.SystemRoot,TAVERN_DATA_ROOT:join(home,'data')},windowsHide:true,stdio:['pipe','pipe','inherit']})
  const exit=once(child,'exit')
  try{
    const [data]=await Promise.race([once(child.stdout,'data'),exit.then(()=>{throw Error('Packaged server exited')})])
    const link=new URL(String(data).trim())
    const headers={origin:link.origin}
    const call=async(path,body,type='application/json')=>{
      const res=await fetch(link.origin+path,{headers:{...headers,...(body===undefined?{}:{'content-type':type})},
        ...(body===undefined?{}:{method:'POST',body:type==='application/json'?JSON.stringify(body):body})})
      must(res.ok,path+' '+res.status+' '+(res.ok?'':await res.text()))
      return res
    }
    const page=await (await call('/')).text()
    must(page.includes('id="root"'),'page')
    for(const [,file] of page.matchAll(/(?:src|href)="(\/[^"]+)"/g))await call(file)
    headers.cookie=(await call('/api/pair',{code:link.hash.slice(6)})).headers.get('set-cookie').split(';')[0]
    headers['x-csrf']=(await (await call('/api/session')).json()).csrf
    const sharp=createRequire(join(stage,'app','server','src','desktop.mjs'))('sharp')
    const png=await sharp({create:{width:8,height:8,channels:3,background:'#c84'}}).png().toBuffer()
    const {id}=await (await call('/api/character-assets',png,'application/octet-stream')).json()
    must((await call('/api/character-assets/'+id)).headers.get('content-type')==='image/webp','image')
    const created=await (await call('/api/engine/create',{name:'Synthetic'})).json()
    const saved=await (await call('/api/engine/regex',{base:created.base,remove:[],rows:[{create:{name:'Synthetic',pattern:'a',flags:'gu',
      replacement:'b',enabled:true,edit:true,placement:[2],min:null,max:null}}]})).json()
    const result=await (await call('/api/engine/regex/simulate',{base:saved.base,consent:true,input:'aa',selection:'all',placement:2,depth:0,operation:'display'})).json()
    must(result.status==='ok'&&result.text==='bb','regex worker '+JSON.stringify(result))
    const copied=await (await call('/api/backup/automatic/run',{})).json()
    must(copied.folder===join(home,'backups')&&copied.copies.length===1&&copied.copies[0].manifest?.counts.presets>0,'automatic copy '+JSON.stringify(copied))
    // The launcher stops the server by closing this pipe.
    child.stdin.end()
    const [code]=await Promise.race([exit,new Promise((_,reject)=>setTimeout(()=>reject(Error('Packaged server did not stop')),8000).unref())])
    must(code===0,'exit '+code)
  }finally{
    child.kill()
    await exit
    rmSync(home,{recursive:true,force:true,maxRetries:5,retryDelay:200})
  }
}
if(import.meta.main&&process.argv[2]){await checkPackage(process.argv[2]);console.log('Packaged app works')}
