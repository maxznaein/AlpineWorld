import './compat.js'
import {firstVisit,chooseTrailhead,firstTurnApplied,steerCue,wantsTouchCue} from './trailhead.js'
import {makeGhostSpec,sameGhostSpec,buildFriendGhost,keepOwnGhost,loadImportedGhost} from './friend-ghost.js'
import {createGhostCabin,ghostTitle} from './friend-ghost-cabin.js'
import {mountRunAlbum} from './run-album.js'
import {photoStudio} from './photo-studio.js'
import {createReplay} from './replay.js'
import {sharedLiftTravel} from './friend-lift-travel.js'
import {summitSeat} from './friend-lift.js'
import {installShortCodes} from './friend-code-ui.js'
import {catchupPoint,catchups,openLanding} from './friend-round.js'
import {friendPiste} from './friend-round.js'
import {mountOpenFriends,syncOpenFriends} from './friend-open-ui.js'
import {chooseNext,catchupButtons} from './friend-round-ui.js'
import {createFriendPlay} from './friend-play.js'
import {exportGame,importGame} from './backup.js'
import {Session,roomForm,lobby,standings,invitation,inviteCode} from './network.js'
import {decodeState,startOffset} from './race-protocol.js'
import {roles,checkpoint,liveTask,goal} from './resort.js'
import {lodge,refreshLodge,radio,onlineNotice,crewMarkers} from './resort-ui.js'
import {downloadTeamLog} from './resort-log.js'
import {shiftScene,crewAction,onWake,shareInvite} from './resort-ui.js'
import {createTour} from './tour.js'
import {createCareer,hint} from './career.js'
import {createSaga,cut,chat,newsFrom} from './saga.js'
import {Film} from './cutscene.js'
import {World} from './world.js'
import {createVR,immersiveSupported} from './vr.js'
import {readVRComfort,updateVRComfort,comfortInput,comfortSummary,comfortPersistent,comfortDefaults} from './vr-comfort.js'
import {openDirectory,directoryOpen,steerPicker} from './map-directory.js'
import {Relief} from './relief.js'
import {makePanorama,mountPanorama,newPaperPose} from './piste-map.js'
import {announce} from './signage.js'
import {sectionCue,soloLine} from './identity.js'
import {controls,draggable} from './input.js'
import {makeCourse,mountains,atlasPeaks,soloRun,timed,clamp,isNewMountain} from './trails.js'
import {parseDay,dayKey,hours,forecastSkies,livingLightAllowed} from './day.js'
import {makePack} from './snowpack.js'
import {createPass,liftFor} from './lifts.js'
import {startBoarding} from './boardview.js'
import {createTechnique,createTally,byAge,full,stageName} from './technique.js'
import {createGovernor,rungs,rungOf,firstRung,loadPacer,yieldLoadTask,nextPaint,settleDraw,launchClock} from './governor.js'
import {createRoam,liftsAt,roamRide,summitTrailChoice} from './roam.js'
import {tarnholt} from './open-mountain.js'
import {createTrials,mountTrailCard,trialSaveKey} from './tarnholt-trials.js'
import {createTrialSigns} from './tarnholt-trial-view.js'
import {firnhallow,openMountains} from './open-firnhallow.js'
import {firnhallowTrialSites,firnhallowTrialSaveKey} from './firnhallow-trials.js'
import {shape} from './solids.js'
import {walkupAngle,gondolaWalkShot} from './gondola-walk-view.js'
import {stationWalker} from './gondola-walk-rider.js'
import {createFinds} from './open-finds.js'
import {createSideJobs,sideCard} from './side-jobs.js'
import {SideView} from './side-jobs-view.js'
import {createMissions} from './open-missions.js'
import {MissionView} from './open-missions-view.js'
import {createAvalanche} from './open-avalanche.js'
import {AvalancheView} from './open-avalanche-view.js'
import {createZipline} from './open-zipline.js'
import {ZiplineView} from './open-zipline-view.js'
import {createWing} from './open-wing.js'
import {WingView} from './open-wing-view.js'
import {RescueRun} from './rescue.js'
import {createRoamGondola,roamGates,gondolaApproach,summitNear} from './roam-gondola.js'
import {defaultBoard,defaultSkier} from './rider.js'
import {step,tick,spawn,elapsedText,penalty} from './physics.js'
import {MountainSound} from './audio.js'
import {offpisteSound} from './offpiste-surface-fx.js'
import {FriendMusic} from './friend-music.js'
import {createPhone} from './phone.js'
import {createRideMap,trialGuide} from './ride-map.js'
import {onFriendMap,edgeMarker} from './friend-navigation.js'
import {Vector3} from 'three'
import {loadPlayer,savePlayer,read,write,drop,recordKey,lastLineKey,loadLastLine,keepLastLine} from './save.js'
import {medal,targets,validTrace,gap,pilot,lineLandmark,lineCrossing,lastLineCue} from './goals.js'
import {Project} from './studio.js'
import {outfitCode,readOutfit,shareWith} from './share-code.js'
import {icon,logo} from './icons.js'
import * as ui from './ui.js'
import {createCalendar,calendarFieldArea} from './mountain-calendar.js'
import {mountCalendar,calendarReceipt} from './calendar-panel.js'
import {challengeSites} from './tarnholt-challenges.js'
import {freeSkiOpen,openFreeSki,slideAt,keepSlide,mountHome,go as slideTo,homeKey,bests,recordsBody,fillMedals} from './home.js'
import {startWork,debrief,afterDark,workFor,resumeWork} from './work.js'
import {startLesson,moveOn,liftDone} from './lesson.js'
import {trickCall} from './trick-view.js'
import {accessValue,applyAccess} from './access-settings.js'
import {touchy,keepGraphics,graphics,guardPage,askTilt} from './ios.js'
import {store as boardStore,bestOf,keptMedal,medalKnown,medalSoon,addRun,jumpRun,askName,lineOf,keepGhosts} from './boards.js'
import * as boardsView from './boards-view.js'

import {seat,openPair} from './pair.js'
window.alpineShell=document.querySelector('main').outerHTML
const $=s=>document.querySelector(s)
const view=$('#view'),pop=$('#pop'),loading=$('#loading'),canvas=$('#game'),notice=$('#toast')
// Snapshot before constructing game services that may initialise storage.
const offerTrailhead=firstVisit(()=>localStorage,location,seat,window.ALPINE_WORKSPACE)
let trailLesson=false,trailTouch=false
const player=seat?.player??loadPlayer(),prefs=player.prefs,project=new Project(),sound=new MountainSound(prefs.sound)
if(seat){
  if(seat.i)player.board=!player.board
  if(!prefs.auto)prefs.rung=prefs.quality==='eco'?4:2
  Object.assign(prefs,{keyLayout:'classic',localSeat:seat.i+1,auto:true,quality:prefs.rung>=4?'eco':'medium',learn:false,ghost:false,tilt:false})
  player.mode='free'
}
sound.volume=prefs.volume
Object.assign(prefs,ui.voiceChoices(read('settings',{})))
prefs.friendMusic=read('settings',{})?.friendMusic!==false
// The rider's phone (phone.js): music, map, weather, camera, messages and calls over the ride.
const rideMap=createRideMap(()=>(!session||session.transport)&&(screen==='ride'||screen==='lift')?{
  c:course,r:rider,world,trials:trails,missions:course.open&&{marks:()=>[...missions[course.map.id].marks(),...slopes[course.map.id].marks(),...zips[course.map.id].marks(),...wings[course.map.id].marks()]},onLift:screen==='lift',friends:sharedLift.aboard?session.room.players.filter(p=>p.active&&p.slot!==session.room.self&&p.pose).map(p=>session.room.friendLift?.seats.includes(p.slot)?{name:p.alias,x:world.camera.position.x,d:-world.camera.position.z}:{name:p.alias,x:p.pose[1],d:p.pose[2]}):onFriendMap(session),
  summit:screen==='ride'&&roamSummit&&!roamTrip&&roamStations&&rider&&summitNear(rider,roamStations.upper),
  courses:()=>course.m.all.flatMap((_,r)=>session&&!friendPiste(course.mountain,r,true)?[]:r===course.route?course:makeCourse(course.mountain,r,project.get(course.mountain,r),'free',course.day?.day))
}:null)
// A story started again: its calls can come again too.
const startOver=()=>{phone.forget(career.view().book+':');career.reset()}
const phone=createPhone({host:view.parentNode,sound,store:{read,write},game:{rideMap,course:()=>course,rider:()=>rider,story:()=>working?career:null,news:id=>newsFrom(id,books.saga.view()),photoWorld:()=>world,photo:()=>{if(screen==='ride')pause();takePhoto()}}})
// A friend's speaker, heard nearby in a room (friend-music.js).
const friends=new FriendMusic(sound)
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
const replay=createReplay()
const thump=(name,value)=>sound.event(name,value)
// Automatic graphics starts where it settled last time, or from a guess at the device.
const autoRung=()=>seat?(seat.player.prefs.rung>=4?4:2):firstRung({touch:touchy(),saved:prefs.rung})
const governor=createGovernor(prefs.auto?{start:autoRung(),best:seat?autoRung():1}:{start:rungOf[prefs.quality],best:rungOf[prefs.quality]})
const technique=createTechnique({getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)})
const pass=createPass({getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)},mountains)
let chapter=null,atlas=false,outcome=null,landings=0,liftNext='restart',leap=null
// The career borrows the mountain for one job at a time. The rider's own
// piste map choice is put back when they leave the story.
let job=null,working=false,away=null,brief=null,warned=false,ends=null
// A work run (night grooming, rescue) steps the rider in place of the plain
// physics. `duty` asks for one outside the story.
let work=null,duty='',night=false,tally=null
function office(ask=false,again=false){
  if(dialogs.at(-1)==='career')dialogs.pop()
  overlay('career')
  if(ask)pop.innerHTML=ui.career(career.view(),true)
  else if(!career.view().stood&&!session&&!film.offer(career.view(),filming(again)))void readAloud(career.view())
}
// Where no film is shown, the people on the page say their lines one after the other, once, for as long as the page is open.
const readOut=new Set()
async function readAloud(v){
  const key=[v.book,v.step,v.stage,v.tier].join(),page=pop.firstElementChild,words=[...pop.querySelectorAll('.scene .say')]
  if(!v.lines||readOut.has(key)||firstLessonStart())return
  readOut.add(key)
  for(const [i,[who,text]] of v.lines.entries()){
    if(who==='note'||who==='text')continue
    await sound.say(who,text)
    const line=sound.speech
    if(!line?.length)continue
    words[i]?.classList.add('aloud');words[i]?.scrollIntoView({block:'nearest'})
    while(sound.speech===line&&!line.over&&page.isConnected)await new Promise(r=>setTimeout(r,120))
    words[i]?.classList.remove('aloud')
    if(sound.speech!==line)return
    if(!page.isConnected){sound.say();return}
  }
}
function leaveCareer(){
  working=false;night=false;trailLesson=false
  view.classList.remove('blackout','whiteout')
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
const firstLessonStart=()=>pop.querySelector('[data-first-lesson]')
const filming=(again=false)=>({world,prefs,session,again,sound,go:at=>sceneSet(at,again),done(){
  redraw()
  if(screen==='finish')phone.screen('finish') // whoever rings waits until the scene is over
  // The film restores the dialog's Close button synchronously after done().
  // Keep Enter on the lesson, not Close, when returning from its opening scene.
  const transcript=pop.querySelector('[data-first-lesson-transcript]')
  if(transcript){
    transcript.open=false // A text-only player still gets the full story by default.
    queueMicrotask(()=>firstLessonStart()?.focus({preventScroll:true}))
  }
}})
async function sceneSet(at,again){
  away??=[player.n,player.r,player.mode,player.day]
  player.n=at.n;player.r=at.r;player.mode=at.mode;player.day=at.day||'';night=career.view().item.work==='groom'
  await menu()
  // An explicit replay may borrow its original piste. Keep that intent on arrival,
  // without making a later ordinary visit replay an already seen conversation.
  if(!busy)office(false,again)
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
  pasted=null
  player.n=current.peak;player.r=r;player.mode=current.mode
  atlas=true
  await menu()
  atlas=false
  if(!busy)start(true)
}
import {mountGames,syncGames,gamesLobby,gameAction,signalTag} from './friend-games-ui.js'
let session=null
const sharedLift=sharedLiftTravel({
 current:()=>({screen,rider,c:course,world,view,pop,busy,phoneOpen:phone.open}),tell:toast,
 embark:()=>{closeAll();phone.close();runControls?.clear();world.clearGuests();stopRun();setScreen('lift');view.replaceChildren()},
 restore:(exit,from)=>{
   if(!exit&&from==='finish'){closeAll();world.view('menu');setScreen('finish');view.replaceChildren();displayLobby(session.room);return}
   const old=rider
   start();if(!rider)return
   if(exit){
     const p=summitSeat(course,exit.kind,exit.seat)
     Object.assign(rider,{x:p.x,d:p.d,y:p.y,ground:p.y,yaw:0,speed:0,time:exit.time})
     rider.index=course.gates.filter(g=>g.d<=p.d).length
     // The local host already accepted the ride. Clear stale valley poses
     // so no player appears to glide through the mountain on the first frame.
     session.samples.clear();message('Upper station · Ski away together','good',2.8)
   }else if(old&&!old.ended)Object.assign(rider,old)
   if(course.open){course.follow(rider);roamSlope?.park()}
   countdown=0;world.anim=0;updateHUD()
 }
})
const friendPlay=createFriendPlay({
  host:(alias,transport)=>connectRoom(true,false,{alias,transport}),
  join:(alias,code,transport)=>connectRoom(false,false,{alias,code,transport}),
  canHost:()=>!!course&&(course.open||friendPiste(course.mountain,course.route,true)),
  roomInfo:()=>course.m.name+' · '+course.name,
  show:markup=>{closeAll();overlay(markup)},tell:toast,back:()=>menu(),
  backToRoom:()=>{if(pop.querySelector('.friend-form'))closeAll();if(session?.room&&(!session.room.starts||screen==='finish'))displayLobby(session.room)},
  redrawLobby:()=>{if(session?.room)displayLobby(session.room)}
})
installShortCodes(friendPlay)
addEventListener('pagehide',()=>friendPlay.close())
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
  sharedLift.clear()
  session.leave()
  if(!session.transport)write('room',null)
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
    if(screen==='finish')replay.offer(pop.querySelector('.lodge-pages'),course)
    return
  }
  if(session?.transport&&friendPlay.holding)return
  const markup=lobby(room,session?.transport?friendPlay.lobby(room):null,gamesLobby(session))
  if(dialogs.at(-1)!==markup){
    const focus=document.activeElement?.dataset?.do
    const scroll=pop.querySelector('.atlas')?.scrollTop||0
    closeAll()
    overlay(markup)
    if(focus)Array.from(pop.querySelectorAll('[data-do]')).find(b=>b.dataset.do===focus)?.focus({preventScroll:true})
    pop.querySelector('.atlas').scrollTop=scroll
  }
  standings(pop,room)
  if(screen==='finish'&&!room.waiting)replay.offer(pop.querySelector('.atlas'),course)
}
async function receive(s,room,previous){
  if(session!==s)return
  if(!previous&&!s.transport){
    write('room',room.code)
    if(room.resort)write('resort',room.code)
    write('nickname',s.me().alias)
  }
  if(room.resort){
    const status=onlineNotice(room,previous)
    if(status)toast(status)
  }
  if(!room.starts||room.waiting){
    if(s.transport)sharedLift.clear()
    if(previous?.starts&&!previous.waiting){
      stopRun();world.clearGuests();world.view('menu');rider=null
      setScreen('menu')
    }
    displayLobby(room)
    return
  }
  // The lodge has the rider's result: back inside while the others finish.
  if(room.resort&&s.me().result&&screen==='ride'){
    replay.finish(rider,work)
    stopRun();closeAll();world.clearGuests();world.view('menu')
    setScreen('finish');view.replaceChildren();displayLobby(room)
    return
  }
  if(!previous?.starts||previous.waiting||s.transport&&room.round!==previous.round){
    const {n,r,mode,tuning}=room.course
    const me=s.me()
    const map=room.course.open&&openMountains.find(m=>m.id===room.course.open)
    if(room.course.open&&!map){
      leaveRoom();await menu(true)
      toast('This open mountain is not in your game. Both friends need the same AlpineWorld version.')
      return
    }
    const ticket=++sceneLoad
    busy=true
    try{
      const next=map?map.openCourse(parseDay(room.course.day),shape):room.resort?shiftScene(room.course):makeCourse(n,r,tuning,mode,s.transport?parseDay(room.course.day):null)
      if(!await world.load(next,me.gear.board,me.gear.look)||ticket!==sceneLoad||session!==s)return
      course=next
      if(next.open)next.pack=makePack()
      Object.assign(player,{n,r,mode,board:me.gear.board})
    }catch{
      if(ticket!==sceneLoad||session!==s)return
      busy=false
      leaveRoom()
      toast('The online course could not load. Returning to solo play.')
      await menu(true)
      return
    }finally{if(ticket===sceneLoad)busy=false}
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
  if(s.transport&&screen==='ride'){
    syncGames(s,runUI?.surface,sound)
    if(room.course.open)syncOpenFriends(s,runUI?.surface,rider,trails,meetAtPole)
  }
  if(screen==='finish')displayLobby(room)
  if(s.transport)sharedLift.sync(s)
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
async function connectRoom(host,resort=false,direct=null){
  if(session)return
  sound.unlock()
  soloSelection={n:player.n,r:player.r,mode:player.mode,board:player.board}
  const own=pasted?(pasted=null,currentlySelected()):course
  const s=session=new Session({receive,rider:()=>screen==='ride'||screen==='finish'?rider:null,
    work:()=>checkpoint(work),song:()=>phone.shared()?phone.music.track:null,warn:toast,lost:text=>{toast(text);menu()}},direct?.transport)
  try{
    const name=direct?.alias||$('#alias').value.trim()||(player.board?'Boarder ':'Skier ')+(100+Math.floor(Math.random()*900))
    await s.connect(host?null:(direct?.code||$('#code').value),name,player,own,resort)
  }catch(e){
    if(session===s){leaveRoom();if(!direct)toast(e.tag?e.message:'Could not reach the workspace.')}
    if(direct)throw e
  }
}
// Free roam: one long day on a mountain, lap after lap, with no menus in
// between. It borrows the piste map choice the way a career job does and
// hands it back through leaveCareer. Rooms never enter it.
const roam=createRoam({getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)})
// Whoever has won the Games has nothing left to learn, on either.
if(roam.open()){technique.atLeast(false,full);technique.atLeast(true,full)}
const runPhotos=mountRunAlbum(id=>mountains.find(m=>m.id===id)?.name||openMountains.find(m=>m.id===id)?.name||id)
// Calendar awards observe existing solo race/trial finishes, never score a menu action.
const fields=new Map([[tarnholt,{sites:challengeSites(),saveKey:trialSaveKey}],
  [firnhallow,{sites:firnhallowTrialSites(),saveKey:firnhallowTrialSaveKey}]])
const fieldAreas=new Map([...fields].map(([map,field])=>[map.id,calendarFieldArea(map,field.sites)]))
const calendarAreas=[...mountains.map(m=>({id:m.id,name:m.name,routes:m.all.map(r=>r[0])})),...fieldAreas.values()]
const calendar=createCalendar({store:boardStore})
const calendarPanel=mountCalendar({areas:calendarAreas,calendar,depart:dailyDeparture})
let calendarRun=null,calendarAttempt=null
function dailyDeparture(area,daily){
  if(busy||session||seat||!['menu','finish'].includes(screen))return
  if(!localFree&&!freeSkiOpen()){localFree=true;openFreeSki()}
  leaveCareer();pasted=null;duty='';sound.unlock();outcome=null
  const field=openMountains.find(map=>fieldAreas.get(map.id)===area)
  if(field){void openRun(field,daily.trialId);return}
  const n=mountains.findIndex(m=>m.id===area.id)
  if(n<0||!mountains[n].all[daily.route])return
  player.n=n;player.r=daily.route;player.mode='free';save();void menu(false,'top')
}
function calendarPiste(){
  if(!calendarRun||course.open||!rider||rider.d<course.length)return null
  const earned=calendar.finish(calendarRun,{route:course.route,falls:rider.falls,hits:rider.hits})
  calendarRun=null;return {earned,rows:calendar.view(calendarAreas[course.mountain])}
}
function stampTrial(site,result){
  if(!calendarAttempt)return
  const earned=calendar.finish(calendarAttempt,{trialId:site.id,medal:result.medal})
  calendarAttempt=null
  if(earned.length)toast('Mountain challenges: '+earned.map(e=>['','bronze','silver','gold'][e.medal]+' '+e.period).join(' · '))
}
const roamStay=['pause','resume','camera','help','credits','options','close','sound','set','cam','quality','lift-skip','phone','snapshot','side-yes','side-no']
let trails=null,trialSigns=null,trialRefresh=null
let roamPeak=0,roamSlope=null,roamStations=null,roamTrip=null,roamSummit=false,roamWalkAngle
// Somebody on the piste may need you (side-jobs.js).
const sideJobs=createSideJobs({getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)},c=>new RescueRun(c))
const finds=Object.fromEntries(openMountains.map(map=>[map.id,createFinds({getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)},map)]))
const missions=Object.fromEntries(openMountains.map(map=>[map.id,createMissions({getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)},map)]))
const slopes=Object.fromEntries(openMountains.map(map=>[map.id,createAvalanche({getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)},map)]))
const zips=Object.fromEntries(openMountains.map(map=>[map.id,createZipline({getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)},map)]))
const wings=Object.fromEntries(openMountains.map(map=>[map.id,createWing({getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)},map)]))
let missionView=null,slopeView=null,zipView=null,wingView=null,roarAt=0
function sideAnswer(yes){
  if(!ready()||!sideJobs.answer(yes))return
  world.setWork(null)
  world.work=new SideView(world.scene,course,sideJobs.job)
  message(sideJobs.job.say(2),'good',3.5)
}
function sideStop(){
  if(!sideJobs.job)return
  sideJobs.stop();world?.setWork(null);updateSide()
}
function updateSide(){
  const j=sideJobs.job,call=runUI?.sideCall??$('#side-call'),status=runUI?.sideStatus??$('.roam-chip small')
  if(!call)return
  const offer=j?.phase==='offer'
  if(call.hidden===offer){
    call.hidden=!offer;call.innerHTML=offer?sideCard(j):''
    if(offer)sound.tone(880)
  }
  if(j?.stamped&&rider.time>alertUntil){message(j.stamped,'good',3);j.stamped=''}
  const text=j?.hud(rider)||course.open&&(finds[course.map.id].hud(rider)||slopes[course.map.id].hud()||zips[course.map.id].hud()||wings[course.map.id].hud(rider)||missions[course.map.id].hud(rider))||'Brake to stop · Tuck to push off'
  if(status&&status.textContent!==text)status.textContent=text
}
function roamLeave(){roam.stop();leaveCareer()}
// The way on takes the focus, never the button that ends the day.
const roamFocus=pick=>pop.querySelector(pick)?.focus({preventScroll:true})
function roamBegin(again=false){
  localDay=null
  sound.unlock()
  away??=[player.n,player.r,player.mode,player.day]
  if(again)roam.again()
  else roam.begin({n:player.n,sky:parseDay(away[3])?.sky})
  again?roamTop():roamRun(player.r)
}
async function roamRun(r){
  const v=roam.view()
  player.n=v.n;player.r=r;player.mode='free';player.day=v.day
  await menu()
  if(busy||!roam.on)return
  // The same run later in the day still carries this morning's tracks.
  course.pack=roam.snow(course.mountain+'-'+course.route,course.pack)
  start()
}
// Crossing the old finish changes neither the screen nor control of the skis.
// The open mountain (open-mountain.js) is skied like free roam: no clock, no records, no way to finish.
async function openRun(map,dailyTrialId=null){
  if(busy||session||seat)return
  leaveCareer();duty='';stopRun();closeAll()
  busy=true
  const ticket=++sceneLoad,paint=loadStages(true)
  try{
    await paint('Preparing '+map.name+'…',true)
    if(ticket!==sceneLoad)return
    for(const label of map.prepareOpen(shape)){
      await paint(label);if(ticket!==sceneLoad)return
    }
    const next=map.openCourse(parseDay(player.day),shape)
    if(!await world.load(next,player.board,look(),paint)||ticket!==sceneLoad)return
    course=next;course.pack=makePack()
  }catch(e){if(ticket===sceneLoad)fail('The mountain could not load. Check the game files or reload the page.',e);return}
  loaded();busy=false
  start()
  if(dailyTrialId){
    const s=trails?.siteById(dailyTrialId)
    if(s&&relocateOpen(s.start.x,s.start.d)&&trails.arm(s.id,rider)){
      trialRefresh?.(rider);trialSigns?.update(rider,true)
      message('Daily trial · '+s.name+' · Tuck to begin','good',3)
    }else toast('Find today’s start on the '+map.name+' field map.')
  }
}
// Recreate only local rider state, never copy peer velocity, altitude or scores.
// The ride of an open mountain, with everything there is to find and do on it.
function openSlope(c){
  const find=finds[c.map.id].tick,jobs=missions[c.map.id],slope=slopes[c.map.id],zip=zips[c.map.id],fly=wings[c.map.id]
  slope.stop();zip.stop();fly.stop()
  let quiet=0
  const tip=(...a)=>{quiet=4;event(...a)}
  return roamRide(c,event,(r,course,u,dt,...rest)=>{
    const free=!session&&!trails?.site
    if(!zip.ride(r,course,u,dt,tip,free)&&!fly.ride(r,course,u,dt,tip,free))find(r,course,u,dt,...rest)
    // Nobody calls out over the tip or the result of a flight.
    quiet=zip.on||fly.on?4:quiet-dt
    if(quiet<=0||jobs.active)jobs.step(r,dt,event);slope.step(r,dt,event,!session&&!jobs.active&&!trails?.site)})
}
// The snow of the avalanche: seen, heard, and what it does to a rider it has caught.
function runAvalanche(delta){
  const slope=slopes[course.map.id],now=performance.now()
  slopeView.update(rider,delta)
  if(slope.phase&&now-roarAt>210&&sound.enabled&&sound.master){
    roarAt=now;sound.burst('lowpass',170,.6,.5*slope.roar,.75);sound.thump(58,34,.32*slope.roar,.4)
    if(slope.gap<30)runControls?.buzz(18)
  }
  view.classList.toggle('whiteout',slope.phase==='buried')
  if(slope.due){slopeView.clear();relocateOpen(slope.again.x,slope.again.d);view.classList.remove('whiteout')}
}
function relocateOpen(x,d){
  const c=course,point=openLanding(c,x,d),time=rider.time
  if(!point){c.follow(rider);toast('There is no clear snow here. Try again when your friend moves.');return false}
  ;({x,d}=point);const y=point.y
  trails?.leave()
  rider=Object.assign(spawn(c,player.board),{x,d,y,ground:y,time,tech:full,speed:0});c.follow(rider)
  accumulator=0;world.fx?.tracks?.lift();world.anim=0;roamSlope=openSlope(c);closeAll();replay.start(world,c,rider,work);return true
}
function meetAtPole(site,p,now){
  const i=p.joined.indexOf(session.room.self),offset=(i%2?-1:1)*(.8+.8*Math.floor(i/2))
  phone.close();if(!relocateOpen(site.start.x+offset,Math.max(0,site.start.d-.6)))return
  trails?.arm(site.id,rider);session.poleStart=p.go;countdown=Math.max(0,(p.go-now)/1000)
}
function roamBottom(){
  if(course.open&&session?.transport)return overlay(ui.modal(course.map.name+' village','<p>The '+course.map.lifts.find(l=>l.kind==='gondola').name+' boards at its lower station. Stop at the gate with a friend to ride together, or go straight back to the summit.</p><div class="actions-list">'+ui.button('pole-summit','peak','Back to the summit','primary')+ui.button('close','skis','Keep skiing','glass')+'</div>','roam-base','close','light'))
  if(course.open){replay.finish(rider,work);return message('The village · The gondola goes back up','',3.4)}
  replay.finish(rider,work)
  const receipt=calendarPiste()
  if(receipt?.earned.length)toast('Mountain challenge medal earned · Check the Free ski board')
  roam.lap({n:course.mountain,r:course.route,drop:course.drop,top:rider.top,falls:rider.falls})
  runUI.base.hidden=false
  message('Lift base · Stop here or ski on','',2.8)
}
function roamStation(){
  if(screen!=='ride'||!roamSlope?.atBase||roamTrip||dialogs.length)return
  const v=roam.view()
  overlay(ui.roamBase(course,rider,v,v.over?[]:liftsAt(course).filter(kind=>kind!=='gondola')))
  roamFocus(v.over?'[data-do="close"]':'.primary')
}
// The same ride as liftRide, on whichever lift was chosen, ending at the trail board.
function roamLift(kind){
  if(kind==='gondola'||!pop.querySelector('.roam-base')||!liftsAt(course).includes(kind)||!roam.lift(kind))return
  stopRun()
  const ride=pass.scan(course.m.id,kind,course.drop)
  liftNext='roam-top'
  closeAll()
  setScreen('lift')
  world.liftKind=kind
  world.view('lift')
  view.innerHTML=(ride.ok?ui.gate(course,kind,ride):ui.button('lift-skip','jump','Skip to top','glass lift-skip'))+ui.phoneKey
  startBoarding(world,view,{kind,assist:prefs.boardhelp,seed:course.seed+(ride.total||0),pass,sound})
  sound.tone(ride.upgraded?1175:880)
}
// At this piste's real gondola entrance, park up and take the same cabin
// that is already moving on the rope. This never uses the legacy stage at
// the race finish, and keeps the same loaded course and its snow tracks.
function roamBoardGondola(){
  const {lift}=openLift()||{}
  if(!ready()||roamTrip||!roamStations||phone.open||roam.view().over||boardingAt()!=='ready')return
  sideStop()
  roamTrip=lift?world.lift.trip(lift,rider):createRoamGondola(course,roamStations,rider,world.time)
  if(!onSkis()){
    roamTrip.walker=stationWalker(world.rider)
    roamWalkView('lower')
  }
  roamSummit=false
  runControls.clear()
  updateWalkPrompt()
  message(onSkis()?'Glide in to the line':'Glide in, unclip and walk up to board','',2.1)
}
// The open mountain's own lifts (open-lifts.js): the one whose boarding place the rider is at. Chairs and tows are taken with the skis on.
// The solo gate and private shared queue use separate consent and travel flows.
const openLift=()=>course.open&&!roamTrip&&!session?world.lift.near(rider):null
const boardingAt=(at=openLift())=>roamTrip?'':course.open?at?at.ready?'ready':'brake':'':gondolaApproach(course,rider,roamStations.lower)
const onSkis=()=>!!roamTrip?.lift&&roamTrip.kind!=='gondola'
// From one way of looking to the next without a cut, and round the rider rather than through them.
function easeRoamCamera(){
  if(prefs.calm)return
  const {camera:c,rider:{root,head},present}=world,p=c.position.clone(),q=c.quaternion.clone(),{fov}=c
  const at=p.clone(),up=p.clone().set(0,1,0),spin=q.clone(),{atan2,hypot,sin,cos,abs,min,PI}=Math
  let time=0,turn=null
  roamTrip.drawWalk=function(dt,...rest){
    // A boarding view is set up once, not for every picture: it gets its own place back after each.
    const own=[c.position.clone(),c.quaternion.clone(),c.fov]
    at.copy(own[0]).sub(root.position)
    if(turn==null){
      p.sub(root.position)
      // Out of the rider's eyes, or into them, there is no way round. Else by the right side: a lift's masts stand on the left.
      const to=atan2(at.x,at.z),a=min(hypot(p.x,p.z),hypot(at.x,at.z))<1?0:atan2(p.x,p.z)-to
      turn=atan2(sin(a),cos(a))
      if(abs(turn)>PI/2&&sin(to+turn/2)<0)turn-=2*PI*Math.sign(turn)
    }
    const u=clamp((time+=dt)/(1.05+.35*abs(turn))),k=u*u*(3-2*u),back=turn*(1-k)
    c.quaternion.premultiply(spin.setFromAxisAngle(up,back)).slerp(spin.setFromAxisAngle(up,back-turn).multiply(q),1-k)
    at.applyAxisAngle(up,back)
    c.position.copy(p).applyAxisAngle(up,back-turn).lerp(at,k).add(root.position)
    c.fov+=(fov-c.fov)*(1-k)
    if(c.position.distanceTo(head.getWorldPosition(at))<.7)this.rider.firstPerson(true)
    present.call(this,dt,...rest)
    c.position.copy(own[0]);c.quaternion.copy(own[1]);c.fov=own[2]
  }
}
function roamWalkView(side){
  roamWalkAngle=walkupAngle(roamWalkAngle,course.seed)
  const calm=prefs.calm||window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
  const shot=gondolaWalkShot(world.camera,course,roamStations,side,roamWalkAngle,
    {reducedMotion:calm,stairs:roamStations[side].stairs}),present=world.present
  roamTrip.drawWalk=function(dt,freeze,r,ride){
    const trip=roamTrip
    const eyes=this.cameraMode==='eyes'
    shot(this.camera,dt,r,trip.release,eyes)
    trip.walker.pose(trip.framePose,trip.pose)
    if(side==='upper'&&trip.pose==='glide'&&eyes&&trip.release<.7)this.rider.firstPerson(false)
    if(!trip.framePose?.feet)return present.call(this,dt,freeze,r,ride)
    // Boots don't lay ski tracks. Preserve preceding stretches already drawn.
    const contact=r.contact;r.contact=false
    try{return present.call(this,dt,freeze,r,ride)}finally{r.contact=contact}
  }
}
function updateWalkPrompt(){
  if(runUI?.walk)runUI.walk.hidden=!(roamTrip?.canSkip&&roamTrip.cutClock==null&&screen==='ride')
}
function skipRoamWalk(){
  if(!ready()||!roamTrip?.canSkip||roamTrip.cutClock!=null)return
  roamTrip.cutClock=0
  runUI.walk.hidden=true
  runControls.clear()
  redraw()
}
function stepRoamCut(dt,t){
  const trip=roamTrip
  if(trip.cutClock==null)return
  const before=trip.cutClock,now=trip.cutClock+=dt
  const cut=runUI.walkCut
  cut.hidden=false
  const switchPlace=before<.20&&now>=.20
  cut.style.opacity=String(switchPlace?1:clamp(Math.min(now/.13,(.42-now)/.13)))
  if(switchPlace)trip.skip(t)
  if(now>=.42){cut.hidden=true;trip.cutClock=null}
}
function cameraBlend(seconds){
  const c=world.camera,p=c.position.clone(),q=c.quaternion.clone(),fov=c.fov
  let time=0
  return (camera,dt)=>{
    time+=dt
    const u=clamp(time/seconds),k=u*u*(3-2*u)
    camera.position.lerp(p,1-k);camera.quaternion.slerp(q,1-k);camera.fov+=(fov-camera.fov)*(1-k)
  }
}
function roamEnterCabin(t){
  const {lift,kind='gondola'}=roamTrip
  if(!lift){roam.lift('gondola');pass.scan(course.m.id,'gondola',course.drop)}
  else view.querySelector('.run-card')?.remove() // it would play again when the ride's own screen comes back
  roamTrip.rideAt(t)
  if(onSkis())easeRoamCamera()
  else{
    roamTrip.aboard=true
    roamTrip.blendCamera=cameraBlend(1.05)
    world.roamGondola=roamTrip
  }
  phone.close()
  runControls.clear()
  runUI.surface.hidden=true
  view.insertAdjacentHTML('beforeend',ui.roamCabin(lift))
  setScreen('lift')
  updateWalkPrompt()
  world.liftKind=kind
  world.view('lift')
  liftNext='lift-off'
  if(onSkis())startBoarding(world,view.querySelector('.roam-cabin'),{kind,assist:prefs.boardhelp,seed:course.seed+Math.floor(t),sound})
}
function roamExitCabin(){
  roamTrip.aboard=false
  roamTrip.startExit()
  // After a skip there is no view to come from.
  if(!onSkis())roamWalkView('upper')
  else if(world.liftDone)easeRoamCamera()
  world.roamGondola=null
  view.querySelector('.roam-cabin')?.remove()
  runUI.surface.hidden=false
  phone.close()
  setScreen('ride')
  world.view('ride')
  updateWalkPrompt()
  if(!onSkis())message('Summit station · Walk down, click in','',2.4)
}
function glideRoamRider(p,dt){
  Object.assign(rider,{x:p.x,d:p.d,y:p.y,ground:p.y,yaw:p.yaw,speed:p.speed,time:rider.time+dt,
    turn:0,edge:0,jump:0,air:0,vy:0,bank:0,sink:0,contact:true,pitch:-.04})
  course.follow?.(rider)
}
function updateRoamGates(){
  if(!roamStations)return
  const at=openLift(),approach=boardingAt(at),name=at?.lift.name||'gondola'
  const summit=roamSummit&&!roamTrip&&summitNear(rider,roamStations.upper)
  const {gondola,trail,shown}=runUI
  if(shown.approach!==approach){
    shown.approach=approach
    gondola.hidden=!approach||roam.view().over
    const board=gondola.querySelector('button')
    board.disabled=approach!=='ready'
    board.lastElementChild.textContent=approach==='ready'?'Board '+name+' (E)':'Brake to board '+name
  }
  if(trail.hidden===summit)trail.hidden=!summit
}
// Read the summit board over the existing skis. Opening and dismissing it
// leave the course, the rider, the track marks and the current position alone.
function showRoamSummit(){
  if(!ready()||!roamSummit||roamTrip||!roamStations||phone.open||!summitNear(rider,roamStations.upper))return
  const n=course.mountain,day=parseDay(course.dayKey)
  const list=mountains[n].all.map((_,r)=>r===course.route?course:makeCourse(n,r,project.get(n,r),'free',day,soloLine))
  overlay(ui.roamSummitBoard(course,list))
  roamFocus('[aria-current="true"]')
}
function selectRoamSummit(token){
  if(screen!=='ride'||dialogs.length!==1||!pop.querySelector('.summit-trails'))return
  const choice=summitTrailChoice(course,token)
  if(!choice)return
  if(choice.keep){close();return}
  toast('Heading to '+mountains[choice.n].all[choice.r][0]+' trailhead')
  // These are separate pistes. Use the normal mountain load and spawn at
  // the chosen trailhead, never move the rider between unrelated terrain.
  roamRun(choice.r)
}
// The trail board at the top station. Another mountain can be browsed
// from it; nothing loads until a run is picked.
function roamTop(n=roam.view().n){
  roamPeak=n
  const day=parseDay(roam.dayAt(n)),focus=document.activeElement?.dataset?.do,turning=!!pop.querySelector('.roam-board')
  closeAll()
  setScreen('finish')
  view.innerHTML=''
  overlay(ui.roamBoard(roam.view(),mountains[n].all.map((_,r)=>makeCourse(n,r,project.get(n,r),'free',day,soloLine))))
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
function roamAction(key,a,b){
  if(key==='roam'||key==='roam-again'){
    if(session||roam.on)return true
    if(roam.open()){working=false;roamBegin(key==='roam-again')}
    else toast(ui.roamLine,3200)
    return true
  }
  if(!roam.on&&!(course?.open&&['roam-gondola','roam-walk-skip'].includes(key)))return key.startsWith('roam-')
  // A roam left behind by anything else that went back to the mountain.
  if(screen==='menu'){roamLeave();menu();return true}
  switch(key){
    case 'lift-skip':if(roamTrip)return true;return false
    case 'roam-station':roamStation();return true
    case 'side-yes':case 'side-no':sideAnswer(key==='side-yes');return true
    case 'roam-gondola':roamBoardGondola();return true
    case 'roam-walk-skip':skipRoamWalk();return true
    case 'roam-trails':showRoamSummit();return true
    case 'roam-summit-run':if(b===undefined)selectRoamSummit(a);return true
    case 'roam-lift':roamLift(a);return true
    case 'roam-top':if(screen==='lift')roamTop();return true
    case 'roam-peak':if(screen==='finish'&&pop.querySelector('.roam-board'))roamTop((roamPeak+mountains.length+(+a||0))%mountains.length);return true
    case 'roam-run':if(screen==='finish'&&mountains[roamPeak].all[+a]&&pop.querySelector('.roam-board')){roam.go(roamPeak);roamRun(+a)}return true
    case 'roam-end':case 'quit':case 'back':roamDone();return true
    case 'start':case 'restart':if(screen==='ride')start();return true
    case 'close':if(screen==='finish'&&dialogs.length<2){roamDone();return true}return false
  }
  // Anything else that is not part of riding ends the roam and carries on.
  if(!roamStay.includes(key))roamLeave()
  return false
}
const cameras={follow:'Chase',wide:'Wide',eyes:'First person'}
let world,relief,course,rider,vr,desktopFrame=0,freeze=false
let last=performance.now(),accumulator=0,screen='menu',busy=true,sceneLoad=0,dirty=true,countdown=0,noticeTime
let resizePending=false,studioPhoto=null
let queuedTiltCenter=false
let runControls,runAbort,runUI,mapChoice=[],dialogs=[],alertUntil=0,focusBefore=null
// This belongs to the local visit, not the game clock, the picker or a
// course's saved day. A lift or a different trail on this mountain shares it.
let localDay=null
function paintLocalDay(delta){
  const lift=!!roam.on
  const locked=!!(session||seat||work||working||chapter||job||duty||sideJobs.job||world.cut)
  if(!livingLightAllowed({mode:course?.mode,screen,roam:lift,locked})){
    world.sky.livingLight(null)
    return
  }
  // Legacy roam still advances the forecast and snow for each completed
  // lap. The visual day stays continuous across that change and across lifts.
  const key=lift?'roam':course.m.id+'/'+course.dayKey
  if(localDay?.key!==key)localDay={key,seconds:0,fromHour:lift?0:undefined}
  if(!freeze&&!dialogs.length&&!phone.open&&(screen==='lift'||!rider?.ended))localDay.seconds+=delta
  world.sky.livingLight(localDay.seconds,world.calm||!!motionQuery?.matches,world.rung<2,localDay.fromHour)
}
const motionQuery=window.matchMedia?.('(prefers-reduced-motion: reduce)')
const ready=()=>screen==='ride'&&!dialogs.length&&!busy&&!rider?.ended
const look=()=>sideJobs.dress(player.looks[+player.board],player.board)
const resetClock=()=>{last=performance.now();accumulator=0}
// The ride's short label stands clear of the corner box and of a message on the screen.
function placeNotify(){
  const label=$('#notify');if(!label)return
  label.style.top=''
  for(const other of [$('.timing'),notice.classList.contains('visible')&&notice]){
    const at=label.getBoundingClientRect(),box=other&&other.getBoundingClientRect()
    // A message is still sliding down 12 px when it is measured.
    if(box&&at.left<box.right+6&&at.right>box.left&&at.top<box.bottom+12&&at.bottom>box.top)label.style.top=box.bottom+(other===notice?20:8)+'px'
  }
}
function toast(text,ms=2200){
  clearTimeout(noticeTime)
  notice.textContent=text;notice.classList.add('visible')
  delete notice.dataset.greeting
  placeNotify()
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
function tiltOff(why){if(!prefs.tilt)return;queuedTiltCenter=false;prefs.tilt=false;saveAccessChoice('tilt',false);syncSettings();refreshChoices();const status=pop.querySelector('.d6-status');if(status)status.textContent=why;toast(why,4200)}
// Automatic graphics moved a rung: apply it and remember it for next time.
function keepRung(){
  prefs.rung=governor.keep
  syncSettings()
  save()
}
function syncSettings(){
  applyAccess(document.documentElement,prefs)
  if(dialogs.at(-1)==='access'){
    const t=pop.querySelector('[data-access-key="tilt"]'),b=pop.querySelector('[data-do="access-recenter"]');if(t)t.value=prefs.tilt?'on':'off';if(b)b.disabled=!prefs.tilt
  }
  world.cameraMode=prefs.camera
  world.snowFX=prefs.snow
  world.calm=prefs.calm
  // A voice turned down to nothing counts as none, so its line is shown.
  sound.voices=prefs.voices&&prefs.voiceVolume>0&&prefs.volume>0
  sound.voiceVolume=prefs.voiceVolume
  if(world.rung!==governor.rung)world.setRung(governor.rung)
  // No frosted blur over a moving picture on a touch screen or a stepped-down one (style.css).
  document.documentElement.classList.toggle('plain',governor.rung>=2||touchy())
  if(runUI)runUI.surface.classList.toggle('no-keys',!prefs.controls)
  redraw()
}
// A run pasted as a code (share-code.js), until one is picked on the map. It is
// never saved over the rider's own sliders, and no story, atlas or room rides it.
let pasted=null
function currentlySelected(){
  const {n,r,mode}=player
  if(pasted&&(away||pasted.n!==n||pasted.r!==r))pasted=null
  // Stories, their jobs and pasted codes keep the piste they were written for.
  const c=makeCourse(n,r,pasted?.tuning??project.get(n,r),mode,parseDay(player.day),pasted||atlas||away&&!roam.on?undefined:soloLine)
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
  const {v,assist,earlier,trick,plain}=shown(c,mode)
  return v?(mode==='park'?ui.num(v)+' pts':elapsedText(v))+(assist?' · with assist':'')+(trick?' · with trick assist':'')+(plain?' · no side lines':earlier?' · earlier line':''):''
}
function setScreen(name){
  if(replay.active)replay.end()
  screen=name
  document.body.dataset.screen=name
  phone.screen(name)
  redraw()
}
function stopRun(){
  if(activeGhost){world.setGhost(null,activeGhost.spec.board,player.looks[+activeGhost.spec.board]);pace=null}
  activeGhost=ghostRules=captureSpec=null
  calendarRun=calendarAttempt=null
  trialSigns?.dispose();trialSigns=trialRefresh=trails=null
  missionView?.dispose();slopeView?.dispose();zipView?.dispose();wingView?.dispose();missionView=slopeView=zipView=wingView=null
  if(previousLine){previousLine=null;world.setGhost(null,player.board,look())}
  tour.cancel();chapter=null
  career.cancel();job=null
  work=null
  runControls?.clear()
  runAbort?.abort()
  runControls=runUI=runAbort=null
  roamTrip?.walker?.rest()
  sideStop()
  roamSlope=roamStations=roamTrip=null
  roamSummit=false
  if(world)world.roamGondola=null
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
const homeInfo=()=>({slide:slideAt(),open:localFree||freeSkiOpen(),online:!!window.ALPINE_WORKSPACE,room:read('room','')||read('resort',''),book:career.book.id,saga:books.saga.view(),vento:books.vento.view(),tour:tour.view(),pass:pass.view(),finds:Object.fromEntries(openMountains.map(({id})=>[id,finds[id].text().split(':')[0]])),missions:Object.fromEntries(openMountains.map(({id})=>[id,[missions[id].text(),slopes[id].text(),zips[id].text(),wings[id].text()].filter(Boolean).join(' · ')]))})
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
let pace=null,previousLine=null
// A friend's line is a private exhibition, not a new mode in the save.
let activeGhost=null,ghostRules=null,captureSpec=null,returnPiste=null
function matchingPiste(g){
  const s=g.spec,c=makeCourse(s.mountain,s.route,s.tuning,s.mode,parseDay(s.day))
  return sameGhostSpec(makeGhostSpec(c,{board:s.board,prefs:s},s.tech),s)?c:null
}
const ghostCabin=createGhostCabin({available:g=>!!matchingPiste(g),race:rideFriendGhost})
function rideFriendGhost(g){
  if(busy||seat||session||roam.on||!['menu','finish'].includes(screen))return
  const c=matchingPiste(g)
  if(!c){toast('The ghost needs a different version of this piste.');return}
  leaveCareer();sound.unlock()
  void menu(true,'top',{g,c})
}
function showLastLine(){
  if(!previousLine)return
  const trace=prefs.lastLine?loadLastLine(previousLine.key):null
  previousLine.mark=lineLandmark(course)
  previousLine.at=trace&&previousLine.mark?lineCrossing(trace,previousLine.mark.d):null
  world.setGhost(trace,player.board,look())
}
function save(){if(seat||session?.transport)return;savePlayer(session?{...player,...soloSelection}:away?{...player,n:away[0],r:away[1],mode:away[2],day:away[3]}:player)}
// The loading card names each stage of building a mountain (governor.js).
const loadStages=(open=false)=>loadPacer({paint:nextPaint,...(open&&{pause:yieldLoadTask,budget:8}),stage:label=>{
  const text=loading.querySelector('p');if(text.textContent!==label)text.textContent=label
  loading.classList.remove('faded')
}})
function loaded(){
  loading.classList.add('faded')
  loading.querySelector('p').textContent='Preparing the mountain…'
}
async function menu(refresh=false,depart=null,exhibit=null){
  friendPlay.close()
  if(session)refresh=true
  leaveRoom()
  stopRun()
  duty=''
  closeAll()
  relief.dispose()
  // The paper guide owns all seven course models and a large cached SVG.
  // The next map always builds a fresh guide; riding needs neither reference.
  panorama=null;relief.courses=relief.free=null
  if(exhibit&&!returnPiste&&course){
    const {seed,mode,dayKey,tuning,pack}=course;returnPiste={seed,mode,dayKey,tuning,pack}
  }
  const prior=!exhibit?returnPiste:null
  if(prior){refresh=true;returnPiste=null}
  const next=exhibit?.c??currentlySelected()
  const different=!course||course.seed!==next.seed||course.line!==next.line||course.mode!==next.mode||course.dayKey!==next.dayKey||JSON.stringify(next.tuning)!==JSON.stringify(course.tuning)
  const changed=different||refresh||busy,paint=loadStages(),ticket=++sceneLoad
  if(changed){
    busy=true
    try{
      await paint('Preparing '+next.m.name+'…',true)
      if(ticket!==sceneLoad)return
      if(!await world.load(next,exhibit?exhibit.g.spec.board:player.board,exhibit?player.looks[+exhibit.g.spec.board]:look(),paint)||ticket!==sceneLoad)return
      course=next
      // Solo riders leave their mark on the snow from one descent to the next.
      course.pack=prior?.pack&&prior.seed===next.seed&&prior.mode===next.mode&&prior.dayKey===next.dayKey&&JSON.stringify(prior.tuning)===JSON.stringify(next.tuning)?prior.pack:makePack()
    }catch(e){
      if(ticket!==sceneLoad)return
      fail('The mountain could not load. Check the game files or reload the page.',e)
      return
    }
  }
  rider=null
  busy=false
  if(depart){
    // A direct map departure never shows home. Don't construct its three slides,
    // read the player's bests or mount focus/scroll handlers just to throw them away.
    if(depart==='lift')liftRide()
    else{
      if(depart==='first-lesson')working=true
      start(false,exhibit?.g??null)
      if(changed&&rider){
        busy=true
        try{
          await paint('Setting the start view…',true)
          if(ticket!==sceneLoad)return
          // The first real view uploads this course's buffers and shader variants.
          // Pay that once behind the loading card, with no simulation tick.
          world.frame(0,rider,true)
          await settleDraw(world.renderer.getContext(),nextPaint)
          if(ticket!==sceneLoad)return
          busy=false
        }catch(e){
          if(ticket!==sceneLoad)return
          fail('The start view could not load. Reload the game to try again.',e)
          return
        }
      }
    }
  }else{
    world.view('menu')
    drawMenu()
    syncSettings()
  }
  loaded()
  resetClock()
}
async function playPasted(run){
  leaveCareer()
  pasted=run
  player.n=run.n;player.r=run.r
  save()
  await menu()
  if(busy)return
  start()
  toast(`Pasted run: ${course.m.name} · ${course.name}. It stays until you pick a run on the map.`,5200)
}
let panorama,paperPose=newPaperPose()
async function mapDeparture(where,r){
  if(screen!=='map'||busy||session||seat||!['top','lift'].includes(where)||!panorama?.routes.some(p=>p.id===r))return
  pasted=null;mapChoice[1]=r;[player.n,player.r,player.mode]=mapChoice
  sound.unlock();save();outcome=null
  await menu(false,where)
}
function mapView(fresh=true){
  if(fresh){
    stopRun()
    closeAll()
    mapChoice=[player.n,player.r,player.mode]
    panorama=null
  }
  if(!mountains[mapChoice[0]]?.all[mapChoice[1]])mapChoice[1]=0
  const [n,r,m]=mapChoice
  if(!panorama||panorama.n!==n){
    relief.n=n;relief.free=null;relief.courses=mountains[n].all.map((_,id)=>makeCourse(n,id,project.get(n,id)))
    panorama=makePanorama(relief.courses);paperPose=newPaperPose()
  }
  setScreen('map')
  const scroll=$('.mountains')?.scrollLeft||0,down=$('.course-list')?.scrollTop||0,focus=!fresh&&view.contains(document.activeElement)?document.activeElement?.dataset?.do:null
  view.innerHTML=ui.maps(relief,r,m,best,medalOf)
  if(focus)view.querySelectorAll('[data-do]').forEach(b=>{if(b.dataset.do===focus&&!b.hasAttribute('data-pin'))b.focus({preventScroll:true})})
  // Twelve pistes are longer than the list: keep its place, and the chosen one in sight.
  $('.course-list').scrollTop=down
  view.querySelector('.course[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})
  const zone=$('#relief')
  mountPanorama(zone,panorama,r,m,best,paperPose,id=>{mapChoice[1]=id;mapView(false)},mapDeparture)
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
  view.innerHTML=ui.editor(player.board,look(),world.faceView,sideJobs)
  $('.palettes').scrollTop=offset
  shareWith(view,{make:()=>outfitCode(player.board,look()),use:code=>{
    const fit=readOutfit(code)
    player.board=fit.board;player.looks[+fit.board]=fit.look;sideJobs.takeOff(fit.board)
    save();world.setRider(player.board,look());gear(false)
    toast('Outfit on. '+(fit.board?'It is for the snowboard.':'It is for skis.'))
  }})
  draggable($('#turn'),dx=>{world.angle+=dx*.016;redraw()})
  redraw()
}
function overlay(key,push=true){
  // A greeting on the front page is not worth a covered heading.
  if('greeting' in notice.dataset)notice.classList.remove('visible')
  if(push){
    if(!dialogs.length)focusBefore=document.activeElement
    dialogs.push(key)
  }
  freeze=true
  phone.close();phone.hold()
  runControls?.clear()
  sound.update(null,false)
  view.inert=true
  if(key==='studio')project.open(pop,course,()=>{pasted=null;menu()},toast,playPasted)
  else pop.innerHTML=key==='career'?ui.career(career.view()):key==='pause'?ui.paused(course,job?brief.goal:course.open?finds[course.map.id].text():'',trailLesson&&brief?.id==='box'?brief.brief:null):key==='options'?ui.settings(prefs,stageName(false,technique.level(false))+' on skis, '+stageName(true,technique.level(true)).toLowerCase()+' on a board',rungs[governor.rung].name):key==='vr-comfort'?ui.vrSettings(readVRComfort()):key==='access'?ui.accessSettings(prefs):key==='help'?ui.help():key==='credits'?ui.credits():key
  if(key==='vr-comfort'){
    const msg=pop.querySelector('[data-vr-support]')
    immersiveSupported().then(available=>{if(msg?.isConnected)msg.textContent=available?'Headset mode available. Return to the solo main menu and choose Enter VR.':'Immersive VR is unavailable on this browser or device. You can configure it here and keep playing on screen.'})
  }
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
    }else if(session.transport){
      const quit=pop.querySelector('[data-do="quit"]')
      quit.querySelector('span').textContent='Leave friend room'
      pop.querySelector('.sub').textContent=course.open?'Ski any line. Find friends on the phone map or catch up in one press.':course.mode==='free'?'Free ride together. Catch up if a friend is at least 35 m ahead.':'The race clock keeps running. Resume or leave the room.'
      if(course.mode==='free')quit.insertAdjacentHTML('beforebegin',catchupButtons(session.room,rider.d))
      if(session.room.host&&course.open)quit.insertAdjacentHTML('beforebegin',ui.button('room-next-piste','peak','Choose next run','glass'))
      if(session.room.host)quit.insertAdjacentHTML('beforebegin',ui.button('friend-manual-host','','Invite by text','glass'))
    }else pop.querySelector('.sub').textContent='The race clock keeps running. Resume or leave the room.'
  }
  // Keep the original results/debrief in place while the film is showing. The open mountain has no results: there it is on the pause screen.
  if(screen==='finish'||pop.querySelector('.roam-base')||key==='pause'&&course?.open&&screen==='ride'&&!roamTrip){
    const host=pop.querySelector('.r-main,.results .actions-list,.roam-base .actions-list,.paused .actions-list,.career')
    if(host)replay.offer(host,course)
  }
  if(key!=='studio')(firstLessonStart()||pop.querySelector('button'))?.focus({preventScroll:true})
  redraw()
}
function close(){
  const previous=dialogs.pop()
  if(previous==='studio'){
    project.close()
    menu()
    return
  }
  if(dialogs.length){overlay(dialogs.at(-1),false);if(['access','vr-comfort'].includes(previous))pop.querySelector('[data-do="'+previous+'"]')?.focus();return}
  closeAll();phone.unhold()
  if(focusBefore?.isConnected)focusBefore.focus({preventScroll:true})
}
function message(text,level='',seconds=1.3){
  if(!runUI)return
  const {notify}=runUI
  notify.textContent=text
  notify.className='live '+level
  // Where it would lie over the corner box (large text, a narrow screen), it goes under it.
  placeNotify()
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
  if(name==='call')phone.ring(value.id,value)
  if(name==='work'){message(value.text,value.level,value.seconds);if(value.voice)sound.say(...value.voice)}
  if(name==='reposition')message((course.open&&!course.piste?'':'Back on the piste · ')+'Clear of obstacles','',2)
  if(name==='tree')message('Tree!','bad',1.1)
  if(name==='log'&&!rider.crash)message('Fallen trunk','',1.1)
  if(name==='trap')message('Speed trap   '+Math.round(value*3.6)+' km/h','good',1.6)
  // A fall with a grab for balance first (crash.js) says so as the body goes down.
  if(name==='fall'&&!rider.crash&&!rider.cut||name==='down'&&rider.crash?.what!=='tree')message(rider.ice>.4?'Lost the edge on ice':'Down','bad',1.1)
  if(name==='prompt')message(value,'',2.4)
  if(name==='land'&&value>.3)runControls?.buzz(14)
  if(name==='land'&&value>.54)message(value.toFixed(2)+' s airtime','good',1.08)
  if(name==='style')trickCall(runUI?.surface,roam.on?{...value,scored:false,combo:0}:value)
  if(name==='style'&&leap&&rider){const said=leap.land(rider,value);if(said)message(said,'good',2.4)}
}
function end(){
  replay.finish(rider,work)
  if(activeGhost){
    const g=activeGhost,delta=rider.result-g.result
    const verdict=Math.abs(delta)<.005?'A dead heat!':Math.abs(delta).toFixed(2)+' s '+(delta<0?'ahead':'behind')
    stopRun();setScreen('finish');view.innerHTML='';world.cameraMode='wide'
    overlay(ui.modal('Ghost race complete',`<div data-friend-finish><p class="sub">${course.m.name} · ${course.name} · ${g.spec.board?'Snowboard':'Skis'}</p><h3 class="fg-total">${verdict}</h3><p>You: ${elapsedText(rider.result)} · Friend: ${elapsedText(g.result)}</p><p>Official times include gate penalties. This exhibition leaves your records unchanged.</p></div><div class="actions-list">${ui.button('ghost-again','restart','Race again','primary start')}${ui.button('ghost-cabin','timer','Friend ghost races','glass')}${ui.button('quit','home','Back to mountain','glass')}</div>`,'results','quit'))
    return
  }
  if(seat){
    seat.done=true
    view.innerHTML='<div style="position:absolute;inset:40% 0;text-align:center;color:white;background:#112b40cc;padding:18px">Finished · '+rider.time.toFixed(1)+' s<br>Waiting for partner</div>'
    replay.offer(view.firstElementChild,course)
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
  if(roamSlope)return // the roam ride handles the gantry without a race result
  if(previousLine&&prefs.lastLine)keepLastLine(previousLine.key,rider.trace)
  const mode=player.mode,shift=work
  const calReceipt=calendarPiste()
  const prev=record(course)
  const value=mode==='park'?rider.points:rider.result
  if(captureSpec&&rider.ended&&rider.d>=course.length&&sameGhostSpec(captureSpec,makeGhostSpec(course,player,rider.tech))){
    const g=buildFriendGhost(captureSpec,value,rider.trace)
    if(g)keepOwnGhost(g,read,write)
  }
  const pb=!shift&&value>0&&(!prev||(mode==='park'?value>prev:value<prev))
  outcome=chapter?tour.finish(chapter,{finished:true,gatePenalties:rider.index-rider.passes,landedJumps:landings}):null
  const verdict=job?career.finish(job,{finished:true,misses:rider.index-rider.passes,hits:rider.hits,falls:rider.falls,top:rider.top,trap:rider.trapSpeed,
    points:rider.points,landings,medal:medal(course,player.board,value),...shift?.result()}):null
  if(pb){
    write(recordKey(course,mode,player),value)
    if(mode!=='park'&&mode!=='free')keepGhost(recordKey(course,mode,player),rider.trace)
  }
  // In a story race the medals are times to beat: the places are read out afterwards. (The Olympic downhill gives real ones.)
  const goal={targets:targets(course,player.board),medal:medal(course,player.board,value),time:!!verdict&&career.view().item.id!=='games'}
  // Every finished run on a plain piste can make this device's top ten (boards.js).
  const placed=!shift&&value>0?addRun(boardStore,{c:course,mode,board:player.board,assist:prefs.assist,trick:prefs.trickassist,value,medal:goal.medal}):0
  // Practice counts on skis or a board, not in the cab or behind the sled.
  const learned=tally&&!['groom','rescue'].includes(shift?.kind)?technique.earn(player.board,tally.stats(rider)):null
  tally=null
  stopRun()
  setScreen('finish')
  view.innerHTML=''
  world.cameraMode='wide'
  overlay(ui.stats(course,rider,best(course),pb,goal,learned,calReceipt?calendarReceipt(calReceipt.rows,calReceipt.earned):''))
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
function liftRide(backToRoom=false){
  liftNext=backToRoom?'room-standings':outcome?'story':job||working?'career':'restart'
  if(!backToRoom&&pop.querySelector('[data-do="career"]'))liftNext='career'
  // This is a ride while waiting for a room, not another solo lift-pass stamp.
  const kind=liftFor(course),ride=backToRoom?{ok:false,total:0}:pass.scan(course.m.id,kind,course.drop)
  closeAll()
  setScreen('lift')
  world.liftKind=kind
  world.view('lift')
  view.innerHTML=(ride.ok?ui.gate(course,kind,ride):ui.button('lift-skip','jump','Skip to top','glass lift-skip'))+ui.phoneKey
  startBoarding(world,view,{kind,assist:prefs.boardhelp,seed:course.seed+(ride.total||0),pass:backToRoom?null:pass,sound})
  sound.tone(ride.upgraded?1175:880)
}
function start(inStory=false,ghost=null){
  if(!course||busy)return
  // A new run ends a call; stepping off the lift does not.
  if(screen!=='lift'||dialogs.length)phone.hangup()
  stopRun()
  activeGhost=ghost
  const rideBoard=ghost?.spec.board??player.board
  ghostRules=ghost?{...prefs,assist:ghost.spec.assist,gentle:ghost.spec.gentle,quickup:ghost.spec.quickup,learn:ghost.spec.learn}:null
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
  rider=spawn(course,rideBoard)
  if(roam.on){
    if(isNewMountain(course.mountain))sideJobs.stop()
    else sideJobs.begin(course)
    roamSlope=roamRide(course,event,sideJobs.tick);roamStations=roamGates(course)
  }
  if(course.open){
    course.follow(rider);const jobs=missions[course.map.id];jobs.begin(course)
    roamSlope=openSlope(course);missionView?.dispose();missionView=new MissionView(world,course,jobs)
    slopeView?.dispose();slopeView=course.map.id==='firnhallow'?new AvalancheView(world,course,slopes.firnhallow):null
    zipView?.dispose();zipView=course.map.id==='merrowfell'?new ZiplineView(world,course,zips.merrowfell):null
    wingView?.dispose();wingView=course.map.id==='tarnholt'?new WingView(world,course,wings.tarnholt):null;roamStations=world.lift.gates
    const field=fields.get(course.map)
    if(field){
      trails=createTrials({...field,store:boardStore,onStart:()=>{calendarAttempt=!session&&!seat?calendar.begin(fieldAreas.get(course.map.id)):null},onFinish:stampTrial})
      trialSigns=createTrialSigns(world,course,trails)
    }
  }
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
  if(age!=null)technique.atLeast(rideBoard,career.view().tech??byAge(age))
  rider.tech=session||!prefs.learn?full:job?(age!=null?career.view().tech??byAge(age):full):technique.level(rideBoard)
  if(ghost)rider.tech=ghost.spec.tech
  tally=!ghost&&prefs.learn&&!session?createTally():null
  // Where a job stops short of the finish, the bar and the counters measure to there.
  ends=brief?.until?{d:course.length*brief.until,gates:course.gates.filter(g=>g.d<course.length*brief.until).length}:null
  world.riderScale=brief?.small||1
  view.classList.remove('blackout','whiteout')
  work=startLesson(brief,course,rider,rideBoard)||startWork(resort?workFor(session.me().role):brief?.work||duty,course,rider,resort?.seed)
  world.setWork(work)
  if(!ghost&&!course.open&&!session&&!seat&&!working&&!pasted&&!chapter&&!job&&!work&&!duty){
    calendarRun=calendar.begin(calendarAreas[course.mountain])
    if(!night&&!roam.on)captureSpec=makeGhostSpec(course,player,rider.tech)
  }
  rider.quickup=work?.kind==='lesson'
  // The biggest air of the run, for the Highest Jump board. Not in a cab or behind the sled,
  // and not in a side-by-side seat (that play keeps nothing on the device).
  // A pasted run may have any size of jump, so it stays off that board.
  leap=ghost||roam.on||seat||session||pasted||course.open||['groom','rescue'].includes(work?.kind)?null:jumpRun(boardStore,{c:course,board:rideBoard})
  const saved=ghost?ghost.trace:prefs.ghost&&!session&&course.mode!=='park'&&course.mode!=='free'?read('ghost.'+recordKey(course,player.mode,player)):null
  pace=validTrace(saved)?{trace:saved,i:0,owed:penalty*Math.max(0,Math.round(((ghost?.result??record(course)??0)-(saved.length-1)/10)/penalty))}:null
  const freeKey=!ghost&&!session&&!seat&&!working&&!work&&!roam.on&&!course.open?lastLineKey(course,rideBoard):null
  previousLine=freeKey?{key:freeKey,mark:null,at:null,done:false}:null
  if(previousLine)showLastLine()
  else world.setGhost(pace?.trace,rideBoard,ghost?player.looks[+rideBoard]:look())
  replay.start(world,course,rider,work)
  const first=trailLesson&&working&&brief?.id==='box'
  countdown=first||roam.on||course.open?0:2.52
  view.innerHTML=ui.hud(course,rideBoard,prefs,roam.on?roam.view():course.open?{label:course.m.name}:null,first?steerCue(trailTouch,false):'')
  phone.chip()
  runAbort=new AbortController()
  runControls=controls($('#surface'),ready,code=>code==='GamepadStart'?(action(dialogs.at(-1)==='pause'?'resume':'pause'),true):code.startsWith('Pad')&&!dialogs.length&&phone.key(code),runAbort.signal,prefs)
  if(queuedTiltCenter){runControls.recenterTilt();queuedTiltCenter=false}
  if(session)$('#surface').insertAdjacentHTML('beforeend','<div id="race-place"></div><div id="opponents" aria-hidden="true"></div>')
  runUI={shown:{},route:$('.hud-route'),sideCall:$('#side-call'),sideStatus:$('.roam-chip small'),base:$('#roam-base-control'),gondola:$('#roam-gondola-control'),walk:$('#roam-walk-control'),walkCut:$('#roam-walk-cut'),trail:$('#roam-trail-control'),place:$('#race-place'),tags:$('#opponents'),surface:$('#surface'),bar:$('.track-progress'),clock:$('#clock'),gates:$('#counter'),notify:$('#notify'),launch:$('#launch'),speed:$('#speed'),delta:$('#delta'),snow:$('#underfoot')}
  if(first){runUI.cue=$('#first-steer');runUI.turned=false}
  if(ghost&&runUI.delta){
    const badge=document.createElement('span');badge.dataset.friendPace='';badge.textContent='Friend ghost'
    badge.title=ghostTitle(ghost);runUI.delta.before(badge);runUI.delta.setAttribute('aria-label','Estimated gap to friend ghost, in seconds')
  }
  if(trails){trialRefresh=mountTrailCard(trails,runUI.surface,course.map.name);trialSigns.update(rider,true);trialRefresh(rider)}
  mountOpenFriends(runUI.surface,session)
  if(course.open&&course.map===tarnholt&&session?.transport&&trails)trails.invite=id=>session.send('poleOffer',{id}).catch(e=>toast(e.message))
  mountGames(runUI.surface,session)
  if(session?.transport)syncGames(session,runUI.surface,sound)
  alertUntil=0
  resetClock()
  updateHUD()
  if(rider.tech<full)message(stageName(rideBoard,rider.tech),'',2.6)
  announce(runUI.notify,course)
}
// On-screen labels keep the familiar view. Friends beyond the skier draw range
// use the checked pose, not the hidden model's stale position.
const namePoint=new Vector3(),viewPoint=new Vector3()
function raceLabels(){
  if(!session||!runUI?.tags)return
  const {tags}=runUI,room=session.room,present=new Set()
  for(const p of room.players){
    if(p.slot===room.self||!p.active)continue
    const node=world.others?.get(p.slot)?.root
    if(node?.visible)namePoint.copy(node.position)
    else if(session.transport&&p.pose)namePoint.set(p.pose[1],p.pose[3],-p.pose[2])
    else continue
    const gap=Math.hypot(rider.x-namePoint.x,rider.d+namePoint.z)
    if(!node?.visible&&gap<.75)continue
    namePoint.y+=2.22
    viewPoint.copy(namePoint).applyMatrix4(world.camera.matrixWorldInverse)
    namePoint.project(world.camera)
    const inside=node?.visible&&namePoint.z>=0&&namePoint.z<1&&Math.abs(namePoint.x)<=.9&&Math.abs(namePoint.y)<=.74
    // A small name pill hugs the safe area. Even at phone width, the label
    // grows inwards from the edge; it never captures controls or pointer taps.
    const edge=!inside&&session.transport?edgeMarker(viewPoint.x,-viewPoint.y,viewPoint.z>=0,world.width,world.height):null
    if(!inside&&!edge)continue
    present.add(p.slot)
    let tag=Array.from(tags.children).find(e=>e.dataset.slot===p.slot)
    if(!tag){
      tag=document.createElement('span')
      tag.dataset.slot=p.slot
      tags.append(tag)
    }
    const sign=signalTag(room,p.slot)
    if(sign){if(tag.dataset.sign!==sign)tag.dataset.sign=sign}else if(tag.hasAttribute('data-sign'))delete tag.dataset.sign
    const txt=(edge?edge.arrow+' ':'')+p.alias+(room.resort&&p.role?' · '+roles[p.role].short:'')+' · '+Math.round(gap)+' m'
    if(tag.textContent!==txt)tag.textContent=txt
    if(edge){
      tag.dataset.edge='';tag.style.left=edge.x+'%';tag.style.top=edge.y+'%'
      tag.style.transform='translate(-'+edge.x+'%,-50%)'
    }else{
      if(tag.hasAttribute('data-edge')){delete tag.dataset.edge;tag.style.left='';tag.style.top=''}
      tag.style.transform='translate(-50%,-100%) translate('+((namePoint.x+1)*world.width*.5)+'px,'+((1-namePoint.y)*world.height*.5)+'px)'
    }
  }
  for(const tag of Array.from(tags.children))if(!present.has(tag.dataset.slot))tag.remove()
}
function updateHUD(){
  const r=rider,c=course,h=runUI
  if(h.cue&&!h.turned&&firstTurnApplied(runControls.input,r)){
    h.turned=true;h.cue.textContent=steerCue(trailTouch,true)
  }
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
  if(!roamSlope){
    const along=Math.round(clamp(r.d/(ends?.d||c.length))*500)/500
    if(h.shown.along!==along){h.shown.along=along;h.bar.style.setProperty('--progress',along)}
    const tick=r.ended?-1:Math.floor(r.time*15)
    if(h.shown.tick!==tick||countdown>0){
      h.shown.tick=tick
      const clock=elapsedText((session?Math.max(r.time,-session.remaining()):r.time)+penalty*(r.index-r.passes))
      if(h.shown.clock!==clock){h.shown.clock=clock;h.clock.textContent=clock}
    }
    const count=work?ui.workCounter(work,r):c.moguls?r.fields+' / '+c.moguls.bands.length+' fields':timed(c.mode)?r.passes+' / '+(ends?.gates??c.gates.length)+' gates':c.mode==='park'?(r.air>.1?Math.round(Math.abs(r.spin/Math.PI*180))+'°':r.points+' pts'):c.mode==='glade'&&r.hits?r.hits+' tree'+(r.hits===1?'':'s')+' hit':Math.max(0,Math.round((ends?.d||c.length)-r.d))+' m left'
    if(h.shown.count!==count){h.shown.count=count;h.gates.textContent=count}
  }
  // On the open mountain the piste changes under the rider.
  if(c.open&&h.shown.piste!==(c.piste||c.place)){
    const from=h.shown.piste
    h.shown.piste=c.piste||c.place
    h.route.innerHTML=ui.pisteName(c)
    if(from!==undefined&&c.piste&&r.time>=alertUntil)message(c.name,'',1.6)
  }
  // What is under the skis right now, when it is anything but packed snow.
  const under=!r.contact||r.crash?'':r.rock>.5?'Bare rock':r.ice>.5?'Ice':r.wet>.5?'Slush':r.sink>.07?'Deep snow':r.pile>.4?'Pushed-up snow':r.soft>.55?'Soft snow':r.crust>.5?'Wind crust':r.packed>.55&&c.m.snow>22?'Your track':''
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
  const sign=roamSlope||h.cue?'':countdown>0&&session?String(Math.ceil(countdown)):countdown>0?(countdown>1.68?'3':countdown>.84?'2':'1'):r.time<.48?'GO':''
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
  if(studioPhoto||runPhotos.open||calendarPanel.open||ghostCabin.open)return
  if(vr?.engaged)return
  const [key,a,b]=str.split(':')
  if(key==='watch-replay'||key==='ski-film'){if(!busy&&replay.begin(world,course,()=>{resetClock();redraw()},seat?.i||0,rider,key==='ski-film'))sound.update(null,false);return}
  if(replay.active)return
  if(key==='mountain-calendar'){
    if(!busy&&!session&&!seat&&['menu','finish'].includes(screen))calendarPanel.show(course.open?course.map.id:course.m.id,!localFree&&!freeSkiOpen())
    return
  }
  if(key==='ghost-cabin'){if(!busy&&!seat&&!session&&!roam.on&&['menu','finish'].includes(screen))ghostCabin.show();return}
  if(key==='ghost-again'){const g=loadImportedGhost(read);if(g)rideFriendGhost(g);else ghostCabin.show();return}
  if(key==='album'){runPhotos.show();return}
  if(key.startsWith('together-')&&sharedLift.action(session,key,a))return
  if(key.startsWith('friend-')&&!window.ALPINE_WORKSPACE&&!seat){friendPlay.action(key);return}
  if(screen==='ride'&&trails&&!busy){
    if(key==='trial-leave'){trails.leave();trialRefresh(rider);return}
    if(key==='trial-invite'){if(trails.mode==='armed')trails.invite?.(trails.site.id);return}
    if(key==='trial-map'){overlay(ui.modal(course.map.name+' field map',trialGuide(trails,rider,undefined,course,missions[course.map.id]),'trial-map-modal','close','light'));return}
  }
  if(gameAction(key,a,session,view,toast))return
  if(key==='pair'){
    if(isNewMountain(player.n)){toast('This mountain is for solo skiing. Pick an earlier mountain for Side by side.');return}
    if(!$('#pair'))openPair(player)
    return
  }
  if(seat&&['quit','back'].includes(key)){seat.exit();return}
  if(!seat&&key==='export-game'){
    try{save();exportGame()}catch{toast('Browser storage is unavailable.')}
    return
  }
  if(!seat&&key==='import-game'){importGame(toast);return}
  if(key==='snapshot'){takePhoto();return}
  if(key==='reload'){location.reload();return}
  if(busy)return
  if(key==='piste-find'){
    const summit=a==='summit',travel=a==='travel',boards=a==='boards'
    const [n,r]=boards?(b||'').split(',').map(Number):summit?[course.mountain,course.route]:travel?[roamPeak,0]:mapChoice
    if(summit?!pop.querySelector('.summit-trails'):travel?!pop.querySelector('.roam-board'):boards?!pop.querySelector('.boards'):screen!=='map')return
    openDirectory(mountains,{n,r,local:summit,measure:(p,s)=>((screen==='map'&&relief.n===p&&relief.courses?.[s])||makeCourse(p,s,project.get(p,s))).distance,choose:(p,s)=>{
      if(summit){selectRoamSummit(p+','+s);return}
      if(travel){roam.go(p);roamRun(s);return}
      if(boards){action('bd:goto:'+p+','+s);return}
      mapChoice[0]=p;mapChoice[1]=s;mapView(false)
      view.querySelector('.course[data-do="route:'+s+'"]')?.focus()
    }})
    return
  }
  if(roamAction(key,a,b))return
  switch(key){
    case 'rooms':if(window.ALPINE_WORKSPACE)onlineForm(read('room','')||read('resort',''));break
    case 'host-resort':connectRoom(true,true);break
    case 'lodge':
      if(session?.room.resort&&['shift','works','mates'].includes(a)){
        session.tab=a;refreshLodge(pop,session.room,a)
      }
      break
    case 'role':if(session?.room?.resort&&session.me().role!==a)teamSend('role',{role:a});break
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
    case 'new-winter':startOver();office();break
    case 'restart-career':if(a==='yes'){startOver();office()}else office(true);break
    case 'book':if(!session&&books[a]){career.cancel();leaveCareer();career=books[a];office()}break
    case 'chapter':chapterRun(+a);break
    case 'pole-summit':if(session?.transport&&course.open&&pop.querySelector('.roam-base')){relocateOpen(startOffset(session.room),0);updateHUD()}break
    case 'pole-join':case 'pole-cancel':{
      const p=session?.room?.pole
      if(session?.transport&&course.map===tarnholt&&p)session.send(key==='pole-join'?'poleAccept':'poleCancel',{key:p.key}).catch(e=>toast(e.message))
      break
    }
    case 'room-next-piste':chooseNext(session,toast);break
    case 'room-catch-up':{
      const s=session
      if(!s?.transport||screen!=='ride'||course.mode!=='free'||!catchups(s.room,rider.d).some(p=>p.slot===a))break
      const round=s.room.round
      s.send('regroup',{slot:a}).then(reply=>{
        if(!reply||session!==s||reply.round!==round||s.room.round!==round||screen!=='ride'||course.mode!=='free'||reply.regroup!==a)return
        const friend=catchups(reply,rider.d).find(p=>p.slot===a)
        if(!friend){toast('Your friend is no longer there.');return}
        const pos=catchupPoint(course,friend.pose)
        if(course.open){if(relocateOpen(pos.x,pos.d))toast('Back on the snow beside '+friend.alias);return}
        const time=rider.time,next=spawn(course,player.board)
        rider=Object.assign(next,{...pos,ground:pos.y,time,tech:full})
        accumulator=0;world.fx?.tracks?.lift();closeAll();toast('Back on the snow beside '+friend.alias)
      }).catch(e=>toast(e.message));break
    }
    case 'room-lift':
      if(screen==='finish'&&session?.me()?.result&&!session.room.resort){
        world.clearGuests()
        liftRide(true)
      }
      break
    case 'room-standings':
      if(screen==='lift'&&session?.room?.starts&&!session.room.resort){
        closeAll();world.view('menu');setScreen('finish');view.replaceChildren();displayLobby(session.room)
      }
      break
    case 'lift':if(!session)liftRide();break
    case 'pass':overlay(ui.pass(pass.view(),sideJobs));break
    case 'open':openRun(openMountains.find(m=>m.id===a)||openMountains[0]);break
    case 'forecast':if(!session)overlay(ui.forecast(course,parseDay(player.day)));break
    case 'hour':case 'sky':case 'day-reset':{
      if(session)break
      const now=parseDay(player.day)||{hour:1,sky:0}
      if(key!=='day-reset')now[key]=clamp(+a|0,0,(key==='hour'?hours:forecastSkies).length-1)
      player.day=key==='day-reset'?'':dayKey(now)
      save()
      menu().then(()=>{if(!busy)overlay(ui.forecast(course,parseDay(player.day)))})
      break
    }
    case 'lift-skip':if(screen==='lift')action(liftNext);break
    // A lift of the open mountain has come to its top, or is to be there now: a cabin still has to come in and open.
    case 'lift-off':if(roamTrip?.lift)roamTrip.aboard?roamTrip.arrive():roamExitCabin();break
    case 'start':case 'restart':if(!session)start(!!chapter,activeGhost);break
    case 'pause':pause();break
    case 'phone':if(screen==='ride'||screen==='lift')phone.act(a,b);break
    case 'resume':if(dialogs.at(-1)==='pause')close();break
    case 'camera':camera();break
    case 'access-recenter':if(dialogs.at(-1)==='access'&&prefs.tilt){if(runControls)runControls.recenterTilt();else queuedTiltCenter=true;pop.querySelector('.d6-status').textContent='Hold still as you resume riding. Your next tilt reading becomes the centre.'}break
    case 'vr-defaults':if(dialogs.at(-1)==='vr-comfort'){applyVRChoices(comfortDefaults);pop.querySelector('[data-do="vr-defaults"]')?.focus()}break
    case 'vr-comfort':case 'access':case 'help':case 'credits':case 'options':case 'studio':overlay(key);break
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
    case 'extra':if(sideJobs.putOn(player.board,+a)){world.setRider(player.board,look());gear(false)}break
    case 'reset-look':
      sideJobs.takeOff(player.board)
      player.looks[+player.board]={...(player.board?defaultBoard:defaultSkier)}
      save();world.setRider(player.board,look());gear(false);break
    case 'rotate':world.angle+=+a*Math.PI*.34;redraw();break
    case 'color':sideJobs.takeOff(player.board,a);player.looks[+player.board][a]=+b;save();world.setRider(player.board,look());gear(false);break
    case 'mode':mapChoice[2]=a;mapView(false);break
    case 'mountain':mapChoice[0]=(mapChoice[0]+mountains.length+(+a))%mountains.length;mapView(false);break
    case 'route':mapChoice[1]=+a;mapView(false);break
    case 'pick':mapChoice[0]=+a;mapView(false);break
    case 'reset-map':paperPose=newPaperPose();mapView(false);break
    case 'choose':pasted=null;[player.n,player.r,player.mode]=mapChoice;save();menu();break
    case 'sound':case 'set':{
      const k=key==='sound'?'sound':a
      if(captureSpec&&['assist','gentle','quickup','learn'].includes(k))captureSpec=null
      prefs[k]=!prefs[k]
      if(k==='tilt'&&prefs.tilt)askTilt().then(r=>r===true||tiltOff(r))
      if(k==='sound'){sound.set(prefs[k]);if(prefs[k])sound.tone(575)}
      if(k==='lastLine')showLastLine()
      if(k==='subtitles'&&!prefs.voices)toast('Subtitles stay on while voices are off.')
      Object.assign(prefs,ui.voiceChoices(prefs))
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
function applyVRChoices(patch){
  const next=updateVRComfort(patch)
  for(const el of pop.querySelectorAll('[data-vr-key]')){
    const k=el.dataset.vrKey
    el.value=k==='seated'?(next.seated?'seated':'standing'):String(next[k])
    if(k==='seatedHeight')el.disabled=!next.seated
  }
  pop.querySelector('[data-vr-summary]').textContent=comfortSummary(next)
  pop.querySelector('[data-vr-status]').textContent=comfortPersistent()?'VR preferences saved on this device.':'Changed for this visit. Device storage is unavailable.'
}
document.addEventListener('change',e=>{
  if(dialogs.at(-1)==='vr-comfort'&&pop.contains(e.target)&&!e.target.disabled){
    const k=e.target.dataset.vrKey,val=comfortInput(k,e.target.value)
    if(val!==undefined)applyVRChoices({[k]:val})
    return
  }
  if(dialogs.at(-1)!=='access'||!pop.contains(e.target))return
  const key=e.target.dataset.accessKey,v=accessValue(key,e.target.value,seat);if(v===undefined)return
  prefs[key]=v
  if(key==='tilt'){if(v)askTilt().then(r=>r===true||tiltOff(r));else queuedTiltCenter=false}
  syncSettings()
  // Changing a reading or control preference must not rewrite this rider, outfit, story or room.
  saveAccessChoice(key,v)
})
function saveAccessChoice(key,v){if(!seat&&!session?.transport)write('settings',{...read('settings',{}),[key]:v})}
function hotkey(e){
  if(ghostCabin.open)return
  if(['access','vr-comfort'].includes(dialogs.at(-1))&&e.code==='Tab'){
    const fields=Array.from(pop.querySelectorAll('button:not(:disabled), select:not(:disabled), summary, [tabindex="0"]')),first=fields[0],last=fields.at(-1);
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}
    return
  }
  if(studioPhoto||calendarPanel.open)return
  if(replay.active)return
  if(e.code==='KeyV'&&!e.repeat&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)){replay.openButton();return}
  if(vr?.engaged){if(e.code==='Escape')void vr.end();return}
  if(directoryOpen())return
  if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||e.repeat||busy)return
  if(e.code==='Escape'){
    if(phone.open)phone.close()
    else if(pop.querySelector('.boards,.name-dialog'))action('close')
    else if(screen==='finish'||(session&&screen==='menu')||pop.querySelector('.atlas'))action('quit')
    else if(dialogs.length)action('close')
    else if(screen==='ride')action('pause')
    else if(screen!=='menu')action('back')
    e.preventDefault()
    return
  }
  if(/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)||e.target.isContentEditable)return
  if(e.code==='KeyE'&&screen==='ride'&&course.open&&session?.transport&&!phone.open){
    const surface=dialogs.length?pop.querySelector('.roam-base'):view
    const gate=surface?.querySelector('.friend-lift-panel button[data-do^="together-board:"]')
    if(gate){e.preventDefault();action(gate.dataset.do)}
    return
  }
  if(dialogs.length)return
  if(screen==='ride'&&e.code==='KeyX'&&trails?.site&&!phone.open){e.preventDefault();action('trial-leave');return}
  if(screen==='menu'&&homeKey(e))return
  if((!session||session.transport)&&(screen==='ride'||screen==='lift')&&e.code==='KeyG'){
    if(phone.app==='map'&&phone.open)phone.close()
    else if(!phone.call)phone.act('app','map')
    e.preventDefault();return
  }
  if((screen==='ride'||screen==='lift')&&phone.key(e.code)){e.preventDefault();return}
  let command=null
  if(screen==='ride')command={KeyP:'pause',KeyR:'restart',KeyC:'camera',KeyM:'sound',...(roam.on||course.open?{KeyE:roamTrip?'roam-walk-skip':'roam-gondola'}:{}),...(roam.on?{KeyY:'side-yes',KeyN:'side-no'}:{})}[e.code]
  if(screen==='menu'&&e.target.tagName!=='BUTTON')command={Enter:'start',Space:'start',KeyM:'sound'}[e.code]
  if(command){e.preventDefault();action(command)}
}
function frame(t){
  if(vr?.engaged)return
  vr?.sync()
  if(document.getElementById('pair')){last=t;return}
  // No polling or DOM reads in the riding loop for a closed catalogue.
  if(!busy&&(screen==='map'||dialogs.length)){
    const picker=dialogs.length?pop.querySelector('.boards,.roam-board'):screen==='map'?view:null
    if(picker)steerPicker(picker,t,()=>action(dialogs.length?'close':'back'))
  }
  // Mobile viewport changes (rotation, address-bar movement) can emit a burst.
  // Resize the WebGL drawing buffer once on the next frame, not once per event.
  if(resizePending){resizePending=false;world?.resize()}
  if(studioPhoto){last=t;if(!graphics.lost&&(dirty||studioPhoto.aspect!==world.camera.aspect)){studioPhoto.aspect=world.camera.aspect;studioPhoto.draw();dirty=false}return}
  if(replay.active){
    const dt=Math.max(0,Math.min(.16,(t-last)/1000));last=t
    if(!document.hidden&&!graphics.lost)replay.render(dt)
    return
  }
  if(screen==='finish'||seat?.done||dialogs.length)replay.padOpen(seat?.i||0)
  const hideMeter=!prefs.fps||freeze
  if(meter.hidden!==hideMeter)meter.hidden=hideMeter
  if(prefs.fps&&++frames&&t-fpsSince>=750){
    meter.textContent=Math.round(frames*1000/(t-fpsSince))+' FPS'
    frames=0;fpsSince=t
  }
  governor.beat(t)
  if(graphics.lost)return
  sound.scene(world,screen,!busy&&!freeze&&!dialogs.length&&!phone.open&&!work&&!working&&!chapter&&!job&&!session&&!seat&&course?.mode==='free'&&(screen==='ride'||(roam.on&&screen==='lift')),rider)
  friends.update(screen==='ride'&&!busy?session:null,rider,world?.camera,phone.music.volume,prefs.friendMusic)
  const gap=t-last,delta=Math.min(.16,Math.max(0,gap/1000))
  if(document.hidden||busy||!world.rider||(freeze&&!dirty)||(screen==='map'&&!dirty)){
    last=t
    return
  }
  if(screen==='menu'&&!dirty&&delta<1/32)return
  last=t
  dirty=false
  if(screen==='map')return // The printed guide paints only on map/selection changes.
  paintLocalDay(delta)
  if(seat?.done){
    if(seat.other.done&&!seat.results){seat.results=true;view.firstElementChild.innerHTML='Both home · '+Math.max(seat.r.time,seat.other.r.time).toFixed(1)+' s';replay.offer(view.firstElementChild,course)}
    return
  }
  if(sharedLift.frame(session,delta))return
  if(ready()&&roamTrip){
    const t=world.time+delta+(world.lift.ahead||0)
    stepRoamCut(delta,t)
    if(roamTrip.phase==='exit'||roamTrip.phase==='done'){
      const p=roamTrip.framePose=roamTrip.upperAt(t)
      glideRoamRider(p,delta)
      if(roamTrip.phase==='done'){
        roamTrip.walker.rest()
        if(roamTrip.cutClock!=null)runUI.walkCut.hidden=true
        message(roamTrip.lift?'Top of the '+roamTrip.lift.name+' · Any way down is open':'At the summit · Ski on or view the trail board','',3)
        roamTrip=null;roamSummit=!course.open;roamSlope.park()
      }
    }else{
      const before=roamTrip.phase,lastPose=roamTrip.pose
      const p=roamTrip.framePose=roamTrip.lowerAt(t)
      glideRoamRider(p,delta)
      if(lastPose==='glide'&&p.feet)world.fx?.tracks?.lift()
      if(roamTrip.phase==='waiting'&&before!=='waiting')message('Waiting for an open cabin','',4.5)
      if(roamTrip.phase==='riding'){
        if(roamTrip.cutClock!=null)runUI.walkCut.hidden=true
        roamEnterCabin(t)
      }
    }
    if(screen==='ride'){
      sound.wind=world.fx?.air
      sound.update(rider,true,roamTrip?.pose==='walk'?Math.floor(roamTrip.walkTime/.31):undefined)
      updateHUD();updateRoamGates();updateWalkPrompt()
    }
  }else if(ready()&&sharedLift.queued(session)){
    // Standing at the gate: nothing on the meter, no wind or edges in the ears.
    rider.speed=countdown=0;updateHUD();sound.update(rider,true)
  }else if(ready()){
    let dt=delta
    if(countdown>0){
      countdown=session?(course.open&&session.poleStart>Date.now()+session.clock?(session.poleStart-Date.now()-session.clock)/1000:session.remaining()):launchClock(countdown,gap)
      dt=Math.min(delta,Math.max(0,-countdown))
    }
    accumulator+=dt
    while(accumulator>=step&&rider&&!rider.ended){
      if(work)work.tick(rider,course,runControls.input,step,prefs.assist,event,prefs)
      else if(roamSlope){
        const u=runControls.input
        if(trails?.mode==='armed')roamSlope.park()
        const base=roamSlope.step(rider,u,step,prefs.assist,prefs)
        trails?.step(rider,u,trails.site?.kind==='crew'?onFriendMap(session):undefined)
        if(base)roamBottom()
      }
      else tick(rider,course,runControls.input,step,ghostRules?.assist??prefs.assist,event,ghostRules??prefs)
      tally?.tick(rider)
      if(brief){cut(rider,course,brief,thump);chat(rider,course,brief,event)}
      replay.sample(rider,work)
      accumulator-=step
    }
    // Leaving the run from inside a step (quit right after Skip) drops the rider.
    if(!rider)return
    if(rider.cut)view.classList.add('blackout')
    updateHUD()
    updateRoamGates()
    if(trails){trialRefresh(rider);trialSigns.update(rider)}
    missionView?.update(rider,delta)
    if(slopeView)runAvalanche(delta)
    zipView?.update(rider);wingView?.update(rider,delta)
    if(roamSlope)updateSide()
    sound.wind=world.fx?.air;sound.temp=course.m.temp
    sound.update(world.localAmbience&&sound.enabled&&sound.volume!==0?offpisteSound(course,rider):rider,true)
    if(!rider.ended)runControls?.carveFeedback(rider)
    if(previousLine?.mark&&rider.d>=previousLine.mark.d&&prefs.lastLine){
      const cue=lastLineCue(previousLine.at,rider.trace,previousLine.mark,previousLine)
      if(cue)message(cue,'',3.5)
    }
    if(rider.ended)end()
  }
  world.localAmbience=!session&&!seat&&!working&&!chapter&&!job&&!work&&!world.cut&&(screen==='ride'||screen==='lift')?sound:null
  world.localCold=!session&&!seat&&work?.kind!=='groom'&&!world.cut&&(screen==='ride'||screen==='lift')
  if(session?.room?.starts&&screen==='ride'){world.guests(session, rider);raceLabels()}
  if(seat&&rider&&seat.other.r)world.partner(seat.other,rider)
  const arrived=screen==='lift'&&roamTrip?.aboard&&!freeze&&roamTrip.rideAt(world.time+delta+(world.lift.ahead||0))
  if(roamTrip?.drawWalk&&!roamTrip.aboard){
    const draw=world.present
    world.present=roamTrip.drawWalk
    try{world.frame(freeze?0:delta,rider,freeze)}finally{world.present=draw}
  }else if(slopeView&&screen==='ride'&&!world.calm&&!vr?.engaged&&slopes[course.map.id].wakes){
    const draw=world.present
    world.present=slopeView.lookBack(draw.bind(world),rider)
    try{world.frame(freeze?0:delta,rider,freeze)}finally{world.present=draw}
  }else if(wingView?.follows&&screen==='ride'&&!vr?.engaged&&world.cameraMode!=='eyes'){
    const draw=world.present
    world.present=wingView.behind(draw.bind(world),rider)
    try{world.frame(freeze?0:delta,rider,freeze)}finally{world.present=draw}
  }else world.frame(freeze?0:delta,rider,freeze)
  if(arrived)roamExitCabin()
  // Frames that come slowly cost picture, not smoothness.
  // The home screen is drawn every other frame on purpose, so its gaps count for less.
  const riding=screen==='ride'||screen==='lift'
  if(prefs.auto&&!freeze&&(riding||screen==='menu')&&governor.feed(riding?gap:gap*.6)!==world.rung)keepRung()
  if(prefs.auto&&governor.keep!==prefs.rung)keepRung()
  if(screen==='lift'&&world.liftDone)action(liftNext)
}
function desktop(){if(!desktopFrame&&!vr?.engaged)desktopFrame=requestAnimationFrame(loop)}
function loop(t){
  desktopFrame=0
  try{frame(t);desktop()}
  catch(e){fail('Rendering stopped. Reload to return to the mountain.',e)}
}
async function boot(){
  loading.insertAdjacentHTML('afterbegin',logo)
  const entry=offerTrailhead?await chooseTrailhead(loading,ui.trailhead(),(pointer,detail)=>{
    trailTouch=wantsTouchCue(pointer,detail,touchy());keepSlide(slideAt());sound.unlock()
  }):'menu'
  document.addEventListener('click',e=>{
    const control=e.target.closest('[data-do]')
    if(control&&!control.disabled)action(control.dataset.do)
  })
  document.addEventListener('keydown',hotkey)
  if(!seat)window.addEventListener('blur',()=>replay.active?replay.pause():pause())
  else for(const type of ['keydown','keyup'])window.addEventListener(type,seat.send,true)
  document.addEventListener('input',e=>{
    if(e.target.id==='voiceVolume')prefs.voiceVolume=e.target.value/100
    else if(e.target.id==='mixVolume'){sound.volume=prefs.volume=e.target.value/100;sound.set(prefs.sound)}
    else return
    syncSettings();save()
  })
  document.addEventListener('visibilitychange',()=>{if(document.hidden){if(replay.active)replay.pause();else pause()}resetClock()})
  keepGraphics(canvas,{lost:()=>{if(vr?.engaged)void vr.end();else pause();toast('Restoring graphics…',9000)},back:()=>{world?.resize();resetClock();redraw();toast('Graphics restored',1200)},fail:()=>fail('The graphics device paused. Reload to continue.')})
  guardPage(document,{tilt:()=>prefs.tilt,off:tiltOff})
  window.addEventListener('resize',()=>{resizePending=true;redraw()})
  document.fonts.ready.then(redraw)
  try{
    world=new World(canvas,{...prefs,rung:governor.rung})
    relief=new Relief(world.renderer)
    syncSettings()
    await project.sync()
    if(entry==='lesson'||entry==='story'){
      // One real course load: use exactly the first authored lesson and the
      // existing career's borrowed-piste/restore rules, not a practice copy.
      const item=career.view().item
      if(item.id==='box'&&career.view().stage==='brief'){
        if(entry==='story')await sceneSet(item)
        else{
          trailLesson=true;away=[player.n,player.r,player.mode,player.day]
          player.n=item.n;player.r=item.r;player.mode=item.mode;player.day=item.day||''
          await menu(false,'first-lesson')
        }
      }else await menu()
    }else await menu()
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
    if(!seat&&prefs.told){toast('Steering is manual now. Turn on Steering assist in Settings if you want help.'+(bests().some(r=>r.assist)?' Your earlier bests, medals and ghosts are kept with it on.':''),7000);notice.dataset.greeting=''}
    // An invite link opens the code box filled in. Joining is still a tap.
    if(window.ALPINE_WORKSPACE&&inviteCode()&&!busy)onlineForm(inviteCode())
    if(!seat)void createVR({world,look:()=>player.looks[0]??defaultSkier,
      canEnter:()=>screen==='menu'&&!busy&&!session&&!dialogs.length&&!$('#pair')&&!document.hidden,
      hold:()=>{cancelAnimationFrame(desktopFrame);desktopFrame=0;phone.close()},
      restore:()=>menu(true),returned:desktop,tell:toast
    }).then(value=>{vr=value}).catch(()=>{})
    desktop()
  }catch(e){fail('AlpineWorld needs WebGL 2. Use a recent version of Safari, Chrome, Firefox or Edge with graphics acceleration enabled.',e)}
}
if(__TEST__)window.testGame={get trials(){return trails},replay,simulateStory(){
  for(let i=0;i<36000&&!rider.ended;i++){
    const gate=course.gates[rider.index]
    const aim=gate?Math.atan2(gate.x-rider.x,Math.max(3,gate.d-rider.d)):0
    const steer=gate?clamp(aim*1.6-rider.yaw*.38,-1,1):0
    tick(rider,course,{steer,jump:course.mode==='park'&&i===430},step,!gate,event,{classic:true})
    replay.sample(rider,work)
  }
  if(rider.ended)end()
  return {ended:rider.ended,index:tour.view().index,misses:rider.index-rider.passes,landings}
},simulateJob(){
  const limit=career.view().item?.need?.top
  for(let i=0;i<60000&&!rider.ended;i++){
    if(work)work.tick(rider,course,work.pilot(rider),step,true,event)
    else tick(rider,course,{steer:pilot(course,rider)??0,jump:course.mode==='park'&&rider.contact&&rider.launch>0,brake:!!limit&&rider.speed*3.6>limit-12,tuck:course.mode==='downhill'&&!limit},step,true,event)
    if(brief){cut(rider,course,brief,thump);chat(rider,course,brief,event)}
    replay.sample(rider,work)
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
},get roamStations(){return roamStations},get roamTrip(){return roamTrip},stageGondola(where='lower'){
  if(where==='arrival'&&roamTrip?.aboard){world.time=roamTrip.arrival-.5;return true}
  if(where!=='lower'||!roamStations||screen!=='ride'||roamTrip)return false
  const p=roamStations.lower.piste
  glideRoamRider({...p,speed:2,yaw:course.direction(p.d)},0)
  updateRoamGates()
  return true
},get vr(){return vr},get task(){return work},get sound(){return sound},friends,technique,governor,get session(){return session},tour,get career(){return career},books,get world(){return world},get player(){return player},get course(){return course},get screen(){return screen},get r(){return rider},get dialogs(){return dialogs},get ready(){return !busy},get controls(){return runControls},project,phone,action,frame,redraw,get launch(){return countdown},get localDay(){return localDay&&{...localDay}},
  seekLocalDay(seconds){if(!localDay||!Number.isFinite(seconds))return false;localDay.seconds=Math.max(0,seconds);paintLocalDay(0);return true}}
// Scripted checks click through the story; testGame.film.held=false brings the scenes back.
if(__TEST__){window.testGame.film=film;film.held=true}
boot()

// Re-render the frozen scene immediately before export. WebGL can discard
// the framebuffer as soon as the frame is presented.
function takePhoto(){
  if(studioPhoto||busy||!world?.rider||graphics.lost||vr?.engaged)return
  studioPhoto=photoStudio(world,()=>{studioPhoto=null;resetClock();redraw()})
}
