"""Exercise the self-contained, guided unboxing without a connection or clipboard writes."""
from pathlib import Path
import os
import sys

from playwright.sync_api import expect, sync_playwright


FILE = Path(__file__).resolve().parents[1] / 'release/pristine-unboxing.html'
CHAPTERS = [
    ('The pouch', 'Show front'), ('The case', 'Remove card'),
    ('The card', 'Show card'), ('The booster', 'Reset zoom'),
    ('The note', 'Show front'), ('The coupon', 'Copy code'),
]


def layout(page):
    failures = page.evaluate("""() => {
        const failures = [];
        if (document.documentElement.scrollWidth > innerWidth) failures.push('overflow');
        if (document.querySelector('#viewport').clientHeight < 115) failures.push('small stage');
        for (const b of document.querySelectorAll('main button')) {
            if (!b.offsetWidth) continue;
            const r = b.getBoundingClientRect();
            if (r.left < -.5 || r.top < -.5 || r.right > innerWidth+.5 || r.bottom > innerHeight+.5 ||
                !b.contains(document.elementFromPoint(r.left+r.width/2, r.top+r.height/2)))
                failures.push(b.id || b.textContent);
        }
        return failures;
    }""")
    assert not failures, (page.viewport_size, failures)


def tour(page):
    q = page.locator
    page.evaluate("""() => {
        const category = document.querySelector('#category');
        window.seen = new Set([category.textContent]);
        new MutationObserver(() => seen.add(category.textContent))
            .observe(category, {childList:true});
    }""")
    q('#play').click()
    expect(q('#play')).to_have_text('Pause')
    expect(q('#action')).to_have_text('Pack it up')
    page.wait_for_timeout(300)
    q('#play').click()
    expect(q('#play')).to_have_text('Resume')
    page.wait_for_timeout(180)
    before = q('#stage').screenshot()
    page.wait_for_timeout(180)
    assert before == q('#stage').screenshot(), 'The scene moved during pause'
    q('#play').click()
    expect(q('#play')).to_have_text('Pause')
    expect(q('#play')).to_have_text('Play again', timeout=45000)
    expect(q('#viewport')).to_have_attribute('aria-busy', 'false')
    assert page.evaluate('Array.from(seen)') == [title for title, _ in CHAPTERS] + ['All items']
    expect(q('#title')).to_have_text('The full set.')
    q('#action').click()
    expect(q('#viewport')).to_have_attribute('aria-busy', 'true')
    expect(q('#viewport')).to_have_attribute('aria-busy', 'false')
    expect(q('#title')).to_have_text('Inside your Pristine order.')


def run(browser, mobile, fallback):
    width, height = (390, 844) if mobile else (1440, 900)
    page = browser.new_page(viewport=dict(width=width, height=height), is_mobile=mobile,
                            has_touch=mobile, reduced_motion='reduce' if fallback else 'no-preference')
    failures = []
    page.on('pageerror', lambda err: failures.append(str(err)[:150]))
    page.on('request', lambda req: failures.append(req.url[:100]) if req.url.startswith('http') else None)
    page.route('http*://**', lambda route: route.abort())
    if fallback:
        page.add_init_script("""const get = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function(type, ...args) {
                return type.startsWith('webgl') ? null : get.call(this, type, ...args);
            };""")
    page.add_init_script("""Object.defineProperty(navigator, 'clipboard', {value:{
        writeText:async value => {
            window.copied = !!value && value === JSON.parse(document.querySelector('#media').textContent).promo;
        }
    }});""")
    page.goto(FILE.as_uri())
    q = page.locator
    expect(q('#viewport')).to_have_attribute('aria-busy', 'false', timeout=20000)
    expect(q('#still' if fallback else '#stage')).to_be_visible()
    page.evaluate('document.fonts.ready')
    parts = q('#parts button')
    expect(parts).to_have_count(6)
    layout(page)

    def check_still():
        assert q('#still').evaluate('async img => { await img.decode(); return img.naturalWidth > 200 }')

    def capture(name):
        if not fallback and os.getenv('PRISTINE_SHOTS'):
            path = Path(os.environ['PRISTINE_SHOTS']) / f'unboxing-{width}-{name}.png'
            page.screenshot(path=str(path))

    capture('start')
    if not fallback:
        tour(page)
        page.emulate_media(reduced_motion='reduce')
    q('#all').click()
    expect(q('#category')).to_have_text('All items')
    expect(q('#viewport')).to_have_attribute('aria-busy', 'false')
    capture('all')
    if not fallback:
        # Pick the clear pouch in the six-piece layout. The view spans at least 385 x 377 mm.
        bounds = q('#stage').bounding_box()
        mm = max(385 / bounds['width'], 377 / bounds['height'])
        x = bounds['x'] + bounds['width'] / 2 - 86 / mm
        y = bounds['y'] + bounds['height'] / 2 - 47 / mm
        (page.touchscreen.tap if mobile else page.mouse.click)(x, y)
        expect(q('#title')).to_have_text('The Pristine pouch.')
    else:
        check_still()
    for i, (title, secondary) in enumerate(CHAPTERS):
        parts.nth(i).click()
        expect(q('#category')).to_have_text(title)
        expect(parts.nth(i)).to_have_attribute('aria-current', 'step')
        if fallback:
            check_still()
        q('#action').click()
        expect(q('#action')).to_have_text(secondary)
        layout(page)
        if fallback:
            check_still()
        if i == 5:
            q('#action').click()
            expect(q('#action')).to_have_text('Copied')
            assert page.evaluate('window.copied')
    page.keyboard.press('ArrowRight')
    expect(q('#category')).to_have_text('The pouch')
    for control in ['plus', 'minus', 'reset']:
        q('#' + control).click()
    if not fallback:
        for w, h in [(320, 480), (320, 568), (375, 667), (390, 844), (430, 932),
                     (568, 320), (667, 375), (844, 390), (768, 1024), (1024, 768), (1440, 900)]:
            page.set_viewport_size(dict(width=w, height=h))
            page.wait_for_timeout(80)
            layout(page)
            parts.nth(1).click()
            q('#action').click()
            layout(page)
            q('#home').click()
    assert not failures, failures
    page.close()
    print('PASS', browser.browser_type.name, 'offline stills' if fallback else '3D tour, controls and layout')


if __name__ == '__main__':
    with sync_playwright() as pw:
        for name in sys.argv[1:] or ['chromium', 'webkit']:
            opts = dict(channel='chrome', args=['--enable-unsafe-swiftshader']) if name == 'chromium' else {}
            browser = getattr(pw, name).launch(**opts)
            run(browser, name == 'webkit', True)
            run(browser, name == 'webkit', False)
            browser.close()
