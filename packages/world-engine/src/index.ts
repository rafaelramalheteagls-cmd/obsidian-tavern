import { ensure, snapshot, type Snapshot } from '@tavern/core'
export {looseKey,nameKey} from './names.ts'
export * from './observations.ts'
export * from './claims.ts'
export * from './omp-source.ts'
export * from './world.ts'
export * from './states.ts'
export * from './active.ts'
export * from './evidence.ts'
export * from './telling.ts'

// The native fixture recognizes a single, explicit action notation. No prose inference.
export function reduceTurn(base: Snapshot, revision: string, role: string, text: string, recognizeFixtureAction=true) {
  ensure(text.trim() && text.length <= 32000 && !text.includes('\0'), 'invalid-text')
  let coins = base.coins
  if (role === 'assistant' && recognizeFixtureAction) {
    const rest = text.replace(/\[spend ([1-9]\d{0,5})\]/g, (_, value: string) => {
      coins -= Number(value)
      return ''
    })
    ensure(!/\[spend\b/i.test(rest), 'invalid-action')
  }
  return snapshot(revision, coins)
}
