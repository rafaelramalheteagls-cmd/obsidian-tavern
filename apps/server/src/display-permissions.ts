import type {DocumentStore} from './platform.ts'

const file='display-permissions.json'
function parse(text:string):string[]{
  const value=JSON.parse(text)
  if(value?.version!==1||!Array.isArray(value.presets)||!value.presets.every((id:unknown)=>typeof id==='string'))throw Error('invalid')
  return value.presets
}

/**
 * Presets the owner always allows to change how messages look. It holds only preset ids and stays on this
 * computer: it is not part of backups, exports or the preset itself, so imported data cannot bring it along.
 */
export class DisplayPermissions {
  private presets=new Set<string>()
  constructor(private readonly documents?:DocumentStore){
    try{
      const text=documents?.read(file)
      if(text)this.presets=new Set(parse(text))
    }catch{/* An unreadable file allows nothing. */}
  }
  has(preset:string){return this.presets.has(preset)}
  /** `known` drops the presets that were deleted. */
  set(preset:string,allowed:boolean,known:(id:string)=>boolean){
    const next=new Set([...this.presets].filter(known))
    if(allowed)next.add(preset)
    else next.delete(preset)
    this.save(next)
  }
  clear(){if(this.presets.size)this.save(new Set())}
  private save(next:Set<string>){
    this.documents?.write(file,JSON.stringify({version:1,presets:[...next]}))
    this.presets=next
  }
}
