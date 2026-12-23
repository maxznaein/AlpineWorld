// Visual navigation only: read the checked local-room snapshot, never the wire.
export function onFriendMap(session){
  if(!session?.transport||!session.room?.starts)return []
  const room=session.room
  return room.players.filter(p=>p.active&&p.slot!==room.self&&p.pose).map(p=>({name:p.alias,x:p.pose[1],d:p.pose[2]}))
}
const arrows=['→','↘','↓','↙','←','↖','↑','↗']
// x/y are the camera-space bearing, with screen Y pointing down. Avoid using
// projected X/Y behind the eye: perspective would reverse the arrow direction.
export function edgeMarker(dx,dy,behind,w,h){
  if(![dx,dy,w,h].every(Number.isFinite)||w<=0||h<=0)return null
  if(behind)dy=Math.max(Math.abs(dy),Math.abs(dx)*.6,1)
  if(Math.abs(dx)+Math.abs(dy)<.001)dy=-1
  const t=Math.min(w*.48/(Math.abs(dx)||1e-9),h*.39/(Math.abs(dy)||1e-9))
  return {x:50+100*dx*t/w,y:50+100*dy*t/h,arrow:arrows[(Math.round(Math.atan2(dy,dx)/(Math.PI/4))+8)%8]}
}
