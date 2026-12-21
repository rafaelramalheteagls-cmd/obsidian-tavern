import {expect,test} from 'vitest'
import {readFileSync} from 'node:fs'

// Code that the Android WebView bundle shares must use Web APIs only. Node versions are desktop adapters.
const shared=[
  'packages/provider-gateway/src/index.ts','packages/provider-gateway/src/destination.ts',
  'packages/provider-gateway/src/anthropic.ts','packages/provider-gateway/src/gemini.ts','packages/provider-gateway/src/native.ts',
  'packages/core/src/sha256.ts',
  'apps/server/src/regex-service.ts','apps/server/src/regex-profile.ts','apps/server/src/regex-transform.ts',
  'apps/server/src/character-assets.ts','apps/server/src/profiles.ts','apps/server/src/access.ts','apps/server/src/memory-catalog.ts','apps/server/src/memory-shadow-index.ts','apps/server/src/memory-shadow.ts','apps/server/src/omp-history.ts',
  ...['repository','sql','library','lorebooks','personas','presets','memory-window'].map(file=>`packages/database/src/${file}.ts`)
]
test.each(shared)('%s uses no Node built-ins and no Node adapters',file=>{
  const source=readFileSync(file,'utf8')
  expect(source).not.toMatch(/from\s+['"]node:|import\(\s*['"]node:/)
  expect(source).not.toMatch(/\bBuffer\b|\bprocess\./)
  expect(source).not.toMatch(/node-transport|regex-sandbox|sharp-codec|desktop-(vault|documents)|provider-gateway\/node|\.\/node\.ts|\bDatabaseSync\b|desktop-(index-files|asset-files|grant-store|platform)/)
})
