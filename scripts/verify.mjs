// Development-only, no external dependencies. Raw reports stay in ignored .tmp.
import {spawnSync} from 'node:child_process'
import {mkdirSync,openSync,closeSync,readFileSync,writeFileSync,existsSync,statSync,realpathSync,renameSync} from 'node:fs'
import {resolve,relative,isAbsolute,extname,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'
import {snapshot} from './verification-git.mjs'
const root=fileURLToPath(new URL('../',import.meta.url))
const base=resolve(root,'.tmp/verification')
const [mode,...raw]=process.argv.slice(2)
const args=raw[0]==='--'?raw.slice(1):raw
function fail(message){throw Error(message)}
function json(path){try{return JSON.parse(readFileSync(path,'utf8'))}catch{return null}}
function inside(path,parent){const r=relative(parent,path);return !!r&&!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)}
function localPath(value,parent=root){
  if(!value||isAbsolute(value))fail('Use a repository-relative path')
  const path=realpathSync(resolve(root,value))
  if(!inside(path,realpathSync(parent)))fail('Path outside allowed directory')
  return path
}
function counts(kind,path){
  const data=json(path)
  if(!data)return null
  const vals=kind==='unit'?[data.numPassedTests,data.numFailedTests,data.numPendingTests,data.numTodoTests]:
    [data.stats?.expected,data.stats?.unexpected,data.stats?.skipped,data.stats?.flaky]
  if(!vals.every(n=>Number.isSafeInteger(n)&&n>=0)||!vals.some(n=>n>0))return null
  if(kind==='unit')return {passed:vals[0],failed:vals[1],skipped:vals[2],todo:vals[3]}
  if(!Array.isArray(data.errors)||!Array.isArray(data.suites))return null
  let retries=0
  function visit(suite){
    for(const spec of suite.specs ?? [])
      for(const test of spec.tests)
        for(const result of test.results){
          if(!Number.isSafeInteger(result.retry)||result.retry<0)throw Error('Invalid browser retry data')
          if(result.retry>0)retries++
        }
    for(const child of suite.suites ?? [])visit(child)
  }
  try{for(const suite of data.suites)visit(suite)}catch{return null}
  return {expected:vals[0],unexpected:vals[1],skipped:vals[2],flaky:vals[3],retries,errors:data.errors.length}
}
function publishPointer(name, id, contents){
  const tmp=resolve(base,id+'-'+name)
  writeFileSync(tmp,contents,{flag:'wx',mode:0o600})
  renameSync(tmp,resolve(base,name))
}
function evidence(){
  if(args.length!==1)fail('Usage: verify:evidence -- docs/evidence/<task>')
  const dir=localPath(args[0],resolve(root,'docs/evidence'))
  const index=readFileSync(resolve(dir,'INDEX.md'),'utf8')
  const names=[...new Set([...index.matchAll(/\]\(([^)\s]+\.png)\)/gi)].map(m=>m[1]))]
  if(!names.length)fail('No indexed PNG links')
  for(const name of names){
    const file=realpathSync(resolve(dir,name))
    if(!inside(file,dir))fail('PNG outside evidence directory')
    const b=readFileSync(file)
    if(b.length<33||!b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||b.toString('ascii',12,16)!=='IHDR'||b.readUInt32BE(8)!==13||!b.readUInt32BE(16)||!b.readUInt32BE(20))fail('Invalid PNG header: '+name)
    console.log(name+' '+b.readUInt32BE(16)+'x'+b.readUInt32BE(20))
  }
  console.log('Indexed PNG headers checked: '+names.length+'; visual/reproduction/privacy review still required.')
}
function main(){
  if(mode==='evidence'){evidence();return}
  if(mode==='report'){
    if(args.length)fail('No arguments expected')
    const result=json(resolve(base,'latest.json'))
    if(!result)fail('No completed verification summary')
    console.log(JSON.stringify(result,null,2));return
  }
  if(!['quick','focused','full'].includes(mode))fail('Expected quick, focused, full, evidence or report')
  let steps
  if(mode==='focused'){
    const [kind,...files]=args
    if(!['unit','browser'].includes(kind)||!files.length)fail('Provide unit or browser and explicit existing test files')
    const paths=files.map(file=>{
      const path=localPath(file)
      const rel=relative(root,path).split(sep).join('/')
      if(!statSync(path).isFile()||!(kind==='unit'?/^(?:test|apps|packages)\/.*\.test\.ts$/:/^test\/browser\/.*\.spec\.ts$/).test(rel))fail('Invalid focused test path')
      return rel
    })
    steps=[{kind,files:paths}]
  }else{
    if(args.length)fail('No arguments expected')
    if(mode==='full'&&!process.env.TAVERN_ENGINE_REFERENCE)fail('Full verification requires the approved read-only TAVERN_ENGINE_REFERENCE')
    steps=[{kind:'check'},{kind:'build'},...(mode==='full'?[{kind:'unit',files:[]},{kind:'browser',files:[]}]:[])]
  }
  // pnpm run supplies npm_execpath. Do not use a shell or resolve arbitrary commands.
  const runner=process.env.npm_execpath
  if(!runner||!isAbsolute(runner)||!existsSync(runner))fail('Invoke via pnpm run verify:<mode>')
  const native=extname(runner).toLowerCase()==='.exe'
  if(!native&&!/\.(?:c?js|mjs)$/i.test(runner))fail('Unsupported pnpm launcher; use canonical commands')
  mkdirSync(base,{recursive:true,mode:0o700})
  const id=randomUUID(),dir=resolve(base,id)
  mkdirSync(dir,{mode:0o700})
  const startState=snapshot(root)
  if(mode==='full')publishPointer('latest-full.json',id,JSON.stringify({run:id})+'\n')
  const result={schema:2,mode,...startState,run:id,steps:[],status:'passed'}
  let failed=false,reviewRequired=false
  for(const {kind,files=[]} of steps){
    if(failed){result.steps.push({kind,status:'not-run'});continue}
    const report=resolve(dir,kind+'.json'),log=resolve(dir,kind+'.log')
    const argv=kind==='unit'?['run','test',...files,'--reporter=json','--outputFile='+report]:
      kind==='browser'?['run','browser',...files,'--reporter=json','--workers=1','--retries=0']:['run',kind]
    const env={...process.env,...(kind==='browser'?{PLAYWRIGHT_JSON_OUTPUT_FILE:report}:{})}
    const fd=openSync(log,'wx',0o600),start=Date.now()
    let child
    try{child=spawnSync(native?runner:process.execPath,native?argv:[runner,...argv],{cwd:root,env,stdio:['ignore',fd,fd],windowsHide:true})}
    finally{closeSync(fd)}
    const measured=kind==='unit'||kind==='browser'?counts(kind,report):undefined
    const incomplete=(kind==='unit'||kind==='browser')&&!measured
    const failures=kind==='unit'?measured?.failed:kind==='browser'?measured?.unexpected||measured?.errors:0
    const passed=child.status===0&&!child.error&&!incomplete&&!failures
    failed=!passed
    const needsReview=!!(measured&&(measured.skipped||measured.todo||measured.flaky||measured.retries))
    reviewRequired ||= needsReview
    const step={kind,status:!passed?'failed':needsReview?'needs-review':'passed',exitCode:child.status,signal:child.signal,elapsedMs:Date.now()-start,
      ...(files.length?{files}:{}),...(measured!==undefined?{counts:measured}:{}),log:kind+'.log'}
    if(needsReview)step.reviewRequired=true
    result.steps.push(step)
    console.log(JSON.stringify(step))
  }
  const endState=snapshot(root)
  result.cleanTreeStable=!startState.dirty&&!endState.dirty
    && startState.branch===endState.branch&&startState.head===endState.head&&startState.tree===endState.tree
  if(mode==='full'&&!result.cleanTreeStable)reviewRequired=true
  result.status=failed?'failed':reviewRequired?'needs-review':'passed'
  const contents=JSON.stringify(result,null,2)+'\n'
  writeFileSync(resolve(dir,'summary.json'),contents,{mode:0o600})
  publishPointer('latest.json',id,contents)
  console.log('Local logs: .tmp/verification/'+id+' (do not publish)')
  if(failed||reviewRequired)process.exitCode=1
}
try{main()}catch(error){console.error('Verification helper: '+(error instanceof Error?error.message:'failed'));process.exitCode=1}
