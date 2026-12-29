// Only local progress and preferences travel, the leaderboards (aw2.top.*,
// aw2.jumps.*) and the name on records (aw2.name) included. Room invitations and workspace data stay local.
const localKey=/^(?:aw2\.(?:player|phone|board|skier|slide|settings|skitip|tune|ghosts|name|(?:ghost|best|top|jumps)\.[\w.-]+)|alpineworld\.(?:career|saga|technique|lesson|freeski|pass|roam|roamlog|tarnholt|firnhallow|merrowfell|tour|sidejobs|mountain-calendar|avalanche|zipline|wing|missions\.\w+|\w+\.fieldmarks)\.v1(?:\.\[[\w",.-]+\])?)$/
const format='AlpineWorld-save-1'
export function snapshot(store){
  const data=Object.create(null)
  for(let i=0;i<store.length;i++){
    const k=store.key(i)
    if(localKey.test(k))data[k]=store.getItem(k)
  }
  return {format,data}
}
export function decode(text){
  if(text.length>12000000)throw Error('Save too large')
  const v=JSON.parse(text)
  if(v?.format!==format||!v.data||Array.isArray(v.data)||typeof v.data!=='object')throw Error('Wrong format')
  const entries=Object.entries(v.data)
  if(!entries.length)throw Error('Empty save')
  for(const [key,raw] of entries){
    if(!localKey.test(key)||typeof raw!=='string')throw Error('Unknown key')
    const value=JSON.parse(raw,(k,v)=>{
      if(['__proto__','constructor','prototype'].includes(k)||typeof v==='string'&&/[<>]/.test(v))throw Error('Invalid field')
      return v
    })
    if(value==null||/^(aw2\.(player|settings|board|skier|tune)|alpineworld\.(saga|career|pass|technique)\.v1)$/.test(key)&&(typeof value!=='object'||Array.isArray(value)))throw Error('Invalid save record')
  }
  return v
}
export function restore(store,text){
  const data=decode(text).data,before=snapshot(store).data
  // A partial import (for example, out of space) must never strand a story.
  const clear=()=>{for(const k of Object.keys(snapshot(store).data))store.removeItem(k)}
  const put=map=>{for(const [k,v] of Object.entries(map))store.setItem(k,v)}
  try{clear();put(data)}catch(e){clear();put(before);throw e}
}
export function exportGame(){
  const data=JSON.stringify(snapshot(localStorage))
  const href=URL.createObjectURL(new Blob([data],{type:'application/json'}))
  const link=document.createElement('a')
  link.download='AlpineWorld-'+new Date().toISOString().slice(0,10)+'.json'
  link.href=href;document.body.append(link);link.click();link.remove()
  setTimeout(()=>URL.revokeObjectURL(href),60000)
}
export function importGame(toast){
  const file=document.createElement('input')
  file.type='file';file.accept='.json,application/json'
  file.onchange=async()=>{
    const item=file.files?.[0]
    if(!item)return
    try{
      if(item.size>12000000)throw Error()
      const text=await item.text()
      decode(text)
      if(!confirm('Replace this browser’s AlpineWorld progress, settings and records with this save? Export your current save first to keep a copy.'))return
      restore(localStorage,text)
      location.reload()
    }catch{toast('Save could not be imported. Check the file and browser storage.',5000)}
  }
  file.click()
}
