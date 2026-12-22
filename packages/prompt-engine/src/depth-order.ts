// A boundary is measured in history messages, not in injected messages.
export type DepthRank=0|1|2|3 // preset/module, runtime lore, persona, author's note
export type DepthKey={boundary:number;order:number;componentRank:DepthRank;index:number}
export const compareDepth=(a:DepthKey,b:DepthKey)=>
  a.boundary-b.boundary||a.order-b.order||a.componentRank-b.componentRank||a.index-b.index
