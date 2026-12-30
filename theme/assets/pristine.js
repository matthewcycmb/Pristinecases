(() => {
  'use strict';
  const one = (sel, el = document) => el.querySelector(sel);
  const all = (sel, el = document) => Array.from(el.querySelectorAll(sel));
  const root = document.body.dataset.root;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const mobile = matchMedia('(max-width: 760px)');
  const compact = matchMedia('(max-width:760px), (max-height:520px) and (orientation:landscape) and (pointer:coarse)');
  const motion = {duration: 340, easing: 'cubic-bezier(.22,.68,.24,1)'};
  function animateIn(el, from) {
    if (!reducedMotion.matches && el?.animate) return el.animate([from, {opacity: 1, transform: 'none'}], motion);
  }
  const carousels = new WeakMap();

  function openDialog(dialog) {
    if (!dialog || dialog.open) return;
    dialog.showModal();
    one('input[type=search]', dialog)?.focus();
  }

  all('dialog').forEach(dialog => {
    dialog.addEventListener('click', e => {
      const rect = dialog.getBoundingClientRect();
      if (e.target.closest('[data-close], a:not([data-change])') ||
         (e.target === dialog && (e.clientX < rect.left || e.clientX > rect.right ||
                                  e.clientY < rect.top || e.clientY > rect.bottom))) dialog.close();
    });
  });
  document.addEventListener('click', event => {
    const trigger = event.target.closest('[data-open], [data-zoom]');
    if (!trigger) return;
    if (trigger.hasAttribute('data-zoom')) {
      const origin = one('img', trigger);
      const photo = one('#Zoom img');
      photo.src = origin.src;
      photo.loading = 'eager';
      photo.alt = origin.alt;
      openDialog(one('#Zoom'));
    } else {
      const dialog = document.getElementById(trigger.dataset.open);
      if (dialog) { event.preventDefault(); openDialog(dialog); }
    }
  });

  function setupCarousel(el) {
    if (carousels.has(el)) return;
    const slides = all('[data-slide]', el);
    const dots = all('[data-index]', el);
    let index = 0, displayed = 0, direction = 1, slideMotion;
    const announcement = el.classList.contains('bulletin');
    const photos = el.matches('.gallery') && window.pristineGallery?.(el, reveal);
    function updateDots() {
      dots.forEach((dot, n) => dot.setAttribute('aria-pressed', String(n === index)));
    }
    function reveal(ready = true) {
      el.removeAttribute('aria-busy');
      if (!ready) {
        index = displayed;
        updateDots();
        return;
      }
      if (displayed === index) return;
      slideMotion?.cancel();
      slides[displayed].hidden = true;
      displayed = index;
      slides[index].hidden = false;
      const offset = announcement ? direction * 18 + 'px' : direction * 10 + '%';
      slideMotion = animateIn(slides[index], {opacity: .6, transform: 'translateX(' + offset + ')'});
    }
    function show(i) {
      if (i === index) return;
      // Keep the gesture's direction before wrapping last → first or first → last.
      direction = Math.sign(i - index);
      index = (i + slides.length) % slides.length;
      updateDots();
      const image = one('img', slides[index]);
      if (image) image.loading = 'eager';
      if (!photos) return reveal();
      // Keep the previous frame on screen until the requested finish is ready.
      el.setAttribute('aria-busy', 'true');
      photos.show(slides[index]);
    }
    carousels.set(el, {show, photos, get index() { return index; }});
    one('[data-prev]', el).onclick = () => show(index - 1);
    one('[data-next]', el).onclick = () => show(index + 1);
    dots.forEach((d, i) => d.onclick = () => show(i));
    el.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        show(index + (e.key === 'ArrowRight' ? 1 : -1));
        if (e.target.matches('[data-index]')) dots[index].focus();
        else if (e.target.matches('[data-slide]')) slides[index].focus();
      }
    });
    let start, lastSwipe = 0;
    el.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0) return;
      start = {x: e.clientX, y: e.clientY};
    });
    el.addEventListener('pointercancel', () => start = null);
    el.addEventListener('pointerup', e => {
      if (!start) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      start = null;
      if (Math.abs(dx) > Math.max(36, Math.abs(dy) * 1.5)) {
        show(index + (dx > 0 ? -1 : 1));
        lastSwipe = Date.now();
      }
    });
    el.addEventListener('click', e => {
      if (Date.now() - lastSwipe < 300) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
  }

  const clamp01 = n => Math.min(1, Math.max(0, n));
  const smooth = n => n * n * (3 - 2 * n);
  function onFrame(element, update) {
    let pending = false;
    function refresh() {
      pending = false;
      if (!element.isConnected) {
        window.removeEventListener('scroll', queue);
        window.removeEventListener('resize', queue);
        reducedMotion.removeEventListener('change', queue);
        return;
      }
      update();
    }
    function queue() {
      if (!pending) { pending = true; requestAnimationFrame(refresh); }
    }
    window.addEventListener('scroll', queue, {passive:true});
    window.addEventListener('resize', queue);
    reducedMotion.addEventListener('change', queue);
    refresh();
  }

  function setupMobileScene(gallery) {
    const stage = one('.packshot', gallery);
    const controls = one('.slide-nav', gallery);
    let previous = -1, lastScale = -1, lastProgress = -1;
    return (height, anchors) => {
      if (!height) {
        if (previous === -1) return;
        controls.hidden = false;
        controls.style.removeProperty('opacity');
        gallery.style.removeProperty('--fold-ratio');
        gallery.style.removeProperty('--scale-loss');
        previous = lastScale = lastProgress = -1;
        stage.style.removeProperty('--pack');
        return;
      }
      const style = getComputedStyle(gallery);
      const sticky = style.position === 'sticky';
      const top = parseFloat(style.top) || 0;
      const pinned = sticky ? parseFloat(style.minHeight) : height;
      const open = sticky ? parseFloat(style.maxHeight) : height;
      const line = pinned + top;
      // The grid holds the intro steady. Use its position for the fallback on
      // browsers without scroll timelines, and for the carousel controls.
      const range = open - pinned;
      const fractionClosed = range > 0 ? clamp01((open + top - anchors[0]) / range) : 0;
      // 18px of frame padding and 48px for the controls in the opening image.
      const scaleLoss = range > 0 ? 1 - (pinned - 18) / (open - 66) : 0;
      if (scaleLoss !== lastScale) {
        gallery.style.setProperty('--scale-loss',String(scaleLoss));
        lastScale = scaleLoss;
      }
      if (fractionClosed !== lastProgress) {
        const opacity = 1 - smooth(clamp01(fractionClosed / .46));
        controls.hidden = opacity === 0;
        controls.style.opacity = String(opacity);
        if (style.animationName !== 'fold-gallery') gallery.style.setProperty('--fold-ratio',String(fractionClosed));
        lastProgress = fractionClosed;
      }
      let i = 0;
      while (i < anchors.length-2 && anchors[i+1] <= line) i++;
      const fraction = clamp01((line - anchors[i]) / Math.max(1, anchors[i+1] - anchors[i]));
      const amount = reducedMotion.matches ? Math.round(fraction) : smooth(clamp01((fraction - .12)/.8));
      const progress = i + amount;
      if (previous === progress) return;
      // Keep the chosen angle while comparing phones. Restore the bundle at the pack step.
      if (progress >= 3 && previous < 3) carousels.get(gallery)?.show(0);
      if (progress >= 3 || previous >= 3) stage.style.setProperty('--pack', clamp01(progress-3).toFixed(3));
      previous = progress;
    };
  }

  function updateCount(count) {
    all('[data-count]').forEach(el => {
      el.textContent = count;
      el.hidden = Number(count) === 0;
    });
    const shortcut = one('.case-nav-bag');
    if (shortcut) shortcut.hidden = Number(count) === 0;
    all('[data-open-bag]').forEach(a=>a.setAttribute('aria-label',
      Number(count) ? 'View bag, ' + count + (Number(count)===1?' item':' items') : 'View bag'));
  }
  const drawer = one('#BagDrawer');
  const drawerContent = drawer && one('[data-drawer-content]',drawer);
  const fullBag = drawer && one('.drawer-full',drawer);

  // A successful mobile add confirms just this item. Use the returned line
  // key, since different finishes can share an ID and a repeated add can merge.
  function confirmAdd(bag, key) {
    const row = all('[data-quantity]',bag).find(el=>el.dataset.key===key)?.closest('.bag-row');
    if (!row) return false;
    const form = one('#CartForm',bag);
    const checkout = one('.bag-buttons button[name=checkout]',form);
    const price = one('[data-unit-price]',row);
    if (price) price.textContent=price.dataset.unitPrice;
    one('.quantity-picker',row).remove();
    one('.remove',row).remove();
    one('.bag-description',row).append(one('.line-amount',row));
    fullBag.textContent='View Bag ('+bag.dataset.bag+')';
    checkout.textContent='Checkout';
    form.replaceChildren(row,fullBag,checkout);
    drawer.classList.add('bag-added');
    one('#DrawerHeading',drawer).textContent='Added to Bag';
    one('[data-drawer-status]',drawer).textContent=bag.dataset.bag+' in bag.';
    drawerContent.replaceChildren(form);
    updateCount(bag.dataset.bag);
    openDialog(drawer);
    return true;
  }

  // Reuse Shopify's cart section. Its line keys, price adjustments, quantities,
  // artwork and checkout form stay authoritative in both views.
  function removalInfo(button) {
    const row = button.closest('.bag-row');
    if (!row?.dataset.restore) return;
    const item = JSON.parse(row.dataset.restore);
    // Liquid serializes line properties as pairs. The Ajax cart expects a map.
    if (Array.isArray(item.properties)) item.properties = Object.fromEntries(item.properties);
    const index = all('.bag-row',row.closest('[data-bag]')).indexOf(row);
    return {item,index};
  }

  // A removal has already succeeded on Shopify. Undo is a real add, using
  // the original variant and properties, never a client-side price edit.
  function offerUndo(bag, removed) {
    const note = document.createElement('div');
    note.className = 'undo-line';
    note.innerHTML = '<span role="status">Item removed</span><button type="button">Undo</button>';
    const undo = one('button',note);
    bag.prepend(note);
    animateIn(note, {opacity:0,transform:'translateY(8px)'});
    let timer;
    const pause = () => clearTimeout(timer);
    const start = () => {
      pause();
      timer = setTimeout(() => {
        if (!note.isConnected || note.matches(':hover,:focus-within')) return;
        note.remove();
      }, 9000);
    };
    start();
    note.onpointerenter = undo.onfocus = pause;
    note.onpointerleave = undo.onblur = start;
    undo.onclick = async () => {
      if (cartBusy) return;
      pause();
      await cartRequest('add',{items:[removed.item]},one('[data-bag-error]',bag),undo,removed);
      // If the connection failed after submission, a retry could duplicate
      // the line. Let the shopper check the bag before another mutation.
      note.remove();
    };
  }

  function bagMotion(bag, change) {
    setupBagOrder(bag, change?.restore);
    if (change?.removed) offerUndo(bag, change.removed);
    if (!change?.restore) return;
    const control = all('[data-quantity]',bag).find(el=>el.dataset.key===change.restore.key);
    if (!control) return;
    const row = control.closest('.bag-row');
    row.scrollIntoView({block:'nearest',behavior:'instant'});
    control.focus({preventScroll:true});
    animateIn(row,{transform:'translateY(-16px) scale(.97)',opacity:0});
  }

  function renderDrawer(bag, origin, change) {
    const form = one('#CartForm',bag);
    const previous = one('.drawer-items',drawer);
    const offset = previous?.scrollTop || 0;
    if (form) {
      const items = document.createElement('div');
      items.className='drawer-items';
      items.append(...all('.bag-row',form));
      const totals = one('.bag-totals',form);
      const checkout = one('button[name=checkout]',totals);
      const total = one('.bag-total',totals);
      const summary = document.createElement('div');
      summary.className='drawer-summary';
      summary.append(...all('.subtotal',totals),total,checkout);
      form.replaceChildren(items,summary);
    }
    const body = form || one('.empty-bag',bag);
    const error = one('[data-bag-error]',bag);
    bag.replaceChildren(body,error);
    drawerContent.replaceChildren(bag);
    bagMotion(bag, change);
    one('.drawer-full',drawer).hidden = !form;
    const status = one('[data-drawer-status]',drawer);
    status.textContent = form ? bag.dataset.bag + ' in bag. ' + one('[data-amount]',bag).textContent : 'Your bag is empty.';
    if (!origin || change?.restore) return;
    if (form) one('.drawer-items',bag).scrollTop=offset;
    const focus = all('[data-quantity]',bag).find(el=>el.dataset.key===origin.dataset.key);
    (focus || one('[data-close]',drawer)).focus({preventScroll:true});
  }

  function updateBag(html, origin, change) {
    const next = html && one('[data-bag]', new DOMParser().parseFromString(html, 'text/html'));
    if (!next) { goToBag(); return; }
    updateCount(next.dataset.bag);
    if (drawer && (drawer.open || origin?.closest('#BagDrawer'))) {
      renderDrawer(next,origin,change);
      return;
    }
    if (document.body.dataset.viewport==='mobile') {
      all('[data-express]',next).forEach(n=>n.remove());
    }
    one('[data-bag]').replaceWith(next);
    bagMotion(next, change);
    setupTrustBox(next);
    refreshDelivery();
    if (one('[data-express]',next)) window.Shopify?.PaymentButton?.init?.();
    if (!origin || change?.restore) return;
    const focusTarget = origin.matches('[data-quantity]') && all('[data-quantity]',next).find(n=>n.dataset.key===origin.dataset.key) || one('[data-bag-title]',next);
    if (focusTarget) focusTarget.focus({preventScroll:true});
  }

  function goToBag() {
    if (document.body.dataset.viewport === 'mobile') {
      document.dispatchEvent(new Event('pristine:bag'));
    } else {
      location.assign(root + 'cart');
    }
  }

  let cartBusy = false;
  let cartRevision = 0;

  // Keep both checkout buttons and any wallet on the same confirmed total.
  function pauseCheckout(form) {
    if (!form) return;
    const buttons = all('button[name=checkout]:enabled', form);
    const labels = buttons.map(btn => btn.textContent);
    form.inert = true;
    for (const btn of buttons) {
      btn.disabled = true;
      btn.textContent = 'Updating bag…';
    }
    return () => {
      if (!form.isConnected) return;
      form.inert = false;
      buttons.forEach((btn, i) => {
        btn.disabled = false;
        btn.textContent = labels[i];
      });
    };
  }

  async function showBag(html, addedKey) {
    if (!drawer || !drawer.showModal) { goToBag(); return; }
    const revision = ++cartRevision;
    drawerContent.after(fullBag);
    drawerContent.replaceChildren();
    drawerContent.removeAttribute('aria-busy');
    fullBag.hidden = false;
    if (addedKey && compact.matches && html) {
      const bag = one('[data-bag]',new DOMParser().parseFromString(html,'text/html'));
      if (bag && confirmAdd(bag,addedKey)) return;
    }
    drawer.classList.remove('bag-added');
    one('#DrawerHeading',drawer).textContent='Your bag';
    fullBag.textContent='View full bag';
    openDialog(drawer);
    if (!html) {
      drawerContent.setAttribute('aria-busy','true');
      one('[data-drawer-status]',drawer).textContent='Loading your bag.';
      try {
        const response=await fetch(root+'cart?section_id=bag',{cache:'no-store'});
        if (response.ok) html=await response.text();
      } catch { /* Fall through to the full Shopify bag. */ }
    }
    if (revision!==cartRevision) return;
    drawerContent.removeAttribute('aria-busy');
    if (drawer.open) updateBag(html);
  }
  if (drawer) {
    updateCount(one('.utilities [data-count]')?.textContent.trim() || 0);
    document.addEventListener('click',event=>{
      if (!event.target.closest('[data-open-bag]') || event.button!==0 ||
          event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (!cartBusy) showBag();
    },true);
  }
  async function cartRequest(action, payload, errorEl, button, undo) {
    if (cartBusy) return;
    cartBusy = true;
    cartRevision++;
    errorEl.hidden = true;
    const disabled = button.disabled;
    button.setAttribute('aria-busy', 'true');
    if ('disabled' in button) button.disabled = true;
    const resume = pauseCheckout(undo ? one('#CartForm',button.closest('[data-bag]')) : button.closest('#CartForm'));
    const label = one('[data-add-label]', button);
    if (label) label.textContent = 'Adding…';
    const retry = 'We couldn’t update your bag. Check your bag before you try again.';
    try {
      const removed = action === 'change' && payload.quantity === 0 ? removalInfo(button) : null;
      const result = await fetch(root + 'cart/' + action + '.js', {
        method: 'POST',
        headers: {'Content-Type':'application/json', Accept:'application/json'},
        body: JSON.stringify({...payload, sections:['bag'], sections_url: root+'cart'})
      });
      const data = await result.json();
      if (!result.ok || data.status >= 400) {
        errorEl.textContent = typeof data.description === 'string' ? data.description : retry;
        errorEl.hidden = false;
        return;
      }
      const key = data.items?.[0]?.key ?? data.key;
      if (action === 'add' && !undo) { await showBag(data.sections?.bag, key); return; }
      updateBag(data.sections?.bag,button,{removed,restore:undo && {key,index:undo.index}});
    } catch {
      errorEl.textContent = retry;
      errorEl.hidden = false;
    } finally {
      resume?.();
      if (label?.textContent === 'Adding…') label.textContent = 'Add to Bag';
      button.removeAttribute('aria-busy');
      if ('disabled' in button) button.disabled = disabled;
      cartBusy = false;
    }
  }
  document.addEventListener('click', e => {
    const change = e.target.closest('[data-change]');
    if (!change) return;
    e.preventDefault();
    cartRequest('change', {id: change.dataset.key, quantity: Number(change.dataset.change)}, one('[data-bag-error]'), change);
  });

  document.addEventListener('change', event => {
    const control=event.target.closest('[data-quantity]');
    if (!control) return;
    const previous=control.dataset.current;
    cartRequest('change',{id:control.dataset.key,quantity:Number(control.value)},one('[data-bag-error]'),control)
      .then(()=>{ if(control.isConnected) control.value=previous; });
  });

  function setupOrder(product, panels) {
    const order = one('.purchase',product);
    const totalLabel = one('[data-case-nav] [data-total]');
    const bar = one('[data-case-nav]');
    const intro = one('.order-intro',product);
    const index = one('.builder-index',product);
    const buy = bar && one('.case-nav-buy',bar);
    const nextChoice = one('[data-next-choice]',order);
    const dots = index ? all('[data-step-link]',index) : [];
    const sections = [...panels,order];
    let currentStep = -1, unlocked = 0;
    function goTo(i) {
      const target=sections[i];
      const summary=i===panels.length;
      const picker=one('[data-model-picker]',target);
      const control=picker?.offsetWidth ? picker : summary ? one('.btn:not([hidden])',target) :
        one('input:checked',target) || one('label:not([hidden]) input:enabled',target);
      control?.focus({preventScroll:true});
      target.scrollIntoView({block:summary?'end':mobile.matches?'start':'center',behavior:reducedMotion.matches?'instant':'smooth'});
    }
    dots.forEach((dot,i)=>dot.onclick=()=>goTo(i));
    nextChoice.onclick=()=>goTo(unlocked);
    if (buy) buy.onclick=event=>{
      if (unlocked===panels.length || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      goTo(unlocked);
    };
    return {
      update(total, next) {
        if (totalLabel && totalLabel.textContent !== total) totalLabel.textContent = total;
        unlocked=next;
        panels.forEach((panel,i)=>panel.disabled=i>next);
        dots.forEach((dot,i)=>dot.disabled=i>next);
        nextChoice.hidden=next===panels.length;
        nextChoice.textContent=['Choose your iPhone','Pick your color','Choose a card or skip','Choose packs or skip'][next] || '';
      },
      scroll() {
        if (!index) return;
        if (mobile.matches) {
          if (!index.inert) index.inert=true;
          return;
        }
        const introBox=intro.getBoundingClientRect();
        const end=order.getBoundingClientRect().bottom;
        const hideIndex=introBox.bottom>innerHeight*.6 || end<100;
        if (index.inert!==hideIndex) index.inert=hideIndex;
        const line = (innerHeight+(bar?.offsetHeight || 0))/2;
        let closest=Infinity,next=0;
        sections.forEach((section,i)=>{
          const rect=section.getBoundingClientRect();
          const distance=Math.max(0,rect.top-line,line-rect.bottom);
          if(distance<closest){next=i;closest=distance;}
        });
        next=Math.min(next,unlocked);
        if(currentStep!==next) {
          currentStep=next;
          dots.forEach((dot,i)=>i===next?dot.setAttribute('aria-current','step'):dot.removeAttribute('aria-current'));
        }
      }
    };
  }

  // One purchasable bundle, never a sum across options that share a case.
  // Only tracked variants that stop selling at zero expose a quantity.
  function updateStock(el, options, market, complete) {
    el.hidden = Boolean(market);
    if (el.hidden) return;
    const available = options.find(v=>!v.option.disabled);
    // A family of bundles has no single stock count.
    const count = complete ? Number(available?.option.dataset.stock) : NaN;
    let state = 'available', message = 'Available to order';
    if (!available) {
      state = 'sold';
      message = options.length ? 'Sold out' : 'Unavailable';
    } else if (Number.isInteger(count) && count > 0) {
      if (count <= 10) {
        state = count <= 5 ? 'low' : 'limited';
        message = 'Only ' + count + ' left. Order soon!';
      } else {
        state = 'ready';
        message = 'In stock, ready to ship!';
      }
    }
    if (el.dataset.state !== state) el.dataset.state = state;
    if (el.firstElementChild.textContent !== message) el.firstElementChild.textContent = message;
  }

  function setupBuilder(builder) {
    const form = one('#CaseForm', builder);
    const select = form.elements.id;
    const steps = one('.steps', form);
    const choices = all('option[data-model]',select);
    // A design number identifies one card. Zero is an explicit opt-out, '' is unanswered.
    const readVariant = option => ({option, ...option.dataset, cost:Number(option.dataset.cost)});
    const variants = choices.map(readVariant);
    const variantCount = Number(select.dataset.variantCount);
    const packError = one('[data-pack-error]',steps);
    let pageFailed = false;
    const currency = steps.dataset.currency;
    // Shopify already prices each variant in the shopper's currency. Keep
    // compact labels and totals consistent with the server-rendered prices.
    const symbol = {HKD:'HK$', USD:'US$', CAD:'CA$'}[currency];
    const prefix = symbol || currency + ' ';
    const shortPrefix = currency === 'HKD' ? '$' : prefix;
    const dollars = (cents, fixed = false) => (cents / 100)
      .toFixed(fixed || cents % 100 ? 2 : 0).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    const money = (value, code = false) => code && symbol
      ? '$' + dollars(value) + ' ' + currency : shortPrefix + dollars(value);
    const totalPrice = value => prefix + dollars(value,true);
    const panels = all('[data-panel]', steps);
    const stock = one('[data-stock-status]', steps);
    const submit = one('[name=add]', form);
    const inlineAdd = one('[data-inline-add]', form);
    const wallet = one('[data-product-wallet]',form);
    const phoneProperty = one('[data-phone-property]',form);
    const switchLink = one('[data-market]', form);
    const country = window.Shopify?.country || document.body.dataset.country;
    // Shopify renders the switch link only for unavailable products outside our markets.
    const market = !switchLink.hidden;
    const gallery = one('.gallery');
    const picture = one('[data-case]', gallery);
    const carousel = carousels.get(gallery);
    const product = builder.closest('.product');
    const caseArt = picture.parentElement;
    const insert = one('[data-insert]',gallery);
    const booster = one('.bundle-pack',gallery);
    const packImages = all('img',booster);
    const cardProperty = one('[data-card-property]',form);
    const designs = all('[name=cards]',steps);
    const models = all('input[name=model]', steps);
    const picker = one('[data-model-picker]',steps);
    const devices = new Map(JSON.parse(one('[data-phones]', form).textContent).map(d => [d.name,d]));
    const series = all('[data-series]', form);
    const colourList = one('.colour-list', form);
    const legacy = JSON.parse(one('[data-old-ids]', form).textContent);
    const seriesOf = value => value.split(' ')[1];
    const order = setupOrder(product,panels);
    const minimum = Math.min(...variants.map(v=>v.cost));
    const variablePrice = variants.some(v => v.cost !== minimum);
    let current, device, finish;

    for (const radio of models) {
      radio.disabled = !devices.has(radio.value);
      if (!radio.disabled) picker?.add(new Option(radio.value, radio.value));
    }
    for (const btn of series) {
      const members = models.filter(r => !r.disabled && seriesOf(r.value) === btn.dataset.series);
      btn.hidden = !members.length;
      btn.onclick = () => {
        if (!members.length || btn.getAttribute('aria-pressed') === 'true') return;
        // Filtering a generation never chooses a case for the customer.
        clearChoices();
        showDevice(members[0].value);
        render(true);
      };
    }
    const visibleSeries = series.filter(btn => !btn.hidden);
    const seriesPicker = one('.series-picker',steps);
    const modelList = one('.model-list',steps);
    let seriesSlot = -1, modelMotion;

    // Only the model, transparent shell and bundle determine the SKU.
    // A phone finish belongs to one device, and travels with that cart line.
    function clearChoices(keepModel = false) {
      for (const input of all('input:checked',steps)) {
        if (!keepModel || input.name !== 'model') input.checked=false;
      }
    }

    function showDevice(value) {
      const next = devices.get(value);
      if (!next || device === next) return;
      device = next;
      const active = seriesOf(value);
      const slot = visibleSeries.findIndex(btn => btn.dataset.series === active);
      if (slot !== seriesSlot) {
        series.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.series === active)));
        seriesPicker.style.setProperty('--series-slot',String(slot));
        models.forEach(r => {
          r.parentElement.hidden = r.disabled || seriesOf(r.value) !== active;
        });
        modelMotion?.cancel();
        if (seriesSlot >= 0 && !compact.matches) {
          const offset = slot > seriesSlot ? '18px' : '-18px';
          modelMotion = animateIn(modelList, {opacity:.6, transform:'translateX(' + offset + ')'});
        }
        seriesSlot = slot;
      }
      colourList.replaceChildren(...device.colors.map(c => {
        const label = document.createElement('label');
        label.className = 'colour-choice';
        label.title = c.name;
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'colour';
        radio.value = c.name;
        radio.setAttribute('aria-label', c.name);
        const dot = document.createElement('span');
        dot.className = 'swatch';
        dot.style.backgroundColor = c.hex;
        label.append(radio, dot);
        return label;
      }));
    }

    function changeFinish(finish, interactive) {
      if (picture.getAttribute('src') === finish.file) return;
      one('.prior-finish',gallery)?.remove();
      const fade = interactive && !reducedMotion.matches && picture.naturalWidth;
      const prior = fade ? caseArt.cloneNode(true) : null;
      if (prior) {
        prior.classList.replace('case-art','prior-finish');
        prior.setAttribute('aria-hidden','true');
        one('img',prior).removeAttribute('data-case');
        one('[data-insert]',prior).removeAttribute('data-insert');
        caseArt.after(prior);
      }
      picture.src = finish.file;
      if (prior) {
        picture.decode().then(() => {
          if (!prior.isConnected) return;
          if (reducedMotion.matches) { prior.remove(); return; }
          const animation = prior.animate([{opacity:1},{opacity:0}],motion);
          animation.onfinish = animation.oncancel = () => prior.remove();
        }).catch(() => prior.remove());
      }
    }

    // Don't hit WebKit's history update limit when scrubbing through swatches.
    let lastWrite = -Infinity, pendingWrite;
    function syncSelection(url) {
      clearTimeout(pendingWrite);
      if (url.href === location.href) return;
      const wait = 125 - (performance.now() - lastWrite);
      if (wait > 0) {
        pendingWrite = setTimeout(() => syncSelection(url), Math.ceil(wait));
        return;
      }
      lastWrite = performance.now();
      history.replaceState(history.state, '', url);
    }
    function render(writeUrl) {
      const {model, colour, cards, packs} = form.elements;
      if (picker) picker.value = model.value;
      const c = cards.value, p = packs.value;
      const design = designs.find(input => input.checked && input.dataset.name);
      const missing = [model.value,colour.value,c,p].findIndex(value=>!value);
      const complete = missing === -1;
      // Example artwork can be visible before a choice. It is never an order.
      finish = device.colors.find(f => f.name === colour.value);
      const preview = finish || device.colors[0];
      changeFinish(preview,writeUrl);
      carousel.photos?.select(device.name,preview);
      caseArt.classList.toggle('max-size', device.name.endsWith(' Max'));
      const artwork = (design || designs.find(input=>input.dataset.name))?.closest('label').querySelector('img');
      if (artwork && insert.getAttribute('src') !== artwork.getAttribute('src')) insert.src=artwork.getAttribute('src');
      insert.hidden = c==='0';
      booster.hidden = !Number(p);
      packImages.forEach((img,i)=>img.hidden=i>=Number(p));
      picture.alt = 'Transparent case on ' + device.name + ' in ' + preview.name +
        (design ? ' with ' + design.dataset.name + ' design ' + c : c==='0' ? ', empty window' : ', sample card shown') +
        (Number(p) ? ' and ' + p + ' Scarlet ex ' + (p==='1' ? 'pack' : 'packs') : '');
      const group = variants.filter(v => v.model === device.name);
      const find = (design,pack) => group.find(v => v.design===design && v.pack===pack);
      const matches = model.value ? group.filter(v=>(!c || c===v.design) && (!p || p===v.pack)) : variants;
      current = complete && finish ? find(c,p) : null;
      const available = current && !current.option.disabled && !market;
      const price = Math.min(...matches.map(v=>v.cost));
      const priced = Number.isFinite(price);
      if (stock) updateStock(stock,matches,market,complete);
      submit.disabled = !available || submit.hasAttribute('aria-busy');
      submit.hidden = Boolean(current && market);
      switchLink.hidden = !submit.hidden;
      one('[data-add-label]',form).textContent = !complete || available ? 'Add to Bag' : current ? 'Sold out' : 'Unavailable';
      const variantId = current?.option.value || '';
      const notifyWallet = select.value!==variantId || phoneProperty.value!==(finish?.name || '');
      select.disabled = !available;
      select.value = variantId;
      phoneProperty.disabled = !available;
      phoneProperty.value = finish?.name || '';
      cardProperty.disabled = !available || !design;
      cardProperty.value = design?.dataset.name || '';
      if (wallet) {
        wallet.hidden = !available || document.body.dataset.viewport==='mobile';
        if (notifyWallet && !wallet.hidden) select.dispatchEvent(new Event('change',{bubbles:true}));
      }
      // A valid case can be added from the summary even in a preview without a wallet.
      if (inlineAdd) inlineAdd.hidden = !available;
      one('.configuration',form).hidden = !complete;
      one('[data-review-model]',form).textContent=model.value;
      one('[data-review-finish]',form).textContent=finish?.name || '';
      one('[data-review-swatch]',form).style.backgroundColor=finish?.hex || '';
      one('[data-review-cards]',form).textContent=design ? design.dataset.name+' · Design '+c : 'No card';
      one('[data-review-packs]',form).textContent=Number(p) ? p+' × Scarlet ex booster '+(p==='1'?'pack':'packs') : 'No pack';
      one('.order-price',form).textContent=priced ? totalPrice(price) : 'Unavailable';
      const displayPrice = priced ? prefix + dollars(price) : 'Unavailable';
      const navPrice = mobile.matches && priced ? money(price) : displayPrice;
      order.update(variablePrice && !complete && price===minimum?'From '+money(price):navPrice,
        complete ? panels.length : missing);
      one('[data-error]',form).hidden = true;
      one('[data-from]',builder).hidden = !variablePrice || complete || price !== minimum;
      all('[data-price]', builder).forEach(el => {
        const text = priced ? money(price, !mobile.matches || !el.hasAttribute('data-short')) : '';
        if (text === el.textContent) return;
        el.textContent = text;
        if (mobile.matches && writeUrl && el.hasAttribute('data-short')) {
          animateIn(el, {opacity:.36,transform:'translateY(9px)'});
        }
      });
      one('[data-selection]',form).textContent = complete ?
        [model.value,colour.value,current?.bundle || 'Unavailable'].join(' · ') : one('[data-next-choice]',form).textContent;

      // Compare to the same combination without this add-on, using Shopify's actual prices.
      let missingOption = false;
      for (const input of all('.addon-options input',steps)) {
        const isPack = input.name === 'packs';
        const quote = value => isPack ? find(c||'0',value) : find(value,p||'0');
        const base = quote('0'), variant = quote(input.value);
        const label = one('[data-surcharge]',input.closest('label'));
        if (!variant || !base) missingOption = true;
        const pending = variants.length < variantCount && !pageFailed;
        input.disabled = isPack && !variant;
        label.textContent = !variant || !base ? (pending ? 'Loading…' : 'Unavailable') : variant.option.disabled && !market ? 'Sold out' :
          input.value === '0' ? 'No extra cost' : '+' + money(variant.cost - base.cost);
      }
      packError.hidden = !pageFailed || !missingOption;
      if (current && market) {
        const target = new URL(switchLink.href);
        target.searchParams.set('variant', select.value);
        target.searchParams.set('phone_colour', finish.name);
        switchLink.href = target;
      }
      if (writeUrl) {
        const url = new URL(document.baseURI);
        if (current) {
          url.searchParams.set('variant', select.value);
          url.searchParams.set('phone_colour', finish.name);
        } else {
          url.searchParams.delete('variant');
          url.searchParams.delete('phone_colour');
        }
        if (document.body.dataset.viewport === 'mobile') {
          one('base').href = url.href;
          document.dispatchEvent(new Event('pristine:selection'));
        } else {
          syncSelection(url);
        }
      }
    }
    function hydrate() {
      const params = new URL(document.baseURI).searchParams;
      const id = params.get('variant');
      const active = variants.find(v => v.option.value===id);
      const old = active ? null : legacy[id];
      clearChoices();
      const previewModel = active?.model || old || steps.dataset.previewModel;
      showDevice(devices.has(previewModel) ? previewModel : models.find(r=>!r.disabled)?.value);
      const saved = params.get('phone_colour');
      if ((active || old) && device.colors.some(f=>f.name===saved)) {
        form.elements.model.value=device.name;
        form.elements.colour.value=saved;
        // Quantity links predate paid extras. Never add paid options from an old URL.
        if (active) {
          form.elements.cards.value=active.design;
          form.elements.packs.value=active.pack;
        }
      }
      render(Boolean(old || saved));
    }
    steps.onchange = event => {
      // Keep one canonical fit for the variant, saved links and both layouts.
      if (event.target===picker) form.elements.model.value=picker.value;
      if (event.target===picker || event.target.name==='model') {
        clearChoices(true);
        showDevice(event.target.value);
      }
      render(true);
      if (['cards','packs'].includes(event.target.name)) carousel.show(0);
    };
    form.onsubmit = e => {
      if (wallet && !wallet.hidden && wallet.contains(e.submitter)) return;
      e.preventDefault();
      if (current && finish && !cartBusy && !submit.disabled && !current.option.disabled && !market) {
        const line = {id:Number(current.option.value), quantity:1, properties:{'iPhone colour':finish.name}};
        if (!cardProperty.disabled) line.properties.Card = cardProperty.value;
        // A shopper may have changed their model while the cart was responding.
        if (inlineAdd) {
          inlineAdd.disabled = true;
          inlineAdd.textContent = 'Adding…';
        }
        cartRequest('add', {items:[line]}, one('[data-error]',form), submit)
          .finally(()=>{
            submit.disabled = select.disabled;
            if (inlineAdd) {
              inlineAdd.disabled = false;
              inlineAdd.textContent = 'Add to Bag';
            }
          });
      }
    };
    // Liquid renders at most 250 variants initially. Fetch only the overflow
    // pages, without blocking the first paint or resetting the shopper's choices.
    async function loadMoreBundles() {
      pageFailed = false;
      packError.hidden = true;
      try {
        const ids = new Set(variants.map(v=>v.option.value));
        const perPage = 50; // Matches the paginate size in case-variants.liquid.
        const url = new URL(select.dataset.productUrl,document.baseURI);
        url.searchParams.set('section_id','case-variants');
        if (country) url.searchParams.set('country',country);
        for (let page = Math.floor(ids.size/perPage)+1; page<=Math.ceil(variantCount/perPage); page++) {
          url.searchParams.set('page',String(page));
          const response = await fetch(url);
          if (!response.ok) throw new Error();
          const doc = new DOMParser().parseFromString(await response.text(),'text/html');
          const list = one('[data-variant-page="'+page+'"]',doc);
          if (!list || (list.dataset.currency && list.dataset.currency !== currency)) throw new Error();
          for (const option of all('option[data-model]',list)) {
            if (ids.has(option.value)) continue;
            ids.add(option.value);
            select.append(option);
            variants.push(readVariant(option));
          }
        }
        if (ids.size < variantCount) throw new Error();
      } catch {
        pageFailed = true;
      }
      render(false);
    }
    one('[data-retry-packs]',steps).onclick = loadMoreBundles;
    hydrate();
    if (variants.length < variantCount) loadMoreBundles();
    steps.hidden = false;
    select.hidden = true;
    // Allow footer links and keyboard focus to clear the bar, including a wrapped stock error.
    const pricePanel = one('.order-summary', form);
    const actions = one('.order-actions', form);
    if ('ResizeObserver' in window) {
      const dock = new ResizeObserver(() => {
        const height = actions.offsetHeight;
        if (height) document.documentElement.style.setProperty('--dock-height', height+'px');
        else document.documentElement.style.removeProperty('--dock-height');
      });
      dock.observe(actions, {box:'border-box'});
    }
    const stops = [one('.phone-info', builder), ...panels, pricePanel];
    const scene = setupMobileScene(gallery);
    onFrame(product, () => {
      const phone = mobile.matches;
      const height = phone ? gallery.offsetHeight : 0;
      const anchors = phone ? stops.map(node => node.getBoundingClientRect().top) : [];
      order.scroll();
      scene(height, anchors);
    });
    mobile.addEventListener('change', () => render(false));
  }

  // Hong Kong has a fixed UTC+8 offset. Match local dispatch even on overseas devices.
  // General holidays gazetted by the HKSAR Government for 2026 and 2027.
  const holidays = new Set([
    '2026-01-01','2026-02-17','2026-02-18','2026-02-19','2026-04-03','2026-04-04',
    '2026-04-06','2026-04-07','2026-05-01','2026-05-25','2026-06-19','2026-07-01',
    '2026-09-26','2026-10-01','2026-10-19','2026-12-25','2026-12-26',
    '2027-01-01','2027-02-06','2027-02-08','2027-02-09','2027-03-26','2027-03-27',
    '2027-03-29','2027-04-05','2027-05-01','2027-05-13','2027-06-09','2027-07-01',
    '2027-09-16','2027-10-01','2027-10-08','2027-12-25','2027-12-27'
  ]);
  function dispatchEstimate(now) {
    const day = new Date(now + 8 * 3600000);
    const working = () => day.getUTCDay() % 6 !== 0 && !holidays.has(day.toISOString().slice(0,10));
    const advance = () => day.setUTCDate(day.getUTCDate()+1);
    if (day.getUTCHours() >= 16) advance();
    while (!working()) advance();
    // Shopify's hosted checkout provides the destination-specific arrival dates.
    // Show only the merchant's dispatch date here, within the published calendar.
    if (day.getUTCFullYear() < 2026 || day.getUTCFullYear() > 2027) return null;
    const date = day.toLocaleDateString('en-GB', {weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
    return 'Estimated dispatch ' + date;
  }
  let deliveryTimer;
  function refreshDelivery() {
    clearTimeout(deliveryTimer);
    const estimates = all('[data-dispatch]');
    if (!estimates.length) return;
    const now = Date.now();
    const dispatch = dispatchEstimate(now);
    estimates.forEach(el => {
      // Beyond the holiday calendar, restore this destination's server-rendered message.
      el.dataset.dispatch ||= el.textContent;
      el.textContent = dispatch || el.dataset.dispatch;
    });
    const cutoff = new Date(now);
    cutoff.setUTCHours(8,0,0,0);
    if (+cutoff <= now) cutoff.setUTCDate(cutoff.getUTCDate()+1);
    deliveryTimer = setTimeout(refreshDelivery, cutoff - now + 100);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshDelivery(); });

  function setupFAQ(section) {
    const search = one('.faq-search', section);
    const input = one('input', search), clear = one('button', search);
    const status = one('[role=status]', section);
    const words = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').split(/[^a-z0-9]+/).filter(Boolean);
    const items = all('details', section).map(el => [el, words(el.textContent + ' ' + el.dataset.keywords)]);
    function filter() {
      const query = words(input.value);
      let count = 0;
      for (const [el, tokens] of items) {
        // Keep partial text matching, but don't match "3 packs" to "30 days".
        el.hidden = !query.every(word => /^\d+$/.test(word)
          ? tokens.includes(word) : tokens.some(token => token.includes(word)));
        if (!el.hidden) count++;
      }
      clear.hidden = !input.value;
      status.textContent = !query.length ? '' : count ? count + (count === 1 ? ' result' : ' results') : 'No matches. Try “shipping” or “returns”.';
      status.classList.toggle('visually-hidden', count > 0);
    }
    input.addEventListener('input', filter);
    clear.addEventListener('click', () => { input.value = ''; filter(); input.focus(); });
    search.hidden = false;
    filter();
  }

  // Accept identifiers from the merchant's public TrustBox. Never insert pasted
  // HTML or load merchant-supplied scripts. The hosted checkout is independent.
  let trustpilot;
  function setupTrustBox(scope) {
    const box = one('[data-trustbox]',scope);
    if (!box) return;
    const template = document.createElement('template');
    template.innerHTML = box.dataset.trustbox;
    const widget = one('.trustpilot-widget',template.content);
    const profile = widget && one('a[href]',widget)?.getAttribute('href');
    const id = /^[a-f0-9]{24}$/i;
    if (!/^https:\/\/(?:[a-z0-9-]+\.)?trustpilot\.com\/review\/[a-z0-9.-]+\/?$/i.test(profile) ||
        !id.test(widget?.dataset.businessunitId) || !id.test(widget?.dataset.templateId)) {
      box.hidden = !box.querySelector('p');
      return;
    }
    const link = document.createElement('a');
    link.href = profile;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Read our reviews on Trustpilot';
    box.replaceChildren(link);
    box.hidden = false;
    box.removeAttribute('data-trustbox');
    const height = Math.min(500,Math.max(20,parseInt(widget.dataset.styleHeight,10) || 24));
    box.style.minHeight = height + 'px';
    const load = () => {
      if (!window.Trustpilot && !trustpilot) {
        trustpilot = new Promise(resolve => {
          const script = document.createElement('script');
          script.src = 'https://widget.trustpilot.com/bootstrap/v5/tp.widget.bootstrap.min.js';
          script.async = true;
          script.onload = () => resolve(window.Trustpilot);
          script.onerror = () => resolve(null);
          document.head.appendChild(script);
        });
      }
      Promise.resolve(window.Trustpilot || trustpilot).then(api => {
        if (!api?.loadFromElement || !box.isConnected) return;
        for (const name of ['templateId','businessunitId','token','locale','theme']) {
          if (widget.dataset[name]) box.dataset[name] = widget.dataset[name];
        }
        box.dataset.styleWidth = '100%';
        box.dataset.styleHeight = height + 'px';
        box.classList.add('trustpilot-widget');
        api.loadFromElement(box);
      });
    };
    if (!('IntersectionObserver' in window)) return load();
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      observer.disconnect();
      load();
    },{rootMargin:'300px'});
    observer.observe(box);
  }

  function setupReviewControls(section) {
    const reviews = all('[data-stars]', section);
    const score = reviews.reduce((sum, el) => sum + Number(el.dataset.stars), 0) / (reviews.length || 1);
    all('.rating-link').forEach(el => {
      el.style.setProperty('--rating', (score * 20) + '%');
      one('[data-average]',el).textContent = '0 reviews';
    });
    if (reviews.length) {
      all('[data-average]').forEach(el => el.textContent = score.toFixed(1) + '/5 from ' + reviews.length + (reviews.length === 1 ? ' review' : ' reviews'));
    }
    all('[data-filter], [data-order-by]', section).forEach(button => {
      button.onclick = () => {
        const dialog = button.closest('dialog');
        all('[aria-pressed]', dialog).forEach(item => item.setAttribute('aria-pressed', String(item === button)));
        const filtering = button.hasAttribute('data-filter');
        const select = one(filtering ? '[data-rating]' : '[data-sort]', section);
        const value = filtering ? button.dataset.filter : button.dataset.orderBy;
        const opener = one('[data-open="' + dialog.id + '"]', section);
        opener.classList.toggle('changed', value !== '' && value !== 'index');
        opener.title = button.textContent;
        if (select) {
          select.value = value;
          select.dispatchEvent(new Event('change'));
        } else {
          const filter = one('[data-filter][aria-pressed=true]', section).dataset.filter;
          one('[data-empty-reviews]', section).textContent = filter ? 'No ' + filter + '-star reviews yet.' : 'Have a Pristine Phone Case? Tell other collectors about the fit and the card you chose.';
        }
        dialog.close();
      };
    });
  }

  function setupReviews(list) {
    const rating = one('[data-rating]');
    const sort = one('[data-sort]');
    const reviews = all('article', list);
    sort.onchange = rating.onchange = () => {
      const by = sort.value;
      reviews.sort((a,b) => by === 'index' ? a.dataset.order - b.dataset.order :
        (by === 'high' ? -1 : 1) * (a.dataset.stars - b.dataset.stars));
      reviews.forEach(el => {
        el.hidden = Boolean(rating.value && el.dataset.stars !== rating.value);
        list.appendChild(el);
      });
      one('[data-no-reviews]').hidden = reviews.some(el => !el.hidden);
    };
  }

  function revealHash() {
    if (location.hash === '#shipping' && one('#shipping')) {
      one('#shipping').open = true;
      one('#shipping').scrollIntoView({block:'center'});
    }
    if (location.hash === '#ReviewForm' || (location.hash !== '#ContactForm' && one('#Review [data-response]'))) openDialog(one('#Review'));
  }
  function setupCaseNav(bar) {
    const header = one('.site-head');
    const links = all('[data-section]',bar);
    const row = one('.case-nav-links',bar);
    row.classList.add('tracked');
    let active = links[0], targets;
    function underline() {
      const x = active.offsetLeft, width = active.offsetWidth;
      row.style.setProperty('--link-line', 'translateX(' + x + 'px) scaleX(' + width + ')');
    }
    const measure = () => {
      // Anchor the outgoing controls at the same edge as the gallery, even
      // when the announcement wraps or Safari changes the safe area.
      if (compact.matches) header.style.setProperty('--head-height', header.offsetHeight+'px');
      targets = links.filter(a => a.offsetWidth).map(a => [a, one(a.hash)]).filter(([, section]) => section);
      underline();
    };
    measure();
    const update = () => {
      const bottom = bar.offsetHeight;
      // A small return threshold keeps a resting finger from flipping the two rows.
      const slack = compact.matches && !bar.inert ? 6 : 1;
      const hide = header.getBoundingClientRect().bottom > bottom + slack;
      if (hide !== bar.inert) bar.inert = hide;
      const covered = compact.matches && !hide;
      if (header.inert !== covered) header.inert = covered;
      if (hide) return;
      let current = links[0];
      for (const [link,section] of targets) {
        if (section.getBoundingClientRect().top <= bottom + innerHeight * .23) current = link;
      }
      if (current !== active) {
        active.removeAttribute('aria-current');
        current.setAttribute('aria-current','location');
        active = current;
        underline();
      }
    };
    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(() => { measure(); update(); });
      observer.observe(bar);
      observer.observe(header);
      observer.observe(row);
    } else window.addEventListener('resize', measure);
    onFrame(bar,update);
  }

  function setupCommunity(section) {
    const rail=one('.lookbook',section);
    const back=one('[data-back]',section);
    const next=one('[data-forward]',section);
    function update(){
      back.disabled=rail.scrollLeft<=1;
      next.disabled=rail.scrollLeft+rail.clientWidth>=rail.scrollWidth-1;
    }
    function move(direction) {
      const offset=rail.children[1].offsetLeft-rail.children[0].offsetLeft;
      rail.scrollBy({left:direction*offset,behavior:reducedMotion.matches?'instant':'smooth'});
    }
    back.onclick=()=>move(-1);
    next.onclick=()=>move(1);
    rail.addEventListener('scroll',update,{passive:true});
    if ('ResizeObserver' in window) new ResizeObserver(update).observe(rail);
    update();
  }

  // Keep pointer effects local to the hovered control. Never follow a scroll.
  const precisePointer = matchMedia('(hover:hover) and (pointer:fine)');
  function setupFeedback(scope) {
    all('.hero-action .btn, .how .btn, .steps .option, .how li', scope).forEach(el => {
      const magnet = el.matches('.btn');
      let frame = 0, x, y;
      function clear() {
        cancelAnimationFrame(frame);
        frame = 0;
        el.style.removeProperty('--pointer-x');
        el.style.removeProperty('--pointer-y');
      }
      el.addEventListener('pointermove', event => {
        if (!precisePointer.matches || reducedMotion.matches || event.pointerType === 'touch') return;
        x = event.clientX;
        y = event.clientY;
        if (frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          const rect = el.getBoundingClientRect();
          let dx = x - rect.left, dy = y - rect.top;
          if (magnet) {
            dx = (dx / rect.width - .5) * 9;
            dy = (dy / rect.height - .5) * 6;
          }
          el.style.setProperty('--pointer-x', dx.toFixed(1) + 'px');
          el.style.setProperty('--pointer-y', dy.toFixed(1) + 'px');
        });
      });
      el.addEventListener('pointerleave',clear);
      el.addEventListener('pointercancel',clear);
    });
  }

  // Only count up product facts. Keep the real text accessible throughout.
  function setupCounters(scope) {
    const facts = all('.specs strong',scope);
    if (!facts.length || !window.IntersectionObserver || reducedMotion.matches) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const fact = entry.target;
        observer.unobserve(fact);
        const end = Number(fact.textContent);
        if (!Number.isInteger(end) || end <= 0 || reducedMotion.matches) continue;
        const display = document.createElement('span');
        display.setAttribute('aria-hidden','true');
        fact.append(display);
        const start = performance.now();
        function tick(now) {
          const progress = clamp01((now - start) / 580);
          if (progress === 1 || reducedMotion.matches || !fact.isConnected) {
            display.remove();
            return;
          }
          const value = String(Math.round(end * (1 - (1-progress)**3)));
          if (display.textContent !== value) display.textContent = value;
          requestAnimationFrame(tick);
        }
        tick(start);
      }
    }, {threshold:.5});
    facts.forEach(el => observer.observe(el));
    facts[0].closest('.shopify-section')?.addEventListener('shopify:section:unload',() => observer.disconnect(),{once:true});
  }

  function setupExpandingCards(scope) {
    const dialog = one('#Zoom');
    if (!dialog) return;
    all('.bundle [data-piece]', scope).forEach(tile => {
      tile.onclick = () => {
        if (dialog.open) return;
        const source = one('img', tile);
        const photo = one('img', dialog);
        const close = one('[data-close]', dialog);
        const sheet = one('[data-piece-template]', tile.closest('.bundle')).content.firstElementChild.cloneNode(true);
        const surface = one('.piece-surface', sheet);
        const copy = one('.piece-copy', sheet);
        one('h2', copy).textContent = source.alt;
        one('p', copy).textContent = tile.dataset.piece;
        photo.loading = 'eager';
        photo.src = source.currentSrc || source.src;
        photo.alt = source.alt;
        sheet.prepend(close, photo);
        dialog.append(sheet);
        dialog.setAttribute('aria-labelledby', 'piece-title');
        dialog.setAttribute('aria-describedby', 'piece-description');
        dialog.classList.add('piece-zoom');
        tile.focus({preventScroll: true});
        dialog.showModal();
        tile.classList.add('piece-active');

        // Scale the surface and the contained artwork separately so the card never stretches.
        function move(from, to, image = false) {
          const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
          const dx = a.left - b.left + (a.width - b.width) / 2;
          const dy = a.top - b.top + (a.height - b.height) / 2;
          const fit = r => Math.min(r.width / (source.naturalWidth || 1), r.height / (source.naturalHeight || 1));
          const scale = image ? fit(a) / fit(b) : [a.width / b.width, a.height / b.height];
          return 'translate(' + dx + 'px,' + dy + 'px) scale(' + scale + ')';
        }
        function animate(direction) {
          if (reducedMotion.matches || !sheet.animate) return [];
          const timing = {...motion, direction, fill: 'both'};
          const panel = move(tile, sheet), art = move(source, photo, true);
          return [
            surface.animate([{transform: panel}, {transform: 'none'}], timing),
            photo.animate([{transform: art}, {transform: 'none'}], timing),
            copy.animate([{opacity: 0, transform: 'translateY(10px)'}, {opacity: 0, transform: 'translateY(10px)', offset: .32}, {opacity: 1, transform: 'none'}], timing),
            close.animate([{opacity: 0}, {opacity: 1}], timing)
          ];
        }
        let moves = animate('normal'), closing = false;
        function finish() {
          if (!sheet.isConnected) return;
          dialog.close();
          // The native close event can arrive after the next tile has opened.
          cleanup();
        }
        function collapse(event) {
          if (event.type === 'click' && event.target.closest('a')) return finish();
          if (event.type === 'click' && event.target !== dialog && !close.contains(event.target)) return;
          event.preventDefault();
          event.stopImmediatePropagation();
          // Escape before the first paint has no visible distance to reverse.
          if (closing || !moves[0]?.currentTime || reducedMotion.matches || document.hidden) return finish();
          closing = true;
          if (moves[0].playState === 'running') {
            moves.forEach(animation => animation.reverse());
          } else {
            // Re-measure after a phone rotation or a change in browser chrome.
            moves.forEach(animation => animation.cancel());
            moves = animate('reverse');
          }
          moves[0].finished.then(finish, finish);
        }
        function cleanup() {
          if (dialog.open || !sheet.isConnected) return;
          dialog.removeEventListener('close', cleanup);
          dialog.removeEventListener('click', collapse, true);
          dialog.removeEventListener('cancel', collapse);
          moves.forEach(animation => animation.cancel());
          tile.classList.remove('piece-active');
          dialog.classList.remove('piece-zoom');
          dialog.removeAttribute('aria-labelledby');
          dialog.removeAttribute('aria-describedby');
          dialog.replaceChildren(close, photo);
        }
        dialog.addEventListener('click', collapse, true);
        dialog.addEventListener('cancel', collapse);
        dialog.addEventListener('close', cleanup);
      };
    });
  }

  // This is a display preference only. Cart mutations always use Shopify's line keys.
  let bagOrder = [];
  function setupBagOrder(bag, restore) {
    if (!bag || one('.bag-order', bag)) return;
    const rows = all('.bag-row', bag);
    const key = row => one('[data-quantity]', row).dataset.key;
    const save = () => {
      bagOrder = rows.map(key);
      try { sessionStorage.setItem('pristine:bag-order', JSON.stringify(bagOrder)); } catch {}
    };
    if (!rows.length) { save(); return; }
    if (rows.length < 2) return;
    try {
      const previous = JSON.parse(sessionStorage.getItem('pristine:bag-order'));
      if (Array.isArray(previous)) bagOrder = previous;
    } catch {} // Storage may be unavailable in a local file preview.
    const bar = document.createElement('div');
    bar.className = 'bag-order';
    bar.innerHTML = '<span>Drag to reorder</span><button class="bag-sort" type="button">Sort by price <span aria-hidden="true">↕</span></button><span class="visually-hidden" role="status"></span>';
    rows[0].before(bar);
    const sort = one('.bag-sort', bar);
    const status = one('[role=status]', bar);
    const price = row => Number(one('[data-unit-price]', row).textContent.replace(/[^\d.]/g, ''));
    rows.sort((a,b) => bagOrder.indexOf(key(a)) - bagOrder.indexOf(key(b)));
    const restored = restore ? rows.findIndex(row => key(row) === restore.key) : -1;
    if (restored >= 0) rows.splice(restore.index, 0, ...rows.splice(restored, 1));
    bar.after(...rows);
    if (restore || bagOrder.length) save();

    const flips = new WeakMap();
    const tops = () => rows.map(row => [row, row.getBoundingClientRect().top]);
    function settle(before, held) {
      before.forEach(([row]) => flips.get(row)?.cancel());
      if (reducedMotion.matches) return;
      const changes = before.map(([row, y]) => [row, y - row.getBoundingClientRect().top]);
      for (const [row, dy] of changes) {
        if (row === held || !dy || !row.animate) continue;
        flips.set(row, row.animate([{transform:'translateY(' + dy + 'px)'}, {transform:'none'}],
          {duration:240, easing:'cubic-bezier(.2,.7,.25,1)'}));
      }
    }
    function move(row, to, held = false) {
      const from = rows.indexOf(row);
      if (from === to || !rows[to]) return;
      const before = tops();
      // Move siblings around the handle so it retains focus and pointer capture.
      if (from < to) row.before(...rows.slice(from+1, to+1));
      else row.after(...rows.slice(to, from));
      rows.splice(from, 1);
      rows.splice(to, 0, row);
      settle(before, held && row);
    }
    function placed(row) {
      save();
      one('span', sort).textContent = '↕';
      status.textContent = 'Item moved to position ' + (rows.indexOf(row)+1) + ' of ' + rows.length + '.';
    }
    sort.disabled = rows.every(row => price(row) === price(rows[0]));
    sort.onclick = () => {
      const before = tops();
      const asc = rows.some((row, i) => i && price(rows[i-1]) > price(row));
      rows.sort((a,b) => asc ? price(a) - price(b) : price(b) - price(a));
      bar.after(...rows);
      settle(before);
      save();
      one('span', sort).textContent = asc ? '↑' : '↓';
      status.textContent = asc ? 'Sorted by price, low to high.' : 'Sorted by price, high to low.';
    };

    const pane = bar.closest('.drawer-items');
    const scroller = pane || document.scrollingElement;
    let drag, frame;
    function track() {
      frame = 0;
      const {row, y, top, start, scroll} = drag;
      if (!row.isConnected) { finish(true); return; }
      const bounds = pane ? pane.getBoundingClientRect() : {top:0, bottom:innerHeight};
      const speed = Math.max(0, y-bounds.bottom+48) - Math.max(0, bounds.top+48-y);
      const last = rows[rows.length-1];
      const end = last.offsetTop + last.offsetHeight;
      if (speed && (speed < 0 ? rows[0].getBoundingClientRect().top < bounds.top : last.getBoundingClientRect().bottom > bounds.bottom)) {
        const old = scroller.scrollTop;
        scroller.scrollBy({top:Math.sign(speed)*Math.min(12, Math.ceil(Math.abs(speed)/4)), behavior:'instant'});
        if (old !== scroller.scrollTop) frame = requestAnimationFrame(track);
      }
      const height = row.offsetHeight;
      const target = Math.min(end-height, Math.max(rows[0].offsetTop, top+y-start+scroller.scrollTop-scroll));
      let i = rows.indexOf(row);
      const middle = r => r.offsetTop + r.offsetHeight/2;
      if (target > row.offsetTop) {
        while (rows[i+1] && target+height > middle(rows[i+1])) i++;
      } else {
        while (rows[i-1] && target < middle(rows[i-1])) i--;
      }
      move(row, i, true);
      row.style.transform = 'translateY(' + (target - row.offsetTop) + 'px)';
    }
    function finish(cancel) {
      if (!drag) return;
      const {row, index, grip, id} = drag;
      drag = null;
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', escape, true);
      frame = 0;
      if (grip.hasPointerCapture(id)) grip.releasePointerCapture(id);
      const before = tops();
      row.classList.remove('bag-dragging');
      row.style.removeProperty('transform');
      if (cancel && rows[index] !== row) move(row, index);
      settle(before);
      if (!cancel && rows[index] !== row) placed(row);
    }
    function escape(event) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      finish(true);
    }
    for (const row of rows) {
      const grip = document.createElement('button');
      grip.type = 'button';
      grip.className = 'bag-grip';
      grip.title = 'Drag or use the up and down arrow keys to reorder';
      grip.setAttribute('aria-label', 'Reorder ' + (one('.line-summary', row) || one('.line-link', row)).textContent.trim() + '. ' + grip.title);
      grip.setAttribute('aria-keyshortcuts','ArrowUp ArrowDown');
      row.prepend(grip);
      grip.onkeydown = e => {
        if (drag || !['ArrowUp','ArrowDown'].includes(e.key)) return;
        e.preventDefault();
        const i = rows.indexOf(row) + (e.key === 'ArrowUp' ? -1 : 1);
        if (!rows[i]) return;
        move(row, i);
        placed(row);
        const reveal = () => {
          if (document.activeElement === grip) grip.scrollIntoView({block:'nearest',behavior:'instant'});
        };
        const flip = flips.get(row);
        if (flip?.playState === 'running') flip.finished.then(reveal, () => {});
        else reveal();
      };
      grip.onpointerdown = e => {
        if (drag || e.button !== 0 || !e.isPrimary) return;
        grip.setPointerCapture(e.pointerId);
        drag = {row, grip, id:e.pointerId, index:rows.indexOf(row), top:row.offsetTop,
          start:e.clientY, y:e.clientY, scroll:scroller.scrollTop};
        document.addEventListener('keydown', escape, true);
      };
      grip.onpointermove = e => {
        if (drag?.id !== e.pointerId) return;
        drag.y = e.clientY;
        if (!row.classList.contains('bag-dragging') && Math.abs(drag.y - drag.start) > 4) {
          flips.get(row)?.cancel();
          row.classList.add('bag-dragging');
        }
        if (!frame && row.classList.contains('bag-dragging')) frame = requestAnimationFrame(track);
      };
      grip.onpointerup = e => {
        if (drag?.id !== e.pointerId) return;
        if (frame) { cancelAnimationFrame(frame); track(); }
        finish(false);
      };
      grip.onlostpointercapture = grip.onpointercancel = e => { if (drag?.id === e.pointerId) finish(true); };
    }
  }

  function init(scope) {
    setupCounters(scope);
    setupExpandingCards(scope);
    all('[data-bag]',scope).forEach(bag=>setupBagOrder(bag));
    refreshDelivery();
    setupTrustBox(scope);
    all('.faq',scope).forEach(setupFAQ);
    all('[data-case-nav]',scope).forEach(setupCaseNav);
    all('[data-community]',scope).forEach(setupCommunity);
    all('[data-carousel]', scope).forEach(setupCarousel);
    all('[data-builder]', scope).forEach(setupBuilder);
    setupFeedback(scope);
    all('.review-list', scope).forEach(setupReviews);
    all('.reviews', scope).forEach(setupReviewControls);
    all('.lookbook', scope).forEach(rail => {
      if (!mobile.matches) return;
      const photo = rail.children[rail.closest('.spotlight') ? 2 : 1];
      rail.scrollLeft = photo.offsetLeft - rail.getBoundingClientRect().left - (rail.clientWidth - photo.clientWidth)/2;
    });
  }
  init(document);
  revealHash();
  window.addEventListener('hashchange', revealHash);
  // Preserve scroll, focus and options when the browser restores a cached page.
  window.addEventListener('pageshow', async event => {
    if (event.persisted) refreshDelivery();
    if (!event.persisted || cartBusy || document.body.dataset.viewport==='mobile') return;
    const bag = one('#Main [data-bag]');
    if (drawer?.open) { showBag(); return; }
    const revision = ++cartRevision;
    const resume = pauseCheckout(bag && one('#CartForm', bag));
    try {
      const response = await fetch(root + (bag ? 'cart?section_id=bag' : 'cart.js'), {cache:'no-store'});
      if (!response.ok) throw new Error();
      const data = bag ? await response.text() : await response.json();
      if (revision !== cartRevision) return;
      if (bag) updateBag(data);
      else updateCount(data.item_count);
    } catch {
      if (bag && revision === cartRevision) location.reload();
    } finally {
      if (revision === cartRevision) resume?.();
    }
  });
  document.addEventListener('shopify:section:load', e => init(e.target));
  if (document.body.dataset.viewport==='mobile') window.frameElement?.dispatchEvent(new Event('pristine:ready'));
})();
