// Builds the Windows installer: pnpm package:windows. Needs Inno Setup 6 (winget install JRSoftware.InnoSetup).
import {execFileSync} from 'node:child_process'
import {cpSync,existsSync,mkdirSync,readdirSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {dirname,join,sep} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {checkPackage} from './check-windows-package.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const {version,engines}=JSON.parse(readFileSync(join(root,'package.json'),'utf8'))
if(process.platform!=='win32'||process.arch!=='x64')throw Error('Build the Windows package on Windows x64.')
if(process.version!=='v'+engines.node)throw Error('Use Node '+engines.node+'; it is copied into the package.')
const compiler=join(process.env.SystemRoot??'C:\\Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe')
const inno=[process.env.LOCALAPPDATA&&join(process.env.LOCALAPPDATA,'Programs'),process.env['ProgramFiles(x86)'],process.env.ProgramFiles]
  .filter(Boolean).map(dir=>join(dir,'Inno Setup 6','ISCC.exe')).find(existsSync)
const stageOnly=process.argv.includes('--stage')
if(!inno&&!stageOnly)throw Error('Inno Setup 6 is missing: winget install JRSoftware.InnoSetup')

const output=join(root,'dist','windows'),stage=join(output,'stage')
rmSync(stage,{recursive:true,force:true})
mkdirSync(stage,{recursive:true})
const server=createRequire(join(root,'apps','server','package.json'))
const {build}=await import(pathToFileURL(join(root,'node_modules','vite','dist','node','index.js')).href)

// Every npm package whose code ends up in a bundle, for the notices file.
const packages=new Set()
function owner(file){
  let dir=dirname(file)
  while(dir!==dirname(dir)){
    const manifest=join(dir,'package.json')
    if(existsSync(manifest)&&JSON.parse(readFileSync(manifest,'utf8')).name)return dir
    dir=dirname(dir)
  }
}
function collect(result){
  for(const item of [result].flat())for(const chunk of item.output)for(const id of chunk.moduleIds??[]){
    const file=id.replace(/^\0+/,'').split('?')[0]
    if(file.includes('node_modules')&&existsSync(file))packages.add(owner(realpathSync(file)))
  }
}
collect(await build({root:join(root,'apps','web'),logLevel:'warn'}))
cpSync(join(root,'apps','web','dist'),join(stage,'app','web','dist'),{recursive:true})
// One self-contained file per entry: the regex worker may read nothing but itself.
for(const entry of ['desktop','regex-child'])collect(await build({
  configFile:false,root,logLevel:'warn',ssr:{noExternal:true,external:['sharp']},
  build:{ssr:join(root,'apps','server','src',entry+'.ts'),outDir:join(stage,'app','server','src'),emptyOutDir:false,target:'node24',
    minify:false,rollupOptions:{output:{format:'es',entryFileNames:entry+'.mjs',codeSplitting:false}}}
}))

// The app's own preset is private and is not in the repository, so a build without it says so.
const preset=join(root,'bundled','obsidian-preset.json')
if(existsSync(preset))cpSync(preset,join(stage,'app','server','obsidian-preset.json'))
else console.warn('WARNING: bundled/obsidian-preset.json is missing. This build comes without the Obsidian preset.')

// sharp loads native files at run time, so it is copied with its dependencies.
function copyPackage(name,from){
  const home=realpathSync(join(from,name))
  packages.add(home)
  const target=join(stage,'app','node_modules',name)
  if(existsSync(target))return
  cpSync(home,target,{recursive:true,dereference:true,filter:file=>!file.slice(home.length).split(sep).includes('node_modules')})
  const siblings=home.slice(0,-name.length-1)
  const {dependencies={},optionalDependencies={}}=JSON.parse(readFileSync(join(home,'package.json'),'utf8'))
  for(const dependency of Object.keys({...dependencies,...optionalDependencies}))
    if(existsSync(join(siblings,dependency)))copyPackage(dependency,siblings)
}
copyPackage('sharp',join(root,'apps','server','node_modules'))
cpSync(process.execPath,join(stage,'node.exe'))

const sections=[...packages].filter(Boolean).map(dir=>{
  const {name,version,license}=JSON.parse(readFileSync(join(dir,'package.json'),'utf8'))
  const texts=readdirSync(dir).filter(file=>/^(licen[cs]e|notice|copying|third-party)/i.test(file)).map(file=>readFileSync(join(dir,file),'utf8').trim())
  return {id:name+'@'+version,text:name+'@'+version+' · '+(license?.type??license??'see below')+'\n\n'+(texts.join('\n\n')||'No license file is included in the package.')}
}).sort((a,b)=>a.id<b.id?-1:1)
const line='\n\n'+'='.repeat(78)+'\n\n'
writeFileSync(join(stage,'THIRD-PARTY-NOTICES.txt'),['Obsidian Tavern includes the following third-party software.',...new Set(sections.map(section=>section.text)),
  'Node.js '+process.version+'\n\n'+readFileSync(join(root,'packaging','windows','node-'+process.version+'-LICENSE.txt'),'utf8')].join(line))

// An .ico file is a small directory followed by one PNG per size.
const sharp=server('sharp')
const sizes=[16,24,32,48,64,128,256]
const images=await Promise.all(sizes.map(size=>sharp(join(root,'apps','web','public','icon.svg'),{density:size*2}).resize(size,size).png().toBuffer()))
const directory=Buffer.alloc(6+16*sizes.length)
directory.writeUInt16LE(1,2);directory.writeUInt16LE(sizes.length,4)
let offset=directory.length
images.forEach((image,index)=>{
  const at=6+16*index
  directory[at]=directory[at+1]=sizes[index]%256
  directory.writeUInt16LE(1,at+4);directory.writeUInt16LE(32,at+6)
  directory.writeUInt32LE(image.length,at+8);directory.writeUInt32LE(offset,at+12)
  offset+=image.length
})
writeFileSync(join(stage,'icon.ico'),Buffer.concat([directory,...images]))

const info=join(output,'version.cs')
writeFileSync(info,'[assembly: System.Reflection.AssemblyVersion("'+version+'.0")]\n')
execFileSync(compiler,['/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001','/win32icon:'+join(stage,'icon.ico'),
  '/r:System.Windows.Forms.dll','/out:'+join(stage,'Obsidian Tavern.exe'),join(root,'packaging','windows','Launcher.cs'),info],{stdio:'inherit'})
await checkPackage(stage)
if(!stageOnly)execFileSync(inno,['/Q','/DVersion='+version,'/DSource='+stage,'/DOutput='+output,join(root,'packaging','windows','installer.iss')],{stdio:'inherit'})
console.log(stageOnly?'Staged in '+stage:'Installer: '+join(output,'ObsidianTavern-Setup-'+version+'.exe'))
