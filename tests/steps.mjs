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
 if(key.startsWith('face')){
  const patch='.heroPlace .facePatch'
  const moods=()=>[...document.querySelectorAll('.sceneCast .facePatch')].map(el=>el.dataset.mood).join(',')
  function checkMoods(list){ if(moods()!==list)throw Error('Expected '+list+', found '+moods()) }
  if(!$(patch))throw Error('Install the test expression set')
  await click('settings')
  if($('#game').classList.contains('noExpressions'))await click('expressions')
  if(!$('#game').classList.contains('reduced'))await click('motion')
  const speed=$('[data-option="speed"]')
  speed.value='0'
  speed.dispatchEvent(new Event('input',{bubbles:true}))
  if(key==='faceSettings'||key==='faceHd'){
    await wait(()=>$('.qualityRow')?.dataset.quality!=='checking','probing')
    if($('.qualityRow').dataset.quality!=='on')await click('upscale')
    await wait(()=>$('.hero').naturalWidth===2400,'HD home')
  }
  if(key!=='faceSettings')await click('close')
  if(key==='faceInterlude'||key==='faceInterludeAuto'){
    await click('go:archive')
    await click('archive:event')
    const query=$('#search')
    query.value='20198/1042404'
    query.dispatchEvent(new Event('input',{bubbles:true}))
    await click('read:event/20198/1042404')
    await wait(()=>$('.sceneCast.interlude'),'opening tableau')
    checkMoods('smile,normal,normal,shy')
    if(!$('.textbox').hidden)throw Error('Early dialogue')
    if(key==='faceInterludeAuto'){
      await click('settings')
      await delay(1100)
      checkMoods('smile,normal,normal,shy')
      await click('close')
      await wait(()=>moods()==='normal,shy,normal,shy','timed second shot')
      await click('advance')
      checkMoods('normal,normal,shy')
      await wait(()=>!$('.sceneCast.interlude')&&$('#words').textContent,'first line')
      if(!$('.readBottom small').textContent.startsWith('1 / 45'))throw Error('Changed dialogue indices')
      await click('advance')
      await click('prev')
      if($('.interlude'))throw Error('History replayed the lead-in')
      await click('exitStory')
      await click('go:home')
      await click('resume')
      await wait(()=>$('#words')?.textContent,'resume at line 1')
      if($('.interlude'))throw Error('Resuming replayed the lead-in')
    }else{
      await click('advance')
      checkMoods('normal,shy,normal,shy')
    }
  }else if(key==='faceHome'||key==='faceTimeout'){
    const bounds=$('.hero').getBoundingClientRect()
    await click('talk')
    if($(patch).dataset.mood!=='smile'||getComputedStyle($(patch)).visibility!=='visible')throw Error('smile missing')
    if(key==='faceTimeout'){
      await click('talk')
      if($(patch).dataset.mood!=='surprise')throw Error('second reaction missing')
      await wait(()=>$(patch).dataset.mood==='normal','home reaction timeout')
    }
    if($('.hero').getBoundingClientRect().x!==bounds.x)throw Error('Home portrait moved')
  }else if(key.startsWith('faceGallery')||key==='faceHd'){
    await click('go:archive')
    await click('gallery:')
    const role=key.split('-')[1]
    if(role){
      const input=$('#castFilter')
      input.value=role
      input.dispatchEvent(new Event('input',{bubbles:true}))
      await click('portrait:'+role)
    }
    await click('showFaces')
    if(key.split('-')[2]){
      const art=key.split('-')[2]
      await click('faceArt:'+art)
      if(![...document.querySelectorAll('.faceGrid img')].every(im=>im.dataset.art===art)
        ||!$('.faceGrid .facePatch').style.backgroundImage.includes('/faces/'+art+'-'))throw Error('wrong outfit')
    }
    const images=[...document.querySelectorAll('.faceGrid img')]
    if(images.length!==6||document.querySelectorAll('.faceGrid .facePatch:not([data-mood=normal])').length!==5)throw Error('missing faces')
    if(key==='faceHd')await wait(()=>images.every(im=>im.naturalWidth===2400),'HD samples')
    await Promise.all(images.map(im=>im.decode()))
  }else if(key==='faceReload'){
    await click('resume')
    await wait(()=>$('.sceneCast'),'resume')
    checkMoods('sad,normal')
  }else if(key!=='faceSettings'){
    await click('go:quest')
    await click('stage:0')
    await click('storyStage')
    await wait(()=>$('.sceneCast'),'entrance')
    checkMoods('normal,normal')
    await click('advance')
    await click('advance')
    checkMoods('normal,smile')
    const right=$('.actorPlace:last-child .facePatch')
    await click('settings')
    await click('expressions')
    if(getComputedStyle(right).visibility!=='hidden')throw Error('switch did not hide changes')
    if(key!=='faceOff')await click('expressions')
    await click('close')
    if(key!=='faceOff'&&getComputedStyle(right).visibility!=='visible')throw Error('switch did not restore changes')
    if(key==='faceBranch'){
      await click('advance')
      await click('advance')
      checkMoods('normal,normal')
      await click('prev')
      checkMoods('normal,smile')
      for(let i=0;i<8&&!$('.choice');i++)await click('advance')
      checkMoods('surprise,normal')
      await click('answer:1')
      await wait(()=>!$('.choice'),'first answer')
      await click('advance')
      checkMoods('surprise,smile')
      await click('history')
      await click('line:6')
      await click('answer:2')
      await wait(()=>!$('.choice'),'new answer')
      await click('advance')
      checkMoods('sad,normal')
    }
  }
 }else if(key.startsWith('hd')){
  const quality=()=>$('.qualityRow')?.dataset.quality
  const size=async(selector,width)=>{
   await wait(()=>$(selector)?.naturalWidth===width,selector+' expected '+width)
   await $(selector).decode()
   if($(selector).naturalHeight!==width)throw Error('wrong height')
  }
  if(key==='hdReload'){
    await size('.hero',2400)
    await click('settings')
    if(quality()!=='on')throw Error('switch did not persist')
  }else{
    if(!$('#game').classList.contains('reduced')){
      await click('settings')
      await click('motion')
      await click('close')
    }
    const art=key.startsWith('hdAsaka')?'100102':'101403'
    for(let i=0;i<4&&$('.hero').dataset.art!==art;i++)await click('partner:1')
    await wait(()=>$('.hero').dataset.art===art,'test character')
    const x=$('.hero').getBoundingClientRect()
    await click('settings')
    await wait(()=>quality()!=='checking','probe')
    if(quality()==='on')await click('upscale')
    await size('.hero',1200)
    if(!key.endsWith('Off')){
      await click('upscale')
      if(key==='hdFallback'){
        await wait(()=>quality()==='error','fallback')
        await size('.hero',1200)
      }else{
        await wait(()=>quality()==='on','GPU probe')
        await size('.hero',2400)
        if(!$('.qualityRow small').textContent.includes('cuDNN'))throw Error('cuDNN status missing')
      }
    }
    if(!['hdSettings','hdFallback'].includes(key))await click('close')
    const y=$('.hero').getBoundingClientRect()
    if(Math.abs(x.x-y.x)>.5||Math.abs(x.y-y.y)>.5||x.width!==y.width)throw Error('portrait moved')
    if(key==='hdGallery'){
      await click('go:archive')
      await click('gallery:')
      await click('portrait:1002')
      await click('portrait:1003')
      await size('.castArt .sprite',2400)
      await size('.castTiles .sprite',1200)
      await click('settings')
      await click('upscale')
      await click('close')
      await size('.castArt .sprite',1200)
    }
    if(key==='hdCampaign'){
      const group=async(selector,count)=>{
        await wait(()=>{
          const images=[...document.querySelectorAll(selector)]
          return images.length===count&&images.every(img=>img.naturalWidth===2400)
        },'upscaled group '+selector)
      }
      await click('go:units')
      await size('.unitArt .sprite',2400)
      await click('go:summon')
      await group('.spell .sprite',3)
      await click('go:quest')
      await click('stage:0')
      await click('storyStage')
      await group('.sceneCast .actor',2)
      await click('settings')
      await click('upscale')
      await size('.sceneCast .actor',1200)
      await click('upscale')
      await click('close')
      await group('.sceneCast .actor',2)
      await click('advance')
      await group('.sceneCast .actor',2)
      await click('exitStory')
      await click('fight')
      await group('.allies .ally',3)
      await click('act:attack')
      await group('.allies .ally',3)
    }
  }
  if($('.prefs')&&$('.prefs .preferences').getBoundingClientRect().bottom>$('.prefs').getBoundingClientRect().bottom-5)
    throw Error('settings overflow')
 }else if(key.startsWith('annex')){
  const id='scene/zh/character/1001/adultr/10010705'
  const change=(sel,value,event='change')=>{
    const field=$(sel)
    field.value=value
    field.dispatchEvent(new Event(event,{bubbles:true}))
  }
  await click('go:archive')
  await click('extras')
  await wait(()=>$('#annexRows'),'library loaded')
  if(key==='annexCatalog'){
    if(!$('.annex aside').textContent.includes('4,344'))throw Error('incomplete package')
    change('#sceneFormat','video')
    change('#sceneLang','zh')
    if(!$('.pager span').textContent.includes('312'))throw Error('unexpected movie count')
  }else if(key==='annexLibrary'){
    await click('files')
    await wait(()=>$('#fileSearch'),'media library')
    if(!$('.annex aside').textContent.includes('94,917'))throw Error('incomplete media')
    await click('fileScope:loose')
    if(!$('.pager span').textContent.includes('57'))throw Error('missing unlinked files')
  }else if(key==='annexDamage'){
    await click('files')
    await click('fileScope:damaged')
    if(!$('.pager span').textContent.includes('23'))throw Error('damage report')
    const row=[...document.querySelectorAll('.filePage .rowLink')].find(b=>b.textContent.includes('空文件'))
    if(!row)throw Error('empty file missing')
    await click(row.dataset.act)
    if(!$('.listen')||$('.assetStage audio'))throw Error('empty media fallback')
    await click('locateFile')
    await wait(()=>$('.sourceFilter'),'reference lookup')
    if(!$('.annex .rowLink'))throw Error('no linked scenes')
    await click('clearSource')
    await click('files')
    await click('fileScope:damaged')
  }else if(key==='annexLinked'){
    if(!$('.annex aside').textContent.includes('/ 15'))throw Error('fixture mode required')
    await click('files')
    await click('fileScope:video')
    await click('fileView:0')
    await click('locateFile')
    await wait(()=>$('.sourceFilter'),'source filter')
    if(!$('.pager span').textContent.includes('3 '))throw Error('incorrect reverse lookup')
    await click('scene:'+id)
    await wait(()=>$('#storyMedia video')?.readyState>=2,'jump to linked frame')
    if(!$('.readBottom small').textContent.startsWith('2 /'))throw Error('source frame')
    await click('sceneFiles')
    change('#filePick','0')
    await click('fileLine:0')
    await wait(()=>$('#storyMedia img'),'jump from linked media')
    await click('exitStory')
  }else if(key==='annexFiles'){
    if(!$('.annex aside').textContent.includes('/ 15'))throw Error('fixture mode required')
    await click('files')
    await click('fileScope:loose')
    await click('fileView:0')
    await $('.assetStage img').decode()
    await click('close')
    await click('fileScope:video')
    await click('fileView:0')
    await wait(()=>$('.assetView video')?.readyState>=2,'media preview')
    await click('fileStep:1')
    await wait(()=>$('.assetView video')?.src.endsWith('_02.mp4'),'switch preview')
  }else if(key==='annexReload'){
    await click('resumeScene')
    await wait(()=>$('.externalStory'),'reader')
    if(!$('.readBottom small').textContent.startsWith('3 /'))throw Error('lost scene position')
    await click('history')
    await click('line:1')
    await wait(()=>$('#storyMedia video')?.readyState>=2,'movie seek')
    await click('hide')
    if(!$('.reader.conceal'))throw Error('not hidden')
    await click('advance')
    await click('advance')
    await wait(()=>$('.readBottom small').textContent.startsWith('3 /'),'next line')
    for(let i=0;i<4&&!$('.choice');i++)await click('advance')
    await click('answer:2')
    await wait(()=>$('#words').textContent.includes('航线'),'choice answer')
    await click('advance')
    if(!$('.dialog'))await click('advance')
    await click('exitStory')
    if(!$('.storyRow').textContent.includes('已读'))throw Error('episode not marked read')
  }else if(key!=='annex'){
    if(!$('.annex aside').textContent.includes('/ 15'))throw Error('fixture mode required')
    await click('scope:cabin')
    await click('more:last')
    await click('scope:all')
    change('#sceneSearch','10010705','input')
    change('#sceneLang','ja')
    if(!$('.pager span').textContent.includes('1 '))throw Error('language filtering')
    change('#sceneLang','zh')
    await click('scene:'+id)
    await wait(()=>$('#storyMedia img'),'still')
    await $('#storyMedia img').decode()
    if(key==='annexAudio'){
     await click('settings')
     change('[data-option="speed"]','0','input')
     change('[data-option="delay"]','800','input')
     await click('close')
     await click('replayVoice')
     await click('autoRead')
     await delay(1400)
     if(!$('.readBottom small')?.textContent.startsWith('1 /'))throw Error('auto cut off voice')
     await wait(()=>$('#storyMedia video')?.readyState>=2,'automatic advance after voice')
     await click('autoRead')
     await click('sound')
     await click('exitStory')
     await click('settings')
     change('[data-option="speed"]','32','input')
     change('[data-option="delay"]','2400','input')
     await click('close')
    }else if(key==='annexPlayer'){
     if(!$('.reader .i-heart').closest('button').classList.contains('lit'))await click('fav:'+id)
     change('#edition','scene/ja20251102/character/1001/adultr/10010705')
     await wait(()=>$('.speaker')?.textContent==='記録係','Japanese variant')
     change('#edition',id)
     await wait(()=>$('.speaker')?.textContent==='测试员','primary variant')
     await click('replayVoice')
     if(!$('.reader .i-sound'))throw Error('sound enable')
     await click('sound')
     await click('cut:1')
     await wait(()=>$('#storyMedia video')?.readyState>=2,'first video')
     const video=$('#storyMedia video')
     await wait(()=>video.currentTime>.15,'play')
     await click('clipPause')
     if(!video.paused)throw Error('pause')
     await click('clipPause')
     await wait(()=>video.src.endsWith('_02.mp4'),'next clip')
     await wait(()=>video.readyState>=2,'second video')
     if(!video.loop)throw Error('missing loop')
     await click('clipRestart')
     await wait(()=>video.src.endsWith('_01.mp4'),'restart')
     await click('clipNext')
     await wait(()=>video.src.endsWith('_02.mp4'),'cycle')
     for(let i=0;i<2&&!$('.readBottom small').textContent.startsWith('3 /');i++)await click('advance')
     if($('#storyMedia video')!==video)throw Error('video restarted between lines')
     await click('sceneFiles')
     await wait(()=>$('.assetView video'),'attached movie')
     if(!video.paused)throw Error('background video still playing')
     change('#filePick','1')
     await wait(()=>$('.assetView audio'),'attached voice')
     $('.assetView audio').load()
     await wait(()=>$('.assetView audio').readyState>=2,'voice decoded')
     await click('close')
     await click('exitStory')
     if($('#storyMedia video'))throw Error('media left playing')
     await click('scope:favorites')
     await click('resumeScene')
     await wait(()=>$('#storyMedia video')?.readyState>=2,'resume')
     if(!$('.readBottom small').textContent.startsWith('3 /'))throw Error('bookmark not restored')
    }
  }
 }else if(key==='retry'){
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
