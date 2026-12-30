// A parked track bridges little ripples, rather than copying a single lump under the cab.
import {seams,chunkSeams,chunkRows,snowRow} from './alpine.js'
const {cos,sin,floor,min,max,abs,fround}=Math
export function berthGround(c){
  const all=seams(c),rows=chunkRows(c),dz=90/rows,cache=new Map()
  return (x,d)=>{
    const start=floor((d+28)/90)*90-28,j=min(rows-1,floor((d-start)/dz)),t=(d-fround(start+j*dz))/(fround(start+(j+1)*dz)-fround(start+j*dz))
    const row=k=>{const D=start+k*dz,key=start+':'+k
      if(!cache.has(key)){const cx=c.center(D);cache.set(key,snowRow(c,D,chunkSeams(all,start),cx).map(([u,y])=>[fround(cx+u),fround(y)]))}
      return cache.get(key)}
    const a=row(j),b=row(j+1),at=(i,k,n)=>a[i][n]+(b[k][n]-a[i][n])*t
    for(let k=1;k<a.length;k++){const i=k-1,right=at(k,k,0);if(x>right)continue
      const mid=at(k,i,0),left=at(i,i,0),h=at(k,i,1)
      return x<mid&&mid>left?at(i,i,1)+(h-at(i,i,1))*(x-left)/(mid-left):right>mid?h+(at(k,k,1)-h)*(x-mid)/(right-mid):h}
    return c.heightAt(x,d)
  }
}
export function shoePlane(sample,x,d,yaw){
  const C=cos(yaw),S=sin(yaw),w=[-1.76,-1.2,1.2,1.76],l=[-1.2,0,1.2]
  let y=0,u=0,v=0,uu=0,vv=0,gap=0
  const at=[]
  for(const a of w)for(const b of l){const h=sample(x+a*C+b*S,d+a*S-b*C);at.push([a,b,h]);y+=h;u+=a*h;v+=b*h;uu+=a*a;vv+=b*b}
  u/=uu;v/=vv;y/=at.length
  for(const [a,b,h] of at)gap=max(gap,abs(y+u*a+v*b-h)) // the most that the snow is off the plane
  return {gap,y:y-.025,lean:[u*C+v*S,v*C-u*S]}
}
