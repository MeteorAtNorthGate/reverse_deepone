// Offline artwork authoring only. All HTTP traffic stays on the private loopback runner.
import {readFileSync,existsSync,renameSync} from 'node:fs'
import {parseArgs} from 'node:util'
import {file,write,json,read,moods,roster,storyIds} from './art.mjs'

const {values:arg}=parseArgs({options:{
 set:{type:'string'},ids:{type:'string'},moods:{type:'string'},seed:{type:'string',default:'37'},
 strength:{type:'string',default:'0.49'},steps:{type:'string',default:'14'},
 mask:{type:'boolean'},original:{type:'boolean'},story:{type:'boolean'},all:{type:'boolean'}
}})
const profile={model:'anima-turbo-v1.2',steps:Number(arg.steps),seed:Number(arg.seed),
 strength:Number(arg.strength),mask:!!arg.mask,original:!!arg.original,revision:1}
const order=[...storyIds,...Object.keys(roster).filter(id=>!storyIds.includes(id))]
const ids=arg.all?order:arg.ids?.split(',')||[]
const wanted=arg.moods?.split(',')||moods
if(!/^[a-z0-9_-]{1,40}$/i.test(arg.set||'')||!ids.length||ids.some(id=>!order.includes(id))
 ||wanted.some(m=>!moods.includes(m))||!Number.isInteger(profile.steps)||profile.steps<1||profile.steps>60
 ||!Number.isInteger(profile.seed)||!(profile.strength>0&&profile.strength<=1))throw Error('Use --set name and --ids 100103,101405 or --all')
const descriptions={
 smile:'bright joyful smile, closed eyes, happy closed eyelids, open mouth, laughing, cheerful',
 sad:'sad, worried eyebrows, downturned mouth, small tears welling up, troubled expression',
 anger:'angry, furrowed eyebrows, glaring, frown, intense determined expression, closed mouth',
 surprise:'surprised, eyes wide open, raised eyebrows, small round open mouth, astonished',
 shy:'embarrassed, blushing, blush marks on cheeks, averted eyes, looking to the side, shy smile'
}
const features={
 100103:'red hair, green eyes, twintails, white hair ribbons',
 100102:'red hair, green eyes, twintails, white hair ribbons',
 101405:'burgundy hair, red eyes',
 101403:'burgundy hair, red eyes, red flower',
 100203:'blue hair, purple eyes',100303:'ash blonde hair, golden eyes',
 104205:'white hair, green eyes',104304:'brown hair, red eyes',
 100902:'silver hair, blue eyes, dark eyepatch over one eye',101703:'olive hair, hair over one eye',
 191804:'blonde hair covering one eye',180304:'hair over one eye, silver hair',
 190504:'dark hair completely covering both eyes, eyes hidden by bangs',
 180804:'dark blue hair, purple eyes, mouth hidden behind white scarf',
 100802:'silver hair, glasses',101102:'brown hair, glasses',102502:'silver hair, glasses',
 101002:'dark skin, purple hair, purple eyes',192004:'blonde hair, green eyes'
}
function prompt(id,mood){
 const subject=id==='192004'?'1boy':'1girl'
 return ['masterpiece, best quality, safe',subject,'solo, anime screencap, extreme close-up, face focus',
  features[id],descriptions[mood],'visual novel illustration, clean fine lineart, soft cel shading, detailed face, simple background'].filter(Boolean).join(', ')
}
const root='candidates/'+arg.set
const prior=read(root+'/settings.json',null)
const settings={profile,descriptions,features}
if(prior&&JSON.stringify(prior)!==JSON.stringify(settings))throw Error('Choose a new --set for new settings')
json(root+'/settings.json',settings)
let key
const start=Date.now()
let count=0
function b64(path){return readFileSync(file(path)).toString('base64')}
function valid(data){
 return data.length>32&&data.toString('ascii',1,4)==='PNG'&&data.readUInt32BE(16)===512&&data.readUInt32BE(20)===512
}
for(const id of ids){
 for(const mood of wanted){
  if(arg.story&&!roster[id].uses[mood])continue
  const stem=id+'-'+mood
  const target=root+'/'+stem+'.png'
  if(existsSync(file(target))&&valid(readFileSync(file(target))))continue
  key??=readFileSync(file('runner.key'),'utf8').trim()
  const body={prompt:prompt(id,mood),negative_prompt:'photo, text, watermark, extra face, low quality',
   sampler_name:'Euler',cfg_scale:1,steps:profile.steps,width:512,height:512,batch_size:1,
   denoising_strength:profile.strength,seed:Number(id)*1000+profile.seed,
   init_images:[b64(profile.original?'inputs/'+id+'.png':'guides/'+stem+'.png')]}
  if(profile.mask)body.mask=b64('masks/'+id+'.png')
  const response=await fetch('http://127.0.0.1:18746/sdapi/v1/img2img',{
    method:'POST',headers:{'Content-Type':'application/json','X-Api-Key':key},
    body:JSON.stringify(body),signal:AbortSignal.timeout(180000),redirect:'error'
  })
  if(!response.ok)throw Error('Local runner '+response.status+' for '+stem+': '+(await response.text()).slice(0,210))
  const answer=await response.json()
  if(!answer.images?.[0])throw Error('No output for '+stem)
  const data=Buffer.from(answer.images[0].split(',').at(-1),'base64')
  if(!valid(data))throw Error('Unexpected generated image for '+stem)
  write(target+'.pending',data)
  renameSync(file(target+'.pending'),file(target))
  if(++count===1||count%10===0)console.log(stem,count,((Date.now()-start)/1000).toFixed(1)+'s')
 }
}
console.log('Completed',count,'images in',root,((Date.now()-start)/1000).toFixed(1)+'s')
