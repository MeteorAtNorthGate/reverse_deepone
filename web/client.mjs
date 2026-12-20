import {tune} from './campaign.mjs'

export async function request(url,options){
 const res=await fetch(url,options)
 const data=await res.json()
 if(!res.ok) throw Error(data.error||'无法访问本地服务')
 return data
}

// Serialize writes so consecutive story clicks cannot reorder saves.
export function writer(revision,onError){
 let pending=null,writing=false,dirty=false
 async function flush(){
   if(writing||!pending)return
   writing=true
   try{
    while(pending){
      const state=pending
      pending=null
      const body=JSON.stringify({revision,state})
      const res=await request('/api/save',{method:'POST',headers:{'Content-Type':'application/json','X-Game':'reverie'},
        body,keepalive:new Blob([body]).size<60000})
      revision=res.revision
    }
    dirty=false
    onError('')
   }catch(e){onError(e.message)}
   finally{writing=false}
 }
 window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault(); e.returnValue=true}})
 return state=>{pending=state;dirty=true;flush()}
}

export function download(s){
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([JSON.stringify(s,null,2)],{type:'application/json'}))
 link.download='Reverie-'+new Date().toISOString().slice(0,10)+'.json'
 link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),1500)
}

export function audioPlayer(music,scores=[],pitch){
 const voice=new Audio(), glass=new Audio()
 const home=music?'/media/'+music:''
 const path=key=>scores.includes(key)?'/score/'+key+'.mp3':home
 const createTrack=src=>{
   const item=new Audio()
   item.loop=true
   item.preload='none'
   if(src)item.src=src
   return item
 }
 let track=createTrack(home), source=home, previous
 if(scores.includes('fracture'))glass.src=path('fracture')
 let audio, preview=false, resumeVoice=false, lowered=false, fade, outro
 const level=settings=>settings.music/100*(lowered ? .35 : 1)
 function ramp(item,to,duration,done){
   const from=item.volume
   if(item.paused||from===to){item.volume=to;done?.();return}
   const start=performance.now()
   function step(now){
     const t=Math.max(0,Math.min(1,(now-start)/duration))
     item.volume=from+(to-from)*t
     if(t<1)id=requestAnimationFrame(step)
     else done?.()
   }
   let id=requestAnimationFrame(step)
   return ()=>cancelAnimationFrame(id)
 }
 function duck(settings,active){
   lowered=active
   fade?.()
   fade=ramp(track,level(settings),active?90:300)
 }
 function endPrevious(){
   outro?.()
   if(previous){
     previous.pause()
     previous.removeAttribute('src')
     previous.load()
     previous=null
   }
 }
 function score(settings,key,restart=false){
   const wanted=path(key)
   if(source===wanted&&!restart)return
   fade?.()
   endPrevious()
   previous=track
   track=createTrack(wanted)
   source=wanted
   lowered=false
   if(!settings.sound||preview||!wanted){
     endPrevious()
     return
   }
   outro=ramp(previous,0,280,endPrevious)
   track.volume=0
   track.play().catch(()=>{})
   fade=ramp(track,level(settings),420)
 }
 function fracture(settings){
   if(source!==home){
     fade?.()
     fade=ramp(track,0,185)
   }
   if(!settings.sound||!glass.src||!settings.effects)return
   glass.volume=settings.effects/100
   glass.currentTime=0
   glass.play().catch(()=>{})
 }
 function update(settings){
   fade?.()
   track.volume=level(settings)
   voice.volume=settings.voice/100
   if(settings.sound&&source&&!preview){
     if(track.paused)track.play().catch(()=>{})
   }else track.pause()
   if(!settings.sound||preview){
     endPrevious()
     voice.pause()
     glass.pause()
   }
 }
 function cue(settings,kind){
   if(!settings.sound||preview)return
   if(track.paused)update(settings)
   if(!window.AudioContext||settings.effects===0)return
   audio??=new AudioContext()
   const tone=audio.createOscillator(), gain=audio.createGain(), t=audio.currentTime
   const notes={win:[523,1046],hit:[216,50],choice:[440,880],click:[760,570]}
   const [a,b]=notes[kind]||notes.click, length=kind==='win'?.55:kind==='click'?.075:.18
   tone.type=kind==='hit'?'triangle':'sine'
   tone.frequency.setValueAtTime(a,t)
   tone.frequency.exponentialRampToValueAtTime(b,t+length)
   gain.gain.setValueAtTime(.11*settings.effects/100,t)
   gain.gain.exponentialRampToValueAtTime(.0001,t+length)
   tone.connect(gain).connect(audio.destination)
   tone.start(t)
   tone.stop(t+length)
 }
 function speak(settings,ref,scene=false,reaction=null,sample=null){
   voice.pause()
   if(!settings.sound||preview||!settings.voice)return
   const cue=!ref&&!scene&&settings.reactions&&reaction
   if(ref||cue||sample){
     voice.volume=settings.voice/100
     if(cue||sample){
       voice.src=sample?'/voices/'+sample.clip:'/reactions/'+cue.clip
       tune(voice,settings,sample?pitch:undefined)
     }else{
       voice.preservesPitch=true
       voice.defaultPlaybackRate=voice.playbackRate=1
       voice.src=(scene?'/play-media/':'/media/')+ref
     }
     voice.play().catch(()=>{})
   }
 }
 function block(settings,active){
   if(preview===active)return
   if(active)resumeVoice=!voice.paused
   preview=active
   update(settings)
   if(!active&&resumeVoice&&settings.sound)voice.play().catch(()=>{})
 }
 return {update,cue,speak,block,duck,score,fracture,speaking:()=>!voice.paused&&!voice.ended&&!voice.error}
}
