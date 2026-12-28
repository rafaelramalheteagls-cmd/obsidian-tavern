import type {Sqlite3Static} from '@sqlite.org/sqlite-wasm'
import {SqlRepository,type SqlDatabase} from '@tavern/database/portable'
import {automaticCopyName,openBackup} from '@tavern/contracts'
import type {Choice,Trouble} from '../protocol.ts'
import {SqlDocuments,prepareFiles} from './files.ts'
import {NativeBackupFolder} from './backup-folder.ts'
import type {Native} from './native-client.ts'
import {openPool} from './open-pool.ts'
import {examine,judge,libraryFile,look,newestPlace,nextSettings,openingProblem,placeOf,settingsFile,type Trace} from './storage-check.ts'
import {wasmDatabase,type WasmDb} from './wasm-sql.ts'

/** What Android keeps for the app outside the storage of the page. */
export async function readTrace(native:Native):Promise<Trace>{
  try{
    const {note,folders,remains}=await native.call('libraryTrace',{}) as {note?:string;folders:string[];remains:boolean}
    const copies:string[]=[],place=new NativeBackupFolder(native)
    for(const folder of ['',...folders])
      try{for(const {name} of await place.list(folder))if(automaticCopyName.test(name))copies.push(name)}
      catch{/* A folder that is gone still tells that the app was used. */}
    let last:{chats?:unknown;opened?:unknown}|null=null
    // A note that cannot be read is still a note.
    if(note!==undefined)try{last=JSON.parse(note) as {}}catch{last={}}
    return {note:note===undefined?null:{chats:Number(last?.chats)||0,opened:Number(last?.opened)||0},copies,folders,remains}
  }catch{return null}
}
/** The copies that have chats in them. Read only when something is wrong: a copy of an almost empty library must not raise hopes. */
async function usefulCopies(native:Native,trace:Trace){
  const place=new NativeBackupFolder(native),useful:string[]=[]
  for(const folder of trace?['',...trace.folders]:[])
    try{for(const {name} of await place.list(folder))if(automaticCopyName.test(name))
      try{if((await openBackup(await place.open(folder,name))).manifest.counts.chats)useful.push(name)}catch{/* Not readable, so it does not count. */}}
    catch{/* The folder is gone. */}
  return useful
}
/** Tells the next start that a library was here. Failing to write it must not keep the owner out. */
export async function leaveNote(native:Native,library:SqlDatabase,now=Date.now()){
  const chats=Number(library.prepare('SELECT count(*) AS n FROM stories').get()?.n)
  await native.call('libraryNote',{text:JSON.stringify({chats,opened:now})}).catch(()=>undefined)
}

/** Opens what is there. When something is wrong it changes nothing and asks the owner, who may start again beside it. */
export async function openStorage(sqlite3:Sqlite3Static,native:Native,trace:Trace,ask:(trouble:Trouble)=>Promise<Choice>){
  const tell=async(kind:Trouble['kind'],detail='')=>{
    const copies=await usefulCopies(native,trace)
    return ask({kind,detail,chats:trace?.note?.chats??0,opened:trace?.note?.opened??0,copies:copies.length,
      newest:copies.map(name=>automaticCopyName.exec(name)![2]!).sort().at(-1)??null})
  }
  let place=0,earlier=false,settings:string|undefined,allowed=false,fresh=false
  /** Starts again, in a new storage when this one holds anything. When it looks empty the browser may only have lost its list
      of files, and would write the new ones over them: they are copied first, or nothing starts. */
  const startOver=async(used:boolean)=>{
    if(used)place++
    else for(;;)try{await native.call('libraryKeep',{});break}catch(error){await tell('space',String((error as Error).message??error))}
    fresh=true;settings=undefined
  }
  for(;;){
    let used=false
    try{
      place||=await newestPlace()||1
      const files=await look(place),found=examine(files)
      used=files.some(file=>file.data)
      earlier=place>1
      const wrong=fresh&&!used?null:judge(found,trace,earlier)
      if(wrong&&!(wrong==='settings'&&allowed)){
        if(await tell(wrong)==='continue')allowed=true
        else await startOver(used)
        continue
      }
      const pool=await openPool(sqlite3,placeOf(place))
      const open=(file:string)=>wasmDatabase(new pool.OpfsSAHPoolDb(file) as unknown as WasmDb)
      const name:string=settings??found.settings??settingsFile
      if(settings)await pool.addCapacity(2)
      let side:SqlDatabase|undefined
      try{side=open(name);prepareFiles(side)}catch(error){
        try{side?.close()}catch{/* The first error counts. */}
        const problem=openingProblem(error)
        if(problem!=='damaged')throw error
        // Only settings, images and connections live here. The chats can open without them.
        if(found.library&&await tell('settings',String((error as Error).message))==='continue'){settings=nextSettings(name);allowed=true}
        else if(!found.library&&await tell('damaged',String((error as Error).message)))await startOver(used)
        continue
      }
      const documents=new SqlDocuments(side)
      // The owner is written after the library was made, so without the library it was lost.
      if(!found.library&&documents.exists('owner')){
        side.close()
        await tell('lost')
        await startOver(true)
        continue
      }
      let library
      try{library=open(libraryFile);return {files:side,documents,library,repo:new SqlRepository(library),fresh}}
      catch(error){try{side.close()}catch{/* The first error counts. */}throw error}
    }catch(error){
      await tell(openingProblem(error),String(error instanceof Error?error.message:error))
      await startOver(used)
    }
  }
}
