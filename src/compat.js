// Safari before 15.4 (iOS 15.0-15.3) lacks a few built-ins the game and
// three.js call while loading. esbuild lowers syntax, never built-ins, so the
// missing ones are added here, first of all imports. Each is defined only
// where it is missing, and non-enumerable like the real thing.
const add=(o,k,f)=>{if(o&&typeof o[k]!=='function')Object.defineProperty(o,k,{value:f,writable:true,configurable:true,enumerable:false})}
const index=(n,i)=>{i=Math.trunc(i)||0;return i<0?n+i:i}
function at(i){const n=this.length>>>0;i=index(n,i);return i<0||i>=n?undefined:this[i]}
add(Object,'hasOwn',(o,k)=>Object.prototype.hasOwnProperty.call(Object(o),k))
add(Array.prototype,'at',at)
add(String.prototype,'at',function(i){const s=String(this);i=index(s.length,i);return i<0||i>=s.length?undefined:s[i]})
add(Array.prototype,'findLast',function(f,that){for(let i=(this.length>>>0)-1;i>=0;i--)if(f.call(that,this[i],i,this))return this[i]})
add(Array.prototype,'findLastIndex',function(f,that){for(let i=(this.length>>>0)-1;i>=0;i--)if(f.call(that,this[i],i,this))return i;return -1})
// Typed arrays share one prototype; three.js reads them with at() too.
add(Object.getPrototypeOf(Int8Array.prototype),'at',at)
