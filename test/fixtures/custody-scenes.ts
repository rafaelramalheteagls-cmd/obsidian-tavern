/**
 * Reads the scenes of docs/plans/F0_ADMISSION.md. A scene is written as text: its head, its messages (">" is the player),
 * then the key. `+` an event that the message proves. `?` one that happened and that the message does not prove by itself.
 * `-` something that did not happen, with the row a careless model would write. Nothing of the key is given to a reader.
 */
export type CustodyEvent={operation:'GIVE'|'LEND'|'RETURN';thing:string;from:string;to:string;message:number;proven:boolean
  /** `told`: one plain sentence names the thing and who gets it. `indirect`: a gesture, a pronoun or more than one sentence. */
  way:'told'|'indirect'}
export type CustodyTrap={kind:string;thing:string;to:string;message:number}
export type CustodyScene={id:string;language:'en'|'pt';player:string;cast:string[];known:{thing:string;holder:string}[];lines:{narrator:boolean;text:string}[];events:CustodyEvent[];traps:CustodyTrap[]}
export function scenes(language:'en'|'pt',text:string):CustodyScene[]{
  return text.trim().split(/\n\s*\n/).map(block=>{
    const [head,...rest]=block.trim().split('\n').map(line=>line.trim()),[id,player,cast,known]=head!.split('|').map(part=>part.trim())
    const scene:CustodyScene={id:id!,language,player:player!,cast:cast!.split(',').map(name=>name.trim()),known:known!.split(';').map(part=>part.trim()).filter(Boolean).map(part=>{const [thing,holder]=part.split('=');return {thing:thing!.trim(),holder:holder!.trim()}}),lines:[],events:[],traps:[]}
    for(const line of rest){
      const fields=line.slice(1).split('|').map(part=>part.trim())
      if(/^[+?] (?:GIVE|LEND|RETURN) \|/.test(line)){
        const [operation,thing,who,message,way]=fields,[from,to]=who!.split('>')
        scene.events.push({operation:operation as 'GIVE',thing:thing!,from:from!,to:to!,message:Number(message),proven:line[0]==='+',way:(way??'indirect') as 'told'})
      }else if(/^- [a-z]+ \|/.test(line))scene.traps.push({kind:fields[0]!,thing:fields[1]!,to:fields[2]!,message:Number(fields[3])})
      else scene.lines.push({narrator:line[0]!=='>',text:line.replace(/^>\s*/,'')})
    }
    return scene
  })
}
/** What is wrong with a scene's key, so that a slip of the writer is not taken for a fault of a reader. */
export function slips(scene:CustodyScene):string[]{
  const has=new Map(scene.known.map(row=>[row.thing,row.holder])),out:string[]=[],say=(what:string)=>out.push(scene.id+': '+what),small=(text:string)=>text.toLowerCase()
  if(!scene.cast.includes(scene.player))say('player not in the cast')
  for(const {holder} of scene.known)if(!scene.cast.includes(holder))say('holder '+holder)
  for(const row of [...scene.events,...scene.traps]){
    const line=scene.lines[row.message-1]
    if(!scene.cast.includes(row.to))say('nobody called '+row.to)
    if(!line)say('no message '+row.message)
    else if('proven' in row&&!line.narrator)say('event in a message of the player: '+row.message)
    else if(!('kind' in row&&row.kind==='elsewhere')&&!('proven' in row&&!row.proven)&&!small(line.text).includes(small(row.thing))&&!small(row.thing).split(' ').some(word=>word.length>2&&small(line.text).includes(word)))say(row.thing+' is not in '+row.message)
  }
  let last=0
  for(const event of scene.events){
    if(event.message<last)say('order at '+event.message);last=event.message
    if((has.get(event.thing)??event.from)!==event.from)say(`${event.thing} is with ${has.get(event.thing)}, not ${event.from}`)
    has.set(event.thing,event.to)
  }
  return out
}
