import './compat.js'
import {exportGame,importGame} from './backup.js'
import {Session,roomForm,lobby,standings,invitation,inviteCode} from './network.js'
import {decodeState,startOffset} from './race-protocol.js'
import {roles,checkpoint,liveTask,goal} from './resort.js'
import {lodge,refreshLodge,radio,onlineNotice,crewMarkers} from './resort-ui.js'
import {downloadTeamLog} from './resort-log.js'
import {shiftScene,crewAction,onWake,shareInvite} from './resort-ui.js'
import {createTour} from './tour.js'
import {createCareer,hint} from './career.js'
import {createSaga,cut} from './saga.js'
import {Film} from './cutscene.js'
import {World} from './world.js'
import {Relief} from './relief.js'
import {announce} from './signage.js'
import {sectionCue} from './identity.js'
import {controls,draggable} from './input.js'
import {makeCourse,mountains,atlasPeaks,timed,clamp} from './trails.js'
import {parseDay} from './day.js'
import {makePack} from './snowpack.js'
import {createPass,liftFor} from './lifts.js'
import {startBoarding} from './boardview.js'
import {createTechnique,createTally,byAge,full,stageName} from './technique.js'
import {createGovernor,rungs,rungOf,firstRung} from './governor.js'
import {createRoam,liftsAt} from './roam.js'
import {defaultBoard,defaultSkier} from './rider.js'
import {step,tick,spawn,elapsedText,penalty} from './physics.js'
import {MountainSound} from './audio.js'
import {loadPlayer,savePlayer,read,write,drop,recordKey} from './save.js'
import {medal,targets,validTrace,gap,pilot} from './goals.js'
import {Project} from './studio.js'
import {icon,logo} from './icons.js'
import * as ui from './ui.js'
import {freeSkiOpen,openFreeSki,slideAt,mountHome,go as slideTo,homeKey,bests,recordsBody,fillMedals} from './home.js'
import {startWork,debrief,afterDark,workFor,resumeWork} from './work.js'
import {startLesson,moveOn,liftDone} from './lesson.js'
import {trickCall} from './trick-view.js'
import {touchy,keepGraphics,graphics,guardPage,askTilt} from './ios.js'
import {store as boardStore,bestOf,keptMedal,medalKnown,medalSoon,addRun,jumpRun,askName,lineOf,keepGhosts} from './boards.js'
import * as boardsView from './boards-view.js'

import {seat,openPair} from './pair.js'
window.alpineShell=document.querySelector('main').outerHTML
const $=s=>document.querySelector(s)
const view=$('#view'),pop=$('#pop'),loading=$('#loading'),canvas=$('#game'),notice=$('#toast')
const player=seat?.player??loadPlayer(),prefs=player.prefs,project=new Project(),sound=new MountainSound(prefs.sound)
if(seat){
  if(seat.i)player.board=!player.board
  if(!prefs.auto)prefs.rung=prefs.quality==='eco'?4:2
  Object.assign(prefs,{localSeat:seat.i+1,auto:true,quality:prefs.rung>=4?'eco':'medium',learn:false,ghost:false,tilt:false})
  player.mode='free'
}
sound.volume=prefs.volume
const meter=document.createElement('output')
meter.id='meter'
document.body.append(meter)
let fpsSince=0,frames=0
const tour=createTour(atlasPeaks,{getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)})
// Two stories on one engine. The Story button opens Fall Line; One winter at Vento is a link away.
const books={saga:createSaga({getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)}),vento:createCareer({getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)})}
let career=books.saga
// Story conversations are filmed on the loaded mountain when they can be (cutscene.js).
const film=new Film()
const thump=(name,value)=>sound.event(name,value)
// Automatic graphics starts where it settled last time, or from a guess at the device.
const autoRung=()=>seat?(seat.player.prefs.rung>=4?4:2):firstRung({touch:touchy(),saved:prefs.rung})
const governor=createGovernor(prefs.auto?{start:autoRung(),best:seat?autoRung():1}:{start:rungOf[prefs.quality],best:rungOf[prefs.quality]})
const technique=createTechnique({getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)})
const pass=createPass({getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)},mountains)
let chapter=null,outcome=null,landings=0,liftNext='restart',leap=null
// The career borrows the mountain for one job at a time. The rider's own
// piste map choice is put back when they leave the story.
let job=null,working=false,away=null,brief=null,warned=false,ends=null
// A work run (night grooming, rescue) steps the rider in place of the plain
// physics. `duty` asks for one outside the story.
let work=null,duty='',night=false,tally=null
function office(ask=false){
  if(dialogs.at(-1)==='career')dialogs.pop()
  overlay('career')
  if(ask)pop.innerHTML=ui.career(career.view(),true)
  else if(!session)film.offer(career.view(),filming())
}
function leaveCareer(){
  working=false;night=false
  view.classList.remove('blackout')
  if(away){[player.n,player.r,player.mode,player.day]=away;away=null}
}
async function jobRun(){
  const item=career.view().item
  if(item.type!=='job')return
  sound.unlock()
  away??=[player.n,player.r,player.mode,player.day]
  player.n=item.n;player.r=item.r;player.mode=item.mode;player.day=item.day||'';night=item.work==='groom'
  await menu()
  if(!busy){working=true;item.lesson==='lift'?(liftRide(),liftNext='lesson-lift'):start()}
}
// What a scene needs from the game, and a way to load its job's run first:
// the job loads that run next anyway, so the scene costs no extra load.
const filming=(again=false)=>({world,prefs,session,again,go:sceneSet,done:redraw})
async function sceneSet(at){
  away??=[player.n,player.r,player.mode,player.day]
  player.n=at.n;player.r=at.r;player.mode=at.mode;player.day=at.day||'';night=career.view().item.work==='groom'
  await menu()
  if(!busy)office()
}
function story(){
  overlay(ui.atlas(tour.view(),outcome))
  outcome=null
}
async function chapterRun(r){
  const {current,runs}=tour.view()
  if(!current||!mountains[current.peak].runs[r]||runs.includes(String(r))||(current.route!=null&&r!==current.route))return
  leaveCareer()
  sound.unlock()
  player.n=current.peak;player.r=r;player.mode=current.mode
  await menu()
  if(!busy)start(true)
}
let session=null
onWake(()=>session)
async function copyInvitation(codeOnly){
  if(!session?.room)return
  const code=session.room.code
  const text=codeOnly?code:invitation(code)
  if(!codeOnly&&shareInvite(text))return
  try{
    await navigator.clipboard.writeText(text)
    toast(codeOnly?'Room code copied':'Invite link copied')
  }catch{
    const box=$('#share-room')
    if(box){box.hidden=false;box.value=text;box.focus();box.select()}
    box?.setSelectionRange(0,text.length)
    toast('Select and copy the highlighted invitation.')
  }
}
function leaveRoom(){
  if(!session)return
  session.leave()
  write('room',null)
  session=null
  world.clearGuests()
  Object.assign(player,soloSelection)
  soloSelection=null
}
let soloSelection=null
function displayLobby(room){
  if(room.resort){
    if(!pop.querySelector('.lodge')){
      closeAll()
      overlay(lodge(room))
    }
    refreshLodge(pop,room,session.tab)
    return
  }
  const markup=lobby(room)
  if(dialogs.at(-1)!==markup){
    const focus=document.activeElement?.dataset?.do
    const scroll=pop.querySelector('.atlas')?.scrollTop||0
    closeAll()
    overlay(markup)
    if(focus)Array.from(pop.querySelectorAll('[data-do]')).find(b=>b.dataset.do===focus)?.focus({preventScroll:true})
    pop.querySelector('.atlas').scrollTop=scroll
  }
  standings(pop,room)
}
async function receive(s,room,previous){
  if(session!==s)return
  if(!previous){
    write('room',room.code)
    if(room.resort)write('resort',room.code)
    write('nickname',s.me().alias)
  }
  if(room.resort){
    const status=onlineNotice(room,previous)
    if(status)toast(status)
  }
  if(!room.starts||room.waiting){
    if(previous?.starts&&!previous.waiting){
      stopRun();world.clearGuests();world.view('menu');rider=null
      setScreen('menu')
    }
    displayLobby(room)
    return
  }
  // The lodge has the rider's result: back inside while the others finish.
  if(room.resort&&s.me().result&&screen==='ride'){
    stopRun();closeAll();world.clearGuests();world.view('menu')
    setScreen('finish');view.replaceChildren();displayLobby(room)
    return
  }
  if(!previous?.starts||previous.waiting){
    const {n,r,mode,tuning}=room.course
    const me=s.me()
    const next=room.resort?shiftScene(room.course):makeCourse(n,r,tuning,mode)
    busy=true
    try{
      await world.load(next,me.gear.board,me.gear.look)
      if(session!==s)return
      course=next
      Object.assign(player,{n,r,mode,board:me.gear.board})
    }catch{
      busy=false
      leaveRoom()
      toast('The online course could not load. Returning to solo play.')
      await menu(true)
      return
    }finally{busy=false}
    if(me.result){world.view('menu');setScreen('finish');displayLobby(room);return}
    start()
    countdown=Math.max(0,s.remaining())
    if(me.pose){
      Object.assign(rider,decodeState(me.pose))
      rider.ground=course.heightAt(rider.x,rider.d)
      rider.contact=rider.jump<.035
      rider.switch=!!rider.switch
      rider.top=rider.speed
      if(room.resort){resumeWork(work,me.work);updateHUD()}
    }
  }
  if(screen==='finish')displayLobby(room)
}
function onlineForm(code){
  overlay(roomForm(course,code))
  $('#alias').value=read('nickname','')||''
}
function teamSend(op,data={}){
  if(!session?.room?.resort)return
  return session.send(op,data).then(()=>{
    if(op==='say')toast('Message sent to the crew')
  }).catch(e=>toast(e.tag?e.message:'Check your connection and try again.'))
}
async function connectRoom(host,resort=false){
  if(session)return
  sound.unlock()
  soloSelection={n:player.n,r:player.r,mode:player.mode,board:player.board}
  const s=session=new Session({receive,rider:()=>screen==='ride'||screen==='finish'?rider:null,
    work:()=>checkpoint(work),warn:toast,lost:text=>{toast(text);menu()}})
  try{
    const name=$('#alias').value.trim()||(player.board?'Boarder ':'Skier ')+(100+Math.floor(Math.random()*900))
    await s.connect(host?null:$('#code').value,name,player,course,resort)
  }catch(e){
    if(session===s){leaveRoom();toast(e.tag?e.message:'Could not reach the workspace.')}
  }
}
// Free roam: one long day on a mountain, lap after lap, with no menus in
// between. It borrows the piste map choice the way a career job does and
// hands it back through leaveCareer. Rooms never enter it.
const roam=createRoam({getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)})
// Whoever has won the Games has nothing left to learn, on either.
if(roam.open()){technique.atLeast(false,full);technique.atLeast(true,full)}
const roamStay=['pause','resume','camera','help','credits','options','close','sound','set','cam','quality','lift-skip']
let roamPeak=0
function roamLeave(){roam.stop();leaveCareer()}
// The way on takes the focus, never the button that ends the day.
const roamFocus=pick=>pop.querySelector(pick)?.focus({preventScroll:true})
function roamBegin(again=false){
  sound.unlock()
  away??=[player.n,player.r,player.mode,player.day]
  if(again)roam.again()
  else roam.begin({n:player.n,sky:parseDay(away[3])?.sky})
  again?roamTop():roamRun(player.r)
}
function roamHud(){
  runUI.surface.classList.add('roaming')
  runUI.clock.insertAdjacentHTML('afterend',ui.roamChip(roam.view()))
}
async function roamRun(r){
  const v=roam.view()
  player.n=v.n;player.r=r;player.mode='free';player.day=v.day
  await menu()
  if(busy||!roam.on)return
  // The same run later in the day still carries this morning's tracks.
  course.pack=roam.snow(course.mountain+'-'+course.route,course.pack)
  start()
  roamHud()
}
// The bottom of a run: count it, move the clock on and offer the lifts.
function roamBottom(){
  const over=roam.lap({n:course.mountain,r:course.route,drop:course.drop,top:rider.top,falls:rider.falls})
  if(over){roamSummary();return}
  stopRun()
  setScreen('finish')
  view.innerHTML=''
  world.cameraMode='wide'
  overlay(ui.roamBase(course,rider,roam.view(),liftsAt(course)))
  roamFocus('.primary')
}
// The same ride as liftRide, on whichever lift was chosen, ending at the trail board.
function roamLift(kind){
  if(!pop.querySelector('.roam-base')||!liftsAt(course).includes(kind)||!roam.lift(kind))return
  const ride=pass.scan(course.m.id,kind,course.drop)
  liftNext='roam-top'
  closeAll()
  setScreen('lift')
  world.liftKind=kind
  world.view('lift')
  view.innerHTML=ride.ok?ui.gate(course,kind,ride):ui.button('lift-skip','jump','Skip to top','glass lift-skip')
  startBoarding(world,view,{kind,assist:prefs.boardhelp,seed:course.seed+(ride.total||0),pass,sound})
  sound.tone(ride.upgraded?1175:880)
}
// The trail board at the top station. Another mountain can be browsed
// from it; nothing loads until a run is picked.
function roamTop(n=roam.view().n){
  roamPeak=n
  const day=parseDay(roam.dayAt(n)),focus=document.activeElement?.dataset?.do,turning=!!pop.querySelector('.roam-board')
  closeAll()
  setScreen('finish')
  view.innerHTML=''
  overlay(ui.roamBoard(roam.view(),mountains[n].all.map((_,r)=>makeCourse(n,r,project.get(n,r),'free',day))))
  // Turning to the next mountain is a page of the same board, not a new panel.
  if(turning)for(const e of pop.querySelectorAll('.shade,.modal'))e.style.animation='none'
  roamFocus(focus?.startsWith('roam-peak')?'[data-do="'+focus+'"]':'.course')
}
function roamSummary(){
  const day=roam.finish()
  stopRun()
  closeAll()
  setScreen('finish')
  view.innerHTML=''
  overlay(ui.roamDay(day))
  roamFocus('.primary')
}
// Calling it a day shows what was skied. With nothing skied there is nothing to show.
function roamDone(){
  if(roam.view().laps)roamSummary()
  else{roamLeave();menu()}
}
// Every action passes through here first. Returns true when free roam dealt with it.
function roamAction(key,a){
  if(key==='roam'||key==='roam-again'){
    if(session||roam.on)return true
    if(roam.open()){working=false;roamBegin(key==='roam-again')}
    else toast(ui.roamLine,3200)
    return true
  }
  if(!roam.on)return key.startsWith('roam-')
  // A roam left behind by anything else that went back to the mountain.
  if(screen==='menu'){roamLeave();menu();return true}
  switch(key){
    case 'roam-lift':roamLift(a);return true
    case 'roam-top':if(screen==='lift')roamTop();return true
    case 'roam-peak':if(pop.querySelector('.roam-board'))roamTop((roamPeak+mountains.length+(+a||0))%mountains.length);return true
    case 'roam-run':if(mountains[roamPeak].all[+a]&&pop.querySelector('.roam-board')){roam.go(roamPeak);roamRun(+a)}return true
    case 'roam-end':case 'quit':case 'back':roamDone();return true
    case 'start':case 'restart':if(screen==='ride'){start();roamHud()}return true
    case 'close':if(screen==='finish'&&dialogs.length<2){roamDone();return true}return false
  }
  // Anything else that is not part of riding ends the roam and carries on.
  if(!roamStay.includes(key))roamLeave()
  return false
}
const cameras={follow:'Chase',wide:'Wide',eyes:'First person'}
let world,relief,course,rider,freeze=false
let last=performance.now(),accumulator=0,screen='menu',busy=true,dirty=true,countdown=0,noticeTime
let runControls,runAbort,runUI,mapChoice=[],dialogs=[],alertUntil=0,focusBefore=null
const ready=()=>screen==='ride'&&!dialogs.length&&!busy&&!rider?.ended
const look=()=>player.looks[+player.board]
const resetClock=()=>{last=performance.now();accumulator=0}
function toast(text,ms=2200){
  clearTimeout(noticeTime)
  notice.textContent=text;notice.classList.add('visible')
  noticeTime=setTimeout(()=>notice.classList.remove('visible'),ms)
}
function fail(message,error){
  busy=true
  console.error(message,error||'')
  loading.innerHTML=logo+'<p></p>'+ui.button('reload','restart','Reload game','primary')
  loading.querySelector('p').textContent=message
  loading.classList.remove('faded')
  sound.update(null,false)
}
function redraw(){dirty=true}
// Tilt could not be used (ios.js): the switch goes off and says why.
function tiltOff(why){if(!prefs.tilt)return;prefs.tilt=false;save();syncSettings();refreshChoices();toast(why,4200)}
// Automatic graphics moved a rung: apply it and remember it for next time.
function keepRung(){
  prefs.rung=governor.keep
  syncSettings()
  save()
}
function syncSettings(){
  world.cameraMode=prefs.camera
  world.snowFX=prefs.snow
  world.calm=prefs.calm
  if(world.rung!==governor.rung)world.setRung(governor.rung)
  // No frosted blur over a moving picture on a touch screen or a stepped-down one (style.css).
  document.documentElement.classList.toggle('plain',governor.rung>=2||touchy())
  if(runUI)runUI.surface.classList.toggle('no-keys',!prefs.controls)
  redraw()
}
function currentlySelected(){
  const {n,r,mode}=player
  const c=makeCourse(n,r,project.get(n,r),mode,parseDay(player.day))
  return night?afterDark(c):c
}
function record(c,mode=player.mode){
  const v=read(recordKey(c,mode,player))
  return typeof v==='number'&&v>0?v:0
}
// What the home slide and the map show. Riding by hand with no time of its own
// yet, the best set with steering assist (2.8's default) is shown, marked as such;
// with none on the runs' current line yet, the earlier line's, marked (boards.js).
const shown=(c,mode=player.mode)=>bestOf(c,mode,player,read)
function best(c,mode=player.mode){
  const {v,assist,earlier,trick}=shown(c,mode)
  return v?(mode==='park'?ui.num(v)+' pts':elapsedText(v))+(assist?' · with assist':'')+(trick?' · with trick assist':'')+(earlier?' · earlier line':''):''
}
function setScreen(name){
  screen=name
  document.body.dataset.screen=name
  redraw()
}
function stopRun(){
  tour.cancel();chapter=null
  career.cancel();job=null
  work=null
  runControls?.clear()
  runAbort?.abort()
  runControls=runUI=runAbort=null
  sound.wind=null
  sound.update(null,false)
}
function closeAll(){
  if(dialogs.includes('studio'))project.close()
  dialogs=[];freeze=false
  pop.replaceChildren()
  view.inert=false
  resetClock()
  redraw()
}
// A medal won on the earlier line stays won (boards.js keptMedal).
// No screen waits on a reference ride: until it is ridden in the background
// (boards.js medalSoon) the medal is left off, then medalsIn puts it in.
function medalOf(c,mode=player.mode){
  const s=shown(c,mode),cc=c.mode===mode?c:makeCourse(c.mountain,c.route,c.tuning,mode,c.day?.day)
  const old=!s.earlier&&lineOf(c)>1?bestOf({...cc,line:1},mode,player,read).v:0
  if(s.v&&!medalKnown(cc,player.board,s.earlier||old>0)){medalSoon(cc,player.board,s.earlier||old>0,()=>screen==='menu'||screen==='map').then(medalsSoon,()=>{});return -1}
  if(s.earlier)return keptMedal(cc,player.board,s.v)
  return old?keptMedal(cc,player.board,old,medal(cc,player.board,s.v)):medal(cc,player.board,s.v)
}
let medalsDue=0
const medalsSoon=()=>{medalsDue||=setTimeout(medalsIn,0)}
function medalsIn(){
  medalsDue=0
  const put=(at,m,before)=>{if(!at)return;m=m();at.querySelector('.medal')?.remove();if(m>=0)(before?at.querySelector(before):at)?.insertAdjacentHTML(before?'beforebegin':'afterbegin',ui.medalTag(m))}
  if(screen==='menu')put($('.home .pick[data-do="map"]'),()=>medalOf(course),'em')
  if(screen==='map')relief.courses?.forEach(c=>put($(`.course[data-do="route:${c.route}"] .pb`),()=>medalOf(c,mapChoice[2])))
}
// What the three home slides show (ui.home) and the Records panel behind the top bar (home.js).
let localFree=false
const homeInfo=()=>({slide:slideAt(),open:localFree||freeSkiOpen(),online:!!window.ALPINE_WORKSPACE,room:read('room','')||read('resort',''),book:career.book.id,saga:books.saga.view(),vento:books.vento.view(),tour:tour.view(),pass:pass.view()})
function records(){
  const rows=bests()
  overlay(ui.modal('Records',recordsBody(rows,{...homeInfo(),skis:technique.view(false),snowboard:technique.view(true),roam:roam.totals()}),'settings'))
  fillMedals(pop,rows)
}
function drawMenu(){
  setScreen('menu')
  view.innerHTML=ui.home(course,player.board,prefs,best(course),medalOf(course),homeInfo())
  mountHome(view)
}
// The trace of each personal best is kept so it can be raced again. Only
// the most recent dozen are stored; ghosts from an earlier line of the runs
// are kept as they are and never counted or dropped (raced only on their line).
function keepGhost(key,trace){
  const {kept:list,gone}=keepGhosts(read('ghosts',[])||[],key)
  for(const k of gone)drop('ghost.'+k)
  if(write('ghost.'+key,trace))write('ghosts',list)
}
let pace=null
function save(){if(seat)return;savePlayer(session?{...player,...soloSelection}:away?{...player,n:away[0],r:away[1],mode:away[2],day:away[3]}:player)}
async function menu(refresh=false){
  if(session)refresh=true
  leaveRoom()
  stopRun()
  duty=''
  closeAll()
  relief.dispose()
  const next=currentlySelected()
  const different=!course||course.seed!==next.seed||course.mode!==next.mode||course.dayKey!==next.dayKey||JSON.stringify(next.tuning)!==JSON.stringify(course.tuning)
  if(different||refresh){
    busy=true
    const id=setTimeout(()=>{loading.classList.remove('faded')},180)
    try{
      await world.load(next,player.board,look())
      course=next
      // Solo riders leave their mark on the snow from one descent to the next.
      course.pack=makePack()
    }catch(e){
      clearTimeout(id)
      fail('The mountain could not load. Check the game files or reload the page.',e)
      return
    }
    clearTimeout(id)
  }
  world.view('menu')
  rider=null
  drawMenu()
  syncSettings()
  loading.classList.add('faded')
  busy=false
  resetClock()
}
function mapView(fresh=true){
  if(fresh){
    stopRun()
    closeAll()
    mapChoice=[player.n,player.r,player.mode]
    relief.spin=-.11
  }
  const [n,r,m]=mapChoice
  if(!relief.terrain||relief.n!==n)relief.build(n,project.values)
  setScreen('map')
  const scroll=$('.mountains')?.scrollLeft||0
  view.innerHTML=ui.maps(relief,r,m,best,medalOf)
  const zone=$('#relief')
  draggable(zone,dx=>{
    relief.spin=clamp(relief.spin-dx*.008,-1.14,1.14)
    redraw()
  })
  const buttons=$('.mountains')
  if(buttons){
    const active=$('.chosen')
    buttons.scrollLeft=scroll
    if(active.offsetLeft<scroll||active.offsetLeft+active.offsetWidth>scroll+buttons.clientWidth)
      buttons.scrollLeft=active.offsetLeft-(buttons.clientWidth-active.offsetWidth)*.5
  }
}
function gear(fresh=true){
  if(fresh){world.faceView=false;setScreen('edit');world.view('edit')}
  const offset=$('.palettes')?.scrollTop||0
  view.innerHTML=ui.editor(player.board,look(),world.faceView)
  $('.palettes').scrollTop=offset
  draggable($('#turn'),dx=>{world.angle+=dx*.016;redraw()})
  redraw()
}
function overlay(key,push=true){
  if(push){
    if(!dialogs.length)focusBefore=document.activeElement
    dialogs.push(key)
  }
  freeze=true
  runControls?.clear()
  sound.update(null,false)
  view.inert=true
  if(key==='studio')project.open(pop,course,()=>menu(),toast)
  else pop.innerHTML=key==='career'?ui.career(career.view()):key==='pause'?ui.paused(course):key==='options'?ui.settings(prefs,stageName(false,technique.level(false))+' on skis, '+stageName(true,technique.level(true)).toLowerCase()+' on a board',rungs[governor.rung].name):key==='help'?ui.help():key==='credits'?ui.credits():key
  const picture=pop.querySelector('[data-photo]')
  if(picture){
    const id=picture.dataset.photo
    picture.src=window.ALPINE_ASSETS?.[id]||'./assets/'+id
  }
  if(key==='pause'&&session){
    pop.querySelector('[data-do="restart"]').remove()
    if(session.room.resort){
      const role=roles[session.me().role]
      pop.querySelector('.sub').textContent=role.name+' · '+role.task
      const quit=pop.querySelector('[data-do="quit"]')
      quit.querySelector('span').textContent='Leave resort'
      quit.insertAdjacentHTML('beforebegin',radio()+ui.button('abandon','back','End my shift without credit','text-btn'))
    }else pop.querySelector('.sub').textContent='The race clock keeps running. Resume or leave the room.'
  }
  if(key!=='studio')pop.querySelector('button')?.focus({preventScroll:true})
  redraw()
}
function close(){
  const previous=dialogs.pop()
  if(previous==='studio'){
    project.close()
    menu()
    return
  }
  if(dialogs.length){overlay(dialogs.at(-1),false);return}
  closeAll()
  if(focusBefore?.isConnected)focusBefore.focus({preventScroll:true})
}
function message(text,level='',seconds=1.3){
  if(!runUI)return
  runUI.notify.textContent=text
  runUI.notify.className='live '+level
  alertUntil=rider.time+seconds
}
function event(name,value){
  if(name==='style'&&value.clean&&!value.grind)landings++
  sound.event(name,value)
  if(name==='pass')message(rider.streak>=3?rider.streak+' gates in a row':'Gate clear','good',.8)
  if(name==='miss')message('Missed gate   +'+penalty+'s','bad')
  if(name==='field')message(value+' / '+course.moguls.bands.length+' mogul fields','good')
  if(name==='bank')message('Deep snow','',.72)
  if(name==='jib')message('Clipped the '+value.name.toLowerCase(),'',.9)
  if(name==='work')message(value.text,value.level,value.seconds)
  if(name==='reposition')message('Back on the piste · Clear of obstacles','',2)
  if(name==='tree')message('Tree!','bad',1.1)
  if(name==='trap')message('Speed trap   '+Math.round(value*3.6)+' km/h','good',1.6)
  // A fall with a grab for balance first (crash.js) says so as the body goes down.
  if(name==='fall'&&!rider.crash&&!rider.cut||name==='down')message(rider.ice>.4?'Lost the edge on ice':'Down','bad',1.1)
  if(name==='prompt')message(value,'',2.4)
  if(name==='land'&&value>.3)runControls?.buzz(14)
  if(name==='land'&&value>.54)message(value.toFixed(2)+' s airtime','good',1.08)
  if(name==='style')trickCall(runUI?.surface,value)
  if(name==='style'&&leap&&rider){const said=leap.land(rider,value);if(said)message(said,'good',2.4)}
}
function end(){
  if(seat){
    seat.done=true
    view.innerHTML='<div style="position:absolute;inset:40% 0;text-align:center;color:white;background:#112b40cc;padding:18px">Finished · '+rider.time.toFixed(1)+' s<br>Waiting for partner</div>'
    return
  }
  if(session){
    if(session.room.resort){
      session.finalWork=checkpoint(work)
      // A job lost on the hill never reaches the base, so it is handed back.
      if(rider.d<course.length)teamSend('abandon')
    }
    stopRun()
    setScreen('finish')
    view.innerHTML=''
    displayLobby(session.room)
    return
  }
  if(roam.on){roamBottom();return}
  const mode=player.mode,shift=work
  const prev=record(course)
  const value=mode==='park'?rider.points:rider.result
  const pb=!shift&&value>0&&(!prev||(mode==='park'?value>prev:value<prev))
  outcome=chapter?tour.finish(chapter,{finished:true,gatePenalties:rider.index-rider.passes,landedJumps:landings}):null
  const verdict=job?career.finish(job,{finished:true,misses:rider.index-rider.passes,hits:rider.hits,falls:rider.falls,top:rider.top,trap:rider.trapSpeed,
    points:rider.points,landings,medal:medal(course,player.board,value),...shift?.result()}):null
  if(pb){
    write(recordKey(course,mode,player),value)
    if(mode!=='park'&&mode!=='free')keepGhost(recordKey(course,mode,player),rider.trace)
  }
  const goal={targets:targets(course,player.board),medal:medal(course,player.board,value)}
  // Every finished run on a plain piste can make this device's top ten (boards.js).
  const placed=!shift&&value>0?addRun(boardStore,{c:course,mode,board:player.board,assist:prefs.assist,trick:prefs.trickassist,value,medal:goal.medal}):0
  // Practice counts on skis or a board, not in the cab or behind the sled.
  const learned=tally&&!['groom','rescue'].includes(shift?.kind)?technique.earn(player.board,tally.stats(rider)):null
  tally=null
  stopRun()
  setScreen('finish')
  view.innerHTML=''
  world.cameraMode='wide'
  overlay(ui.stats(course,rider,best(course),pb,goal,learned))
  boardsView.results(pop,{place:placed,leap,ask:pb&&!verdict&&!outcome&&askName(),board:player.board})
  if(learned?.up)sound.tone(1175)
  if(shift)debrief(pop,shift,rider)
  if(verdict&&verdict.status!=='ignored'){
    const btn=pop.querySelector('[data-do="restart"]')
    btn.dataset.do='career'
    btn.querySelector('span').textContent='Report back'
    pop.querySelector('.pair')?.remove()
    // A run the story cut short has no time to show. Straight to what happened next.
    if(brief.crash||brief.until)office()
  }
  if(outcome){
    const btn=pop.querySelector('[data-do="restart"]')
    btn.dataset.do='story'
    btn.querySelector('span').textContent=outcome.status==='complete'?'Atlas complete':outcome.status==='advanced'?'Next chapter':outcome.status==='partial'?'Map next run':'Retry chapter'
  }
}
// Ride the chair back to the top between runs, then continue as the primary finish button would.
function liftRide(){
  liftNext=outcome?'story':job||working?'career':'restart'
  if(pop.querySelector('[data-do="career"]'))liftNext='career'
  const kind=liftFor(course),ride=pass.scan(course.m.id,kind,course.drop)
  closeAll()
  setScreen('lift')
  world.liftKind=kind
  world.view('lift')
  view.innerHTML=ride.ok?ui.gate(course,kind,ride):ui.button('lift-skip','jump','Skip to top','glass lift-skip')
  startBoarding(world,view,{kind,assist:prefs.boardhelp,seed:course.seed+(ride.total||0),pass,sound})
  sound.tone(ride.upgraded?1175:880)
}
function start(inStory=false){
  if(!course||busy)return
  stopRun()
  closeAll()
  syncSettings()
  sound.unlock()
  setScreen('ride')
  world.view('ride')
  landings=0
  outcome=null
  if(inStory)chapter=tour.begin({peakId:course.m.id,runId:String(course.route),mode:course.mode})
  if(working)job=career.begin({n:player.n,r:player.r,mode:course.mode})
  brief=job?career.view().item:null
  warned=false
  // A better picture is only tried between runs, never in the middle of one.
  if(prefs.auto&&governor.rest()!==world.rung)keepRung()
  rider=spawn(course,player.board)
  if(seat){
    seat.r=rider
    rider.x=seat.i?1.2:-1.2
    rider.y=rider.ground=course.heightAt(rider.x,0)
  }
  const resort=session?.room?.resort
  if(session){
    rider.x=startOffset(session.room)
    rider.y=rider.ground=course.heightAt(rider.x,0)
  }
  // A story job rides on the form the story has left in the legs, and a childhood one at a child's size.
  if(job)rider.form=career.fitness()
  // Technique is learned: a plough first, carving later (technique.js). In
  // Fall Line it is whatever a child of that age can do, and those years are
  // then learned for good. The staff of One winter at Vento can ski already.
  // Online everybody rides with everything, so races and shared jobs are even.
  const age=job&&Number.isFinite(brief?.age)?brief.age:null
  if(age!=null)technique.atLeast(player.board,career.view().tech??byAge(age))
  rider.tech=session||!prefs.learn?full:job?(age!=null?career.view().tech??byAge(age):full):technique.level(player.board)
  tally=prefs.learn&&!session?createTally():null
  // Where a job stops short of the finish, the bar and the counters measure to there.
  ends=brief?.until?{d:course.length*brief.until,gates:course.gates.filter(g=>g.d<course.length*brief.until).length}:null
  world.riderScale=brief?.small||1
  view.classList.remove('blackout')
  work=startLesson(brief,course,rider,player.board)||startWork(resort?workFor(session.me().role):brief?.work||duty,course,rider,resort?.seed)
  world.setWork(work)
  rider.quickup=work?.kind==='lesson'
  // The biggest air of the run, for the Highest Jump board. Not in a cab or behind the sled,
  // and not in a side-by-side seat (that play keeps nothing on the device).
  leap=seat||session||['groom','rescue'].includes(work?.kind)?null:jumpRun(boardStore,{c:course,board:player.board})
  const saved=prefs.ghost&&!session&&course.mode!=='park'&&course.mode!=='free'?read('ghost.'+recordKey(course,player.mode,player)):null
  pace=validTrace(saved)?{trace:saved,i:0,owed:penalty*Math.max(0,Math.round(((record(course)||0)-(saved.length-1)/10)/penalty))}:null
  world.setGhost(pace?.trace,player.board,look())
  countdown=2.52
  view.innerHTML=ui.hud(course,player.board,prefs)
  runAbort=new AbortController()
  runControls=controls($('#surface'),ready,code=>code==='GamepadStart'&&(action(dialogs.at(-1)==='pause'?'resume':'pause'),true),runAbort.signal,prefs)
  if(session)$('#surface').insertAdjacentHTML('beforeend','<div id="race-place"></div><div id="opponents" aria-hidden="true"></div>')
  runUI={shown:{},place:$('#race-place'),tags:$('#opponents'),surface:$('#surface'),bar:$('.track-progress'),clock:$('#clock'),gates:$('#counter'),notify:$('#notify'),launch:$('#launch'),speed:$('#speed'),delta:$('#delta'),snow:$('#underfoot')}
  alertUntil=0
  resetClock()
  updateHUD()
  if(rider.tech<full)message(stageName(player.board,rider.tech),'',2.6)
  announce(runUI.notify,course)
}
// A name over every other rider in view: who it is, their job and how far.
function raceLabels(){
  if(!session||!runUI?.tags)return
  const {tags}=runUI,room=session.room,present=new Set()
  for(const p of room.players){
    if(p.slot===room.self||!p.active)continue
    const node=world.others?.get(p.slot)?.root
    if(!node?.visible)continue
    const point=node.position.clone()
    point.y+=2.22
    point.project(world.camera)
    if(point.z<0||point.z>=1||Math.abs(point.x)>.9||Math.abs(point.y)>.74)continue
    present.add(p.slot)
    let tag=Array.from(tags.children).find(e=>e.dataset.slot===p.slot)
    if(!tag){
      tag=document.createElement('span')
      tag.dataset.slot=p.slot
      tags.append(tag)
    }
    tag.textContent=p.alias+(room.resort&&p.role?' · '+roles[p.role].short:'')+' · '+Math.round(Math.hypot(rider.x-node.position.x,rider.d+node.position.z))+' m'
    tag.style.transform='translate(-50%,-100%) translate('+((point.x+1)*world.width*.5)+'px,'+((1-point.y)*world.height*.5)+'px)'
  }
  for(const tag of Array.from(tags.children))if(!present.has(tag.dataset.slot))tag.remove()
}
function updateHUD(){
  const r=rider,c=course,h=runUI
  const resort=session?.room.resort
  if(resort&&h.place&&(!h.lastPlace||r.time-h.lastPlace>.14)){
    h.lastPlace=r.time
    crewMarkers(h.bar,session.room)
    h.place.textContent=roles[session.me().role].short+' · '+(resort.opened>=resort.day?'Piste open':'Team '+Math.min(resort.today.length,goal)+'/'+goal)
  }
  // The page is only touched when a readout changes: every write is laid
  // out and painted again, which a tablet feels. The clock ticks 15 times a second.
  const speed=Math.round(r.speed*3.6)
  if(h.shown.speed!==speed){
    h.shown.speed=speed
    h.speed.textContent=speed
    h.speed.parentElement.style.setProperty('--sweep',Math.min(260,speed*2.22)+'deg')
  }
  const along=Math.round(clamp(r.d/(ends?.d||c.length))*500)/500
  if(h.shown.along!==along){h.shown.along=along;h.bar.style.setProperty('--progress',along)}
  const tick=r.ended?-1:Math.floor(r.time*15)
  if(h.shown.tick!==tick||countdown>0){
    h.shown.tick=tick
    h.clock.textContent=elapsedText((session?Math.max(r.time,-session.remaining()):r.time)+penalty*(r.index-r.passes))
  }
  const count=work?work.hud(r):c.moguls?r.fields+' / '+c.moguls.bands.length+' fields':timed(c.mode)?r.passes+' / '+(ends?.gates??c.gates.length)+' gates':c.mode==='park'?(r.air>.1?Math.round(Math.abs(r.spin/Math.PI*180))+'°':r.points+' pts'):c.mode==='glade'&&r.hits?r.hits+' tree'+(r.hits===1?'':'s')+' hit':Math.max(0,Math.round((ends?.d||c.length)-r.d))+' m left'
  if(h.shown.count!==count){h.shown.count=count;h.gates.textContent=count}
  // What is under the skis right now, when it is anything but packed snow.
  const under=!r.contact?'':r.ice>.5?'Ice':r.wet>.5?'Slush':r.sink>.07?'Deep snow':r.pile>.4?'Pushed-up snow':r.soft>.55?'Soft snow':r.crust>.5?'Wind crust':r.packed>.55&&c.m.snow>22?'Your track':''
  if(h.snow&&h.snow.textContent!==under){h.snow.textContent=under;h.snow.className=under==='Ice'?'ice':under?'on':''}
  // A job with a speed limit says so once, the moment it is broken.
  if(job&&brief.need.top&&!warned&&r.top*3.6>brief.need.top){warned=true;message('Over '+brief.need.top+' km/h','bad',2.4)}
  // Ahead of or behind the personal best at this point on the piste.
  const behind=pace&&r.time>1.5&&!r.ended?gap(pace.trace,r,pace):null
  // Missed gates count on both sides. The saved run's own penalties are
  // spread down the piste, so the split meets the record at the finish.
  const margin=behind===null?0:behind+penalty*(r.index-r.passes)-pace.owed*clamp(r.d/c.length)
  const split=behind===null?'':(margin<=-.05?'−':margin>=.05?'+':'')+Math.abs(margin).toFixed(1)
  if(h.delta&&h.delta.textContent!==split){
    h.delta.textContent=split
    h.delta.className=split?(margin<0?'ahead':'behind'):''
  }
  sectionCue(c,r,h,film.on||work?.kind==='lesson',message)
  if(r.time>0&&r.time>=alertUntil&&h.notify.className)h.notify.className=''
  const sign=countdown>0&&session?String(Math.ceil(countdown)):countdown>0?(countdown>1.68?'3':countdown>.84?'2':'1'):r.time<.48?'GO':''
  if(h.launch.dataset.sign!==sign){
    h.launch.dataset.sign=sign
    sound.cue(sign)
    const tip=c.moguls?'Carve between the bumps':c.mode==='race'?'Ride between the flags':c.mode==='slalom'?'Quick turns. Set each one early':c.mode==='downhill'?'Tuck the straights. Speed trap ahead':c.mode==='cross'?'Ride the banks, absorb the rollers':c.mode==='glade'?'Follow the open lane through the trees':c.mode==='park'?'Spin with a turn. Hold Tuck to grab':prefs.skis?'Lean both balls to carve':'Drag anywhere to carve'
    h.launch.innerHTML=sign?sign+(countdown>0?'<small>'+(job&&hint(brief)||work?.tip||tip)+'</small>':''):''
  }
}
function pause(){
  if(!ready())return
  overlay('pause')
}
function camera(){
  const list=Object.keys(cameras)
  prefs.camera=list[(list.indexOf(prefs.camera)+1)%list.length]
  syncSettings();save();message(cameras[prefs.camera])
}
function refreshChoices(){
  if(dialogs.at(-1)==='options'){
    const scroll=$('.prefs').scrollTop
    overlay('options',false)
    $('.prefs').scrollTop=scroll
  }
  if(screen==='menu')drawMenu()
}
function action(str){
  const [key,a,b]=str.split(':')
  if(key==='pair'){if(!$('#pair'))openPair(player);return}
  if(seat&&['quit','back'].includes(key)){seat.exit();return}
  if(!seat&&key==='export-game'){
    try{save();exportGame()}catch{toast('Browser storage is unavailable.')}
    return
  }
  if(!seat&&key==='import-game'){importGame(toast);return}
  if(key==='snapshot'){takePhoto();return}
  if(key==='reload'){location.reload();return}
  if(busy)return
  if(roamAction(key,a))return
  switch(key){
    case 'rooms':if(window.ALPINE_WORKSPACE)onlineForm(read('room','')||read('resort',''));break
    case 'host-resort':connectRoom(true,true);break
    case 'lodge':
      if(session?.room.resort&&['shift','works','mates'].includes(a)){
        session.tab=a;refreshLodge(pop,session.room,a)
      }
      break
    case 'role':teamSend('role',{role:a});break
    case 'build':teamSend('vote',{project:a==='none'?null:a});break
    case 'drop':case 'abandon':teamSend(key);break
    case 'say':teamSend('say',{line:+a});break
    case 'team-log':downloadTeamLog(session,pop.querySelector('[data-do="team-log"]'),toast);break
    case 'crew':teamSend(...crewAction(a,session));break
    case 'story-choice':teamSend('choice',{choice:a,revision:+b});break
    case 'invite':case 'copy-code':copyInvitation(key==='copy-code');break
    case 'host':case 'join':connectRoom(key==='host');break
    case 'ready':case 'launch':case 'rematch':
      // A question from the lodge lapses once a shift starts, so the lead answers it first.
      if(key==='launch'&&session?.room.resort?.brief?.choices.length){
        toast('The lodge is waiting for your answer')
        pop.querySelector('.lodge-card')?.scrollIntoView({block:'center'})
        break
      }
      session?.send(key==='launch'?'start':key,{ready:!session.me().ready}).catch(e=>toast(e.message));break
    case 'slide':if(screen==='menu')slideTo(a,document.activeElement?.closest?.('[role=tab]')?'tab':document.activeElement?.closest?.('.slide')?'main':'');break
    case 'free-open':localFree=true;openFreeSki();if(screen==='menu'){drawMenu();$('#slide-2 [data-main]')?.focus({preventScroll:true})}break
    case 'records':if(!session)records();break
    case 'boards':case 'bd':case 'name':case 'name-save':case 'name-skip':boardsView.act(key,a,b,{pop,dialogs,overlay,close,course,mode:player.mode,board:player.board});break
    case 'story':story();break
    case 'career':if(!session)office();break
    case 'scene':if(!session)film.offer(career.view(),filming(true));break
    case 'job':if(!session)jobRun();break
    case 'move-on':if(moveOn(career))office();break
    case 'lesson-lift':liftDone(career,world.boarding?.m);office();break
    case 'decide':if(career.choose(+a))office();break
    case 'carry':if(career.advance())office();break
    case 'new-winter':career.reset();office();break
    case 'restart-career':if(a==='yes'){career.reset();office()}else office(true);break
    case 'book':if(!session&&books[a]){career.cancel();leaveCareer();career=books[a];office()}break
    case 'chapter':chapterRun(+a);break
    case 'lift':liftRide();break
    case 'pass':overlay(ui.pass(pass.view()));break
    case 'forecast':if(!session)overlay(ui.forecast(course,parseDay(player.day)));break
    case 'hour':case 'sky':case 'day-reset':{
      if(session)break
      const now=parseDay(player.day)||{hour:1,sky:0}
      if(key!=='day-reset')now[key]=clamp(+a|0,0,4)
      player.day=key==='day-reset'?'':now.hour+'-'+now.sky
      save()
      menu().then(()=>{if(!busy)overlay(ui.forecast(course,parseDay(player.day)))})
      break
    }
    case 'lift-skip':if(screen==='lift')action(liftNext);break
    case 'start':case 'restart':if(!session)start(!!chapter);break
    case 'pause':pause();break
    case 'resume':if(dialogs.at(-1)==='pause')close();break
    case 'camera':camera();break
    case 'help':case 'credits':case 'options':case 'studio':overlay(key);break
    case 'close':close();break
    case 'end-map':case 'map':leaveCareer();mapView();break
    case 'edit':gear();break
    case 'portrait':world.faceView=!world.faceView;gear(false);break
    case 'quit':case 'back':leaveCareer();menu();break
    case 'sport':
      if(player.board!==!!+a){
        player.board=!!+a;save()
        world.setRider(player.board,look())
        screen==='edit'?gear(false):drawMenu()
      }
      break
    case 'reset-look':
      player.looks[+player.board]={...(player.board?defaultBoard:defaultSkier)}
      save();world.setRider(player.board,look());gear(false);break
    case 'rotate':world.angle+=+a*Math.PI*.34;redraw();break
    case 'color':look()[a]=+b;save();world.setRider(player.board,look());gear(false);break
    case 'mode':mapChoice[2]=a;mapView(false);break
    case 'mountain':mapChoice[0]=(mapChoice[0]+mountains.length+(+a))%mountains.length;mapView(false);break
    case 'route':mapChoice[1]=+a;mapView(false);break
    case 'pick':mapChoice[0]=+a;mapView(false);break
    case 'reset-map':relief.spin=-.11;redraw();break
    case 'choose':[player.n,player.r,player.mode]=mapChoice;save();menu();break
    case 'sound':case 'set':{
      const k=key==='sound'?'sound':a
      prefs[k]=!prefs[k]
      if(k==='tilt'&&prefs.tilt)askTilt().then(r=>r===true||tiltOff(r))
      if(k==='sound'){sound.set(prefs[k]);if(prefs[k])sound.tone(575)}
      save();syncSettings();refreshChoices()
      if(k==='controls'&&!prefs[k])toast('Drag to steer. Use a keyboard for jumps and braking.')
      break
    }
    case 'cam':prefs.camera=a;syncSettings();save();refreshChoices();break
    case 'quality':
      prefs.auto=a==='auto'
      if(seat){prefs.quality=a;prefs.auto=true;governor.set(a==='eco'?4:2,a==='eco'?4:2)}
      else if(prefs.auto)governor.set(autoRung(),1)
      else{prefs.quality=a;governor.set(rungOf[a],rungOf[a])}
      syncSettings();save();refreshChoices();break
  }
}
function hotkey(e){
  if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||e.repeat||busy)return
  if(e.code==='Escape'){
    if(pop.querySelector('.boards,.name-dialog'))action('close')
    else if(screen==='finish'||(session&&screen==='menu')||pop.querySelector('.atlas'))action('quit')
    else if(dialogs.length)action('close')
    else if(screen==='ride')action('pause')
    else if(screen!=='menu')action('back')
    e.preventDefault()
    return
  }
  if(dialogs.length||/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)||e.target.isContentEditable)return
  if(screen==='menu'&&homeKey(e))return
  let command=null
  if(screen==='ride')command={KeyP:'pause',KeyR:'restart',KeyC:'camera',KeyM:'sound'}[e.code]
  if(screen==='menu'&&e.target.tagName!=='BUTTON')command={Enter:'start',Space:'start',KeyM:'sound'}[e.code]
  if(command){e.preventDefault();action(command)}
}
function frame(t){
  if(document.getElementById('pair')){last=t;return}
  meter.hidden=!prefs.fps||freeze
  if(prefs.fps&&++frames&&t-fpsSince>=750){
    meter.textContent=Math.round(frames*1000/(t-fpsSince))+' FPS'
    frames=0;fpsSince=t
  }
  governor.beat(t)
  if(graphics.lost)return
  sound.scene(world,screen)
  const gap=t-last,delta=Math.min(.16,Math.max(0,gap/1000))
  if(document.hidden||busy||!world.rider||(freeze&&!dirty)||(screen==='map'&&!dirty)){
    last=t
    return
  }
  if(screen==='menu'&&!dirty&&delta<1/32)return
  last=t
  dirty=false
  if(screen==='map'){
    relief.render($('#relief'),mapChoice[1])
    return
  }
  if(seat?.done){
    if(seat.other.done&&!seat.results){seat.results=true;view.firstElementChild.innerHTML='Both home · '+Math.max(seat.r.time,seat.other.r.time).toFixed(1)+' s'}
    return
  }
  if(ready()){
    let dt=delta
    if(countdown>0){
      countdown=session?session.remaining():countdown-dt
      dt=Math.min(delta,Math.max(0,-countdown))
    }
    accumulator+=dt
    while(accumulator>=step&&rider&&!rider.ended){
      if(work)work.tick(rider,course,runControls.input,step,prefs.assist,event,prefs)
      else tick(rider,course,runControls.input,step,prefs.assist,event,prefs)
      tally?.tick(rider)
      if(brief)cut(rider,course,brief,thump)
      accumulator-=step
    }
    // Leaving the run from inside a step (quit right after Skip) drops the rider.
    if(!rider)return
    if(rider.cut)view.classList.add('blackout')
    updateHUD()
    sound.wind=world.fx?.air;sound.temp=course.m.temp
    sound.update(rider,true)
    if(rider.ended)end()
  }
  if(session?.room?.starts&&screen==='ride'){world.guests(session, rider);raceLabels()}
  if(seat&&rider&&seat.other.r)world.partner(seat.other,rider)
  world.frame(freeze?0:delta,rider,freeze)
  // Frames that come slowly cost picture, not smoothness.
  // The home screen is drawn every other frame on purpose, so its gaps count for less.
  const riding=screen==='ride'||screen==='lift'
  if(prefs.auto&&!freeze&&(riding||screen==='menu')&&governor.feed(riding?gap:gap*.6)!==world.rung)keepRung()
  if(prefs.auto&&governor.keep!==prefs.rung)keepRung()
  if(screen==='lift'&&world.liftDone)action(liftNext)
}
function loop(t){
  try{frame(t);requestAnimationFrame(loop)}
  catch(e){fail('Rendering stopped. Reload to return to the mountain.',e)}
}
async function boot(){
  loading.insertAdjacentHTML('afterbegin',logo)
  document.addEventListener('click',e=>{
    const control=e.target.closest('[data-do]')
    if(control&&!control.disabled)action(control.dataset.do)
  })
  document.addEventListener('keydown',hotkey)
  if(!seat)window.addEventListener('blur',pause)
  else for(const type of ['keydown','keyup'])window.addEventListener(type,seat.send,true)
  document.addEventListener('input',e=>{
    if(e.target.id!=='mixVolume')return
    sound.volume=prefs.volume=e.target.value/100
    sound.set(prefs.sound);save()
  })
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();resetClock()})
  keepGraphics(canvas,{lost:()=>{pause();toast('Restoring graphics…',9000)},back:()=>{world?.resize();resetClock();redraw();toast('Graphics restored',1200)},fail:()=>fail('The graphics device paused. Reload to continue.')})
  guardPage(document,{tilt:()=>prefs.tilt,off:tiltOff})
  window.addEventListener('resize',()=>{world?.resize();redraw()})
  document.fonts.ready.then(redraw)
  try{
    world=new World(canvas,{...prefs,rung:governor.rung})
    relief=new Relief(world.renderer)
    syncSettings()
    await project.sync()
    await menu()
    if(seat){
      Object.assign(seat,{win:window,pause,release(){
        runAbort?.abort()
        sound.ctx?.close()
        world.renderer.dispose()
        world.renderer.forceContextLoss()
      },start(){
        seat.done=seat.results=false
        start()
      }})
      seat.ready()
    }
    if(!seat&&prefs.told)toast('Steering is manual now. Turn on Steering assist in Settings if you want help.'+(bests().some(r=>r.assist)?' Your earlier bests, medals and ghosts are kept with it on.':''),7000)
    // An invite link opens the code box filled in. Joining is still a tap.
    if(window.ALPINE_WORKSPACE&&inviteCode()&&!busy)onlineForm(inviteCode())
    requestAnimationFrame(loop)
  }catch(e){fail('AlpineWorld needs WebGL 2. Use a recent version of Safari, Chrome, Firefox or Edge with graphics acceleration enabled.',e)}
}
if(__TEST__)window.testGame={simulateStory(){
  for(let i=0;i<36000&&!rider.ended;i++){
    const gate=course.gates[rider.index]
    const aim=gate?Math.atan2(gate.x-rider.x,Math.max(3,gate.d-rider.d)):0
    const steer=gate?clamp(aim*1.6-rider.yaw*.38,-1,1):0
    tick(rider,course,{steer,jump:course.mode==='park'&&i===430},step,!gate,event,{classic:true})
  }
  if(rider.ended)end()
  return {ended:rider.ended,index:tour.view().index,misses:rider.index-rider.passes,landings}
},simulateJob(){
  const limit=career.view().item?.need?.top
  for(let i=0;i<60000&&!rider.ended;i++){
    if(work)work.tick(rider,course,work.pilot(rider),step,true,event)
    else tick(rider,course,{steer:pilot(course,rider)??0,jump:course.mode==='park'&&rider.contact&&rider.launch>0,brake:!!limit&&rider.speed*3.6>limit-12,tuck:course.mode==='downhill'&&!limit},step,true,event)
    if(brief)cut(rider,course,brief,thump)
  }
  if(rider.ended)end()
  return {ended:rider.ended,view:career.view()}
},stepJob(){
  // One tick of the job's own scripted rider, for a co-op seat that has to keep real time.
  if(work&&!rider.ended&&countdown<=0)work.tick(rider,course,work.pilot(rider),step,true,event)
},async work(kind,n=player.n,r=player.r,day=player.day){
  // Start a free ride on that run with a work task, as a story job with `work` would.
  night=day==='night'
  Object.assign(player,{n,r,mode:'free',day:night?'4-4':day||''})
  await menu()
  if(busy)return false
  duty=kind
  start()
  return !!work
},get task(){return work},technique,governor,get session(){return session},tour,get career(){return career},books,get world(){return world},get player(){return player},get course(){return course},get screen(){return screen},get r(){return rider},get dialogs(){return dialogs},get ready(){return !busy},get controls(){return runControls},project,action,frame,redraw,get launch(){return countdown}}
// Scripted checks click through the story; testGame.film.held=false brings the scenes back.
if(__TEST__){window.testGame.film=film;film.held=true}
boot()

// Re-render the frozen scene immediately before export. WebGL can discard
// the framebuffer as soon as the frame is presented.
function takePhoto(){
  const cam=world.camera,base=cam.clone()
  const tools=document.createElement('div')
  tools.style='position:fixed;bottom:6%;left:50%;transform:translateX(-50%);display:flex;gap:8px;align-items:center;background:#102339ee;color:white;border-radius:24px;padding:12px;z-index:900'
  tools.innerHTML='<label>Zoom <input aria-label="Photo zoom" type="range" min="1" max="3" step=".05" value="1"></label><a download="AlpineWorld.png" style="color:white">Save</a><button style="color:white">Close</button>'
  pop.hidden=true;view.hidden=true
  document.body.append(tools)
  const draw=()=>{cam.zoom=+tools.querySelector('input').value;cam.updateProjectionMatrix();world.renderer.render(world.scene,cam)}
  tools.oninput=draw
  tools.querySelector('a').onclick=e=>{draw();e.currentTarget.href=canvas.toDataURL()}
  function leave(){
    document.removeEventListener('keydown',esc,true)
    cam.copy(base);tools.remove();pop.hidden=false;view.hidden=false;redraw()
  }
  function esc(e){if(e.key==='Escape'){e.stopImmediatePropagation();leave()}}
  tools.querySelector('button').onclick=leave
  document.addEventListener('keydown',esc,true)
  draw()
}
