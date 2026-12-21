import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {dirname,join} from 'node:path'
import {defineConfig,type Plugin} from 'vite'
import tailwindcss from '@tailwindcss/vite'

// Bundle unmodified source data separately. Never import the Node dictionary
// loaders into browser code or inline large dictionaries into JS.
export function spellingAssets(webRoot?:string):Plugin{
  let root:string
  return {
    name:'local-spelling-assets',apply:'build',
    configResolved(config){root=webRoot??config.root},
    generateBundle(){
      const web=createRequire(join(root,'package.json'))
      const engine=web.resolve('nspell')
      const notices=[
        'Obsidian Tavern · Local spelling\nCopyright (c) J Ross Beresford 1993-1999. All Rights Reserved.',
        'VERO is distributed under MPL 2.0 (https://www.mozilla.org/MPL/2.0/).\nThe unmodified source files pt-BR.aff and pt-BR.dic accompany this notice in /spelling/.',
        'nspell\n'+readFileSync(join(dirname(engine),'../license'),'utf8'),
        'is-buffer\n'+readFileSync(join(dirname(createRequire(engine).resolve('is-buffer')),'LICENSE'),'utf8'),
      ]
      for(const [locale,name] of Object.entries({'en-US':'dictionary-en','en-GB':'dictionary-en-gb','pt-BR':'dictionary-pt'})){
        const dir=dirname(web.resolve(name))
        notices.push(name+'\n'+readFileSync(join(dir,'license'),'utf8'))
        for(const ext of ['aff','dic']){
          this.emitFile({type:'asset',fileName:'spelling/'+locale+'.'+ext,source:readFileSync(join(dir,'index.'+ext))})
        }
      }
      this.emitFile({type:'asset',fileName:'spelling/NOTICES.txt',source:notices.join('\n\n')})
    },
  }
}
export default defineConfig({plugins:[tailwindcss(),spellingAssets()],build:{sourcemap:false}})
