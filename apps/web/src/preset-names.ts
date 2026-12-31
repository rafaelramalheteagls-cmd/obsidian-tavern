import type {EngineEditor,EngineModule} from '@tavern/contracts'
import type {Translator} from './workspace.tsx'

/** Portuguese names for the modules and headings of the Obsidian preset. Only the screen uses them. */
const portuguese:Record<string,string>={
  'Hybrid Prose':'Prosa híbrida','Player Agency':'Controle do jogador','NPC Autonomy':'Autonomia dos NPCs','Continuity':'Continuidade',
  'Perspective':'Perspectiva','Scene Pacing':'Ritmo da cena','Language and Dialogue':'Idioma e diálogo','Core Directive':'Diretriz central',
  'Context Authority':'Autoridade do contexto','Module Coordination':'Coordenação dos módulos','Fictional Reality':'Realidade ficcional',
  'Main Prompt':'Prompt principal','Anti-AI Prose':'Prosa sem cara de IA','Cinematic':'Cinematográfico','Literary':'Literário',
  'Naturalistic':'Naturalista','Dark & Gritty':'Sombrio e cru','Dynamic':'Dinâmico',
  'Concise · 100–250 words':'Concisa · 100–250 palavras','Balanced · 250–500 words':'Equilibrada · 250–500 palavras',
  'Detailed · 500–900 words':'Detalhada · 500–900 palavras','Extended · 900–1400 words':'Longa · 900–1400 palavras',
  'Character Fidelity':'Fidelidade ao personagem','Independent Motivation':'Motivação própria','Knowledge Boundaries':'Limites do que cada um sabe',
  'Emotional Continuity':'Continuidade emocional','Social Dynamics':'Dinâmica social','Anti-Sycophancy':'Sem bajulação',
  'Relationship Development':'Evolução das relações','Character Growth':'Crescimento do personagem','Hidden Intentions':'Intenções ocultas',
  'Living World':'Mundo vivo','Organic Events':'Eventos naturais','Offscreen Activities':'Vida fora de cena','Time Progression':'Passagem do tempo',
  'Environment':'Ambiente','Consequences':'Consequências','Canon Fidelity':'Fidelidade à obra original','Factions':'Facções','Economy':'Economia',
  'Anime & Comedy':'Anime e comédia','Slow Burn':'Romance lento','Mystery':'Mistério','Horror':'Terror','Slice of Life':'Cotidiano',
  'Adventure':'Aventura','Political Intrigue':'Intriga política','Mature Themes':'Temas adultos','Adult Relationships':'Relações adultas',
  'Intimacy & Romantic Tension':'Intimidade e tensão romântica','Fade to Black':'Corte antes da cena íntima','Direct Language':'Linguagem direta',
  'Narrative Combat':'Combate narrativo','Numeric Combat':'Combate com números','Exploration':'Exploração','Social Play':'Interação social',
  'Survival and Economy':'Sobrevivência e economia','Investigation':'Investigação','Power Scaling':'Escala de poder','Progression':'Progressão',
  'Skills':'Habilidades','Health':'Saúde','Inventory':'Inventário','Quests':'Missões','Reputation':'Reputação','Crafting':'Criação de itens',
  'Encounters':'Encontros','Game Master':'Mestre de jogo','Sandbox':'Mundo aberto','Multiple Perspectives':'Várias perspectivas',
  'Diegetic Interfaces':'Interfaces do mundo','OOC Commands':'Comandos fora do personagem','Adaptive Reasoning':'Raciocínio adaptativo',
  'Lean Reasoning':'Raciocínio enxuto','Universal Adapter':'Adaptador universal','Grounded Creativity':'Criatividade contida',
  'Balanced Creativity':'Criatividade equilibrada','Expressive Creativity':'Criatividade expressiva','Unpredictable Creativity':'Criatividade imprevisível',
  'Narrative Variation':'Variação narrativa','Context Economy':'Economia de contexto','Dialogue Driven':'Foco em diálogo',
  'Atmosphere Driven':'Foco em atmosfera','Character Driven':'Foco em personagem','World State':'Estado do mundo','Opening Only':'Estado do mundo só no começo',
  'Opening + End':'Estado do mundo no começo e no fim','Internal States':'Estados internos','Relationships':'Relações','Character Status':'Estado do personagem',
  'Quest Log':'Diário de missões','Combat':'Combate','Timeline':'Linha do tempo','Party':'Grupo','NPC Status':'Estado dos NPCs','Event Log':'Registro de eventos',
  'Quest Notice':'Aviso de missão','Letter':'Carta','Chat Message':'Mensagem de chat','Newspaper':'Jornal','Poster':'Cartaz',
  'Shop Listing':'Lista de loja','Journal':'Diário','Report':'Relatório','Broadcast':'Transmissão','Book Excerpt':'Trecho de livro',
  'In-world System Window':'Janela de sistema do mundo','Identity Card':'Documento de identidade','Schedule':'Agenda','Notification':'Notificação',
  'Contract':'Contrato','Group Chat':'Conversa em grupo','Auxiliary Prompt':'Prompt auxiliar','Enhance Definitions':'Reforço das fichas',
  'Post-History Instructions':'Instruções depois do histórico',
  'Context inputs':'Contexto','Foundation & core':'Base','Narrative style':'Estilo narrativo','Response length':'Tamanho da resposta',
  'Character systems':'Personagens','World simulation':'Mundo','Genre & tone':'Gênero e tom','Mature content':'Conteúdo adulto',
  'Gameplay mechanics':'Jogo','Special modes':'Modos especiais','Reasoning':'Raciocínio','Compatibility':'Compatibilidade',
  'Creativity':'Criatividade','World state & tracker setup':'Estado do mundo','Nexus trackers':'Rastreadores',
  'Diegetic interfaces':'Interfaces do mundo','Context & history':'Contexto e histórico'
}

/** The name a person reads: without the internal code of the Obsidian modules, and in their language. */
export function presetName(editor:EngineEditor,module:Pick<EngineModule,'id'|'name'>,t:Translator){
  if(!Object.hasOwn(editor.verified,module.id))return module.name
  const plain=module.name.replace(/^(?:[A-Z]\d{2}|W) · /,'').replace(/ \[Required\]$/,'')
  return t(plain,portuguese[plain]??plain)
}
export const sectionName=(editor:EngineEditor,id:string,title:string,t:Translator)=>
  t(title,Object.hasOwn(editor.verified,id)?portuguese[title]??title:title)
