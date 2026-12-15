export type InlineText={kind:'text'|'emphasis'|'strong'|'code';text:string;dialogue?:true}
export type NarrativeBlock=
  |{kind:'paragraph'|'quote';lines:InlineText[][]}
  |{kind:'heading';level:number;line:InlineText[]}
  |{kind:'code'|'literal'|'space';text:string}
  |{kind:'list';ordered:boolean;items:{value:number|null;line:InlineText[]}[]}

const maxCharacters=32768
const maxLines=1024
const maxMarks=1024
const heading=/^(#{1,6})[ \t]+(.+)$/
const quote=/^>(?: (.*)|$)/
const item=/^(?:[-+*]|([1-9]\d{0,8})\.)[ \t]+(.+)$/
const fence=/^(\x60{3,})(?:[ \t]*[A-Za-z0-9_+-]{1,32})?[ \t]*$/
const markup=/<\/?[A-Za-z]|<!|<\?|!\[|\]\(|\]\[/

const literal=(text:string):InlineText[]=>[{kind:'text',text}]
function inline(line:string,budget:{remaining:number}):InlineText[]{
  // URL, image and HTML-like lines remain text, including their punctuation.
  if(markup.test(line))return literal(line)
  const output:InlineText[]=[]
  let from=0
  let opener:{marker:string;start:number;end:number}|undefined
  for(const match of line.matchAll(/\x60+|\*+|_+/g)){
    const marker=match[0],start=match.index,end=start+marker.length
    if(line[start-1]==='\\')continue
    const code=marker.startsWith('\x60')
    if(!code&&marker.length>2)continue
    const previous=line[start-1],next=line[end]
    const wordUnderscore=marker[0]==='_'&&!!previous&&!!next&&/[\p{L}\p{N}]/u.test(previous)&&/[\p{L}\p{N}]/u.test(next)
    if(wordUnderscore)continue
    if(opener){
      if(marker!==opener.marker||start===opener.end||!code&&(!previous||/\s/u.test(previous)))continue
      if(from<opener.start)output.push({kind:'text',text:line.slice(from,opener.start)})
      output.push({kind:code?'code':marker.length===2?'strong':'emphasis',text:line.slice(opener.end,start)})
      budget.remaining--
      from=end
      opener=undefined
    }else if(next&&(code||!/\s/u.test(next))){
      opener={marker,start,end}
    }
  }
  if(from<line.length)output.push({kind:'text',text:line.slice(from)})
  return output
}

const pairs:Readonly<Record<string,string>>={'"':'"','“':'”','«':'»','„':'“'}
const delimiters=new Set([...Object.keys(pairs),...Object.values(pairs)])

// A single line, already parsed for Markdown. Never pair across a code run.
// Mismatched or nested delimiters leave the ambiguous run uncolored.
function dialogue(parts:InlineText[],budget:{remaining:number}){
  const result:InlineText[]=[]
  let run:InlineText[]=[]
  function flush(){
    if(!run.length)return
    const text=run.map(p=>p.text).join('')
    const ranges:number[]=[]
    let start=-1,close=''
    for(let i=0;i<text.length;i++){
      const ch=text[i]!
      if(!delimiters.has(ch)||text[i-1]==='\\')continue
      if(start===-1){
        if(!pairs[ch]||ch==='"'&&/[\p{L}\p{N}]/u.test(text[i-1]??''))return result.push(...run)
        start=i
        close=pairs[ch]!
      }else{
        if(ch!==close||ch==='"'&&/[\p{L}\p{N}]/u.test(text[i+1]??''))return result.push(...run)
        if(text.slice(start+1,i).trim())ranges.push(start,i+1)
        start=-1
      }
    }
    if(!ranges.length)return result.push(...run)
    budget.remaining-=ranges.length/2
    if(budget.remaining<0)return
    let at=0,edge=0
    for(const part of run){
      const end=at+part.text.length
      let offset=0
      while(at<end){
        while(at===ranges[edge])edge++
        const length=Math.min(end,ranges[edge]??end)-at
        const piece={...part,text:part.text.slice(offset,offset+length)}
        result.push(edge%2?{...piece,dialogue:true}:piece)
        offset+=length
        at+=length
      }
    }
  }
  for(const part of parts){
    if(part.kind==='code'){flush();run=[];result.push(part)}
    else run.push(part)
  }
  flush()
  return result
}

function blockStart(line:string){
  return !line.trim()||heading.test(line)||quote.test(line)||item.test(line)||fence.test(line)
}
function fencedEnd(line:string,length:number){
  let end=0
  while(line[end]==='\x60')end++
  return end>=length&&/^[ \t]*$/.test(line.slice(end))
}

export function parseNarrative(text:string,colorQuotes=true):NarrativeBlock[]{
  const plain=():NarrativeBlock[]=>[{kind:'literal',text}]
  // A tag resembling the structured protocol belongs to its parser or to raw text.
  if(text.length>maxCharacters||/<\/?obs_/i.test(text))return plain()
  const lines=text.split(/\r\n|\n|\r/)
  if(lines.length>maxLines)return plain()
  const blocks:NarrativeBlock[]=[]
  const budget={remaining:maxMarks}
  for(let position=0;position<lines.length;){
    const line=lines[position]!
    const opening=fence.exec(line),title=heading.exec(line),quoted=quote.exec(line),entry=item.exec(line)
    if(!line.trim()){
      const start=position++
      while(position<lines.length&&!lines[position]!.trim())position++
      blocks.push({kind:'space',text:lines.slice(start,position).join('\n')})
    }else if(opening){
      const start=position++
      while(position<lines.length&&!fencedEnd(lines[position]!,opening[1]!.length))position++
      if(position===lines.length){
        blocks.push({kind:'literal',text:lines.slice(start).join('\n')})
      }else{
        blocks.push({kind:'code',text:lines.slice(start+1,position).join('\n')})
        position++
      }
      budget.remaining--
    }else if(title){
      blocks.push({kind:'heading',level:title[1]!.length,line:inline(title[2]!,budget)})
      position++
      budget.remaining--
    }else if(quoted){
      const content:InlineText[][]=[]
      while(position<lines.length){
        const row=quote.exec(lines[position]!)
        if(!row)break
        content.push(inline(row[1]??'',budget))
        position++
      }
      blocks.push({kind:'quote',lines:content})
      budget.remaining--
    }else if(entry){
      const ordered=entry[1]!==undefined
      const items:{value:number|null;line:InlineText[]}[]=[]
      while(position<lines.length){
        const row=item.exec(lines[position]!)
        if(!row||(row[1]!==undefined)!==ordered)break
        items.push({value:row[1]===undefined?null:Number(row[1]),line:inline(row[2]!,budget)})
        position++
      }
      blocks.push({kind:'list',ordered,items})
      budget.remaining-=items.length
    }else{
      function prose(value:string){
        const parts=inline(value,budget)
        if(!colorQuotes||markup.test(value)||/(?:https?:\/\/|www\.|javascript:|data:)|[<>]/i.test(value)||
          parts.some(p=>p.kind!=='code'&&/[\x60*]|(?:^|\s)_|_(?:$|\s)/.test(p.text)))return parts
        return dialogue(parts,budget)
      }
      const content=[prose(line)]
      position++
      while(position<lines.length&&!blockStart(lines[position]!))content.push(prose(lines[position++]!))
      blocks.push({kind:'paragraph',lines:content})
    }
    if(budget.remaining<0)return plain()
  }
  return blocks
}
