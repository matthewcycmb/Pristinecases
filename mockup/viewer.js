import * as T from 'three';
import {focusTrack,packingTrack} from './motion.js';
import {buildSet} from './objects.js';

const $=selector=>document.querySelector(selector);
const media=JSON.parse($('#media').textContent);
const stills=media.stills||{};
const holder=$('#view'), canvas=$('#stage'), alternate=$('#fallback');
const tall=()=>holder.clientWidth/holder.clientHeight<1.16;
if(stills.all)$('#poster').src=tall()?stills.tall:stills.all;
const reduce=matchMedia('(prefers-reduced-motion:reduce)');
reduce.addEventListener('change',event=>{if(event.matches)viewer?.play(false)});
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
  const face=insert?'inserted':view;
  const key=view==='all'&&tall()?'tall':face+(reverse?'back':'');
  if(view==='all')$('#subtitle').textContent='Choose an item to take a closer look.';
  alternate.src=stills[key]||stills[view]||stills.all;
  alternate.alt=labels[view][1]; alternate.hidden=false;
  canvas.hidden=true;$('#poster').hidden=true;$('#play').hidden=true;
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
$('#play').onclick=()=>viewer?.play();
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
  pouch:[0,0,0],coupon:[0,-54,-11.64,0,Math.PI,.013],pack:[1,-9,-8.17,0,0,-.017],
  note:[0,-10,-10.95,0,Math.PI,Math.PI/2],case:[0,-11.8,.32],card:[0,-28.35,7.12]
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
  const rot=new T.Vector2(),pan=new T.Vector2(),velocity=new T.Vector2();
  const swing=new T.Vector2();
  const world=new T.Quaternion();
  let w=1,h=1,unit=1,basePitch=0,baseYaw=0,lens=1;
  let frame=0,move=null,lastFrame=0,previous,wasInserted=false;
  let fill=0,open=0;
  let playing=false,phase=0;
  function play(enabled=!playing){
    playing=enabled;
    const button=$('#play');
    button.setAttribute('aria-pressed',String(playing));
    button.title=playing?'Pause motion':'Play motion';
    if(playing)invalidate();
  }
  function draw(){
    const z=unit*lens;
    cam.left=-w/(2*z);cam.right=-cam.left;cam.top=h/(2*z);cam.bottom=-cam.top;
    rig.rotation.set(basePitch+rot.y+swing.y,baseYaw+rot.x+swing.x,0,'YXZ');
    rig.position.set(pan.x/z,-pan.y/z,0);
    cam.updateProjectionMatrix();
    objects.pouch.userData.setFilm(fill,open,Math.cos(rig.rotation.y)<0);
    for(const [,g] of entries){
      const sh=g.userData.shade;
      world.multiplyQuaternions(rig.quaternion,g.quaternion);
      const facing=1-2*(world.x*world.x+world.y*world.y);
      sh.material.opacity=sh.userData.weight*facing*facing;
      sh.visible=g.visible&&sh.material.opacity>.005;
      sh.position.z=facing<0?sh.userData.depth:-sh.userData.depth;
      sh.rotation.y=facing<0?Math.PI:0;
    }
    renderer.render(scene,cam);
  }
  function orbit(x,y){
    const limit=view==='all' ? .6 : 1.38;
    rot.set(clamp(x,-limit,limit),clamp(y,-limit*.77,limit*.77));
  }
  function tick(now){
    frame=0;
    const dt=clamp((now-lastFrame)/1000,.001,.04);
    lastFrame=now;
    if(move){
      const f=reduce.matches?1:clamp((now-move.start)/move.duration,0,1);
      move.update(f);
      if(f===1){
        move=null;
        holder.setAttribute('aria-busy','false');
      }
    }
    if(playing&&!move){
      // Only sweep the printed faces. The source artwork has no card or pack back.
      phase+=dt*.89;
      const amplitude=view==='all' ? .23 : .55;
      swing.set(Math.sin(phase)*amplitude,Math.sin(phase*2)*amplitude*.22);
    }
    if(reduce.matches)velocity.set(0,0);
    if(velocity.lengthSq()>.0003){
      orbit(rot.x+velocity.x*dt,rot.y+velocity.y*dt);
      velocity.multiplyScalar(Math.exp(-9*dt));
    }
    lens=reduce.matches||Math.abs(lens-zoom)<.001?zoom:mix(lens,zoom,1-Math.exp(-17*dt));
    draw();
    if(move||playing||velocity.lengthSq()>.0003||lens!==zoom)invalidate();
  }
  function invalidate(){if(!frame)frame=requestAnimationFrame(tick)}
  function dimensions(width,height,pixelRatio){
    w=width;h=height;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w,h,false);
  }
  function size(box,singleView=false){
    const width=!KIT_RENDER&&singleView&&w>=800?w*.78:w;
    return Math.min(width/box[0],h/box[1],KIT_RENDER?200:singleView?7.75:10);
  }
  function reframe(instant=false){
    const [positions,box]=layout(view,w/h<1.16,insert);
    const endPitch=view==='packed' ? .048 : view==='case' ? .078 : 0;
    const endYaw=(reverse?Math.PI:0)+(view==='packed' ? -.15 : view==='case' ? -.24 : 0);
    const begin=unit*lens,pitch0=basePitch+rot.y+swing.y,yaw0=baseYaw+rot.x+swing.x,pan0=pan.clone();
    const volume=fill,opening=open;
    const switching=(previous==='all'&&view==='packed')||(previous==='packed'&&view==='all');
    // WebKit can defer a cached MediaQueryList change until the next frame.
    const fast=instant||matchMedia(reduce.media).matches;
    const prior=move;
    velocity.set(0,0);rot.set(0,0);swing.set(0,0);phase=0;lens=1;
    const next={start:performance.now()};
    if(switching&&!fast&&(!prior||prior.packing)){
      const [overview,bounds]=layout('all',w/h<1.16);
      const packing=prior?.packing||packingTrack(objects,overview,inside);
      const start=prior?.progress??(previous==='all'?0:1);
      const end=view==='packed'?1:0;
      const turn=Math.abs(yaw0)>1.6 ? .24 : 0;
      // Pull back while the six pieces line up, then follow them down into the sleeve.
      function camera(t){
        const a=T.MathUtils.smoothstep(t,0,.44), b=T.MathUtils.smoothstep(t,.51,1);
        return {
          unit:mix(mix(size(bounds),size([235,414]),a),size(single.packed),b),
          pitch:mix(.067*a,.048,b), yaw:mix(-.36*a*a,-.15,b)
        };
      }
      const first=camera(start);
      next.packing=packing;
      next.progress=start;
      next.duration=Math.max(240,Math.abs(start-end)*1490)+turn*1850;
      next.update=f=>{
        const t=next.progress=mix(start,end,Math.max(0,(f-turn)/(1-turn)));
        const easeOut=1-T.MathUtils.smoothstep(f,0,turn||.41);
        const pose=camera(t);
        ({fill,open}=packing(t));
        basePitch=pose.pitch+(pitch0-first.pitch)*easeOut;
        baseYaw=pose.yaw+(yaw0-first.yaw)*easeOut;
        unit=pose.unit*Math.pow(begin/first.unit,easeOut);
        pan.copy(pan0).multiplyScalar(easeOut);
      };
    }else{
      const singleView=view!=='all'&&view!=='packed';
      const seating=view==='case'&&insert!==wasInserted;
      const flipping=previous===view&&Math.abs(yaw0-endYaw)>1.6;
      const focus=focusTrack(objects,positions,{view,previous,insert,wasInserted});
      next.duration=seating?740:flipping?640:singleView?510:605;
      next.update=t=>{
        const f=T.MathUtils.smoothstep(t,0,1);
        const lift=4*f*(1-f);
        basePitch=mix(pitch0,endPitch,f)+(flipping ? .092 : seating ? .06 : 0)*lift;
        baseYaw=mix(yaw0,endYaw,f)+(seating?-.19:0)*lift;
        pan.copy(pan0).multiplyScalar(1-f);
        fill=mix(volume,view==='packed'?1:0,f);
        open=opening*(1-f);
        unit=1/mix(1/begin,1/size(box,singleView),f);
        unit*=1-(seating ? .12 : flipping ? .055 : 0)*lift;
        focus(t);
      };
    }
    previous=view;
    wasInserted=insert;
    holder.setAttribute('aria-busy',String(!fast));
    if(fast){
      move=null;
      next.update(1);
      lens=zoom;
      draw();
    }else{
      move=next;
      invalidate();
    }
  }
  function fit(){
    const width=Math.max(1,holder.clientWidth),height=Math.max(1,holder.clientHeight);
    if(width===w&&height===h)return;
    const changed=width!==w||((w/h<1.16)!==(width/height<1.16));
    dimensions(width,height,Math.min(Math.max(devicePixelRatio||1,1.5),2.4,Math.sqrt(3300000/(width*height))));
    if(changed||!move)reframe(true);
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
    play(false);
    rot.add(swing);
    swing.set(0,0);
    phase=0;
    velocity.set(0,0);
    touches.set(e.pointerId,new T.Vector2(e.clientX,e.clientY));
    down={x:e.clientX,y:e.clientY,r:rot.clone(),p:pan.clone(),time:e.timeStamp,travel:0,
      speed:new T.Vector2(),shift:e.shiftKey||zoom>1.26};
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
      const x=rot.x,y=rot.y,dt=Math.max(8,e.timeStamp-down.time);
      orbit(down.r.x+dx*3.8/w,down.r.y+dy*2.55/h);
      down.speed.x=mix(down.speed.x,(rot.x-x)*1000/dt,.38);
      down.speed.y=mix(down.speed.y,(rot.y-y)*1000/dt,.38);
      down.time=e.timeStamp;
    }
    invalidate();
  });
  function release(e){
    touches.delete(e.pointerId);
    if(e.type==='pointerup'&&down&&down.travel>=6&&!touches.size&&!down.shift&&
      !reduce.matches&&e.timeStamp-down.time<80){
      velocity.copy(down.speed).clampLength(0,3.25);
      invalidate();
    }else if(e.type==='pointerup'&&down&&down.travel<6&&touches.size===0&&!move){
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
      reverse=key.endsWith('back');insert=key.startsWith('inserted');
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
  return {reframe,play,magnify(){if(zoom<=1)pan.set(0,0);invalidate()}};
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
