// The trick call-out: what was landed, the points and the combo, shown for
// about two seconds over the run (tricks.js sends it as the `style` event).
// Its own small style sheet, so nothing else has to know about it. Kept to
// what Safari 15 draws: no backdrop blur, no :has(), safe areas respected.
const css=`
.trick-call{position:absolute;left:50%;top:calc(var(--top,24px) + 104px);transform:translateX(-50%);z-index:4;pointer-events:none;display:flex;flex-direction:column;align-items:center;gap:2px;max-width:calc(100% - 32px - env(safe-area-inset-left) - env(safe-area-inset-right));text-align:center;animation:trick-call 2.1s ease-out forwards}
.trick-call b{font-family:Display,Manrope,sans-serif;font-style:italic;font-weight:800;font-size:clamp(26px,5.4vmin,46px);line-height:1;letter-spacing:.01em;color:#fff;text-transform:uppercase;text-shadow:0 2px 0 #071522,0 3px 14px #071522b3;overflow-wrap:anywhere}
.trick-call .line{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:4px 8px;font-weight:800;font-size:clamp(14px,2.6vmin,19px);padding:.25em .8em;border-radius:3em;background:#091c30d4;color:var(--accent,#dbfc45)}
.trick-call .line i{font-style:normal;color:#fff;opacity:.85}
.trick-call .line em{font-style:normal;color:#071522;background:var(--accent,#dbfc45);border-radius:3em;padding:0 .5em}
.trick-call.sketchy .line{color:#ffd27a}
.trick-call.fall b{color:#ffcfc2;text-decoration:line-through;text-decoration-thickness:3px}
.trick-call.fall .line{color:#ffad97}
@media (max-height:430px){.trick-call{top:calc(env(safe-area-inset-top) + 62px)}}
@keyframes trick-call{0%{opacity:0;transform:translateX(-50%) scale(.82)}9%{opacity:1;transform:translateX(-50%) scale(1.06)}16%{transform:translateX(-50%) scale(1)}78%{opacity:1}100%{opacity:0;transform:translateX(-50%) translateY(-10px)}}
@media (prefers-reduced-motion:reduce){.trick-call{animation:trick-fade 2.1s linear forwards}@keyframes trick-fade{0%,80%{opacity:1}100%{opacity:0}}}
`
const words={sketchy:'Sketchy',fall:'Bailed'}
const num=n=>Math.round(n).toLocaleString('en-US')
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c])
// Why a trick went down, in a few words.
export function hint(v){
  if(v.landing==='clean')return ''
  return v.reason==='grab'?'Let go of the grab before you land':v.reason==='flip'?'Not round in time':v.reason==='spin'?(v.board?'Land with the board pointing down the hill':'Land with the skis pointing down the hill'):v.reason==='balance'?(v.grind?.how==='slip'?'Steer against the lean to stay on':'Keep the lean small'):''
}
// Whether a landing is worth a call-out: always in the park; elsewhere
// only a grab or a landing that was not clean (plain air has its own line).
export const worth=v=>!!v&&(v.scored||!!v.grab||v.landing!=='clean')
export function trickCall(host,v){
  if(!host||!worth(v))return null
  const doc=host.ownerDocument
  if(!doc.getElementById('trick-view-css')){
    const s=doc.createElement('style')
    s.id='trick-view-css';s.textContent=css
    doc.head.appendChild(s)
  }
  host.querySelector('.trick-call')?.remove()
  const el=doc.createElement('div')
  el.className='trick-call '+(v.landing||'clean')
  el.setAttribute('role','status')
  const parts=[]
  if(v.scored&&v.points)parts.push('+'+num(v.points))
  // A slide says what it was on and how far.
  if(v.grind&&v.grind.how!=='slip')parts.push('<i>'+esc(v.grind.feature)+' · '+Math.round(v.grind.length)+' m</i>')
  if(words[v.landing])parts.push('<i>'+words[v.landing]+'</i>')
  if(v.combo>1)parts.push('<em>Combo ×'+v.multiplier+'</em>')
  const why=hint(v)
  if(why&&!parts.length)parts.push('<i>'+why+'</i>')
  else if(why)parts.push('<i>· '+why+'</i>')
  el.innerHTML='<b>'+esc(v.name)+'</b>'+(parts.length?'<span class="line">'+parts.join(' ')+'</span>':'')
  host.appendChild(el)
  // Gone after its animation, or a little later if animations are off.
  const done=()=>el.remove()
  el.addEventListener('animationend',done,{once:true})
  setTimeout(done,2600)
  return el
}
