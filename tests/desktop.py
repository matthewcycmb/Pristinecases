"""Exercise the scrolling desktop builder in a fresh browser with a disposable test bag.

By default, render the captured storefront from the standalone HTML at desktop size.
Set PRISTINE_URL to exercise the same controls against an unpublished Shopify preview.
"""
import os
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

SIZES = [(820,900), (1280,720), (1440,603), (1440,659), (1440,920), (1920,1080)]
ROOT = Path(__file__).resolve().parents[1]
SITE = os.environ.get('PRISTINE_URL','').rstrip('/')


def storefront(page):
    if SITE:
        assert urlparse(SITE).hostname.endswith('.shopifypreview.com')
        page.goto(SITE + '/products/pristine-pokemon-iphone-case?country=HK&pb=0', wait_until='domcontentloaded')
        return page.main_frame
    page.goto((ROOT/'release/mobile-preview.html').as_uri(),wait_until='domcontentloaded')
    # Hide only the mock phone and controls, then use the browser's full CSS viewport.
    page.add_style_tag(content="""
        body>aside,#tools,.side-key,.statusbar,.homebar,#device:before,#device:after{display:none!important}
        main,#canvas,#device,#display,#phone{
            display:block!important;position:static!important;box-shadow:none!important;background:white!important;
            border:0!important;border-radius:0!important;overflow:visible!important;transform:none!important;
            padding:0!important;margin:0!important;width:100vw!important;height:100vh!important
        }
    """)
    page.frame_locator('#phone').locator('.hero').wait_for()
    page.locator('button[data-href*="products"]').evaluate('e=>e.click()')
    page.frame_locator('#phone').locator('.steps').wait_for()
    return page.locator('#phone').element_handle().content_frame()


def verify(browser, width, height):
    page = browser.new_page(viewport=dict(width=width, height=height), reduced_motion='no-preference')
    page.set_default_timeout(10000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    frame = storefront(page)
    q = frame.locator
    q('[data-case]').evaluate("n=>n.decode()")
    frame.evaluate('document.fonts.ready')
    expect(q('.steps fieldset:visible')).to_have_count(4)
    expect(q('.colour-panel legend')).to_have_text('Color. Pick your color.')
    expect(q('.colour-panel p,.colour-description,[data-finish],.empty-insert')).to_have_count(0)
    expect(q('.colour-choice .swatch').first).to_have_css('width','32px')
    expect(q('.purchase [name=add]')).to_have_css('background-color','rgb(0, 0, 0)')
    expect(q('.icon-heart,[data-save-case],[data-saved-link],[data-save-status]')).to_have_count(0)
    assert frame.evaluate('[innerWidth,innerHeight,document.documentElement.scrollWidth]') == [width,height,width]
    expect(q('.order-intro h1')).to_have_text('Buy Pristine Phone Case')
    expect(q('.zoom-indicator')).to_have_count(0)
    expect(q('.starting-price')).to_have_text('From $399 HKD')
    expect(q('.order-price')).to_have_text('HK$399.00')
    expect(q('.case-nav')).to_be_hidden()
    assert q('.purchase').bounding_box()['y'] > height
    assert q('.model-panel').bounding_box()['width'] == 328
    controls = [('model','iPhone 17 Pro Max',399), ('colour','Cosmic Orange',399),
                ('cards','2',449), ('packs','1',499), ('purchase',None,499)]
    bar_height = q(".case-nav").evaluate("el=>el.offsetHeight")
    pin = None
    for key, value, amount in controls:
        element = q('.'+key+'-panel' if value else '.order-price')
        box = element.bounding_box()
        destination = round(box['y'] + box['height']/2 - (height+bar_height)/2)
        if not value:
            destination = round(q('[name=add]').bounding_box()['y']+78-height)
        assert destination > 0, (key,destination)
        previous = frame.evaluate('scrollY')
        # Wheel input over the sticky photo must scroll the entire page.
        page.mouse.move(width*.3,height*.55)
        page.mouse.wheel(0,destination)
        page.wait_for_timeout(440)
        top = frame.evaluate('scrollY')
        assert top>previous, (width,height,key,previous,top)
        panel = element.bounding_box()
        img = q('.gallery-stage').bounding_box()
        nav = q('.gallery .slide-nav').bounding_box()
        assert img['y']>=bar_height and nav['y']+nav['height']<=height+1, (key,img,nav)
        assert panel['y']>=bar_height and panel['y']+panel['height']<=height+1, (key,panel)
        if key=='model':
            q('.gallery [data-index="2"]').click()
        if key=='colour':
            pin=img
        if pin:
            assert all(abs(img[k]-pin[k])<2 for k in pin), (width,height,key,pin,img)
            expect(q('.case-nav')).to_be_visible()
        if value:
            option=q(f'[name="{key}"][value="{value}"]')
            option.click()
            expect(option).to_be_checked()
            assert abs(frame.evaluate('scrollY')-top)<2
        expect(q('.gallery .photo-collector' if key in ('model','colour') else '.gallery .packshot')).to_be_visible()
        expect(q('.order-price')).to_have_text(f'HK${amount}.00')
        expect(q('.case-nav [data-total]')).to_have_text('From $399' if amount==399 else f'HK${amount}')
    expect(q('.summary,[data-edit]')).to_have_count(0)
    expect(q('[data-selection]')).to_contain_text('Cosmic Orange')
    assert 39 <= q('.purchase').bounding_box()['y'] - (q('.packs-panel').bounding_box()['y'] + q('.packs-panel').bounding_box()['height']) <= 73
    if (width,height)==(1440,659):
        assert pin['width']>700 and pin['height']>425 and panel['x']<950
    expect(q('[data-case]')).to_have_attribute('alt','Transparent case on iPhone 17 Pro Max in Cosmic Orange with Jirachi ex design 2 and 1 Scarlet ex pack')
    expect(q('.purchase .shipping')).to_have_text('Ships same business day', use_inner_text=True)
    expect(q('.delivery-info strong')).to_have_text('Free Delivery')
    assert q('.purchase .shipping').bounding_box()['y'] >= q('button[name=add]').bounding_box()['y']+36
    title = q('.order-summary h2').bounding_box()
    button = q('button[name=add]').bounding_box()
    assert title['width']==328 and button['x']==title['x'] and button['width']==title['width'] and button['height']==36
    assert button['y']>q('.order-price').bounding_box()['y']>q('.delivery-info').bounding_box()['y']>title['y']
    expect(q('[data-review-model]')).to_have_text('iPhone 17 Pro Max')
    expect(q('[data-review-finish]')).to_have_text('Cosmic Orange')
    expect(q('.order-summary h3')).to_have_text('Fits iPhone 17 Pro Max')
    expect(q('.phone-note')).to_have_text('iPhone not included.')
    expect(q('.model-list small, .model-list svg, [data-review-size]')).to_have_count(0)
    expect(q('[data-review-cards]')).to_have_text('Jirachi ex · Design 2')
    expect(q('[data-review-packs]')).to_have_text('1 × Scarlet ex booster pack')
    expect(q('button[name=add]')).to_be_in_viewport(ratio=1)
    expect(q('[data-add-label]')).to_have_text('Add to Bag')
    if width>1100:
        q('[data-step-link="1"]').click()
    else:
        q('.colour-panel').evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})")
        q('.colour-panel input:checked').focus()
    expect(q('.colour-panel input:checked')).to_be_focused()
    page.wait_for_timeout(1050)
    expect(q('.colour-panel')).to_be_in_viewport(ratio=.99)
    page.keyboard.press('ArrowLeft')
    expect(q('.purchase .selection')).to_contain_text('Deep Blue')
    expect(q('.order-price')).to_have_text('HK$499.00')
    expect(q('.gallery .packshot')).to_be_visible()
    page.set_viewport_size({'width':390,'height':844})
    expect(q('.order-intro')).to_be_hidden()
    expect(q('[data-add-label]')).to_have_text('Add to Bag')
    expect(q('.steps fieldset:visible')).to_have_count(4)
    expect(q('.colour-panel legend')).to_have_text('Color. Pick your color.')
    expect(q('.colour-panel p,.colour-description,[data-finish],.empty-insert')).to_have_count(0)
    expect(q('.colour-choice .swatch').first).to_have_css('width','32px')
    expect(q('.purchase [name=add]')).to_have_css('background-color','rgb(0, 0, 0)')
    expect(q('.icon-heart,[data-save-case],[data-saved-link],[data-save-status]')).to_have_count(0)
    page.set_viewport_size({'width':width,'height':height})
    expect(q('[data-add-label]')).to_have_text('Add to Bag')
    expect(q('.purchase .selection')).to_contain_text('iPhone 17 Pro Max · Deep Blue · Card design 2 + Scarlet ex pack')
    if width>1100:
        q('[data-step-link="4"]').click()
        expect(q('button[name=add]')).to_be_in_viewport(ratio=1)
        page.wait_for_timeout(600)
    else:
        q('.purchase').evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})")
    q('button[name=add]').click()
    expect(q('#BagDrawer .bag-row')).to_contain_text('Deep Blue')
    q('.drawer-full').click()
    expect(q('.page-cart .bag-row')).to_contain_text('Deep Blue')
    expect(q('.page-cart .bag-total')).to_contain_text('499')
    q('.page-cart .remove').click()
    expect(q('[data-bag]')).to_have_attribute('data-bag','0')
    assert not errors,errors
    print('PASS',browser.browser_type.name,width,height,'wheel, pinned image, price, full-width Add to Bag, step navigation, keyboard, resize, cart')
    page.close()


if __name__ == '__main__':
    with sync_playwright() as driver:
        for engine in (driver.webkit,driver.chromium):
            browser=engine.launch(**({'channel':'chrome'} if engine.name=='chromium' else {}))
            for w,h in SIZES:
                verify(browser,w,h)
            browser.close()
