"""Check the self-contained preview with networking off or the current Shopify preview in a new anonymous cart."""
import os,sys,re
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
def check_home_sizes(page,q):
    sizes=page.locator('#size option').evaluate_all('opts=>opts.map(o=>o.value)')
    for size in sizes:
        page.locator('#size').select_option(size)
        layout=q('.hero').evaluate("""async hero=>{
          await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
          const box=s=>hero.querySelector(s).getBoundingClientRect();
          const img=box('.hero-phone'), btn=box('.btn'), price=box('.starting-price');
          return {size:[innerWidth,innerHeight].join(','),
                  fits:img.left>=-1 && img.right<=innerWidth+1 && price.bottom<=innerHeight+1,
                  spaced:img.top>box('.hero-copy').bottom && btn.top>img.bottom && price.top>btn.bottom,
                  centered:Math.abs(img.left+img.right-innerWidth)<1 && Math.abs(btn.left+btn.right-innerWidth)<1,
                  single:img.height>=innerHeight*.40 && Math.abs(img.height-2*img.width)<1 && btn.width<innerWidth*.4};
        }""")
        assert layout==dict(size=size,fits=True,spaced=True,centered=True,single=True),(size,layout)
    page.locator('#size').select_option('390,844')
    print('PASS homepage layout across',len(sizes),'phone sizes')

def suite(browser,offline,home=False):
    page=browser.new_page(viewport={'width':1280,'height':962},offline=offline and browser.browser_type.name=='chromium',reduced_motion='reduce')
    err=[]
    if offline:
        page.route(re.compile(r'^https?://'),lambda route:route.abort())
        page.on('request',lambda req:err.append('unwanted network request') if req.url.startswith('http') else None)
    page.on('pageerror',lambda e:err.append(str(e)))
    page.on('requestfailed',lambda r:err.append(f'failed {r.url[:45]}') if r.url.startswith('blob:') else None)
    page.set_default_timeout(8000)
    name=browser.browser_type.name+('-offline' if offline else '-live')
    filename='Pristine-Home-Mobile.html' if home else 'mobile-preview.html'
    start=(root/'release'/filename).as_uri() if offline else os.environ['PRISTINE_URL']+'/?view=mobile-preview&country=HK&pb=0'
    page.goto(start,wait_until='domcontentloaded')
    phone=page.frame_locator('#phone')
    q=phone.locator
    def snap(label):
        out=Path(os.environ.get('PRISTINE_SHOTS','test-results'))
        out.mkdir(exist_ok=True,parents=True)
        page.screenshot(path=str(out/f'{name}-{label}.png'))
    try:
        expect(q('#Main')).to_be_visible()
        assert q('body').evaluate('()=>[innerWidth,innerHeight]')==[390,844]
        expect(q('.hero img')).to_have_count(1)
        expect(q('.hero-phone')).to_have_attribute('alt','Clear Pristine phone case displaying a Jirachi ex card on iPhone 17 Pro')
        expect(q('#hero-heading')).to_have_text('Pristine Phone Case')
        expect(q('.hero-copy p')).to_have_text('Your favourite cards. On display.')
        expect(q('.hero-copy p')).to_have_css('color','rgb(29, 29, 31)')
        expect(q('.hero-copy p strong')).to_have_text('Your favourite cards.')
        expect(q('.hero-copy p strong')).to_have_css('font-weight','560')
        expect(q('.hero-copy p span')).to_have_text('On display.')
        expect(q('.hero-copy p span')).to_have_css('font-weight','560')
        expect(q('.hero-phone')).to_have_css('filter','none')
        expect(q('.hero-copy p span')).to_have_css('color','rgb(134, 134, 139)')
        expect(q('#bundle-heading')).to_have_text('Make it yours.')
        assert q('.bundle-items button').evaluate_all("""els=>els.length===3 && els.every((el,i)=>
          i===0 || el.getBoundingClientRect().top>els[i-1].getBoundingClientRect().bottom)""")
        q('.hero img').evaluate_all('imgs=>Promise.all(imgs.map(i=>i.decode()))')
        # WebKit can report an SVG's rendered dimensions rounded to whole pixels.
        assert q('.hero-phone').evaluate('img=>img.naturalWidth>0 && Math.abs(img.naturalHeight-2*img.naturalWidth)<=1')
        if home:
            check_home_sizes(page,q)
        snap('home')
        q('[data-open="Menu"]').click()
        expect(q('#Menu h2')).to_have_text('Pristine')
        snap('menu')
        q('#Menu [data-close]').click()
        page.locator('#scale').click()
        page.locator('#size').select_option('440,956')
        assert q('body').evaluate('()=>[innerWidth,innerHeight]')==[440,956]
        page.locator('#size').select_option('390,844')
        page.locator('#scale').click()
        expect(q('.bulletin')).to_be_visible()
        expect(q('.bulletin')).to_have_css('background-color','rgb(240, 240, 242)')
        q('.bulletin [data-next]').click()
        expect(q('.bulletin a:visible')).to_contain_text('16 iPhone models')
        q('.bulletin [data-prev]').click()
        expect(q('.hero .starting-price')).to_have_text('From $399 HKD')
        # Chrome reports fractional pixel rounding inside the scaled iframe.
        expect(q('.hero .starting-price')).to_be_in_viewport(ratio=.99999)
        expect(q('.community .lookbook button')).to_have_count(5)
        for control in ('.bundle-items button:nth-child(1)', '.bundle-items button:nth-child(2)',
                        '.bundle-items button:nth-child(3)', '.community .lookbook button', '.detail-roll button'):
            q(control).first.click()
            expect(q('#Zoom')).to_be_visible()
            expect(q('#Zoom img')).to_have_attribute('loading','eager')
            assert q('#Zoom img').evaluate('i=>i.src')==q(control+' img').first.evaluate('i=>i.src')
            q('#Zoom img').evaluate('i=>i.decode()')
            q('#Zoom [data-close]').click()
        expect(q('.community-link,#contact .kicker')).to_have_count(0)
        assert q('#contact h2+p').inner_text() == 'Questions about your case or order?\nSend us a message.'
        expect(q('#ContactForm label')).to_have_text(['Email', 'Message'])
        q('#reviews .review-actions [data-open="Review"]').click()
        expect(q('#ReviewForm')).to_be_visible()
        assert not q('#ReviewForm').evaluate('f=>f.checkValidity()')
        q('#Review [data-close]').click()
        q('.hero-action .btn').click()
        expect(q('.steps')).to_be_visible()
        expect(q('.phone-info .case-title')).to_be_visible()
        assert q('.case-title').inner_text()=='Buy Pristine Phone Case'
        expect(q('.intro-value')).to_have_text('From $399 HKD', use_inner_text=True)
        expect(q('.build-start,.zoom-indicator')).to_have_count(0)
        expect(q('.intro-meta,.intro-value a')).to_have_count(0)
        expect(q('.phone-info .rating-link')).to_have_text('0 reviews')
        expect(q('[data-model-picker]')).to_be_visible()
        expect(q('.steps input:checked')).to_have_count(0)
        expect(q('.steps fieldset:disabled')).to_have_count(3)
        expect(q('[name=add]')).to_be_disabled()
        q('[data-case]').evaluate('i=>i.decode()')
        expect(q('.gallery .slide-nav')).to_be_visible()
        opening_height = q('[data-case]').bounding_box()['height']
        q('.model-panel').evaluate('e=>e.scrollIntoView({block:"start",behavior:"instant"})')
        expect(q('.gallery .slide-nav')).to_be_hidden()
        assert q('[data-case]').bounding_box()['height'] < opening_height
        assert q('.gallery').evaluate("el=>getComputedStyle(el,'::after').content==='none'")
        expect(q('.empty-insert')).to_have_count(0)
        expect(q('[data-case]')).to_be_visible()
        expect(q('.colour-panel legend')).to_have_text('Color. Pick your color.')
        expect(q('.purchase [name=add]')).to_have_css('background-color','rgb(0, 0, 0)')
        expect(q('.icon-heart,[data-save-case],[data-saved-link],[data-save-status]')).to_have_count(0)
        expect(q('.summary,[data-edit]')).to_have_count(0)
        snap('model')
        dimensions = 'i=>[i.clientWidth,i.clientHeight,innerWidth,innerHeight]'
        initial = q('[data-case]').evaluate(dimensions)
        expect(q('.steps input:checked')).to_have_count(0)
        q('[data-model-picker]').select_option('iPhone 13')
        expect(q('[name=colour]:checked')).to_have_count(0)
        q('[data-case]').evaluate('i=>i.decode()')
        assert q('[data-case]').evaluate(dimensions)==initial
        q('.colour-panel').evaluate('e=>e.scrollIntoView({block:"start",behavior:"instant"})')
        q('[name=colour][value="(PRODUCT)RED"]').click()
        q('[data-case]').evaluate('i=>i.decode()')
        expect(q('[name=colour]:checked')).to_have_value('(PRODUCT)RED')
        snap('colour')
        q('.packshot').click()
        expect(q('#Zoom')).not_to_be_visible()
        expect(q('.gallery [data-zoom]')).to_have_count(0)
        q('.phone-info').evaluate('e=>e.scrollIntoView({block:"start",behavior:"instant"})')
        expect(q('.gallery .slide-nav')).to_be_visible()
        q('.gallery [data-index="1"]').click()
        expect(q('.photo-in-hand')).to_have_attribute('data-rendered','iPhone 13 · (PRODUCT)RED')
        q('.colour-panel').evaluate('e=>e.scrollIntoView({block:"start",behavior:"instant"})')
        expect(q('.gallery .slide-nav')).to_be_hidden()
        q('[name=colour][value="Pink"]').click()
        expect(q('.photo-in-hand')).to_have_attribute('data-rendered','iPhone 13 · Pink')
        q('[name=colour][value="(PRODUCT)RED"]').click()
        expect(q('.photo-in-hand')).to_have_attribute('data-rendered','iPhone 13 · (PRODUCT)RED')
        snap('in-hand')
        for key,n in [('cards',2),('packs',1)]:
            q('.'+key+'-panel').evaluate('e=>e.scrollIntoView({block:"start",behavior:"instant"})')
            q(f'[name={key}][value="{n}"]').click()
        expect(q('.purchase [data-price]')).to_have_text('$499')
        q('.order-summary').evaluate("e=>e.scrollIntoView({block:'start',behavior:'instant'})")
        expect(q('.order-summary h2')).to_have_text('Your new Pristine Phone Case. Everything look good?',use_inner_text=True)
        expect(q('.order-summary h3')).to_have_text('Fits iPhone 13')
        expect(q('.phone-note')).to_have_text('iPhone not included.')
        expect(q('.order-summary .spec-grid li:visible')).to_have_count(2)
        expect(q('.order-summary .fit-note')).to_be_hidden()
        expect(q('.order-summary [data-dispatch]')).to_be_visible()
        assert q('.configuration').bounding_box()['height']<165
        expect(q('.order-price')).to_have_text('HK$499.00')
        expect(q('[data-inline-add]')).to_be_visible()
        expect(q('[data-product-wallet]')).to_have_count(0)
        expect(q('[data-review-model]')).to_have_text('iPhone 13')
        expect(q('[data-review-finish]')).to_have_text('(PRODUCT)RED')
        expect(q('[data-review-cards]')).to_have_text('Jirachi ex · Design 2')
        expect(q('[data-review-packs]')).to_have_text('1 × Scarlet ex booster pack')
        expect(q('[data-add-label]')).to_have_text('Add to Bag')
        expect(q('.purchase [data-short]')).to_have_text('$499')
        expect(q('.bundle-pack')).to_have_css('opacity','1')
        expect(q('.case-art [data-insert]')).to_be_visible()
        expect(q('.bundle-pack img:visible')).to_have_count(1)
        expect(q('[data-case]')).to_be_visible()
        expect(q('.purchase [name=add]')).to_have_css('background-color','rgb(0, 0, 0)')
        expect(q('.icon-heart,[data-save-case],[data-saved-link],[data-save-status]')).to_have_count(0)
        # The preview scales its iframe, so check the actual device coordinates.
        assert q('.purchase [name=add]').evaluate('''el=>{
            const r=el.getBoundingClientRect();
            return r.top>=0 && r.bottom<=innerHeight && r.height>=55 &&
                   r.left>=15 && r.right<=innerWidth-15;
        }''')
        expect(q('.delivery-info strong')).to_have_text('Free Delivery')
        expect(q('.order-actions .shipping')).to_be_visible()
        expect(q('.order-actions .shipping')).to_have_text('Ships same business day (order by 4 pm HKT)')
        assert q('button[name=add]').evaluate('b => Math.abs(b.offsetWidth - document.querySelector(".order-summary").offsetWidth) < 2')
        snap('purchase')
        q('footer').evaluate("e=>e.scrollIntoView({block:'start',behavior:'instant'})")
        assert q('.gallery').evaluate('e=>e.getBoundingClientRect().bottom<=1')
        assert q('.order-actions').evaluate('e=>Math.abs(e.getBoundingClientRect().bottom-innerHeight)<1')
        snap('after')
        q('.packs-panel').evaluate("e=>e.scrollIntoView({block:'start',behavior:'instant'})")
        assert q('.gallery').evaluate('e=>Math.abs(e.getBoundingClientRect().top-document.querySelector(".case-nav").offsetHeight)<1')
        expect(q('.bundle-pack')).to_have_css('opacity','1')
        q('.order-summary').evaluate("e=>e.scrollIntoView({block:'start',behavior:'instant'})")
        q('.delivery-options summary').click()
        expect(q('.delivery-options p')).to_be_visible()
        q('.delivery-options summary').click()
        # Identical selections remain visible in the old iframe during the fetch.
        # Wait for the replacement document before submitting a real cart request.
        old_id = q('body').get_attribute('data-preview-id')
        page.locator('#reload').click()
        expect(q('body')).to_have_attribute('data-preview-id', str(int(old_id) + 1), timeout=15000)
        expect(q('[name=colour]:checked')).to_have_value('(PRODUCT)RED')
        expect(q('.purchase [data-price]')).to_have_text('$499')
        q('footer').evaluate("e=>e.scrollIntoView({block:'end',behavior:'instant'})")
        expect(q('button[name=add]')).to_be_in_viewport()
        if offline:
            q('button[name=add]').click()
        else:
            with page.expect_response('**/cart/add.js',timeout=20000) as response:
                q('button[name=add]').click()
            assert response.value.ok, ('cart/add', response.value.status)
        expect(q('#BagDrawer.bag-added #DrawerHeading')).to_have_text('Added to Bag')
        expect(q('#BagDrawer .drawer-full')).to_have_text('View Bag (1)')
        expect(q('#BagDrawer .line-summary')).to_have_text('iPhone 13 · Design 2 · Pack')
        expect(q('#BagDrawer [name=checkout]')).to_be_in_viewport()
        snap('drawer')
        q('.drawer-full').click()
        expect(q('.page-cart')).to_be_visible()
        expect(q('.line-summary')).to_have_text('iPhone 13 · Design 2 · Pack')
        expect(q('.bag .bag-wide').first).to_be_hidden()
        expect(q('.charges')).to_have_count(0)
        expect(q('.bag-terms a')).to_have_text('30-day returns')
        assert q('.line-link').inner_text()=='Pristine Phone Case'
        q('.cart-image img').first.evaluate('i=>i.decode()')
        expect(q('.bag-intro')).to_contain_text('HK$499.00')
        expect(q('.bag [name=checkout]')).to_have_count(2)
        expect(q('.bulletin')).to_be_visible()
        q('.line-details summary').click()
        expect(q('.line-details a')).to_be_visible()
        expect(q('.line-colour')).to_have_text('iPhone colour · (PRODUCT)RED')
        q('.line-details summary').click()
        q('[data-quantity]').select_option('2')
        expect(q('.bag-total')).to_contain_text('998')
        expect(q('.line-summary')).to_have_text('iPhone 13 · Design 2 · Pack')
        q('[data-quantity]').select_option('1')
        expect(q('.bag-total')).to_contain_text('499')
        q('.bag-intro').evaluate('e=>window.scrollTo({top:0,behavior:"instant"})')
        snap('bag')
        if offline:
            for selector in ('.bag-intro','.bag-buttons'):
                q(selector+' [name=checkout]').click()
                expect(q('.local-note')).to_contain_text('Checkout is available on Shopify')
        q('.cart-image').click()
        expect(q('.page-product [name=colour]:checked')).to_have_value('(PRODUCT)RED')
        page.locator('button[data-href="/cart"]').click()
        expect(q('.page-cart .remove')).to_be_visible()
        q('.remove').click()
        expect(q('[data-bag]')).to_have_attribute('data-bag','0')
        if offline:
            # Exercise two model lengths and single-card designs.
            for model,number,label in [
                ('iPhone 16','1','iPhone 16 · Design 1 · Pack'),
                ('iPhone 17 Pro Max','3','iPhone 17 Pro Max · Design 3 · Pack')
            ]:
                page.locator('button[data-href*="products"]').click()
                q('[data-model-picker]').select_option(model)
                q('[name=colour]').first.click()
                q(f'[name=cards][value="{number}"]').click()
                q('[name=packs][value="1"]').click()
                q('[data-inline-add]').click()
                expect(q('#BagDrawer .line-summary')).to_have_text(label)
                q('.drawer-full').click()
                expect(q('.page-cart')).to_be_visible()
                expect(q('.line-summary')).to_have_text(label)
                for dims in page.locator('#size option').evaluate_all('opts=>opts.map(o=>o.value)'):
                    page.locator('#size').select_option(dims)
                    assert q('.line-summary').evaluate("""el=>{
                        const lines=el.offsetHeight/parseFloat(getComputedStyle(el).lineHeight);
                        return Math.round(lines)===1 && el.scrollWidth<=el.clientWidth &&
                               document.documentElement.scrollWidth===innerWidth;
                    }"""),(dims,label)
                page.locator('#size').select_option('390,844')
                q('.remove').click()
                expect(q('[data-bag]')).to_have_attribute('data-bag','0')
        page.locator('button[data-href="/"]').click()
        expect(q('.hero')).to_be_visible()
        q('[data-open=Search]').click()
        q('#Search input[type=search]').fill('Pristine')
        q('#Search button[aria-label="Submit search"]').click()
        expect(q('.results .result')).to_be_visible()
        q('.result').click()
        expect(q('.page-product .steps')).to_be_visible()
        assert not err,err[:5]
        print('PASS',name,'1:1 dimensions, home, sizes, model, colours, synced slides, photo zoom, totals, reload, add, full bag, quantity, item link, remove, search')
    except:
        print('CHECK',name,page.title(),err[:4])
        snap('error')
        raise
    finally:
        page.close()
if __name__=='__main__':
    with sync_playwright() as pw:
        for name in sys.argv[2:] or ['chromium','webkit']:
            b=getattr(pw,name).launch(**({'channel':'chrome'} if name=='chromium' else {}))
            mode=sys.argv[1] if len(sys.argv)>1 else 'file'
            suite(b,mode in ('file','home'),home=mode=='home')
            b.close()
