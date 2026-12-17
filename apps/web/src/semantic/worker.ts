// Stateless across requests and sessions. Never retain source, results or authority here.
import {project} from './parse.ts'

import {compile} from './css.ts'

self.onmessage=({data}:MessageEvent<string|{source:string}>)=>
  self.postMessage(typeof data==='string'?project(data):project(data.source,compile))
