"""Compare Shopify's framed product page with an independent mobile viewport, offline."""
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
HOST = 'https://pristine.test'
CASE = '/products/pristine-pokemon-iphone-case'
BOUNDS = """() => {
  const nodes = ['.navigation','.gallery','.gallery-stage','[data-case]','.gallery .slide-nav','.phone-info',
    '.model-panel','.model-panel legend','.colour-panel','.colour-list','.cards-panel',
    '.packs-panel','.order-summary','.order-actions','.purchase [name=add]','.order-price'];
  return Object.fromEntries(nodes.map(s => {
    const el = document.querySelector(s), r = el.getBoundingClientRect(), c = getComputedStyle(el);
    return [s,[r.x, r.y, r.width, r.height, c.fontSize, c.lineHeight, c.fontFamily, el.innerText]];
  }));
}"""


def captured_store(route):
    """Provide the preview template and theme assets without a Shopify session."""
    path = urlsplit(route.request.url).path
    if path.startswith('/assets/'):
        return route.fulfill(path=ROOT/'theme/assets'/Path(path).name)
    if path == '/mobile':
        html = (ROOT/'theme/templates/index.mobile-preview.liquid').read_text()
        html = html[html.index('<!doctype'):]
        html = html.replace("{{ 'mobile-preview.css' | asset_url | stylesheet_tag }}",
                            '<link rel="stylesheet" href="/assets/mobile-preview.css">')
        html = html.replace("{% render 'store-icon' %}", '<link rel="icon" href="/assets/pristine-wordmark.png">')
        html = html.replace("{{ 'pristine-wordmark.png' | asset_img_url: '180x180' }}", "/assets/pristine-wordmark.png")
        html = html.replace("{{ 'mobile-preview.js' | asset_url }}", "/assets/mobile-preview.js")
        html = html.replace('{{ routes.root_url }}', '/')
    elif path in [CASE,'/']:
        name = 'product' if path == CASE else 'home'
        doc = (ROOT/'data/preview'/f'{name}.html').read_text().replace('asset://', HOST+'/assets/')
        doc = doc.replace('<head>', '<head><meta charset="utf-8">')
        html = '<!doctype html>'+doc.replace('</head>', '''
            <link rel="stylesheet" href="/assets/pristine.css">
            <link rel="stylesheet" href="/assets/mobile.css">
            <link rel="stylesheet" href="/assets/desktop.css" media="(min-width:761px)">
            <script data-store-js src="/assets/phone-scenes.js" defer></script>
            <script data-store-js src="/assets/pristine.js" defer></script></head>''')
    else:
        return route.abort()
    return route.fulfill(content_type='text/html; charset=utf-8',body=html)


def compare(browser):
    page = browser.new_page(viewport=dict(width=1280,height=1200), reduced_motion='reduce')
    page.route('**/*', captured_store)
    page.goto(HOST+'/mobile', wait_until='domcontentloaded')
    page.frame_locator('#phone').locator('.hero').wait_for()
    page.locator('button[data-href*="products"]').click()
    page.frame_locator('#phone').locator('.steps').wait_for()
    frame = page.locator('#phone').element_handle().content_frame()
    frame.evaluate('document.fonts.ready')
    sizes = page.locator('#size option').evaluate_all('ns=>ns.map(n=>n.value)')
    assert len(sizes) == 16
    for dims in sizes:
        w,h = map(int,dims.split(','))
        phone = browser.new_page(viewport=dict(width=w,height=h), is_mobile=True,
                                 has_touch=True, reduced_motion='reduce')
        phone.route('**/*',captured_store)
        phone.goto(HOST+CASE+'?country=HK',wait_until='domcontentloaded')
        phone.evaluate('document.fonts.ready')
        page.locator('#size').select_option(dims)
        frame.evaluate("scrollTo({top:0,behavior:'instant'})")
        page.wait_for_timeout(170)
        assert frame.evaluate('[innerWidth,innerHeight]') == [w,h]
        screen = page.locator('#phone').bounding_box()
        assert [screen['width'],screen['height']] == [w,h]
        for panel in [None,'.model-panel','.colour-panel','.cards-panel','.packs-panel','.order-summary']:
            if panel:
                for view in [frame,phone]:
                    view.locator(panel).evaluate("e=>e.scrollIntoView({block:'start',behavior:'instant'})")
                page.wait_for_timeout(110)
            mockup, mobile = frame.evaluate(BOUNDS),phone.evaluate(BOUNDS)
            photo_height = mobile['[data-case]'][3]
            if panel is None:
                opening = photo_height
                assert mobile['.gallery .slide-nav'][2] > 0
            elif h <= 550:  # The gallery scrolls away on very short screens.
                assert mobile['.gallery .slide-nav'][2] > 0 and photo_height == opening
            else:
                assert mobile['.gallery .slide-nav'][2] == 0 and photo_height > opening, (dims, panel)
            for selector, expected in mobile.items():
                assert mockup[selector] == expected, (dims,panel,selector,mockup[selector],expected)
        print('PASS',browser.browser_type.name,dims,'matched layout, typography and text through purchase')
        phone.close()
    page.close()


if __name__ == '__main__':
    with sync_playwright() as driver:
        for engine in (driver.chromium,driver.webkit):
            browser = engine.launch(**({'channel':'chrome'} if engine.name=='chromium' else {}))
            compare(browser)
            browser.close()
