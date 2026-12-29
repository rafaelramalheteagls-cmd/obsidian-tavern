import Fastify, { type FastifyRequest } from 'fastify'
import staticFiles from '@fastify/static'
import { fileURLToPath } from 'node:url'
import { nodeInflate } from './desktop-platform.ts'
import { pair } from '@tavern/contracts'
import { ensure,type Gateway,type Repository } from '@tavern/core'
import { FakeGateway, type HttpTransport } from '@tavern/provider-gateway'
import { hash } from './index.ts'
import { CharacterAssets } from './character-assets.ts'
import { DesktopVault } from './desktop-vault.ts'
import { DesktopGrantStore } from './desktop-grant-store.ts'
import { nodeTransport } from '@tavern/provider-gateway/node'
import type { AssetFiles,BackupFolder,CredentialVault,DocumentStore,GrantStore,ImageCodec,IndexFiles,RegexSandbox } from './platform.ts'
import { desktopAssets } from './desktop-asset-files.ts'
import { sharpCodec } from './sharp-codec.ts'
import { DesktopIndexFiles } from './desktop-index-files.ts'
import { DesktopDocuments } from './desktop-documents.ts'
import { nodeRegexSandbox } from './regex-sandbox.ts'
import type { LocalTokenizer } from './models.ts'
import {errorReply} from './http-errors.ts'
import {mountRoutes} from './fastify-routes.ts'
import {createHost,type HostSession} from './host.ts'
import {randomHex} from './web.ts'

// Windows host: picks the desktop platform services and serves the host routes on a loopback Fastify server
// with a one-time pairing link, an HttpOnly session cookie and a CSRF header.
const secret = ()=>randomHex(24)
const sessionMs=12*3600000
export async function openLocal(repo:Repository, gateway:Gateway = new FakeGateway(), serveAssets=true, dataRoot?:string, onPaired?:()=>void,
  tokenizers:readonly LocalTokenizer[]=[],options:{welcome?:boolean;backups?:BackupFolder|undefined;bundledPreset?:string|undefined;vault?:CredentialVault;grants?:GrantStore;documents?:DocumentStore;transport?:HttpTransport;regex?:RegexSandbox;images?:ImageCodec;indexes?:IndexFiles;assets?:AssetFiles}={}) {
  // Windows defaults; tests pass their own adapters.
  const documents=options.documents??(dataRoot?new DesktopDocuments(dataRoot):undefined)
  const vault=options.vault??(dataRoot?new DesktopVault(dataRoot):undefined)
  const grants=options.grants??(dataRoot?new DesktopGrantStore(dataRoot):undefined)
  const assets=options.assets?new CharacterAssets(options.assets,options.images??sharpCodec):dataRoot?desktopAssets(dataRoot,options.images):undefined
  const indexes=options.indexes??(dataRoot?new DesktopIndexFiles(dataRoot):undefined)
  const host=createHost(repo,{root:dataRoot,documents,vault,grants,assets,indexes,backups:options.backups,inflate:nodeInflate,
    transport:options.transport??nodeTransport,regex:options.regex??nodeRegexSandbox},
    {gateway,tokenizers,welcome:options.welcome===true,bundledPreset:options.bundledPreset})
  const server = Fastify({logger:false,bodyLimit:48*1024,requestTimeout:15000})
  server.addContentTypeParser('application/octet-stream',{parseAs:'buffer'},(_req,body,done)=>done(null,body))
  let code = secret()
  const pairUntil = Date.now()+10*60*1000
  const paired = new Map<string,{session:HostSession;csrf:string}>()
  const entry = (req:FastifyRequest) => {
    const token=req.headers.cookie?.match(/(?:^|;\s*)ot=([a-f0-9]{48})(?:;|$)/)?.[1]
    const s=token && paired.get(token)
    ensure(s && s.session.expires > Date.now(),'unauthorized')
    return s
  }
  const session = (req:FastifyRequest) => entry(req).session
  server.setErrorHandler((err,_req,res)=>{
    const {status,body}=errorReply(err)
    res.code(status).send(body)
  })
  server.addHook('onRequest',async(req,res)=>{
    res.headers({
      'content-security-policy':"default-src 'self'; connect-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'",
      'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer',
      'cross-origin-resource-policy':'same-origin'
    })
    const host = '127.0.0.1:'+req.raw.socket.localPort
    const origin = 'http://'+host
    ensure(req.headers.host===host && (!req.headers.origin || req.headers.origin===origin),'forbidden')
    if (req.method==='POST'){
      const type=req.headers['content-type']?.split(';')[0]
      const upload=['/api/character-assets','/api/cards/import/preview','/api/cards/import/recover-v2','/api/engine/import','/api/backup/restore/part'].includes(req.url)&&type==='application/octet-stream'
      ensure(req.headers.origin===origin&&(type==='application/json'||upload),'forbidden')
    }
  })
  server.post('/api/pair',async(req,res)=>{
    const parsed=pair.parse(req.body)
    ensure(Date.now()<pairUntil && code && code===parsed.code,'unauthorized')
    code=''
    const token=secret()
    paired.set(token,{session:host.pair(hash(token),Date.now()+sessionMs),csrf:secret()})
    await host.ready()
    res.header('set-cookie','ot='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200')
    onPaired?.()
    return {paired:true}
  })
  await server.register(async api=>{
    api.addHook('onRequest',async req=>{
      const s=entry(req)
      if(req.method==='POST') ensure(req.headers['x-csrf']===s.csrf,'forbidden')
    })
    api.addHook('preHandler',async req=>{
      if(req.method==='POST')host.beforePost(req.url.split('?')[0]!.slice('/api'.length))
    })
    api.addHook('onSend',async req=>{
      if(req.method==='POST')host.afterPost()
    })
    api.get('/session',async req=>({csrf:entry(req).csrf}))
    api.post('/renew',async(req,res)=>{
      const old=entry(req)
      const token=secret(), csrf=secret()
      for(const [k,v] of paired) if(v===old) paired.delete(k)
      paired.set(token,{session:host.renew(old.session,Date.now()+sessionMs),csrf})
      res.header('set-cookie','ot='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200')
      return {csrf}
    })
    for(const table of host.tables)await mountRoutes(api,table,session)
  },{prefix:'/api'})
  if(serveAssets) await server.register(staticFiles,{root:fileURLToPath(new URL('../../web/dist/',import.meta.url)),dotfiles:'deny'})
  const origin=await server.listen({host:'127.0.0.1',port:0})
  let closing:Promise<void>|undefined
  async function close(){
    // Browsers open spare connections they may never use, and Node would wait for those without a limit.
    const cut=setTimeout(()=>server.server.closeAllConnections(),1500)
    try{await host.close(async()=>{await server.close()})}finally{clearTimeout(cut)}
    paired.clear()
  }
  return {origin,link:origin+'/#pair='+code,close:()=>closing??=close()}
}
