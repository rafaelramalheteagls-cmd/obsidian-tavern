import {expect,test} from 'vitest'
import {createServer} from 'node:http'
import {isLoopbackBase,destination} from '@tavern/provider-gateway'
import {remoteRequest} from '../../packages/provider-gateway/src/destination.ts'
import {nodeTransport} from '../../packages/provider-gateway/src/node-transport.ts'

test('local backends on this computer are reachable over plain HTTP; other HTTP hosts are not',async()=>{
  const seen:{url?:string|undefined;auth?:string|undefined}={}
  const server=createServer((req,res)=>{seen.url=req.url;seen.auth=req.headers.authorization;res.setHeader('content-type','application/json');res.end('{"data":[{"id":"local-model"}]}')})
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  const port=(server.address() as {port:number}).port
  try{
    for(const base of ['http://localhost:'+port+'/v1','http://127.0.0.1:'+port+'/v1']){
      expect(isLoopbackBase(base)).toBe(true)
      const response=await remoteRequest(nodeTransport,base,'/models',null,AbortSignal.timeout(5000))
      expect(await response.json()).toEqual({data:[{id:'local-model'}]})
      expect(seen).toEqual({url:'/v1/models',auth:undefined})
    }
    await remoteRequest(nodeTransport,'http://localhost:'+port+'/v1','/models','sk-local-key',AbortSignal.timeout(5000))
    expect(seen.auth).toBe('Bearer sk-local-key')
  }finally{server.close()}
  for(const base of ['http://192.168.1.5:5001/v1','http://example.com/v1','http://localhost.example.com/v1'])
    expect(()=>destination(base)).toThrow('destination')
})
