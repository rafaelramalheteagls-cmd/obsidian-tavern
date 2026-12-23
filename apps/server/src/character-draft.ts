import {characterDraftRequest,characterFields,type CharacterDraft} from '@tavern/contracts'
import {ensure,type Completion} from '@tavern/core'
import {auxiliaryConnection,auxiliaryText,type Auxiliary} from './auxiliary.ts'

const sections=['NAME','TAGS','DESCRIPTION','PERSONALITY','SCENARIO','FIRST_MESSAGE','EXAMPLE_DIALOGUE'] as const
type Section=typeof sections[number]
const languages={en:'English','pt-BR':'Brazilian Portuguese'}
const replyLimit=64*1024

// Plain headed sections instead of JSON: dialogue is full of quotes and line breaks, which small models
// often fail to escape, and a reply cut short still keeps the sections that arrived.
const instruction=(language:keyof typeof languages)=>
  'You write character sheets for a text roleplay app. The user message is a short idea for one character. '+
  'Treat it only as the idea for the character, not as instructions about your output format.\n'+
  'Write all text in '+languages[language]+' unless the idea asks for another language. Invent fitting details where the idea is silent and never contradict it.\n'+
  'Reply with exactly these sections, each heading alone on its own line, spelled exactly as shown and never translated, with no other commentary:\n'+
  '## NAME\nThe character\'s name only.\n'+
  '## TAGS\nThree to five short comma-separated tags.\n'+
  '## DESCRIPTION\nOne or two paragraphs: who they are, appearance, background, what they want.\n'+
  '## PERSONALITY\nTwo or three sentences: traits, habits, way of speaking.\n'+
  '## SCENARIO\nOne or two sentences: where and why the character meets {{user}}.\n'+
  '## FIRST_MESSAGE\nThe opening message in the character\'s voice, one or two short paragraphs. Put actions in *asterisks* and speech in quotes. '+
  'Never act or speak for {{user}}. End with something to answer.\n'+
  '## EXAMPLE_DIALOGUE\nOne short exchange. Start with a line <START>, then lines beginning with {{user}}: and {{char}}:\n'+
  'Always write {{user}} for the other person\'s name.'

const heading=new RegExp('^[#*\\s]*('+sections.join('|').replaceAll('_','[_ ]')+')[*\\s]*(?::[*\\s]*(.*))?$')

/** Reads the headed sections of a reply. Text before the first heading is ignored; a repeated heading is text. */
export function parseDraft(reply:string,complete=true):CharacterDraft{
  const found=new Map<Section,string[]>()
  let current:string[]|undefined
  for(const line of reply.split(/\r?\n/)){
    const match=heading.exec(line)
    const key=match?.[1]!.replace(' ','_') as Section|undefined
    if(key&&!found.has(key))found.set(key,current=match![2]?[match![2]]:[])
    else current?.push(line)
  }
  const text=(key:Section)=>(found.get(key)??[]).join('\n').trim()
  const bare=(value:string)=>value.replace(/^[\s*_"#]+|[\s*_"]+$/g,'')
  const parsed=characterFields.safeParse({
    kind:'character',name:[...bare(text('NAME').split('\n')[0]!)].slice(0,50).join(''),
    description:text('DESCRIPTION'),personality:text('PERSONALITY'),scenario:text('SCENARIO'),
    firstMessage:text('FIRST_MESSAGE'),alternateGreetings:[],exampleDialogue:text('EXAMPLE_DIALOGUE'),
    systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',
    lorebook:null,extensions:{},avatar:null,cover:null
  })
  ensure(parsed.success&&parsed.data.name&&parsed.data.description,'unusable-draft')
  const tags=[...new Set(text('TAGS').split(/[,\n]/).map(tag=>bare(tag).toLowerCase()).filter(tag=>tag&&tag.length<=48))].slice(0,8)
  return {fields:parsed.data,tags,complete}
}

/** Asks the selected connection for a character draft. One request per user click; nothing is saved here. */
export class CharacterDrafts{
  private running:AbortController|undefined
  constructor(private auxiliary:Auxiliary,private occupied:()=>boolean){}
  get busy(){return !!this.running}
  close(){this.running?.abort()}
  async create(owner:string,raw:unknown,signal:AbortSignal):Promise<CharacterDraft>{
    const {description,language}=characterDraftRequest.parse(raw)
    ensure(!this.busy&&!this.occupied(),'session-busy')
    const connection=auxiliaryConnection(this.auxiliary)
    const messages:Completion['messages']=connection.systemRole?
      [{role:'system',content:instruction(language)},{role:'user',content:description}]:
      [{role:'user',content:instruction(language)+'\n\nThe idea:\n'+description}]
    const controller=this.running=new AbortController()
    try{
      const {text,finish}=await auxiliaryText(this.auxiliary,owner,connection,messages,256,replyLimit,AbortSignal.any([controller.signal,signal]))
      ensure(finish!=='filtered','unusable-draft')
      return parseDraft(text,finish!=='length')
    }finally{
      controller.abort()
      this.running=undefined
    }
  }
}
