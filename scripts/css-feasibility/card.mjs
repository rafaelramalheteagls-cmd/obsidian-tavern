// Fixed first-occurrence order matches the semantic adapter's class projection.
export const classes = ['atlas','row','seal','sky','stats','stat','track','fill','gold','log','pin']
export function story(pt) {
  const t = (en,br) => pt ? br : en
  const stat = (name,value,tone) =>
    '<div class="stat"><div class="row"><b>'+name+'</b><strong>'+value+' / 100</strong></div>'+
    '<div class="track"><div class="fill'+tone+'"></div></div></div>'
  return '<section class="atlas"><div class="row"><span class="seal">✦　'+
    t('STARFARER','VIAJANTE ESTELAR')+'</span><span>'+t('LV.','NV.')+'  12</span></div>'+
    '<div class="sky"><h2>'+t('The Glass Sea','O Mar de Vidro')+'</h2><p>'+
    t('North passage  ·  Night 07','Passagem norte  ·  Noite 07')+'</p></div>'+
    '<div class="stats">'+stat(t('Vitality','Vitalidade'),82,'')+stat(t('Resolve','Coragem'),65,' gold')+'</div>'+
    '<details class="log" open><summary>'+t('Expedition log','Diário de expedição')+'</summary>'+
    '<div class="row"><span class="pin">◇</span><span>'+t('Light the beacon at Moonfall.','Acenda o farol na Enseada Lunar.')+
    '</span><strong>2 / 3</strong></div></details></section>'
}

export const author = `
.atlas{--jade:#8aefda;color:#eef6fc;background:linear-gradient(125deg,#12293c,#0d192c);
 border:1px solid #395364;border-radius:18px;padding:24px;font:16px system-ui}
.row{display:flex;align-items:center;justify-content:space-between;gap:12px}
.atlas>.row{font:bold 13px monospace;letter-spacing:2px;color:#ffcf83}
.seal{color:var(--jade)}
.sky{margin:20px 0;padding:46px 24px 24px;border-radius:12px;position:relative;overflow:hidden;
 background:radial-gradient(circle at 82% 32%,#ffe2a6 0 27px,#ffcd7644 28px,transparent 72px),
 radial-gradient(ellipse at 84% 140%,#38828b 0 45%,transparent 46%),
 radial-gradient(ellipse at 65% 160%,#25506a 0 56%,transparent 57%),
 linear-gradient(155deg,#15223a,#344875 65%,#dc9574)}
.sky::before{content:"✦";position:absolute;top:14px;right:32%;color:#ffedbf;
 text-shadow:48px 35px #fff,-56px 7px #fff,105px 13px #ffcf83;animation:glow 3s ease-in-out infinite alternate}
@keyframes glow{from{opacity:0.6}to{opacity:1}}
h2{font:bold 38px Georgia;margin:0;text-shadow:0 2px 6px #122134}
p{margin:8px 0 0;color:#f0efff;font-size:15px}
.stats{display:grid;grid-template-columns:1fr 1fr;gap:24px}
.stat strong,.log strong{font:14px monospace;color:var(--jade);white-space:nowrap}
.track{background:#314256;border-radius:8px;margin-top:10px}
.fill{height:8px;border-radius:8px;width:82%;background:linear-gradient(90deg,#339d9f,var(--jade))}
.fill.gold{width:65%;background:linear-gradient(90deg,#e78a62,#ffcf83)}
.stat:last-child strong{color:#ffcf83}
.log{border-top:1px solid #395364;margin-top:24px;padding-top:18px}
summary{font-weight:bold;cursor:pointer;transition:color 200ms}
summary:hover,summary:focus-visible{color:var(--jade)}
.log .row{margin-top:14px;color:#ccd8e5}
.log .row span:last-of-type{flex:1}
.pin{color:#ffcf83;transform:rotate(12deg);filter:drop-shadow(0 0 3px #ffcf83)}
@media(max-width:520px){
 .atlas{padding:14px;font-size:14px}
 .atlas>.row{letter-spacing:1px;font-size:11px}
 .stats{grid-template-columns:1fr;gap:16px}
 .sky{padding:86px 12px 16px}
 h2{font-size:26px}
 p{font-size:13px}
}
@media(prefers-reduced-motion:reduce){.sky::before{animation:none}summary{transition:none}}
`
