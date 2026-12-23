// Local, opt-in reading key. Shapes and line patterns distinguish grades even in grayscale.
// Distances below are map drawing units, never course coordinates or steering inputs.
import {levels} from './identity.js'
const shapes={
  green:['Circle','Solid','#17613e','',null],
  blue:['Triangle','Short dashes','#204c82','8 17','M0 -17L17 12H-17Z'],
  red:['Square','Long dashes','#833828','30 17','M-12 -12H12V12H-12Z'],
  black:['Diamond','Dash and dot','#253247','30 17 2 17','M0 -16L16 0 0 16 -16 0Z'],
  itinerary:['Hexagon','Dots','#735015','2 18','M-8 -13H8L16 0 8 13H-8L-16 0Z']
}
export const mapSymbolsEnabled=()=>globalThis.document?.documentElement?.dataset?.mapClarity==='symbols'
export function gradeSymbol(level){
  if(!Object.hasOwn(shapes,level))return null
  const [name,texture,ink,dash,path]=shapes[level]
  return {level,name,texture,ink,dash,path,label:levels[level].label}
}
export const trailAttrs=s=>s?' data-d6-trail="'+s.level+'"'+(s.dash?' stroke-dasharray="'+s.dash+'"':''):''
export function symbolBadge(s,selected=false){
  if(!s)return ''
  const paint=' data-d6-grade="'+s.level+'" fill="'+s.ink+'" stroke="#fff9e7" stroke-width="'+(selected?3.5:2)+'"'+(selected?' transform="scale(1.12)"':'')
  return s.path?'<path d="'+s.path+'"'+paint+'/>':'<circle r="13"'+paint+'/>'
}
// Swatches are hidden from screen readers: the adjacent words say the same thing.
export function mapKey(){
  return '<details class="d6-map-key"><summary>Piste symbols</summary><ul>'+Object.keys(shapes).map(level=>{
    const s=gradeSymbol(level)
    return '<li><svg width="68" height="28" viewBox="0 0 86 36" aria-hidden="true" focusable="false"><path d="M1 18H66" fill="none" stroke="'+s.ink+'" stroke-width="4" stroke-linecap="round"'+(s.dash?' stroke-dasharray="'+s.dash+'"':'')+'/><g transform="translate(68 18)">'+symbolBadge(s)+'</g></svg><span><b>'+s.label+'</b> · '+s.name+'<small>'+s.texture+(level==='itinerary'?'':' · '+level)+'</small></span></li>'
  }).join('')+'</ul></details>'
}
