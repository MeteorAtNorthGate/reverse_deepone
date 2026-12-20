import {chapterControl} from './player.mjs'
import {qualitySwitch} from './upscale.mjs'
import {actor,preview} from './expressions.mjs'
import {birthday,voiceList,voiceNotes} from './home-voice.mjs'
import {canEnter,battleSongs} from './campaign.mjs'
import {mixer,chapterGrid} from './campaign-panels.mjs'
import * as G from './game.mjs'
import {esc,btn,icon,square,stars,reward,tag,sprite,portrait,focus} from './ui.mjs'
import {tile,categories,categoryOf} from './views.mjs'

function spell(b,s) {
 if(!b.last||!s.settings.motion)return ''
 const u=b.allies[Number(b.last.command)]
 const color=u?G.colors[u.element]:'#fbe4a8'
 const barrier=b.last.command==='guard'||u?.role==='守护'
 return `<div class="spellFX" style="--flare:${color}">
  ${barrier?'<div class="barrier"></div>':''}
  ${u?`<div class="cutin">${portrait(s,u.id)}<b>${u.skill}</b></div>`:''}
  <svg viewBox="0 0 1440 810" aria-hidden="true">
   <path pathLength="1" d="M 732 600 Q 1140 448 1309 133"/>
   ${u?'<path pathLength="1" d="M 786 152 Q 927 396 1350 533"/>':''}
   ${Array.from({length:12},(_,i)=>`<path stroke-width="3" transform="rotate(${i*30} 1084 382)" pathLength="1" d="M1084 382l${80+(i%3)*49} -22"/>`).join('')}
  </svg>
 </div>`
}
export function trackLabel({s,area,theme,scores}){
 const name=scores.includes(theme)?battleSongs[theme]?.[0]:'默认配乐'
 return area?btn('mixer',icon('music',17)+' '+(s.settings.sound?name:'已静音'),'battleTrack','配乐与语音'):''
}
export function replayButton({ui,s}){
 const f=ui.reader.shots[0]||ui.reader.frames[ui.reader.at]
 if(f.voice)return btn('replayVoice',icon('sound',20)+' 重听','link','重听本句语音')
 if(!s.settings.reactions||!f.reaction)return ''
 return btn('replayVoice',icon('sound',20)+(s.settings.sound?' 重听短句':' 开声听短句'),'link','合成语气 · '+f.reaction.ja)
}

export function battle(ctx) {
 const {ui,s}=ctx
 const b=ui.battle, f=b.foe, next=G.intent(b)
 return `<section class="battle ${b.last?'striking':'enter'} ${ui.fast?'fast':''}">
 <div class="arena"></div><div class="floorSeal leftSeal"></div><div class="floorSeal rightSeal"></div>
 <div class="combatTop">${square('retreat','back','撤退')}<b>${G.designation(f.n)}　${f.title}</b>
 <strong>TURN　${G.pad(b.turn)} <small>/ 20</small></strong>
 ${btn('autoBattle','AUTO '+(ui.autoBattle?'ON':'OFF'),'minor '+(ui.autoBattle?'active':''))}
 ${btn('speed',ui.fast?'× 2':'× 1','minor')}${square('mixer','music','配乐与语音')}${square('guide','info','战斗说明')}</div>
 ${trackLabel(ctx)}
 <div class="enemyStatus"><h3>${f.name} <small>弱点　<span style="color:${G.colors[f.weak]}">${G.elements[f.weak]}</span></small></h3>
 <div class="track red"><i style="width:${100*b.enemy/f.hp}%"></i></div>
 <span>${b.enemy} / ${f.hp}</span>
 <p class="${next.heavy?'warning':''}">${b.exposed?'破甲 '+b.exposed+'　':''}${next.heavy?'蓄力重击':'下次攻击'}　${next.damage}</p></div>
 <div class="allies">${b.allies.map((u,i)=>sprite(u.art,'ally ally'+i)).join('')}</div>
 <div class="target"><img src="/art/${f.art}.png" alt="${f.name}"></div>
 ${spell(b,s)}
 ${b.last?`<div class="impact"><em>−${b.last.damage}</em><strong>${/^[012]$/.test(b.last.command)?'':b.last.action}</strong>
 <span>${b.last.heal?'+'+b.last.heal+'　':''}${b.last.received?'−'+b.last.received:''}</span></div>`:''}
 <div class="combatPanel">
 <div class="health"><h3>小队生命 <small>${b.hp} / ${b.max}</small></h3>
 <div class="track"><i style="width:${100*b.hp/b.max}%"></i></div>
 <div class="energy">能量　${[0,1,2,3,4].map(i=>`<i class="${i<b.energy?'lit':''}"></i>`).join('')}</div>
 <small>${b.last?`上回合　造成 ${b.last.damage}　受到 ${b.last.received}`:'攻击或防御获得 1 点能量'}</small></div>
 ${b.allies.map((u,i)=>btn('act:'+i,`<div>${portrait(s,u.id)}${tag(u.id)}</div>
 <b>${u.skill}</b><small>${b.cool[i]?'冷却 '+b.cool[i]+' 回合':u.role+' · 2 能量'}</small>`,'ability',G.skills[u.role],!G.canUse(b,i)||!!b.outcome)).join('')}
 <div class="commands">${btn('act:attack',icon('swords',31)+' 协同攻击','primary','小队全体攻击，获得 1 能量',!!b.outcome)}
 ${btn('act:guard',icon('guard',28)+' 防御反击','minor','减伤 78%，造成 58% 伤害，获得 1 能量',!!b.outcome)}</div></div>
 </section>`
}

export function story({ui,s,cards,faces,area,backdrops,route}){
 const r=ui.reader, shot=r.shots[0], f=shot||r.frames[r.at], e=cards.get(r.id)
 const base=f.options?r.frames.slice(0,r.at).reverse().find(l=>l.text)||f:f
 const extra=!!r.assets, fav=(extra?s.scenes:s).favorites.includes(r.id)
 const cast=extra?[]:base.cast||[]
 const last=r.at===r.frames.length-1
 const fight=last&&!r.waiting&&canEnter(r,s,route)
 const scene=area&&backdrops.has(area.id)
 return `<section class="reader ${ui.hide?'conceal':''} ${extra?'externalStory'+(!f.text&&!f.options?' stillOnly':''):'bg-'+base.bg}">
 ${scene?`<img class="chapterArt" alt="" src="/chapters/${area.id}.png"><div class="chapterVeil"></div>`:''}
 <div class="sceneCast${shot?' interlude':''}">${cast.map((art,i)=>{
    const step=cast.length>3?100/cast.length:cast.length===3?29:38
    const width=cast.length>3?`width:${Math.round(1280*Math.sqrt(3/cast.length))}px;`:''
    const style=`${width}left:${50+(i-(cast.length-1)/2)*step}%;--fx:${focus(art)[0]}%;--fy:${focus(art)[1]}%`
    return actor(art,style,base.focus&&base.focus!==art,faces,base.expressions?.[i])
  }).join('')}</div>
 ${btn('advance','','surface','下一句')}
 <div class="readControls">
 ${square('exitStory','back','保存并退出')}
 <span>${extra?esc(e.title):r.stage!==null?G.designation(r.stage)+'　'+G.stage(r.stage).title:categories[categoryOf(e)]+'　'+esc(r.id.split('/').pop())}
 ${area?`<small class="place">${area.place}</small>`:''}</span>
 ${square('fav:'+r.id,'heart',fav?'取消收藏':'收藏',fav?'lit':'')}
 ${extra||area?square('sound',s.settings.sound?'sound':'mute',s.settings.sound?'静音':'开启声音'):''}
 ${shot?'':square('history','history','对话记录')}
 ${square('settings','settings','设置')}
 ${square('hide','eye','隐藏文字')}
 ${btn('autoRead',icon(ui.autoRead?'pause':'play',20)+' 自动','minor '+(ui.autoRead?'active':''))}
 ${btn('skip',icon('skip',21)+' 跳过','minor')}</div>
 ${extra?chapterControl(r,e,cards):''}
 ${f.options?`<div class="choices">${f.options.map((o,i)=>btn('answer:'+(i+1),esc(o),'choice '+(f.selected===i+1?'active':''))).join('')}</div>`:''}
 <div class="textbox" style="--scale:${s.settings.scale}" ${shot?'hidden':''}>
 <b class="speaker">${esc(base.name||'旁白')}</b>
 <p id="words"></p>
 <div class="readBottom">${btn('prev',icon('left',20)+' 上一句','link','上一句',r.at===0)} <small>${r.at+1} / ${r.frames.length}${r.waiting?'+':''}</small>
 ${replayButton({ui,s})}
 ${!f.options?btn('advance',fight?icon('swords',21)+' 迎战　'+G.stage(r.stage).name:last?'本篇结束　◆':'继续　◆',fight?'link meetFoe':'link'):''}</div></div>
 </section>`
}

function settings(s,ui,faces){
 const o=s.settings
 const slider=(key,text,min,max,step)=>`<label>${text}<input type="range" data-option="${key}" min="${min}" max="${max}" step="${step}" value="${o[key]}"><output>${o[key]}</output></label>`
 return `<div class="preferences">
 <label>玩家名字<input id="nickname" maxlength="16" value="${esc(s.name)}"></label>
 <div class="quickPrefs">${btn('sound',icon(o.sound?'sound':'mute',22)+(o.sound?' 音效开启':' 已静音'),'minor')}
 ${btn('motion','界面动效　'+(o.motion?'开':'关'),'minor')}
 ${faces&&Object.keys(faces).length?btn('expressions','表情差分　'+(o.expressions?'开':'关'),'minor','剧情与主页交谈时变换表情'):''}
 ${btn('font','文字大小　'+Math.round(o.scale*100)+'%','minor')}</div>
 ${qualitySwitch(ui.quality)}
 ${slider('music','音乐音量',0,100,1)}${slider('effects','音效音量',0,100,1)}
 ${slider('voice','语音音量',0,100,1)}
 ${slider('speed','逐字间隔 (ms)',0,90,1)}${slider('delay','自动停留 (ms)',800,7000,100)}
 <div>${btn('mixer',icon('music',21)+' 配乐与语音','minor')}${btn('export','导出存档','minor')}${btn('import','导入存档','minor')}<input id="file" type="file" accept=".json" hidden>
 ${btn('close','完成','primary')}</div>
 <small>本地离线存档　·　逐字间隔设为 0 可即时显示全文</small></div>`
}
export function dialog(ctx,type) {
 const {ui,s,route}=ctx
 const ok=(action,name)=>btn(action,name,'primary')
 const cancel=btn('close','取消','minor')
 const row=content=>`<div class="actions">${content}</div>`
 const wrap=(title,content,cls='',closable=true)=>`<div class="scrim"><div class="dialog frame ${cls}" role="dialog" aria-modal="true" aria-label="${title}">
 ${closable?square('close','close','关闭'):''}<h2>${title}</h2>${content}</div></div>`
 switch(type){
  case 'settings':return wrap('设置',settings(s,ui,ctx.faces),'prefs')
  case 'mixer':return wrap('配乐与语音',mixer(ctx),'wideDialog soundDialog')
  case 'chapters':return wrap('章节一览',chapterGrid(ctx),'atlasDialog')
  case 'voiceList':return wrap(G.byId[s.cover].name+' · 交谈',voiceList(ctx),'wideDialog voiceDialog')
  case 'voiceNotes':return wrap('交谈与祝福',voiceNotes(),'wideDialog')
  case 'showFaces':return wrap('表情一览',preview(ctx),'faceSheet')
  case 'missions':return wrap('观测任务',`<div class="tasks">${G.missions.map(m=>`<div>
  <span><b>${m.name}</b><small>${m.text}</small></span>${reward(m.gold,m.crystals)}
  ${s.claimed.includes(m.id)?'<small>已领取</small>':m.test(s)?ok('claim:'+m.id,'领取'):'<small>未完成</small>'}</div>`).join('')}</div>`,'wideDialog')
  case 'gift':return wrap('深海来信',`<div class="letter">${icon('gift',60)}
   <h3>生日快乐，兄弟！</h3><p>${esc(ctx.letter||'海面下的光要走很远，才会抵达这里。\n今天，整个拉莱耶为你亮灯。\n愿新的一岁，有时间玩喜欢的游戏，也有人陪你一起。')}</p>
   ${birthday(ctx)}${reward(G.gift.gold,G.gift.crystals)}</div>${row(s.claimed.includes('gift')?ok('close','已收下心意'):ok('claim:gift','拆开礼物'))}`,'gift')
  case 'outfit':{
   const u=G.byId[ui.dress]
   return wrap(u.name+' · 衣装',`<div class="wardrobe">${u.forms.map((a,i)=>btn('dress:'+a,sprite(a)+`<small>${G.artOf(s,u.id)===a?'使用中':'衣装 '+G.pad(i+1)}</small>`,'outfit '+(G.artOf(s,u.id)===a?'selected':''))).join('')}</div>`,'wideDialog')
  }
  case 'draw':return wrap('召唤结果',`<div class="drawn">${ui.drawn.map((u,i)=>`<div style="animation-delay:${i*.065}s">${tile(s,u,'detail:'+u.id)}<small>${u.fresh?'新伙伴！':'+300 金币'}</small></div>`).join('')}</div>${row(ok('close','收下'))}`,'wideDialog')
  case 'guide':return wrap('战斗说明',`<div class="guide">
   <p>全队共用生命和能量。协同攻击或防御反击回复 1 点能量，防御时本回合减伤 78%。</p>
   <p>消耗 2 点能量可释放技能，技能会随队伍攻击一同使出。冷却 2 回合。队长攻击提升 15%，命中弱点时个人伤害再提升 35%。</p>
   <p>击倒敌人即可通关。20 回合未能取胜时将撤退。挑战无需消耗资源。</p>
   ${ui.battle.allies.map(u=>`<p><b>${u.skill}</b>　${G.skills[u.role]}</p>`).join('')}</div>`)
  case 'retreat':return wrap('撤退',`<p>返回关卡选择？此次挑战不会获得奖励。</p>${row(cancel+ok('quitFight','撤退'))}`)
  case 'result':{
   const b=ui.battle, r=ui.prize
   return wrap(r?'作战胜利':'挑战结束',r?`<div class="victory">${stars(r.stars)}<h3>${b.foe.title}　·　${b.turn} 回合</h3>
    <p>${r.first?'首通':'再战'}奖励</p>${reward(r.gold,r.crystals)}</div>
    ${row(btn('quitFight','关卡选择','minor')+btn('replayStory','回顾剧情','minor')+(b.foe.n+1<route.length?ok('nextStage','下一关　›'):ok('go:home','返回主页')))}`:
    `<p>${b.hp?'已到达 20 回合上限。':'小队生命耗尽。'}试试强化队员，或在敌方重击时选择防御。</p>${row(btn('quitFight','关卡选择','minor')+ok('fight','再次挑战'))}`,'',false)
  }
  case 'history':return wrap('对话记录',`<div class="log">${ui.reader.frames.slice(0,ui.reader.at+1).map((f,i)=>btn('line:'+i,`<b>${esc(f.options?'选择':f.name||'旁白')}</b><span>${esc(f.options?f.options[f.selected-1]||'等待选择':f.text||'画面')}</span>`)).join('')}</div>`,'wideDialog')
  case 'skip':return wrap('跳过剧情',`<p>跳过本篇？仍可在回想里重新阅读。</p>${row(cancel+(canEnter(ui.reader,s,route)?btn('skipYes','仅跳过','minor')+ok('skipFight','直接迎战'):ok('skipYes','跳过')))}`)
  case 'finished':return wrap('本篇结束',`<p>${esc(ctx.cards.get(ui.reader.id).title)}</p>
  ${row(btn('exitStory',ui.reader.origin==='quest'?'关卡选择':'返回回想','minor')+btn('restart','重新阅读','minor')+
    (canEnter(ui.reader,s,route)?ok('fight','开始战斗'):ui.nextId?ok('nextStory','下一篇　›'):''))}`,'',false)
  case 'replace':return wrap('恢复存档',`<p>载入「${esc(ui.importing.name)}」的进度？当前进度将被覆盖。</p>${row(cancel+ok('replaceSave','确认导入'))}`)
 }
}
