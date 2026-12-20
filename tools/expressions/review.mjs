// Contact sheets from the exact alpha layers, not raw diffusion outputs.
import {parseArgs} from 'node:util'
import {readFileSync} from 'node:fs'
import {byId} from '../../web/game.mjs'
import {file,canvas,label,loadImage,moods,roster,storyIds,png,read,sum,write} from './art.mjs'
import {hasObstruction} from './geometry.mjs'
import {cell} from './assemble.mjs'

const {values:a}=parseArgs({options:{
 source:{type:'string',default:'export'},ids:{type:'string'},tag:{type:'string',default:'final'},
 size:{type:'string',default:'132'},rows:{type:'string',default:'8'}
}})
const size=Number(a.size),rows=Number(a.rows)
const ids=a.ids?.split(',')||[...storyIds,...Object.keys(roster).filter(id=>!storyIds.includes(id))]
if(!/^[a-zA-Z0-9_-]+$/.test(a.tag)||!/^[a-zA-Z0-9_-]+$/.test(a.source)
  ||size<64||size>512||rows<1||rows>24)throw Error('Incorrect review settings')
for(let i=0;i<ids.length;i+=rows){
 const group=ids.slice(i,i+rows)
 const ctx=canvas(size*6+80,size*group.length+29,'#0c1929')
 for(const [j,m] of ['original',...moods].entries())label(ctx,m,80+j*size+8,20,'#f0d7ac',15)
 for(const [k,id] of group.entries()){
  const src=await loadImage(file('reference',id+'.png'))
  const strip=await loadImage(file(a.source,id+'.png'))
  label(ctx,id,7,29+size*(k+.48),'#f4e0ce',16)
  for(let col=0;col<=moods.length;col++){
   const tile=canvas(cell,cell,'#49617a')
   tile.drawImage(src,-32,-32)
   if(col)tile.drawImage(strip,(col-1)*cell,0,cell,cell,0,0,cell,cell)
   ctx.drawImage(tile.canvas,12,12,cell-24,cell-24,80+size*col,29+k*size,size-1,size-1)
  }
 }
 png('review/'+a.tag+'-'+String(i/rows+1).padStart(2,'0')+'.png',ctx.canvas)
}

if(!a.ids&&a.source==='export'){
 const {strips}=read('export/index.json')
 const rows=ids.map(id=>{
  const {aliases=[],uses,campaign}=roster[id]
  const name=byId[id.slice(0,4)]?.name||aliases[0]||id
  return {id,name,aliases,uses,total:sum(uses),main:sum(campaign),mask:hasObstruction(id),
          x:strips[id][0],y:strips[id][1]}
 })
 const html=readFileSync(new URL('inspector.html',import.meta.url),'utf8')
 const data=JSON.stringify(rows).replaceAll('<','\\u003c')
 write('index.html',html.replace('<!--PORTRAITS-->',()=>data))
 console.log('Offline inspector ready for',rows.length,'portraits in expression-lab/index.html')
}
