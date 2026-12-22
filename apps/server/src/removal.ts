import {libraryRemoval,sessionRemoval} from '@tavern/contracts'
import type {RemovalRepository,Repository} from '@tavern/core'
import {referencedAssets} from './backup.ts'
import type {CharacterAssets} from './character-assets.ts'
import {randomUUID} from './web.ts'

export const canRemove=(repo:Repository):repo is Repository&RemovalRepository=>typeof repo.removeItems==='function'

/** Deletes library items. */
export function removeFromLibrary(repo:Repository&RemovalRepository,assets:CharacterAssets|undefined,input:unknown,now=Date.now()){
  const {kind,ids}=libraryRemoval.parse(input)
  return withoutUnusedImages(repo,assets,()=>repo.removeItems(kind,[...new Set(ids)],{now,nextId:randomUUID}))
}
/** Deletes a chat with all its branches. Returns its id. */
export function removeChat(repo:Repository&RemovalRepository,assets:CharacterAssets|undefined,input:unknown){
  const {id}=sessionRemoval.parse(input)
  withoutUnusedImages(repo,assets,()=>repo.removeSession(id))
  return id
}
/** Runs a deletion, then deletes the images that only the deleted records used. */
function withoutUnusedImages<T>(repo:Repository,assets:CharacterAssets|undefined,change:()=>T):T{
  const before=assets?referencedAssets(repo):new Set<string>()
  const result=change()
  if(assets&&before.size){
    const after=referencedAssets(repo)
    for(const id of before)if(!after.has(id)&&assets.has(id)){
      // The library is already right; a file that is busy now only takes up space.
      try{assets.remove(id,image=>after.has(image))}catch{/* Left on disk. */}
    }
  }
  return result
}
