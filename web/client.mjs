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

export function audioPlayer(music){
 const track=new Audio(), voice=new Audio()
 track.loop=true
 track.preload='none'
 if(music) track.src='/media/'+music
 let audio, preview=false, resumeVoice=false
 function update(settings){
   track.volume=settings.music/100
   voice.volume=settings.voice/100
   if(settings.sound&&music&&!preview)track.play().catch(()=>{})
   else track.pause()
   if(!settings.sound||preview)voice.pause()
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
 function speak(settings,ref,scene=false){
   voice.pause()
   if(settings.sound&&ref&&!preview){
     voice.volume=settings.voice/100
     voice.src=(scene?'/play-media/':'/media/')+ref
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
 return {update,cue,speak,block,speaking:()=>!voice.paused&&!voice.ended&&!voice.error}
}
