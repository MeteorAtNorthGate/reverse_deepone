// Freeze the current chapter and live cast on a pane, then fracture that
// exact image. Shared vertices keep the scene continuous before separation.
const W=1440,H=810
const clamp=t=>Math.min(1,Math.max(0,t))
export function fractureMesh(seed=1){
 let state=seed>>>0
 const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296)
 const cx=W*(.46+random()*.1),cy=H*(.38+random()*.12)
 const edges=[[0,0],[W,0],[W,H],[0,H]]
 const rays=[]
 for(let i=0;i<4;i++){
  const [x,y]=edges[i],[xx,yy]=edges[(i+1)%4],count=i%2?4:6
  for(let j=0;j<count;j++){
   const t=j?(j+random()*.63-.31)/count:0
   const end=[x+(xx-x)*t,y+(yy-y)*t]
   const at=q=>[cx+(end[0]-cx)*q,cy+(end[1]-cy)*q]
   rays.push([[cx,cy],at(.09+random()*.14),at(.37+random()*.29),end])
  }
 }
 const pieces=[]
 function split(points,band){
  const x=points.reduce((n,p)=>n+p[0],0)/points.length
  const y=points.reduce((n,p)=>n+p[1],0)/points.length
  const angle=Math.atan2(y-cy,x-cx)+random()*.42-.21
  const speed=400+random()*750
  pieces.push({points,x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed-235,
   turn:(random()-.5)*3.5,tilt:(random()-.5)*5.2,delay:band*.05+random()*.12,light:random()})
 }
 rays.forEach((ray,i)=>{
  const neighbor=rays[(i+1)%rays.length]
  split([ray[0],ray[1],neighbor[1]],0)
  for(let band=1;band<3;band++){
   const a=ray[band],b=ray[band+1],c=neighbor[band+1],d=neighbor[band]
   if(random()<.47){split([a,b,c],band);split([a,c,d],band)}
   else split([a,b,c,d],band)
  }
 })
 return {cx,cy,pieces}
}

function layer(){
 const canvas=document.createElement('canvas')
 canvas.width=W
 canvas.height=H
 return canvas
}

async function freeze(root){
 const shot=layer(),ctx=shot.getContext('2d')
 const bg=root.querySelector('.chapterArt')
 if(!ctx||!bg||!bg.naturalWidth)return null
 const scale=Math.max(W/bg.naturalWidth,H/bg.naturalHeight)
 const w=scale*bg.naturalWidth,h=scale*bg.naturalHeight
 ctx.drawImage(bg,(W-w)/2,(H-h)/2,w,h)
 if(root.querySelector('.bg-night')){
  ctx.fillStyle='rgba(3,11,29,.78)'
  ctx.fillRect(0,0,W,H)
 }
 const stage=root.getBoundingClientRect(),ratio=W/stage.width
 function coords(node){
  const box=node.getBoundingClientRect()
  return [(box.x-stage.x)*ratio,(box.y-stage.y)*ratio,box.width*ratio,box.height*ratio]
 }
 const layers=[...root.querySelectorAll('.sceneCast .actorPlace')].map(node=>{
  const sprite=node.querySelector('img'), patch=node.querySelector('.facePatch')
  const piece={sprite,box:coords(sprite),dim:node.classList.contains('dim')}
  const url=patch&&getComputedStyle(patch).visibility==='visible'&&patch.style.backgroundImage.match(/url\(["']?([^"')]+)/)
  if(url){
   piece.face=new Image()
   piece.face.src=url[1]
   piece.crop=coords(patch)
   piece.slot=parseFloat(patch.style.backgroundPositionX)/100
  }
  return piece
 })
 await Promise.all(layers.filter(p=>p.face).map(p=>p.face.decode().catch(()=>{})))
 for(const p of layers){
  if(!p.sprite.naturalWidth)continue
  ctx.save()
  if(p.dim)ctx.filter='brightness(.68) saturate(.73)'
  ctx.drawImage(p.sprite,...p.box)
  if(p.face?.naturalWidth){
   const side=p.face.naturalHeight
   ctx.drawImage(p.face,(p.face.naturalWidth-side)*p.slot,0,side,side,...p.crop)
  }
  ctx.restore()
 }
 return shot
}

function drawPieces(ctx,shot,mesh,elapsed){
 const {cx,cy,pieces}=mesh
 ctx.clearRect(0,0,W,H)
 const spread=clamp(elapsed/162)
 const split=elapsed>=190
 if(!split)ctx.drawImage(shot,0,0)
 for(const p of pieces){
  const t=clamp((elapsed-190)/735-p.delay)
  if(t===1)continue
  ctx.save()
  if(split){
   ctx.globalAlpha=clamp((.93-t)*2.2)
   ctx.translate(p.x+p.vx*t,p.y+p.vy*t+1770*t*t)
   ctx.rotate(p.turn*t)
   ctx.scale(Math.cos(p.tilt*t)*(1+.17*t),1-.24*t)
   ctx.translate(-p.x,-p.y)
  }
  ctx.beginPath()
  for(const [x,y] of p.points)ctx.lineTo(x,y)
  ctx.closePath()
  if(split){
   ctx.save()
   ctx.clip()
   ctx.drawImage(shot,0,0)
   const glint=.1+.23*Math.pow(Math.cos(p.light*9+t*6),8)
   ctx.fillStyle='rgba(165,224,255,'+glint+')'
   ctx.fill()
   ctx.restore()
  }
  ctx.lineWidth=split?1.5:2
  ctx.strokeStyle='rgba(3,15,43,.6)'
  ctx.stroke()
  ctx.translate(-.8,-1)
  ctx.strokeStyle='rgba(217,249,255,'+(.66+.32*p.light)+')'
  ctx.lineWidth=.7+p.light*1.7
  ctx.stroke()
  ctx.restore()
 }
 if(spread<1){
  // Grow the fractures from the point of impact.
  ctx.save()
  ctx.beginPath()
  ctx.rect(0,0,W,H)
  ctx.arc(cx,cy,1040*spread,0,2*Math.PI)
  ctx.clip('evenodd')
  ctx.drawImage(shot,0,0)
  ctx.restore()
 }
 if(elapsed<460){
  const glow=ctx.createRadialGradient(cx,cy,0,cx,cy,165+elapsed*.9)
  glow.addColorStop(0,'#ecfbff')
  glow.addColorStop(.24,'#9de6ff83')
  glow.addColorStop(1,'#7cbfff00')
  ctx.globalAlpha=Math.sin(Math.PI*elapsed/460)*.86
  ctx.fillStyle=glow
  ctx.fillRect(0,0,W,H)
  ctx.globalAlpha=1
 }
}

export async function breakMirror(root,n,swap){
 const shot=await Promise.race([freeze(root).catch(()=>null),new Promise(ok=>setTimeout(()=>ok(null),175))])
 if(!shot){swap();return}
 const overlay=layer(), ctx=overlay.getContext('2d')
 if(!ctx){swap();return}
 overlay.className='mirrorBreak'
 overlay.setAttribute('aria-hidden','true')
 root.append(overlay)
 const mesh=fractureMesh(n+42)
 let changed=false,raf,timeout
 function enter(){
  if(!changed){changed=true;swap()}
 }
 try{
  await new Promise((resolve,reject)=>{
   const start=performance.now()
   function draw(now){
    try{
     const elapsed=Math.max(0,now-start)
     if(elapsed>=190)enter()
     if(elapsed>=1110){resolve();return}
     drawPieces(ctx,shot,mesh,elapsed)
     raf=requestAnimationFrame(draw)
    }catch(err){reject(err)}
   }
   timeout=setTimeout(resolve,1300)
   draw(start)
  })
 }finally{
  clearTimeout(timeout)
  cancelAnimationFrame(raf)
  overlay.remove()
  enter()
 }
}
