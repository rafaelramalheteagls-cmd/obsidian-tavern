import {existsSync,mkdirSync,readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {SqliteRepository} from '@tavern/database'
import {openLocal} from './http.ts'
import {UnconnectedGateway} from '@tavern/provider-gateway'

// Entry of the installed Windows app. The launcher (packaging/windows/Launcher.cs) owns this process:
// it reads one line with the private pairing link from the pipe and closes stdin to stop the server.
// Losing the launcher also closes stdin, so the server never stays behind.
if(!process.env.TAVERN_DATA_ROOT)throw Error('TAVERN_DATA_ROOT is required')
const root=resolve(process.env.TAVERN_DATA_ROOT)
mkdirSync(root,{recursive:true})
// The packager puts it beside the server folder. A build without the private file has none.
const preset=new URL('../obsidian-preset.json',import.meta.url)
const host=await openLocal(new SqliteRepository(resolve(root,'stories.sqlite'),undefined,true),new UnconnectedGateway(),true,root,undefined,[],{welcome:true,bundledPreset:existsSync(preset)?readFileSync(preset,'utf8'):undefined})
let closing=false
async function close(){
  if(closing)return
  closing=true
  // An open connection must not keep the server running after its window closed.
  setTimeout(()=>process.exit(0),5000).unref()
  await host.close()
  process.exit(0)
}
process.stdin.on('end',close).on('close',close).on('error',close).resume()
process.stdout.write(host.link+'\n')
