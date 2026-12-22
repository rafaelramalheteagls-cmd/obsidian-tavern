import type {DocumentStore} from './platform.ts'

const file='display-permissions.json'
const ids=(value:unknown):value is string[]=>Array.isArray(value)&&value.every(id=>typeof id==='string')
function parse(text:string){
  const value=JSON.parse(text)
  if(value?.version!==1||!ids(value.presets)||!ids(value.cards))throw Error('invalid')
  return {presets:new Set(value.presets),cards:new Set(value.cards)}
}

/**
 * Presets the owner always allows to change how messages look, and character cards whose own regex rules may run.
 * It holds only preset ids and hashes of card rules, and stays on this computer: it is not part of backups,
 * exports, presets or cards, so imported data cannot bring it along.
 */
export class DisplayPermissions {
  private presets=new Set<string>()
  private cards=new Set<string>()
  constructor(private readonly documents?:DocumentStore){
    try{
      const text=documents?.read(file)
      if(text)Object.assign(this,parse(text))
    }catch{/* An unreadable file allows nothing. */}
  }
  has(preset:string){return this.presets.has(preset)}
  /** `known` drops the presets that were deleted. */
  set(preset:string,allowed:boolean,known:(id:string)=>boolean){
    const next=new Set([...this.presets].filter(known))
    if(allowed)next.add(preset)
    else next.delete(preset)
    this.save(next,this.cards)
  }
  hasCards(){return this.cards.size>0}
  hasCard(key:string){return this.cards.has(key)}
  setCard(key:string,allowed:boolean){
    const next=new Set(this.cards)
    if(allowed)next.add(key)
    else next.delete(key)
    this.save(this.presets,new Set([...next].slice(-4096)))
  }
  clear(){if(this.presets.size||this.cards.size)this.save(new Set(),new Set())}
  private save(presets:Set<string>,cards:Set<string>){
    this.documents?.write(file,JSON.stringify({version:1,presets:[...presets],cards:[...cards]}))
    this.presets=presets
    this.cards=cards
  }
}
