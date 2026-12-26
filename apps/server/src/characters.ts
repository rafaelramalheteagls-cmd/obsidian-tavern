import {randomUUID,byteLength} from './web.ts'
import {characterGallery,characterRecordLimit,characterSelection,galleryLimit,saveCharacter,saveCollection,type CharacterCard,type CharacterEditor,type CharacterLibrary} from '@tavern/contracts'
import {ensure,type CardSource,type Character,type CharacterFields,type CharacterRepository,type CharacterRevision,type LibraryState,
  type LorebookRepository,type LorebookState,type Repository} from '@tavern/core'

function hasLibrary(repo:Repository):repo is Repository & CharacterRepository {
  return typeof repo.readLibrary==='function'&&typeof repo.writeLibrary==='function'
}

export class CharacterLibraryService {
  constructor(private repo:Repository & CharacterRepository & Partial<LorebookRepository>,private assetExists:(id:string)=>boolean,
    private now=Date.now,private nextId=randomUUID){}
  static open(repo:Repository,assetExists:(id:string)=>boolean){
    return hasLibrary(repo)?new CharacterLibraryService(repo,assetExists):null
  }
  private require(state:LibraryState,id:string){
    ensure(Object.hasOwn(state.characters,id)&&!state.characters[id]!.deleted,'unknown-character')
    return state.characters[id]!
  }
  private plays(library:LibraryState){
    const last=new Map<string,number>()
    const state=this.repo.read()
    for(const story of Object.values(state.stories)){
      const version=story.characterRevision&&library.characterRevisions[story.characterRevision]
      if(version)last.set(version.character,Math.max(last.get(version.character)??0,story.created))
    }
    for(const attempt of Object.values(state.attempts)){
      const story=state.stories[state.branches[attempt.branch]?.story??'']
      const revision=story?.characterRevision&&library.characterRevisions[story.characterRevision]
      const speaker=attempt.speaker&&library.characterRevisions[attempt.speaker]
      if(speaker&&attempt.status==='accepted')last.set(speaker.character,Math.max(last.get(speaker.character)??0,attempt.created))
      if(!speaker&&revision&&attempt.status==='accepted')last.set(revision.character,Math.max(last.get(revision.character)??0,attempt.created))
    }
    return last
  }
  private card(state:LibraryState,character:Character,lastPlayed:number|null):CharacterCard {
    const revision=state.characterRevisions[character.revision]!
    const {name,kind,description,avatar,cover}=revision.fields
    const books=revision.lorebooks?.length?this.repo.readLorebooks?.():undefined
    const lorebooks=revision.lorebooks?.flatMap(({book})=>{
      const item=books?.lorebooks[book]
      return item&&!item.deleted&&!item.archived?[books!.lorebookRevisions[item.revision]?.details.name??'']:[]
    })??[]
    const greetings=revision.fields.alternateGreetings.filter(text=>text.trim()).length
    return {...character,lastPlayed,name,kind,description:description.slice(0,360),avatar,cover,
      number:revision.number,updated:revision.created,...(lorebooks.length?{lorebooks}:{}),...(greetings?{greetings}:{})}
  }
  list():CharacterLibrary {
    const state=this.repo.readLibrary()
    const plays=this.plays(state)
    return {characters:Object.values(state.characters).filter(c=>!c.deleted).map(c=>this.card(state,c,plays.get(c.id)??null)),
      collections:Object.values(state.collections)}
  }
  editor(id:string,revisionId?:string):CharacterEditor{
    const state=this.repo.readLibrary(),character=this.require(state,id)
    const revision=state.characterRevisions[revisionId??character.revision]
    ensure(revision?.character===id,'unknown-character-revision')
    const {source,lorebooks:_lorebooks,...publicRevision}=revision
    return {character:this.card(state,character,this.plays(state).get(id)??null),
      revision:{...publicRevision,...(source?{source:{format:source.format,container:source.container,warnings:source.warnings}}:{})},
      history:Object.values(state.characterRevisions).filter(r=>r.character===id).sort((a,b)=>b.number-a.number)
        .map(({id,number,created})=>({id,number,created}))}
  }
  cardRevision(id:string,revisionId:string){
    const state=this.repo.readLibrary()
    const character=this.require(state,id)
    const revision=state.characterRevisions[revisionId]
    ensure(revision?.character===id,'unknown-character-revision')
    return {character,revision}
  }
  private revise(state:LibraryState,character:Character,fields:CharacterFields,source?:CardSource){
    const prior=state.characterRevisions[character.revision]
    const id=this.nextId()
    const metadata=source??prior?.source
    state.characterRevisions[id]={id,character:character.id,prior:prior?.id??null,number:(prior?.number??0)+1,
      created:this.now(),fields,...(metadata?{source:metadata}:{}),
      ...(prior?.lorebooks===undefined?{}:{lorebooks:prior.lorebooks})}
    character.revision=id
    // A picture of the gallery that becomes the photo trades places with the one before.
    const old=prior?.fields.avatar
    if(fields.avatar&&fields.avatar!==old&&character.gallery?.includes(fields.avatar))
      character.gallery=[...new Set(character.gallery.map(image=>image===fields.avatar?old:image).filter(image=>!!image))] as string[]
  }
  /** Pictures change nothing in the text, so only a new photo makes a revision. */
  gallery(input:unknown){
    const {id,operation,image}=characterGallery.parse(input)
    this.repo.writeLibrary(state=>{
      const character=this.require(state,id),images=character.gallery??[],fields=state.characterRevisions[character.revision]!.fields
      if(operation==='remove'){character.gallery=images.filter(other=>other!==image);return}
      ensure(this.assetExists(image),'unknown-asset')
      if(fields.avatar===image)return
      if(!images.includes(image)){
        ensure(images.length<galleryLimit,'gallery-full')
        character.gallery=[...images,image]
      }
      if(operation==='photo')this.revise(state,character,{...fields,avatar:image})
    })
    return this.editor(id)
  }
  // link runs in the same commit as the new revision, so a failed lorebook write leaves no character change.
  save(input:unknown,source?:CardSource,link?:(lorebooks:LorebookState,revision:CharacterRevision)=>void){
    const {id,expectedRevision,fields,tags,collections}=saveCharacter.parse(input)
    ensure(byteLength(JSON.stringify(fields))<=characterRecordLimit,'character-too-large')
    ensure(!!id===!!expectedRevision,'stale')
    for(const asset of [fields.avatar,fields.cover])if(asset)ensure(this.assetExists(asset),'unknown-asset')
    const write=(state:LibraryState,lorebooks?:LorebookState)=>{
      const character:Character=id?this.require(state,id):
        {id:this.nextId(),revision:'',created:this.now(),archived:false,favorite:false,tags:[],collections:[]}
      if(id)ensure(character.revision===expectedRevision,'stale')
      const current=state.characterRevisions[character.revision]
      character.tags=[...new Map(tags.map(tag=>[tag.toLowerCase(),tag])).values()]
      character.collections=[...new Set(collections)]
      for(const collection of character.collections)ensure(Object.hasOwn(state.collections,collection),'unknown-collection')
      if(source||!current||JSON.stringify(current.fields)!==JSON.stringify(fields))this.revise(state,character,fields,source)
      state.characters[character.id]=character
      if(link){
        const revision=state.characterRevisions[character.revision]!
        ensure(lorebooks&&revision.id!==current?.id,'invalid-lorebook-binding')
        link(lorebooks,revision)
      }
      return character.id
    }
    const repo=this.repo as Partial<LorebookRepository>
    ensure(!link||repo.writeLibraryLorebooks,'invalid-lorebook-binding')
    const key:string=link?repo.writeLibraryLorebooks!((state,books)=>write(state,books)):this.repo.writeLibrary(state=>write(state))
    return this.editor(key)
  }
  select(input:unknown){
    const args=characterSelection.parse(input)
    return this.repo.writeLibrary(state=>{
      const items=[...new Set(args.ids)].map(id=>this.require(state,id))
      const collection=args.collection
      if(args.operation==='collect'||args.operation==='uncollect')
        ensure(collection&&Object.hasOwn(state.collections,collection),'unknown-collection')
      return items.map(character=>{
        switch(args.operation){
          case 'favorite': character.favorite=true; break
          case 'unfavorite': character.favorite=false; break
          case 'archive': character.archived=true; break
          case 'restore': character.archived=false; break
          case 'collect': {
            const membership=[...new Set([...character.collections,collection!])]
            ensure(membership.length<=100,'too-many-collections')
            character.collections=membership
            break
          }
          case 'uncollect': character.collections=character.collections.filter(id=>id!==collection); break
          case 'duplicate': {
            const fields=state.characterRevisions[character.revision]!.fields
            const duplicate:Character={...character,id:this.nextId(),revision:'',created:this.now(),favorite:false,archived:false}
            this.revise(state,duplicate,{...fields,name:(fields.name.slice(0,93)+' (copy)')},state.characterRevisions[character.revision]!.source)
            state.characters[duplicate.id]=duplicate
            return duplicate.id
          }
        }
        return character.id
      })
    })
  }
  collection(input:unknown){
    const {id,name}=saveCollection.parse(input)
    return this.repo.writeLibrary(state=>{
      if(id)ensure(Object.hasOwn(state.collections,id),'unknown-collection')
      ensure(!Object.values(state.collections).some(c=>c.id!==id&&c.name.toLowerCase()===name.toLowerCase()),'collection-name-taken')
      const key=id??this.nextId()
      return state.collections[key]={id:key,name}
    })
  }
  matchesCard(name:string,digest:string){
    const state=this.repo.readLibrary()
    const normalize=(value:string)=>value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ')
    const imported=new Set(Object.values(state.characterRevisions).filter(r=>r.source?.digest===digest).map(r=>r.character))
    return Object.values(state.characters).filter(c=>!c.deleted&&(imported.has(c.id)||normalize(state.characterRevisions[c.revision]!.fields.name)===normalize(name)))
      .map(c=>({id:c.id,revision:c.revision,name:state.characterRevisions[c.revision]!.fields.name,archived:c.archived,
        match:imported.has(c.id)?'same-file' as const:'name' as const}))
  }
  forPlay(id:string){
    const state=this.repo.readLibrary(),character=this.require(state,id)
    ensure(!character.archived,'archived-character')
    return state.characterRevisions[character.revision]!
  }
  usesAsset(id:string){
    const state=this.repo.readLibrary()
    return Object.values(state.characterRevisions).some(({fields})=>fields.avatar===id||fields.cover===id)||
      Object.values(state.characters).some(character=>!character.deleted&&character.gallery?.includes(id))
  }
}
