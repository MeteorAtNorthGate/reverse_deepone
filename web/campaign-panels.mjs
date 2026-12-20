import {btn,icon,esc} from './ui.mjs'
import {chapters,byId} from './game.mjs'
import {locations,battleSongs,pitchLabel} from './campaign.mjs'

export function chapterGrid({ui,s,route,backdrops}){
 const current=Math.floor(ui.n/10)
 const rows=locations.slice(0,Math.ceil(route.length/10)).map(({place,id},i)=>{
  const count=s.stars.slice(i*10,i*10+10).length
  const badge=count?count+' / 10':i*10>s.stars.length?icon('lock',16):'NEXT'
  const image=backdrops.has(id)?'/chapters/'+id+'.png':'/art/ruins.png'
  return btn('selectChapter:'+i,
    '<img alt="" src="'+image+'"><small>'+id+'<i>'+badge+'</i></small>'+
    '<b>'+chapters[i]+'</b><span>'+place+'</span>',i===current?'selected':'',chapters[i]+' · '+place)
 }).join('')
 return '<div class="chapterGrid">'+rows+btn('latest',icon('star',30)+'<b>定位进度</b><span>继续主线</span>','locate')+'</div>'
}

export function mixer({s,ui,scores,voices}){
 const o=s.settings
 const theme=(key,title,artist)=>{
  const active=o.battleSong===key
  const playing=ui.listening===key
  return '<div class="themeChoice '+(active?'chosen':'')+'">'+
    btn('battleSong:'+key,icon(active?'check':'diamond',19)+'<span>'+title+'<small>'+artist+'</small></span>','','选择 '+title)+
    (key==='auto'?'':btn('listenSong:'+key,icon(playing?'pause':'play',17)+(playing?' 停止':' 试听'),'link',playing?'停止试听':'试听时开启声音'))+'</div>'
 }
 const tracklist=Object.entries(battleSongs).filter(([k])=>scores.includes(k)).map(([k,[name,artist]])=>theme(k,name,artist)).join('')
 const hear=voices?.birthday?.[s.cover]?.clip?btn('testPitch',icon('play',18)+' 试听'+esc(byId[s.cover].name),'minor','开声试听生日祝福'):''
 return '<div class="mixer">'+
 '<div class="pitchHead"><b>合成语音音高</b>'+btn('reactions','关卡短语音　'+(o.reactions?'开':'关'),'minor '+(o.reactions?'active':''))+'</div>'+
 '<label class="pitchRow"><input aria-label="合成语音音高" type="range" data-option="pitch" min="-2" max="4" step="0.5" value="'+o.pitch+'"><output>'+pitchLabel(o.pitch)+'</output>'+hear+'</label>'+
 '<p>默认升 1.5 个半音，适用于交谈、祝福和关卡短语音。手动微调也会略微改变语速。</p>'+
 '<div class="pitchHead"><b>战斗配乐</b>'+btn('sound',icon(o.sound?'sound':'mute',19)+(o.sound?' 声音已开启':' 静音 · 点此开启'),'link')+'</div>'+
 (tracklist?'<div class="songGrid">'+theme('auto','跟随关卡','普通战与首领战分别轮换')+tracklist+'</div>':'<p>本机没有附加曲目，沿用原有音乐。</p>')+
 '<p>选择曲名可固定战斗配乐。试听会开启声音。</p></div>'+
 '<div class="actions">'+btn('settings','音量设置','minor')+btn('close','完成','primary')+'</div>'
}
