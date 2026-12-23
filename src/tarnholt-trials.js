// Independent markers, goals and best scores; course records never enter this store.
import {lines} from './open-mountain.js'
import {challengeSites,beginChallenge,stepChallenge,challengeStatus} from './tarnholt-challenges.js'
export const trialSaveKey='alpineworld.tarnholt.fieldmarks.v1'
const rank={none:0,bronze:1,silver:2,gold:3}
export const escapeTrial=s=>String(s??'').replace(/[&<>"']/g,x=>'&#'+x.charCodeAt(0)+';')
const grade=m=>Object.hasOwn(rank,m)&&rank[m]>0?m:'none'
const distance=(a,b)=>Math.hypot(a.x-b.x,a.d-b.d)
export function createTrials({store,sites=challengeSites(lines),saveKey=trialSaveKey,onStart,onFinish}={}){
  const byId=new Map(sites.map(s=>[s.id,s])),best={}
  try{const raw=JSON.parse(store?.getItem(saveKey)||'{}');for(const s of sites){
    const r=raw?.[s.id];if(r&&grade(r.medal)!=='none'&&Number.isFinite(r.score))best[s.id]={medal:r.medal,score:r.score}
  }}catch{}
  let site=null,attempt=null,result=null,ignored=null,next=0,readyAt=0,sig=0,lastT=-1
  const api={
    sites,siteById:id=>byId.get(id),get site(){return site},get result(){return result},get revision(){return sig},
    get mode(){return !site?'idle':result?'result':attempt?'running':'armed'},get progress(){return attempt?challengeStatus(attempt):''},
    get marks(){return best},invite:null,
    arm(id,r){const s=byId.get(id);if(!s||!r||!Number.isFinite(r.x)||!Number.isFinite(r.d)||distance(s.start,r)>12||!r.contact||r.crash)return false
      site=s;attempt=result=null;readyAt=r.time;sig++;return true},
    leave(){if(!site)return false;ignored=site;site=attempt=result=null;sig++;return true},
    step(r,input,peers){
      if(!r)return
      if(r.time<lastT)next=0
      lastT=r.time
      if(attempt&&!result){const done=stepChallenge(attempt,r,peers)
        if(done){result=done;sig++
          const medal=grade(done.medal),old=best[site.id],higher=rank[medal]>rank[old?.medal||'none']
          if(medal!=='none'&&Number.isFinite(done.score)&&(higher||medal===old?.medal&&(site.better==='less'?done.score<old.score:done.score>old.score))){
            best[site.id]={medal,score:done.score};try{store?.setItem(saveKey,JSON.stringify(best))}catch{}
          }
          onFinish?.(site,done)
        }return
      }
      if(site&&!result){if(distance(site.start,r)>14){api.leave();return}
        if(input?.tuck&&!input.brake&&r.contact&&!r.crash&&r.time-readyAt>.18){attempt=beginChallenge(site,r);sig++;onStart?.(site)}
        return
      }
      if(site||r.time<next)return
      next=r.time+.16
      if(ignored&&distance(ignored.start,r)>18)ignored=null
      if(!r.contact||r.crash||r.speed>2.8)return
      let near=null,gap=8.75
      for(const s of sites){if(s!==ignored){const v=distance(r,s.start);if(v<gap){near=s;gap=v}}}
      if(near)api.arm(near.id,r)
    }
  };return api
}
export function cardView(trials){
  const e=escapeTrial,s=trials.site;if(!s)return ''
  const i=trials.sites.indexOf(s)+1,mode=trials.mode
  const title='<small>FIELD TRIAL '+String(i).padStart(2,'0')+' / '+e(s.piste)+'</small><strong>'+e(s.name)+'</strong>'
  const xp='<button type="button" class="trial-leave" data-do="trial-leave" aria-label="'+(mode==='result'?'Dismiss result':'Leave challenge')+'" title="Leave (X)">×</button>'
  if(mode==='armed')return title+'<p>'+e(s.description)+(s.fieldDay&&s.kind!=='gentle'?' Bronze '+s.thresholds[0]+' / Silver '+s.thresholds[1]+' / Gold '+s.thresholds[2]+'.':'')+'</p><b>Push off to start</b>'+xp+(trials.invite?'<button type="button" class="trial-invite" data-do="trial-invite">Invite friend</button>':'')
  if(mode==='result'){const r=trials.result,m=grade(r.medal);return title+'<p><i class="trial-medal '+m+'"></i> '+(m==='none'?'No medal':m[0].toUpperCase()+m.slice(1)+' medal')+' · '+e(r.label)+'</p>'+xp}
  return title+'<output></output>'+xp
}
export function mountTrailCard(trials,parent,mountain='Tarnholt'){
  const box=document.createElement('aside');box.className='trail-card';box.hidden=true;box.setAttribute('aria-label',mountain+' field trial');parent.append(box)
  let rev=-1,output,refresh=0
  return r=>{if(trials.revision!==rev){rev=trials.revision;box.innerHTML=cardView(trials);box.hidden=!trials.site;output=box.querySelector('output');refresh=0}
    if(output&&r.time>=refresh){refresh=r.time+.16;const s=String(trials.progress);if(output.textContent!==s)output.textContent=s}}
}
