import type {Trouble} from '../protocol.ts'

// What the storage of the app holds, read before anything opens it. The SQLite library empties a file whose header it
// cannot read, and creates a database that is not there. So this looks first, and only reads.

const header=4096,pathBytes=512,flagsEnd=516,deleteOnClose=0x8
export const libraryFile='/tavern.sqlite3',settingsFile='/files.sqlite3'
const settingsName=/^\/files(?:-(\d+))?\.sqlite3$/
const number=(name:string)=>Number(settingsName.exec(name)?.[1]??1)
const magic='SQLite format 3\0',journalMagic=[0xd9,0xd5,0x05,0xf9,0x20,0xa1,0x63,0xd7]

/** One file of the pool. `kept` is false when the library would empty it on opening. */
export type Stored={name:string;data:boolean;kept:boolean;kind:'database'|'journal'|'other'}
export function describeFile(size:number,bytes:Uint8Array):Stored{
  const end=bytes.subarray(0,flagsEnd).indexOf(0),data=size>header
  const flags=bytes.length>=flagsEnd?new DataView(bytes.buffer,bytes.byteOffset).getUint32(pathBytes):0
  const first=bytes.subarray(header)
  const kind=magic===String.fromCharCode(...first.subarray(0,magic.length))?'database':
    journalMagic.every((byte,index)=>first[index]===byte)?'journal':'other'
  return {name:end>0?new TextDecoder().decode(bytes.subarray(0,end)):'',data,kind,kept:!data||end>0&&!(flags&deleteOnClose)}
}

/** What the app knows from outside this storage: the note of its last start, the automatic copies, and whether files that the
    browser no longer lists remain. Null when Android did not answer. */
export type Trace={note:{chats:number;opened:number}|null;copies:string[];folders:string[];remains:boolean}|null
export type Found={damaged:boolean;library:boolean;settings:string|null}
export function examine(files:readonly Stored[]):Found{
  const known=(name:string)=>name===libraryFile||settingsName.test(name)
  const full=files.filter(file=>file.data),library=full.filter(file=>file.kept&&file.name===libraryFile)
  const settings=full.filter(file=>file.kept&&settingsName.test(file.name)).map(file=>file.name).sort((a,b)=>number(b)-number(a))
  // A journal without a name is normal: that is how a save ends.
  const lost=full.filter(file=>!(file.kept&&(known(file.name)||known(file.name.replace(/-journal$/,'')))))
  return {library:library.length===1,settings:settings[0]??null,
    damaged:library.length>1||new Set(settings).size<settings.length||lost.some(file=>file.kind==='database'||!library.length&&file.kind==='other')}
}
export const nextSettings=(name:string)=>'/files-'+(number(name)+1)+'.sqlite3'

/** Why the app must not go on by itself, if so. `earlier` is true when an older storage was already set aside. */
export function judge(found:Found,trace:Trace,earlier:boolean):Trouble['kind']|null{
  if(found.damaged)return 'damaged'
  if(found.library)return found.settings?null:'settings'
  if(trace?.note||trace?.copies.length||trace?.folders.length||trace?.remains||earlier)return 'lost'
  // An empty storage is a first installation only when Android confirms that nothing was here.
  return trace?null:'unavailable'
}
/** What an error while opening means. The lock of another page has a name of its own. */
export function openingProblem(error:unknown):Trouble['kind']{
  const name=error instanceof Error||error instanceof DOMException?error.name:'',message=String((error as Error)?.message??error)
  if(name==='NoModificationAllowedError')return 'blocked'
  if(message==='unsupported-version')return 'newer'
  if(error instanceof DOMException||/SQLITE_(IOERR|CANTOPEN|FULL|BUSY|NOMEM)|disk I\/O|unable to open/.test(message))return 'unavailable'
  return 'damaged'
}

// The first storage keeps its old name. When the owner starts again beside one that cannot be read, the next number is used.
const placeName=/^\.tavern(?:-(\d+))?$/
export const placeOf=(number:number)=>number===1?'tavern':'tavern-'+number
type Folder=FileSystemDirectoryHandle&AsyncIterable<[string,FileSystemHandle]>
/** The number of the newest storage, 0 when there is none. */
export async function newestPlace(){
  let newest=0
  for await(const [name,handle] of await navigator.storage.getDirectory() as Folder){
    const match=handle.kind==='directory'&&placeName.exec(name)
    if(match)newest=Math.max(newest,Number(match[1]??1))
  }
  return newest
}
export async function look(place:number):Promise<Stored[]>{
  const files:Stored[]=[]
  let folder
  try{folder=await (await (await navigator.storage.getDirectory()).getDirectoryHandle('.'+placeOf(place))).getDirectoryHandle('.opaque')}
  catch(error){if((error as Error).name==='NotFoundError')return files;throw error}
  for await(const [,handle] of folder as Folder)if(handle.kind==='file'){
    const file=await (handle as FileSystemFileHandle).getFile()
    files.push(describeFile(file.size,new Uint8Array(await file.slice(0,header+16).arrayBuffer())))
  }
  return files
}
