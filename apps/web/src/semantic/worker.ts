// Stateless across requests and sessions. Never retain source, results or authority here.
import {project} from './parse.ts'

self.onmessage=({data}:MessageEvent<string>)=>self.postMessage(project(data))
