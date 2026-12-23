// D4. The preview is the print master: export the same canvas, not a second composition.
export const cardStyles=Object.freeze([
  {id:'field',label:'Field Journal'}, {id:'glacier',label:'Glacier Survey'}, {id:'afterglow',label:'Afterglow'}
].map(Object.freeze))
const inks={
  field:    {paper:'#f0ebd9',ink:'#243a34',soft:'#4b5d4e',accent:'#b75b34',mount:'#d8d2c0',eyebrow:'FIELD JOURNAL',font:'Georgia, serif'},
  glacier:  {paper:'#17323d',ink:'#f3f4de',soft:'#b4d6d7',accent:'#7cd6d0',mount:'#294854',eyebrow:'GLACIER SURVEY',font:'monospace'},
  afterglow:{paper:'#f3d5bc',ink:'#572e39',soft:'#764451',accent:'#b24f52',mount:'#d7b7a1',eyebrow:'AFTERGLOW',font:'Georgia, serif'}
}
function clean(v,n){
  if(typeof v!=='string')return ''
  return Array.from(v.slice(0,4096).normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim()).slice(0,n).join('').trim()
}
export const cardCaption=v=>clean(v,96)
const months='JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ')
export function postmark(at){
  if(!Number.isFinite(at)||at<0)return 'UNDATED'
  const d=new Date(at),y=d.getUTCFullYear()
  return y>=1970&&y<=9999?String(d.getUTCDate()).padStart(2,'0')+' '+months[d.getUTCMonth()]+' '+y:'UNDATED'
}
// Adaptive paper stock and letterboxing at pathological ratios; always print the whole frame.
export function printLayout(w,h){
  if(!(Number.isFinite(w)&&Number.isFinite(h)&&w>0&&h>0))throw Error('Open a saved photograph first.')
  const width=w<h?1000:1500,margin=w<h?42:54
  const frameWidth=width-margin*2
  const frameHeight=Math.round(Math.max(width*.38,Math.min(width*1.65,frameWidth/(w/h))))
  const top=margin+36,bottom=w<h?266:238,ratio=Math.min(frameWidth/w,frameHeight/h)
  const iw=w*ratio,ih=h*ratio
  return {width,height:top+frameHeight+bottom,margin,top,frameWidth,frameHeight,
    photo:[margin+(frameWidth-iw)/2,top+(frameHeight-ih)/2,iw,ih]}
}
function fit(ctx,text,size,maxWidth,face,weight='normal'){
  ctx.font=weight+' '+size+'px '+face
  while(size>18&&ctx.measureText(text).width>maxWidth){size-=2;ctx.font=weight+' '+size+'px '+face}
  return size
}
function lines(ctx,text,width){
  const out=[];let row=''
  // Most writing breaks at spaces; long continuous strings still wrap intact.
  for(const word of text.split(' ')){
    if(row&&ctx.measureText(row+' '+word).width<=width){row+=' '+word;continue}
    if(row){out.push(row);row=''}
    for(const ch of Array.from(word)){if(row&&ctx.measureText(row+ch).width>width){out.push(row);row=''}row+=ch}
  }
  if(row)out.push(row)
  return out
}
export function printPostcard(canvas,img,{mountain,course,at,caption,style}={}){
  if(!Object.hasOwn(inks,style))style='field'
  const p=inks[style],l=printLayout(img?.naturalWidth||img?.width,img?.naturalHeight||img?.height)
  canvas.width=l.width;canvas.height=l.height
  const c=canvas.getContext('2d');if(!c)throw Error('Postcard canvas unavailable.')
  const {width:W,height:H,margin:M,top,frameWidth:fw,frameHeight:fh}=l
  const foot=top+fh,right=W-M,wide=W>1000
  const block=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h)}
  const line=(pts,col,th=2)=>{c.beginPath();c.strokeStyle=col;c.lineWidth=th;c.moveTo(...pts[0]);for(let i=1;i<pts.length;i++)c.lineTo(...pts[i]);c.stroke()}
  function label(s,x,y,font,col=p.ink,align='left',max){
    c.fillStyle=col;c.font=font;c.textAlign=align
    if(max===undefined)c.fillText(s,x,y);else c.fillText(s,x,y,max)
  }
  block(0,0,W,H,p.paper)
  block(M,top,fw,fh,p.mount);c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high'
  c.drawImage(img,...l.photo)
  if(style==='glacier'){
    // Scale marks belong to the printed margin, never the image.
    for(let i=0;i<=32;i++){const x=M+fw*i/32;block(x,top-(i%4?8:15),2,i%4?5:12,p.accent)}
    for(const [x,dx] of [[M-6,1],[right+6,-1]])for(const [y,dy] of [[top-5,1],[foot+5,-1]])
      line([[x+dx*24,y],[x,y],[x,y+dy*24]],p.accent,3)
  }else if(style==='afterglow'){
    for(let i=0;i<3;i++){
      block(M,foot+8+i*6,fw,3,['#77435c','#bc6861','#cb8a5d'][i])
      block(M+i*18,top-8,12,4,p.accent)
    }
  }else{
    c.strokeStyle='#597163';c.lineWidth=1;c.strokeRect(M-3,top-3,fw+6,fh+6)
    block(M,foot+15,78,5,p.accent)
  }
  label('ALPINEWORLD   /   '+p.eyebrow,M,top-27,'bold 20px monospace',p.soft)
  label(postmark(at),right,top-27,'19px monospace',p.soft,'right')
  const place=clean(mountain,72)||'AlpineWorld',trail=clean(course,96)||'Mountain run'
  const titleW=fw-120,trailW=fw-120
  const size=fit(c,place,wide?59:54,titleW,p.font,'bold')
  label(place,M,foot+84,'bold '+size+'px '+p.font,p.ink,'left',titleW)
  label(trail,M,foot+123,'bold 27px sans-serif',p.soft,'left',trailW)
  // Original line-drawn summit emblem: simple printmaking, no map or GPS metadata.
  const cx=right-44,cy=foot+78
  c.beginPath();c.strokeStyle=p.accent;c.lineWidth=3;c.arc(cx,cy,39,0,Math.PI*2);c.stroke()
  line([[cx-28,cy+11],[cx-9,cy-13],[cx-2,cy-4],[cx+6,cy-17],[cx+27,cy+11]],p.accent,3)
  line([[cx-21,cy+17],[cx+21,cy+17]],p.accent,2)
  block(M,foot+143,fw,2,p.accent)
  const message=cardCaption(caption)||'Greetings from the mountain.'
  let fs=wide?31:29,rows
  do{c.font='italic '+fs+'px Georgia, serif';rows=lines(c,message,fw);if(rows.length<=Math.floor((H-foot-166)/(fs*1.19)))break;fs-=1}while(fs>=15)
  for(let k=0;k<rows.length;k++)label(rows[k],M,foot+149+fs*(1.15+k*1.19),'italic '+fs+'px Georgia, serif',p.ink)
  return canvas
}
