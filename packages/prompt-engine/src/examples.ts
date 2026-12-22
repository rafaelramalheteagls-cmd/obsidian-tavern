import type {Message} from '@tavern/core'

/**
 * The example dialogue of a card as SillyTavern sends it: one group of system messages for each `<START>` block,
 * opened by `heading`, with one message per speaker. The speaker's name stays in the text, because not every
 * provider accepts a name beside it. Text without speakers stays as one message instead of being dropped.
 */
export function exampleDialogues(text:string,names:{readonly user:string;readonly char:string},heading:string):Message[][]{
  return text.replaceAll('\r','').split(/<START>/i).flatMap(block=>{
    const messages:string[]=[]
    let lines:string[]=[],speaker:string|undefined
    for(const line of block.trim().split('\n')){
      const next=[names.user,names.char].find(name=>line.startsWith(name+':'))
      // Lines before the first speaker belong to its message.
      if(next&&speaker&&next!==speaker){messages.push(lines.join('\n').trim());lines=[]}
      speaker=next??speaker
      lines.push(line)
    }
    messages.push(lines.join('\n').trim())
    const kept=messages.filter(Boolean)
    return kept.length?[[...(heading.trim()?[heading]:[]),...kept].map(content=>({role:'system' as const,content}))]:[]
  })
}

/** `{{original}}` in a card's instruction stands for the preset's own text, once. */
export function withOriginal(card:string,original:string){
  let used=false
  return card.replace(/\{\{\s*original\s*\}\}/gi,()=>{
    if(used)return ''
    used=true
    return original
  }).trim()
}
