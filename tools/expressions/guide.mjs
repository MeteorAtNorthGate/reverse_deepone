// Very small source faces get an explicit expression sketch to guide img2img.
// Coordinates are in the original 128px face crop, even on the 512px model input.
import {Path2D,clamp,canvas,loadImage,file,png,roster,moods} from './art.mjs'
import {locate,obstruction,ellipse,radial,withRotation} from './geometry.mjs'
import {pathToFileURL} from 'node:url'

const ink=(v,a=1)=>'rgba('+v.map(c=>Math.round(clamp(c,0,255))).join(',')+','+a+')'
const mix=(a,b,t)=>a.map((x,i)=>(1-t)*x+t*b[i])
const sum=rgb=>rgb[0]*.27+rgb[1]*.58+rgb[2]*.15
function palette(origin,g){
 const {data}=origin.getImageData(0,0,512,512)
 const sample=(u,v)=>{
  const x=clamp(Math.round((16+u)*3.2),0,511),y=clamp(Math.round((16+v)*3.2),0,511)
  const off=(y*512+x)*4
  return [data[off],data[off+1],data[off+2]]
 }
 const colors=(x,y,rx,ry)=>{
  const pixels=[]
  for(let i=-rx;i<=rx;i+=.75)for(let j=-ry;j<=ry;j+=.75){
   const q=sample(x+i,y+j)
   if((i/rx)**2+(j/ry)**2<=1)pixels.push(q)
  }
  return pixels.sort((a,b)=>sum(a)-sum(b))
 }
 const at=(a,f)=>a[Math.min(a.length-1,Math.floor(a.length*f))]
 const {mouth:m,eyes}=g
 let skin=at(colors(m.x,m.y,9,5),.79)
 if(!m.visible)skin=at(colors(...g.p[23].slice(0,2),9,5),.83)
 if(g.id==='101502')skin=at(colors(59,77,6,4),.54)
 const lashes=eyes.map(e=>at(colors(e.x,e.y-e.h*.3,e.w*.48,4),.07))
 return {skin,lashes}
}
function draw(ctx,path,fill,stroke='',lineWidth=.6){
 const p=new Path2D(path)
 if(fill){ctx.fillStyle=fill;ctx.fill(p)}
 if(stroke){ctx.lineWidth=lineWidth;ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle=stroke;ctx.stroke(p)}
}
function drawMouth(ctx,g,mood,skin){
 const m=g.mouth
 if(!m.visible)return
 const inkColor=ink(mix(skin,[85,24,40],.67))
 const inner=ink(mix(skin,[159,53,62],.84))
 const tongue=ink(mix(skin,[250,120,130],.75))
 const scale=clamp(g.span/42,.8,1.22)
 const scaleY=clamp(m.space/13,.52,1.08)
 withRotation(ctx,m.x,m.y,g.angle,()=>{
  radial(ctx,0,0,Math.max(m.w*.82+2,9),Math.max(m.h*.8+2,4.4),ink(skin),.73)
  ctx.scale(scale,scaleY)
  if(mood==='smile'){
   draw(ctx,'M-9 -3.5 Q0 -.8 9 -3.5 Q7 5 0 6 Q-6.7 5 -9 -3.5',inner,inkColor,.68)
   draw(ctx,'M-6 1.6Q0 -.7 6 1.6Q0 9 -6 1.6',tongue)
   draw(ctx,'M-8.6 -3.1Q0 -.9 8.6 -3.1Q0 1.2 -8.6 -3.1','#fffdf8')
  }else if(mood==='sad'){
   draw(ctx,'M-6 1 Q-2 -1.8 .2 -.8Q3 -1.8 6 .9','',inkColor,1.05)
   draw(ctx,'M-2 1.1 Q0 1.6 2 1.1','',ink([190,112,116],.54))
  }else if(mood==='anger'){
   draw(ctx,'M-7.2 1.6Q-3.5 -.3 -1 -1.2Q2 -1.8 7 1.3','',inkColor,1.5)
  }else if(mood==='surprise'){
   ellipse(ctx,0,0,4.8,6.15,inkColor)
   ellipse(ctx,0,.25,4.15,5.32,inner)
   draw(ctx,'M-4 .6 Q0 -.7 4 .6 C4 7 -4 7 -4 .6',tongue)
  }else if(mood==='shy'){
   draw(ctx,'M-5 0Q-4 -1.3 -2 -.3Q-.8 .4 0 -.3Q1.2 -1 2.9 .1 Q4 1 5 -.5','',inkColor,.89)
  }
 })
}
function drawEye(ctx,base,g,e,mood,skin,lash){
 if(!e.visible)return
 const {w,h,x,y}=e
 const dark=mix(lash,[38,13,29],.38)
 const d=e.i?-1:1
 withRotation(ctx,x,y,g.angle,()=>{
  ctx.scale(d,1)
  if(mood==='smile'){
   // Closed eyelid, preserving the outward lash direction on each side.
   radial(ctx,0,0,w*.77+1,h*.76+2.3,ink(skin),.81)
   ctx.scale(w/20,clamp(h/15,.75,1.25))
   draw(ctx,'M-13 -1 Q-10 .6 -8 -.5 Q-1 -6 10.5 2 Q-.7 -2.9 -8 2.4 L-11 3 L-10 1.4Z',ink(dark))
   draw(ctx,'M-9 -.2 L-11.1 -2.3L-8.1 -.3M-10 0L-13.3 -.5L-10.1 1.3',ink(dark))
   draw(ctx,'M-7 -4.7Q-2 -7.1 3 -4.8','',ink(dark,.42),.7)
  }else if(mood==='surprise'){
   ctx.save()
   ctx.beginPath();ctx.ellipse(0,0,w*.7+1,h*.8+2,0,0,Math.PI*2);ctx.clip()
   ctx.scale(d*1.085,1.15);ctx.rotate(-g.angle)
   ctx.drawImage(base,-x-16,-y-16,160,160)
   ctx.restore()
  }else if(mood==='anger'||mood==='sad'||mood==='shy'){
   const a=mood==='anger'?1:-1
   const lift=mood==='anger'?2.6:4
   ctx.save()
   ctx.translate(0,-h*.41-lift)
   ctx.scale(w/20,1)
   if(mood!=='shy'){
    ctx.rotate(a*.36)
    draw(ctx,'M-12 -.4 Q-4 -1.7 12 0 L12 2 Q0 .2 -12 -.4',ink(dark,.94))
   }
   ctx.restore()
   if(mood==='sad'){
    ellipse(ctx,-w*.25,h*.53,2.9,1.25,'rgba(244,252,255,.93)')
    ellipse(ctx,-w*.36,h*.58,1.35,2.2,'rgba(151,199,245,.92)')
    ellipse(ctx,-w*.38,h*.61,.85,1.15,'white')
   }
  }
  const amount={smile:.18,shy:.5,sad:.16,anger:.12,surprise:.08}[mood]
  radial(ctx,0,h*.75+2.2,w*.79,6.5,ink([249,79,97],amount),.12)
  if(mood==='shy')for(let j=-2;j<=2;j++){
   ctx.beginPath();ctx.moveTo(j*2.5-1.1,h*.75+4.3);ctx.lineTo(j*2.5+.4,h*.75+.5)
   ctx.strokeStyle='rgba(212,87,101,.57)';ctx.lineWidth=.58;ctx.stroke()
  }
 })
}

export function makeGuide(image,g,mood){
 const ctx=canvas(512),base=canvas(512)
 ctx.drawImage(image,0,0)
 base.drawImage(image,0,0)
 const {skin,lashes}=palette(base,g)
 ctx.setTransform(3.2,0,0,3.2,51.2,51.2)
 for(const e of g.eyes)drawEye(ctx,image,g,e,mood,skin,lashes[e.i])
 drawMouth(ctx,g,mood,skin)
 ctx.resetTransform()
 const keep=canvas(512)
 keep.drawImage(obstruction(g),51.2,51.2,409.6,409.6)
 keep.globalCompositeOperation='source-in'
 keep.drawImage(base.canvas,0,0)
 ctx.drawImage(keep.canvas,0,0)
 return ctx.canvas
}
export function modelMask(g){
 const ctx=canvas(512,512,'black')
 ctx.setTransform(3.2,0,0,3.2,51.2,51.2)
 for(const e of g.eyes){
  if(e.visible)radial(ctx,e.x,e.y,e.w*.69+7,e.h*.78+10,'white',.78,g.angle)
 }
 const m=g.mouth
 if(m.visible)radial(ctx,m.x,m.y,Math.max(18,m.w+4),Math.max(12,m.h+5),'white',.76,g.angle)
 return ctx.canvas
}
export async function generateGuides(id){
 const g=locate(id)
 const img=await loadImage(file('inputs',id+'.png'))
 png('protected/'+id+'.png',obstruction(g))
 png('masks/'+id+'.png',modelMask(g))
 for(const mood of moods)png('guides/'+id+'-'+mood+'.png',makeGuide(img,g,mood))
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){
 const ids=process.argv.slice(2)
 for(const id of ids.length?ids:Object.keys(roster))await generateGuides(id)
}
