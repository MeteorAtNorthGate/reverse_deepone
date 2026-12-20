// Form tiny transparent face stamps. Occluders and the rest of the card remain original.
import {parseArgs} from 'node:util'
import {pathToFileURL} from 'node:url'
import {existsSync,readFileSync} from 'node:fs'
import {file,canvas,png,loadImage,json,read,clamp,roster,storyIds,moods} from './art.mjs'
import {locate,obstruction,radial} from './geometry.mjs'

export const native=128
export const cell=2*native
const pixels=ctx=>ctx.getImageData(0,0,cell,cell).data
const color=(p,i)=>[p[i],p[i+1],p[i+2]]
const dist=(p,q)=>Math.max(...p.map((x,k)=>Math.abs(x-q[k])))
const blend=(p,q,t)=>p.map((v,j)=>v+(q[j]-v)*t)
const median=list=>list.sort((a,b)=>a-b)[list.length>>1]||0
const smooth=t=>(t=clamp(t),t*t*(3-2*t))
const luminance=([r,g,b])=>r*.27+g*.58+b*.15

function sample(image){
 const ctx=canvas(cell)
 ctx.drawImage(image,image.width*.1,image.height*.1,image.width*.8,image.height*.8,0,0,cell,cell)
 return pixels(ctx)
}
function masks(g,mood){
 const eyes=canvas(cell),mouth=canvas(cell),cheeks=canvas(cell),irises=canvas(cell)
 for(const ctx of [eyes,mouth,cheeks,irises])ctx.scale(2,2)
 const m=g.mouth
 for(const e of g.eyes){
  if(!e.visible)continue
  const {x,y,w,h}=e
  const wide=mood==='smile'||mood==='surprise'
  radial(eyes,x,y,w*.68+5,h*.76+5.4,'white',wide?.79:.67,g.angle)
  if(mood!=='smile')radial(irises,x,y,w*.59,h*.62,'white',.62,g.angle)
  if(mood==='anger'||mood==='sad')
   radial(eyes,x+Math.sin(g.angle)*(h*.45+4),y-Math.cos(g.angle)*(h*.45+4),w*.68+3,6.5,'white',.77,g.angle)
  const offset=h*.67+4
  radial(cheeks,x-Math.sin(g.angle)*offset,y+Math.cos(g.angle)*offset,
          Math.max(w*.82,16),8,'white',.4,g.angle)
 }
 if(m.visible){
  const a=Math.max(13,m.w*.79+3.2),b=Math.max(9.5,m.h*.8+3)
  radial(mouth,m.x,m.y,a,Math.min(b,m.space*1.1),'white',.75,g.angle)
 }
 if(g.id==='190504')radial(cheeks,60,78,26,8,'white',.2,g.angle)
 return [pixels(eyes),pixels(mouth),pixels(cheeks),pixels(irises)]
}

export async function source(id){
 const geometry=locate(id)
 const original=await loadImage(file('reference',id+'.png'))
 const plain=sample(original)
 // A high-quality drawImage can filter even a 1:1 copy. A coverage mask
 // must survive the copy at exactly the painted alpha for every pixel.
 const mask=obstruction(geometry).getContext('2d')
 return {geometry,plain,protected:pixels(mask),original}
}

// Compensate for the small exposure and hue drift introduced by the VAE. Only
// use unedited, mostly opaque facial pixels as the reference, never the mouth.
function balance(g,before,after,protect,eyes,mouth){
 const offsets=[[],[],[]],skin=[[],[],[]]
 const m=g.mouth
 for(let y=-11;y<6;y++)for(let x=-18;x<=18;x++){
  const i=4*(Math.round((m.y+y)*2)*cell+Math.round((m.x+x)*2))
  if(before[i+3]<254||protect[i+3]>32||eyes[i+3]>90||before[i]<90)continue
  for(let k=0;k<3;k++){
   skin[k].push(before[i+k])
   if(mouth[i+3]<64)offsets[k].push(before[i+k]-after[i+k])
  }
 }
 return {adjust:offsets.map(values=>clamp(median(values),-19,19)),skin:skin.map(median)}
}

export function patch(src,mood,generated,guide,recipe={}){
 const {geometry:g,plain,protected:held}=src
 const [eyes,mouth,cheeks,irises]=masks(g,mood)
 const model=sample(generated),sketch=sample(guide)
 const {adjust,skin}=balance(g,plain,model,held,eyes,mouth)
 const ctx=canvas(cell),stamp=ctx.createImageData(cell,cell)
 const result=stamp.data
 const isSmile=mood==='smile',isShy=mood==='shy'
 const eyeMix=recipe.eyes??1,lipMix=recipe.mouth??1,cheekMix=recipe.cheeks??.6
 for(let i=0;i<result.length;i+=4){
  const a=i+3
  if(held[a]===255||plain[a]<224||(!eyes[a]&&!mouth[a]&&!cheeks[a]))continue
  const before=color(plain,i),hint=color(sketch,i)
  const fresh=color(model,i).map((v,j)=>clamp(v+adjust[j]*smooth(v/170),0,255))
  const eye=eyes[a]/255,lip=mouth[a]/255,blush=cheeks[a]/255
  const isSkin=smooth((82-dist(before,skin))/48)
  const active=Math.max(eye,lip)
  const influence=Math.max(blush*isSkin*(isShy?1:.7),active)
  if(influence<=.005)continue
  let modelWeight=active>.35?(lip>eye?lipMix:eyeMix):cheekMix
  // Preserve the hue of each iris independently, including heterochromia.
  // The guide already contains the slight enlargement for surprise.
  if(irises[a]){
   const sat=Math.max(...hint)-Math.min(...hint)
   const iris=irises[a]/255
   const factor=iris*smooth((sat-12)/40)
   const diff=luminance(fresh)-luminance(hint)
   for(let k=0;k<3;k++)fresh[k]+=factor*(hint[k]+clamp(diff,-42,42)-fresh[k])
   modelWeight*=1-.45*iris
  }
  // Suppress spurious lines and dark dots the model sometimes adds to the
  // empty space on the cheeks. Keep the painted lashes, tears and blush.
  if(lip<.3&&isSkin&&eye<.91){
   const mark=smooth((luminance(hint)-luminance(fresh)-25)/48)
   modelWeight*=1-mark*isSkin*smooth((95-dist(hint,skin))/40)
  }
  let rgb=blend(hint,fresh,modelWeight)
  if(g.id==='190504'&&isShy&&lip<.5)rgb=blend(rgb,[248,96,107],.37*blush*isSkin)
  let alpha=influence*(1-held[a]/255)*smooth((plain[a]-224)/24)
  if(!isSmile&&lip<.5&&eye<.75&&!isSkin)alpha*=.45
  alpha*=smooth((dist(before,rgb)-2)/12)
  if(alpha<.01)continue
  result[i]=rgb[0];result[i+1]=rgb[1];result[i+2]=rgb[2];result[a]=Math.round(alpha*255)
 }
 ctx.putImageData(stamp,0,0)
 return ctx.canvas
}

export const selection=JSON.parse(readFileSync(new URL('selection.json',import.meta.url),'utf8'))

export function selected(config,id,mood){
 const recipes=config.overrides||{}
 return {set:config.set,...config.base,...config[mood],...recipes[id],...recipes[id+'-'+mood]}
}

export async function assemble(id,config){
 const src=await source(id)
 const strip=canvas(moods.length*cell,cell)
 const sources=[]
 for(const [k,mood] of moods.entries()){
  const stem=id+'-'+mood
  const recipe=selected(config,id,mood)
  const model=file('candidates',recipe.set||config.set,stem+'.png')
  const guide=await loadImage(file('guides',stem+'.png'))
  if(!existsSync(model)&&!config.draft)throw Error('Missing candidate '+model)
  const generated=config.draft?guide:await loadImage(model)
  const stamp=patch(src,mood,generated,guide,recipe)
  strip.putImageData(stamp.getContext('2d').getImageData(0,0,cell,cell),k*cell,0)
  sources.push(recipe.set||config.set)
 }
 return {src,strip:strip.canvas,sources}
}

if(import.meta.url===pathToFileURL(process.argv[1]).href){
 const {values:a}=parseArgs({options:{config:{type:'string'},ids:{type:'string'},draft:{type:'boolean'}}})
 const config=a.config?read(a.config):{...selection}
 config.draft=a.draft
 const prefix=a.draft?'draft':'export'
 const strips={},sources={}
 for(const id of [...storyIds,...Object.keys(roster).filter(id=>!storyIds.includes(id))]){
  if(a.ids&&!a.ids.split(',').includes(id))continue
  const result=await assemble(id,config)
  png(prefix+'/'+id+'.png',result.strip)
  strips[id]=[result.src.geometry.x,result.src.geometry.y,native,moods]
  sources[id]=result.sources
 }
 if(!a.ids){
  json(prefix+'/index.json',{version:1,strips})
  json(prefix+'-sources.json',sources)
 }
 console.log(Object.keys(strips).length,'strips in',prefix)
}
