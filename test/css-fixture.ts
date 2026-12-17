// Original synthetic story and tracker. No preset or chat data.
export function expedition(pt:boolean){
  const stats=pt?['Vigor','Foco','Guarda']:['Vigor','Focus','Guard']
  const text=(en:string,br:string)=>pt?br:en
  return text('Beyond the fog, the old beacon flares again.','Além da névoa, o antigo farol volta a brilhar.')+`
<style>
#log{--ice:#8ce1cc;--gold:#ffcf85;container-type:inline-size;background:radial-gradient(ellipse at top right,#244457,transparent 66%),linear-gradient(125deg,#101d31,#101b26);color:#e8f4ff;border:1px solid #426175;border-radius:18px;font:15px/1.5 system-ui;position:relative;overflow:hidden}
#log *{box-sizing:border-box}
.top,.quest{padding:clamp(14px,4cqw,28px)}
.top{display:flex;justify-content:space-between;gap:14px;align-items:center}
.seal{flex:0 0 52px;height:52px;display:grid;place-items:center;border:1px solid currentColor;transform:rotate(45deg);border-radius:14px;color:var(--gold);margin-right:10px;background:#193043}
.seal b{transform:rotate(-45deg);font-size:28px;filter:drop-shadow(0 0 6px #ffbc61);animation:flare 3s infinite alternate}
@keyframes flare{from{opacity:.65}to{opacity:1}}
small{color:var(--ice);font:bold 11px monospace;letter-spacing:1.5px}
h2{font:32px Georgia;margin:6px 0;color:red}
h2{color:white}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:0 4cqw}
.stat{border:1px solid #476177;border-radius:10px;padding:12px;background:#0a152777}
.stat>div:first-child{display:flex;justify-content:space-between;align-items:center}
.stat:is(:hover,:focus-within){border-color:var(--ice)}
.stat strong{color:var(--ice)}
.track{height:6px;background:#304653;border-radius:4px;overflow:hidden;margin-top:10px}
#log .fill{width:1%;height:100%;background:linear-gradient(90deg,#398fa1,var(--ice));transition:width .3s}
.stat:nth-child(2){--ice:#c4b2ff}
.stat:last-child{--ice:#ffcf85}
details{border-top:1px solid #496072;padding-top:14px}
summary{cursor:pointer;font-weight:600;color:var(--gold)}
summary::after{content:"  ✦"}
p{margin:8px 0 0;color:#ccdeed}
@container (max-width:460px){.stats{grid-template-columns:1fr}.stat{padding:8px 12px}h2{font-size:25px}}
@media (max-width:500px){.seal{flex-basis:36px;height:36px}.seal b{font-size:20px}}
</style>
<section id="log"><div class="top"><div><small>${text('EXPEDITION','EXPEDIÇÃO')}  /  07</small><h2>${text('The Ashen Coast','Costa das Cinzas')}</h2><span>${text('Iria · Tide keeper','Iria · Guardiã das marés')}</span></div><div class="seal"><b>✧</b></div></div><div class="stats">${stats.map((name,i)=>`<div class="stat"><div><b>${name}</b><strong>${[84,55,72][i]} / 100</strong></div><div class="track"><div class="fill" style="width:${[84,55,72][i]}%"></div></div></div>`).join('')}</div><div class="quest"><details open><summary>${text('Signal fire','Fogo de sinalização')}</summary><p>${text('Light the three braziers before the tide turns.','Acenda os três braseiros antes que a maré vire.')}</p></details></div></section>
`+text('Two lights remain.','Faltam duas luzes.')
}

// Trusted synthetic reference. The browser builds these trees independently of projection.
export type Sample={tag:string;attrs:Record<string,string>;children:(Sample|string)[]}
export function fieldbook(pt:boolean,watch=false){
  const t=(en:string,br:string)=>pt?br:en
  const el=(tag:string,attrs:Record<string,string>,...children:(Sample|string)[]):Sample=>({tag,attrs,children})
  const label=(value:string)=>el('small',{},value)
  const title=(value:string)=>el('h2',{},value)
  const row=(a:string,b:string)=>el('div',{class:'row'},el('span',{},a),el('strong',{},b))
  if(watch){
    const card=(kind:string,name:string,...body:Sample[])=>el('section',{class:'card '+kind},label(name),...body)
    const meter=(name:string,value:number)=>el('div',{class:'meter'},row(name,value+'%'),
      el('div',{class:'rail'},el('div',{style:'width:'+value+'%'})))
    const bond=(name:string,role:string,score:string)=>el('div',{class:'bond'},
      el('b',{},name[0]!),el('div',{},el('strong',{},name),el('div',{},role)),el('strong',{},score))
    const item=(name:string,count:string,weight:string)=>el('tr',{},el('td',{},name),el('td',{},count),el('td',{},weight))
    const panels=[
      card('sheet',t('01 / NIGHT WATCH','01 / VIGÍLIA'),el('div',{class:'split'},
        el('div',{},title('Iria · VII'),el('span',{},t('Scout of the straits','Batedora dos estreitos'))),
        el('div',{},meter(t('Stamina','Resistência'),84),meter(t('Resolve','Determinação'),56)))),
      card('crew',t('02 / CREW BONDS','02 / LAÇOS DA TRIPULAÇÃO'),
        bond('Lio',t('Pilot · loyal','Piloto · leal'),'+08'),bond('Nara',t('Healer · wary','Curandeira · cautelosa'),'+02')),
      card('cargo',t('03 / STORES','03 / SUPRIMENTOS'),el('table',{},
        el('thead',{},el('tr',{},...[t('Item','Objeto'),t('Qty','Qtd.'),'kg'].map(v=>el('th',{scope:'col'},v)))),
        el('tbody',{},item(t('Signal flares','Sinalizadores'),'03','0.6'),item(t('Hemp rope','Corda de cânhamo'),'01','2.4'))),
        row(t('Load','Carga'),'3 / 12 kg')),
      card('journal',t('04 / QUEST LOG','04 / MISSÕES'),el('details',{open:''},
        el('summary',{},t('Break the blockade','Rompa o bloqueio')),
        el('ol',{},el('li',{},t('Chart the reef','Mapeie o recife')),el('li',{},t('Signal the eastern tower','Sinalize para a torre leste')))))
    ]
    const css=`
.card{--ink:#83e4db;background:linear-gradient(115deg,#182f41,#142135);border:1px solid #365569;border-radius:12px;padding:14px 18px;font:15px/1.45 system-ui;color:#edf6ff}
small{display:block;font:bold 12px monospace;letter-spacing:1px;margin-bottom:10px;color:var(--ink)}
h2{font:28px Georgia;margin:4px 0}
.split{display:grid;grid-template-columns:2fr 3fr;gap:12px;align-items:center}
.row{display:flex;justify-content:space-between}
.rail{background:#365062;border-radius:6px;margin:4px 0;height:6px}
.sheet .rail div{width:1%;background:var(--ink);height:100%;border-radius:6px}
.meter:last-child,.crew{--ink:#cebaff}
.bond{display:grid;grid-template-columns:40px 1fr auto;align-items:center;gap:12px;padding:6px 0}
.bond b{display:grid;place-items:center;border-radius:50%;background:#373354;height:40px;font:23px Georgia}
.bond>strong,.bond b,.cargo strong{color:var(--ink)}
table{width:100%;border-collapse:collapse;margin-bottom:8px}
th,td{text-align:right;padding:5px;border-bottom:1px solid #405369}
tr>:first-child{text-align:left}
th{color:#aed0e1}
.journal{--ink:#ffcd88}
summary{font:21px Georgia;cursor:pointer}
summary:focus-visible{outline:2px solid var(--ink);outline-offset:3px}
ol{margin:12px 0 0;padding-left:24px}
li:first-child{text-decoration:line-through;color:#aec3d6}
li::marker{color:var(--ink)}
@media(max-width:500px){.split{grid-template-columns:1fr}.card{padding:12px}}
`
    const beat=t('**Midnight.** The current turns.','**Meia-noite.** A corrente muda.')
    return {css,panels,source:'<style>'+css+'</style>'+panels.map((p,i)=>(i===2?beat+'\n':'')+markup(p)).join('\n')}
  }
  const panels=[
    el('section',{class:'card pack'},label(t('01   /   STATUS & INVENTORY','01   /   ESTADO E INVENTÁRIO')),
      title(t('Trail supplies','Provisões')),el('div',{class:'track'},el('div',{style:'width:72%'})),
      el('div',{class:'items'},row(t('Health','Vida'),'72 / 100'),row(t('Tonics','Tônicos'),'× 03'),row(t('Silver','Prata'),'148'))),
    el('section',{class:'card',id:'quest'},label(t('02   /   QUEST JOURNAL','02   /   DIÁRIO DE MISSÕES')),
      title(t('The last crossing','A última travessia')),
      el('div',{class:'row active'},el('b',{},'◆'),el('span',{},t('Find the ferryman before dusk.','Encontre o barqueiro antes do anoitecer.')))),
    el('section',{class:'card hero'},label(t('03   /   CHARACTER SHEET','03   /   FICHA DE PERSONAGEM')),
      title(t('Iria, the navigator','Iria, a navegadora')),
      el('div',{class:'items'},row(t('Might','Força'),'08'),row(t('Insight','Intuição'),'16'),row(t('Agility','Agilidade'),'12')))
  ]
  const css=`
@layer base, theme;
@layer theme {
  .card{--accent:var(--rare,var(--sea,#79dfc7));--ink:var(--accent);color:#edf5fd;
    & > small{font:bold 11px monospace;letter-spacing:1.4px;color:var(--ink)}
    & > h2{font:26px Georgia;margin:6px 0 12px}
    &:has(> .active){border-left:4px solid var(--ink)}
  }
  [id="quest"]{--rare:#ffd185}
  [class~="hero"]{--sea:#cbb4ff}
}
@layer base {
  section.card{color:red;border:1px solid #375067;border-radius:14px;padding:16px 20px;font:15px/1.4 system-ui;background:linear-gradient(110deg,#192f46,#111f31)}
  .items{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
  .row{display:flex;gap:10px;align-items:center}
  .items .row{justify-content:space-between;padding:6px 10px;background:#09172788;border-radius:6px}
  .row :is(strong,b){color:var(--ink)}
  .track{height:5px;border-radius:4px;background:#395263;overflow:hidden;margin-bottom:12px}
  .track > div{width:5%;height:100%;background:linear-gradient(90deg,#328c98,var(--accent))}
}
@media(max-width:500px){.items{grid-template-columns:1fr;gap:4px}.card{padding:12px 14px}.card h2{font-size:22px}}
`
  function markup(node:Sample|string):string{
    if(typeof node==='string')return node
    return '<'+node.tag+Object.entries(node.attrs).map(([k,v])=>' '+k+'="'+v+'"').join('')+'>'+node.children.map(markup).join('')+'</'+node.tag+'>'
  }
  return {panels,css,source:'<style>'+css+'</style>'+panels.map(markup).join('\n')}
}
