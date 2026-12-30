// This alternate storefront view renders only Pristine's own theme inside a CSS-pixel viewport.
// Shopify's password, checkout and contact forms stay in their normal top-level context.
(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const frame = el('phone'), canvas = el('canvas'), size = el('size'), fit = el('scale');
  const controls = document.querySelector('aside'), status = el('state');
  const local = window.pristineSnapshot;
  const origin = local ? local.store : location.origin;
  let country = local ? 'HK' : new URL(location.href).searchParams.get('country') || window.Shopify?.country;
  const builder = '/products/pristine-pokemon-iphone-case';
  const tabs = Array.from(document.querySelectorAll('[data-href]'));
  let page = new URL('/',origin), lastBuilder = new URL(builder,origin);
  let version = 0, scale = 1;
  const label = () => {
    status.dataset.mode = local ? 'file' : 'live';
    status.textContent = (local ? 'Saved preview' : 'Live on Shopify') + (scale===1?' · 1:1':' · '+Math.round(scale*100)+'%');
    if (local) {
      el('hint').textContent = local.hint || 'Try the builder and bag locally. Open the live preview for current Shopify data and checkout.';
      el('external').href = origin + '/?view=mobile-preview&country=HK';
      el('external').textContent = 'Open live preview ↗';
    }
  };
  const device = el('device');
  const actualTime = new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit',hour12:true});
  function clock() {
    el('clock').textContent = actualTime.format(new Date()).split(/\s/)[0];
  }
  clock();
  setInterval(clock, 10000);
  let preferredFit = null;
  function resize() {
    const [w,h] = size.value.split(',').map(Number);
    // The frame has its own space above and below the viewport. Scale the whole
    // mockup as a unit to leave media queries and sticky controls untouched.
    frame.style.width=w+'px';
    frame.style.height=h+'px';
    device.classList.toggle('compact',w<360);
    const width=device.offsetWidth, height=device.offsetHeight;
    const main=document.querySelector('main');
    const css=getComputedStyle(main);
    const availableW=main.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight);
    const availableH=innerHeight-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom);
    const ratio=Math.min(1,availableW/width,availableH/height);
    const fitting=preferredFit ?? ratio<1;
    scale=fitting ? Math.max(.2,ratio) : 1;
    device.style.transform='scale('+scale+')';
    canvas.style.width=(width*scale)+'px';
    canvas.style.height=(height*scale)+'px';
    fit.setAttribute('aria-pressed',String(fitting));
    fit.textContent=fitting?'Actual size':'Fit to window';
    label();
  }
  function closeControls() {
    controls.classList.remove('open');
    el('tools').setAttribute('aria-expanded','false');
  }
  el('tools').onclick = () => {
    el('tools').setAttribute('aria-expanded',String(controls.classList.toggle('open')));
  };
  fit.onclick = () => {
    preferredFit = fit.getAttribute('aria-pressed')!=='true';
    resize();
    closeControls();
  };
  size.onchange=()=>{ resize(); closeControls(); };
  window.addEventListener('resize', resize);
  resize();

  function syncUrl(url) {
    page = new URL(url);
    if (page.pathname===builder) lastBuilder = new URL(page);
    if (!local) el('external').href = page.href;
    tabs.forEach(tab=>tab.setAttribute('aria-pressed',String(tab.dataset.href===page.pathname)));
  }
  function jump(doc,hash) {
    const node = doc.getElementById(hash.slice(1));
    if (node) {
      if (node.tagName==='DETAILS') node.open=true;
      node.scrollIntoView({block:hash==='#shipping'?'center':'start'});
    }
  }
  function connect(doc) {
    doc.addEventListener('pristine:bag',()=>navigate('/cart'));
    doc.addEventListener('pristine:selection',()=>syncUrl(doc.baseURI));
    doc.addEventListener('pointerdown',closeControls);
    doc.addEventListener('click',event=>{
      const a=event.target.closest('a[href]');
      if (!a || event.defaultPrevented || a.hasAttribute('data-change') || a.target==='_blank') return;
      const url=new URL(a.getAttribute('href'),page);
      if (url.origin!==origin) return;
      event.preventDefault();
      if (url.pathname===page.pathname && url.hash) { jump(doc,url.hash); return; }
      navigate(url);
    });
    doc.addEventListener('submit',event=>{
      if (event.defaultPrevented) return;
      const form=event.target;
      if (!local && form.matches('#FooterMarket')) {
        event.preventDefault();
        country = new FormData(form).get('country_code');
        warm = null;
        navigate(page);
      } else if (form.matches('.search-form')) {
        event.preventDefault();
        const url=new URL('/search', origin);
        url.search=new URLSearchParams(new FormData(form));
        navigate(url);
      } else if (local) {
        event.preventDefault();
        local.handoff(form);
      }
    });
    if (local) local.connect(frame.contentWindow,doc);
    syncUrl(doc.baseURI);
    if (page.hash) jump(doc,page.hash);
    label();
    if (page.pathname==='/' && !local && !navigator.connection?.saveData) {
      const idle=window.requestIdleCallback || (fn=>setTimeout(fn,350));
      idle(()=>{
        if (frame.contentDocument!==doc || page.pathname!=='/' || pending) return;
        const url=storeUrl(builder);
        warm={href:url.href, time:Date.now(), html:readPage(url).catch(()=>null)};
      });
    }
  }
  // Connect the controls as soon as the theme is interactive, before photos finish.
  let connected, pending, warm;
  function onReady() {
    const doc=frame.contentDocument;
    if (!doc || doc===connected || doc.body?.dataset.previewId!==String(version)) return;
    connected=doc;
    connect(doc);
  }
  frame.addEventListener('pristine:ready',onReady);
  frame.addEventListener('load',onReady);
  function storeUrl(target) {
    const url=new URL(target,origin);
    url.searchParams.delete('view');
    if (country) url.searchParams.set('country',country);
    url.searchParams.set('pb','0');
    return url;
  }
  async function readPage(url, signal) {
    const response=await fetch(url,{cache:'no-store',credentials:'same-origin',signal});
    if (!response.ok || new URL(response.url).pathname==='/password') throw new Error('Store unavailable');
    return response.text();
  }
  async function navigate(target) {
    closeControls();
    const url=storeUrl(target);
    if (url.origin!==origin) return;
    const id=++version;
    pending?.abort();
    pending=new AbortController();
    // A single-use builder prefetch. Never reuse bag, search or form responses.
    const hit=warm?.href===url.href && Date.now()-warm.time<20000;
    const cached=hit ? warm.html : null;
    warm=null;
    status.textContent='Loading storefront…';
    // Keep the picture in place, but don't submit an order from the outgoing page.
    const outgoing=frame.contentDocument?.body;
    if (outgoing) outgoing.inert=true;
    try {
      let markup=local ? local.render(url) : await cached;
      if (id!==version) return;
      if (!markup) markup=await readPage(url,pending.signal);
      if (id!==version) return;
      const doc=new DOMParser().parseFromString(markup,'text/html');
      if (!doc.querySelector('main#Main')) throw new Error('No theme content');
      doc.querySelectorAll('script:not([data-phones],[data-old-ids],[data-store-js]),iframe,object,embed,base').forEach(n=>n.remove());
      [...doc.head.children].forEach(n=>{
        if (!n.matches('style[data-store-style],link[href*="/assets/pristine.css"],link[href*="/assets/mobile.css"],[data-store-js],meta[name=viewport],title,[data-saved-style]')) n.remove();
      });
      // Wallet widgets require the top-level Shopify checkout in a framed view.
      doc.querySelectorAll('[data-express]').forEach(el=>el.remove());
      const base=doc.createElement('base');
      base.href=url.href;
      base.target='_top';
      doc.head.prepend(base);
      doc.body.dataset.viewport='mobile';
      doc.body.dataset.previewId=id;
      if (local) local.prepare(doc,url);
      frame.srcdoc='<!doctype html>'+doc.documentElement.outerHTML;
    } catch {
      if (id!==version) return;
      if (outgoing) outgoing.inert=false;
      status.dataset.mode='error';
      status.textContent='Couldn’t load this page. Reload or open the store.';
    } finally {
      if (id===version) pending=null;
    }
  }
  tabs.forEach(tab=>tab.onclick=()=>navigate(tab.dataset.href===builder?lastBuilder:tab.dataset.href));
  el('reload').onclick=()=>navigate(page);
  navigate(local?.initialPage || '/');
})();
