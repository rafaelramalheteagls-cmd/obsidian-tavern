import type {StoryWaitReason} from '@tavern/contracts'
import type {Translator} from './workspace.tsx'

/** What the trackers call things, and why something is in doubt, in the language of the app. */
export const attributeNames=(t:Translator):Record<string,string>=>({role:t('role','papel'),rank:t('rank','posto'),level:t('level','nível'),condition:t('condition','condição'),hp:'HP',mp:'MP',stamina:t('stamina','vigor'),xp:'XP',
  quantity:t('quantity','quantidade'),category:t('category','categoria'),rarity:t('rarity','raridade'),notes:t('notes','notas'),state:t('state','estado'),objective:t('objective','objetivo'),
  progress:t('progress','progresso'),reward:t('reward','recompensa'),location:t('place','lugar'),activity:t('activity','atividade'),availability:t('availability','disponibilidade'),
  owner:t('owner','dono'),holder:t('with whom it is','com quem está'),'party role':t('role in the party','papel no grupo'),affinity:t('affinity','afinidade'),trust:t('trust','confiança'),bond:t('bond','vínculo')})
export const waitReasons=(t:Translator):Record<StoryWaitReason,string>=>({'two-values':t('one reply said both','uma resposta disse os dois'),
  number:t('the change it wrote does not lead to its number','a mudança escrita não leva ao número'),'not-in-text':t('only the tracker says so, the text does not tell it','só o tracker diz isso, o texto não conta'),
  'not-done':t('the text speaks of it, but not as something that happened','o texto fala disso, mas não como algo que aconteceu'),
  'after-its-end':t('it was over already','já tinha terminado'),'shared-name':t('more than one card or persona has this name','mais de uma ficha ou persona tem este nome')})
