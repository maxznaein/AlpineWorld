// Borrow an existing second grazing animal; never add a slot or consume a placement RNG draw.
export function gatherHerd(sites,kind,pathOK){
  const [a,b]=sites.filter(s=>s.kind===kind)
  if(!a||!b)return
  const len=Math.hypot(a.dx,a.dd),acrossX=a.dd/len,acrossD=-a.dx/len
  if(!len)return
  for(const space of [5.6,-5.6,7.4,-7.4,4.4,-4.4]){
    const x=a.x+space*acrossX,d=a.d+space*acrossD
    const dx=.91*a.dx+.38*Math.sign(space)*acrossX,dd=.91*a.dd+.38*Math.sign(space)*acrossD
    // The parallel escape lanes diverge; leave other actors' entire little corridors clear too.
    if(sites.some(s=>s!==a&&s!==b&&!s.points&&Math.hypot(x-s.x,d-s.d)<2.8+Math.hypot(dx,dd)+Math.hypot(s.dx||s.roamX||0,s.dd||s.roamD||0)))continue
    if(!pathOK(x,d,dx,dd,1.2))continue
    const herd={delay:.42+.36*(.5+.5*Math.cos(b.phase))}
    a.herd=herd;a.herdSlot=0
    Object.assign(b,{x,d,dx,dd,side:a.side,yaw:Math.atan2(dx,-dd),herd,herdSlot:1})
    return
  }
}

// Called only for visible animals. The first animal within earshot notices the rider;
// a nearby companion raises its head a beat later. An old call can't startle a distant herd.
export function fleeAt(s,now,near,still=false){
  if(still||!Number.isFinite(near))return
  const h=s.herd,trigger=near<(s.kind==='hare'?17:23)
  if(!h)return trigger?now:undefined
  if(h.at==null){
    if(!trigger)return
    h.at=now;h.first=s.herdSlot;return now
  }
  const age=now-h.at
  if(age<0)return
  if(s.herdSlot===h.first)return trigger?now:undefined
  if(age<=2.5)return near<32&&age>=h.delay?h.at+h.delay:undefined
  return trigger?now:undefined
}
