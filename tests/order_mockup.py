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
    assert page.evaluate("!document.documentElement.textContent.includes('SAVE100')")
    expect(q('#poster')).to_be_hidden(timeout=18000)
    expect(q('#fallback' if fallback else '#stage')).to_be_visible()
    expect(q('#tray button')).to_have_count(7)
    page.evaluate("document.fonts.ready")
    assert q('#tray img').evaluate_all('els=>els.every(i=>i.complete && i.naturalWidth>100)')
    expect(q('#title')).to_have_text('Inside your order.')

    def settled():
        if not fallback:
            expect(q('#view')).to_have_attribute('aria-busy','false', timeout=4200)

    def check_layers(back=False):
        # The front must have coloured foil above the card. The reverse must
        # show the black insert. An opaque sheet used to obscure both areas.
        ratio=q('#fallback').evaluate("""async (img,back)=>{
          await img.decode();
          const ctx=document.createElement('canvas').getContext('2d');
          ctx.canvas.width=img.naturalWidth;
          ctx.canvas.height=img.naturalHeight;
          ctx.drawImage(img,0,0);
          const w=ctx.canvas.width,h=ctx.canvas.height;
          const area=ctx.getImageData(.33*w,(back ? .64 : .28)*h,.34*w,.15*h).data;
          let visible=0;
          for(let i=0;i<area.length;i+=4){
            const hi=Math.max(area[i],area[i+1],area[i+2]);
            const lo=Math.min(area[i],area[i+1],area[i+2]);
            if(area[i+3]>180 && (back?hi<82:hi-lo>35))visible++;
          }
          return visible*4/area.length;
        }""",back)
        assert ratio>(.50 if back else .18), (back,ratio)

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
        expect(q('#play')).to_be_hidden()
        for size in [(320,568),(360,780),(568,320),(667,375),(768,1024),(1024,768),(1440,668)]:
            page.set_viewport_size(dict(zip(['width','height'],size)))
            page.wait_for_timeout(55)
            layout()
    else:
        expect(q('#play')).to_be_visible()
        capture('unpacked')
        r=q('#stage').bounding_box()
        x=r['x']+r['width']*.5
        y=r['y']+r['height']*.5
        start=q('#stage').screenshot()
        q('#play').click()
        expect(q('#play')).to_have_attribute('aria-pressed','true')
        page.wait_for_timeout(380)
        assert start!=q('#stage').screenshot(), 'motion control should animate'
        page.mouse.move(x,y)
        page.mouse.down()
        page.mouse.move(x+70,y+25,steps=7)
        page.mouse.up()
        expect(q('#play')).to_have_attribute('aria-pressed','false')
        page.wait_for_timeout(250)
        assert start!=q('#stage').screenshot(), 'drag should rotate the 3D models'
        q('#reset').click()
        settled()
        q('#in').click()
        expect(q('#view')).to_have_attribute('aria-busy','true')
        page.wait_for_timeout(380)
        q('#out').click()
        settled()
        assert q('#stage').screenshot()==start, 'interrupted packing should return to the spread'
    q('#main').click()
    expect(q('#in')).to_have_attribute('aria-pressed','true')
    settled()
    if fallback:
        check_layers()
    capture('packed')
    q('#other').click()
    expect(q('#other')).to_have_text('Show front')
    settled()
    if fallback:
        check_layers(back=True)
    capture('back')
    q('#main').click()
    expect(q('#out')).to_have_attribute('aria-pressed','true')
    settled()
    for i,title in enumerate(['iPhone 17e case.', 'Jirachi ex.', 'Scarlet ex.', 'The Pristine pouch.',
                              'A note from Pristine.', 'The Pristine insert.'],1):
        q('#tray button').nth(i).click()
        expect(q('#title')).to_have_text(title)
        settled()
        layout()
        if i==1:
            for label in ['Remove card','Insert card']:
                q('#main').click()
                expect(q('#main')).to_have_text(label)
                settled()
                if label=='Remove card':
                    q('#other').click()
                    settled()
                    if fallback:
                        assert q('#fallback').evaluate("""img=>{
                          const {stills}=JSON.parse(document.querySelector('#media').textContent);
                          return img.src===stills.insertedback && img.src!==stills.caseback;
                        }""")
                    q('#other').click()
                    settled()
        if i==2:
            q('#main').click()
            expect(q('#main')).to_have_text('Remove card')
            settled()
            q('#main').click()
            expect(q('#main')).to_have_text('Insert card')
            settled()
        if i in (5, 6):
            q('#main').click()
            expect(q('#main')).to_have_text('Show front')
            settled()
        if i==6:
            capture('insert')
    q('#plus').click()
    q('#minus').click()
    q('#info').click()
    expect(q('#about')).to_be_visible()
    expect(q('#about .dialog-price b')).to_have_text('HK$399')
    expect(q('#about')).to_contain_text('HK$299')
    expect(q('#about')).not_to_contain_text('HK$100 off')
    q('#close').click()
    page.keyboard.press('Escape')
    expect(q('#title')).to_have_text('Inside your order.')
    if not fallback:
        page.emulate_media(reduced_motion='reduce')
        assert q('#in').evaluate("el=>{el.click();return document.querySelector('#view').ariaBusy}")=='false'
        layout()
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
