import {saveDraft} from '@tavern/contracts'
import {ensure,overviewState,type Repository} from '@tavern/core'
import type {DocumentStore} from './platform.ts'

const file='drafts.json'
type Draft={text:string;sent?:string|undefined}

/**
 * What the owner is writing, one text per branch, until it is sent. It is in a file of its own: the story,
 * the search and the backups never have it.
 */
export class Drafts{
  private readonly drafts=new Map<string,Draft>()
  constructor(private repo:Repository,private documents?:DocumentStore){
    try{
      for(const [branch,draft] of Object.entries(JSON.parse(documents?.read(file)??'{}') as Record<string,unknown>)){
        const saved=saveDraft.safeParse({...draft as object,branch})
        if(saved.success)this.drafts.set(branch,saved.data)
      }
    }catch{/* Unreadable: there is nothing to bring back. */}
  }
  /** The text to put back in the message field, unless it did become a message. */
  read(branch:string,history:()=>readonly {id:string}[]){
    const draft=this.drafts.get(branch)
    if(!draft||draft.sent&&history().some(message=>message.id===draft.sent))return {text:''}
    return {text:draft.text}
  }
  save(body:unknown){
    const {branch,text,sent}=saveDraft.parse(body),{branches}=overviewState(this.repo)
    ensure(branches[branch],'invalid-request')
    if(text)this.drafts.set(branch,{text,sent})
    else this.drafts.delete(branch)
    // Deleted chats leave nothing behind.
    for(const id of this.drafts.keys())if(!branches[id])this.drafts.delete(id)
    this.documents?.write(file,JSON.stringify(Object.fromEntries(this.drafts)))
    return {}
  }
}
