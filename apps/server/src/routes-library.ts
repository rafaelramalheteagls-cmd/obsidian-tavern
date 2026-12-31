import {characterAssetId,characterGallery,id,playCharacter,playGroup} from '@tavern/contracts'
import {ensure} from '@tavern/core'
import {BinaryReply,Routes,bytes,type Session} from './host-routes.ts'
import type {CardTransfer} from './card-transfer.ts'
import {type CharacterAssets,assetLimit} from './character-assets.ts'
import type {CharacterLibraryService} from './characters.ts'
import type {LorebookStudio} from './lorebooks.ts'
import type {PersonaService} from './personas.ts'
import type {Narrative} from './index.ts'

export type LibraryServices={library:CharacterLibraryService|null;personas:PersonaService|null;
  assets:CharacterAssets|undefined;cards:CardTransfer|null;lorebooks:LorebookStudio|null|undefined;usedAsset:(id:string)=>boolean}

const revision=(query:unknown)=>{
  const value=(query as {revision?:string}|undefined)?.revision
  return value===undefined?undefined:id.parse(value)
}
const buffer=(body:unknown)=>bytes(body)

export function libraryRoutes<S extends Session>({library,personas,assets,cards,lorebooks,usedAsset}:LibraryServices,app:Narrative,routes=new Routes<S>()){
  if(library&&assets)routes
    .get('/characters',()=>library.list())
    .get('/characters/:id',req=>library.editor(id.parse(req.params.id),revision(req.query)))
    .post('/characters',{bodyLimit:3*1024*1024},req=>library.save(req.body))
    .post('/characters/selection',req=>library.select(req.body))
    .post('/characters/gallery',req=>{
      const {image,operation}=characterGallery.parse(req.body),result=library.gallery(req.body)
      if(operation==='remove'&&assets.has(image))try{assets.remove(image,usedAsset)}catch{/* Still used, or left on disk. */}
      return result
    })
    .post('/characters/collections',req=>library.collection(req.body))
    .post('/characters/play-group',req=>{
      const command=playGroup.parse(req.body)
      const members=command.characters.map(member=>library.forPlay(member))
      const branch=app.createSession(req.session().owner,{key:command.key,title:members.map(({fields})=>fields.name).join(', ').slice(0,120),
        characterRevision:members[0]!.id,group:members.map(member=>({revision:member.id})),replies:{order:'natural'},
        ...(command.greetings==='all'?{greet:true}:{})})
      lorebooks?.begin(branch,members.map(member=>member.id))
      return {branch}
    })
    .post('/characters/play',req=>{
      const command=playCharacter.parse(req.body)
      const character=library.forPlay(command.id),{greeting}=command
      if(greeting)ensure(character.id===greeting.revision,'stale')
      const text=greeting&&character.fields.alternateGreetings[greeting.index]
      ensure(!greeting||text?.trim(),'invalid-opening')
      const branch=app.createSession(req.session().owner,{key:command.key,
        title:command.title??character.fields.name,characterRevision:character.id,...(command.presetFree?{presetFree:true}:{}),
        ...(greeting&&text?{opening:{kind:'alternate',index:greeting.index,text}}:{})},
        command.persona===null?null:{sessionOverride:command.persona??null})
      if(command.lorebooks!==false)lorebooks?.begin(branch,[character.id])
      return {branch}
    })
  if(personas)routes
    .get('/personas',()=>personas.list())
    .get('/personas/:id',req=>personas.editor(id.parse(req.params.id),revision(req.query)))
    .post('/personas',{bodyLimit:256*1024},req=>personas.save(req.body))
    .post('/personas/import/sillytavern',{bodyLimit:256*1024},req=>personas.importSillyTavern(req.body))
    .post('/personas/action',req=>personas.act(req.body))
    .post('/personas/connect',req=>personas.connect(req.body))
    .post('/personas/default',req=>personas.setDefault(req.body))
  if(assets&&(library||personas))routes
    .post('/character-assets',{bodyLimit:assetLimit,binary:true},req=>assets.upload(buffer(req.body)))
    .get('/character-assets/:id',req=>new BinaryReply('image/webp',assets.read(characterAssetId.parse(req.params.id))))
    .post('/character-assets/remove',req=>{
      assets.remove(characterAssetId.parse(req.body),usedAsset)
      return {removed:true}
    })
  if(cards)routes
    .post('/cards/import/preview',{bodyLimit:assetLimit,binary:true},req=>cards.preview(req.session().owner,buffer(req.body)))
    .post('/cards/import/recover-v2',{bodyLimit:assetLimit,binary:true},req=>cards.preview(req.session().owner,buffer(req.body),true))
    .get('/cards/import/image/:ticket',req=>new BinaryReply('image/webp',cards.image(req.session().owner,req.params.ticket!)))
    .post('/cards/import/confirm',req=>cards.confirm(req.session().owner,req.body))
    .post('/cards/cancel',req=>cards.cancel(req.session().owner,req.body))
    .post('/cards/export/preview',req=>cards.reviewExport(req.session().owner,req.body))
    .post('/cards/export/download',req=>{
      const ready=cards.download(req.session().owner,req.body)
      return new BinaryReply(ready.type,ready.body,{'content-disposition':'attachment; filename="'+ready.preview.filename+'"'})
    })
  return routes
}
