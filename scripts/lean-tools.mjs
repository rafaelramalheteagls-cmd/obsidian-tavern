// Development-only wrapper. No downloads, provider calls, automatic commits or permission changes.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, readFileSync, mkdirSync, mkdtempSync, writeFileSync, linkSync, rmSync, realpathSync, statSync } from 'node:fs'
import { resolve, relative, isAbsolute, sep, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { changedPaths, git, shaPattern, snapshot } from './verification-git.mjs'
const root = fileURLToPath(new URL('../', import.meta.url))
const officialRemote = 'github.com/rafaelramalheteagls-cmd/obsidian-tavern'
const taskPattern = /^OBS-[A-Za-z0-9]+(?:[.-][A-Za-z0-9]+)*$/
const runPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const stages = { quick: ['check', 'build'], full: ['check', 'build', 'unit', 'browser'] }
const expectedHash = '4328945323c2bb3f31a1990d41b58578ed99a30e64fbb5e789a5397e8b5537d3'
const refs = { SillyTavern:'82b64a45c34facbc98ff4b9f33c067d3ccab6a17', CharacterCardV2:'8083fb388615ccbce768e97cbbd49d2b3214632c', CharacterCardV3:'f3a86af019fbd99f788f7a1155f399655b34ab35' }
const [command,...args] = process.argv.slice(2)
const fail = message => { throw Error(message) }
const json = path => JSON.parse(readFileSync(path,'utf8'))
function readLocalSummary(path) {
  try { return json(resolve(root, '.tmp/verification', path)) }
  catch { return null }
}
function workspace() {
  if(realpathSync(git(root,['rev-parse','--show-toplevel']))!==realpathSync(root)) fail('Wrong checkout root')
  const remote=git(root,['remote','get-url','origin'])
  if(!/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)rafaelramalheteagls-cmd\/obsidian-tavern(?:\.git)?$/i.test(remote)) fail('Unexpected origin')
  const state=snapshot(root)
  if(!state.branch||state.branch==='main') fail('Use an authorized task branch, not main or detached HEAD')
  return state
}
function validateTask(task) {
  if(!task || task.length>64 || !taskPattern.test(task)) fail('Invalid task ID')
}
function assertBase(base, head) {
  if(!shaPattern.test(base ?? '')) fail('Use an exact lowercase base SHA')
  if(git(root, ['merge-base', base, head])!==base) fail('Base is not an ancestor of HEAD')
}
function trackedFile(head, path) {
  const entry=git(root, ['ls-tree', '-z', head, '--', path])
  return /^100(?:644|755) blob [a-f0-9]{40}\t/.test(entry) && entry.endsWith('\t'+path+'\0')
}
function bootstrap(task, base, branch) {
  validateTask(task)
  const state=workspace()
  if(state.branch!==branch) fail('Expected branch mismatch')
  assertBase(base, state.head)
  if(git(root, ['merge-base', state.head, 'refs/remotes/origin/main'])!==base) fail('Expected base differs from the local origin/main merge base')
  if(state.dirty) fail('Dirty checkout')
  const taskPath=`docs/coordination/tasks/${task}.md`
  const candidate=resolve(root,taskPath)
  if(!trackedFile(state.head,taskPath)||!existsSync(candidate)
    ||realpathSync(candidate)!==resolve(realpathSync(root),taskPath)
    ||!statSync(candidate).isFile()) fail('Task path is missing or unsafe')
  const nodeMatches=process.versions.node===json(resolve(root,'package.json')).engines.node
  const dependenciesPresent=existsSync(resolve(root,'node_modules'))
  const localConfigPresent=existsSync(resolve(root,'.tools/lean-local.json'))
  const preflight={nodeMatches,dependenciesPresent,localConfigPresent,executed:false}
  const ready=nodeMatches&&dependenciesPresent&&localConfigPresent
  console.log(JSON.stringify({status:ready?'bootstrap-matched':'bootstrap-blocked',task,taskPath,root:'.',remote:officialRemote,base,...state,preflight}))
  if(!ready) fail('Local preflight prerequisites are missing or mismatched')
}
function absoluteFile(path,label) {
  if(typeof path!=='string'||!isAbsolute(path)||!existsSync(path)||!statSync(path).isFile()) fail('Missing or invalid '+label+' in .tools/lean-local.json')
  return realpathSync(path)
}
async function hash(path) {
  const h=createHash('sha256'); for await(const chunk of createReadStream(path)) h.update(chunk); return h.digest('hex')
}
async function preflight({browser=false,full=false,probe=false}={}) {
  const state=workspace(), pkg=json(resolve(root,'package.json'))
  if(process.versions.node!==pkg.engines.node) fail('Node version mismatch: expected '+pkg.engines.node+', got '+process.versions.node)
  const cfgPath=resolve(root,'.tools/lean-local.json')
  if(!existsSync(cfgPath)) fail('Owner must configure ignored .tools/lean-local.json first')
  const cfg=json(cfgPath), pnpm=absoluteFile(cfg.pnpmEntry,'pnpmEntry')
  if(!/\.(?:mjs|cjs|js)$/i.test(pnpm)) fail('Use the cached pnpm JavaScript entry, not a shim')
  const env={...process.env,COREPACK_ENABLE_NETWORK:'0',npm_config_offline:'true'}
  const ver=spawnSync(process.execPath,[pnpm,'--version'],{cwd:root,env,encoding:'utf8',windowsHide:true})
  if(ver.status!==0||ver.stdout.trim()!==pkg.packageManager.replace(/^pnpm@/,'')) fail('Cached pnpm version mismatch or unavailable')
  if(!existsSync(resolve(root,'node_modules'))) fail('Dependencies unavailable; no installation attempted')
  if(browser||full) env.TAVERN_CHROMIUM=absoluteFile(cfg.chromium,'chromium')
  if(full) {
    env.TAVERN_ENGINE_REFERENCE=absoluteFile(cfg.engineReference,'engineReference')
    if(await hash(env.TAVERN_ENGINE_REFERENCE)!==expectedHash) fail('Approved engine reference SHA-256 mismatch')
    for(const [name,sha] of Object.entries(refs)) {
      const dir=resolve(root,'.tools/references',name)
      if(!existsSync(dir)||git(dir,['rev-parse','HEAD'])!==sha||git(dir,['status','--porcelain'])) fail('Pinned reference missing, changed or wrong SHA: '+name)
    }
  }
  if(probe) {
    const tmp=resolve(root,'.tmp'); mkdirSync(tmp,{recursive:true}); const d=mkdtempSync(join(tmp,'lean-preflight-'))
    try { writeFileSync(join(d,'source'),'probe'); linkSync(join(d,'source'),join(d,'link')) }
    catch(e) { fail('Workspace hard-link probe failed ('+(e.code||'unknown')+'); use normal scoped approval or report BLOCKED; no bypass') }
    finally { rmSync(d,{recursive:true,force:true}) }
  }
  console.log(JSON.stringify({status:'preflight-passed',...state,node:process.versions.node,pnpm:ver.stdout.trim(),browserConfigured:browser||full,referenceChecked:full,hardLinkChecked:probe}))
  return {pnpm,env}
}
function latestFull() {
  const pointer=readLocalSummary('latest-full.json')
  if(!runPattern.test(pointer?.run ?? '')) return null
  const summary=readLocalSummary(pointer.run+'/summary.json')
  return summary?.run===pointer.run && summary.mode==='full' ? summary : null
}
function boundVerification(summary, state) {
  if(!summary)return {status:'missing'}
  if(state.dirty||summary.schema!==2||summary.branch!==state.branch||summary.head!==state.head
    ||summary.tree!==state.tree||summary.dirty!==false||summary.cleanTreeStable!==true)return {status:'stale'}
  if(summary.status!=='passed'||!runPattern.test(summary.run ?? ''))return {status:'incomplete'}
  const expected=summary.mode==='full'||summary.mode==='quick'?stages[summary.mode]:
    summary.mode==='focused'&&['unit','browser'].includes(summary.steps?.[0]?.kind)?[summary.steps[0].kind]:[]
  if(!expected.length||!Array.isArray(summary.steps)||summary.steps.length!==expected.length)return {status:'incomplete'}
  const steps=[]
  for(const [i,kind] of expected.entries()){
    const step=summary.steps[i]
    if(step?.kind!==kind||step.status!=='passed'||step.exitCode!==0)return {status:'incomplete'}
    const cleanStep={kind,status:'passed'}
    const fields=kind==='unit'?['passed','failed','skipped','todo']:
      kind==='browser'?['expected','unexpected','skipped','flaky','retries','errors']:[]
    if(fields.length){
      const values=fields.map(key=>step.counts?.[key])
      if(!Number.isSafeInteger(values[0])||values[0]<1||values.slice(1).some(value=>value!==0))return {status:'incomplete'}
      cleanStep.counts=Object.fromEntries(fields.map((key,index)=>[key,values[index]]))
    }
    steps.push(cleanStep)
  }
  return {status:'verified',mode:summary.mode,run:summary.run,testedHead:state.head,testedTree:state.tree,steps}
}
function writeCheckpoint(task, status, next, base) {
  validateTask(task)
  if(!['IN_PROGRESS','PAUSED_QUOTA','BLOCKED','REVIEW_READY'].includes(status)||!next||next.length>500) fail('Usage: checkpoint TASK-ID STATUS "sanitized next action" [--base FULL_SHA]')
  const state=workspace()
  if(base!==undefined)assertBase(base,state.head)
  const changed=changedPaths(root,base??state.head,state.head,state.dirty)
  const latest=readLocalSummary('latest.json')
  const verification=boundVerification(latest?.mode==='full'?latestFull():latest,state)
  const dir=resolve(root,'.tmp/lean-checkpoints')
  mkdirSync(dir,{recursive:true})
  const out={task,status,utc:new Date().toISOString(),base:base??null,...state,changed,verification,next}
  const file=resolve(dir,task+'-'+Date.now()+'.json')
  writeFileSync(file,JSON.stringify(out,null,2)+'\n',{flag:'wx'})
  console.log(JSON.stringify(out,null,2))
}
function reviewPackage(base, task, tested) {
  validateTask(task)
  const state=workspace()
  if(state.dirty)fail('Commit or resolve dirty changes before creating a committed review package')
  assertBase(base,state.head)
  const allow=[`docs/coordination/tasks/${task}.md`,`docs/coordination/reports/codex/${task}-report.md`]
  const testedState={...state}
  if(tested!==undefined && tested!==state.head){
    assertBase(tested,state.head)
    assertBase(base,tested)
    const parents=git(root,['show','-s','--format=%P',state.head])
    const handoffDiff=changedPaths(root,tested,state.head)
    const handoffPaths=[allow[1],'docs/coordination/CURRENT_STATE.md']
    if(parents!==tested||handoffDiff.some(path=>!handoffPaths.includes(path)))fail('Handoff must be one direct commit changing only the report or current state')
    testedState.head=tested
    testedState.tree=git(root,['rev-parse',tested+'^{tree}'])
  }
  const verification=boundVerification(latestFull(),testedState)
  if(verification.status!=='verified')fail('Full verification evidence is '+verification.status)
  const changed=changedPaths(root,base,state.head)
  const diff=git(root,['diff','--no-ext-diff','--no-textconv',base,state.head,'--'],null)
  const dir=resolve(root,'.tmp/review-packages');mkdirSync(dir,{recursive:true});const out=mkdtempSync(join(dir,task+'-'))
  writeFileSync(join(out,'changes.diff'),diff)
  const evidence=`docs/evidence/${task.toLowerCase()}/`
  for(const name of git(root,['ls-tree','-rz','--name-only',state.head,'--',evidence]).split('\0')) {
    if(name.startsWith(evidence)&&/^(?:[A-Za-z0-9_-]+\/)*(?:INDEX\.md|[A-Za-z0-9._-]+\.png)$/.test(name.slice(evidence.length)))allow.push(name)
  }
  const included=[]
  for(const path of allow){
    if(!trackedFile(state.head,path))continue
    const dest=resolve(out,path);if(!dest.startsWith(out+sep))fail('Unexpected path')
    mkdirSync(resolve(dest,'..'),{recursive:true})
    writeFileSync(dest,git(root,['show',state.head+':'+path],null))
    included.push(path)
  }
  writeFileSync(join(out,'manifest.json'),JSON.stringify({task,base,branch:state.branch,handoffHead:state.head,handoffTree:state.tree,
    changed,included,verification,warning:'Verification covers the tested identity only. Inspect diffs and captures for privacy before sharing.'},null,2)+'\n')
  console.log('Review directory: '+relative(root,out)+' (inspect before manually sharing; not uploaded)')
}
async function main(){
  if(command==='bootstrap'){
    if(args.length!==5||args[1]!=='--base'||args[3]!=='--branch')fail('Usage: bootstrap TASK-ID --base FULL_SHA --branch TASK_BRANCH')
    bootstrap(args[0],args[2],args[4]);return
  }
  if(command==='preflight'){if(args.length)fail('No arguments expected');await preflight({full:true,probe:true});return}
  if(command==='checkpoint'){
    if(args.length!==3&&!(args.length===5&&args[3]==='--base'))fail('Expected task, status, next action and optional --base')
    writeCheckpoint(args[0],args[1],args[2],args[4]);return
  }
  if(command==='review-package'){
    if(args.length!==2&&!(args.length===4&&args[2]==='--tested'))fail('Expected base SHA, task and optional --tested')
    reviewPackage(args[0],args[1],args[3]);return
  }
  if(command!=='verify')fail('Expected bootstrap, preflight, verify, checkpoint, or review-package')
  const [mode,...rest]=args
  if(!['quick','focused','full','evidence','report'].includes(mode))fail('Invalid verification mode')
  const browser=mode==='focused'&&rest[0]==='browser',full=mode==='full'
  const {pnpm,env}=await preflight({browser,full,probe:full})
  const r=spawnSync(process.execPath,[pnpm,'run','verify:'+mode,...(rest.length?['--',...rest]:[])],{cwd:root,env,stdio:'inherit',windowsHide:true})
  if(r.error||r.status===null)fail('Verification process failed to complete');process.exitCode=r.status
}
try{await main()}catch(e){
  const message=e.code?'Local operation failed ('+e.code+')':e instanceof SyntaxError?'Invalid local configuration JSON':e.message
  console.error('Lean tools: '+message)
  process.exitCode=1
}
