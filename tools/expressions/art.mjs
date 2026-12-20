// Offline build utilities. Dependencies and all generated material stay in the sibling folder.
import {createRequire} from 'node:module'
import {readFileSync, writeFileSync, existsSync, mkdirSync} from 'node:fs'
import {resolve, dirname, join} from 'node:path'
import {fileURLToPath} from 'node:url'

export const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..')
export const lab=resolve(root,'../expression-lab')
export const {createCanvas,loadImage,Path2D}=createRequire(join(lab,'package.json'))('@napi-rs/canvas')
export const file=(...parts)=>join(lab,...parts)
export const read=(name,fallback)=>!existsSync(file(name))&&fallback!==undefined?fallback:JSON.parse(readFileSync(file(name),'utf8'))
export function write(name,bytes){
 const path=file(name)
 mkdirSync(dirname(path),{recursive:true})
 writeFileSync(path,bytes)
}
export const json=(name,data)=>write(name,JSON.stringify(data,null,1)+'\n')
export const png=(name,canvas)=>write(name,canvas.toBuffer('image/png'))
export const roster=read('roster.json')
export const boxes={...read('boxes.json'),...read('boxes.review.json',{})}
export const points={...read('points.json',{}),...read('points.review.json',{})}
export const moods=['smile','sad','anger','surprise','shy']
export const sum=items=>Object.values(items).reduce((a,b)=>a+b,0)
export const storyIds=Object.keys(roster).filter(art=>sum(roster[art].uses)>0)
 .sort((a,b)=>sum(roster[b].campaign)-sum(roster[a].campaign)||sum(roster[b].uses)-sum(roster[a].uses))
export const original=art=>loadImage(join(root,'../resources/download',roster[art].path))
export const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v))
export function canvas(w,h=w,color){
 const c=createCanvas(w,h)
 const ctx=c.getContext('2d')
 if(color){ctx.fillStyle=color;ctx.fillRect(0,0,w,h)}
 ctx.imageSmoothingEnabled=true
 ctx.imageSmoothingQuality='high'
 return ctx
}
export function crop(image,x,y,size,resolution=size,background){
 const ctx=canvas(resolution,resolution,background)
 ctx.drawImage(image,x,y,size,size,0,0,resolution,resolution)
 return ctx.canvas
}
export function label(ctx,text,x,y,color='#bed4df',size=13){
 ctx.fillStyle=color
 ctx.font=size+'px "Consolas",monospace'
 ctx.fillText(text,x,y)
}
