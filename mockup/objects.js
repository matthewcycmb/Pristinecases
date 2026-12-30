import * as T from 'three';

// Coordinates are millimetres. Positive Z points out of the pouch towards the viewer.
const TAU = Math.PI * 2;
const vertex = `
  varying vec3 N, local;
  varying vec2 tex;
  void main(){
    local = position;
    N = normalize(normalMatrix*normal);
    tex = uv;
    gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;

function finish(fragment, uniforms={}, transparent=true){
  return new T.ShaderMaterial({
    vertexShader:vertex, uniforms, transparent, depthWrite:!transparent, side:T.DoubleSide,
    fragmentShader:`varying vec3 N,local; varying vec2 tex;
    float band(float a, float at, float spread){return exp(-pow(abs(a-at)/spread,2.));}
    `+fragment
  });
}

const glass = (solid, tint) => finish(`
  uniform float strength, tint;
  void main(){
    vec3 n=normalize(N);
    if(n.z < 0.) n=-n;
    vec3 r=reflect(vec3(0.,0.,-1.),n);
    float facing=abs(n.z);
    float f=pow(max(0.,1.-facing),strength<.1 ? 2.6 : .69);
    float p=local.x*.016+local.y*.01;
    float stripe=dot(r,normalize(vec3(.65,.63,.1)))+.08*sin(p*5.);
    float c=.69+.12*cos(p*6.+4.*stripe);
    c+=.41*band(stripe,.61,.24)+.28*band(stripe,-.31,.11);
    c-=.51*band(stripe,-.63,.115)+.45*band(stripe,.18,.095);
    c+=.27*band(stripe,.33,.055);
    float edge=clamp(f*1.4,0.,1.);
    float gloss=band(p+.65*n.x+.27*n.y,.18,.18)+.35*band(p,-.66,.16);
    vec3 border=mix(vec3(.69,.72,.78),vec3(1.),clamp(gloss,0.,1.));
    vec3 colour=mix(border, vec3(c*.944,c*.974,c*1.015),edge);
    colour+=tint;
    float a=clamp(strength+gloss*(strength<.1 ? .052 : .102)+edge*.72,.014,.96);
    gl_FragColor=vec4(colour,a);
  }`,{strength:{value:solid},tint:{value:tint||0}});

function print(tex, mode='paper'){
  return finish(`
  uniform sampler2D image;
  uniform float holo, foil;
  void main(){
    vec3 normal = normalize(N);
    vec4 col=texture2D(image,tex);
    float ndl=clamp(dot(normal, normalize(vec3(-.38,.42,.91))),0.,1.);
    float v=.86+.157*ndl;
    float phase=tex.x+tex.y*.42+normal.x*1.64-normal.y*.6;
    vec3 spectrum=.6+.37*cos(18.*phase+vec3(0.,2.,4.)+tex.y*6.);
    float crystal=fract(sin(dot(floor(tex*vec2(240.,320.)),vec2(19.8,56.3)))*491.92);
    float sparkle=smoothstep(.955,1.,crystal)*band(phase,.67,.13);
    vec3 sheen=holo*(band(phase,.69,.23)*(.092*spectrum+.004)+sparkle*.24*spectrum);
    sheen+=holo*.045*band(phase,.65,.084);
    float edge=smoothstep(.448,.46,abs(tex.y-.5));
    float reflection=band(normal.x+.35*normal.y,.13,.07);
    vec3 ink=col.rgb*v;
    float crimp=.5+.5*sin(tex.x*430.);
    ink+=foil*(reflection*.145+edge*(.083*crimp-.02)+.065*band(phase,.34,.088));
    gl_FragColor=vec4(ink+sheen,col.a);
  }`,{image:{value:tex},holo:{value:mode==='holo'?1:0},foil:{value:mode==='foil'?1:0}},false);
}

function insertFace(logo, reverse=false){
  // Reuse the pouch wordmark at its printed dimensions, with the colours reversed on the back.
  return finish(`
    uniform sampler2D wordmark;
    uniform bool reverse;
    void main(){
      vec2 uv=local.xy/vec2(37.5,10.78)+.5;
      float ink=texture2D(wordmark,uv).a;
      if(any(greaterThan(abs(uv-.5),vec2(.5))))ink=0.;
      float shade=.9+.1*abs(normalize(N).z);
      gl_FragColor=vec4(vec3(mix(.052,.99,reverse?1.-ink:ink)*shade),1.);
    }`,{wordmark:{value:logo},reverse:{value:reverse}},false);
}

function path(w,h,r,x=0,y=0){
  const s=new T.Shape(), a=w/2-r,b=h/2-r;
  s.moveTo(x-a,y-h/2);
  s.lineTo(x+a,y-h/2);
  s.absarc(x+a,y-b,r,-TAU/4,0,false);
  s.absarc(x+a,y+b,r,0,TAU/4,false);
  s.absarc(x-a,y+b,r,TAU/4,TAU/2,false);
  s.absarc(x-a,y-b,r,TAU/2,TAU*.75,false);
  s.closePath();
  return s;
}

function mesh(parent,geometry,mat,x=0,y=0,z=0,order=0){
  const m=new T.Mesh(geometry,mat);
  m.position.set(x,y,z);
  m.renderOrder=order;
  parent.add(m);
  return m;
}

function slab(g,shape,depth,bevel,material,x=0,y=0,z=0,order=0){
  const geo=new T.ExtrudeGeometry(shape,{depth,curveSegments:12,bevelEnabled:!!bevel,bevelSize:bevel,bevelThickness:bevel,bevelSegments:5});
  geo.translate(0,0,-depth/2);
  return mesh(g,geo,material,x,y,z,order);
}

function frame(g,w,h,r,t,d,b,m,x,y,z,order){
  const s=path(w,h,r);
  s.holes.push(path(w-2*t,h-2*t,r-t));
  return slab(g,s,d,b,m,x,y,z,order);
}

function rect(g,w,h,r,material,z,back=false){
  const geo=new T.ShapeGeometry(path(w,h,r),10);
  const p=geo.getAttribute('position'),uv=geo.getAttribute('uv');
  for(let i=0;i<p.count;i++)uv.setXY(i,p.getX(i)/w+.5,p.getY(i)/h+.5);
  const m=mesh(g,geo,material,0,0,z);
  if(back)m.rotation.y=Math.PI;
  return m;
}
const basic=(color)=>new T.MeshBasicMaterial({color});
function paper(g,w,h,depth,r,front,back,edge=0xdadadc){
  slab(g,path(w,h,r),depth,0,basic(edge));
  rect(g,w,h,r,front,depth/2+.012);
  if(back) rect(g,w,h,r,back,-depth/2-.012,true);
}

function shadeTexture(w,h,r,clear=false){
  const c=document.createElement('canvas'), ratio=3, pad=28;
  c.width=(w+pad*2)*ratio;c.height=(h+pad*2)*ratio;
  const p=c.getContext('2d');
  p.scale(ratio,ratio);
  function shadow(x,y,blur,alpha){
    p.fillStyle='#171621';
    p.shadowColor='rgba(25,24,33,'+alpha+')';p.shadowBlur=blur*ratio;
    p.shadowOffsetX=(x+400)*ratio;p.shadowOffsetY=y*ratio;
    p.beginPath();
    const l=pad-400;
    p.roundRect(l,pad,w,h,r);
    if(clear==='pouch'){
      p.roundRect(l+47,pad+12,26,6,3);
      p.roundRect(l+56.4,pad+8.4,7.2,3.6,[3.6,3.6,0,0]);
    }else if(clear){
      p.roundRect(l+3.5,pad+3.5,w-7,h-7,r-3);
      p.roundRect(l+4,pad+45,67,94,6);
      p.roundRect(l+6,pad+47,63,90,4);
      p.roundRect(l+5,pad+5,36,22,11);
      p.roundRect(l+7,pad+7,32,18,9);
    }
    p.fill('evenodd');
  }
  const bag=clear==='pouch';
  shadow(3.2,6.4,10,bag ? .105 : .17);
  shadow(1,2,2.9,bag ? .09 : clear ? .235 : .15);
  shadow(0,.7,.9,bag ? .042 : .095);
  if(bag){
    p.globalCompositeOperation='destination-out';
    p.fillStyle='rgba(0,0,0,.78)';
    p.beginPath();
    p.roundRect(pad+1,pad+1,w-2,h-2,[19,19,8,8]);
    p.fill();
  }
  const texture=new T.CanvasTexture(c);
  texture.colorSpace=T.SRGBColorSpace;
  return texture;
}

function addShadow(group,w,h,r,depth,clear=false){
  const material=new T.MeshBasicMaterial({map:shadeTexture(w,h,r,clear),transparent:true,depthWrite:false});
  const shade=mesh(group,new T.PlaneGeometry(w+56,h+56),material,0,0,-depth,-8);
  shade.raycast=()=>{};
  shade.userData.depth=depth;
  shade.userData.weight=1;
  group.userData.shade=shade;
}

function lettering(g,texture,w,h,y,z,opacity=1){
  const mat=new T.MeshBasicMaterial({map:texture,color:0x070708,transparent:true,opacity,depthWrite:false});
  return mesh(g,new T.PlaneGeometry(w,h),mat,0,y,z,32);
}

function shell(g,media){
  // 71.5 × 146.7 × 7.8 mm phone envelope. Case wall thickness and aperture are illustrative.
  const rim=glass(.39), clear=glass(.034), polished=glass(.28,.05);
  const edge=glass(.58,-.11);
  const plate=path(74.35,149.55,13.6);
  plate.holes.push(path(32.4,18.6,9.3,-15.4,59.9));
  slab(g,plate,1.05,.28,clear,0,0,4.98,6);
  frame(g,74.6,149.85,13.75,1.3,8.7,.46,rim,0,0,-.18,4);
  frame(g,74.4,149.8,13.7,.4,.43,.165,edge,0,0,4.48,5);
  frame(g,73.2,148.6,13.3,.78,1,.31,polished,0,0,-4.85,3);
  frame(g,73.8,149.1,13.55,1.1,.76,.36,polished,0,0,5.23,7);
  frame(g,35.9,22,11,1.45,1.84,.4,rim,-15.4,59.9,6.41,8);
  frame(g,35.3,21.45,10.7,.46,.48,.14,edge,-15.4,59.9,7.21,9);
  frame(g,33.5,19.7,9.85,.37,.26,.14,polished,-15.4,59.9,7.47,10);
  // Clear outer tray and recessed lip retain one 63 × 88 mm card.
  frame(g,67.9,93.3,5.95,1.55,2.03,.42,polished,0,-16.55,6.49,11);
  frame(g,66.5,91.45,5.2,.59,.52,.16,edge,0,-16.55,7.45,12);
  frame(g,64.9,90.2,4.55,.44,.43,.14,polished,0,-16.55,7.75,13);
  slab(g,path(64.85,90,4.36),.19,.11,glass(.022,.1),0,-16.55,7.76,14);
  const lens=finish(`void main(){
    float a=local.x*.014-local.y*.006+N.x*.8;
    gl_FragColor=vec4(vec3(1.),.072*band(a,.32,.16)+.034*band(a,-.22,.06));
  }`);
  rect(g,64,89,4,lens,8.02).position.y=-16.55;
  for(const [side,y,l] of [[1,24,18.6],[-1,49,8],[-1,29,13.4],[-1,12.7,13.4]]){
    slab(g,path(3.6,l,1.72),1,.31,rim,side*37.85,y,.34,7).rotation.y=Math.PI/2;
    slab(g,path(2.6,l-1,1.25),.4,.2,polished,side*38.5,y,.34,8).rotation.y=Math.PI/2;
  }
  for(const n of [-5,-4,-3,-2,-1,0,1,2,3,4,5]){
    const w=n===0?12.2:1.48,h=n===0?4.25:1.48;
    slab(g,path(w,h,h/2),.32,.18,edge,n===0?0:Math.sign(n)*(9+Math.abs(n)*2.2),-75.42,0,6).rotation.x=Math.PI/2;
  }
  lettering(g,media.logo,13.8,3.96,-68.15,5.86,.68);
  addShadow(g,75.5,151,14.5,6.4,true);
}

function pack(g,media){
  // Raised crimp seals, stepped cut edges and a softly inflated foil centre.
  const w=68,h=140,nx=228,ny=108;
  const front=new T.PlaneGeometry(w,h,nx,ny);
  const pos=front.attributes.position;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),u=x/w,v=Math.abs(y)/h;
    const press=T.MathUtils.smoothstep(v,.419,.46);
    const a=Math.min(1,(.5-Math.abs(u))*18);
    const b=Math.min(1,(.5-v)*18);
    const wrinkle=.19*Math.sin(x*2.17+.18*y)+.13*Math.cos(x*.85+.12*y)+.07*Math.sin(x*.38-.28*y);
    const fill=(1.63+.15*Math.sin(y*.058+x*.29)+wrinkle*(.17+.68*press+.55*(1-a)))*a*(1-press);
    pos.setZ(i,.08+fill+.085*Math.sin(x*4.94)*press);
    pos.setY(i,y+(i%2?.56:0)*(1-b)*Math.sign(y));
    pos.setX(i,x+.07*Math.cos(y*.25)+.2*Math.sin(y*.1)*(1-a));
  }
  front.computeVertexNormals();
  mesh(g,front,print(media.booster,'foil'));
  const back=front.clone().scale(1,1,-1);
  mesh(g,back,basic(0xb4a893));
  addShadow(g,w,h,1.1,2.2);
}

// The empty sleeve, filled pouch and open zipper share the same welded perimeter.
// Mix positions and normals in the vertex shader so the film flexes without rebuilding it.
function filmSurface(g,side,fill,open,ink){
  const logo=!!ink;
  const surface=logo?new T.PlaneGeometry(37.5,10.78,48,18):new T.PlaneGeometry(120,190,120,190);
  const pos=surface.attributes.position;
  function section(x,y,loaded,unzipped){
    const dx=60-Math.abs(x),dy=110+y,top=80-y;
    const smooth=T.MathUtils.smoothstep;
    const sideRise=smooth(dx,2.8,15);
    const bottomRise=smooth(dy,3,23);
    const neck=smooth(top,9,16);
    const rise=sideRise*bottomRise;
    const seam=unzipped?-14*smooth(y,50,76):0;
    const thickness=loaded?(side===1?9.6:13.25):1.35;
    const belly=rise*neck;
    const lip=unzipped?sideRise*(side===1?26:1)*(1-neck):0;
    const wrinkle=.5*Math.sin(x*.5+y*.26)+.32*Math.cos(x*.21-y*.38)+.18*Math.sin(x*.93+y*.16);
    const pinch=Math.sin(Math.PI*rise*neck)*(1-.76*smooth(dy,4,11)*smooth(24-dy,0,7)*smooth(dx,22,31));
    const fold=.56*Math.cos(.2*y+.32*x)+.42*Math.sin(.49*x-.18*y);
    const relief=belly*(.17*Math.cos(x*.09+y*.04)+.09*Math.sin(x*.14-y*.13))
        +pinch*(.34*wrinkle+.29*fold)+.045*wrinkle*rise;
    const z=seam+side*(.19+thickness*belly+lip+relief);
    // Opening the bag draws the back panel out of the contents' path.
    return z-(unzipped?seam*belly:0)+(logo ? .09 : 0);
  }
  for(let i=0;i<pos.count;i++){
    let x=pos.getX(i),y=pos.getY(i)-(logo?96.11:15);
    if(y< -102)x*=(52+Math.sqrt(Math.max(0,64-(y+102)**2)))/60;
    if(!logo)x+=.18*Math.sin(y*.083)+.095*Math.sin(y*.244);
    pos.setXYZ(i,x,y,section(x,y,false,false));
  }
  surface.computeVertexNormals();
  for(const state of ['full','open']){
    const pose=surface.clone(),p=pose.attributes.position;
    for(let i=0;i<p.count;i++)p.setZ(i,section(p.getX(i),p.getY(i),true,state==='open'));
    pose.computeVertexNormals();
    surface.setAttribute(state+'Z',new T.BufferAttribute(new Float32Array(Array.from(
      {length:p.count},(_,i)=>p.getZ(i))),1));
    surface.setAttribute(state+'N',pose.attributes.normal);
    pose.dispose();
  }
  const mat=finish(logo?`
    uniform sampler2D wordmark;
    void main(){gl_FragColor=vec4(vec3(.027),texture2D(wordmark,tex).a);}
  `:`
    void main(){
      vec3 n=normalize(N);
      vec3 r=reflect(vec3(0.,0.,-1.),n);
      float x=local.x,y=local.y;
      float s=60.-abs(x), t=y+110.;
      float edge=min(s,t);
      float fresnel=pow(max(0.,1.-abs(n.z)),.68);
      float sideLight=r.x+.19*r.y+.035*sin(y*.077)+x*.005-y*.002;
      float broad=band(sideLight,.83,.22)+.8*band(sideLight,-.77,.19);
      float strip=band(sideLight,.64,.045)+band(sideLight,-.62,.05);
      float sweep=band(.018*x-.008*y+.9*n.x,-.43,.14);
      float corner=(1.-smoothstep(3.,20.,edge))*(1.-smoothstep(0.,44.,abs(y+15.)-58.));
      float glint=band(.3*r.x+r.y,.72,.13)+.55*band(.3*r.x+r.y,-.7,.08);
      float shade=band(sideLight,-.4,.108)+.7*band(sideLight,.47,.10);
      float c=.76+.27*broad+.31*strip+.29*glint+.33*sweep-.39*shade-.05*corner;
      float folds=1.-smoothstep(4.,20.,min(edge,80.-y));
      float a=.021+fresnel*.19+(.21+.79*folds)*(broad*.26+strip*.43+.22*glint+.17*shade)+.079*sweep;
      // Heat-pressed margins and the pair of clear interlocking zip ridges.
      float weld=1.-smoothstep(2.65,3.2,edge);
      float seam=band(edge,3.24,.26)+.62*band(edge,.43,.25);
      float emboss=.5+.5*cos(5.2*(s<t?y:x));
      float rib=.15*emboss+.12*cos(3.4*edge);
      c=mix(c,.765+rib,weld);
      a+=weld*(.31+.1*emboss)+.3*seam;
      float press=y+.12*sin(x*.112)+.1*cos(x*.27);
      float line=min(abs(press-74.),abs(press-77.25));
      float zip=1.-smoothstep(.75,1.6,line);
      float spec=band(line,.52,.3);
      c=mix(c,.66+.42*spec+.14*band(line,.12,.12),zip);
      a+=zip*.77+band(press,71.9,.32)*.27;
      gl_FragColor=vec4(c*.988,c*.996,c+.017,clamp(a,0.,.87));
    }
  `,{fill,open,...(ink?{wordmark:{value:ink}}:{})});
  mat.vertexShader=`
    attribute float fullZ,openZ;
    attribute vec3 fullN,openN;
    varying vec3 N,local;
    varying vec2 tex;
    uniform float fill,open;
    void main(){
      tex=uv;
      local=position;
      local.z=mix(mix(position.z,fullZ,fill),openZ,open);
      vec3 n=mix(mix(normal,fullN,fill),openN,open);
      N=normalize(normalMatrix*n);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(local,1.);
    }`;
  if(logo)mat.side=T.FrontSide;
  mat.forceSinglePass=true;
  const film=mesh(g,surface,mat,0,0,0,logo?35:22);
  film.frustumCulled=false;
  return film;
}

function pouch(g,media){
  const whiteSheet=finish(`void main(){
    vec3 n=normalize(N);
    float x=local.x,y=local.y;
    float edge=min(60.-abs(x),110.-y);
    if(y>90.&&abs(x)>40.)edge=20.-length(vec2(abs(x)-40.,y-90.));
    float c=.902+.03*cos(x*.07+y*.12)+.014*sin(.18*x-.09*y);
    c+=.044*band(y+.4*sin(.1*x),85.,2.1)-.035*band(y,81.,1.);
    c+=.045*band(edge,2.6,.35)-.064*band(edge,.65,.42);
    c+=.052*band(.019*x+1.2*n.x,.25,.24)-.072*abs(n.x);
    gl_FragColor=vec4(c,c,c+.01,1.);
  }`,{},false);
  const slot=new T.Path();
  slot.moveTo(-10,92);slot.absarc(-10,95,3,-TAU/4,-TAU*.75,true);
  slot.lineTo(-3.6,98);slot.absarc(0,98,3.6,Math.PI,0,true);slot.lineTo(10,98);
  slot.absarc(10,95,3,Math.PI/2,-Math.PI/2,true);slot.closePath();
  const header=new T.Shape();
  header.moveTo(-60,79.9);header.lineTo(60,79.9);header.lineTo(60,90);
  header.absarc(40,90,20,0,Math.PI/2,false);header.lineTo(-40,110);
  header.absarc(-40,90,20,Math.PI/2,Math.PI,false);header.closePath();
  header.holes.push(slot);
  const hanger=slab(g,header,.44,.11,whiteSheet,0,0,-.53);
  const fill={value:0}, open={value:0};
  const front=filmSurface(g,1,fill,open),back=filmSurface(g,-1,fill,open);
  filmSurface(g,1,fill,open,media.logo);
  g.userData.setFilm=(volume,opening,reverse)=>{
    fill.value=volume;
    open.value=opening;
    hanger.position.z=-.53-14*opening;
    front.renderOrder=reverse?-6:22;
    back.renderOrder=reverse?22:-6;
  };
  addShadow(g,120,220,15,14.6,'pouch');
}

export async function buildSet(media,renderer){
  const textures={};
  const source=new T.TextureLoader();
  await Promise.all(['jirachi','booster','note','reverse','logo'].map(async key=>{
    const t=await source.loadAsync(media[key]);
    t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
    textures[key]=t;
  }));
  const set={};
  for(const key of ['case','card','pack','pouch','note','insert']){
    const group=set[key]=new T.Group();
    group.name=key;
  }
  shell(set.case,textures);
  paper(set.card,63,88,.32,3,print(textures.jirachi,'holo'),null,0xbcc0c9);
  addShadow(set.card,63,88,3,.45);
  pack(set.pack,textures);
  pouch(set.pouch,textures);
  paper(set.note,140,95,.38,.45,print(textures.note),print(textures.reverse));
  addShadow(set.note,140,95,.5,.5);
  paper(set.insert,90,50,.42,.4,insertFace(textures.logo),insertFace(textures.logo,true),0x9a9a9e);
  addShadow(set.insert,90,50,.5,.55);
  return set;
}
