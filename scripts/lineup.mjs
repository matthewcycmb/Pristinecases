// Keep the three unchanged device drawings in a single request. The card is
// identical on every phone and is defined once for the whole group.
import {readFileSync, writeFileSync} from 'node:fs';
const asset = name => new URL('../theme/assets/'+name,import.meta.url);
const device = 'iphone-17-pro-';
const card = readFileSync(asset('jirachi.webp')).toString('base64');
// Bring the side phones closer together for a taller, uncropped phone preview.
const preview = process.argv.includes('--home');
const offset = preview ? 320 : 390;
const scale = preview ? '.75' : '.904';
const bounds = preview ? 'width="1320" height="1200" viewBox="-50 0 1100 1000"' :
  'width="1680" height="1200" viewBox="-200 0 1400 1000"';
function layer(colour,x,angle) {
  const file = readFileSync(asset(device+colour+'.svg'),'utf8');
  const [,left,top]=file.match(/<clipPath id="rounded"><rect x="([^"]+)" y="([^"]+)"/);
  const body=file.slice(file.indexOf('<defs>'),file.lastIndexOf('</svg>'))
    .replaceAll('id="','id="'+colour+'-')
    .replaceAll('url(#','url(#'+colour+'-')
    .replaceAll('xlink:href="#','xlink:href="#'+colour+'-')
    .replace('<!-- card-slot -->','<g clip-path="url(#'+colour+'-rounded)"><use x="'+left+'" y="'+top+'" xlink:href="#insert"/></g>');
  if (!body.includes('href="#insert"')) throw Error('Check the card clip on '+colour);
  const transform=angle ? 'translate('+x+' 500) rotate('+angle+') scale('+scale+') translate(-500 -500)' : 'translate(0 0)';
  return '<g transform="'+transform+'">'+body+'</g>';
}
const result=[
  '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" '+bounds+'>',
  '<title>Pristine Cases</title>',
  '<defs><image id="insert" width="356" height="'+(356*460/333)+'" xlink:href="data:image/webp;base64,'+card+'"/></defs>',
  layer('deep-blue',500-offset,-10),layer('cosmic-orange',500+offset,10),layer('silver',500,0),'</svg>'
];
if (preview) process.stdout.write(result.join('\n'));
else writeFileSync(asset('pristine-lineup.svg'),result.join('\n'));
