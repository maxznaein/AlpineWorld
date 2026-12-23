// Presentation for direct friend Free Ride. All text except the existing
// checked alias is drawn from a fixed local vocabulary; no chat input.
import {gameNames,gameTips,signalNames,seconds,signalLife} from './friend-games.js'
const picks=map=>Object.entries(map).map(([k,name])=>'<button type="button" data-do="'+(map===gameNames?'crewgame':'crewsign')+':'+k+'">'+name+'</button>').join('')
const off='<button type="button" data-do="crewgame:off">Just ski</button>'
const ms=n=>(n*.001).toFixed(2)+' s'
const set=(el,text)=>{if(el&&el.textContent!==text)el.textContent=text}
export const gamesActive=s=>!!(s?.transport&&!s.room?.course.open&&s.room?.course.mode==='free')
export function gameLine(room){
  const g=room.games?.game
  if(!g)return ''
  const label=gameNames[g.kind]
  if(g.phase==='done'){
    if(g.reason==='left'||g.reason==='moved')return label+' ended · '+(g.reason==='left'?'A rider left':'The group changed position')+'. No result.'
    if(g.kind==='team')return 'Team total '+ms(g.total)+' · '+(g.best?'Today’s best '+ms(g.best):'No best yet today')
    return label+' complete · '+(g.earned/1000).toFixed(1)+' of '+seconds+' s together.'
  }
  if(g.phase==='ready'||room.clock<g.start)return label+' · Starts with the run. '+gameTips[g.kind]
  if(g.kind==='team'){
    const count=room.players.filter(p=>g.slots.includes(p.slot)&&p.result).length
    return 'Team run · '+count+'/'+g.slots.length+' finished'+(g.best?' · Today’s best '+ms(g.best):' · Reach the bottom together.')
  }
  const left=Math.max(0,seconds-Math.floor((room.clock-g.start)/1000))
  return label+' · '+left+' s left · '+(g.held?(g.kind==='line'?'In formation':'On the track'):g.kind==='line'?'Match turns alongside':'Follow the host’s tracks')+' · '+(g.earned/1000).toFixed(1)+' s together'
}
export function gamesLobby(s){
  if(!gamesActive(s))return ''
  const room=s.room,g=room.games?.game
  if(room.starts)return g?'<p class="friend-game-summary">'+gameLine(room)+'</p>':''
  return '<div class="friend-game-lobby"><b>On this run</b><p>'+ (g?gameLine(room):room.host?'Just ski, or pick a group game when your friend joins.':'Your host can choose a game for this run.')+'</p>'+
    (room.host&&room.players.filter(p=>p.active).length>=2?'<div class="friend-game-choices">'+picks(gameNames)+(g?off:'')+'</div>':'')+'</div>'
}
export function mountGames(root,s){
  if(!gamesActive(s))return
  const section=document.createElement('section')
  section.className='friend-game-panel';section.setAttribute('aria-label','Ski together')
  section.innerHTML='<div class="friend-game-line" hidden></div><div class="friend-sign-announce" role="status" hidden></div><details><summary>Friends</summary><div class="friend-game-drawer"><b>Quick signal</b><div class="friend-game-choices">'+picks(signalNames)+'</div>'+(s.room.host?'<div class="friend-game-host"><b>Group game</b><div class="friend-game-choices">'+picks(gameNames)+'</div></div><div class="friend-game-off">'+off+'</div>':'')+'</div></details>'
  // Don't turn or tuck while operating a disclosure on a touch screen.
  section.addEventListener('pointerdown',e=>e.stopPropagation())
  root.append(section)
}
export function syncGames(s,root,sound){
  if(!gamesActive(s)||!root)return
  const panel=root.querySelector('.friend-game-panel')
  if(!panel)return
  const room=s.room,g=room.games?.game
  const line=panel.querySelector('.friend-game-line'),say=panel.querySelector('.friend-sign-announce'),host=panel.querySelector('.friend-game-host')
  set(line,gameLine(room));line.hidden=!g
  if(host){host.hidden=g?.phase==='go';panel.querySelector('.friend-game-off').hidden=!g}
  const signals=room.games?.signals||[],newest=signals.reduce((a,b)=>!a||a.id<b.id?b:a,null)
  if(!newest){say.hidden=true;return}
  const author=room.players.find(p=>p.slot===newest.slot)
  if(!author)return
  say.hidden=false;set(say,(author.slot===room.self?'You':author.alias)+': '+signalNames[newest.kind])
  if((s.lastSkiSignal||0)<newest.id){
    s.lastSkiSignal=newest.id
    sound.tone({wave:680,wait:440,way:820,nice:940}[newest.kind],.11,.032)
  }
}
export function signalTag(room,slot){
  const s=room.games?.signals.find(s=>s.slot===slot&&room.clock>=s.at&&room.clock-s.at<signalLife)
  return s?signalNames[s.kind]:''
}
export function gameAction(key,kind,s,root,warn){
  if(key!=='crewgame'&&key!=='crewsign')return false
  if(!gamesActive(s))return true
  if(!(key==='crewgame'&&kind==='off')&&!Object.hasOwn(key==='crewgame'?gameNames:signalNames,kind))return true
  s.send(key==='crewgame'?'gameStart':'signal',{kind}).then(()=>root?.querySelector('.friend-game-panel details')?.removeAttribute('open')).catch(e=>warn(e.tag?e.message:'The friend room could not be reached.'))
  return true
}
