// Only included by tests/preview.py. Walk the rendered controls.
import {initial} from './game.mjs'
const $=q=>document.querySelector(q)
const delay=n=>new Promise(resolve=>setTimeout(resolve,n))
async function wait(test,label){
 for(let i=0;i<120;i++){
  if(test())return
  await delay(30)
 }
 throw Error(label)
}
async function click(act){
 const q=($('.dialog')?'#modal ':'')+`[data-act="${act}"]`
 await wait(()=>$(q)&&!$(q).disabled,act)
 $(q).click()
 await delay(30)
}
const paths={
 home:[],gift:['gift'],settings:['settings'],missions:['missions'],outfit:['outfit'],quest:['go:quest'],
 locked:['go:quest','stage:9'],units:['go:units'],team:['go:team'],summon:['go:summon'],
 archive:['go:archive'],story:['go:quest','storyStage'],battle:['go:quest','fight'],
 action:['go:quest','fight','act:attack'],result:['go:quest','fight','autoBattle'],
 choice:['go:quest','storyStage'],resume:['resume'],draw:['gift','claim:gift','close','go:summon','draw:10']
}
async function steps(){
 const key=location.hash.slice(1)
 await wait(()=>$('.home'),'initial render')
 if(key==='retry'){
   await click('settings')
   const data=initial()
   data.stars=Array(169).fill(2)
   data.name='测试员'
   const transfer=new DataTransfer()
   transfer.items.add(new File([JSON.stringify(data)],'testing.json',{type:'application/json'}))
   const input=$('#file')
   input.files=transfer.files
   input.dispatchEvent(new Event('change',{bubbles:true}))
   await wait(()=>!!$('[data-act="replaceSave"]'),'import')
   await click('replaceSave')
   await click('go:quest')
   await click('fight')
   await click('speed')
   await click('autoBattle')
   await wait(()=>$('.dialog h2')?.textContent==='挑战结束','loss')
   await click('fight')
   await wait(()=>!!$('.enemyStatus')&&!$('.dialog'),'retry after loss')
   await click('autoBattle')
 }else if(key==='terminal'){
   await click('go:archive')
   const field=$('#search')
   field.value='100107008'
   field.dispatchEvent(new Event('input',{bubbles:true}))
   await click('read:quest/10007/100107008')
   await wait(()=>$('.reader'),'end-choice story')
   for(let i=0;i<300&&!$('.choice');i++)await click('advance')
   await click('answer:1')
   await wait(()=>$('.dialog h2')?.textContent==='本篇结束','episode ending on choice')
   await click('nextStory')
   await wait(()=>$('.readControls span')?.textContent.includes('100107009'),'next story')
 }else if(key==='checkpoint'){
   await click('go:quest')
   await click('stage:9')
   await click('storyStage')
   await wait(()=>$('.reader'),'locked story')
   await click('advance')
   await click('advance')
   await click('exitStory')
   await wait(()=>$('.stage'),'back to map')
 }else if(key==='reload'){
   await click('resume')
   await wait(()=>$('.readControls span')?.textContent.includes('01-10'),'locked bookmark')
   if(!$('.readBottom small').textContent.startsWith('2 /')) throw Error('lost line')
   await click('exitStory')
   if(!$('[data-act="fight"]').disabled)throw Error('locked stage opened')
 }else if(key==='ending'){
   await click('go:quest')
   await click('stage:0')
   await click('storyStage')
   await wait(()=>$('.reader'),'first story')
   for(let i=0;i<260&&!$('.dialog');i++){
     if($('.choice')){
       await click('answer:1')
       await wait(()=>!$('.choice'),'answer')
     }else await click('advance')
   }
   await wait(()=>$('.dialog h2')?.textContent==='本篇结束','story ending')
   await click('fight')
   await click('act:attack')
   await click('act:0')
   await wait(()=>$('.victory'),'skill to victory')
 }else if(key==='media'){
   if($('.tools .i-mute'))await click('sound')
   const clip=new Audio('/media/sound/bgm/bgm005.mp3')
   clip.preload='auto'
   clip.muted=true
   clip.play().catch(e=>{document.title=e.message})
   await wait(()=>clip.readyState>=2||clip.error,'mp3').catch(()=>{throw Error('audio state '+clip.readyState+' network '+clip.networkState+' ('+clip.duration+')')})
   if(clip.error)throw Error(clip.error.message)
   clip.pause()
   for(const a of ['go:archive','gallery:'])await click(a)
   for(let i=0;i<9;i++){
     if(i)await click('castPage:1')
     await Promise.all([...document.querySelectorAll('#game img')].map(im=>im.decode()))
   }
   await click('go:home')
   await click('settings')
   await click('sound')
   await click('close')
   if(!$('.tools .i-mute'))throw Error('stale sound switch')
 }else if(key==='smoke'){
   for(const a of ['gift','claim:gift','close','go:summon','draw:1','close','go:units','train','go:team','slot:1','assign:1014','go:archive','archive:event','page:1','archive:quest','fav:quest/10001/100101001','archive:favorite','read:quest/10001/100101001'])await click(a)
   await wait(()=>$('.reader'),'story')
   for(let i=0;i<25&&!$('.choice');i++) await click('advance')
   await click('answer:2')
   await wait(()=>!$('.choice'),'second branch')
   await click('history')
   await click('close')
   await click('exitStory')
   await click('resume')
   await wait(()=>$('.reader'),'resume')
   await click('skip')
   await click('skipYes')
   await click('exitStory')
   await click('go:quest')
   await click('stage:0')
   await click('fight')
   await click('speed')
   await click('autoBattle')
   await click('nextStage')
   await wait(()=>$('.stage h2').textContent==='空白的记忆','next stage')
 }else{
  for(const a of paths[key]||key.split(',')) await click(a)
  if(key==='choice')for(let i=0;i<25&&!$('.choice');i++)await click('advance')
  if(key==='result')await wait(()=>$('.victory'),'victory')
 }
 await delay(650)
 const outside=[]
 const game=$('#game').getBoundingClientRect()
 for(const b of document.querySelectorAll('button')){
  const r=b.getBoundingClientRect()
  if(!r.width||b.closest('.unitGrid,.log,.tasks,.wardrobe'))continue
  if(r.right>game.right+2||r.left<game.left-2||r.bottom>game.bottom+2||r.top<game.top-2)outside.push(b.dataset.act)
 }
 if(outside.length)throw Error('Out of bounds: '+outside.join())
 if($('#unsaved').textContent)throw Error($('#unsaved').textContent)
 document.body.dataset.test='passed'
}
async function report(value){
 await fetch('/report',{method:'POST',body:JSON.stringify({key:location.hash.slice(1),report:value})})
}
steps().then(()=>report('passed')).catch(e=>{
 const output=document.createElement('pre')
 output.style='position:fixed;inset:5px 10px auto;background:#a31;color:white;z-index:100'
 output.textContent='TEST ERROR '+e
 document.body.appendChild(output)
 document.body.dataset.test='failed'
 return report(String(e))
})
