import {libraryRemoval} from '@tavern/contracts'
import type {RemovalRepository,Repository} from '@tavern/core'
import {referencedAssets} from './backup.ts'
import type {CharacterAssets} from './character-assets.ts'
import {randomUUID} from './web.ts'

export const canRemove=(repo:Repository):repo is Repository&RemovalRepository=>typeof repo.removeItems==='function'

/** Deletes library items, then the images that only they used. */
export function removeFromLibrary(repo:Repository&RemovalRepository,assets:CharacterAssets|undefined,input:unknown,now=Date.now()){
  const {kind,ids}=libraryRemoval.parse(input)
  const before=assets?referencedAssets(repo):new Set<string>()
  const result=repo.removeItems(kind,[...new Set(ids)],{now,nextId:randomUUID})
  if(assets&&before.size){
    const after=referencedAssets(repo)
    for(const id of before)if(!after.has(id)&&assets.has(id)){
      // The library is already right; a file that is busy now only takes up space.
      try{assets.remove(id,image=>after.has(image))}catch{/* Left on disk. */}
    }
  }
  return result
}
