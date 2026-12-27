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
    float f=pow(1.-facing,.58);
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
    float a=clamp(strength+gloss*.15+edge*.72,.025,.96);
    gl_FragColor=vec4(colour,a);
  }`,{strength:{value:solid},tint:{value:tint||0}});

function print(tex, mode='paper', box=[0,0,1,1]){
  return finish(`
  uniform sampler2D image;
  uniform vec4 bounds;
  uniform float holo, foil;
  void main(){
    vec3 normal = normalize(N);
    vec2 coord=tex*bounds.zw+bounds.xy;
    vec4 col=texture2D(image,coord);
    float ndl=clamp(dot(normal, normalize(vec3(-.38,.42,.91))),0.,1.);
    float v=.86+.157*ndl;
    float phase=tex.x+tex.y*.42+normal.x*1.64-normal.y*.6;
    vec3 spectrum=.6+.37*cos(18.*phase+vec3(0.,2.,4.)+tex.y*6.);
    vec3 sheen=holo*band(phase,.69,.24)*(.054*spectrum+.006)*(.94+.06*sin(phase*80.));
    sheen+=holo*.026*band(phase,.65,.10);
    float edge=smoothstep(.448,.46,abs(tex.y-.5));
    float reflection=band(normal.x+.35*normal.y,.13,.07);
    vec3 ink=col.rgb*v;
    ink+=foil*(reflection*.13+edge*(.042*sin(tex.x*430.)+.022));
    gl_FragColor=vec4(ink+sheen,col.a);
  }`,{image:{value:tex},bounds:{value:new T.Vector4(...box)},holo:{value:mode==='holo'?1:0},foil:{value:mode==='foil'?1:0}},false);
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
    if(clear){
      p.roundRect(l+3.5,pad+3.5,w-7,h-7,r-3);
      p.roundRect(l+4,pad+45,67,94,6);
      p.roundRect(l+6,pad+47,63,90,4);
      p.roundRect(l+5,pad+5,36,22,11);
      p.roundRect(l+7,pad+7,32,18,9);
    }
    p.fill('evenodd');
  }
  shadow(3.2,6.4,10,.17);
  shadow(1,2,2.9,clear ? .235 : .15);
  shadow(0,.7,.9,.095);
  const texture=new T.CanvasTexture(c);
  texture.colorSpace=T.SRGBColorSpace;
  return texture;
}

function addShadow(group,w,h,r,depth,clear=false){
  const material=new T.MeshBasicMaterial({map:shadeTexture(w,h,r,clear),transparent:true,depthWrite:false});
  const shade=mesh(group,new T.PlaneGeometry(w+56,h+56),material,0,0,-depth,-8);
  shade.raycast=()=>{};
  shade.userData.depth=depth;
  group.userData.shade=shade;
}

function lettering(g,texture,w,h,y,z,opacity=1){
  const mat=new T.MeshBasicMaterial({map:texture,color:0x070708,transparent:true,opacity,depthWrite:false});
  return mesh(g,new T.PlaneGeometry(w,h),mat,0,y,z,32);
}

function shell(g,media){
  // 71.5 × 146.7 × 7.8 mm phone envelope. Case wall thickness and aperture are illustrative.
  const rim=glass(.39), clear=glass(.09), polished=glass(.28,.05);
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
  slab(g,path(64.85,90,4.36),.19,.11,glass(.04,.1),0,-16.55,7.76,14);
  const lens=finish(`void main(){
    float a=local.x*.014-local.y*.006+N.x*.8;
    gl_FragColor=vec4(vec3(1.),.10*band(a,.32,.16)+.05*band(a,-.22,.06));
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

function pouch(g,media){
  const flat=basic(0xf9f9fa), edge=glass(.35,.05);
  const whiteSheet=finish(`void main(){
    vec3 n=normalize(N);
    float x=local.x, y=local.y;
    float crinkle=(sin(y*.12+x*.1)+.7*sin(.06*y-x*.17))*.011;
    float light=.916+.033*cos(x*.027+y*.014)+crinkle-.024*abs(n.x);
    gl_FragColor=vec4(light-.005,light-.005,light+.005,1.);
  }`,{},false);
  // This header has a European hanging slot with the raised centre notch.
  const slot=new T.Path();
  slot.moveTo(-10,92);slot.absarc(-10,95,3,-TAU/4,-TAU*.75,true);
  slot.lineTo(-3.6,98);slot.absarc(0,98,3.6,Math.PI,0,true);slot.lineTo(10,98);
  slot.absarc(10,95,3,Math.PI/2,-Math.PI/2,true);slot.closePath();
  const deform=(x,y)=>-11.3+11.3*T.MathUtils.smoothstep(y,71,79);
  const surf=new T.PlaneGeometry(119.8,189.3,118,184);
  const p=surf.attributes.position;
  // Subdivision lets the film and white liner meet along the zip.
  const backSheet=new T.PlaneGeometry(120,190,100,132);
  const pv=backSheet.attributes.position;
  for(let i=0;i<pv.count;i++){
    let x=pv.getX(i),y=pv.getY(i)-15;
    if(y< -102) x*= (52+Math.sqrt(Math.max(0,64-(y+102)**2)))/60;
    pv.setXYZ(i,x,y,deform(x,y));
  }
  backSheet.computeVertexNormals();
  mesh(g,backSheet,whiteSheet);
  const header=new T.Shape();
  header.moveTo(-60,79);header.lineTo(60,79);header.lineTo(60,90);
  header.absarc(40,90,20,0,Math.PI/2,false);header.lineTo(-40,110);
  header.absarc(-40,90,20,Math.PI/2,Math.PI,false);header.closePath();
  header.holes.push(slot);
  slab(g,header,.51,.14,whiteSheet,0,0,.14);
  const seam=finish(`void main(){
    float x=local.x,y=local.y;
    float groove=.026*sin(9.*y)+.022*sin(12.*x);
    float c=.838+groove+.085*sin(6.*min(60.-abs(x),110.+y));
    gl_FragColor=vec4(c,c,c+.007,.82);
  }`);
  const film=finish(`void main(){
    vec3 n=normalize(N);
    vec3 eye=reflect(vec3(0.,0.,-1.),n);
    float l=dot(eye,normalize(vec3(.85,.32,.24)));
    float a=band(l,.72,.10)+.85*band(l,-.75,.135);
    float f=pow(1.-abs(n.z),.61);
    float v=local.x*.018-local.y*.008;
    float glint=band(v+.82*n.x,-.38,.16);
    float edge=max(a,f*.83);
    float c=.76+.32*a-.43*band(l,.49,.12)+.24*glint;
    gl_FragColor=vec4(c,c,c+.011,.045+edge*.61+glint*.09);
  }`);
  for(let i=0;i<p.count;i++){
    let x=p.getX(i),y=p.getY(i)-15.25;
    if(y< -102)x*=(52+Math.sqrt(Math.max(0,64-(y+102)**2)))/60;
    const s=60-Math.abs(x),t=Math.min(y+110,79.4-y);
    const rise=T.MathUtils.smoothstep(s,3,21)*T.MathUtils.smoothstep(t,3,y>0?11:20);
    const folds=.75*Math.sin(.37*s+.122*y)+.55*Math.sin(.42*t-.2*x)+.19*Math.cos(.68*x+.39*y);
    const z=deform(x,y)+.64+rise*21.9+folds*(.03+rise*(1-rise)*1.85);
    p.setXYZ(i,x,y,z);
  }
  surf.computeVertexNormals();
  mesh(g,surf,film,0,0,0,22);
  // Fine heat seals around all four sides.
  for(const side of [-1,1]){
    for(const initial of [0,1.65]){
      const edgeBand=new T.PlaneGeometry(1.4,184,2,140);
      const bp=edgeBand.attributes.position;
      for(let i=0;i<bp.count;i++){
        const y=bp.getY(i)-13,x=bp.getX(i)+side*(59-initial);
        bp.setXYZ(i,x,y,deform(x,y)+.84);
      }
      mesh(g,edgeBand,seam,0,0,0,24);
    }
    mesh(g,new T.PlaneGeometry(.6,143),flat,side*56.6,-16,-10.36,25);
  }
  mesh(g,new T.PlaneGeometry(105,2.2),seam,0,-108.5,-10.15,24);
  for(const [y,size] of [[84,.72],[81,1.2],[78,1],[75,.58],[72.5,.96]]){
    mesh(g,new T.CylinderGeometry(size,size,115,16),edge,0,y,y<79?1.9:1.36,28).rotation.z=TAU/4;
    mesh(g,new T.PlaneGeometry(115,.54),flat,0,y+.49,y<79?3:2.58,29);
  }
  // Film starts below the press seal. The logo follows its curved lower edge.
  const logo=new T.PlaneGeometry(37.5,10.78,48,20);
  const lp=logo.attributes.position;
  for(let i=0;i<lp.count;i++){
    const x=lp.getX(i), y=lp.getY(i)-96.11;
    const rise=T.MathUtils.smoothstep(y+110,3,20);
    const folds=.75*Math.sin(.37*(60-Math.abs(x))+.122*y)+.55*Math.sin(.42*(y+110)-.2*x)+.19*Math.cos(.68*x+.39*y);
    lp.setXYZ(i,x,y,-11.3+1.07+rise*21.9+folds*(.03+rise*(1-rise)*1.85));
  }
  mesh(g,logo,new T.MeshBasicMaterial({map:media.logo,color:0x000000,transparent:true,depthWrite:false}),0,0,0,35);
  addShadow(g,120,220,15,12.4);
}

export async function buildSet(media,renderer){
  const textures={};
  const source=new T.TextureLoader();
  await Promise.all(['jirachi','booster','note','reverse','coupon','logo'].map(async key=>{
    const t=await source.loadAsync(media[key]);
    t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
    textures[key]=t;
  }));
  const set={};
  for(const key of ['case','card','pack','pouch','note','coupon']){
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
  // UVs frame the two original faces, without redrawing any coupon lettering.
  const {width:w,height:h}=textures.coupon.image;
  const uv=x=>[(x+.6)/w,(h-409.4)/h,628.8/w,358.8/h];
  paper(set.coupon,90,50,.42,.4,print(textures.coupon,'paper',uv(45)),
        print(textures.coupon,'paper',uv(716)),0x9a9a9e);
  addShadow(set.coupon,90,50,.5,.55);
  return set;
}
