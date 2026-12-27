import * as T from 'three';
import {buildSet} from '../objects.js';
import {focusTrack,inside,packingTrack} from '../motion.js';

const {clamp,lerp,smoothstep}=T.MathUtils;
const objectsOnTable={
  pouch:[-86,47,-15,.04,.07,.116],case:[27,80,8,.1,-.17,-.047],
  pack:[113,42,5,.08,-.06,-.135],card:[22,-9,27,.055,.07,.098],
  note:[-59,-102,3,.06,-.03,-.065],coupon:[78,-90,13,.04,-.08,.08]
};
// Camera framing in mm, followed by the initial pitch, yaw and roll in radians.
const framing={
  packed:[205,265,.065,-.29,-.128],all:[385,377,.07,-.035,.01],
  pouch:[191,259,.05,.16,.096],case:[128,182,.065,-.38,-.138],
  card:[93,116,.034,.19,.117],pack:[118,171,.075,-.24,-.13],
  note:[180,137,-.03,-.075,-.05],coupon:[119,83,.035,.153,.063]
};
const unpackedFace=key=>key.replace(/back$/,'');
const subject=key=>unpackedFace(key).replace('inserted','case');
const settings=key=>{
  const target=framing[subject(key)].slice();
  if(key.endsWith('back')){
    target[3]+=Math.PI;
    target[4]*=-.63;
  }
  // Present small print square to the camera.
  if(key==='couponback'||key==='note'){
    target[2]=target[4]=0;
    target[3]=key==='note'?0:Math.PI;
  }
  return target;
};
const layout=key=>{
  if(subject(key)==='packed')return inside;
  if(key==='all')return objectsOnTable;
  if(key.startsWith('inserted'))return {case:[0,0,0],card:[0,-16.55,6.8]};
  return {[subject(key)]:[0,0,0]};
};
const noMotion=()=>matchMedia('(prefers-reduced-motion:reduce)').matches;
const field=23;
const distanceTo=(frame,aspect)=>Math.max(frame[0]/aspect,frame[1])/2/Math.tan(T.MathUtils.degToRad(field/2));

// Track the outgoing and incoming pieces in camera space. Each keeps its own
// viewing distance so even the small printed pieces remain legible in motion.
function pass(items,previous,next,start,end,direction){
  const axis=new T.Vector3(0,1,0),turn=new T.Quaternion(),spin=new T.Quaternion();
  const actors=[];
  for(const [key,pose,enter] of [[previous,start,false],[next,end,true]]){
    const q=new T.Quaternion().setFromEuler(new T.Euler(...pose.slice(2),'YXZ'));
    const parts=Object.entries(layout(key)).map(([name,p])=>[items[name],new T.Vector3(...p)]);
    actors.push((f,frame,aspect)=>{
      const p=enter?1-f:f;
      const span=Math.max(pose[0],pose[1]*aspect);
      const travel=(enter?1:-1)*direction*p*(.72+.28*p);
      turn.setFromAxisAngle(axis,travel*.54);
      spin.multiplyQuaternions(turn,q);
      const push=distanceTo(frame,aspect)-distanceTo(pose,aspect)*(1+p*.26);
      for(const [g,offset] of parts){
        g.visible=true;
        g.scale.setScalar(1);
        g.position.copy(offset).applyQuaternion(spin);
        g.position.x+=travel*(span*.72+pose[0]*.54);
        g.position.z+=push;
        g.quaternion.copy(spin);
        g.userData.shade.userData.weight=1-p;
      }
    });
  }
  return (f,frame,aspect)=>{
    frame[2]=frame[3]=frame[4]=0;
    for(const actor of actors)actor(f,frame,aspect);
  };
}

export async function makeStudio(media,canvas){
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,preserveDrawingBuffer:KIT_RENDER});
  renderer.setClearColor(0,0);
  const scene=new T.Scene(),rig=new T.Group(),camera=new T.PerspectiveCamera(field,1,45,4200);
  scene.add(rig);
  const items=await buildSet(media,renderer);
  const models=Object.values(items),normal=new T.Quaternion(),ray=new T.Raycaster();
  rig.add(...models);
  const assembly=packingTrack(items,objectsOnTable,inside);
  const aim=new T.Vector2(),movement=new T.Vector2(),pan=new T.Vector2(),momentum=new T.Vector2();
  const box=canvas.parentElement;
  let key='packed',base=settings(key),fill=1,open=0;
  let dragging=false,paused=false,width=1,height=1,scale=1,lens=1,animation=null,stamp=0,raf=0,sway=0;
  function draw(){
    const [w,h,x,y,z]=base;
    const distance=distanceTo(base,camera.aspect);
    camera.position.z=distance;
    // Keep sub-millimetre print layers distinct, even in a wide shot.
    camera.near=distance*.18;
    camera.far=distance+1250;
    camera.zoom=lens;
    camera.updateProjectionMatrix();
    rig.rotation.set(x+movement.y,y+movement.x,z,'YXZ');
    const units=Math.max(w/width,h/height)/lens;
    rig.position.set(pan.x*units,-pan.y*units,0);
    items.pouch.userData.setFilm(fill,open,Math.cos(rig.rotation.y)<0);
    for(const model of models){
      const shadow=model.userData.shade;
      normal.multiplyQuaternions(rig.quaternion,model.quaternion);
      const facing=1-2*(normal.x**2+normal.y**2);
      shadow.material.opacity=shadow.userData.weight*facing**2*.78;
      shadow.visible=shadow.material.opacity>.009;
      shadow.position.z=(facing<0?1:-1)*shadow.userData.depth;
      shadow.rotation.y=facing<0?Math.PI:0;
    }
    renderer.render(scene,camera);
  }
  function request(){if(!raf)raf=requestAnimationFrame(loop)}
  function loop(now){
    raf=0;
    if(paused)return;
    const dt=clamp((now-stamp)/1000,.001,.04);
    stamp=now;
    if(animation){
      const t=noMotion()?1:clamp((now-animation.start)/animation.duration,0,1);
      animation.sample(t);
      if(t===1){
        animation=null;
        box.setAttribute('aria-busy','false');
      }
    }
    if(!dragging&&momentum.lengthSq()>.0005){
      aim.addScaledVector(momentum,dt);
      momentum.multiplyScalar(Math.exp(-8*dt));
      limitDrag();
    }
    const response=1-Math.exp(-19*dt);
    movement.lerp(aim,response);
    if(aim.distanceToSquared(movement)<1e-7)movement.copy(aim);
    lens=Math.abs(lens-scale)<.0007?scale:lerp(lens,scale,response);
    draw();
    if(animation||!movement.equals(aim)||(!dragging&&momentum.lengthSq()>.0005)||lens!==scale)request();
  }
  function freeze(value){
    if(paused===value)return;
    paused=value;
    const now=performance.now();
    if(animation&&!paused)animation.start+=now-stamp;
    stamp=now;
    if(!paused)request();
  }
  function size(w,h,dpr){
    width=w;height=h;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
  }
  function resize(){
    const w=box.clientWidth,h=box.clientHeight;
    if(!w||!h||(width===w&&height===h))return;
    size(w,h,Math.min(Math.max(1.45,devicePixelRatio),2.5,Math.sqrt(2650000/w/h)));
    request();
  }
  function show(next,instant=false){
    const last=key;
    const target=settings(next);
    const start=base.slice();
    start[2]+=movement.y;start[3]+=movement.x;
    const offset=pan.clone(),fromScale=lens;
    const originalFill=fill,originalOpen=open;
    const closing=next==='packed';
    const zipper=!animation&&((last==='packed'&&next==='all')||(last==='all'&&closing));
    const before=subject(last),after=subject(next);
    const insert=next.startsWith('inserted'),wasInserted=last.startsWith('inserted');
    const flip=before===after&&last.endsWith('back')!==next.endsWith('back');
    const order=['pouch','case','card','pack','note','coupon'];
    const slide=!animation&&before!==after&&!insert&&!(wasInserted&&after==='card')&&order.includes(before)&&order.includes(after);
    const direction=Math.sign(order.indexOf(after)-order.indexOf(before));
    const cross=slide&&pass(items,last,next,start,target,direction);
    // Carry the current item's turn into its own pose. The other pieces
    // can then return face up, even when leaving the back of an insert.
    if(next==='all'&&!zipper){
      const rotation=new T.Quaternion().setFromEuler(new T.Euler(...start.slice(2),'YXZ'));
      for(const model of models){
        if(!model.visible)continue;
        model.position.applyQuaternion(rotation);
        model.quaternion.premultiply(rotation);
      }
      start.fill(0,2);
    }
    const focus=focusTrack(items,layout(next),{view:after,previous:before,insert,wasInserted});
    key=next;
    scale=lens=1;sway=0;
    aim.set(0,0);movement.set(0,0);momentum.set(0,0);
    const duration=zipper?1860:flip?700:insert!==wasInserted?850:760;
    function sample(t){
      const f=smoothstep(t,0,1),arc=4*f*(1-f);
      pan.copy(offset).multiplyScalar(1-f);
      base=start.map((n,i)=>lerp(n,target[i],f));
      if(zipper){
        const p=closing?t:1-t;
        const cam=smoothstep(p,0,.455)*(1-smoothstep(p,.5,1));
        ({fill,open}=assembly(p));
        // Pull back only while the stack is above the opening.
        base[0]=lerp(base[0],258,cam);base[1]=lerp(base[1],435,cam);
        base[2]=lerp(base[2],.073,cam);base[3]=lerp(base[3],-.33,cam);
        base[4]*=1-cam;
      }else{
        focus(t);
        if(before==='card'&&insert){
          items.card.position.y-=arc*21;
          items.case.visible=true;
          items.case.scale.setScalar(1);
          items.case.position.set(0,0,-310*(1-f)**2);
          items.case.quaternion.identity();
        }
        fill=lerp(originalFill,after==='packed'?1:0,f);
        open=originalOpen*(1-f);
        base[2]+=arc*(flip ? .084 : .063);
        base[3]+=arc*(flip?0:after==='case'?-.23:.18);
      }
      const pull=lerp(1/fromScale,1,f)*(1+(zipper?0:insert!==wasInserted ? .13 : .055)*arc);
      base[0]*=pull;base[1]*=pull;
      if(cross&&t<1)cross(f,base,camera.aspect);
    }
    if(instant||noMotion()){
      animation=null;
      sample(1);
      box.setAttribute('aria-busy','false');
      draw();
    }else{
      animation={duration,start:performance.now(),sample};
      box.setAttribute('aria-busy','true');
      request();
    }
  }
  function limitDrag(){
    const limit=key==='all' ? .43 : 1.29;
    aim.set(clamp(aim.x,-limit,limit),clamp(aim.y,-limit*.68,limit*.68));
  }
  function rotate(dx,dy,elapsed){
    const prev=aim.clone();
    aim.x+=dx/Math.min(width,height)*3.45;aim.y+=dy/height*2.72;
    limitDrag();
    if(!noMotion()){
      momentum.lerp(aim.clone().sub(prev).multiplyScalar(1000/Math.max(10,elapsed)),.4).clampLength(0,3.2);
    }
    if(noMotion())movement.copy(aim);
    request();
  }
  function zoom(value){
    scale=value;
    if(value<=1)pan.set(0,0);
    if(noMotion())lens=scale;
    request();
  }
  function slide(dx,dy){
    pan.x=clamp(pan.x+dx,-width*.54,width*.54);
    pan.y=clamp(pan.y+dy,-height*.54,height*.54);
    request();
  }
  function drift(dt){
    if(noMotion()||animation)return;
    sway+=dt*.001;
    aim.x=Math.sin(sway*1.35)*(key==='all' ? .12 : .28);
    aim.y=Math.sin(sway*2.1)*.069;
    request();
  }
  function pick(x,y){
    if(animation)return;
    const r=canvas.getBoundingClientRect();
    ray.setFromCamera({x:2*(x-r.left)/r.width-1,y:1-2*(y-r.top)/r.height},camera);
    return ray.intersectObjects(models.filter(o=>o.visible),true)[0]?.object.parent?.name;
  }
  if(KIT_RENDER){
    window.renderKit=target=>{
      const [w,h]=settings(target);
      const p=(target==='note'||target==='couponback'?1250:955)/Math.max(w,h);
      size(Math.ceil(w*p),Math.ceil(h*p),1);
      show(target,true);
      return canvas.toDataURL('image/webp',.89);
    };
  }else{
    new ResizeObserver(resize).observe(box);
    resize();
  }
  return {show,rotate,zoom,slide,pick,drift,freeze,drag(active,brake){
    dragging=active;
    if(brake)momentum.set(0,0);
    request();
  }};
}
