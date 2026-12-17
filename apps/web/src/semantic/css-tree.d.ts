// Narrow surface used by the experimental worker. The pinned package ships no TS declarations.
declare module 'css-tree' {
  export interface Ast {
    type:string
    name:string
    matcher:string|null
    flags:string|null
    property:string
    important:boolean|string
    value:Ast
    children:Iterable<Ast>&{size:number;first:Ast}
    block:Ast
    prelude:Ast
  }
  export function parse(text:string,options:object):Ast
  export function generate(node:Ast):string
  export function walk(node:Ast,visit:(node:Ast)=>void):void
  export const tokenTypes:Record<string,number>
  export function tokenize(text:string,visit:(type:number)=>void):void
}
