import type {SillyTavernPresetReceipt} from '@tavern/contracts'
import type {Translator} from './workspace.tsx'

/** What an imported preset keeps switched off, in plain words. */
export function offNotes(off:SillyTavernPresetReceipt['off'],t:Translator):string[]{
  const names=(list:string[])=>list.slice(0,4).join(', ')+(list.length>4?' +'+(list.length-4):'')
  const macros=[...new Set(off.modules.flatMap(item=>item.macros))]
  const controls:Record<string,string>={
    assistant_prefill:t('assistant prefill','prefill do assistente'),
    assistant_impersonation:t('impersonation prefill','prefill de personificação'),
    continue_prefill:t('continue by prefill','continuar por prefill'),
    continue_postfix:t('continue separator','separador do continuar'),
    continue_nudge_prompt:t('continue instruction','instrução de continuar'),
    impersonation_prompt:t('impersonation instruction','instrução de personificação')
  }
  return [
    ...(off.modules.length?[off.modules.length+' '+(off.modules.length===1?t('prompt switched off','prompt desligado'):t('prompts switched off','prompts desligados'))+
      ' ('+names(off.modules.map(item=>item.name))+')'+(macros.length?t(', using macros not supported yet: ',', com macros ainda não suportadas: ')+names(macros):'')]:[]),
    ...(off.rules?[off.rules+' '+(off.rules===1?t('regex rule that changes the prompt switched off','regra de regex que altera o prompt desligada'):
      t('regex rules that change the prompt switched off','regras de regex que alteram o prompt desligadas'))]:[]),
    ...(off.displayOnly?[off.displayOnly+' '+(off.displayOnly===1?t('regex rule kept for display only','regra de regex mantida só na exibição'):
      t('regex rules kept for display only','regras de regex mantidas só na exibição'))]:[]),
    ...(off.controls.length?[t('not used: ','não usado: ')+off.controls.map(key=>controls[key]??key).join(', ')]:[])
  ]
}
