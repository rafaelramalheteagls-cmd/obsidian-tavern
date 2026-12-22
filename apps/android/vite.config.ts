import {existsSync,readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {defineConfig,type Plugin} from 'vite'
import tailwindcss from '@tailwindcss/vite'
import {spellingAssets} from '../web/vite.config.ts'

// The app's own preset is private and is not in the repository, so a build without it says so.
const presetFile=new URL('../../bundled/obsidian-preset.json',import.meta.url)
const bundledPreset=():Plugin=>({name:'bundled-preset',apply:'build',generateBundle(){
  if(existsSync(presetFile))this.emitFile({type:'asset',fileName:'obsidian-preset.json',source:readFileSync(presetFile)})
  else this.warn('bundled/obsidian-preset.json is missing. This build comes without the Obsidian preset.')
}})

// The Android web bundle: the same UI as Windows plus the in-app host worker (apps/android/src/worker).
export default defineConfig({
  plugins:[tailwindcss(),spellingAssets(fileURLToPath(new URL('../web/',import.meta.url))),bundledPreset()],
  optimizeDeps:{exclude:['@sqlite.org/sqlite-wasm']},
  worker:{format:'es'},
  define:{__BUNDLED_PRESET__:JSON.stringify(existsSync(presetFile))},
  build:{target:'es2022',sourcemap:false}
})
