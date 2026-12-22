import {cardRegexRules} from '@tavern/compatibility'
import type {Json,PresetRevision,Repository,SessionConfiguration} from '@tavern/core'
import {sha256Hex} from '@tavern/core'
import {scriptsOf} from './regex-studio.ts'

export type CardRegex={readonly key:string;readonly rules:readonly Json[]}
// A card revision never changes, so its rules are prepared once.
const known=new Map<string,CardRegex|undefined>()

/**
 * The regex rules that the character of this chat brings along. SillyTavern runs them after the preset's, once the
 * owner allows that card. `key` identifies the rules themselves: a card with other rules asks again.
 * They need a preset, like every rule here, and stay off in groups.
 */
export function cardRegex(repo:Repository,configuration:SessionConfiguration|undefined):CardRegex|undefined{
  const revision=configuration?.characterRevision
  if(!revision||!configuration.preset||configuration.group)return
  if(known.has(revision))return known.get(revision)
  const cards=repo.readLibrary?.().characterRevisions
  const card=cards&&Object.hasOwn(cards,revision)?cards[revision]:undefined
  if(!card)return
  const rules=cardRegexRules(card.fields.extensions)
  const result=rules.length?{key:sha256Hex(JSON.stringify(rules)),rules}:undefined
  if(known.size>=256)known.delete(known.keys().next().value!)
  known.set(revision,result)
  return result
}

/** The preset with the card's rules after its own, for running them only. `own` leaves the preset's rules out. */
export function withCardRegex(preset:PresetRevision,card:CardRegex|undefined,own=true):PresetRevision{
  if(!card&&own)return preset
  const {regexStudio:_studio,...rest}=preset
  return {...rest,source:{...preset.source,extensions:{regex_scripts:[...(own?scriptsOf(preset):[]),...(card?.rules??[])]}}}
}
