import {expect,test} from 'vitest'
import {once} from 'node:events'
import {connect} from 'node:net'
import {MemoryRepository} from '@tavern/database'
import {openLocal} from './src/http.ts'

test('a connection the browser opened and never used does not hold the app open',async()=>{
  const host=await openLocal(new MemoryRepository(),undefined,false)
  const socket=connect(Number(new URL(host.origin).port),'127.0.0.1')
  socket.on('error',()=>{/* Cut by the server. */})
  await once(socket,'connect')
  // One answered request, so the server has certainly accepted both connections.
  await (await fetch(host.origin+'/api/session')).text()
  const started=Date.now()
  await host.close()
  expect(Date.now()-started).toBeLessThan(4000)
  socket.destroy()
},10_000)
