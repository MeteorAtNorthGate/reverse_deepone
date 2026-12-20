import {roster,boxes,points,storyIds,original,canvas,label,png} from './art.mjs'
const marked=process.argv.includes('--points')
const list=[...storyIds,...Object.keys(roster).filter(id=>!storyIds.includes(id))]
for(let page=0;page<list.length;page+=80){
 const ids=list.slice(page,page+80)
 const stride=126, row=142, cols=10
 const ctx=canvas(stride*cols,Math.ceil(ids.length/cols)*row,'#101929')
 for(const [i,id] of ids.entries()){
  const [x,y]=boxes[id]
  const image=await original(id)
  const x0=Math.round(x)-62,y0=Math.round(y)-65
  const dx=i%cols*stride,dy=Math.floor(i/cols)*row
  ctx.fillStyle='#657281';ctx.fillRect(dx,dy,124,121)
  ctx.drawImage(image,x0,y0,124,121,dx,dy,124,121)
  if(marked)for(const [px,py,c] of points[id]){
   ctx.fillStyle=c>.55?'#41fbd3':'#ffd14e'
   ctx.beginPath();ctx.arc(px-x0+dx,py-y0+dy,1.2,0,Math.PI*2);ctx.fill()
  }
  label(ctx,id+' '+(Object.keys(roster[id].campaign).length?'main':''),dx+5,dy+136)
 }
 png('review/'+(marked?'points':'faces')+'-'+(1+page/80)+'.png',ctx.canvas)
}
