# Roteiro de validação da versão 0.1.19

Para o proprietário. Cerca de 40 minutos, em duas partes que podem ser feitas em dias diferentes. O objetivo não é achar todos os defeitos: é saber **o que ajuda durante uma história e o que atrapalha**.

Nada aqui muda os prompts nem faz pedidos extras à IA. Só as respostas que você pedir contam no seu provedor.

## Antes de instalar

1. **Configurações → Backup:** salve um backup **fora do aplicativo** e confira se o arquivo está lá. No celular, copie também para o computador ou a nuvem.
2. Anote quantas conversas há e a última mensagem de uma delas. Tenha a chave da IA à mão: ela não vai no backup.
3. Feche o aplicativo por completo. No Android: **Informações do app → Forçar parada**.
4. Instale por cima. **Não desinstale:** no Android, isso apaga as conversas.
5. Abra e compare com o que anotou.

## Preparar (5 min)

1. **Configurações → Modo da interface → Avançado.**
2. **Configurações → Espaço de trabalho:** ligue **Mundo da história no Inspector** e **O que a IA recebe, no Inspector**.
3. Escolha uma história que já tenha a memória automática ligada. Se for testar trackers extras, crie uma **ramificação** ou uma conversa nova antes.

Para abrir o Inspector: na conversa, **Inspecionar prompt**.

## Parte 1: a sua história de sempre (20 min)

Jogue normalmente por uns 10 turnos. Só depois abra o Inspector.

| | Onde | Faça | Pergunta |
| --- | --- | --- | --- |
| 1 | **Conversa longa** | Abra a sua maior conversa. Role para cima, escreva, regenere, deslize entre versões. Busque uma palavra antiga, abra o resultado e use **Ir para a última mensagem** | Ficou rápido? O texto pulou enquanto você lia? |
| 2 | **Mundo da história** | Leia lugar, pessoas e relacionamentos | Você descobriu algo que não lembrava? Algo está errado? |
| 3 | **Quem sabe o quê** | Escolha um segredo da história e veja quem consta que sabe | Bate com a história? |
| 4 | **O que mudou** | Leia a linha do tempo dos fatos | Alguma mudança falta ou está errada? Os links levam ao lugar certo? |
| 5 | **O que a IA recebe, por personagem** | Troque o personagem em **Quem responde** | Isto explicou uma resposta estranha? Ou é detalhe demais? |

## Parte 2: trackers extras (15 min, opcional)

Com o preset que vem no app, só ficam ligados quatro: Mundo, Estados internos, Relacionamentos e Continuidade. **Declarado pelos trackers** precisa de outros.

1. No **Editor de presets**, use **Duplicar preset**. Trabalhe na cópia; o original fica como está.
2. Na cópia, ligue **T05 Inventory** e **T15 NPC Status**. Para uma história com missões, também **T06 Quest Log**. Use a cópia só na conversa de teste.
3. Jogue uns 5 turnos em que um item muda de mãos e alguém muda de lugar.
4. Abra **Mundo da história → Declarado pelos trackers**.

Perguntas: os itens e as pessoas estão certos? Um item sumiu ou apareceu duas vezes? As respostas ficaram mais lentas ou piores? **Cada tracker ligado gasta tokens em toda resposta.**

## O que anotar

Para cada linha, uma nota basta:

| Nota | Quer dizer |
| --- | --- |
| **Usaria** | Abriria de novo durante uma história |
| **Às vezes** | Só quando algo dá errado |
| **Não** | Não faz falta |
| **Confuso** | Pode ser útil, mas não entendi ou deu trabalho |

| | Nota | O que faltou ou sobrou |
| --- | --- | --- |
| Conversas longas | | |
| Mundo da história | | |
| Quem sabe o quê | | |
| O que mudou | | |
| O que a IA recebe | | |
| Trackers extras | | |

E três perguntas: **O que você abriu sem o roteiro mandar? Em que momento quis corrigir algo e não conseguiu? O que tiraria?**

## Minhas suspeitas antes do teste

São palpites meus, para o seu teste confirmar ou derrubar. Ninguém usou estas telas em uma história de verdade ainda.

| | Palpite | O que pode precisar de simplificação |
| --- | --- | --- |
| **Conversas longas** | Útil para todos, sem nada para aprender | |
| **O que mudou** e **Quem sabe o quê** | Os mais úteis durante a história | Estão longe: modo avançado, uma opção e o Inspector. Poderiam ficar ao lado de **Ver memória** |
| **Mundo da história** | Útil ao voltar a uma história depois de dias | A comparação entre ramificações deve ser rara |
| **O que a IA recebe** | Ferramenta de diagnóstico, não de jogo | Tem mais detalhe do que uma sessão pede |
| **Trackers extras** | Só para histórias com itens e missões | Ligar exige duplicar o preset, e gasta tokens |

As suas notas decidem duas coisas: se a etapa 4 da Phase 5 (confirmar e corrigir) vale a pena, e quais telas saem do Inspector, ficam nele ou são retiradas.

## Se algo der errado

- **As conversas não aparecem:** não desinstale nem escolha começar do zero. O aplicativo mostra o que encontrou, e o backup resolve.
- **Uma tela falha:** desligue a opção em **Espaço de trabalho**. As conversas não dependem dela.
