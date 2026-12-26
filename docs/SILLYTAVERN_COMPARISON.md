# Comparação com o SillyTavern

Pesquisa de 26/12/2026. Compara o SillyTavern 1.19.1 com o Obsidian Tavern 0.1.15, tela por tela, para decidir o que vale trazer.

**Como foi feita:** leitura do código da interface dos dois aplicativos. O SillyTavern não foi aberto e usado nesta pesquisa. Ele serve só como referência de comportamento: a licença dele (AGPL) não permite copiar código para cá sem consequências.

**Tamanho:** P = pequeno, M = médio, G = grande. É uma estimativa relativa, feita antes de detalhar cada item.

## Resumo

- Já temos o essencial: personagens, personas, lorebooks, presets, regex, grupos, ramificações, busca, exportação e tradução.
- O que mais falta está **no uso diário do chat**: renomear a conversa, apagar ou esconder uma mensagem, passar respostas com o dedo, ver a hora e reencontrar a conversa certa numa lista.
- As maiores ausências são **respostas rápidas, voz, imagens e fundo de tela**.
- Muita coisa do SillyTavern não vale trazer: dezenas de controles técnicos, a linguagem de comandos e extensões com acesso livre ao aplicativo.

## Recomendação: o que fazer e em que ordem

### Grupo 1 — Conversa do dia a dia

São as faltas mais sentidas por quem vem do SillyTavern. Nenhuma pede serviço externo.

**Situação: os sete itens foram feitos depois da versão 0.1.15.** Veja [como usar](OPERATIONS.md#everyday-chat).

| # | Facilidade | Como ficaria | Tamanho |
| --- | --- | --- | --- |
| 1 | Renomear a conversa | Um botão na lista e no topo do chat. Hoje só dá pelo formulário da sessão, dentro de Campanhas | P |
| 2 | Lista de conversas melhor | Foto do personagem, data e trecho da última mensagem; fixar as favoritas | M |
| 3 | Passar respostas com o dedo | Deslizar a última resposta para ver a anterior ou a próxima; setas do teclado no Windows | P |
| 4 | Esconder uma mensagem da IA | A mensagem continua na tela, marcada, mas não vai no pedido | M |
| 5 | Apagar uma mensagem | Tira só aquela mensagem. Hoje só existe voltar até um ponto | M |
| 6 | Hora em cada mensagem | Opção em Aparência, desligada por padrão | P |
| 7 | "Nova conversa com este personagem" | No menu do chat, mantendo persona, lorebooks e preset | P |

Os itens 4 e 5 mexem no histórico, nos resumos e nos fatos da memória. Precisam de mais testes que os outros.

### Grupo 2 — Escrever com menos esforço

**Situação: todos os itens deste grupo foram feitos.**

| # | Facilidade | Como ficaria | Tamanho |
| --- | --- | --- | --- |
| 8 | Respostas rápidas | Botões acima do campo de texto, com frases salvas: "pule para o dia seguinte", "descreva o lugar". Só texto, sem comandos | M |
| 9 | Regenerar com orientação | Escrever um pedido curto antes de regenerar: "mais curta", "sem falar por mim". Vale só para aquela resposta | M |
| 10 | Persona fixa por personagem | Ao abrir conversa com o personagem X, já entra a persona Y | P |
| 11 | Cenário só desta conversa | Trocar o cenário sem mexer na ficha | M |
| 12 | Negrito, itálico e aspas | Botões ou atalhos no campo de texto | P |

O item 9 não existe como botão próprio no SillyTavern básico; foi sugerido a partir do que falta nos dois.

### Grupo 3 — Ambiente

**Situação: os cinco itens foram feitos.** Veja [como ouvir uma mensagem](OPERATIONS.md#listen-to-a-message).

| # | Facilidade | Como ficaria | Tamanho |
| --- | --- | --- | --- |
| 13 | Imagem de fundo do chat | Uma geral e uma por conversa, com controle de escurecimento para manter a leitura | M |
| 14 | Estilo das mensagens | Escolher entre o atual, balões e documento | M |
| 15 | Aviso de resposta pronta | Som no Windows. No celular, notificação quando o aplicativo está em segundo plano | P / M |
| 16 | Ouvir a mensagem | Usar primeiro a voz do próprio aparelho, sem custo | M |
| 17 | Galeria do personagem | Várias imagens guardadas na ficha | M |

O aviso (15) e a voz (16) não precisam de componente de terceiros nem de permissão nova: a parte nativa do próprio aplicativo cobre os dois.

### Grupo 4 — Projetos maiores

| # | Facilidade | Observação | Tamanho |
| --- | --- | --- | --- |
| 18 | Grupos mais naturais | Quem é citado responde, tagarelice de cada um, rodadas automáticas, saudação por membro | G |
| 19 | Mandar foto para a IA | Só em modelos que aceitam imagem | G |
| 20 | Gerar imagem da cena | Cobrança separada do provedor de imagens | G |
| 21 | Expressões do personagem | A imagem muda conforme a emoção. Depende da galeria (17) | G |
| 22 | Baixar personagem por link | De sites conhecidos. O aplicativo passaria a acessar esses sites | M |
| 23 | Documentos anexados | Textos longos consultados por trecho, sem mandar tudo | G |
| 24 | Modelos locais com formato próprio | KoboldCpp e similares pela via de texto puro | G |

## Tela por tela

Legenda: ✅ temos · 🟡 em parte · ❌ falta

### 1. Início

| SillyTavern | Nós | Vale trazer? |
| --- | --- | --- |
| Conversas recentes com foto, nome, data e fixação | 🟡 lista de recentes, sem foto nem fixação | Sim, item 2 |
| Conversa temporária, que não fica salva | ❌ | Talvez depois; pouco uso |
| Personagens de exemplo | ✅ quatro, em dois idiomas | — |
| Primeira configuração | ✅ assistente guiado, mais completo | — |

### 2. Chat e campo de texto

| SillyTavern | Nós | Vale trazer? |
| --- | --- | --- |
| Continuar, regenerar, alternativas | ✅ | — |
| IA escreve a sua fala | ✅ | — |
| Deslizar com o dedo e setas do teclado | ❌ só botões | Sim, item 3 |
| Lista de todas as respostas alternativas | 🟡 uma por vez | Depois do item 3 |
| Copiar, editar, traduzir | ✅ | — |
| Criar ramificação | ✅ | — |
| Ponto salvo com nome (checkpoint) | 🟡 a ramificação faz o papel, mas não aceita nome próprio | Nome na ramificação, junto do item 1 |
| Esconder mensagem da IA | ❌ | Sim, item 4 |
| Apagar uma ou várias mensagens | ❌ só voltar até um ponto | Sim, item 5 |
| Mover mensagem para cima ou para baixo | ❌ | Não: desmonta a memória da história |
| Raciocínio da IA em bloco recolhível | 🟡 aparece durante a resposta; não vira parte da mensagem | Talvez |
| Continuar sozinho quando a resposta para cedo | ❌ | Talvez, desligado por padrão: gasta pedidos |
| Refazer sozinho resposta curta ou com palavra proibida | ❌ | Não: gasta pedidos sem avisar |
| Nota do autor | ✅ por conversa; sem intervalo nem padrão geral | Intervalo de mensagens, se fizer falta |
| Anexar imagem ou arquivo | ❌ | Itens 19 e 23 |
| Hora, número, tempo e tokens em cada mensagem | ❌ | Só a hora, item 6 |

### 3. Conversas salvas

| SillyTavern | Nós | Vale trazer? |
| --- | --- | --- |
| Renomear | 🟡 escondido em Campanhas | Sim, item 1 |
| Excluir, exportar em JSONL e texto | ✅ | — |
| Importar um arquivo de conversa | 🟡 só pela pasta completa do SillyTavern | Sim, pequeno; ajuda quem migra pelo celular |
| Buscar nas mensagens | ✅ em todas as conversas | — |
| Transformar conversa em grupo | ✅ adicionando personagem | — |
| Iniciar outra conversa com o mesmo personagem | 🟡 pela tela Nova conversa | Sim, item 7 |

### 4. Personagens

| SillyTavern | Nós | Vale trazer? |
| --- | --- | --- |
| Criar, editar, duplicar, favoritar, arquivar, etiquetar | ✅ | — |
| Busca, filtros, ordem, grade ou lista, ações em lote | ✅ | — |
| Ver a ficha de dentro do chat | ✅ | — |
| Criar a partir de uma descrição | ✅ só nós | — |
| Etiquetas viram pastas | 🟡 temos coleções | Não |
| Total de tokens da ficha | 🟡 por campo, no editor | Sim, pequeno: total e aviso de ficha muito grande |
| Baixar por link | ❌ | Item 22 |
| Abrir a origem da ficha no site | ❌ | Não |
| Galeria de imagens | ✅ | Item 17, feito |
| Modo sem spoilers | ❌ | Sim, pequeno: esconder a ficha até a pessoa pedir |
| Cenário próprio da conversa | ✅ | Item 11, feito |
| Fichas CHARX | ❌ | Já está no roadmap |

### 5. Personas

| SillyTavern | Nós | Vale trazer? |
| --- | --- | --- |
| Criar, duplicar, buscar, persona padrão | ✅ | — |
| Trocar dentro do chat | ✅ | — |
| Segundo nome para diferenciar versões | ✅ | — |
| Prender a persona a um personagem | ✅ | — |
| Lorebook da persona | 🟡 guardado na importação, sem uso | Sim, junto do item 10 |

### 6. Lorebooks

| SillyTavern | Nós | Vale trazer? |
| --- | --- | --- |
| Chaves, lógica, recursão, chance, grupos, duração e filtros | ✅ | — |
| Ligar e desligar no chat | ✅ | — |
| Ver por que uma entrada entrou | ✅ mais detalhado | — |
| Mover ou copiar entrada para outro lorebook | ❌ não encontrado | Sim, pequeno |
| Preencher títulos vazios com as chaves | ❌ não encontrado | Sim, pequeno |
| Ativação por semelhança de sentido | ❌ | Depois; pede outro tipo de modelo |

### 7. Grupos

| SillyTavern | Nós | Vale trazer? |
| --- | --- | --- |
| Ordem da lista, pedir a um, deixar um de fora | ✅ | — |
| Resposta por menção e tagarelice | ❌ | Item 18 |
| Modo automático | ❌ | Item 18, com limite de rodadas |
| Juntar as fichas em um pedido | ❌ | Item 18 |

### 8. Presets, formato e regex

| SillyTavern | Nós | Vale trazer? |
| --- | --- | --- |
| Presets com módulos, ordem e profundidade | ✅ | — |
| Regex do preset, da ficha e gerais | ✅ | — |
| Histórico de versões | ✅ só nós | — |
| `{{random}}`, `{{pick}}`, `{{roll}}`, data e hora | ❌ | Sim, médio: muitos presets e fichas usam |
| Ajustes de amostragem vindos do preset | ❌ | Sim, já está no roadmap |
| Modelos de contexto e instrução | ❌ | Item 24 |
| Dezenas de amostradores, viés de tokens, CFG | 🟡 os principais | Não |

### 9. Conexões

| SillyTavern | Nós | Vale trazer? |
| --- | --- | --- |
| Dezenas de provedores com tela própria | 🟡 principais e endereço compatível | Não: a via compatível cobre boa parte |
| Trocar de conexão ou modelo no chat | ✅ com custo estimado | — |
| Testar a conexão | ✅ | — |
| Saldo do OpenRouter | ❌ | Sim, pequeno, a pedido da pessoa |
| Entrar no OpenRouter sem copiar chave | ❌ | Sim, médio: tira o passo mais difícil para novatos |
| Busca na web e ferramentas | ❌ | Depois |

### 10. Aparência e configurações

| SillyTavern | Nós | Vale trazer? |
| --- | --- | --- |
| Cores, fonte, tamanho, largura, temas, importar e exportar | ✅ | — |
| Imagem de fundo | ✅ | Item 13, feito |
| Balões e documento | ✅ | Item 14, feito |
| Buscar nas configurações | ❌ | Não agora: nossas abas são poucas |
| CSS livre | ❌ | Não por enquanto: quebra a cada atualização |
| Painéis arrastáveis | 🟡 largura ajustável | Não |
| Limpeza de arquivos sem uso | 🟡 por imagem | Depois |
| Cópia automática diária | ✅ | — |

### 11. Extensões que vêm com o SillyTavern

| Extensão | Nós | Vale trazer? |
| --- | --- | --- |
| Resumo | ✅ mais completo: capítulos, fatos e trechos exatos | — |
| Tradução | ✅ pela IA conectada | — |
| Regex | ✅ | — |
| Perfis de conexão | ✅ | — |
| Contador de tokens | 🟡 nas estimativas | Não |
| Respostas rápidas | ✅ só texto, sem comandos | — |
| Voz | ✅ a do próprio aparelho | — |
| Geração de imagem | ❌ | Item 20 |
| Descrição de imagem | ❌ | Item 19 |
| Expressões | ❌ | Item 21 |
| Galeria | ✅ | Item 17, feito |
| Banco de documentos e busca por sentido | ❌ | Item 23 |
| Extensões de terceiros | ❌ | Só isoladas e com permissão |

## Onde já estamos à frente

- **Celular:** aplicativo próprio. O SillyTavern não tem aplicativo oficial para Android; o caminho dele é o Termux ou o navegador.
- **Memória:** resumos ligados às mensagens, capítulos e fatos que a pessoa corrige.
- **Segurança da história:** ramificações, versões de fichas e presets, e cópia diária.
- **Começo:** assistente de conexão, modo Simples e personagem criado por descrição.
- **Custo:** estimativa ao trocar de modelo no chat.
- **Explicação:** motivo de cada entrada do lorebook ter entrado ou não.

## O que é melhor não trazer

- **Linguagem de comandos (STscript).** É potente, mas é programação. Respostas rápidas cobrem o uso comum.
- **Extensões com acesso livre.** Poderiam ler chaves e conversas.
- **Todos os amostradores.** Confundem mais do que ajudam em modelos online.
- **Repetição automática de respostas.** Gasta pedidos sem a pessoa perceber.

## Já decidido

- Importar o `.zip` do SillyTavern no Android está adiado.
- O limite inicial de contexto continua em 32.000.
- Loja e APK assinado ficam para quando o dono pedir.

## Limites desta pesquisa

- Não há dados de quais recursos do SillyTavern são mais usados. Uma busca na web não encontrou um ranking confiável. A ordem acima vem do que o código mostra, dos relatos de quem testa no celular e do modo como o aplicativo é usado.
- "Falta" significa que não foi encontrado no código da versão 0.1.15.

## Fontes

- Código do SillyTavern 1.19.1, revisão `82b64a4`.
- [Ramificações e pontos salvos](https://docs.sillytavern.app/usage/core-concepts/chatfilemanagement/)
- [Extensões](https://docs.sillytavern.app/extensions/)
- [Instalação no Android](https://docs.sillytavern.app/installation/android-%28termux%29/)
- [Roadmap](ROADMAP.md) e [matriz de compatibilidade](COMPATIBILITY_MATRIX.md) deste projeto.
