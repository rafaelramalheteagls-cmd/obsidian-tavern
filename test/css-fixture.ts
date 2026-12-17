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
