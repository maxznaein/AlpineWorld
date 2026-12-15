import {read,write} from './save.js'
import {courseKey,fields,settingsFor} from './config.js'
import {icon} from './icons.js'
import {modal,button} from './ui.js'
export class Project{
  constructor(){
    this.values=read('tune',{})
  }
  async sync(){}
  get(n,r){return this.values[courseKey(n,r)]}
  open(parent,c,exit){
    const draft=settingsFor(c.m,c.tuning)
    parent.innerHTML=modal('Studio',`<p class="sub">${c.m.name} · ${c.name} · On this device</p>
      <div class="scroll tweak">${Object.entries(fields).map(([k,f])=>`<label>${f.label} <output>${draft[k]}${f.unit}</output><input type="range" min="${f.min}" max="${f.max}" step="${f.step}" value="${draft[k]}" name="${k}"></label>`).join('')}</div>
      <button class="primary" id="apply-tune">${icon('check')}Apply to this run</button>`)
    parent.querySelectorAll('input').forEach(input=>{
      input.oninput=()=>{
        draft[input.name]=+input.value
        input.previousElementSibling.value=input.value+fields[input.name].unit
      }
    })
    parent.querySelector('#apply-tune').onclick=()=>{
      this.values[courseKey(c.mountain,c.route)]=draft
      write('tune',this.values)
      exit()
    }
  }
  close(){}
}
