// Adapter for the exported HTML file. Price, layout, motion and builder code come from the theme.
// Cart lines stay in this tab. No checkout, email, review or other POST can leave the file.
(() => {
  const data = JSON.parse(document.getElementById('saved').textContent);
  const store = 'https://nnkuwk-0q.myshopify.com';
  const builder = '/products/pristine-pokemon-iphone-case';
  const parse = s => new DOMParser().parseFromString(s,'text/html');
  const assets = {};
  for (const [file,source] of Object.entries(data.files)) {
    if (file.endsWith('.svg')) {
      const svg = source.replace('CARD_SOURCE',data.files['jirachi.webp']);
      assets[file] = URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
    } else {
      const [prefix,b64]=source.split(',');
      const binary = Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
      assets[file] = URL.createObjectURL(new Blob([binary],{type:prefix.slice(5,-7)}));
    }
  }
  const resources = s=>s.replace(/asset:\/\/([\w.-]+)/g,(_,file)=>assets[file]);
  const pages = Object.fromEntries(Object.entries(data.pages).map(([key,text])=>[key,resources(text)]));
  const cart = [];
  const removed = new Map();
  const subtotal = () => cart.reduce((sum,line)=>sum+line.quantity*line.price,0);
  const count = () => cart.reduce((sum,line)=>sum+line.quantity,0);
  const money = amount => 'HK$'+(amount/100).toLocaleString('en-HK',{minimumFractionDigits:2, maximumFractionDigits:2});
  function renderBag() {
    if (!cart.length) return parse(pages.cart).querySelector('[data-bag]');
    const bag = parse(data.row).querySelector('[data-bag]');
    const sample = bag.querySelector('.bag-row');
    for (const line of cart) {
      const item = sample.cloneNode(true);
      item.dataset.restore=JSON.stringify({id:line.id, quantity:line.quantity,
        properties:{'iPhone colour':line.colour,Card:line.card}});
      const link=builder+'?variant='+line.id+'&phone_colour='+encodeURIComponent(line.colour);
      item.querySelectorAll('a:not([data-change])').forEach(a=>a.setAttribute('href',link));
      const photo=item.querySelector('img');
      photo.src=line.src;
      photo.alt=line.alt;
      const art=item.querySelector('.case-insert');
      item.querySelector('.bag-device').classList.toggle('max-size',line.model.endsWith(' Max'));
      if (line.card) art.src=line.art;
      else art.remove();
      item.querySelector('.line-card').textContent=line.card || '';
      item.querySelector('.line-card').hidden=!line.card;
      item.querySelector('.line-link .bag-wide').textContent=' for '+line.model;
      item.querySelector('.line-summary').textContent=line.model+' · '+line.bundle.replace('Card design ','Design ').replace('Scarlet ex pack','Pack').replace(' + ',' · ');
      item.querySelectorAll('.line-finish,.line-colour').forEach(n=>n.textContent='iPhone colour · '+line.colour);
      item.querySelector('.line-bundle').textContent=line.bundle;
      const select=item.querySelector('[data-quantity]');
      select.dataset.key=line.key;
      select.dataset.current=line.quantity;
      select.previousElementSibling.textContent='Quantity for '+line.model+' '+line.colour;
      if (line.quantity>10) select.add(new Option(line.quantity,line.quantity));
      for(const opt of select.options) opt.toggleAttribute('selected',Number(opt.value)===line.quantity);
      item.querySelector('.remove').dataset.key=line.key;
      item.querySelector('.line-amount b').textContent=money(line.quantity*line.price);
      item.querySelector('.line-amount b').dataset.unitPrice=money(line.price);
      sample.before(item);
    }
    sample.remove();
    bag.dataset.bag=count();
    bag.querySelectorAll('[data-amount],[data-subtotal]').forEach(el=>el.textContent=money(subtotal()));
    return bag;
  }
  window.pristineSnapshot = {
    store,
    initialPage: data.compact ? builder : '/',
    hint: data.compact ? 'Scroll past the photo to see the compact header. Tap its thumbnail to return to the gallery. Your bag stays in this preview.' : '',
    render(url) {
      return pages[url.pathname===builder?'product':url.pathname==='/search'?'search':url.pathname==='/cart'?'cart':'home'];
    },
    prepare(doc,url) {
      const style=doc.createElement('style');
      style.dataset.savedStyle='';
      style.textContent=data.css;
      doc.head.append(style);
      doc.querySelectorAll('a[href^="/policies/"]').forEach(link=>{
        link.target='_blank';
        link.rel='noopener';
        link.href=store+link.getAttribute('href');
      });
      const selected=url.searchParams.get('variant');
      const options=Array.from(doc.querySelectorAll('#CaseForm option'));
      if (options.some(o=>o.value===selected)) {
        options.forEach(o=>o.toggleAttribute('selected',o.value===selected));
      }
      if (url.pathname==='/search') {
        const q=url.searchParams.get('q')||'';
        const found=/case|pristine|pok[eé]mon|iphone|jirachi|scarlet/i.test(q);
        doc.querySelectorAll('[type=search]').forEach(el=>el.setAttribute('value',q));
        doc.querySelector('main section>p').textContent=(found?'1 result':'0 results')+' for “'+q+'”';
        if (!found) doc.querySelector('.results').innerHTML='<a href="'+builder+'" class="text-link">Shop cases</a>';
      }
      if(url.pathname==='/cart') doc.querySelector('[data-bag]').replaceWith(renderBag());
      doc.querySelectorAll('[data-count]').forEach(el=>{el.textContent=count();el.hidden=!count();});
      const js=doc.createElement('script');
      js.textContent=data.script;
      doc.body.append(js);
    },
    connect(win,doc) {
      win.fetch=async (path,opts)=>{
        if (path==='/cart?section_id=bag') return {ok:true,text:async()=>renderBag().outerHTML};
        const body=JSON.parse(opts.body);
        let items;
        if (path==='/cart/add.js') {
          const entry=body.items[0];
          const colour=entry.properties['iPhone colour'];
          const key=entry.id+'-'+colour;
          items=[{key}];
          const existing=cart.find(item=>item.key===key);
          if (existing) existing.quantity+=entry.quantity;
          else if (removed.has(key)) {
            cart.push({...removed.get(key),quantity:entry.quantity});
            removed.delete(key);
          }
          else {
            const opt=doc.querySelector('#CaseForm option:checked');
            const img=doc.querySelector('[data-case]');
            cart.push({key,colour,id:entry.id,quantity:entry.quantity,model:opt.dataset.model,
              card:entry.properties.Card,art:doc.querySelector('[data-insert]').src,
              bundle:opt.dataset.bundle,price:Number(opt.dataset.cost),src:img.src,alt:img.alt});
          }
        } else if (path==='/cart/change.js') {
          const idx=cart.findIndex(item=>item.key===body.id);
          if (idx!==-1) {
            if (body.quantity===0) removed.set(body.id,cart.splice(idx,1)[0]);
            else cart[idx].quantity=body.quantity;
          }
        } else throw new Error('Open the live preview to use this service.');
        return {ok:true,json:async()=>({items,sections:{bag:renderBag().outerHTML}})};
      };
    },
    handoff(form) {
      const message=form.id==='CartForm'?'Checkout is available on Shopify. Your local bag stays in this preview.':'No messages are sent from this file.';
      const next=cart.length?builder+'?country=HK&variant='+cart[0].id+'&phone_colour='+encodeURIComponent(cart[0].colour):'/?country=HK';
      const note=form.querySelector('.local-note')||form.ownerDocument.createElement('p');
      note.className='local-note hint';
      const link=form.ownerDocument.createElement('a');
      link.href=store+next;
      link.target='_blank';
      link.rel='noopener';
      link.textContent='Open on Shopify ↗';
      note.replaceChildren(message+' ',link);
      form.append(note);
      note.scrollIntoView({block:'nearest'});
    }
  };
})();
