"""Run with Python Playwright and PRISTINE_URL set to the Shopify theme preview.
Each run uses a clean, anonymous browser context. No order or email is sent.
"""
import os
import re
import json
from pathlib import Path
import sys
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright, expect

SITE = os.environ['PRISTINE_URL'].rstrip('/')
assert urlparse(SITE).hostname.endswith('.shopifypreview.com')
CASE = '/products/pristine-pokemon-iphone-case'
CATALOG = json.loads((Path(__file__).resolve().parents[1]/'data/iphones.json').read_text())
expect.set_options(timeout=10000)


def forms(page, form_id):
    """Test validation and the handoff, cancelling valid submits before delivery."""
    form = page.locator(form_id)
    page.evaluate('delete window.testPayload')
    assert form.evaluate("el=>new URL(el.action).pathname === '/contact' && el.method === 'post'")
    assert not form.evaluate("el=>el.checkValidity()")
    page.evaluate("""id => window.addEventListener('submit', event => {
      if (event.target.id !== id) return;
      event.preventDefault(); event.stopImmediatePropagation();
      window.testPayload = Object.fromEntries(new FormData(event.target));
    }, true)""", form_id[1:])
    form.locator('[type=submit]').click()
    assert not page.evaluate('window.testPayload')
    if form_id == '#ReviewForm':
        form.locator('[name="contact[name]"]').fill('Form test')
        form.locator('select').select_option('4')
    else:
        expect(form.locator('[name="contact[name]"]')).to_have_count(0)
    form.locator('[name="contact[body]"]').fill('Private form validation')
    form.locator('[type=email]').fill('invalid')
    assert not form.evaluate('el=>el.checkValidity()')
    form.locator('[type=email]').fill('qa@example.com')
    assert form.evaluate('el=>el.checkValidity()')
    form.locator('[type=submit]').click()
    data = page.evaluate('window.testPayload')
    assert data['form_type'] == 'contact' and data['contact[body]'] == 'Private form validation'
    assert data['contact[email]'] == 'qa@example.com'
    if form_id == '#ReviewForm':
        assert data['contact[rating]'] == '4' and 'iPhone' in data['contact[product]']
    print(form_id, 'required inputs, validation and intercepted payload passed')


def carousel(page, selector, size):
    container = page.locator(selector)
    slides = container.locator('[data-slide]')
    assert slides.count() == size
    container.locator('[data-prev]').click()
    expect(slides.last).to_be_visible()
    container.locator('[data-next]').click()
    expect(slides.first).to_be_visible()
    for i in range(size):
        container.locator(f'[data-index="{i}"]').click()
        expect(slides.nth(i)).to_be_visible()
        img = slides.nth(i).locator('img').first
        img.scroll_into_view_if_needed()
        img.evaluate('img=>img.decode()')
        assert img.evaluate('n=>n.naturalWidth>0')
    container.locator('[data-next]').click()
    expect(slides.first).to_be_visible()
    print(selector, size, 'slides, dots, arrows and images passed')


def check_catalog(page):
    response = page.request.get(SITE + CASE + '.js')
    assert response.ok
    data = response.json()
    variants = data['variants']
    assert len(variants) == len({v['sku'] for v in variants})
    # Shopify's product JSON stops at 250. Verify the overflow page separately.
    if len(variants) == 250:
        response = page.request.get(SITE + CASE + '?section_id=case-variants&page=6&country=HK')
        assert response.ok
        overflow = page.evaluate("""html => Array.from(
          new DOMParser().parseFromString(html,'text/html').querySelectorAll('[data-variant-page="6"] option'),
          o => ({id:Number(o.value),options:[o.dataset.model,'Transparent',o.dataset.bundle],
                 price:Number(o.dataset.cost),available:!o.disabled}))""", response.text())
        assert len(overflow)==6
        variants.extend(overflow)
    assert len(variants) == len({v['id'] for v in variants}) == 256
    assert len(data['images']) == 9
    assert data['options'][1]['values'] == ['Transparent']
    expect(page.locator('#CaseForm option[data-model]')).to_have_count(256)
    assert set(page.locator('[name=model]').evaluate_all('rs=>rs.map(r=>r.value)')) == {m[0] for m in CATALOG['models']}
    devices = page.evaluate("""async ()=> {
      const form=document.querySelector('#CaseForm'), results=[];
      const pick=(key,val)=>[...form.querySelectorAll('input[name="'+key+'"]')].find(n=>n.value===val).click();
      const initial = Object.fromEntries(['model','colour','cards','packs'].map(k=>[k,form.elements[k].value]));
      // The browser URL can trail rapid input by a fraction of a second.
      async function updatedUrl(){
        const deadline = performance.now()+3000;
        while(performance.now()<deadline){
          const last = new URL(location.href);
          if(last.searchParams.get('variant')===form.elements.id.value &&
             last.searchParams.get('phone_colour')===form.elements.colour.value) return last;
          await new Promise(resolve=>setTimeout(resolve,20));
        }
        throw Error('Selection URL did not settle for '+form.elements.id.value+' '+form.elements.colour.value);
      }
      try{
        for(const series of form.querySelectorAll('[data-series]')){
          series.click();
          for(const model of form.querySelectorAll('.model-list label:not([hidden]) input')){
            model.click();
            const device={model:model.value, label:model.parentElement.innerText.trim(),
              fit:form.querySelector('.configuration h3').innerText.trim(),finishes:[]};
            for(const colour of form.querySelectorAll('input[name=colour]')){
              colour.click();
              const finish={name:colour.value, src:document.querySelector('[data-case]').getAttribute('src').split('?')[0].split('/').pop(),bundles:[]};
              for(let c=0;c<=3;c++)for(let p=0;p<=3;p++){
                pick('cards',String(c));pick('packs',String(p));
                const last = await updatedUrl();
                finish.bundles.push([form.elements.id.value,document.querySelector('.intro-value [data-price]').textContent,
                  form.elements.add.disabled,last.searchParams.get('variant'),last.searchParams.get('phone_colour')]);
              }
              device.finishes.push(finish);
            }
            results.push(device);
          }
        }
      }finally{
        for(const [key,value] of Object.entries(initial))pick(key,value);
        await updatedUrl();
      }
      return results;
    }""")
    assert len(devices)==16
    count=0
    for model,_,key,_ in CATALOG['models']:
        device = next(d for d in devices if d['model']==model)
        assert device['label']==model and device['fit']=='Fits '+model
        assert [f['name'] for f in device['finishes']]==list(CATALOG['palettes'][key])
        for finish in device['finishes']:
            colour = finish['name']
            photo = re.sub('[^a-z0-9]+','-',(model+' '+colour).lower()) + '.svg'
            assert finish['src']==photo,(model,colour,finish['src'])
            for i, row in enumerate(finish['bundles']):
                cards,packs=divmod(i,4)
                parts=[f'Card design {cards}'] if cards else []
                if packs:
                    parts.append('Scarlet ex pack' if packs==1 else f'{packs} Scarlet ex packs')
                expected=299+50*(bool(cards)+packs)
                bundle=' + '.join(parts) or 'Case only'
                variant=next(v for v in variants if v['options']==[model,'Transparent',bundle])
                assert variant['available'] and variant['price']==expected*100
                vid=str(variant['id'])
                assert row==[vid,f'${expected} HKD',False,vid,colour],(model,colour,cards,packs,row,vid)
                count+=1
    assert count==1136
    print(count,'valid selections across 256 Shopify variants and 71 previews passed')


def suite(browser, width, height):
    mobile = width <= 760
    page = browser.new_page(viewport={'width':width,'height':height},is_mobile=mobile,
                            has_touch=mobile,reduced_motion='reduce')
    page.set_default_timeout(13000)
    errors = []
    page.on('pageerror', lambda e:errors.append(str(e)))
    page.on('response', lambda r:errors.append((r.status,r.url.split('?')[0]))
            if r.status>=400 and '/cdn/shop/t/' in r.url else None)
    page.on('response', lambda r: print('Storefront response',r.status, urlparse(r.url).path) if r.status>=400 and ('/cart' in r.url or r.request.resource_type=='document') else None)
    def click(selector):
        page.locator(selector).click()
    def go(path):
        page.goto(SITE+path+'?country=HK&pb=0',wait_until='domcontentloaded')
        assert page.evaluate('Shopify.country') == 'HK'
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert 'Liquid error' not in page.locator('body').inner_text()
    def count(n):
        expect(page.locator('[data-bag]')).to_have_attribute('data-bag',str(n))
    def cart():
        data = page.request.get(SITE+'/cart.js').json()
        assert data['currency'] == 'HKD'
        return data
    def scroll_panel(field):
        panel=page.locator('.'+field+'-panel')
        panel.evaluate("el=>el.scrollIntoView({block:'start',behavior:'instant'})")
        page.wait_for_timeout(180)
        assert page.locator('.gallery').evaluate("el=>getComputedStyle(el,'::after').content==='none'")
        assert abs(panel.bounding_box()['y'] - page.locator('.gallery').evaluate('e=>e.getBoundingClientRect().bottom')) < 4
    def select(field, value):
        if mobile:
            scroll_panel(field)
            if field == 'model':
                page.locator('[data-model-picker]').select_option(value)
                return
        else:
            page.locator('.'+field+'-panel').evaluate("el=>el.scrollIntoView({block:'center',behavior:'instant'})")
        click(f'input[name="{field}"][value="{value}"]')
    print('Running',width,height)
    go('/')
    if mobile:
        click('[data-open=Menu]')
        expect(page.locator('#Menu')).to_be_visible()
        click('#Menu [data-close]')
        click('[data-open=Menu]')
        click('#Menu a[href="#how"]')
        expect(page.locator('#Menu')).not_to_be_visible()
    else:
        click('.desktop a[href="#how"]')
    assert page.url.endswith('#how')
    if mobile:
        click('[data-open=Menu]')
        click('#Menu .mobile-links a[href="/"]')
    else:
        click('.navigation nav a[href="/"]')
    page.wait_for_url(re.compile(r'/$'))
    expect(page.locator('.hero')).to_be_visible()
    if not mobile:
        click('.bulletin [data-next]')
        expect(page.locator('.bulletin a:visible')).to_contain_text('16 iPhone models')
        click('.bulletin [data-prev]')
        expect(page.locator('.bulletin a:visible')).to_have_text('Free shipping in Hong Kong · Ships same business day')
    expect(page.locator('.hero img')).to_have_count(1)
    expect(page.locator('.media-block button,.media-block h3,.media-block a')).to_have_count(0)
    expect(page.locator('#highlights-heading')).to_have_text('Showoff your best card.')
    expect(page.locator('.hero .starting-price')).to_have_text('From $299 HKD')
    expect(page.locator('#bundle-heading')).to_have_text('Make it yours.')
    expect(page.locator('#community-heading')).to_have_text('Your Collection, Showcased.')
    expect(page.locator('.watch,#Video,.title-block :is(a,p)')).to_have_count(0)
    print('Home, headings, announcement buttons and menu passed')
    forms(page,'#ContactForm')
    click('.navigation a[href="/cart"]')
    count(0)
    go('/')
    click('[data-open=Search]')
    click('#Search [data-close]')
    click('[data-open=Search]')
    page.locator('#Search input[type=search]').fill('Pokémon')
    click('#Search [type=submit],#Search .search-form button')
    page.wait_for_url('**/search?**')
    expect(page.locator('.result').first).to_contain_text('Premium Pokémon')
    click('.result')
    page.wait_for_url('**/products/**')
    expect(page.locator('#CaseForm')).to_be_visible()
    print('Search, result and product link passed')
    go('/')
    click('.hero-action:visible .btn')
    page.wait_for_url('**/products/**')
    expect(page.locator('.steps input:checked')).to_have_count(0)
    expect(page.locator('button[name=add]')).to_be_disabled()
    if mobile:
        expect(page.locator('[data-start],.zoom-indicator')).to_have_count(0)
        scroll_panel('model')
        expect(page.locator('.gallery .slide-nav')).to_be_hidden()
        page.locator('.config-controls > .phone-info').evaluate("el=>el.scrollIntoView({block:'start',behavior:'instant'})")
        expect(page.locator('.gallery .slide-nav')).to_be_visible()
    carousel(page,'.gallery',4)
    click('.packshot')
    expect(page.locator('#Zoom')).not_to_be_visible()
    expect(page.locator('.gallery [data-zoom]')).to_have_count(0)
    if mobile:
        box = page.locator('.gallery-stage').bounding_box()
        page.mouse.move(box['x']+box['width']*.8,box['y']+90)
        page.mouse.down()
        page.mouse.move(box['x']+box['width']*.2,box['y']+90,steps=6)
        page.mouse.up()
        expect(page.locator('.photo-in-hand')).to_be_visible()
        page.wait_for_timeout(400)
        click('.gallery [data-prev]')
    if mobile:
        for field,value,expected in [('model','iPhone 17 Pro Max',299),('colour','Cosmic Orange',299),('cards',2,349),('packs',0,349),('cards',0,299),('packs',1,349),('cards',3,399)]:
            select(field,value)
            expect(page.locator('.purchase [data-price]')).to_have_text(f'${expected}')
        page.locator('.order-summary').evaluate("el=>el.scrollIntoView({block:'start'})")
        assert page.evaluate("document.querySelector('.gallery').getBoundingClientRect().bottom<=document.querySelector('.case-nav').offsetHeight+1")
        expect(page.locator('.order-summary')).to_contain_text('HK$399')
        expect(page.locator('.order-actions button[name=add]')).to_be_in_viewport()
    else:
        expect(page.locator('.steps [data-panel]:visible')).to_have_count(4)
        expect(page.locator('.summary,[data-edit]')).to_have_count(0)
        expect(page.locator('[data-continue], [data-step], [data-back]')).to_have_count(0)
        for field,value,price in [('model','iPhone 17 Pro Max',299),('colour','Cosmic Orange',299),
                                 ('cards',2,349),('packs',0,349),('cards',0,299),('packs',1,349),('cards',3,399)]:
            select(field,value)
            expect(page.locator('.order-price')).to_have_text(f'HK${price}.00')
        expect(page.locator('[data-selection]')).to_contain_text('Cosmic Orange')
        for i in range(4):
            click(f'[data-step-link="{i}"]')
            expect(page.locator('[data-panel]').nth(i).locator('input:checked')).to_be_focused()
        expect(page.locator('.order-price')).to_contain_text('399')
    check_catalog(page)
    page.reload(wait_until='domcontentloaded')
    expect(page.locator('[data-selection]')).to_contain_text('iPhone 17 Pro Max · Cosmic Orange · Card design 3 + Scarlet ex pack')
    print('Continuous builder, upgrades, purchase and variant reload passed')
    if mobile:
        page.locator('.config-controls > .phone-info').evaluate("el=>el.scrollIntoView({block:'start', behavior:'instant'})")
        click('[data-open=Menu]')
        saved = page.url.split('#')[0]
        click('#Menu a[href$="#box"]')
        expect(page).to_have_url(saved + '#box')
        expect(page.locator('[name=add]')).to_be_enabled()
        for i in range(3):
            click(f'.box [data-index="{i}"]')
            expect(page.locator('.box [data-slide]').nth(i)).to_be_visible()
        for i in range(5):
            page.locator('.spotlight .lookbook button').nth(i).click()
            expect(page.locator('#Zoom')).to_be_visible()
            click('#Zoom [data-close]')
        click('[data-open=FilterReviews]')
        click('[data-filter="4"]')
        expect(page.locator('[data-empty-reviews]')).to_contain_text('4-star')
        click('[data-open=FilterReviews]')
        click('[data-filter=""]')
        for value in ('low','high','index'):
            click('[data-open=SortReviews]')
            click(f'[data-order-by="{value}"]')
            expect(page.locator(f'[data-order-by="{value}"]')).to_have_attribute('aria-pressed','true')
        for i in range(5):
            page.locator('.detail-roll button').nth(i).click()
            click('#Zoom [data-close]')
        print('Mobile zoom, gallery controls, model, colour, quantities, lookbook, box, filters and sort passed')
    else:
        expect(page.locator('.order-intro a[href="#box"], .case-nav a[href="#box"]')).to_have_count(0)
        page.locator('#box').scroll_into_view_if_needed()
        carousel(page,'.box-slides',3)
        carousel(page,'.spotlight [data-carousel]',2)
    for summary in page.locator('summary').all():
        summary.click()
        assert summary.evaluate('el=>el.parentNode.open')
        summary.click()
    click('.purchase .shipping')
    expect(page.locator('#shipping')).to_have_attribute('open','')
    click('[data-open=Review]:visible')
    forms(page,'#ReviewForm')
    click('#Review [data-close]')
    print('Details, shipping and review controls passed')
    click('button[name=add]')
    count(1)
    expect(page.locator('#BagDrawer .bag-row')).to_be_visible()
    click('.drawer-full')
    expect(page.locator('.page-cart .bag-row')).to_be_visible()
    row=cart()
    assert row['total_price']==39900 and row['items'][0]['sku']=='PC-17PM-CL-D3P1'
    assert row['items'][0]['properties']['iPhone colour']=='Cosmic Orange'
    page.locator('[data-quantity]').select_option('2')
    count(2)
    assert cart()['total_price']==79800
    page.locator('[data-quantity]').select_option('1')
    count(1)
    click('.bag .remove')
    count(0)
    assert cart()['item_count']==0
    go(CASE)
    select('model','iPhone 17')
    select('colour','Black')
    select('cards',1)
    select('packs',1)
    click('button[name=add]')
    count(1)
    click('.drawer-full')
    page.wait_for_url('**/cart')
    expect(page.locator('.bag-row')).to_contain_text('Black')
    page.locator('[data-quantity]').select_option('2')
    count(2)
    page.locator('[data-quantity]').select_option('1')
    count(1)
    print('Bag, variant, increment, decrement, remove, full cart and totals passed')
    click('.bag-buttons [name=checkout]')
    page.wait_for_load_state('domcontentloaded')
    assert 'preview' in page.title().lower() or 'checkout' in page.url.lower()
    print('Checkout response:',page.title())
    go('/cart')
    if page.locator('.remove').count():
        click('.remove')
        count(0)
    assert cart()['item_count']==0
    assert not errors, errors
    print('PASS',width,height)
    page.close()


if __name__ == '__main__':
    with sync_playwright() as driver:
        browser=driver.chromium.launch(channel='chrome')
        for width in map(int,sys.argv[1:] or [390,1440]):
            suite(browser,width,844 if width<760 else 920)
        browser.close()
