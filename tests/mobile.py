"""Mobile builder position, motion and gesture regression checks on the theme preview or captured store."""
import os
import sys
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright, expect

from parity import HOST, captured_store

SITE = os.environ.get('PRISTINE_URL',HOST).rstrip('/')
assert SITE == HOST or urlparse(SITE).hostname.endswith('.shopifypreview.com')
URL = SITE + '/products/pristine-pokemon-iphone-case?country=HK&pb=0'


def builder(page):
    if SITE==HOST:
        page.route('**/*',captured_store)
    page.set_default_timeout(12000)
    page.goto(URL, wait_until='domcontentloaded')
    page.wait_for_function('document.querySelector(".steps")?.hidden === false')
    page.locator('[data-case]').evaluate("n=>n.decode()")
    expect(page.locator('.phone-info .case-title')).to_be_visible()
    expect(page.locator('[data-model-picker]')).to_be_visible()
    expect(page.locator('.bundle-pack')).to_be_hidden()
    page.evaluate("document.fonts.ready")
    page.wait_for_timeout(400)


def jump(page, selector):
    page.locator(selector).evaluate("el=>el.scrollIntoView({block:'start',behavior:'instant'})")


def geometry(browser, width, height):
    page = browser.new_page(viewport=dict(width=width,height=height), has_touch=True,
                            is_mobile=True, reduced_motion='reduce')
    builder(page)
    assert page.evaluate('document.documentElement.scrollWidth===innerWidth')
    opening_height = page.locator('[data-case]').bounding_box()['height']
    if width==390:
        assert opening_height >= 260, opening_height
    assert page.locator('[name=add]').evaluate('''button=>{
        const bar = button.closest('.order-actions'), css = getComputedStyle(bar);
        const available = bar.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
        return Math.abs(button.getBoundingClientRect().width - available) < 1;
    }''')
    overlap = []
    for name, end in [('model','.model-picker'), ('colour','.colour-list'),
                      ('cards','.cards-panel .addon-options'), ('packs','.packs-panel .addon-options')]:
        jump(page, '.'+name+'-panel')
        page.wait_for_timeout(120)
        expect(page.locator('.gallery .slide-nav')).to_be_hidden()
        photo = page.locator('[data-case]').bounding_box()
        frame = page.locator('.gallery-stage').bounding_box()
        assert 80 < photo['height'] < opening_height and frame['height']<=height*.27
        assert abs(photo['y']+photo['height']/2-frame['y']-frame['height']/2)<1
        if name != 'packs':
            assert abs(photo['x']+photo['width']/2-frame['x']-frame['width']/2)<1
        result = page.evaluate("""([name,end])=>{
          const box = s=>document.querySelector(s).getBoundingClientRect();
          const gap = box('.'+name+'-panel').top - box('.gallery').bottom;
          const remaining = box('.order-actions').top - box(end).bottom;
          return [gap,box(end).top-box('.gallery').bottom,remaining].map(Math.round)
        }""", [name,end])
        if min(result[1:])<-2 or abs(result[0])>2:
            overlap.append((name,result))
    jump(page,'.order-summary')
    expect(page.locator('.order-summary h2')).to_be_in_viewport(ratio=1)
    expect(page.locator('.purchase [name=add]')).to_be_in_viewport(ratio=1)
    jump(page,'.order-price')
    expect(page.locator('.purchase [data-short]')).to_be_visible()
    for stop in ('#box', '#specs', '#reviews', '#faq', 'footer'):
        jump(page,stop)
        page.wait_for_timeout(75)
        assert page.locator('.order-actions').evaluate("""bar=>{
          const b=bar.getBoundingClientRect(),button=bar.querySelector('[name=add]');
          const r=button.getBoundingClientRect();
          return Math.abs(b.bottom-innerHeight)<1 && button.contains(
              document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
        }"""), (width,height,stop)
    assert page.locator('footer .fine-print').evaluate("""el=>el.getBoundingClientRect().bottom
        <=document.querySelector('.order-actions').getBoundingClientRect().top""")
    expect(page.locator('.purchase [name=add]')).to_be_in_viewport(ratio=1)
    expect(page.locator('.summary,[data-edit]')).to_have_count(0)
    print(browser.browser_type.name, width, height, 'obstructions', overlap)
    page.close()
    return not overlap


def motion(browser, reduced):
    page = browser.new_page(viewport=dict(width=390,height=844), has_touch=True,
                            is_mobile=True, reduced_motion='reduce' if reduced else 'no-preference')
    builder(page)
    def sample():
        # Wait for both the scroll event and its requested paint even when the
        # browser is throttling an off-screen WebKit window.
        page.evaluate("() => new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))")
        return page.evaluate("""()=>{
          const get=selector=>getComputedStyle(document.querySelector(selector));
          const {height,x}=document.querySelector('[data-case]').getBoundingClientRect();
          const image=document.querySelector('[data-case]');
          if (!image.naturalWidth || image.src.includes('#empty') || get('[data-case]').opacity!=='1'
              || document.querySelector('.empty-insert')) throw new Error('The case must keep the card visible');
          // CSS scale can move a transformed edge by a small fraction of a pixel.
          return [+height.toFixed(2),+x.toFixed(2),Number(get('.bundle-pack').opacity)]
        }""")
    initial = sample()
    nav = page.locator('.gallery .slide-nav')
    expect(nav).to_be_visible()
    # Rapid reversals must not move the model's document position, open a gap
    # between the image and intro, or leave the phone one gesture behind.
    trace = page.evaluate("""async()=>{
      const box=s=>document.querySelector(s).getBoundingClientRect();
      const photo=box('.gallery'), model=box('.model-panel').top+scrollY;
      const start=photo.top+scrollY-box('.case-nav').height;
      const range=photo.height-parseFloat(getComputedStyle(document.querySelector('.gallery')).minHeight);
      const heights=[];
      for(const t of [0,.25,.5,.75,1,.2,.95,.05,1,0]){
        scrollTo({top:start+range*t,behavior:'instant'});
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
        if(Math.abs(box('.model-panel').top+scrollY-model)>1) throw Error('Model moved');
        if(Math.abs(box('.gallery').bottom-box('.phone-info').top)>1) throw Error('Gallery out of sync');
        heights.push(box('[data-case]').height);
      }
      return heights;
    }""")
    assert all(a>b for a,b in zip(trace,trace[1:5])),trace
    assert trace[7]>trace[5]>trace[6]>trace[8] and abs(trace[0]-trace[9])<.1, trace
    jump(page,'.phone-info')
    page.evaluate("scrollBy({top:document.querySelector('.phone-info').offsetHeight*.45,behavior:'instant'})")
    partway = sample()
    jump(page,'.model-panel')
    model = sample()
    expect(nav).to_be_hidden()
    expect(page.locator('.steps input:checked')).to_have_count(0)
    expect(page.locator('.colour-panel input').first).to_be_disabled()
    page.locator('[data-model-picker]').select_option('iPhone 17 Pro')
    jump(page,'.colour-panel')
    colour = sample()
    assert initial[0]>partway[0]>model[0] and model==colour and model[2]==0,(initial,partway,model,colour)
    expect(page.locator('.colour-panel legend')).to_have_text('Color. Pick your color.')
    expect(page.locator('.colour-panel p,.colour-description,[data-finish]')).to_have_count(0)
    expect(page.locator('.colour-choice .swatch').first).to_have_css('width','32px')
    expect(page.locator('.purchase [name=add]')).to_have_css('background-color','rgb(0, 0, 0)')
    expect(page.locator('.icon-heart,[data-save-case],[data-saved-link],[data-save-status]')).to_have_count(0)
    page.locator('[name=colour][value="Cosmic Orange"]').tap()
    page.locator('[data-case]').evaluate('i=>i.decode()')
    page.wait_for_timeout(420)
    expect(page.locator('.prior-finish')).to_have_count(0)
    assert 'cosmic-orange' in page.locator('[data-case]').get_attribute('src')
    page.evaluate("""()=>{
      const el=document.querySelector('.colour-panel');
      window.scrollBy({top:el.offsetHeight*.39,behavior:'instant'})
    }""")
    moving = sample()
    jump(page, '.cards-panel')
    cards = sample()
    assert moving==cards==model,(moving,cards,model)
    page.locator('[name=cards][value="2"]').tap()
    expect(page.locator('.purchase [data-price]')).to_have_text('$449')
    expect(page.locator('.case-art [data-insert]')).to_be_visible()
    jump(page,'.packs-panel')
    for quantity in (1,2,3,0,1):
        page.locator(f'[name=packs][value="{quantity}"]').tap()
        expect(page.locator('.bundle-pack img:visible')).to_have_count(quantity)
        expect(page.locator('.purchase [data-price]')).to_have_text(f'${449 + quantity * 50}')
        # The rotated outer wrappers can extend past the untransformed stack.
        assert page.locator('.gallery-stage').evaluate("""stage => {
          const bounds = stage.getBoundingClientRect();
          const phone = stage.querySelector('[data-case]').getBoundingClientRect();
          return [...stage.querySelectorAll('.bundle-pack:not([hidden]) img:not([hidden])')].every(img => {
            const r = img.getBoundingClientRect();
            return r.left >= phone.left + .73 * phone.width - 1 && r.right <= bounds.right + 1 &&
                   r.top >= bounds.top - 1 && r.bottom <= bounds.bottom + 1;
          });
        }"""), quantity
    packs=sample()
    expect(page.locator('.bundle-pack')).to_be_visible()
    expect(page.locator('.purchase [data-price]')).to_have_text('$499')
    jump(page,'.order-summary')
    recap=sample()
    assert recap==packs and packs[0]==model[0] and packs[1]<cards[1] and packs[2]==1, (model, cards, packs, recap)
    expect(page.locator('.order-price')).to_have_text('HK$499.00')
    jump(page,'.cards-panel')
    assert sample()==cards
    jump(page,'.config-controls > .phone-info')
    final=sample()
    # WebKit and Chromium can round the scaled height and x by 1/64 CSS pixel.
    assert all(abs(final[i]-initial[i])<.1 for i in (0,1)) and final[2]==initial[2],(initial,final)
    expect(nav).to_be_visible()
    expect(nav).to_have_css('opacity','1')
    print(browser.browser_type.name, 'reduced' if reduced else 'normal', 'case, cards, packs, reversal', initial,moving,cards,packs,recap)
    anim = page.evaluate("""async ()=>{
      document.querySelector('.gallery [data-next]').click();
      const photo=document.querySelector('.photo-in-hand');
      const deadline=performance.now()+5000;
      while (photo.hidden && performance.now()<deadline) await new Promise(requestAnimationFrame);
      if (photo.hidden || !photo.dataset.rendered) throw Error('Gallery slide did not render');
      return photo.getAnimations().map(a=>a.effect.getTiming().duration);
    }""")
    assert anim == ([] if reduced else [340]), anim
    expect(page.locator('.gallery [data-index="1"]')).to_have_attribute('aria-pressed','true')
    if browser.browser_type.name=='chromium' and not reduced:
        jump(page,'.model-panel')
        expect(nav).to_be_hidden()
        expect(page.locator('.photo-in-hand')).to_be_visible()
        # Drive a touch gesture through the browser to check pointer cancellation and tap suppression.
        session = page.context.new_cdp_session(page)
        def touch(kind, x):
            points = [] if kind=='End' else [dict(x=x,y=170)]
            session.send('Input.dispatchTouchEvent',dict(type='touch'+kind,touchPoints=points))
        touch('Start',302)
        for x in range(282,64,-22):
            touch('Move',x)
        touch('End',0)
        expect(page.locator('.gallery [data-index="2"]')).to_have_attribute('aria-pressed','true')
        expect(page.locator('#Zoom')).not_to_be_visible()
        print('Touch swipe advanced one gallery photo without triggering zoom')
    page.goto(SITE+'/?country=HK&pb=0',wait_until='domcontentloaded')
    expect(page.locator('.hero img')).to_have_count(1)
    assert page.locator('.hero-phone').evaluate("""async img=>{
      await img.decode();
      const r=img.getBoundingClientRect();
      return new URL(img.currentSrc).pathname.endsWith('/pristine-single.svg')
        && Math.abs(r.height-2*r.width)<1
        && Math.abs(r.height-Math.min(innerWidth*1.14,innerHeight*.54,500))<1;
    }""")
    expect(page.locator('.bulletin')).to_be_visible()
    expect(page.locator('#Compare,.media-block :is(a,button,h3)')).to_have_count(0)
    expect(page.locator('.hero-copy p')).to_have_text('Your favourite cards. On display.')
    expect(page.locator('#highlights-heading')).to_have_text('Showoff your best card.')
    expect(page.locator('.hero .starting-price')).to_have_text('From $399 HKD')
    expect(page.locator('.hero-action .btn')).to_have_count(1)
    expect(page.locator('.hero-action .btn')).to_have_css('background-color','rgb(0, 0, 0)')
    price=page.locator('.hero-action > .starting-price').bounding_box()
    buy=page.locator('.hero-action .btn').bounding_box()
    assert buy['y'] + buy['height'] < price['y'] and abs(price['x']+price['width']/2-buy['x']-buy['width']/2)<1
    print('PASS single mobile case, price placement and clean highlights')
    page.close()


if __name__ == '__main__':
    with sync_playwright() as driver:
        all_clear = True
        for engine in (driver.webkit, driver.chromium):
            if len(sys.argv)>1 and engine.name!=sys.argv[1]: continue
            browser = engine.launch(**({'channel':'chrome'} if engine.name == 'chromium' else {}))
            for reduced in (False,True):
                motion(browser,reduced)
            for w,h in [(320,568),(375,710),(390,729),(390,745),(390,844),(430,932),(440,811)]:
                all_clear &= geometry(browser,w,h)
            browser.close()
        assert all_clear
        print('PASS mobile layout, gallery and motion checks')
