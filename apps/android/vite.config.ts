import {fileURLToPath} from 'node:url'
import {defineConfig} from 'vite'
import tailwindcss from '@tailwindcss/vite'
import {spellingAssets} from '../web/vite.config.ts'

// The Android web bundle: the same UI as Windows plus the in-app host worker (apps/android/src/worker).
export default defineConfig({
  plugins:[tailwindcss(),spellingAssets(fileURLToPath(new URL('../web/',import.meta.url)))],
  optimizeDeps:{exclude:['@sqlite.org/sqlite-wasm']},
  worker:{format:'es'},
  build:{target:'es2022',sourcemap:false}
})
