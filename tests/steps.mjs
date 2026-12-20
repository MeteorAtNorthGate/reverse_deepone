// Only included by tests/preview.py. Walk the rendered controls.
import {initial,units} from './game.mjs'
const $=q=>document.querySelector(q)
const delay=n=>new Promise(resolve=>setTimeout(resolve,n))
async function wait(test,label,tries=120){
 for(let i=0;i<tries;i++){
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
 voiceNotes:['voiceList','voiceNotes'],chapters:['go:quest','chapters'],mixer:['settings','mixer'],
 locked:['go:quest','stage:9'],units:['go:units'],team:['go:team'],summon:['go:summon'],
 archive:['go:archive'],story:['go:quest','storyStage'],battle:['go:quest','fight'],
 action:['go:quest','fight','act:attack'],result:['go:quest','fight','autoBattle'],
 choice:['go:quest','storyStage'],resume:['resume'],draw:['gift','claim:gift','close','go:summon','draw:10']
}
async function campaign(key){
 const events=[]
 const play=Audio.prototype.play
 Audio.prototype.play=function(){
  events.push({src:this.src,item:this})
  return play.call(this)
 }
 const last=part=>events.findLast(e=>e.src.includes(part))?.item
 const running=part=>{
  const item=last(part)
  return item&&!item.paused&&item.currentTime>0&&item.volume>0
 }
 const score=name=>wait(()=>running('/score/'+name+'.mp3'),'play '+name)
 const game=async()=>(await fetch('/api/game')).json()
 const setState=async data=>{
  const transfer=new DataTransfer()
  transfer.items.add(new File([JSON.stringify(data)],'fixture.json',{type:'application/json'}))
  await click('settings')
  $('#file').files=transfer.files
  $('#file').dispatchEvent(new Event('change',{bubbles:true}))
  await click('replaceSave')
 }
 const ready=async()=>{
  await wait(()=>$('.reader .chapterArt')?.naturalWidth,'chapter backdrop')
  await Promise.all([...document.querySelectorAll('.reader img')].map(im=>im.decode()))
 }
 if(key==='campaignMap'){
  await click('go:quest')
  const seen=new Set()
  await click('chapters')
  const thumbs=[...document.querySelectorAll('.chapterGrid img')]
  if(thumbs.length!==17)throw Error('chapter grid')
  await Promise.all(thumbs.map(pic=>pic.decode()))
  for(let i=0;i<17;i++){
   await click('selectChapter:'+i)
   const id=String(i+1).padStart(2,'0')
   if($('#game').dataset.chapter!==id||$('[data-act="fight"]').disabled!==(i>0))throw Error('wrong chapter '+id)
   await click('storyStage')
   await ready()
   const img=$('.chapterArt').src
   if(img!==thumbs[i].src||!img.endsWith('/chapters/'+id+'.png'))throw Error('map/reader mismatch')
   seen.add(img)
   await click('exitStory')
   await click('chapters')
  }
  if(seen.size!==17)throw Error('reused image')
  await click('latest')
  if($('#game').dataset.chapter!=='01')throw Error('progress not restored')
 }else if(key==='campaignLocked'){
  await click('go:quest')
  await click('chapter:1')
  await click('storyStage')
  await ready()
  await click('skip')
  if($('[data-act="skipFight"]'))throw Error('locked shortcut')
  await click('skipYes')
  if($('#modal [data-act="fight"]'))throw Error('locked battle')
  await click('exitStory')
  await click('go:archive')
  await click('archive:quest')
  await click('read:quest/10001/100101001')
  await ready()
  await click('skip')
  if($('[data-act="skipFight"]'))throw Error('archive shortcut')
  await click('skipYes')
  if($('#modal [data-act="fight"]'))throw Error('archive battle')
  await click('exitStory')
  if($('#game').dataset.chapter)throw Error('chapter style leaked')
 }else if(key==='campaignMixer'){
  await click('settings')
  await click('mixer')
  const slider=$('[data-option="pitch"]')
  slider.value=3
  slider.dispatchEvent(new Event('input',{bubbles:true}))
  if(!$('.pitchRow output').textContent.startsWith('+3.0'))throw Error('pitch readout')
  await click('testPitch')
  await wait(()=>running('/voices/'),'pitch preview')
  const sample=last('/voices/')
  if(sample.preservesPitch||Math.abs(sample.playbackRate-2**(1.5/12))>.0001)throw Error('pitch applied twice')
  for(const k of ['clear','overlap','duel','release']){
   await click('listenSong:'+k)
   await score(k)
   if(last('/score/'+k).playbackRate!==1||!sample.paused)throw Error('music tempo or overlapping preview')
  }
  await click('reactions')
  await click('battleSong:overlap')
  await click('close')
  await click('go:quest')
  await click('storyStage')
  await ready()
  if($('.readBottom [data-act="replayVoice"]')||last('/reactions/'))throw Error('reactions disabled')
  await click('settings')
  await click('mixer')
  await click('reactions')
  await click('close')
  await click('replayVoice')
  await wait(()=>running('/reactions/'),'reaction enabled')
  if(Math.abs(last('/reactions/').playbackRate-sample.playbackRate)>.0001)throw Error('reaction pitch')
  await click('exitStory')
  await click('fight')
  await score('overlap')
  await click('mixer')
  await click('battleSong:clear')
  await score('clear')
  await click('close')
  if(!$('.battleTrack').textContent.includes('Clear Mind'))throw Error('stale track')
  const opts=(await game()).state.settings
  if(opts.pitch!==3||!opts.reactions||opts.battleSong!=='clear')throw Error('mixer save')
 }else if(key==='campaignBookmark'||key==='campaignBoss'){
  const boss=key==='campaignBoss'
  const data=initial(),n=boss?19:0
  const id=(await game()).manifest.chapters.flat()[n]
  let route,answers=[]
  do{
   route=await (await fetch('/api/story?'+new URLSearchParams({id,answers:answers.join(',')}))).json()
   if(route.waiting)answers.push(1)
  }while(route.waiting&&answers.length<100)
  data.stars=Array(n).fill(3)
  data.resume={id,stage:n,at:route.frames.length-1,answers}
  data.settings.speed=0
  data.settings.sound=true
  data.settings.motion=!boss
  await setState(data)
  await click('resume')
  await ready()
  await wait(()=>$('.meetFoe'),'encounter hint')
  await click('advance')
  if(!boss)await wait(()=>$('.mirrorBreak'),'fracture on continue')
  else if($('.mirrorBreak'))throw Error('motion disabled')
  await wait(()=>$('.battle')&&!$('.mirrorBreak'),'entry from bookmark')
  await score(boss?'overlap':'release')
  const {state}=await game()
  if(state.resume||!state.read.includes(id)||state.stars.length!==n)throw Error('bookmark or premature victory')
 }else if(key==='campaignDecode'){
  const context=new AudioContext()
  const clips=new Map()
  const {manifest}=await game()
  const keys=manifest.chapters.flat()
  async function visit(id,answers=[]){
   const result=await (await fetch('/api/story?'+new URLSearchParams({id,answers:answers.join(',')}))).json()
   for(const row of result.frames)if(row.reaction)clips.set(row.reaction.clip,row.reaction)
   if(result.waiting)for(const i of result.frames.at(-1).options.keys())await visit(id,[...answers,i+1])
  }
  for(let i=0;i<keys.length;i+=5)await Promise.all(keys.slice(i,i+5).map(id=>visit(id)))
  if(clips.size!==340)throw Error('reachable reactions '+clips.size)
  const rows=[...clips.values()]
  for(let i=0;i<rows.length;i+=5)await Promise.all(rows.slice(i,i+5).map(async row=>{
   const pcm=await context.decodeAudioData(await (await fetch('/reactions/'+row.clip)).arrayBuffer())
   if(pcm.numberOfChannels!==1||Math.abs(pcm.duration*1000-row.ms)>120||
       !pcm.getChannelData(0).some(v=>Math.abs(v)>.05))throw Error('decode '+row.clip)
  }))
  await context.close()
 }else if(key==='campaignFlow'||key==='campaignGlass'){
  await click('sound')
  await click('go:quest')
  await score('aquarium')
  await click('storyStage')
  await ready()
  await wait(()=>running('/reactions/R1014-hey.'),'opening voice')
  await click('replayVoice')
  await wait(()=>events.filter(e=>e.src.includes('/reactions/')).length===2,'replay')
  await click('skip')
  await click('skipFight')
  await wait(()=>$('.mirrorBreak'),'shatter')
  await wait(()=>$('.battle'),'swap behind shards')
  const overlay=$('.mirrorBreak')
  if(!overlay||!last('/score/fracture.mp3'))throw Error('glass audio and image')
  let shot
  if(key==='campaignGlass'){
   await delay(148)
   shot=new Image()
   shot.src=overlay.toDataURL()
   await shot.decode()
  }
  await wait(()=>!$('.mirrorBreak'),'transition cleanup')
  await score('release')
  if(!last('/reactions/').paused||!last('/score/aquarium.mp3').paused)throw Error('audio overlap')
  const {state}=await game()
  if(state.read.length||state.resume)throw Error('skip marked read or kept a bookmark')
  if(shot){
   shot.className='mirrorBreak'
   $('#game').append(shot)
  }else{
   await click('retreat')
   await click('quitFight')
   await score('aquarium')
   await delay(480)
   if(!last('/score/release.mp3').paused)throw Error('music continuing after retreat')
  }
 }else throw Error('unknown campaign test')
}
async function steps(){
 const key=location.hash.slice(1)
 await wait(()=>$('.home'),'initial render')
 if(key.startsWith('campaign'))await campaign(key)
 else if(key.startsWith('chat')){
  const plays=[]
  let music
  const play=Audio.prototype.play
  Audio.prototype.play=function(){
   if(this.loop&&this.src.includes('/media/'))music=this
   if(this.src.includes('/voices/'))plays.push({url:this.src,clip:this})
   return play.call(this)
  }
  const mood=()=>$('.heroPlace .facePatch')?.dataset.mood
  const names=()=>$('.speech b')?.textContent
  const stopped=()=>plays.every(p=>p.clip.paused)
  const playing=id=>plays.at(-1)?.url.includes('/'+id+'.mp3?')&&plays.at(-1).clip.currentTime>0
  if($('.tools .i-sound'))await click('sound')
  if(key==='chatDecode'){
   const {voices}=await (await fetch('/api/game')).json()
   const rows=[...Object.values(voices.home).flat(2),...Object.values(voices.birthday)]
   if(rows.length!==303)throw Error('incomplete recordings')
   const context=new AudioContext()
   for(let i=0;i<rows.length;i+=6)await Promise.all(rows.slice(i,i+6).map(async row=>{
    const r=await fetch('/voices/'+row.clip)
    if(!r.ok)throw Error(row.id+' unavailable')
    const pcm=await context.decodeAudioData(await r.arrayBuffer())
    if(pcm.numberOfChannels!==1||Math.abs(pcm.duration*1000-row.ms)>120||
      !pcm.getChannelData(0).some(v=>Math.abs(v)>.05))throw Error(row.id+' decode')
   }))
   await context.close()
  }else if(key==='chatMatrix'){
   const {voices}=await (await fetch('/api/game')).json()
   const data=initial(),transfer=new DataTransfer()
   data.owned=Object.fromEntries(units.map(u=>[u.id,1]))
   data.settings.motion=false
   await click('settings')
   transfer.items.add(new File([JSON.stringify(data)],'test.json',{type:'application/json'}))
   $('#file').files=transfer.files
   $('#file').dispatchEvent(new Event('change',{bubbles:true}))
   await click('replaceSave')
   let visited=0
   for(const u of units){
    if($('.nameplate b').textContent!==u.name)throw Error(u.id+' name')
    await click('gift')
    if(!$('.birthdayVoice')?.textContent.includes(voices.birthday[u.id].zh))throw Error(u.id+' wish')
    await click('close')
    for(const art of u.forms){
     await click('outfit')
     await click('dress:'+art)
     await click('voiceList')
     const queue=voices.home[art],list=$('.voiceList')
     if(list.children.length!==queue.length||list.scrollWidth>list.clientWidth+1)throw Error(art+' playlist width')
     queue.forEach((seq,i)=>{
      for(const row of seq){
       const text=list.children[i].textContent
       if(!text.includes(row.zh)||!text.includes(row.ja))throw Error(row.id+' missing subtitle')
      }
     })
     await click('say:0')
     for(const [i,seq] of queue.entries()){
      if(i)$('[data-act="talk"]').click()
      const row=seq[0],bubble=$('.speech')
      if($('.hero').dataset.art!==art||!bubble.textContent.includes(row.zh)||
         mood()!==(row.unit===u.id?row.mood:'normal')||plays.length)throw Error(row.id+' silent turn')
      if(bubble.scrollWidth>bubble.clientWidth+1||bubble.offsetTop+bubble.offsetHeight>535)
       throw Error(row.id+' bubble overflow')
      visited++
     }
     $('[data-act="talk"]').click()
     if(!$('.speech').textContent.includes(queue[0][0].zh))throw Error(art+' wraparound')
    }
    await click('partner:1')
   }
   if(visited!==288)throw Error('incomplete rotation')
  }else if(key==='chatGift'||key==='chatGiftAudio'||key==='chatGiftLong'){
   await click('gift')
   if(!$('.birthdayVoice')?.textContent.includes('绕点远路'))throw Error('greeting')
   if(key==='chatGiftLong'){
    const letter=$('.letter p')
    letter.textContent='生日快乐，兄弟！\n'.repeat(18).slice(0,160)
    if(letter.scrollHeight<=letter.clientHeight)throw Error('long letter should scroll')
    letter.scrollTop=letter.scrollHeight
    if(letter.scrollTop+letter.clientHeight<letter.scrollHeight-1||
       letter.getBoundingClientRect().bottom>$('.birthdayVoice').getBoundingClientRect().top)
     throw Error('letter and greeting overlap')
   }
   if(key==='chatGiftAudio'){
    await click('wish')
    await wait(()=>playing('B1001'),'birthday recording')
    await wait(()=>music&&Math.abs(music.volume-.105)<.001,'lower music')
    await click('wish')
    if(!stopped())throw Error('stop greeting')
    await wait(()=>Math.abs(music.volume-.3)<.001,'restore music')
    await click('wish')
    await wait(()=>plays.length===2&&playing('B1001'),'restart greeting')
    await click('claim:gift')
    if(!stopped()||$('[data-act="claim:gift"]'))throw Error('claim during greeting')
    await click('close')
    await click('gift')
    await click('wish')
    await wait(()=>plays.length===3&&playing('B1001'),'replay after claim')
    await click('close')
    if(!stopped())throw Error('unclosed birthday recording')
   }
  }else if(key==='chatList'||key==='chatDuo'){
   await click('voiceList')
   if(document.querySelectorAll('.voiceList button').length!==9)throw Error('playlist')
   if(key==='chatDuo'){
    await click('sound')
    await click('say:4')
    await wait(()=>playing('C120-2a'),'first turn')
    if(!names().includes('布丽吉特')||mood()!=='normal')throw Error('wrong duet opening')
    await wait(()=>music&&Math.abs(music.volume-.105)<.001,'duet music')
    let high=false
    const check=()=>{if(music.volume>.11)high=true}
    music.addEventListener('volumechange',check)
    await wait(()=>playing('C120-2b'),'second turn',420)
    music.removeEventListener('volumechange',check)
    if(high||music.volume>.11)throw Error('music jump between turns')
    if(!names().includes('亚纱花')||mood()!=='surprise'||!plays[0].clip.paused)throw Error('wrong reply')
   }
  }else if(key==='chatAudio'){
   await click('settings')
   const volume=$('[data-option="voice"]')
   volume.value='32'
   volume.dispatchEvent(new Event('input',{bubbles:true}))
   await click('close')
   await click('talk')
   if(plays.length)throw Error('played while muted')
   await click('hear')
   await wait(()=>playing('C001-1'),'replay')
   if(plays[0].clip.volume!==.32)throw Error('voice slider')
   await click('talk')
   await wait(()=>playing('C001-2'),'rapid click')
   if(!plays[0].clip.paused)throw Error('overlap')
   await click('sound')
   if(!stopped()||$('.speech').hidden)throw Error('mute')
   await click('sound')
   await wait(()=>playing('C001-2'),'unmute')
   await click('partner:1')
   if(!stopped()||!$('.speech').hidden)throw Error('partner switch')
   await click('talk')
   await wait(()=>playing('C002-1'),'bridget')
   await click('outfit')
   if(!stopped())throw Error('outfit overlap')
   await click('dress:100205')
   await click('talk')
   await wait(()=>playing('C030-1'),'dress')
   await click('go:quest')
   if(!stopped())throw Error('quest overlap')
   await click('storyStage')
   await wait(()=>$('.reader'),'story')
  }else{
   await click('talk')
   if(!$('.speech').textContent.includes('绕点远路')||mood()!=='shy'||plays.length)throw Error('silent caption')
   if(key==='chatSwitch'){
    await click('talk')
    if(mood()!=='surprise')throw Error('next mood')
    await click('outfit')
    await click('dress:100103')
    await click('talk')
    if(!$('.speech').textContent.includes('最像自己'))throw Error('second outfit')
    await click('partner:1')
    await click('talk')
    if(!names().includes('布丽吉特'))throw Error('next partner')
   }
  }
 }else if(key.startsWith('face')){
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
    const mood=$('.voiceIndex')?'shy':'smile'
    if($(patch).dataset.mood!==mood||getComputedStyle($(patch)).visibility!=='visible')throw Error('first reaction missing')
    if(key==='faceTimeout'){
      await click('talk')
      if($(patch).dataset.mood!=='surprise')throw Error('second reaction missing')
      await wait(()=>$(patch).dataset.mood==='normal','home reaction timeout',400)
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
   for(let i=0;i<260&&!$('.mirrorBreak')&&!$('.battle');i++){
     if($('.choice')){
       await click('answer:1')
       await wait(()=>!$('.choice'),'answer')
     }else await click('advance')
   }
   await wait(()=>$('.battle')&&!$('.mirrorBreak'),'story into battle')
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
  if(!r.width||b.closest('.unitGrid,.log,.tasks,.wardrobe,.voiceList'))continue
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
