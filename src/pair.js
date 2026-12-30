// The two games use independent renderers and share live poses in memory.
// Only a frame created by this page can receive a seat.
export const seat=window.frameElement?.alpineSeat
export function openPair(player){
  const box=document.createElement('div')
  box.id='pair'
  const source='<!doctype html><html>'+document.head.outerHTML+'<body>'+window.alpineShell+Array.from(document.body.querySelectorAll(':scope > script'),s=>s.textContent.startsWith("window.ALPINE_ASSETS=")?"<script>window.ALPINE_ASSETS=window.frameElement.alpineSeat.assets</script>":s.outerHTML).join('')+'</body></html>'
  const seats=[{},{}],abort=new AbortController()
  function exit(){
    abort.abort()
    both('release')
    box.remove()
    window.focus()
  }
  function both(method){for(const s of seats)s[method]?.()}
  function send(e){
    if(e.altKey||e.ctrlKey||e.metaKey||e.alpine)return
    if(e.code==='Escape'){if(e.type==='keydown'&&!e.repeat)both('pause');return}
    // Its own buttons, reached by Tab, answer to the keyboard as any button does.
    if(['Enter','Space'].includes(e.code)&&e.target.matches?.('#pair button:focus-visible'))return
    const i=['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter'].includes(e.code)?1:0
    if(!i&&!['KeyA','KeyD','KeyW','KeyS','Space'].includes(e.code))return
    e.preventDefault()
    e.stopImmediatePropagation()
    const w=seats[i].win
    if(w)w.dispatchEvent(Object.assign(new w.KeyboardEvent(e.type,{code:e.code==='Enter'?'Space':e.code,repeat:e.repeat}),{alpine:true}))
  }
  box.innerHTML='<header><span>1 · WASD + Space</span><button>Ride again</button><button>Exit</button><span>2 · Arrows + Enter</span></header>'
  box.querySelector('button').onclick=()=>both('start')
  box.querySelectorAll('button')[1].onclick=exit
  document.body.append(box)
  for(const type of ['keydown','keyup'])window.addEventListener(type,send,{capture:true,signal:abort.signal})
  seats.forEach((s,i)=>{
    const f=document.createElement('iframe')
    f.title='Rider '+(i+1)
    f.alpineSeat=Object.assign(s,{i,send,exit,assets:window.ALPINE_ASSETS,other:seats[1-i],player:JSON.parse(JSON.stringify(player)),ready(){
      if(seats.every(v=>v.start)){
        box.querySelector('button').disabled=false
        both('start')
      }
    }})
    f.srcdoc=source
    box.append(f)
  })
  box.querySelector('button').disabled=true
}
