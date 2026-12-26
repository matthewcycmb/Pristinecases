// Keep the three unchanged device drawings in a single request. The card is
// identical on every phone and is defined once for the whole group.
import {readFileSync, writeFileSync} from 'node:fs';
const asset = name => new URL('../theme/assets/'+name,import.meta.url);
const device = 'iphone-17-pro-';
const card = readFileSync(asset('jirachi.webp')).toString('base64');
function layer(colour,x,angle) {
  const file = readFileSync(asset(device+colour+'.svg'),'utf8');
  const key='data:image/webp;base64,'+card;
  if (!file.includes(key)) throw Error('Card missing from '+colour);
  const body=file.slice(file.indexOf('<defs>'),file.lastIndexOf('</svg>'))
    .replaceAll('id="','id="'+colour+'-')
    .replaceAll('url(#','url(#'+colour+'-')
    .replaceAll('xlink:href="#','xlink:href="#'+colour+'-')
    .replace(/<image x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)" clip-path="([^"]+)" xlink:href="data:image\/webp;base64,[^"]+"\/>/,
      '<g clip-path="$5"><use x="$1" y="$2" xlink:href="#insert"/></g>');
  if (!body.includes('href="#insert"') || body.includes(key)) throw Error('Check the card clip on '+colour);
  const transform=angle ? 'translate('+x+' 500) rotate('+angle+') scale(.904) translate(-500 -500)' : 'translate(0 0)';
  return '<g transform="'+transform+'">'+body+'</g>';
}
const result=[
  '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1680" height="1200" viewBox="-200 0 1400 1000">',
  '<title>Pristine Cases</title>',
  '<defs><image id="insert" width="356" height="'+(356*460/333)+'" xlink:href="data:image/webp;base64,'+card+'"/></defs>',
  layer('deep-blue',110,-10),layer('cosmic-orange',890,10),layer('silver',500,0),'</svg>'
];
writeFileSync(asset('pristine-lineup.svg'),result.join('\n'));
