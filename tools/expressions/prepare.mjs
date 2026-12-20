// Export small face-only reference frames from an independent test game.
// The neural upscale step is optional and uses the game's own local graphics path.
import {existsSync} from 'node:fs'
import {boxes,roster,storyIds,original,crop,loadImage,png,file} from './art.mjs'

const port=Number(process.argv[2]||0)
if(port&&(!Number.isInteger(port)||port<1024||port>65535||port===8731))throw Error('Use an isolated test game port')
const endpoint='http://127.0.0.1:'+port
async function switchHD(enabled){
 const result=await fetch(endpoint+'/api/upscale',{method:'POST',headers:{'Content-Type':'application/json','X-Game':'reverie'},body:JSON.stringify({enabled})})
 if(!result.ok||(await result.json()).ready!==enabled)throw Error('Game GPU unavailable')
}
const order=[...storyIds,...Object.keys(roster).filter(id=>!storyIds.includes(id))]
if(port)await switchHD(true)
try{
 for(const [i,art] of order.entries()){
  const [cx,cy]=boxes[art],x=Math.round(cx)-80,y=Math.round(cy)-80
  if(!existsSync(file('source',art+'.png')))png('source/'+art+'.png',crop(await original(art),x,y,160))
  if(!port||existsSync(file('reference',art+'.png')))continue
  const response=await fetch(endpoint+'/upscale/'+art+'.png')
  if(!response.ok)throw Error('Missing portrait '+art)
  const hd=await loadImage(Buffer.from(await response.arrayBuffer()))
  if(hd.width!==2400||hd.height!==2400)throw Error('Unexpected portrait resolution')
  const face=crop(hd,2*x,2*y,320)
  png('reference/'+art+'.png',face)
  png('inputs/'+art+'.png',crop(face,0,0,320,512,'#8e9aa8'))
  if(i%20===0||i===order.length-1)console.log(i+1,art)
 }
}finally{
 if(port)await switchHD(false)
}
