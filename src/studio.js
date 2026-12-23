import {read,write} from './save.js'
import {courseKey,fields,settingsFor} from './config.js'
import {icon} from './icons.js'
import {modal} from './ui.js'
import {post} from './network.js'
import {soloRun} from './trails.js'
import {runCode,readRun,shareBox,shareWith} from './share-code.js'

export class Project{
  constructor(){
    this.values=read('tune',{})
  }
  async sync(){}
  get(n,r){return this.values[courseKey(n,r)]}
  open(parent,c,exit,toast,play){
    const draft=settingsFor(c.m,c.tuning),course=courseKey(c.mountain,c.route)
    // The team's values are kept by the online service, which knows routes 0-4: a solo run is tuned on this device.
    const shared=!!window.ALPINE_WORKSPACE&&!soloRun(c.route,c.mountain)
    const sliders=Object.entries(fields).map(([k,f])=>`
      <label>${f.label} <output>${draft[k]}${f.unit}</output>
        <input type="range" min="${f.min}" max="${f.max}" step="${f.step}" value="${draft[k]}" name="${k}">
      </label>${shared?`<button class="glass publish" data-field="${k}" disabled>Share ${f.label.toLowerCase()}</button>`:''}`).join('')
    parent.innerHTML=modal('Studio',`<p class="sub">${c.m.name} · ${c.name} · ${shared?'Workspace':window.ALPINE_WORKSPACE?'Solo run · on this device':'On this device'}</p>
      <div class="scroll tweak">${shared?`<div class="team">
        <p id="team-state" role="status">Loading team settings…</p>
        <button class="glass" id="reload-team">Refresh shared values</button>
        <details><summary>Shared tasks</summary>
          <div id="tasks"></div>
          <form id="task-form"><input id="task-label" maxlength="100" aria-label="New task" required placeholder="New task">
          <button class="glass" type="submit">Add task</button></form>
        </details></div>`:''}${sliders}${shareBox('run')}</div>
      <button class="primary" id="apply-tune">${icon('check')}Apply on this device</button>`)
    const find=selector=>parent.querySelector(selector)
    const slidersByKey={}
    for(const input of parent.querySelectorAll('input[type=range]')){
      slidersByKey[input.name]=input
      input.oninput=()=>{
        draft[input.name]=+input.value
        input.previousElementSibling.value=input.value+fields[input.name].unit
      }
    }
    find('#apply-tune').onclick=()=>{
      this.values[course]=draft
      if(!write('tune',this.values))toast('Settings saved for this session only.')
      exit()
    }
    // The code carries the sliders as they stand. A pasted one is only ridden: Apply is what keeps it.
    shareWith(parent,{make:()=>runCode(c.mountain,c.route,draft),use:code=>play(readRun(code))})
    if(!shared)return
    const state=find('#team-state'),tasks=find('#tasks'),form=find('#task-form')
    const versions={}
    let pending=false,loaded=false
    const send=async data=>{
      if(pending)return
      pending=true
      const controls=parent.querySelectorAll('.publish, .team button, .team input, #apply-tune')
      controls.forEach(b=>b.disabled=true)
      if(data.op==='read')Object.values(slidersByKey).forEach(b=>b.disabled=true)
      try{
        const result=await post('studio',{course,...data})
        if(!state.isConnected)return
        for(const entry of result.fields){
          const {field,value,revision}=entry
          if(data.op==='read'||field===data.field){
            versions[field]=revision
            const slider=slidersByKey[field]
            if(data.op==='read'){slider.value=value;slider.oninput()}
          }
        }
        loaded=true
        state.textContent=data.op==='read'?'Shared values loaded. Share one slider at a time.':'Saved to the workspace.'
        tasks.replaceChildren()
        for(const task of result.tasks){
          const b=document.createElement('button')
          b.className='glass'
          b.textContent=(task.done?'✓ ':'○ ')+task.label
          b.setAttribute('aria-pressed',!!task.done)
          b.onclick=()=>send({op:'check',id:task.id,revision:task.revision,done:!task.done})
          tasks.append(b)
        }
        if(data.op==='add')form.reset()
      }catch(e){state.textContent=e.tag?e.message:'Workspace unavailable. You can still tune locally.'}
      finally{
        pending=false
        controls.forEach(b=>b.disabled=b.classList.contains('publish')&&!loaded)
        Object.values(slidersByKey).forEach(b=>b.disabled=false)
      }
    }
    for(const b of parent.querySelectorAll('.publish')){
      const field=b.dataset.field
      b.onclick=()=>send({op:'field',field,value:draft[field],revision:versions[field]||0})
    }
    form.onsubmit=e=>{e.preventDefault();send({op:'add',label:find('#task-label').value})}
    find('#reload-team').onclick=()=>send({op:'read'})
    send({op:'read'})
  }
  close(){}
}
