import type {CardFieldProblem} from '@tavern/contracts'
import {commitUnconfirmed} from '@tavern/database/portable'
import {engineErrors} from './engine.ts'
import {CompilationBlocked} from './prepare-generation.ts'

// Error codes that may cross the HTTP boundary. Anything else becomes invalid-request.
const storageCodes=['database-busy','database-unsafe','database-damaged','storage-full','save-unconfirmed']
const known=new Set<string>([
  'card-field',
  'unknown-library-item','backup-format','backup-version','backup-damaged','backup-expired','backup-folder','backup-copy','invalid-lore-input','lore-plan-limit','unknown-lorebook','unknown-lorebook-revision','invalid-lorebook-entry','invalid-lorebook-binding',
  'archived-lorebook','lorebook-file-size','lorebook-library-full','lorebook-stage-full','lorebook-stage-expired',
  'invalid-lorebook-target','lorebook-edit-redacted','lorebook-edit-metadata','no-embedded-lorebook','invalid-lorebook-dialect','compilation-blocked','no-prose','unusable-draft','unusable-summary','unusable-translation','invalid-summary','reasoning-only','interrupted','unsupported',...engineErrors,'card-json','card-json-size','card-json-complexity','card-json-key','card-json-duplicate','card-shape','card-lorebook','card-format','card-version','card-file-size','card-png','card-png-crc','card-png-metadata','card-png-duplicate','card-png-missing','card-v2-recovery','card-base64','card-animation','card-stage-full','card-stage-expired','card-target-mismatch','stale','key-conflict','unauthorized','forbidden','unknown-branch','context-overflow','invalid-balance','invalid-text','destination','delete-credential-first','authorization-required','connection-required','credential-unavailable','credential-storage','model-required','budget-exhausted','operation-not-authorized','timeout','rate-limit','quota','permission','upstream','network','tls','dns','redirect','empty','protocol','unknown-character','unknown-character-revision','character-too-large','archived-character','unknown-collection','collection-name-taken','too-many-collections','asset-size','asset-dimensions','asset-in-use','asset-busy','unknown-asset','unsafe-asset-path','animated-image','invalid-image','persona-description-limit','message-limit','unknown-persona','unknown-persona-revision','archived-persona','campaign-unavailable','campaign-archived','session-busy','invalid-session','invalid-opening','invalid-character-binding','invalid-persona-binding','unknown-profile','invalid-campaign-character','chat-file-size','chat-jsonl','chat-size','chat-shape','chat-empty','invalid-import',
  ...storageCodes])

/** Names what in a card stopped its import, never its text. */
export class CardFieldError extends Error{
  constructor(readonly field:CardFieldProblem){super('card-field')}
}

/** Failures of SQLite or the disk. node:sqlite tells them by its own sentences, the WebAssembly build by the name of the code. */
export function storageProblem(err:unknown){
  const message=err instanceof Error?err.message:''
  if(storageCodes.includes(message))return message
  if(commitUnconfirmed(err))return 'save-unconfirmed'
  if(/SQLITE_FULL|disk is full/.test(message))return 'storage-full'
  if(/SQLITE_(CORRUPT|NOTADB)|disk image is malformed|not a database/.test(message))return 'database-damaged'
  if(/SQLITE_(BUSY|LOCKED|IOERR|CANTOPEN)|database is locked|disk I\/O error|unable to open database/.test(message))return 'database-busy'
}
export function errorReply(err:unknown){
  const message=err instanceof Error ? err.message : ''
  const code=storageProblem(err)??(known.has(message)?message:'invalid-request')
  const status=typeof err==='object'&&err!==null&&'statusCode' in err&&err.statusCode===413?413:
    code==='unauthorized'?401:code==='forbidden'?403:['stale','key-conflict'].includes(code)?409:
      storageCodes.includes(code)?503:400
  return {status,body:{code,...(err instanceof CompilationBlocked?{inspection:err.inspection}:{}),...(err instanceof CardFieldError?{field:err.field}:{})}}
}
