const keys=new Map<string,string>()
/** Two names are the same only when they match without case and spacing. Accents count: "avó" and "avô" are two people. Anything looser is for the owner to decide. */
export function nameKey(name:string){
  const known=keys.get(name)
  if(known!==undefined)return known
  const key=name.normalize('NFC').toLowerCase().replace(/\s+/g,' ').trim()
  // The same few names and values come with every reply of a long chat.
  if(name.length<=120){
    if(keys.size>=2000)keys.clear()
    keys.set(name,key)
  }
  return key
}
/** Without accents and case. */
export const plain=(text:string)=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
/** For names that look alike: without accents too. */
export const looseKey=(name:string)=>plain(name).replace(/\s+/g,' ').trim()
