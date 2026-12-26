/** Puts the names of the two sides where a card has `{{user}}` and `{{char}}`. Nothing else is read as a command. Null when the result is longer than `limit`. */
export function projectNames(text:string,names:{readonly user:string;readonly char:string},limit=Infinity):string|null {
  const braces=/\{\{|\}\}/g
  let depth=0,start=0,copied=0,units=0
  const parts:string[]=[]
  for(let match=braces.exec(text);match;match=braces.exec(text)){
    if(match[0]==='{{'){
      if(depth++===0)start=match.index
      continue
    }
    if(depth===0||--depth!==0)continue
    if(text[start-1]==='\\')continue
    const key=/^\s*(user|char)\s*$/i.exec(text.slice(start+2,match.index))?.[1]?.toLowerCase()
    if(key!=='user'&&key!=='char')continue
    units+=start-copied+names[key].length
    if(units>limit)return null
    parts.push(text.slice(copied,start),names[key])
    copied=braces.lastIndex
  }
  if(units+text.length-copied>limit)return null
  return parts.length?parts.join('')+text.slice(copied):text
}
