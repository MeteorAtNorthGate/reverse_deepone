import {byId,colors,elements,artOf} from './game.mjs'

const shapes={
 music:'M17 33V11L41 5V28M17 18L41 12M17 34C17 42 3 45 3 37C3 30 17 27 17 34ZM41 28C41 36 27 39 27 31C27 24 41 21 41 28Z',
 home:'M3 21 24 5 45 21 39 21 39 41 28 41V28H20V41H9V21ZM6 24H2L24 3 46 24H42M22 17l2 -3 2 3 -2 3Z',
 book:'M24 13Q15 6 4 9V38Q15 35 24 42Q33 35 44 38V9Q33 6 24 13V42M9 14Q16 14 20 17M9 20Q16 20 20 23M9 26Q16 26 20 29M30 17 34 13 38 17V28L34 24 30 28Z',
 team:'M31 14a7 7 0 1 1-14 0 7 7 0 0 1 14 0M11 40V35Q11 25 24 25T37 35V40ZM12 12a6 6 0 1 0 1 11M13 26Q3 26 3 35V37H7M36 12a6 6 0 1 1-1 11M35 26Q45 26 45 35V37H41M20 27 24 33 28 27',
 unit:'M11 4H37L43 10V38L37 44H11L5 38V10ZM31 18a7 7 0 1 0-14 0 7 7 0 1 0 14 0M12 36Q14 27 24 27T36 36H12ZM16 10 12 10V15M32 10H36V15M24 29V35',
 star:'M24 2 29 17 45 20 32 30 37 45 24 36 11 45 16 30 3 20 19 17ZM24 10V26L11 22M24 26 37 22M24 26 16 39M24 26 32 39',
 summon:'M24 2 42 13V35L24 46 6 35V13ZM6 13 24 22 42 13M6 35 24 22 42 35M24 2V46M24 8 32 22 24 39 16 22Z',
 swords:'M6 4 15 7 34 27 28 33 8 13ZM26 36 37 25M32 31 42 41M40 44 45 39M19 25 13 31 18 36M13 26 21 35M15 32 6 41M4 39 9 44M27 14 35 6 44 4 41 13 33 21M12 10 29 28',
 gift:'M4 18H44V26H4ZM7 27V42H41V27M20 18V42M28 18V42M24 17Q16 1 10 9T24 17Q32 1 38 9T24 17M23 14 17 8M25 14 31 8',
 tasks:'M13 10H7V43H41V10H35M16 7H20Q20 1 24 1T28 7H32V13H16ZM13 22 16 25 22 19M26 22H35M13 33 16 36 22 30M26 33H35',
 clothes:'M16 5Q24 16 32 5L45 14 39 23 34 20 37 42H11L14 20 9 23 3 14ZM16 5Q24 27 32 5M24 15V35M13 36H35',
 settings:'M20 3H28L30 9 34 11 40 9 45 16 40 21V27L45 32 40 39 34 37 30 39 28 45H20L18 39 14 37 8 39 3 32 8 27V21L3 16 8 9 14 11 18 9ZM32 24A8 8 0 1 1 16 24 8 8 0 1 1 32 24Z',
 sound:'M4 17H12L23 7V41L12 31H4ZM29 16Q37 24 29 32M35 8Q51 24 35 40',
 mute:'M4 17H12L23 7V41L12 31H4ZM30 18 43 31M43 18 30 31',
 full:'M5 18V5H18M30 5H43V18M43 30V43H30M18 43H5V30',
 diamond:'M24 2 43 19 24 46 5 19ZM5 19H43M24 2 17 19 24 46 31 19Z',
 coin:'M44 24A20 20 0 1 1 4 24 20 20 0 1 1 44 24M39 24A15 15 0 1 1 9 24 15 15 0 1 1 39 24M25 15 17 24 23 32 31 24Z',
 close:'M10 10 38 38M38 10 10 38', right:'M17 9 32 24 17 39', left:'M31 9 16 24 31 39',
 back:'M24 9 8 24 24 39M9 24H43', lock:'M10 20H38V41H10ZM15 20V13A9 9 0 1 1 33 13V20M24 28V34',
 plus:'M6 24H42M24 6V42', check:'M6 25 18 36 42 11', play:'M13 7 39 24 13 41Z',
 skip:'M4 10 21 24 4 38ZM21 10 38 24 21 38ZM43 10V38', pause:'M17 10V38M31 10V38',
 history:'M9 13H1V5M5 13A20 20 0 1 1 4 32M24 12V25L34 30',
 eye:'M2 24Q24 -4 46 24 24 52 2 24ZM32 24A8 8 0 1 1 16 24 8 8 0 1 1 32 24',
 search:'M35 20A15 15 0 1 1 5 20 15 15 0 1 1 35 20M31 31 44 44',
 heart:'M24 42 6 24C-6 10 12 -2 24 12 36 -2 54 10 42 24Z',
 guard:'M5 10Q15 9 24 3 33 9 43 10 44 33 24 45 4 33 5 10ZM24 10V37M11 15 24 20 37 15',
 info:'M44 24A20 20 0 1 1 4 24 20 20 0 1 1 44 24M24 14V16M21 22H24V34M20 34H28',
 save:'M7 5H34L42 13V43H7ZM15 5V17H33V5M15 41V27H34V41',
 edit:'M8 32 34 6 42 14 16 40 5 43ZM29 11 37 19M8 32 16 40',
 list:'M5 10H10M5 24H10M5 38H10M17 10H44M17 24H44M17 38H44'
}
export function icon(name,size=32){
 return `<svg class="ic i-${name}" width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${shapes[name]}"/></svg>`
}
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export const btn=(action,body,cls='',title='',disabled=false)=>
 `<button type="button" data-act="${esc(action)}" class="${cls}" ${title?`title="${esc(title)}" aria-label="${esc(title)}"`:''} ${disabled?'disabled':''}>${body}</button>`
export const square=(act,ic,title,cls='')=>btn(act,icon(ic,27),'square '+cls,title)
export const num=n=>n.toLocaleString('en-US')
export const tag=id=>`<span class="element" style="--el:${colors[byId[id].element]}">${elements[byId[id].element]}</span>`
export const sprite=(art,cls='',style='')=>`<img class="sprite ${cls}" data-art="${art}" src="/media/character/${art}/adv/image/${art}.png" style="${style}" draggable="false" alt="">`
export const faces={
  ...Object.fromEntries(Object.values(byId).map(u=>[u.art,u.face])),
  100103:[52,42],100104:[52,42],100105:[55,39],100106:[53,42],100107:[52,42],
  100203:[50,39],100205:[50,39],100303:[50,51],100305:[50,51],100403:[49,37],
  100502:[50,43],100703:[49,44],100704:[49,44],100707:[49,44],100802:[50,34],
  101002:[51,36],101102:[50,41],101405:[51,42],101602:[55,32],101703:[50,47],
  101802:[51,45],101902:[50,42],102002:[49,45],102102:[49,33],102202:[50,28],
  102302:[48,33],102402:[52,42],102502:[50,26],102703:[49,51],102803:[50,35],
  102904:[49,45],102905:[49,45],103303:[50,38],103506:[51,42],104104:[50,41],
  104205:[50,40],104206:[50,40],104207:[50,40],
  103003:[50,39],103103:[50,43],103203:[50,42],103403:[51,41],103603:[52,46],
  103704:[50,42],103803:[51,46],103903:[51,46],104003:[51,41],104304:[50,42],
  104503:[51,37],104604:[50,38],104704:[50,40],104803:[51,41],104903:[50,43],
  105003:[51,44],105103:[50,39],105204:[50,43],105304:[50,38],105404:[50,43],
  105703:[50,39],105803:[50,44],181604:[50,46],190804:[51,34],191204:[50,34],
  191704:[50,49],195804:[50,35],192304:[50,37],192004:[50,36],193304:[50,43]
}
export const focus=art=>faces[art]||[50,40]
export function portrait(s,id,cls='',override=''){
 const art=override||artOf(s,id), [x,y]=focus(art)
 return sprite(art,'portrait '+cls,`--fx:${x}%;--fy:${y}%`)
}
export function reward(gold,crystals){
 return `<span class="rewards">${gold?icon('coin',26)+num(gold):''} ${crystals?icon('diamond',26)+num(crystals):''}</span>`
}
export function stars(n){
 return `<span class="stars">${[1,2,3].map(i=>`<b class="${n>=i?'lit':''}">★</b>`).join('')}</span>`
}
export function astro(){
 const repeat=(amount,draw)=>Array.from({length:amount},(_,i)=>`<g transform="rotate(${360*i/amount})">${draw(i)}</g>`).join('')
 return `<svg class="astro" viewBox="-200 -200 400 400" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true">
 <circle r="171"/><circle r="167" stroke-width=".6"/><circle r="147"/><circle r="139" stroke-width=".6"/>
 ${repeat(120,i=>`<path d="M0 -164V-${i%5?159:150}"/>`)}
 ${repeat(8,i=>`<path d="M-33 -145Q-12 -146 0 -191Q12 -146 33 -145M0 -195L5 -170L0 -154L-5 -170Z"/>
 <path fill="currentColor" d="M0 -192L2 -170L0 -162L-2 -170Z"/><path d="M0 -148L102 -102L145 0"/>
 <circle cy="-143" r="3" fill="currentColor"/>`)}
 ${repeat(4,()=>'<path d="M-102 -103Q0 -181 102 -103Q0 -152 -102 -103M-73 -124L73 124" opacity=".5"/>')}
 </svg>`
}
