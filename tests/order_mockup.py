"""Exercise the built, standalone order viewer without network access."""
from pathlib import Path
import os
from playwright.sync_api import expect, sync_playwright

FILE = Path(__file__).resolve().parents[1]/'release/pristine-order-3d.html'


def test_viewer(browser, width, height, fallback=False):
    page=browser.new_page(viewport=dict(width=width,height=height), is_mobile=width<600,
                          has_touch=width<600, reduced_motion='reduce' if fallback else 'no-preference')
    errors, requests=[],[]
    page.on('pageerror', lambda exc: errors.append(str(exc)[:140]))
    page.on('console', lambda msg: errors.append(msg.text[:140]) if msg.type=='error' and not fallback else None)
    page.on('request',lambda r: requests.append(r.url[:100]) if r.url.startswith('http') else None)
    page.route('http*://**',lambda r:r.abort())
    if fallback:
        page.add_init_script("""const orig=HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext=function(what,...args){
            return what.startsWith('webgl') ? null : orig.call(this,what,...args)
          }""")
    page.goto(FILE.as_uri())
    q=page.locator
    code=q('#about .dialog-price strong').text_content()
    assert code and '@@' not in code
    expect(q('#poster')).to_be_hidden(timeout=18000)
    expect(q('#fallback' if fallback else '#stage')).to_be_visible()
    expect(q('#tray button')).to_have_count(7)
    page.evaluate("document.fonts.ready")
    assert q('#tray img').evaluate_all('els=>els.every(i=>i.complete && i.naturalWidth>100)')
    expect(q('#title')).to_have_text('Inside your order.')

    def capture(name):
        if os.getenv('PRISTINE_SHOTS') and not fallback:
            page.screenshot(path=str(Path(os.environ['PRISTINE_SHOTS'])/f'order-{width}-{name}.png'))

    def layout():
        assert page.evaluate("""() => {
          const view = document.querySelector('#view').getBoundingClientRect();
          return view.height>95 && document.documentElement.scrollWidth===innerWidth &&
            [...document.querySelectorAll('main button')].filter(b=>b.offsetWidth).every(b=>{
              const r=b.getBoundingClientRect();
              return r.top >= -.1 && r.bottom <= innerHeight+.1 && r.left >= -.1 && r.right <= innerWidth+.1 &&
                b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
            })
        }"""), page.viewport_size

    layout()
    if fallback:
        for size in [(320,568),(360,780),(568,320),(667,375),(768,1024),(1024,768),(1440,668)]:
            page.set_viewport_size(dict(zip(['width','height'],size)))
            page.wait_for_timeout(55)
            layout()
    else:
        capture('unpacked')
        r=q('#stage').bounding_box()
        x=r['x']+r['width']*.5
        y=r['y']+r['height']*.5
        start=q('#stage').screenshot()
        page.mouse.move(x,y)
        page.mouse.down()
        page.mouse.move(x+70,y+25,steps=7)
        page.mouse.up()
        page.wait_for_timeout(250)
        assert start!=q('#stage').screenshot(), 'drag should rotate the 3D models'
        q('#reset').click()
        page.wait_for_timeout(730)
    q('#main').click()
    expect(q('#in')).to_have_attribute('aria-pressed','true')
    page.wait_for_timeout(750)
    capture('packed')
    q('#other').click()
    expect(q('#other')).to_have_text('Show front')
    q('#main').click()
    expect(q('#out')).to_have_attribute('aria-pressed','true')
    for i,title in enumerate(['iPhone 17e case.', 'Jirachi ex.', 'Scarlet ex.', 'The Pristine pouch.',
                              'A note from Pristine.', 'HK$100 off.'],1):
        q('#tray button').nth(i).click()
        expect(q('#title')).to_have_text(title)
        if i==2:
            q('#main').click()
            expect(q('#main')).to_have_text('Remove card')
            q('#main').click()
            expect(q('#main')).to_have_text('Insert card')
        if i==5:
            q('#main').click()
            expect(q('#main')).to_have_text('Show front')
        if i==6:
            q('#main').click()
            expect(q('#subtitle')).to_contain_text(code)
            page.wait_for_timeout(550)
            capture('coupon')
    q('#plus').click()
    q('#minus').click()
    q('#info').click()
    expect(q('#about')).to_be_visible()
    expect(q('#about')).to_contain_text('HK$399 with '+code)
    q('#close').click()
    page.keyboard.press('Escape')
    expect(q('#title')).to_have_text('Inside your order.')
    assert not requests and not errors, (requests,errors)
    page.close()
    print('PASS',browser.browser_type.name,width,height,'offline fallback' if fallback else 'WebGL')


if __name__=='__main__':
    with sync_playwright() as pw:
        for engine, dims in ((pw.chromium,(1440,900)),(pw.webkit,(390,844))):
            opts=dict(channel='chrome',args=['--enable-unsafe-swiftshader']) if engine==pw.chromium else {}
            b=engine.launch(**opts)
            test_viewer(b,*dims)
            test_viewer(b,*dims,fallback=True)
            b.close()
