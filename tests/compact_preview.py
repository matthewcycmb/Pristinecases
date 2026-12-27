"""Exercise the independent compact product file with an offline, disposable bag."""
import os
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


PREVIEW = Path(__file__).resolve().parents[1] / 'release/Pristine-Compact-Mobile.html'


def check(browser, width, height):
    framed = width > 1000
    page = browser.new_page(viewport=dict(width=width, height=height), has_touch=not framed,
                            is_mobile=not framed)
    page.route(re.compile(r'^https?://'), lambda route: route.abort())
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.on('request', lambda req: errors.append(req.url[:80]) if req.url.startswith('http') else None)
    page.set_default_timeout(5000)
    page.goto(PREVIEW.as_uri())
    q = page.frame_locator('#phone').locator
    top = q('.compact-case')
    add = q('[name=add]')
    camera = q('.compact-case button')
    price = q('.compact-price')
    art = q('.compact-thumb img').first
    engine = browser.browser_type.name

    def tap(el):
        el.click() if framed else el.tap()

    def press_fixed(el):
        # Use actual screen coordinates. Locator.tap scrolls sticky targets into
        # view first in WebKit, even if they are already at the viewport edge.
        box = el.bounding_box()
        press = page.mouse.click if framed else page.touchscreen.tap
        press(box['x']+box['width']/2, box['y']+box['height']/2)

    def choose(name, value):
        if name == 'model':
            q('[data-model-picker]').select_option(value)
            expect(q('[name=model]:checked')).to_have_value(value)
            return
        option = q(f'input[name="{name}"][value="{value}"]')
        option.evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})")
        tap(option)
        expect(option).to_be_checked()

    def shot(name):
        if folder := os.environ.get('PRISTINE_SHOTS'):
            page.screenshot(path=str(Path(folder)/f'compact-{engine}-{width}-{name}.png'))

    def pinned():
        assert top.evaluate("""e=>{
          const head=e.getBoundingClientRect(), bar=document.querySelector('.order-actions').getBoundingClientRect();
          return Math.abs(head.top)<1 && head.height<=120 && bar.top>head.bottom &&
              Math.abs(bar.bottom-innerHeight)<1 && document.documentElement.scrollWidth===innerWidth;
        }""")

    expect(top).to_be_hidden()
    assert top.evaluate('()=>[innerWidth,innerHeight]') == ([390,844] if framed else [width,height])
    expect(q('.gallery')).to_be_in_viewport(ratio=.95)
    expect(q('.gallery .slide-nav')).to_be_visible()
    expect(q('.phone-info .case-title')).to_have_text('Buy Pristine Phone Case')
    expect(q('.phone-info .rating-link')).to_be_visible()
    expect(q('.intro-value')).to_have_text('From $399 HKD')
    assert q('.intro-value').evaluate("""e=>e.getBoundingClientRect().bottom + 8 <=
        document.querySelector('.order-actions').getBoundingClientRect().top""")
    expect(q('.steps input:checked')).to_have_count(0)
    expect(price).to_have_text('From $399 HKD')
    expect(add).to_be_disabled()
    expect(q('[data-inline-add]')).to_be_hidden()
    art.evaluate('e=>e.decode()')
    initial = art.get_attribute('src')
    shot('start')
    q('.model-panel').evaluate("e=>e.scrollIntoView({block:'start',behavior:'instant'})")
    expect(top).to_have_css('opacity','1')
    expect(q('.gallery')).not_to_be_in_viewport()
    pinned()
    shot('model')
    tap(q('.compact-case [data-open-bag]'))
    expect(q('#BagDrawer .empty-bag')).to_be_visible()
    tap(q('#BagDrawer [data-close]'))
    expect(q('#BagDrawer')).to_be_hidden()
    choose('model','iPhone 17 Pro')
    choose('colour','Silver')
    expect(q('.compact-model')).to_have_text('Fits iPhone 17 Pro')
    art.evaluate('e=>e.decode()')
    assert art.get_attribute('src') != initial
    choose('cards',0)
    expect(q('.compact-thumb .case-insert')).to_be_hidden()
    choose('packs',0)
    expect(price).to_have_text('$399 HKD')
    choose('cards',3)
    expect(q('.compact-thumb .case-insert')).to_be_visible()
    choose('packs',2)
    expect(price).to_have_text('$549 HKD')
    expect(q('.compact-finish')).to_have_text('Silver · Design 3 · 2 packs')
    expect(add).to_be_enabled()
    pinned()
    shot('selected')
    press_fixed(camera)
    expect(top).to_be_hidden()
    expect(q('.site-head')).to_be_in_viewport(ratio=.95)
    expect(q('.gallery')).to_be_in_viewport(ratio=.95)
    expect(q('.gallery .slide-nav')).to_be_visible()
    expect(q('.intro-value')).to_have_text('$549 HKD',use_inner_text=True)
    q('footer').evaluate("e=>e.scrollIntoView({block:'end',behavior:'instant'})")
    expect(top).to_have_css('opacity','1')
    expect(price).to_have_text('$549 HKD')
    pinned()
    assert q('footer .fine-print').evaluate("""e=>e.getBoundingClientRect().bottom<=
        document.querySelector('.order-actions').getBoundingClientRect().top""")
    if framed:
        press_fixed(add)
    else:
        inline = q('[data-inline-add]')
        inline.evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})")
        expect(inline).to_be_enabled()
        tap(inline)
    expect(q('#BagDrawer.bag-added #DrawerHeading')).to_have_text('Added to Bag')
    expect(q('#BagDrawer .line-amount b')).to_have_text('HK$549.00')
    expect(q('.compact-case [data-count]')).to_have_text('1')
    tap(q('#BagDrawer .drawer-full'))
    expect(q('.page-cart')).to_be_visible()
    expect(q('.line-summary')).to_contain_text('iPhone 17 Pro · Design 3')
    expect(top).to_have_count(0)
    assert not errors, errors
    page.close()
    print('PASS',engine,width,height,'compact header, thumbnail, gallery, choices, prices, footer and local bag')


if __name__ == '__main__':
    with sync_playwright() as pw:
        for engine in (pw.webkit, pw.chromium):
            browser = engine.launch(**({'channel':'chrome'} if engine == pw.chromium else {}))
            for dims in [(390,729), (320,568), (440,956), (1280,900)]:
                check(browser,*dims)
            browser.close()
