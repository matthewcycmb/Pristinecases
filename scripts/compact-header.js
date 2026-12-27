// Only bundled into the standalone compact preview. The real builder owns every choice.
(() => {
  const form = document.getElementById('CaseForm');
  if (!form) return;
  const gallery = form.querySelector('.gallery');
  const art = gallery.querySelector('.case-art');
  const header = document.createElement('header');
  header.className = 'compact-case';
  header.innerHTML = `
    <button type="button" aria-expanded="false" aria-controls="CasePhotos" aria-describedby="CaseDetails" aria-label="Show product photos">
      <span class="compact-thumb" aria-hidden="true"></span>
      <span class="compact-details" id="CaseDetails">
        <strong>Pristine Phone Case</strong>
        <span class="compact-model"></span>
        <span class="compact-finish"></span>
        <span class="compact-price"></span>
      </span>
      <svg viewBox="0 0 16 16" aria-hidden="true" width="16" height="16">
        <path d="m3 6 5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </button>`;
  const toggle = header.querySelector('button');
  const bag = document.querySelector('.utilities [data-open-bag]');
  header.append(bag.cloneNode(true));
  document.getElementById('Main').before(header);
  gallery.id = 'CasePhotos';
  gallery.hidden = true;
  let resume = 0;
  toggle.addEventListener('click', () => {
    if (gallery.hidden) resume = window.scrollY;
    else if (gallery.getBoundingClientRect().bottom <= header.offsetHeight) resume = window.scrollY-gallery.offsetHeight;
    gallery.hidden = !gallery.hidden;
    toggle.setAttribute('aria-expanded', String(!gallery.hidden));
    toggle.setAttribute('aria-label', gallery.hidden ? 'Show product photos' : 'Hide product photos');
    window.scrollTo({top:gallery.hidden ? resume : 0,behavior:'instant'});
  });

  const thumbnail = art.cloneNode(true);
  thumbnail.querySelector('[data-case]').removeAttribute('data-case');
  thumbnail.querySelector('[data-insert]').removeAttribute('data-insert');
  header.querySelector('.compact-thumb').append(thumbnail);
  const price = form.querySelector('.intro-value');
  function update() {
    const {model,colour,cards,packs} = form.elements;
    const item = [];
    if (colour.value) item.push(colour.value);
    if (+cards.value) item.push('Design '+cards.value);
    if (+packs.value) item.push(packs.value+(packs.value==='1'?' pack':' packs'));
    header.querySelector('.compact-model').textContent = model.value ? 'Fits '+model.value : 'For iPhone';
    header.querySelector('.compact-finish').textContent = item.join(' · ') || 'Clear display case';
    const prefix = price.querySelector('[data-from]').hidden ? '' : 'From ';
    const total = price.querySelector('[data-price]').textContent;
    header.querySelector('.compact-price').textContent = total ? prefix+total : 'Unavailable';
    thumbnail.className = art.className;
    Array.from(art.children).forEach((img,i) => {
      const target = thumbnail.children[i];
      if (target.src !== img.src) target.src = img.src;
      target.hidden = img.hidden;
    });
  }
  // This status changes on every render, including model resets and restored selections.
  new MutationObserver(update).observe(form.querySelector('[data-selection]'), {childList:true});
  new ResizeObserver(() => {
    document.documentElement.style.setProperty('--bar-height',header.offsetHeight+'px');
  }).observe(header);
  update();
})();
