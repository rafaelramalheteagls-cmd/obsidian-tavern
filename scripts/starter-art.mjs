// Renders the starter character art from apps/web/art to the WebP files the app ships: node scripts/starter-art.mjs
import {readdirSync} from 'node:fs'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'

const root=new URL('../apps/',import.meta.url)
const sharp=createRequire(new URL('server/package.json',root))('sharp')
const from=new URL('web/art/',root)
await Promise.all(readdirSync(from).map(name=>{
  const size=name.includes('cover')?{width:1600,height:480}:{width:512,height:512}
  return sharp(fileURLToPath(new URL(name,from)),{density:144}).resize(size).webp({quality:84}).toFile(fileURLToPath(new URL('web/src/starter-art/'+name.replace('.svg','.webp'),root)))
}))
