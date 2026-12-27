import * as T from 'three';
import {buildSet} from './objects.js';

const $=selector=>document.querySelector(selector);
const media=JSON.parse($('#media').textContent);
const stills=media.stills||{};
const holder=$('#view'), canvas=$('#stage'), alternate=$('#fallback');
const reduce=matchMedia('(prefers-reduced-motion:reduce)');
const labels={
  all:['All items','Inside your order.','Drag to rotate. Select an item for a closer look.'],
  case:['Case','iPhone 17e case.','Clear shell with a window for one card.'],
  card:['Card','Jirachi ex.','One card to display in your case.'],
  pack:['Booster','Scarlet ex.','One sealed booster pack.'],
  pouch:['Pouch','The Pristine pouch.','120 × 220 mm  ·  Resealable zip closure'],
  note:['Note','A note from Pristine.','140 × 95 mm  ·  Printed on both sides'],
  coupon:['Coupon','HK$100 off.','Turn the coupon over to reveal your code.'],
  packed:['Packed','Ready to open.','Your case, card, pack and inserts in one pouch.']
};
const ids=Object.keys(labels).filter(n=>n!=='packed');
const icons={
  pack:'<rect x="5" y="2" width="14" height="20" rx="3"/><path d="M5 8h14m-9-3h4M12 11v7m-3-3 3 3 3-3"/>',
  unpack:'<path d="M4 10v10h16V10M3 9h18M12 14V3m-4 4 4-4 4 4"/>',
  flip:'<path d="M5 17c-2-1-3-2.4-3-4 0-3 4-5 10-5s10 2 10 5-4 5-10 5H8m3-3-3 3 3 3M12 4v7"/>',
  grid:'<rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/>',
  card:'<rect x="5" y="2" width="14" height="20" rx="3"/><path d="M12 7v10m-4-4 4 4 4-4"/>'
};
let viewer,view='all',reverse=false,insert=false,zoom=1;
const thumbs={};
ids.forEach(key=>{
  const b=thumbs[key]=document.createElement('button');
  const face=stills[key]&&key!=='all'?'<img draggable="false" alt="" src="'+stills[key]+'">':'<svg viewBox="0 0 24 24">'+icons.grid+'</svg>';
  b.innerHTML='<span class="sample">'+face+'</span>'+labels[key][0];
  b.onclick=()=>go(key);
  $('#tray').append(b);
});
function cycle(step){
  const i=ids.indexOf(view);
  go(ids[(Math.max(i,0)+step+ids.length)%ids.length]);
}
function fallback(){
  const key=view==='all'&&holder.clientWidth<holder.clientHeight?'tall':insert&&!reverse?'inserted':view+(reverse?'back':'');
  if(view==='all')$('#subtitle').textContent='Choose an item to take a closer look.';
  alternate.src=stills[key]||stills[view]||stills.all;
  alternate.alt=labels[view][1]; alternate.hidden=false;
  canvas.hidden=true;$('#poster').hidden=true;
  alternate.style.transform='scale('+zoom+')';
}
function sync(){
  for(const [id,b] of Object.entries(thumbs)) b.setAttribute('aria-pressed',id===view);
  $('#out').setAttribute('aria-pressed',view!=='packed');
  $('#in').setAttribute('aria-pressed',view==='packed');
  $('#title').textContent=labels[view][1];
  $('#subtitle').textContent=reverse&&view==='coupon'?media.promo+'  ·  One use per customer':labels[view][2];
  $('#previous').hidden=$('#next').hidden=view==='all'||view==='packed';
  const buttons={
    all:['pack','Pack the pouch'],packed:['unpack','Unpack'],
    case:['card',insert?'Remove card':'Insert card'],card:['card','See in case'],pack:['grid','All items']
  };
  const [icon,text]=buttons[view]||['flip',reverse?'Show front':'Flip over'];
  $('#sym').innerHTML=icons[icon];$('#main span').textContent=text;
  $('#other').hidden=!['packed','case','coupon'].includes(view);
  $('#other').textContent=view==='coupon'?(reverse?'Copy code':'Order details'):(reverse?'Show front':'Flip over');
  $('#minus').disabled=zoom<.71;
  $('#plus').disabled=zoom>2.39;
}
function show(instant=false){
  sync();
  if(viewer)viewer.reframe(instant);
  else if(stills.all)fallback();
}
function go(key,withCard=false){
  view=key;reverse=false;zoom=1;insert=withCard;show();
}
function flip(){reverse=!reverse;show()}
function changeZoom(z){
  zoom=T.MathUtils.clamp(z,.7,2.4);
  sync();
  if(viewer)viewer.magnify();else fallback();
}
$('#main').onclick=()=>{
  if(view==='all')go('packed');
  else if(view==='packed'||view==='pack')go('all');
  else if(view==='case')go('case',!insert);
  else if(view==='card')go('case',true);
  else flip();
};
$('#other').onclick=async()=>{
  if(view!=='coupon')return flip();
  if(!reverse)return $('#about').showModal();
  try{
    await navigator.clipboard.writeText(media.promo);
    $('#other').textContent='Copied';
  }catch{
    $('#other').textContent=media.promo;
    const sel=window.getSelection();const range=document.createRange();
    $('#other').style.userSelect='text';range.selectNodeContents($('#other'));sel.removeAllRanges();sel.addRange(range);
  }
};
$('#info').onclick=()=>$('#about').showModal();
$('#close').onclick=()=>$('#about').close();
$('#about').onclick=e=>{
  const r=$('#about').getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('#about').close();
};
$('#out').onclick=()=>go('all');$('#in').onclick=()=>go('packed');
$('#minus').onclick=()=>changeZoom(zoom/1.24);
$('#plus').onclick=()=>changeZoom(zoom*1.24);
$('#reset').onclick=()=>go(view,insert);
$('#next').onclick=()=>cycle(1);$('#previous').onclick=()=>cycle(-1);
document.addEventListener('keydown',ev=>{
  if($('#about').open||ev.metaKey||ev.ctrlKey||ev.altKey)return;
  if(ev.key==='ArrowRight')cycle(1);
  if(ev.key==='ArrowLeft')cycle(-1);
  if(ev.key==='Escape')go('all');
  if(ev.key==='+'||ev.key==='=')changeZoom(zoom*1.24);
  if(ev.key==='-')changeZoom(zoom/1.24);
  if(ev.key==='0')go(view,insert);
});

// Laying out true-scale objects avoids resizing individual inserts in the pouch.
const spread={
  pouch:[-172,0,0,.09,.1,.105],case:[-55,2,9,.1,-.14,-.075],
  pack:[38,18,4,.08,-.07,-.154],card:[21,-42,21,.055,-.04,.118],
  note:[160,39,7,.05,-.03,-.045],coupon:[160,-53,10,.07,-.02,.089]
};
const portrait={
  pouch:[-55,79,0,.06,.06,.08],case:[56,101,10,.08,-.13,-.085],
  pack:[77,-63,3,.03,-.07,-.12],card:[8,-24,11,.045,-.12,.112],
  note:[-41,-130,8,.04,-.03,-.038],coupon:[-72,-52,18,.04,-.03,.065]
};
const inside={
  pouch:[0,0,0],coupon:[0,-24,-10.7],pack:[0,-12,-8.42],
  note:[0,-12,-5.9,Math.PI,0,Math.PI/2],case:[0,-11.8,.32],card:[0,-28.35,7.19]
};
const single={case:[96,167],card:[85,103],pack:[83,155],pouch:[135,241],note:[156,110],coupon:[103,64],packed:[154,241]};
const zero=[0,0,0,0,0,0];
const mix=T.MathUtils.lerp;
const clamp=T.MathUtils.clamp;
function layout(key,narrow,withCard){
  if(key==='all') return [narrow?portrait:spread,narrow?[269,413]:[502,264]];
  if(key==='packed')return [inside,single.packed];
  const items={[key]:zero};
  if(withCard)items.card=[0,-16.55,6.8];
  return [items,single[key]];
}

async function create(){
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power',preserveDrawingBuffer:KIT_RENDER});
  renderer.setClearColor(0,0);
  const scene=new T.Scene(),rig=new T.Group(),cam=new T.OrthographicCamera(-1,1,1,-1,1,2500);
  cam.position.z=980;scene.add(rig);
  const objects=await buildSet(media,renderer);
  const entries=Object.entries(objects);
  for(const [,g] of entries)rig.add(g);
  const rot=new T.Vector2(),pan=new T.Vector2();
  let w=1,h=1,unit=1,basePitch=0,baseYaw=0;
  let frame=0,move=null;
  const canceled=()=>{cancelAnimationFrame(frame);frame=0;move=null};
  function draw(){
    const z=unit*zoom;
    cam.left=-w/(2*z);cam.right=-cam.left;cam.top=h/(2*z);cam.bottom=-cam.top;
    rig.rotation.set(basePitch+rot.y,baseYaw+rot.x,0,'YXZ');
    rig.position.set(pan.x/z,-pan.y/z,0);
    cam.updateProjectionMatrix();
    for(const [,g] of entries){
      const sh=g.userData.shade;
      const side=Math.cos(baseYaw+rot.x);
      sh.visible=g.visible&&sh.material.opacity>0&&Math.abs(side)>.12;
      sh.position.z=side<0?sh.userData.depth:-sh.userData.depth;
      sh.rotation.y=side<0?Math.PI:0;
    }
    renderer.render(scene,cam);
  }
  function tick(now){
    frame=0;
    if(move){
      const f=clamp((now-move.start)/move.duration,0,1);
      move.update(f*f*(3-2*f));
      if(f<1)frame=requestAnimationFrame(tick);
      else move=null;
    }
    draw();
  }
  function invalidate(){if(!frame)frame=requestAnimationFrame(tick)}
  function dimensions(width,height,pixelRatio){
    w=width;h=height;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w,h,false);
  }
  function reframe(instant=false){
    canceled();
    const [positions,box]=layout(view,w/h<1.16,insert);
    const roll=reverse?Math.PI:0;
    const steep=view==='packed' ? .035 : view==='case' ? .078 : 0;
    const yaw=roll+(view==='packed' ? -.12 : view==='case' ? -.24 : 0);
    const singleView=view!=='all'&&view!=='packed';
    const width=(!KIT_RENDER&&singleView&&w>=800)?w*.78:w;
    const endSize=Math.min(width/box[0],h/box[1],KIT_RENDER?200:singleView?7.75:10);
    const begin=unit,pitch0=basePitch+rot.y,yaw0=baseYaw+rot.x;
    rot.set(0,0);pan.set(0,0);
    const tracks=entries.map(([id,g])=>{
      const show=positions[id];
      const dest=show||[g.position.x,g.position.y,g.position.z-4];
      const start=g.position.clone(),r0=g.rotation.clone();
      const end=new T.Vector3(...dest.slice(0,3));
      const was=g.visible;
      if(!was)start.copy(end);
      const s0=was?g.scale.x:.001,s1=show?1:.001;
      const layer=g.userData.shade.material;
      const shadow0=layer.opacity;
      const shadow1=show&&(view!=='packed'||id==='pouch')&&!(insert&&id==='card')?1:0;
      const arc=.11*start.distanceTo(end)+(id==='case'?6:0);
      g.visible=!!show||was;
      return f=>{
        const scale=mix(s0,s1,f);
        g.visible=scale>.002;
        g.scale.setScalar(scale);
        g.position.lerpVectors(start,end,f);
        if(!instant&&start.distanceToSquared(end)>4)g.position.z+=4*f*(1-f)*arc;
        g.rotation.set(mix(r0.x,dest[3]||0,f),mix(r0.y,dest[4]||0,f),mix(r0.z,dest[5]||0,f));
        layer.opacity=mix(shadow0,shadow1,f);
      };
    });
    function update(f){
      basePitch=mix(pitch0,steep,f);baseYaw=mix(yaw0,yaw,f);
      unit=mix(begin,endSize,f);
      for(const t of tracks)t(f);
    }
    if(instant||reduce.matches){
      update(1);draw();
    }else{
      move={start:performance.now(),duration:view==='packed'||view==='all'?590:395,update};
      invalidate();
    }
  }
  function fit(){
    const width=Math.max(1,holder.clientWidth),height=Math.max(1,holder.clientHeight);
    if(width===w&&height===h)return;
    dimensions(width,height,Math.min(Math.max(devicePixelRatio||1,1.5),2.4,Math.sqrt(3300000/(width*height))));
    reframe(true);
  }
  const pointer=new T.Vector2(),ray=new T.Raycaster(),touches=new Map();
  let down=null,gap=0;
  function hit(e){
    const r=canvas.getBoundingClientRect();
    pointer.set(2*(e.clientX-r.left)/w-1,1-2*(e.clientY-r.top)/h);
    ray.setFromCamera(pointer,cam);
    return ray.intersectObjects(rig.children.filter(g=>g.visible),true)[0]?.object.parent?.name;
  }
  function distance(){
    const [a,b]=Array.from(touches.values());
    return a.distanceTo(b);
  }
  canvas.addEventListener('pointerdown',e=>{
    canvas.setPointerCapture(e.pointerId);
    touches.set(e.pointerId,new T.Vector2(e.clientX,e.clientY));
    down={x:e.clientX,y:e.clientY,r:rot.clone(),p:pan.clone(),travel:0,shift:e.shiftKey||zoom>1.26};
    if(touches.size===2){gap=distance();down.travel=100}
  });
  canvas.addEventListener('pointermove',e=>{
    if(!touches.has(e.pointerId))return;
    touches.get(e.pointerId).set(e.clientX,e.clientY);
    if(!down)return;
    if(touches.size===2){
      const n=distance();
      if(gap>1)changeZoom(zoom*n/gap);
      gap=n;return;
    }
    const dx=e.clientX-down.x,dy=e.clientY-down.y;
    down.travel=Math.max(Math.hypot(dx,dy),down.travel);
    if(down.shift){
      pan.set(clamp(down.p.x+dx,-w*.66,w*.66),clamp(down.p.y+dy,-h*.66,h*.66));
    }else{
      const lim=view==='all' ? .55 : 1.3;
      rot.set(clamp(down.r.x+dx*3.8/w,-lim,lim),clamp(down.r.y+dy*2.55/h,-lim*.78,lim*.78));
    }
    invalidate();
  });
  function release(e){
    touches.delete(e.pointerId);
    if(e.type==='pointerup'&&down&&down.travel<6&&touches.size===0&&!move){
      const id=hit(e);
      if(view==='all'&&id)go(id);
      else if(['note','coupon','pouch','packed'].includes(view)&&id)flip();
      else if(view!=='all'&&id)changeZoom(zoom>1?1:1.55);
    }
    down=null;
  }
  canvas.addEventListener('pointerup',release);
  canvas.addEventListener('pointercancel',release);
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();changeZoom(zoom*Math.exp(-e.deltaY*.0014));
  },{passive:false});
  if(KIT_RENDER){
    window.renderKit=key=>{
      reverse=key.endsWith('back');insert=key==='inserted';
      view=key==='tall'?'all':insert?'case':key.replace(/back$/,'');
      const box=layout(view,key==='tall',insert)[1];
      const size=view==='all'?1570:['note','coupon'].includes(view)?1160:900;
      const scale=size/Math.max(...box);
      dimensions(Math.ceil(box[0]*scale),Math.ceil(box[1]*scale),1);
      reframe(true);
      return canvas.toDataURL('image/webp',.90);
    };
  } else new ResizeObserver(fit).observe(holder);
  fit();
  $('#poster').hidden=true;
  return {reframe,magnify(){if(zoom<=1)pan.set(0,0);invalidate()}};
}
sync();
async function start(){
  try{
    viewer=await create();
    viewer.reframe(true);
  } catch(e){
    console.warn('3D rendering unavailable', e);
    fallback();
  }
}
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();viewer=null;fallback()});
canvas.addEventListener('webglcontextrestored',()=>location.reload());
window.addEventListener('resize',()=>{if(!viewer&&stills.all)fallback()});
start();
