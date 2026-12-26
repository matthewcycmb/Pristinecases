// Build the storefront's device illustrations and matching palette from one catalogue.
// The supplied card asset is embedded unchanged so the image also works in Zoom and the bag.
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const base = path.dirname(fileURLToPath(new URL('../data/iphones.json', import.meta.url)));
const {models,palettes} = JSON.parse(readFileSync(path.join(base, 'iphones.json')));
const assets = path.join(base, '../theme/assets');
const card = readFileSync(path.join(assets, 'jirachi.webp')).toString('base64');
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const paint = (hex,a) => '#' + hex.slice(1).match(/../g).map(pair => {
  const v = parseInt(pair,16);
  return Math.round(a>0 ? v+(255-v)*a : v*(1+a)).toString(16).padStart(2,'0');
}).join('');
const stops = values => values.map(([p,c,o=1])=>`<stop offset="${p}%" stop-color="${c}" stop-opacity="${o}"/>`).join('');
const linear = (id,angle,values) => `<linearGradient id="${id}" x1="0" y1="0" x2="${angle[0]}" y2="${angle[1]}">${stops(values)}</linearGradient>`;
const radial = (id,values) => `<radialGradient id="${id}">${stops(values)}</radialGradient>`;
const rect = (x,y,w,h,r,fill,stroke='none',sw=0,opacity=1) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" opacity="${opacity}"/>`;
const circle = (x,y,r,fill,stroke='none',sw=0) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const use = (id,x,y,scale=1) => `<use xlink:href="#${id}" transform="translate(${x} ${y}) scale(${scale})"/>`;
function phone(model, name, tone) {
  const gen = Number(model.split(' ')[1]), pro = model.includes('Pro'), wide = pro && gen>=17;
  const max = model.endsWith(' Max'), vertical = !pro && gen>=16;
  const tint = a=>paint(tone,a);
  const rim = 'url(#rim)', edge = 'url(#edge)', gloss = 'url(#gloss)', body = 'url(#body)';
  // Nominal phone footprint 426 x 882 in a square studio composition.
  const scale = max ? .91 : 1, radius = gen>=15?77:69;
  // Lock the outer frame to the same coordinates. Camera and card-window proportions reflect the fit.
  const mountW = wide?369:(vertical?107:pro?245:196);
  const mountH = wide?240:(vertical?202:mountW);
  const mountR = vertical?53:55;
  const mx=30,my=29, cameraW=wide?366:mountW*scale, cameraH=mountH*scale;
  const far = wide?358:mx+206*scale;
  const panel = (x,y,w,h,r) => [
    rect(x-4,y-4,w+8,h+8,r+4,'none','#182334',11,.23),
    rect(x-4,y-5,w+8,h+8,r+4,'none',edge,9,.94),
    rect(x,y,w,h,r,'none','#253345',2,.54),
    rect(x+2,y+2,w-4,h-4,r-2,'none','#fff',2,.83)
  ].join('');
  const glass = [
    [0,'#cdd6e1'],[4,'#fff'],[8,'#797f87'],[12,'#fbfeff'],[21,'#b1bfcc'],[27,'#fff'],
    [36,'#656f7d'],[39,'#bec5cb'],[46,'#f2f6fe'],[54,'#b1bac6'],[59,'#fff'],[64,'#758193'],
    [70,'#fff'],[81,'#a2a7b0'],[86,'#565f6d'],[89,'#fff'],[93,'#a1acbb'],[100,'#fff']
  ];
  const camera = [
    rect(mx-1,my+3,cameraW+3,cameraH+3,mountR,tint(-.38)),
    rect(mx,my,cameraW,cameraH,mountR,'url(#island)',tint(-.12),2),
    rect(mx+2,my+2,cameraW-4,cameraH-4,mountR-1,'none','#fff',1.6,.63),
    panel(mx-3,my-3,cameraW+6,cameraH+6,mountR+3),
    pro?[
      use('lens',mx+62*scale,my+61*scale,scale),
      use('lens',mx+62*scale,my+179*scale,scale),
      use('lens',mx+167*scale,my+120*scale,scale),
      use('flash',far,my+37*scale,scale),
      circle(far,my+202*scale,17*scale,'#17191e',tint(-.45),1.6),
      circle(far,my+202*scale,12*scale,'#202328'),
      circle(wide?far:far+18*scale,my+(wide?119:176)*scale,3.8,'#121519',tint(-.4),1.4)
    ].join(''):vertical?[
      use('lens',mx+53,my+53,.81),use('lens',mx+53,my+149,.81),use('flash',mx+146,my+100,.9),
      circle(mx+54,my+101,3,'#26272c')
    ].join(''):[
      use('lens',mx+55,my+55,.87),use('lens',mx+141,my+141,.87),use('flash',mx+144,my+47,.9),
      circle(mx+46,my+149,4,'#2c2b2d')
    ].join('')
  ];
  const cardW = max?332:356, cardH = cardW*460/333;
  const cx = (426-cardW)/2, cy=(max?577:567)-cardH/2;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="1200" viewBox="0 0 1000 1000">
<title>Clear display case on ${model} in ${name}</title>
<defs>
${linear('body',[.78,1], [[0,tint(.17)],[34,tint(.025)],[68,tone],[100,tint(-.15)]])}
${linear('island',[.6,1],[[0,tint(.22)],[32,tint(.04)],[84,tint(-.06)],[100,tint(-.16)]])}
${linear('rim',[.52,1],[[0,tint(.75)],[15,tint(.16)],[28,tint(-.18)],[49,tint(.34)],[61,tint(-.43)],[77,tint(.44)],[98,tint(-.37)]])}
${linear('edge',[.65,1],glass)}
${linear('gloss',[1,.7],[[0,'white',.3],[27,'white',0],[41,'white',.085],[42,'white',.24],[54,'white',0],[78,'white',0],[99,'white',.11]])}
${radial('lensglass',[[0,'#020206'],[42,'#08101d'],[56,'#161e2a'],[68,'#0d0e15'],[79,'#060910'],[90,'#171920'],[100,'#111217']])}
${radial('flashLight',[[0,'#fff7dd'],[47,'#fff9ed'],[84,'#eae3d6'],[100,'#bcb8b0']])}
<clipPath id="rounded"><rect x="${cx}" y="${cy}" width="${cardW}" height="${cardH}" rx="16"/></clipPath>
<g id="flash">${circle(0,0,16,'url(#flashLight)',tint(-.18),1.5)}<path d="M0 -12V12M-12 0H12" stroke="#b4ad9c" opacity=".38"/></g>
<g id="lens">
 ${circle(1,4,54,'#171b22')}${circle(0,0,54,rim,tint(-.47),1.5)}${circle(0,0,49,'#121317',edge,1.5)}
 ${circle(0,0,44,'url(#lensglass)','#2a2a2e',1.2)}${circle(0,0,23,'#080a12','#171b24',1.6)}${circle(0,0,14,'#020309')}
 <ellipse cx="-8" cy="-7" rx="5.6" ry="9.7" fill="#3257a2" opacity=".58" transform="rotate(37)"/>
 <ellipse cx="8" cy="8" rx="4.5" ry="8" fill="#7861a1" opacity=".35" transform="rotate(37)"/>
 <path d="M-34 4A35 35 0 0 1 22 -27 Q-17 -35 -34 4" fill="#939bad" opacity=".36"/>
 ${circle(-4,-9,2.5,'#8bbce8')}${circle(4,14,2,'#9d9cd0')}${circle(0,0,48,gloss)}
</g>
</defs>
<g transform="translate(287 56)">
 ${rect(-8,-8,442,898,radius+8,'#dbe0e5','#6f7580',2)}
 ${rect(-5,-5,436,892,radius+5,'none',edge,9)}
 ${[[424,241,90],[-9,166,43],[-9,251,66],[-9,332,66],...(gen>=16?[[424,623,103]]:[])].map(([x,y,h])=>rect(x,y,11,h,5,edge,'#848689',1.4)).join('')}
 ${rect(1,1,424,880,radius,rim,'#3e454b',2)}
 ${rect(8,8,410,866,radius-6,body,tint(-.34),2)}
 ${rect(10,10,406,862,radius-7,'none','white',1.7,.57)}
 ${rect(-3,-3,432,888,radius+3,'none','white',2.8,.84)}
 ${rect(4,4,418,874,radius-4,'none',edge,3,.88)}
 ${camera.join('')}
 ${rect(cx-16,cy-16,cardW+32,cardH+32,28,'#eff6ff','white',2,.19)}
 ${panel(cx-12,cy-12,cardW+24,cardH+24,26)}
 ${rect(cx-5,cy-5,cardW+10,cardH+10,19,'#dae0ed','#4f5660',1,.32)}
 <image x="${cx}" y="${cy}" width="${cardW}" height="${cardH}" clip-path="url(#rounded)" xlink:href="data:image/webp;base64,${card}"/>
 ${rect(cx-2,cy-2,cardW+4,cardH+4,17,gloss,'white',1.8,.76)}
 ${rect(cx-8,cy-9,cardW+16,cardH+18,22,'none','white',2,.65)}
 <path d="M11 95V750M415 128V680" stroke="white" stroke-width="2" opacity=".32"/>
</g></svg>`;
}

let count=0;
const map = models.map(([name,size,key]) => {
  const colors = Object.entries(palettes[key]).map(([finish,hex]) => {
    const file = slug(name)+'-'+slug(finish)+'.svg';
    writeFileSync(path.join(assets,file),phone(name,finish,hex));
    count++;
    return {name:finish,hex,file:`{{ '${file}' | asset_url }}`};
  });
  return {name,size,colors};
});
writeFileSync(path.join(assets,'../snippets/phone-data.liquid'),
  '{% comment %}Generated by scripts/phones.mjs from data/iphones.json{% endcomment %}\n'+JSON.stringify(map,null,1)+'\n');
// A correct card-filled preview is available even before JavaScript loads.
const defaults = map.map(d => `{%- when '${d.name}' -%}${slug(d.name)}-${slug(d.colors[0].name)}.svg`);
writeFileSync(path.join(assets,'../snippets/default-phone.liquid'),
  ["{% comment %}Generated by scripts/phones.mjs{% endcomment %}", "{%- case model -%}", ...defaults,
   "{%- else -%}iphone-17-pro-deep-blue.svg","{%- endcase -%}",""].join('\n'));
await import('./lineup.mjs');
console.log(count,'phone previews for',models.length,'models');
