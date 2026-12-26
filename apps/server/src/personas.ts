import {randomUUID} from './web.ts'
import {decodePersona,sourceFingerprint} from './st-persona.ts'
import type {PersonaImportReceipt} from '@tavern/contracts'
import {connectPersona,personaAction,personaDescriptionLimit,savePersona,setPersonaDefault,type PersonaCard,type PersonaEditor,type PersonaLibrary} from '@tavern/contracts'
import {ensure,personaLabel,type Persona,type PersonaFields,type PersonaRepository,type PersonaState,type Repository} from '@tavern/core'

export class PersonaService {
  constructor(private repo:PersonaRepository & Pick<Repository,'readLibrary'>,private assetExists:(id:string)=>boolean,
    private now=Date.now,private nextId=randomUUID){}
  static open(repo:Repository,assetExists:(id:string)=>boolean){
    return repo.readPersonas&&repo.writePersonas?new PersonaService({
      ...(repo.readLibrary?{readLibrary:repo.readLibrary.bind(repo)}:{}),
      readPersonas:repo.readPersonas.bind(repo),writePersonas:repo.writePersonas.bind(repo)
    },assetExists):null
  }
  private require(state:PersonaState,id:string){
    ensure(Object.hasOwn(state.personas,id)&&!state.personas[id]!.deleted,'unknown-persona')
    return state.personas[id]!
  }
  private card(state:PersonaState,persona:Persona):PersonaCard {
    const revision=state.personaRevisions[persona.revision]!
    const {name,description,avatar}=revision.fields,{label:_label,...rest}=persona,label=personaLabel(state,persona)
    return {...rest,...(label?{label}:{}),name,avatar,description:description.slice(0,360),number:revision.number,updated:revision.created}
  }
  list():PersonaLibrary {
    const state=this.repo.readPersonas()
    return {personas:Object.values(state.personas).filter(persona=>!persona.deleted).map(persona=>this.card(state,persona)),
      defaultId:state.personaDefaults.global?.persona??null}
  }
  editor(id:string,revisionId?:string):PersonaEditor {
    const state=this.repo.readPersonas()
    const persona=this.require(state,id)
    const revision=state.personaRevisions[revisionId??persona.revision]
    ensure(revision?.persona===id,'unknown-persona-revision')
    return {persona:this.card(state,persona),revision,
      history:Object.values(state.personaRevisions).filter(item=>item.persona===id)
        .sort((a,b)=>b.number-a.number).map(({id,number,created})=>({id,number,created}))}
  }
  private revise(state:PersonaState,persona:Persona,fields:PersonaFields){
    const prior=state.personaRevisions[persona.revision]
    const id=this.nextId()
    state.personaRevisions[id]={id,persona:persona.id,prior:prior?.id??null,
      number:(prior?.number??0)+1,created:this.now(),fields,...(prior?.placement?{placement:prior.placement}:{})}
    persona.revision=id
  }
  importSillyTavern(input:unknown):PersonaImportReceipt{
    const {fields,placement,imported,warnings,characters:requested}=decodePersona(input)
    const library=requested.length?this.repo.readLibrary?.():undefined
    const characters=requested.filter(id=>library?.characters[id]&&!library.characters[id]!.archived)
    if(characters.length!==requested.length)warnings.push('missing-character')
    if(fields.avatar)ensure(this.assetExists(fields.avatar),'unknown-asset')
    return this.repo.writePersonas(state=>{
      const revisions=Object.values(state.personaRevisions).filter(row=>!state.personas[row.persona]!.deleted)
      const matches=revisions.filter(row=>row.imported?.key===imported.key&&
        (row.imported.fingerprint===imported.fingerprint||sourceFingerprint(row.imported)===imported.fingerprint))
      // Older releases could create two records when the image arrived late.
      // Reuse an exact original match only, never merge or delete either history.
      const candidates=matches.length>1?matches.filter(row=>row.fields.avatar===fields.avatar):matches
      if(matches.length>1){
        warnings.push('legacy-duplicates')
        if(candidates.length!==1)return {revision:null,repeated:true,collision:false,warnings}
      }
      const same=candidates[0]
      if(same){
        const existing=state.personas[same.persona]!
        if(!existing.archived&&characters.length)
          existing.connectedCharacters=[...new Set([...(existing.connectedCharacters??[]),...characters])]
        if(existing.archived)warnings.push('archived')
        else if(fields.avatar){
          const head=state.personaRevisions[existing.revision]!
          // A previously removed avatar is a local choice, even if the head is empty.
          if(!head.fields.avatar&&!revisions.some(row=>row.persona===existing.id&&row.fields.avatar)){
            this.revise(state,existing,{...head.fields,avatar:fields.avatar})
            warnings.push('avatar-added')
          }else if(head.fields.avatar!==fields.avatar)warnings.push('avatar-kept')
        }
        return {revision:existing.archived?null:existing.revision,repeated:true,collision:false,warnings}
      }
      const collision=revisions.some(row=>row.imported?.key===imported.key||
        row.fields.name.toLowerCase()===fields.name.toLowerCase())
      const persona:Persona={id:this.nextId(),connectedCharacters:[...new Set(characters)],revision:'',created:this.now(),archived:false,tags:[]}
      this.revise(state,persona,fields)
      state.personas[persona.id]=persona
      const revision=state.personaRevisions[persona.revision]!
      revision.imported=imported
      if(placement)revision.placement=placement
      if(imported.defaultPersona){
        if(!state.personaDefaults.global?.persona)state.personaDefaults.global={id:'global',persona:persona.id}
        else warnings.push('default-kept')
      }
      return {revision:persona.revision,repeated:false,collision,warnings}
    })
  }
  save(input:unknown){
    const description=(input as {fields?:{description?:unknown}}|null)?.fields?.description
    ensure(typeof description!=='string'||description.length<=personaDescriptionLimit,'persona-description-limit')
    const {id,expectedRevision,fields,tags,label}=savePersona.parse(input)
    ensure(!!id===!!expectedRevision,'stale')
    if(fields.avatar)ensure(this.assetExists(fields.avatar),'unknown-asset')
    const key=this.repo.writePersonas(state=>{
      const persona:Persona=id?this.require(state,id):
        {id:this.nextId(),revision:'',created:this.now(),archived:false,tags:[]}
      if(id)ensure(persona.revision===expectedRevision,'stale')
      const current=state.personaRevisions[persona.revision]
      persona.tags=[...new Map(tags.map(tag=>[tag.toLowerCase(),tag])).values()]
      if(label!==undefined&&(id||label))persona.label=label
      if(!current||JSON.stringify(fields)!==JSON.stringify(current.fields))this.revise(state,persona,fields)
      state.personas[persona.id]=persona
      return persona.id
    })
    return this.editor(key)
  }
  act(input:unknown){
    const {id,action}=personaAction.parse(input)
    return this.repo.writePersonas(state=>{
      const persona=this.require(state,id)
      if(action==='duplicate'){
        const fields=state.personaRevisions[persona.revision]!.fields
        const duplicate={...persona,id:this.nextId(),revision:'',created:this.now(),archived:false}
        delete duplicate.connectedCharacters
        // The copy has no import of its own to read the second name from.
        const label=personaLabel(state,persona)
        if(label)duplicate.label=label
        this.revise(state,duplicate,{...fields,name:fields.name.slice(0,93)+' (copy)'})
        const placement=state.personaRevisions[persona.revision]!.placement
        if(placement)state.personaRevisions[duplicate.revision]!.placement=placement
        state.personas[duplicate.id]=duplicate
        return {id:duplicate.id}
      }
      persona.archived=action==='archive'
      if(persona.archived&&state.personaDefaults.global?.persona===id)
        state.personaDefaults.global={id:'global',persona:null}
      return {id}
    })
  }
  /** New chats with the character start with this persona. Only one persona has a character at a time. */
  connect(input:unknown){
    const {character,persona}=connectPersona.parse(input),card=this.repo.readLibrary?.().characters[character]
    ensure(card&&!card.deleted,'unknown-character')
    this.repo.writePersonas(state=>{
      if(persona)ensure(!this.require(state,persona).archived,'archived-persona')
      for(const item of Object.values(state.personas)){
        const others=(item.connectedCharacters??[]).filter(id=>id!==character)
        if(item.id===persona)item.connectedCharacters=[...others,character]
        else if(others.length!==(item.connectedCharacters?.length??0))item.connectedCharacters=others
      }
    })
    return this.list()
  }
  setDefault(input:unknown){
    const {id}=setPersonaDefault.parse(input)
    this.repo.writePersonas(state=>{
      if(id)ensure(!this.require(state,id).archived,'archived-persona')
      state.personaDefaults.global={id:'global',persona:id}
    })
    return this.list()
  }
  usesAsset(id:string){
    return Object.values(this.repo.readPersonas().personaRevisions).some(revision=>revision.fields.avatar===id)
  }
}
