// Development-only wrapper. No downloads, provider calls, automatic commits or permission changes.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, readFileSync, mkdirSync, mkdtempSync, writeFileSync, linkSync, rmSync, realpathSync, statSync } from 'node:fs'
import { resolve, relative, isAbsolute, sep, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../', import.meta.url))
const expectedHash = '4328945323c2bb3f31a1990d41b58578ed99a30e64fbb5e789a5397e8b5537d3'
const refs = { SillyTavern:'82b64a45c34facbc98ff4b9f33c067d3ccab6a17', CharacterCardV2:'8083fb388615ccbce768e97cbbd49d2b3214632c', CharacterCardV3:'f3a86af019fbd99f788f7a1155f399655b34ab35' }
const [command,...args] = process.argv.slice(2)
const fail = message => { throw Error(message) }
const json = path => JSON.parse(readFileSync(path,'utf8'))
function git(args, cwd=root) {
  const r=spawnSync('git',args,{cwd,encoding:'utf8',windowsHide:true,maxBuffer:32*1024*1024})
  if(r.status!==0||r.error) fail('Git operation failed: '+args[0])
  return r.stdout.trimEnd()
}
function workspace() {
  if(realpathSync(git(['rev-parse','--show-toplevel']))!==realpathSync(root)) fail('Wrong checkout root')
  const remote=git(['remote','get-url','origin'])
  if(!/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)rafaelramalheteagls-cmd\/obsidian-tavern(?:\.git)?$/i.test(remote)) fail('Unexpected origin')
  const branch=git(['branch','--show-current']); if(!branch||branch==='main') fail('Use an authorized task branch, not main or detached HEAD')
  return {branch,head:git(['rev-parse','HEAD']),dirty:!!git(['status','--porcelain'])}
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
      if(!existsSync(dir)||git(['rev-parse','HEAD'],dir)!==sha||git(['status','--porcelain'],dir)) fail('Pinned reference missing, changed or wrong SHA: '+name)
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
function writeCheckpoint(task, status, next) {
  if(!/^OBS-[A-Za-z0-9.-]+$/.test(task||'')||!['IN_PROGRESS','PAUSED_QUOTA','BLOCKED','REVIEW_READY'].includes(status)||!next||next.length>500) fail('Usage: checkpoint OBS-xxx STATUS "sanitized next action"')
  const state=workspace(), dir=resolve(root,'.tmp/lean-checkpoints'); mkdirSync(dir,{recursive:true})
  const out={task,status,utc:new Date().toISOString(),...state,changed:git(['status','--short']).split('\n').filter(Boolean),next}
  const summary=resolve(root,'.tmp/verification/latest.json')
  if(existsSync(summary)){ const r=json(summary);out.lastVerification={head:r.head,dirty:r.dirty,mode:r.mode,status:r.status,steps:r.steps?.map(s=>({kind:s.kind,status:s.status,counts:s.counts}))} }
  const file=resolve(dir,task+'-'+Date.now()+'.json');writeFileSync(file,JSON.stringify(out,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(out,null,2))
}
function reviewPackage(base,task) {
  if(!/^[a-f0-9]{40}$/i.test(base||'')||!/^OBS-[A-Za-z0-9.-]+$/.test(task||'')) fail('Usage: review-package FULL_BASE_SHA OBS-xxx')
  const state=workspace(); if(state.dirty) fail('Commit or resolve dirty changes before creating a committed review package')
  if(git(['merge-base',base,state.head])!==base) fail('Base is not an ancestor of HEAD')
  const dir=resolve(root,'.tmp/review-packages');mkdirSync(dir,{recursive:true});const out=mkdtempSync(join(dir,task+'-'))
  const diff=spawnSync('git',['diff','--no-ext-diff','--no-textconv',base,state.head],{cwd:root,maxBuffer:32*1024*1024,windowsHide:true})
  if(diff.status!==0||diff.error) fail('Committed diff failed')
  writeFileSync(join(out,'changes.diff'),diff.stdout)
  const allow=[`docs/coordination/tasks/${task}.md`,`docs/coordination/reports/codex/${task}-report.md`]
  const evidence=`docs/evidence/${task.toLowerCase()}/`
  for(const name of git(['ls-tree','-r','--name-only',state.head,'--',evidence]).split('\n')) if(name.startsWith(evidence)&&/\/(?:INDEX\.md|[A-Za-z0-9._-]+\.png)$/.test(name))allow.push(name)
  const included=[]
  for(const path of allow){
    const r=spawnSync('git',['show',state.head+':'+path],{cwd:root,maxBuffer:32*1024*1024,windowsHide:true});if(r.status!==0||r.error)continue
    const dest=resolve(out,path);if(!dest.startsWith(out+sep))fail('Unexpected path');mkdirSync(resolve(dest,'..'),{recursive:true});writeFileSync(dest,r.stdout);included.push(path)
  }
  writeFileSync(join(out,'manifest.json'),JSON.stringify({task,base,...state,included,warning:'Review diff and captures for secrets before sharing. No raw logs included.'},null,2)+'\n')
  console.log('Review directory: '+relative(root,out)+' (inspect before manually sharing; not uploaded)')
}
async function main(){
  if(command==='preflight'){if(args.length)fail('No arguments expected');await preflight({full:true,probe:true});return}
  if(command==='checkpoint'){if(args.length!==3)fail('Expected task, status, next action');writeCheckpoint(...args);return}
  if(command==='review-package'){if(args.length!==2)fail('Expected base SHA and task');reviewPackage(...args);return}
  if(command!=='verify')fail('Expected preflight, verify, checkpoint, or review-package')
  const [mode,...rest]=args
  if(!['quick','focused','full','evidence','report'].includes(mode))fail('Invalid verification mode')
  const browser=mode==='focused'&&rest[0]==='browser',full=mode==='full'
  const {pnpm,env}=await preflight({browser,full,probe:full})
  const r=spawnSync(process.execPath,[pnpm,'run','verify:'+mode,...(rest.length?['--',...rest]:[])],{cwd:root,env,stdio:'inherit',windowsHide:true})
  if(r.error||r.status===null)fail('Verification process failed to complete');process.exitCode=r.status
}
try{await main()}catch(e){console.error('Lean tools: '+e.message);process.exitCode=1}
