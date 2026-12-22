import {ensureUnfiled,type Repository} from '@tavern/core'
import type {DocumentStore} from './platform.ts'
import {importDigest,PresetLibrary} from './presets.ts'
import {utf8} from './web.ts'

const marker='bundled-preset.json'

/**
 * Adds the preset that comes with the app to the library, and makes it the preset of new chats unless the owner
 * already chose one, or chose none. It happens once for each bundled file, so a preset the owner deletes or
 * edits stays that way. `again` repeats it for a library that was just replaced by a backup.
 */
export function installBundledPreset(repo:Repository,documents:DocumentStore|undefined,text:string|undefined,again=false){
  if(!text||!documents||!repo.readPresets||!repo.writePresets)return
  // The app must open even if the bundled file cannot be used.
  try{
    const bytes=utf8(text),digest=importDigest(bytes,[])
    if(!again&&documents.read(marker)===digest)return
    const state=repo.readPresets()
    const known=Object.values(state.presets).find(item=>!item.deleted&&state.presetRevisions[item.revision]?.provenance?.sha256===digest)
    const library=new PresetLibrary(repo)
    const preset=known??library.save('Obsidian',library.stage(bytes))
    const revision=repo.readPresets().presetRevisions[preset.revision]!
    // SillyTavern keeps the order in use under this ID.
    const order=revision.orders.find(item=>item.id==='100001')??revision.orders[0]
    if(!preset.archived&&order)repo.write(current=>{
      const chats=ensureUnfiled(current,Date.now())
      if(chats.defaultPreset===undefined)chats.defaultPreset={preset:preset.id,revision:revision.id,order:order.id,strategy:'native'}
    })
    documents.write(marker,digest)
  }catch{/* Tried again the next time the app opens. */}
}
