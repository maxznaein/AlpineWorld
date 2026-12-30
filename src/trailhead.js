// First visit only. Never re-route existing AlpineWorld saves, even one that
// just contains accessibility settings, a local piste selection or an old key.
// If storage can't be inspected, use the familiar home instead of guessing.
export function emptyAlpineSave(storage) {
  try {
    for(let i=0;i<storage.length;i++) if(/^(?:aw2\.|alpineworld\.)/i.test(storage.key(i)||''))return false
    return true
  }catch{return false}
}
export function firstVisit(getStore,location,seat,workspace){
  if(seat||workspace||location?.search||location?.hash)return false
  try{return emptyAlpineSave(getStore())}catch{return false}
}
export function wantsTouchCue(pointerType,detail,coarse){
  if(pointerType==='touch'||pointerType==='pen')return true
  if(pointerType==='mouse'||detail===0)return false
  return !!coarse
}
export function steerCue(touch,turned){
  return turned?(touch?'Hold Brake to stop in the box':'Hold ↓ to stop in the box'):(touch?'Drag left or right on the snow':'Press ← or → to turn')
}
export function firstTurnApplied(input,rider){
  return Math.abs(input?.steer||0)>.08 && rider?.contact && rider.speed>.16 && Math.abs(rider.yaw)>.012
}
// Resolves on an actual button activation. No fake timer or automatic scene
// skip. Listeners and image leave with the welcome card, not with the player.
export function chooseTrailhead(host,markup,onChoice){
  const card=document.createElement('section')
  card.className='trailhead';card.setAttribute('aria-labelledby','trailhead-title');card.innerHTML=markup
  const ridge=card.querySelector('img')
  ridge.src=globalThis.ALPINE_ASSETS?.['welcome.webp']||'./assets/welcome.webp'
  host.classList.add('choosing');host.append(card)
  card.querySelector('button').focus({preventScroll:true})
  return new Promise(resolve=>{
    let hand=''
    card.addEventListener('pointerdown',e=>{hand=e.pointerType},{passive:true})
    card.addEventListener('keydown',()=>{hand=''})
    card.addEventListener('click',function pick(e){
      const button=e.target.closest('button[data-trailhead]')
      if(!button||!card.contains(button))return
      card.removeEventListener('click',pick);card.remove();host.classList.remove('choosing')
      onChoice(hand||e.pointerType,e.detail);resolve(button.dataset.trailhead)
    })
  })
}
