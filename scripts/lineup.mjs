// Each viewport loads one SVG. Share one copy of the card inside each file.
import {readFileSync, writeFileSync} from 'node:fs';
const asset = name => new URL('../theme/assets/'+name,import.meta.url);
const device = 'iphone-17-pro-';
const card = readFileSync(asset('jirachi.webp')).toString('base64');
function layer(colour,x,angle) {
  const file = readFileSync(asset(device+colour+'.svg'),'utf8');
  const [,left,top]=file.match(/<clipPath id="rounded"><rect x="([^"]+)" y="([^"]+)"/);
  const body=file.slice(file.indexOf('<defs>'),file.lastIndexOf('</svg>'))
    .replaceAll('id="','id="'+colour+'-')
    .replaceAll('url(#','url(#'+colour+'-')
    .replaceAll('xlink:href="#','xlink:href="#'+colour+'-')
    .replace('<!-- card-slot -->','<g clip-path="url(#'+colour+'-rounded)"><use x="'+left+'" y="'+top+'" xlink:href="#insert"/></g>');
  if (!body.includes('href="#insert"')) throw Error('Check the card clip on '+colour);
  const transform=angle ? 'translate('+x+' 500) rotate('+angle+') scale(.904) translate(-500 -500)' : 'translate(0 0)';
  return '<g transform="'+transform+'">'+body+'</g>';
}
const silver=layer('silver',500,0);
function writeHero(name,title,bounds,phones) {
  writeFileSync(asset(name),[
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" '+bounds+'>',
    '<title>'+title+'</title>',
    '<defs><image id="insert" width="356" height="'+(356*460/333)+'" xlink:href="data:image/webp;base64,'+card+'"/></defs>',
    ...phones,'</svg>'
  ].join('\n'));
}
writeHero('pristine-single.svg','Pristine Phone Case','width="600" height="1200" viewBox="250 0 500 1000"',[silver]);
writeHero('pristine-lineup.svg','Pristine Cases','width="1680" height="1200" viewBox="-200 0 1400 1000"',
  [layer('deep-blue',110,-10),layer('cosmic-orange',890,10),silver]);
