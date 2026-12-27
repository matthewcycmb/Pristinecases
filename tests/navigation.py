"""Check cross-page motion and restoration using captured pages, without a shop session."""
from playwright.sync_api import sync_playwright, expect
from parity import CASE, HOST, ROOT, captured_store

# The browser sends this event on a return from the back/forward cache.
RESTORE = "()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))"

def check(browser, reduced, width):
    page = browser.new_page(viewport={'width':width,'height':844},
                            reduced_motion='reduce' if reduced else 'no-preference')
    page.set_default_timeout(6000)
    page.route('**/*',captured_store)
    page.route(HOST+'/cart.js',lambda route:route.fulfill(json={'item_count':3}))
    # Record the first painted frames. Waiting until all images load could miss a short fade.
    page.add_init_script("""window.blended=false;
        window.addEventListener('pagereveal', event=>{if(event.viewTransition) window.blended=true});
        window.addEventListener('DOMContentLoaded',()=>{
          window.entry=new Promise(resolve=>{
            let frames=0;
            function inspect(){
              const nodes=document.querySelectorAll('html,body,#Main,.hero-copy,.hero-action,.hero-phone,.phone-info');
              for(const el of nodes){
                if(getComputedStyle(el).opacity!=='1'||el.getAnimations().length) window.blended=true;
              }
              if(++frames<5) requestAnimationFrame(inspect);
              else resolve(window.blended);
            }
            requestAnimationFrame(inspect);
          });
        });""")
    def direct(target):
        assert target.evaluate('()=>window.entry') is False
    page.goto(HOST+'/')
    direct(page)
    page.locator('.bundle-items button').first.click()
    modal=page.locator('#Zoom')
    expect(modal).to_have_css('opacity','1')
    timing=modal.evaluate("e=>getComputedStyle(e).transitionDuration.split(',')[0]")
    assert timing==('0s' if reduced else '0.1s'),timing
    page.keyboard.press('Escape')
    expect(modal).to_be_hidden()
    page.locator('.hero-action a').click()
    page.wait_for_url(HOST+CASE)
    direct(page)
    expect(page.locator('.site-head .brand')).to_have_count(0)
    if width<=950:
        page.locator('[data-open=Menu]').click()
        page.locator('#Menu .mobile-links a[href="/"]').click()
    else:
        page.locator('.navigation nav a[href="/"]').click()
    page.wait_for_url(HOST+'/')
    direct(page)
    page.locator('.hero-action a').click()
    page.wait_for_url(HOST+CASE)
    direct(page)
    if width<=760:
        page.locator('[data-model-picker]').select_option('iPhone 16')
    else:
        page.locator('[data-series="16"]').click()
        page.locator('[name=model][value="iPhone 16"]').check()
    radio = page.locator('[name=colour][value=Pink]')
    radio.evaluate("el => el.scrollIntoView({block:'center',behavior:'instant'})")
    radio.check()
    expect(radio).to_be_checked()
    page.evaluate(RESTORE)
    expect(page.locator('[data-count]').first).to_have_text('3')
    expect(page.locator('[name=colour]:checked')).to_have_value('Pink')
    # Reading details shouldn't reload the configurator or drop the selected finish.
    for sel in ('[name=cards][value="2"]', '[name=packs][value="1"]'):
        control = page.locator(sel)
        control.evaluate("el=>el.scrollIntoView({block:'center',behavior:'instant'})")
        control.check()
    page.wait_for_url('**/*phone_colour=Pink*')
    selected = page.url.split('#')[0]
    started = page.evaluate('performance.timeOrigin')
    links = ['#box', '#reviews', '#shipping', '#faq'] if width <= 950 else ['#reviews', '#faq']
    for target in links:
        page.evaluate("scrollTo({top:0,behavior:'instant'})")
        expect(page.locator('.site-head')).to_have_js_property('inert', False)
        if width <= 950:
            page.locator('[data-open=Menu]').click()
            menu = '#Menu'
        else:
            menu = '.navigation nav'
        page.locator(f'{menu} a[href$="{target}"]').click()
        expect(page).to_have_url(selected + target)
        # Hash changes can precede native smooth scrolling and the shipping disclosure.
        if target == '#shipping':
            expect(page.locator(target)).to_have_attribute('open', '')
        expect(page.locator(target)).to_be_in_viewport()
        # The destination enters the viewport before smooth scrolling ends.
        # Wait for the browser to finish before the next jump back to the menu.
        page.evaluate("""async()=>{
          let last=scrollY, still=0;
          for(let n=0; n<120 && still<3; n++){
            await new Promise(requestAnimationFrame);
            still=last===scrollY ? still+1 : 0;
            last=scrollY;
          }
          if(still<3) throw Error('Section scroll did not settle');
        }""")
        assert page.evaluate('performance.timeOrigin') == started
        expect(page.locator('[name=add]')).to_be_enabled()
        expect(page.locator('[data-selection]')).to_contain_text('iPhone 16 · Pink · Card design 2 + Scarlet ex pack')
    # Fresh cart section on Back. Never send checkout or change requests.
    row=(ROOT/'data/preview/bag-full.html').read_text().replace('asset://',HOST+'/assets/')
    page.route(HOST+'/cart?section_id=bag',lambda r:r.fulfill(body=row,content_type='text/html'))
    page.evaluate("""()=>{document.querySelector('#Main').innerHTML='<div data-bag="0"></div>'}""")
    page.evaluate(RESTORE)
    expect(page.locator('.line-summary')).to_have_text('iPhone 17 Pro Max · Design 2 · Pack')
    expect(page.locator('[data-count]').first).to_have_text('1')
    expect(page.locator('.charges')).to_have_count(0)
    expect(page.locator('.bag-terms')).to_contain_text('Taxes included')
    expect(page.locator('[data-bag] .delivery-estimate')).to_contain_text('Estimated delivery dates at checkout')
    expect(page.locator('.bag-buttons > button[name=checkout]')).to_have_count(1)
    # Measure the optional slot with a blank element, never a simulated payment button.
    page.evaluate("""()=>{document.querySelector('.bag-buttons').insertAdjacentHTML('beforeend',
        '<div class="express"><shopify-accelerated-checkout-cart></shopify-accelerated-checkout-cart></div>')}""")
    # Read both rectangles in one frame while the browser restores scroll position.
    button, slot = page.locator('.bag-buttons').evaluate("""group =>
        ['button', '.express'].map(selector => group.querySelector(selector).getBoundingClientRect().toJSON())
    """)
    assert slot['width']==button['width']
    if width<=760:
        assert slot['y']>=button['y']+button['height']+14
    else:
        assert slot['x']>=button['x']+button['width']+14
        frame=page.frame_locator('#phone')
        page.goto(HOST+'/mobile')
        for selector in ['.hero-action .btn','#Menu .mobile-links a[href="/"]','.hero-action .btn']:
            if selector.startswith('#Menu'):
                frame.locator('[data-open=Menu]').click()
            frame.locator(selector).wait_for()
            target=page.locator('#phone').element_handle().content_frame()
            direct(target)
            frame.locator(selector).click()
            frame.locator('.hero' if selector.startswith('#Menu') else '.steps').wait_for()
        direct(page.locator('#phone').element_handle().content_frame())
    page.close()
    print('PASS',browser.browser_type.name,width,'reduced motion' if reduced else 'direct navigation and 100ms modal',
          'restored count, preserved choice, refreshed bag, wallet layout')

if __name__=='__main__':
    with sync_playwright() as pw:
        for engine in (pw.chromium,pw.webkit):
            b=engine.launch(**({'channel':'chrome'} if engine.name=='chromium' else {}))
            for width in (390,1440):
                for reduced in (False,True):
                    check(b,reduced,width)
            b.close()
