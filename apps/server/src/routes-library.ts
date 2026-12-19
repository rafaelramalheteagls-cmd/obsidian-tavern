import type {FastifyInstance,FastifyRequest} from 'fastify'
import {characterAssetId,id,playCharacter} from '@tavern/contracts'
import type {CardTransfer} from './card-transfer.ts'
import {type CharacterAssets,assetLimit} from './character-assets.ts'
import type {CharacterLibraryService} from './characters.ts'
import type {PersonaService} from './personas.ts'
import type {Narrative} from './index.ts'

export type LibraryServices={library:CharacterLibraryService|null;personas:PersonaService|null;
  assets:CharacterAssets|undefined;cards:CardTransfer|null;usedAsset:(id:string)=>boolean}

export function libraryRoutes(api:FastifyInstance,{library,personas,assets,cards,usedAsset}:LibraryServices,app:Narrative,
  session:(req:FastifyRequest)=>{owner:string}){
  if(library&&assets){
    api.get('/characters',async()=>library.list())
    api.get<{Params:{id:string};Querystring:{revision?:string}}>('/characters/:id',async req=>
      library.editor(id.parse(req.params.id),req.query.revision===undefined?undefined:id.parse(req.query.revision)))
    api.post('/characters',{bodyLimit:3*1024*1024},async req=>library.save(req.body))
    api.post('/characters/selection',async req=>library.select(req.body))
    api.post('/characters/collections',async req=>library.collection(req.body))
    api.post('/characters/play',async req=>{
      const command=playCharacter.parse(req.body)
      const revision=library.forPlay(command.id)
      return {branch:app.createSession(session(req).owner,{key:command.key,
        title:revision.fields.name,characterRevision:revision.id})}
    })
  }
  if(personas){
    api.get('/personas',async()=>personas.list())
    api.get<{Params:{id:string};Querystring:{revision?:string}}>('/personas/:id',async req=>
      personas.editor(id.parse(req.params.id),req.query.revision===undefined?undefined:id.parse(req.query.revision)))
    api.post('/personas',{bodyLimit:256*1024},async req=>personas.save(req.body))
    api.post('/personas/import/sillytavern',{bodyLimit:256*1024},async req=>personas.importSillyTavern(req.body))
    api.post('/personas/action',async req=>personas.act(req.body))
    api.post('/personas/default',async req=>personas.setDefault(req.body))
  }
  if(assets&&(library||personas)){
    api.post('/character-assets',{bodyLimit:assetLimit},async req=>assets.upload(req.body as Buffer))
    api.get<{Params:{id:string}}>('/character-assets/:id',async(req,res)=>
      res.type('image/webp').send(assets.read(characterAssetId.parse(req.params.id))))
    api.post('/character-assets/remove',async req=>{
      assets.remove(characterAssetId.parse(req.body),usedAsset)
      return {removed:true}
    })
  }
  if(cards){
    api.post('/cards/import/preview',{bodyLimit:assetLimit},async req=>cards.preview(session(req).owner,req.body as Buffer))
    api.post('/cards/import/recover-v2',{bodyLimit:assetLimit},async req=>cards.preview(session(req).owner,req.body as Buffer,true))
    api.get<{Params:{ticket:string}}>('/cards/import/image/:ticket',async(req,res)=>
      res.type('image/webp').send(cards.image(session(req).owner,req.params.ticket)))
    api.post('/cards/import/confirm',async req=>cards.confirm(session(req).owner,req.body))
    api.post('/cards/cancel',async req=>cards.cancel(session(req).owner,req.body))
    api.post('/cards/export/preview',async req=>cards.reviewExport(session(req).owner,req.body))
    api.post('/cards/export/download',async(req,res)=>{
      const ready=cards.download(session(req).owner,req.body)
      return res.type(ready.type).header('content-disposition','attachment; filename="'+ready.preview.filename+'"').send(ready.body)
    })
  }
}
