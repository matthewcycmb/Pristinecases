import {makeStudio} from './studio.js';

const $=s=>document.querySelector(s);
const media=JSON.parse($('#media').textContent);
const stills=media.stills||{};
const canvas=$('#stage'),poster=$('#still'),viewport=$('#viewport');
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const sections=[
  ['packed','Pouch'],['case','Case'],['card','Card'],['pack','Booster'],['note','Note'],['coupon','Coupon']
];
const copy={
  packed:['The pouch','Inside your','Pristine order.','A clear iPhone 17e case, a Jirachi ex card and a Scarlet ex booster pack.'],
  pouch:['The pouch','The Pristine','pouch.','A clear resealable pouch, 120 × 220 mm, with the Pristine wordmark printed on the front.'],
  case:['The case','Made for','iPhone 17e.','A clear case with a window for your favourite card. iPhone not included.'],
  card:['The card','Jirachi ex.','','Turn the card in the light, then slide it into the clear pocket on the case.'],
  pack:['The booster','Scarlet ex.','','One sealed Pokémon booster pack sits just behind the clear case.'],
  note:['The note','A note from','Pristine.','A thank-you note printed on both sides. Zoom in to read it.'],
  coupon:['The coupon','HK$100 off.','','Turn your coupon over for a code to use on a Pristine phone case.'],
  all:['All items','The full set.','','Choose an item to take a closer look, or put everything back in the pouch.']
};
const icons={
  play:'<path d="M6 4q0-2 2-1l13 8q1 1 0 2L8 21q-2 1-2-1Z"/>',
  pause:'<path d="M5 4h5v16H5zM14 4h5v16h-5z"/>',
  flip:'<path d="M3 12a9 9 0 0 1 15.5-6.3L21 8m-5.5 0H21V2.5M21 12a9 9 0 0 1-15.5 6.3L3 16m5.5 0H3v5.5"/>',
  insert:'<rect x="5" y="2" width="14" height="20" rx="3"/><path d="M5 10h14m-9-5h4M12 12v6m-3-3 3 3 3-3"/>',
  zoom:'<circle cx="10.5" cy="10.5" r="6.8"/><path d="M15 16l5.5 5M8 10.5h5m-2.5-2.5v5"/>',
  pouch:'<rect x="5" y="2" width="14" height="20" rx="3"/><path d="M5 9h14m-9-3.5h4"/>',
  copy:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5V4q0-1-1-1H4q-1 0-1 1v10q0 1 1 1h1"/>'
};
let studio,chapter=0,view='packed',zoom=1,playing=false,paused=false,elapsed=0,frame=0,lastTime=0;
const buttons=sections.map(([key,name],i)=>{
  const b=document.createElement('button');
  b.innerHTML='<small>0'+(i+1)+'</small>'+name;
  b.onclick=()=>choose(key);
  $('#parts').append(b);
  return b;
});
function useStill(){
  if(!stills[view])return;
  poster.hidden=false;poster.src=stills[view];poster.alt=$('#title').textContent;
  poster.style.setProperty('--zoom',zoom);
}
function progress(fraction){
  buttons.forEach((b,i)=>{
    const value=i===chapter?fraction:playing&&i<chapter?1:0;
    b.style.setProperty('--progress',(value*100)+'%');
  });
}
function labelPlay(){
  const button=$('#play span');
  button.textContent=playing?'Pause':paused?'Resume':chapter===0?'Play unboxing':chapter===-1?'Play again':'Play from here';
  $('#play svg').innerHTML=playing?icons.pause:icons.play;
}
function action(){
  const actions={
    case:['insert','Insert card'],card:['insert','See in case'],inserted:['insert',chapter===1?'Remove card':'Show card'],
    all:['pouch','Pack it up'],pack:['zoom',zoom>1?'Reset zoom':'Look closer'],couponback:['copy','Copy code']
  };
  const [icon,text]=actions[view]||['flip',view.endsWith('back')?'Show front':'Flip over'];
  $('#action svg').innerHTML=icons[icon];$('#action span').textContent=text;
}
function paint(instant=false){
  const key=chapter===-1?'all':chapter===0&&view.startsWith('pouch')?'pouch':sections[chapter][0];
  const [category,heading,second,description]=copy[key];
  $('#index').hidden=chapter===-1;
  $('.step i').hidden=chapter===-1;
  $('#index').textContent='0'+(chapter+1)+' / 06';
  $('#category').textContent=category;
  $('#title').textContent=heading;
  if(second){
    const span=document.createElement('span');
    span.textContent=second;
    $('#title').append(' ',span);
  }
  const desc=$('#description');
  desc.textContent=description;
  if(view==='packedback')desc.textContent='A thank-you note and an HK$100 coupon sit behind the case and booster pack.';
  if(view==='couponback')desc.textContent='Use '+media.promo+' at checkout. Valid once per customer on one case per order.';
  if(view==='inserted')desc.textContent='Jirachi ex sits in the display pocket. Take the card out to swap it for another.';
  if(!studio&&view==='all')desc.textContent='The case, card, booster pack, pouch, thank-you note and coupon.';
  if(!instant&&!reduced())$('#words').animate([{opacity:.36,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:320,easing:'cubic-bezier(.2,.7,.2,1)'});
  $('#all span').textContent=chapter===-1?'Packed':'All items';
  buttons.forEach((b,i)=>b.setAttribute('aria-current',i===chapter?'step':'false'));
  const canFlip=/^(case|inserted|couponback)/.test(view);
  $('.gesture span').textContent=view==='all'?'Select an item':canFlip?'Drag to rotate · Tap to flip':'Drag to rotate';
  progress(playing?elapsed/durations[chapter]:1);
  labelPlay();action();
}
function show(key,instant=false){
  view=key;zoom=1;
  $('#plus').disabled=$('#minus').disabled=false;
  paint(instant);
  if(studio)studio.show(view,instant);else useStill();
}
function choose(key,instant=false){
  halt();
  const raw=key.replace(/back$/,'');
  chapter=raw==='pouch'?0:sections.findIndex(s=>s[0]===raw);
  show(key,instant);
}
function step(direction){
  choose(sections[chapter<0?(direction>0?0:5):(chapter+direction+6)%6][0]);
}
function magnify(value){
  zoom=Math.min(2.65,Math.max(.78,value));
  $('#plus').disabled=zoom>=2.65;$('#minus').disabled=zoom<=.78;
  if(studio)studio.zoom(zoom);else useStill();
  action();
}
async function interact(){
  halt();
  if(view==='couponback'){
    try{
      await navigator.clipboard.writeText(media.promo);
      if(view==='couponback')$('#action span').textContent='Copied';
    }catch{
      if(view!=='couponback')return;
      const node=$('#description').firstChild,start=node.textContent.indexOf(media.promo);
      if(start<0)return;
      const range=document.createRange();
      range.setStart(node,start);range.setEnd(node,start+media.promo.length);
      getSelection().removeAllRanges();getSelection().addRange(range);
    }
  }else if(view==='all')choose('packed');
  else if(view==='case'||view==='card')show('inserted');
  else if(view==='inserted')show(sections[chapter][0]);
  else if(view==='pack')magnify(zoom>1?1:1.35);
  else show(view.endsWith('back')?view.slice(0,-4):view+'back');
}

// A manual chapter jump always takes priority over the guided reveal.
const durations=[3300,3750,4600,3200,4400,4900];
let cue=false;
function halt(pause=false){
  cancelAnimationFrame(frame);
  studio?.freeze(pause);
  playing=false;paused=pause;
  if(!pause){elapsed=0;cue=false;progress(1)}
  labelPlay();
}
function tick(now){
  if(!playing)return;
  const delta=lastTime?Math.min(80,now-lastTime):0;
  lastTime=now;
  elapsed+=delta;
  const duration=durations[chapter];
  if(!cue&&elapsed>(chapter===0?360:2180)){
    cue=true;
    const reveal=['all',null,'inserted',null,'noteback','couponback'][chapter];
    if(reveal)show(reveal);
  }
  if(elapsed>=duration){
    if(chapter===5)return choose('all');
    elapsed=0;cue=false;chapter++;
    show(sections[chapter][0]);
  }
  progress(elapsed/durations[chapter]);
  studio?.drift(delta);
  frame=requestAnimationFrame(tick);
}
$('#play').onclick=()=>{
  if(playing)return halt(true);
  if(!paused){
    elapsed=0;cue=false;
    if(chapter<0)chapter=0;
    const front=sections[chapter][0];
    if(view!==front)show(front,true);
  }
  studio?.freeze(false);
  paused=false;playing=true;lastTime=0;labelPlay();
  frame=requestAnimationFrame(tick);
};
$('#action').onclick=interact;
$('#prev').onclick=()=>step(-1);
$('#next').onclick=()=>step(1);
$('#home').onclick=()=>choose('packed');
$('#all').onclick=()=>choose(chapter===-1?'packed':'all');
$('#plus').onclick=()=>{halt();magnify(zoom*1.24)};
$('#minus').onclick=()=>{halt();magnify(zoom/1.24)};
$('#reset').onclick=()=>{halt();show(view)};
if(document.fullscreenEnabled){
  $('#screen').hidden=false;
  $('#screen').onclick=async()=>{
    try{
      if(document.fullscreenElement)await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    }catch{$('#screen').hidden=true}
  };
  document.addEventListener('fullscreenchange',()=>{
    const label=document.fullscreenElement?'Exit full screen':'Full screen';
    $('#screen').title=label;$('#screen').setAttribute('aria-label',label);
  });
}
document.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  if(e.key==='ArrowRight')step(1);
  if(e.key==='ArrowLeft')step(-1);
  if(e.key==='Escape')choose('packed');
  if(e.key==='0')$('#reset').click();
  if(e.key==='+'||e.key==='=')$('#plus').click();
  if(e.key==='-')$('#minus').click();
  if(e.code==='Space'&&!e.target.closest('button')){e.preventDefault();$('#play').click()}
});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)halt(true)});

const fingers=new Map();
let dragged=false,last=0,span=0,travel=0,pan=false;
function pinch(){
  const [a,b]=fingers.values();
  return Math.hypot(a.x-b.x,a.y-b.y);
}
viewport.addEventListener('pointerdown',e=>{
  halt();
  viewport.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  last=e.timeStamp;travel=0;
  dragged=fingers.size>1;
  pan=zoom>1.3||e.shiftKey;
  if(fingers.size===2)span=pinch();
  studio?.drag(true,true);
});
viewport.addEventListener('pointermove',e=>{
  const prev=fingers.get(e.pointerId);
  if(!prev)return;
  const dx=e.clientX-prev.x,dy=e.clientY-prev.y;
  prev.x=e.clientX;prev.y=e.clientY;
  if(fingers.size>1){
    const distance=pinch();
    if(span>1)magnify(zoom*distance/span);
    span=distance;
    return;
  }
  travel+=Math.hypot(dx,dy);
  if(travel>4)dragged=true;
  if(pan)studio?.slide(dx,dy);
  else studio?.rotate(dx,dy,e.timeStamp-last);
  last=e.timeStamp;
});
function up(e){
  if(!fingers.delete(e.pointerId)||fingers.size)return;
  studio?.drag(false,e.type!=='pointerup'||e.timeStamp-last>90);
  if(dragged||e.type!=='pointerup')return;
  const id=studio?.pick(e.clientX,e.clientY);
  if(view==='all'&&id)choose(id);
  else if(view!=='all'&&(id||!studio)){
    if(/^(case|inserted|couponback)/.test(view))show(view.endsWith('back')?view.slice(0,-4):view+'back');
    else interact();
  }
}
viewport.addEventListener('pointerup',up);
viewport.addEventListener('pointercancel',up);
viewport.addEventListener('wheel',e=>{
  e.preventDefault();halt();
  magnify(zoom*Math.exp(-e.deltaY*.0017));
},{passive:false});

function fallback(){
  studio=null;
  canvas.hidden=true;
  $('.gesture').hidden=true;
  paint(true);
  useStill();
  viewport.setAttribute('aria-busy','false');
}
async function start(){
  paint(true);
  useStill();
  try{
    studio=await makeStudio(media,canvas);
    studio.show(view,true);
    if(zoom!==1)studio.zoom(zoom);
    poster.hidden=true;
    paint(true);
  }catch(e){
    console.warn('Opening the offline stills',e);
    fallback();
  }
}
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fallback()});
canvas.addEventListener('webglcontextrestored',()=>location.reload());
start();
