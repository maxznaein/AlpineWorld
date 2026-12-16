// What riders have done to the snow since the course was built. The piste
// is divided into small cells. Skis pack the snow they pass over, a skid
// pushes loose snow to the outside of the turn, and both stay there for
// the next descent. Pure and deterministic: no clock and no random source.
const across=.6,along=1.2,limit=90000
export function makePack(){
  const cells=new Map()
  const key=(x,d)=>Math.round(d/along)*8192+Math.round(x/across)+4096
  function cell(x,d){
    const k=key(x,d)
    let c=cells.get(k)
    if(!c){
      if(cells.size>=limit)return null
      c={pack:0,pile:0}
      cells.set(k,c)
    }
    return c
  }
  return {
    // Fills and returns `out` with the packing (0 to 1) and loose pile (0 to 1) at a point.
    read(x,d,out={}){
      const c=cells.get(key(x,d))
      out.pack=c?c.pack:0;out.pile=c?c.pile:0
      return out
    },
    // A base slides over the snow and presses it down. A pile is flattened.
    press(x,d,amount){
      const c=cell(x,d)
      if(!c)return
      c.pack=Math.min(1,c.pack+amount)
      c.pile=Math.max(0,c.pile-amount*1.6)
    },
    // Loose snow thrown off an edge lands here.
    push(x,d,amount){
      const c=cell(x,d)
      if(c)c.pile=Math.min(1,c.pile+amount)
    },
    // New snow or the groomer wipes the slate: k of 1 clears everything.
    settle(k=1){
      if(k>=1){cells.clear();return}
      for(const c of cells.values()){c.pack*=1-k;c.pile*=1-k}
    },
    get size(){return cells.size}
  }
}
