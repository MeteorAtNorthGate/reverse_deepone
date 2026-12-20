import * as G from './game.mjs'
import {hero} from './expressions.mjs'
import {playlist} from './home-voice.mjs'
import {icon,btn,square,esc,portrait,sprite,tag,stars,num,reward,astro} from './ui.mjs'

const sections = [
 ['home','home','主页','HOME'],['units','unit','角色','UNIT'],['team','team','编队','PARTY'],
 ['quest','swords','出击','QUEST'],['summon','summon','召唤','SUMMON'],['archive','book','回想','ARCHIVE']
]
export function chrome({s,ui}) {
 const page=ui.page
 const current=page==='extras'?['extras','book','成人回想','18+']:page==='files'?['files','book','素材库','MEDIA  18+']:page==='gallery'?['gallery','book','人物图鉴','GALLERY']:sections.find(a=>a[0]===page)
 return `<header>
 <div class="lefttop">${page==='home'?
  btn('settings',`<span class="rank"><small>RANK</small><b>${G.rank(s)}</b></span><span class="user"><strong>${esc(s.name)} ${icon('edit',17)}</strong><span class="track"><i style="width:${(s.victories%3)*100/3}%"></i></span><small>EXP　${s.victories%3} / 3</small></span>`,'profile','观测者资料与设置'):
  `${page==='extras'?square('go:archive','back','返回回想'):page==='files'?square('go:extras','back','返回成人回想'):square('back','back','返回主页')}<h1>${current[2]} <small>${current[3]}</small></h1>`}
 </div>
 <div class="wallet">${btn('go:units',icon('coin',36)+num(s.gold)+icon('plus',16),'balance','金币 · 用于角色强化')}
 ${btn('go:summon',icon('diamond',37)+num(s.crystals)+icon('plus',16),'balance','星晶 · 用于召唤')}</div>
 <div class="tools">${square('sound',s.settings.sound?'sound':'mute',s.settings.sound?'静音':'开启声音')}
 ${square('full','full','全屏')}${square('settings','settings','设置')}</div>
 </header><nav>${sections.map(([key,ic,cn,en])=>btn('go:'+key,`${icon(ic,42)}<span>${cn}<small>${en}</small></span>`,page===key||(['gallery','extras','files'].includes(page)&&key==='archive')?'active':'')).join('')}</nav>`
}
function banner({ui}){
 const promos=[
  ['召唤','群星的邀约','首抽必得新伙伴','go:summon','1042','104206'],
  ['回想','月下的记忆','重温那些未尽的故事','archive:memorial','1014','101403'],
  ['活动','梦境回廊','翻开一篇特别的故事','archive:event','1007','100707']
 ]
 const [small,title,subtitle,action,id,art]=promos[ui.banner]
 return `<aside class="promo">
  ${btn(action,`${portrait(null,id,'',art)}<span><em>${small}</em><b>${title}</b><small>${subtitle}　›</small></span>`,'poster p'+ui.banner)}
  <div class="dots">${promos.map((p,i)=>btn('banner:'+i,'<i></i>',i===ui.banner?'on':'',p[1])).join('')}</div>
 </aside>`
}
export function home(ctx) {
 const {s,ui,route}=ctx, u=G.byId[s.cover], n=Math.min(s.stars.length,route.length-1)
 const claimable=G.missions.some(m=>m.test(s)&&!s.claimed.includes(m.id))
 const shortcut=(a,i,label,badge)=>btn(a,`<span>${icon(i,31)}</span><b>${label}</b>${badge?'<i class="dot"></i>':''}`,'shortcut')
 return `<section class="home enter">
 <div class="sea"></div><div class="motes">${Array.from({length:28},(_,i)=>`<i style="--x:${(i*37)%100}%;--t:${9+i%6}s;--d:-${i*.79}s"></i>`).join('')}</div>
 ${btn('talk',hero(G.artOf(s,u.id),ctx.faces),'partner','与'+u.name+'交谈')}
 <div class="shortcuts">
 ${shortcut('missions','tasks','任务',claimable)}
 ${shortcut('gift','gift','礼物',!s.claimed.includes('gift'))}
 ${shortcut('outfit','clothes','衣装',false)}
 </div>
 ${banner(ctx)}
 <div class="signature">
 ${btn('partner:-1',icon('left',25),'','上一位')}
 ${btn('detail:'+u.id,`<b>${u.name}</b><small>${u.english}</small>`,'nameplate','角色详情')}
 ${btn('partner:1',icon('right',25),'','下一位')}
 </div>
 ${playlist(ctx)?.length?btn('voiceList',icon('list',23)+' 交谈','voiceIndex','查看当前衣装的交谈列表'):''}
 <div class="launch">${btn('go:quest',`${astro()}<span class="portal"></span>
 <span class="portalLabel">${icon('swords',65)}<b>出击</b><small>Q U E S T</small></span>`,'gate','出击 · 选择关卡')}
 ${btn('go:quest',`<small>MAIN STORY　 /　${G.designation(n)}</small><b>${G.chapters[Math.floor(n/10)]}</b>${icon('right',26)}`,'chapterLink')}
 ${s.resume?btn('resume',icon('book',23)+' 继续阅读','resumeLink'):''}</div>
 <div class="speech" role="status" aria-live="polite" hidden></div>
 </section>`
}

const spots=[[73,345],[211,207],[365,274],[531,173],[710,226],[828,350],[668,451],[487,387],[329,497],[142,480]]
export function quest({ui,s,route,area}){
 const n=ui.n, f=G.stage(n), start=f.chapter*10, total=route.length
 const cleared=s.stars.slice(start,start+10), score=cleared.reduce((a,b)=>a+b,0)
 const locked=n>s.stars.length
 const points=spots.map(p=>p.join(',')).join(' ')
 return `<section class="quest page enter">
  <div class="map">
   <div class="chapter">${square('chapter:-1','left','上一章')}<div>
   <small>CHAPTER　${G.pad(f.chapter+1)}　 /　${G.pad(Math.ceil(total/10))}</small>
   <h2>${G.chapters[f.chapter]}</h2></div>${square('chapter:1','right','下一章')}</div>
   <svg viewBox="0 0 920 568" class="route" aria-hidden="true">
    <polyline points="${points}" fill="none" stroke="#b2dfff88" stroke-width="2" stroke-dasharray="6 6"/>
    <polyline points="${points.split(' ').slice(0,cleared.length+1).join(' ')}" fill="none" stroke="#ffe5a2" stroke-width="3"/>
   </svg>
   ${spots.map(([x,y],i)=>{
     const k=start+i,done=s.stars[k]
     if(k>=total) return ''
     return `<div class="waypoint" style="left:${x}px;top:${y}px">
      ${btn('stage:'+k,`<span>${k>s.stars.length?icon('lock',26):i===9?icon('swords',34):G.pad(i+1)}</span>`,
         (k===n?'selected ':'')+(done?'cleared':k>s.stars.length?'locked':'next'),G.designation(k)+' '+G.stage(k).title)}
      ${done?stars(done):k===s.stars.length?'<small>NEXT</small>':`<small>${G.designation(k)}</small>`}</div>`
    }).join('')}
   <div class="mapfoot">${btn('chapters',icon('list',20)+' 章节一览','minor')}${btn('latest','定位进度','minor')}<span>★　${score} / 30</span></div>
  </div>
  <article class="stage frame">
   <small>STAGE　${G.designation(n)}　${f.boss?'BOSS':area?.place||''}</small>
   <h2>${f.title}</h2>
   <div class="enemyPeek"><img src="/art/${f.art}.png" alt=""><b>${f.name}</b></div>
   <p>推荐等级　Lv. ${f.level}<span>弱点　<span style="color:${G.colors[f.weak]}">${G.elements[f.weak]}</span></span></p>
   <p>${s.stars[n]?'再战奖励':'首通奖励'} ${s.stars[n]?reward(Math.round(f.gold*.35),0):reward(f.gold,f.crystals)}</p>
   <p class="teamlink">小队战力　${G.power(s)} ${btn('go:team','调整编队 ›','link')}</p>
   <div class="goRow">${btn('storyStage',icon('book',24)+(locked?' 阅读剧情':' 剧情出击'),'primary',locked?'只阅读剧情':'读完本篇后进入战斗')}
   ${btn('fight',locked?icon('lock',24)+' 未解锁':'直接战斗','minor',locked?'通关前一关后开放':'跳过阅读，直接迎战',locked)}</div>
   <small class="labels">${locked?'先通关前一关，也可以直接阅读本篇。':`三星条件　胜利 / ${f.limit} 回合内 / 生命 ≥ 50%`}</small>
  </article>
 </section>`
}

export function tile(s,u,action,chosen=false){
 const owned=s.owned[u.id]
 return btn(action,`<div>${portrait(s,u.id)}${tag(u.id)}
 ${!owned?icon('lock',26):s.team.includes(u.id)?'<small>出战</small>':''}</div><b>${u.name}</b><small>${owned?'Lv. '+owned:'未获得'} · ${u.role}</small>`,
 'tile '+(chosen?'selected ':'')+(!owned?'unknown':''),u.name)
}
export function units({s,ui}){
 const u=G.byId[ui.id], st=G.stats(s,u.id), owned=s.owned[u.id]
 return `<section class="units page enter">
 <div class="unitArt">${astro()}${sprite(G.artOf(s,u.id))}</div>
 <article class="unitInfo frame">
 <small>${u.english}　/　${u.role}</small><h2>${tag(u.id)} ${u.name}</h2>
 <div class="attributes"><span>等级<b>Lv. ${st.lv}</b></span><span>攻击<b>${st.atk}</b></span><span>生命<b>${st.hp}</b></span></div>
 <h3>${icon('star',23)} ${u.skill}</h3><p>${G.skills[u.role]}</p>
 ${owned?`<div class="goRow">${btn('cover',s.cover===u.id?'主页伙伴':'设为伙伴','minor','',s.cover===u.id)}
 ${btn('outfit:'+u.id,'更换衣装','minor','',u.forms.length<2)}</div>
 ${btn('train',st.lv===60?'已达上限':`强化　${reward(G.levelFee(st.lv),0)}`,'primary wide','',st.lv===60||s.gold<G.levelFee(st.lv))}`:btn('go:summon','前往召唤','primary wide')}
 <div class="goRow">${btn('related:'+u.id,'相关故事','link')}　/　${btn('gallery:'+u.id,'人物图鉴','link')}</div>
 </article>
 <div class="unitGrid">${G.units.map(a=>tile(s,a,'unit:'+a.id,u.id===a.id)).join('')}</div>
 </section>`
}
export function team({s,ui}){
 return `<section class="page team enter">
 <article class="formation">
 <div class="toolbar"><h2>出战小队</h2><span>总战力　<b>${num(G.power(s))}</b></span></div>
 <div class="slots">${s.team.map((id,i)=>{
  const u=G.byId[id], st=G.stats(s,id)
  return btn('slot:'+i,`<small>${i===0?'队长 · 攻击 +15%':'MEMBER　0'+(i+1)}</small>
  <div>${portrait(s,id)}</div>
  <h3>${tag(id)} ${u.name}</h3>
  <p>Lv. ${st.lv}　/　${u.role}</p><b>${u.skill}</b><small>${G.skills[u.role]}</small>`,'slot frame '+(ui.slot===i?'selected':''),u.name+' · 选择位置')
 }).join('')}</div>
 <div class="toolbar">${btn('optimize','自动编队','minor')}<span>先选位置，再点右侧角色替换或交换。</span>${btn('go:quest','关卡选择　›','primary')}</div>
 </article>
 <aside class="roster"><h3>可用角色　${Object.keys(s.owned).length} / ${G.units.length}</h3>
 <div class="unitGrid">${G.units.filter(u=>s.owned[u.id]).map(u=>tile(s,u,'assign:'+u.id,s.team[ui.slot]===u.id)).join('')}</div>
 </aside></section>`
}
export function summon({s}){
 return `<section class="page summon enter"><div class="spell">${astro()}${sprite('100702')}${sprite('104206')}${sprite('101403')}</div>
 <article class="frame"><small>STELLAR　 CALL</small><h2>群星的邀约</h2>
 <p>在星海深处，寻找与你并肩的同伴。</p>
 <div class="summonDesc">第 1、6、11… 次召唤优先获得未拥有的伙伴。其余每次从 12 人中等概率抽取。已拥有的角色转换为 300 金币。</div>
 <p>已召唤　${s.draws} 次　　已拥有　${Object.keys(s.owned).length} / 12</p>
 ${btn('draw:1','召唤一次　'+reward(0,100),'primary wide','',s.crystals<100)}
 ${btn('draw:10','召唤十次　'+reward(0,1000),'primary wide','',s.crystals<1000)}
 ${btn('missions','从任务和首通奖励获取星晶　›','link')}</article></section>`
}
export const categories={quest:'主线篇章',side:'其他篇章',event:'活动故事',character:'角色故事',room:'房间对话',memorial:'纪念故事',favorite:'我的收藏'}
export const categoryOf=e=>e.category==='quest'&&e.id.split('/').pop().startsWith('100110')?'side':e.category
export function filtered({ui,s,catalog}){
 const q=ui.search.trim().toLowerCase(), fav=new Set(s.favorites), read=new Set(s.read)
 return catalog.filter(e=>(ui.category==='favorite'?fav.has(e.id):categoryOf(e)===ui.category)
    && (!ui.group||e.group===ui.group)&&(!ui.unread||!read.has(e.id))&&(!q||e.query.includes(q)))
}
export function archiveList(ctx){
 const {ui,s}=ctx, rows=filtered(ctx), last=Math.max(0,Math.ceil(rows.length/7)-1)
 ui.p=Math.min(last,Math.max(0,ui.p))
 return `<div class="rows">${rows.slice(ui.p*7,ui.p*7+7).map(e=>`<div class="storyRow">
 ${btn('read:'+e.id,`<small>${esc(e.id.split('/').pop())}<em>${s.read.includes(e.id)?'已读':e.choices?'含选项':'未读'}</em></small>
 <span><b>${esc(e.title)}</b><small>${esc(e.names.join('　')||categories[categoryOf(e)])}</small></span>${icon('right',24)}`,'rowLink')}
 ${btn('fav:'+e.id,icon('heart',26),'heart '+(s.favorites.includes(e.id)?'lit':''),'切换收藏')}</div>`).join('')||'<p class="empty">没有匹配的故事</p>'}</div>
 <div class="pager"><span>共 ${num(rows.length)} 篇</span>${btn('page:first','首页','link','',!ui.p)}
 ${btn('page:-1',icon('left',25),'','上页',!ui.p)} ${ui.p+1} / ${last+1}
 ${btn('page:1',icon('right',25),'','下页',ui.p===last)}${btn('page:last','末页','link','',ui.p===last)}</div>`
}
export function archive(ctx){
 const {ui,catalog,s}=ctx, counts={}
 for(const e of catalog){const c=categoryOf(e);counts[c]=(counts[c]||0)+1}
 counts.favorite=s.favorites.length
 const groups=[...new Set(catalog.filter(e=>categoryOf(e)===ui.category&&e.group).map(e=>e.group))]
 return `<section class="archive page enter">
 <aside><small>已读　${s.read.length} / ${num(catalog.length)}</small>
 ${btn('gallery:',icon('unit',23)+' 人物图鉴','minor')}
 ${Object.entries(categories).map(([key,label])=>btn('archive:'+key,label+`<small>${counts[key]||0}</small>`,'tab '+(ui.category===key?'on':''))).join('')}
 ${s.resume?btn('resume',icon('book',22)+' 继续阅读','primary wide'):''}</aside>
 <article class="frame">
 <div class="search">${icon('search',25)}<input id="search" placeholder="搜索编号、人物或首句" aria-label="搜索故事" autocomplete="off" value="${esc(ui.search)}">
 ${groups.length?`<select id="group" aria-label="选择分组"><option value="">全部分组</option>${groups.map(g=>`<option value="${g}" ${g===ui.group?'selected':''}>${G.byId[g]?.name||g}</option>`).join('')}</select>`:''}
 <label><input type="checkbox" id="unread" ${ui.unread?'checked':''}> 仅未读</label>${btn('extras','成人回想　18+','minor annexEntry')}</div>
 <div id="results">${archiveList(ctx)}</div></article></section>`
}
