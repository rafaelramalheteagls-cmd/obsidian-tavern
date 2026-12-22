import type {Inspection} from '@tavern/contracts'
import type {ReactNode} from 'react'
import type {Translator} from './workspace.tsx'
import {modelDiagnostics} from './BudgetDetails.tsx'

const labels:Record<string,[string,string]>={
  ...modelDiagnostics,
  'stale':['The branch or settings changed. Compile a fresh preview.','A ramificação ou as configurações mudaram. Compile uma nova prévia.'],
  'assistant-required':['This operation needs an existing assistant reply.','Esta operação exige uma resposta anterior do assistente.'],
  'invalid-preset-binding':['The selected preset revision or order is unavailable.','A revisão ou ordem selecionada do preset está indisponível.'],
  'invalid-budget':['The selected budget is invalid.','O orçamento selecionado é inválido.'],
  'invalid-request':['The selected inspection could not be compiled.','A inspeção selecionada não pôde ser compilada.'],
  'unsupported-macro':['This active template uses an unsupported macro.','O módulo ativo usa uma macro incompatível.'],
  'malformed-macro':['Check the macro delimiters and arguments.','Confira os delimitadores e os argumentos da macro.'],
  'unsupported-macro-nesting':['Nested macro calls are outside the reviewed subset.','Chamadas de macro aninhadas estão fora do subconjunto verificado.'],
  'macro-limit':['Macro compilation exceeded a safety limit.','A compilação de macros excedeu um limite de segurança.'],
  'unsupported-provider-prefill':['Assistant prefill requires a verified provider capability.','O preenchimento do assistente exige um recurso verificado do provedor.'],
  'unsupported-continue-postfix':['The continuation separator is outside the verified values.','O separador da continuação está fora dos valores verificados.'],
  'omp-continuation-complete':['The structured footer is complete. Send a new turn to advance the scene.','O rodapé estruturado está completo. Envie um novo turno para avançar a cena.'],
  'omp-continuation-ambiguous':['The cutoff is ambiguous or malformed. Regenerate or choose an alternative.','O ponto de corte é ambíguo ou malformado. Regenere ou escolha uma alternativa.'],
  'omp-continuation-contract-changed':['The prefix used a different structural contract. Choose an alternative or regenerate with the current configuration.','O prefixo usou outro contrato estrutural. Escolha uma alternativa ou regenere com a configuração atual.'],
  'missing-continue-prefix':['Continue requires an existing assistant reply.','Continuar exige uma resposta existente do assistente.'],
  'prompt-regex-skipped':['A regex rule that changes the prompt was skipped because it uses something not supported yet.','Uma regra de regex que muda o prompt foi ignorada porque usa algo ainda não suportado.'],
  'prompt-regex-failed':['A regex rule that changes the prompt took too long or produced too much text. Turn it off in the preset, under Regex.','Uma regra de regex que muda o prompt demorou demais ou gerou texto demais. Desative-a no preset, em Regex.'],
  'prompt-regex-pending':['The chat changed while its regex rules were running. Try again.','A conversa mudou enquanto as regras de regex rodavam. Tente de novo.'],
  'unsupported-mode-control':['This mode requires imported controls that Tavern cannot compile yet.','Este modo exige controles importados que o Tavern ainda não compila.'],
  'unsupported-output-mode':['An output contract is incompatible with the selected operation.','Um contrato de saída é incompatível com a operação selecionada.'],
  'compatibility-depth-ties':['This preview uses Tavern’s stable depth tie order. Upstream grouping and role ties are unverified.',
    'A prévia usa a ordem estável do Tavern em empates de profundidade. O agrupamento e os empates de papéis na origem ainda não foram verificados.'],
  'unknown-context-marker':['No authorized context source is mapped to this marker.','Nenhuma fonte de contexto autorizada está mapeada para este marcador.'],
  'duplicate-context-marker':['This context source was already selected by another marker.','Esta fonte de contexto já foi selecionada por outro marcador.'],
  'unsupported-marker-placement':['Context markers require relative placement and an empty template.','Marcadores de contexto exigem posição relativa e modelo vazio.'],
  'context-overflow':['The plan exceeds the available input or output budget. Reduce enabled content or adjust the approved limits.',
    'O plano ultrapassa o orçamento de entrada ou saída. Reduza o conteúdo ativo ou ajuste os limites aprovados.'],
  'lore-history-omp-skipped':['Lore skipped an unsafe historical reply. Your story and lore settings are unchanged. Regenerate or select another reply if you need its keys to count.',
    'O lore ignorou uma resposta antiga com estrutura insegura. A história e as configurações foram preservadas. Regenere ou selecione outra resposta se precisar usar suas chaves.'],
  'lore-history-omp-processing-limit':['Lore skipped a historical reply that exceeded OMP parser limits. The original reply is unchanged.',
    'A lore pulou uma resposta do histórico que excedeu os limites do parser OMP. A resposta original não foi alterada.'],
  'lore-history-omp-search-limit':['Lore skipped historical prose that exceeded the available search budget. The original reply is unchanged.',
    'A lore pulou prosa do histórico que excedeu o orçamento de busca. A resposta original não foi alterada.'],
  'manual-memory-overflow':['Shorten or disable Manual memory before sending.','Encurte ou desative a memória manual antes de enviar.'],
  'empty-prompt':['The selected modules and context produced no messages.','Os módulos e o contexto selecionados não produziram mensagens.'],
  'message-limit':['A message or the message count exceeds the provider-independent limit.','Uma mensagem ou a quantidade de mensagens ultrapassa o limite.'],
  'message-count-limit':['The projected prompt exceeds 2,048 messages after pruning eligible turns.','O prompt projetado ultrapassa 2.048 mensagens após podar os turnos elegíveis.'],
  'message-length-limit':['A projected message exceeds 32,000 UTF-16 units.','Uma mensagem projetada ultrapassa 32.000 unidades UTF-16.']
}
export function diagnosticText(code:string,t:Translator){return labels[code]?t(...labels[code]!):code}
export function CompilationStatus({inspection,t,children}:{inspection:Inspection;t:Translator;children?:ReactNode}){
  const binding=inspection.binding
  const activation=inspection.pro?.kind==='activation-only'
  const compiled=inspection.status!=='blocked'&&inspection.dispatchEligible!==false
  return <section className="compileStatus" aria-label={t('Compilation status','Estado da compilação')}>
    <strong>{activation?t('Activation-only preview','Prévia apenas da ativação'):
      compiled?t('Complete compilation','Compilação completa'):t('Compilation blocked','Compilação bloqueada')}</strong>
    {binding&&<><p>{binding.strategy==='native'?t('Native Mode','Modo nativo'):t('Compatibility Mode','Modo de compatibilidade')} ·
      {' '+t('Scope','Escopo')+' '+binding.order+' · '+inspection.trigger}</p>
    <p>{t('Preset revision','Revisão do preset')} <code>{binding.revision}</code></p></>}
    <p>{activation?t('Module selection only. There is no compiled request.','Apenas seleção de módulos. Nenhuma solicitação foi compilada.'):
      compiled?t('The compiled message plan passed validation. Dispatch still requires the connection’s normal authorization.',
      'O plano de mensagens foi validado. O envio ainda exige a autorização normal da conexão.'):
      t('Resolve the diagnostics before dispatch. No message plan is available.','Resolva os diagnósticos antes do envio. Nenhum plano de mensagens está disponível.')}</p>
    {!!inspection.contracts?.length&&<p>{t('Contracts','Contratos')} · {inspection.contracts.join(' · ')}</p>}
    {children}
  </section>
}
