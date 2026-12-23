// Local chalk and pennants help the skier read the selected line. Cosmetic
// only: merged into the active gate mesh, never obstacles, triggers or medals.
export function addFieldWaymarks(parts,course,marks=[]){
  const snow=(x,d)=>[x,course.heightAt(x,d)+.11,-d]
  const peg=(x,d,ink)=>{
    const h=course.heightAt(x,d)
    parts.block(ink,x,h+.39,-d,.12,.80,.12)
    parts.block(0xffeed0,x,h+.64,-d,.14,.10,.14)
  }
  for(const p of marks){
    const w=p.half*Math.hypot(1,p.slope||0)
    if(p.kind==='pocket'){
      const around=i=>snow(p.x+p.half*Math.cos(i*Math.PI/8),p.d+p.half*Math.sin(i*Math.PI/8))
      for(let i=0;i<16;i++)parts.bar(0x336a91,.11,around(i),around(i+1),.11,5)
      for(const [dx,dd] of [[1,0],[0,1]])parts.bar(0x335c78,.095,snow(p.x-dx*.65,p.d-dd*.65),snow(p.x+dx*.65,p.d+dd*.65),.095,5)
    }else if(p.kind==='ribbon'){
      peg(p.x-w,p.d,0x168ca3);peg(p.x+w,p.d,0x168ca3)
    }else if(p.kind==='trail'){
      // Twin short stripes on the snow, not another compulsory gate.
      const a=1/Math.hypot(1,p.slope||0),dx=(p.slope||0)*a,dd=a
      for(const side of [-1,1]){
        const x=p.x+side*a*.75,d=p.d-side*dx*.75
        parts.bar(0x398c89,.085,snow(x-dx*.8,d-dd*.8),snow(x+dx*.8,d+dd*.8),.085,5)
      }
    }
  }
}
