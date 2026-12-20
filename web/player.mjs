import {icon,btn} from './ui.mjs'
import {edition} from './extras.mjs'

const key=f=>f.clips?.length?f.clips.join('|'):f.still||''
export function cuts(frames){
 return frames.flatMap((f,i)=>key(f)&&(!i||key(f)!==key(frames[i-1]))?[i]:[])
}
export function chapterControl(r,e,cards){
 const options=e.variants.length>1?`<select id="edition" title="切换对应版本" aria-label="切换对应版本">${e.variants.map(id=>
  `<option value="${id}" ${id===e.id?'selected':''}>${edition(cards.get(id))}</option>`).join('')}</select>`:
  `<small>${edition(e)}</small>`
 const indexes=r.cuts, current=indexes.findLastIndex(i=>i<=r.at)
 const f=r.frames[r.at], clips=f.clips||[]
 const jump=indexes.length?`<div class="cutPicker">${btn('cut:-1',icon('left',19),'link','上一画面',!indexes.some(i=>i<r.at))}
 <select id="cut" title="按画面定位" aria-label="按画面定位">
 ${current<0?'<option selected disabled>画面</option>':''}${indexes.map((i,n)=>`<option value="${i}" ${current===n?'selected':''}>${r.frames[i].clips.length?'视频':'图片'}　${n+1} / ${indexes.length}</option>`).join('')}</select>
 ${btn('cut:1',icon('right',19),'link','下一画面',!indexes.some(i=>i>r.at))}</div>`:''
 return `<div class="chapterControl">${options}${jump}
 ${clips.length?btn('clipPause','暂停','link','播放或暂停视频')+btn('clipRestart','重播','link','重播视频')+
 (clips.length>1?btn('clipNext','切换片段','link','切换视频片段'):''):''}
 ${r.assets.length?btn('sceneFiles','本篇素材','link','查看本篇关联的全部本地媒体'):''}
 ${e.damaged?`<small title="原文件异常 ${e.damaged} 项，已保留可读片段 ${r.recovered?.length||0} 项">原件受损 ${e.damaged}</small>`:''}
 ${e.missing?`<small title="源目录缺少配音或画面文件">缺少 ${e.missing} 项</small>`:''}
 </div>`
}

// This layer remains attached while the line, menus and choices are re-rendered.
export function mediaPlayer(layer,notice){
 let signature='', clips=[], video=null, index=0, paused=false, blocked=false, sound=false, volume=1
 const src=ref=>'/play-media/'+ref
 function controls(){
  const pause=document.querySelector('[data-act="clipPause"]')
  if(pause)pause.textContent=paused?'播放':'暂停'
  const next=document.querySelector('[data-act="clipNext"]')
  if(next)next.textContent=`片段 ${index+1} / ${clips.length}　›`
 }
 function clear(){
  if(video){
   video.pause()
   video.onended=video.onerror=null
   video.removeAttribute('src')
   video.load()
  }
  video=null
  clips=[]
  index=0
  signature=''
  paused=false
  layer.replaceChildren()
  layer.hidden=true
 }
 function play(){
  if(!video||paused||blocked)return
  const v=video
  v.play().catch(e=>{
   if(e.name!=='AbortError'&&v===video&&!blocked){
    paused=true
    controls()
   }
  })
 }
 function choose(n){
  if(!video)return
  index=n%clips.length
  video.loop=index===clips.length-1
  video.src=src(clips[index])
  paused=false
  controls()
  play()
 }
 function volumeFor(settings){
  sound=settings.sound
  volume=settings.voice/100
  if(video){video.muted=!sound;video.volume=volume}
 }
 function sync(reader,settings){
  if(!reader?.assets){if(!layer.hidden)clear();return}
  const f=reader.frames[reader.at], next=reader.id+' '+key(f)
  volumeFor(settings)
  if(next===signature){controls();return}
  clear()
  signature=next
  layer.hidden=false
  if(f.clips?.length){
   clips=f.clips
   video=document.createElement('video')
   video.playsInline=true
   video.muted=!sound
   video.volume=volume
   video.onended=()=>{if(index+1<clips.length)choose(index+1)}
   video.onerror=()=>notice('视频无法解码，可在本篇素材中重试')
   layer.append(video)
   choose(0)
  }else if(f.still){
   const img=new Image()
   img.onerror=()=>notice('原图读取失败')
   img.src=src(f.still)
   img.alt=''
   layer.append(img)
  }
 }
 function block(value){
  if(value===blocked)return
  blocked=value
  if(blocked)video?.pause()
  else play()
 }
 function toggle(){
  if(!video)return
  paused=!paused
  if(paused)video.pause()
  else play()
  controls()
 }
 return {sync,block,volumeFor,toggle,next:()=>choose(index+1),restart:()=>choose(0)}
}
