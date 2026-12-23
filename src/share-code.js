// Text codes to pass a tuned run or an outfit to a friend by hand. Nothing is
// sent anywhere: the code is all there is, and whatever comes back is checked
// here as strictly as a stranger's file before the game sees any of it.
//   AWRUN1:vento-1:powder=22,trees=100,pitch=110,bends=100,jumps=100,moguls=100,gates=100
//   AWFIT1:board:skin=0,jacket=1,pants=1,helmet=1,goggles=2,deck=2,pack=3,hair=0,hairColour=0,build=0
import {fields,validValue} from './config.js'
import {mountains} from './trails.js'
import {colors} from './rider.js'
import {choices,pick} from './looks.js'

export const limit=200
const kinds={AWRUN1:'run',AWFIT1:'outfit'}
const refuse=text=>{throw new Error(text+' Nothing was changed.')}
const whole=/^(0|[1-9]\d{0,3})$/
// The head and the numbers of a code of this kind. Every key once, none missing, none extra.
function open(code,tag,keys){
  const text=String(code??'').trim(),kind=kinds[tag]
  if(!text)refuse('Paste a code first.')
  if(text.length>limit)refuse(`That is too long to be ${kind==='run'?'a run':'an outfit'} code.`)
  const [first,head,body,...rest]=text.split(':')
  if(first!==tag)refuse(kinds[first]==='run'?'That is a run code. Paste it in Studio.':kinds[first]==='outfit'?'That is an outfit code. Paste it under Rider and gear.':`That is not ${kind==='run'?'a run':'an outfit'} code.`)
  if(!head||!body||rest.length)refuse('Part of that code is missing or changed.')
  const values={}
  for(const pair of body.split(',')){
    const [key,value,more]=pair.split('=')
    if(!keys.includes(key))refuse(`That code has a setting this game does not know: “${key.slice(0,16)}”.`)
    if(Object.hasOwn(values,key))refuse(`That code sets “${key}” twice.`)
    if(more!==undefined||!whole.test(value??''))refuse(`The number for “${key}” is not valid.`)
    values[key]=+value
  }
  const lost=keys.find(k=>!Object.hasOwn(values,k))
  if(lost)refuse(`Part of that code is missing: “${lost}”.`)
  return {head,values}
}
const write=(tag,head,keys,values)=>`${tag}:${head}:${keys.map(k=>k+'='+(values[k]??0)).join(',')}`

const sliders=Object.keys(fields)
export const runCode=(n,r,tuning)=>write('AWRUN1',mountains[n].id+'-'+r,sliders,tuning)
export function readRun(code){
  const {head,values}=open(code,'AWRUN1',sliders),[,id,route]=head.match(/^([a-z]+)-(0|[1-9]\d?)$/)||[]
  const n=mountains.findIndex(m=>m.id===id),r=+route
  if(n<0||!mountains[n].all[r])refuse('That code is for a run this game does not have.')
  for(const k of sliders)if(!validValue(k,values[k]))refuse(`${fields[k].label} in that code is outside what the slider allows.`)
  return {n,r,tuning:values}
}

const wear={...colors,...choices},worn=Object.keys(wear)
export const outfitCode=(board,look)=>write('AWFIT1',board?'board':'skis',worn,look)
export function readOutfit(code){
  const {head,values}=open(code,'AWFIT1',worn)
  if(!['skis','board'].includes(head))refuse('That outfit is for neither skis nor a snowboard.')
  for(const k of worn)if(!wear[k][values[k]])refuse(`That code has a “${k}” this game does not have.`)
  // looks.js never writes choice 0 down, so an old look stays as it was.
  return {board:head==='board',look:pick(Object.fromEntries(Object.keys(colors).map(k=>[k,values[k]])),values)}
}

// The two buttons, the box to paste into and the line that answers. One of
// these is on the page at a time.
export const shareBox=what=>`<div class="share"><div class="pair">
  <button type="button" class="glass" data-share="copy">Copy ${what} code</button><button type="button" class="glass" data-share="paste">Paste ${what} code</button></div>
  <form class="name-row" style="margin-top:8px" hidden><input style="margin:0" aria-label="${what[0].toUpperCase()+what.slice(1)} code" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Paste the code here"><button class="glass" type="submit">Use this code</button></form>
  <p role="status"></p></div>`
export function shareWith(root,{make,use}){
  const box=root.querySelector('.share'),form=box.querySelector('form'),input=form.querySelector('input'),go=form.querySelector('button'),says=box.querySelector('p')
  // The panel scrolls, and on a phone the answer would land below its edge.
  const tell=text=>{says.textContent=text;says.scrollIntoView({block:'nearest'})}
  const show=(text,paste)=>{form.hidden=false;go.hidden=!paste;input.readOnly=!paste;input.value=text;input.focus();input.select()}
  box.querySelector('[data-share=copy]').onclick=async()=>{
    const code=make()
    try{await navigator.clipboard.writeText(code);form.hidden=true;tell('Code copied. Send it to a friend.')}
    catch{show(code,false);tell('Select and copy this code.')}
  }
  box.querySelector('[data-share=paste]').onclick=()=>{says.textContent='';show('',true)}
  form.onsubmit=e=>{e.preventDefault();if(input.readOnly)return;try{use(input.value)}catch(err){tell(err.message)}}
}
