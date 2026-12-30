// Where a lake, a fall or a stream lies beside a run (side-water.js), and the clearing the forest leaves it.
const sites={
 'Loch Path':['lake',1618,1,53,9,4],
 'Ladder Burn':['fall',148,1,20,3,4],
 Burnside:['stream',1294,1,45,3.5,12],
 'Braided River':['stream',1834,-1,53,3.5,12]
}
const {abs,max,hypot}=Math
export function siteOf(c){
 if(!c)return null
 const a=sites[c.name];if(!a||c.open||c.mode!=='free')return null
 const [kind,d,s,gap,rx,rd]=a
 return {kind,x:c.center(d)+s*(c.half(d)+gap),d,s,rx,rd}
}
export const inSite=(q,x,d,r)=>hypot(max(0,abs(x-q.x)-q.rx),max(0,abs(d-q.d)-q.rd))<r+.8
