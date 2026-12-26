// A boundary is measured in history messages, not in injected messages.
// preset/module, runtime lore, persona, lore at the start of the author's note, the note, lore at its end, the request for this reply
export type DepthRank=0|1|2|3|4|5|6
export const guidanceRank=6
export const noteRank=4
export const loreRank=(position:string):DepthRank=>position==='authors-note-start'?3:position==='authors-note-end'?5:1
export type DepthKey={boundary:number;order:number;componentRank:DepthRank;index:number}
export const compareDepth=(a:DepthKey,b:DepthKey)=>
  a.boundary-b.boundary||a.order-b.order||a.componentRank-b.componentRank||a.index-b.index
