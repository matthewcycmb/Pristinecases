"""Navigation, selected-variant stock, and safe, deferred TrustBox rendering."""
import os
import sys
from pathlib import Path
from playwright.sync_api import expect
from parity import HOST, CASE, captured_store, sync_playwright


def mobile_header(browser):
    """Observe the handoff during movement, including a small reversal at the edge."""
    p=browser.new_page(viewport=dict(width=390,height=844),is_mobile=True,has_touch=True)
    p.route('**/*',captured_store)
    for path in ['/',CASE]:
        p.goto(HOST+path)
        samples=p.evaluate("""async()=>{
          const nav=document.querySelector('.case-nav'),head=document.querySelector('.site-head');
          const photo=document.querySelector('.gallery'), bar=nav.offsetHeight;
          const inset=photo ? parseFloat(getComputedStyle(photo.parentElement).paddingTop) : 0;
          const edge=head.offsetHeight-bar, frames=[];
          const paint=()=>new Promise(done=>requestAnimationFrame(done));
          for(const delta of [-10,0,3,15,5,-2,1,-4,-10]){
            scrollTo({top:edge+delta,behavior:'instant'});
            await paint();await paint();await paint();
            frames.push([nav.getBoundingClientRect().top,nav.inert,head.inert,
              photo ? photo.getBoundingClientRect().top-Math.max(bar,head.offsetHeight+inset-scrollY) : 0]);
          }
          scrollTo({top:0,behavior:'instant'});
          return frames;
        }""")
        assert [s[1] for s in samples]==[True]+[False]*7+[True],samples
        assert all(y==0 and hidden!=covered and abs(gap)<1 for y,hidden,covered,gap in samples),samples
        expect(p.locator('.case-nav')).to_be_hidden()
        p.locator('[data-open="Menu"]').tap()
        expect(p.locator('#Menu')).to_be_visible()
        p.locator('#Menu [data-close]').tap()
    p.close()
    print('PASS',browser.browser_type.name,'mobile bar held in place, reversed cleanly, menu restored')


def navigation(p, width, height, base=HOST):
    p.set_default_timeout(8500)
    q = p.locator
    def snap(name):
        if os.environ.get('CASE_SHOTS'):
            p.wait_for_timeout(330)
            p.screenshot(path=str(Path(os.environ['CASE_SHOTS'])/f'{name}{width}.png'))
    def jump(s):
        q(s).evaluate("el=>el.scrollIntoView({block:'start', behavior:'instant'})")
    def follow(s):
        link = q('.case-nav-links [href="'+s+'"]')
        link.tap() if width < 761 else link.click()
        expect(link).to_have_attribute('aria-current', 'location')
        expect(q(s)).to_be_in_viewport()
        assert q(s).evaluate("s=>s.getBoundingClientRect().top>=document.querySelector('.case-nav').offsetHeight-1"),s
    p.goto(base+'/?country=HK&pb=0',wait_until='domcontentloaded')
    expect(q('#hero-heading')).to_have_text('Pristine Phone Case')
    expect(q('.case-nav')).to_be_hidden()
    for path in ['/',CASE]:
        p.evaluate("window.scrollTo({top:125,behavior:'instant'})")
        bar=q('.case-nav')
        expect(bar).to_be_visible()
        expect(q('.case-nav-buy')).to_have_css('background-color','rgb(0, 0, 0)')
        expect(q('.case-nav-links [aria-current]')).to_have_text('Overview')
        assert q('.case-nav-price').inner_text().strip()==('From $299' if path==CASE else '$299' if width<761 else 'HK$299')
        assert bar.evaluate("""e=>e.getBoundingClientRect().top===0 && e.scrollWidth<=innerWidth
           && [...e.querySelectorAll('a')].filter(l=>l.offsetWidth).every(l=>{
             const r=l.getBoundingClientRect();
             return r.left>=0 && r.right<=innerWidth && l.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
           })""")
        follow('#specs')
        if width>950 and path=='/': follow('#how')
        follow('#reviews')
        if path=='/':snap('sticky-reviews')
        if width>950: follow('#faq')
        follow('#overview' if path=='/' else '#product')
        if path==CASE:
            jump('.model-panel')
            expect(q('.stock')).to_have_text('Available to order')
            expect(q('[data-stock]')).to_have_count(0)
            expect(bar).to_be_visible()
            snap('model')
            if width <= 760:
                q('[data-model-picker]').select_option('iPhone 16')
            else:
                q('[data-series="16"]').click()
                q('[name="model"][value="iPhone 16"]').check()
            expect(q('.stock')).to_have_text('Available to order')
            follow('#reviews')
        q('.case-nav-buy').click()
        if path=='/':
            p.wait_for_url('**'+CASE+'*',wait_until='domcontentloaded')
            expect(q('.steps')).to_be_visible()
        else:
            expect(q('.colour-panel input').first).to_be_focused()
            expect(q('.colour-panel')).to_be_in_viewport()
            for name in ['colour','cards','packs']:
                q(f'[name={name}]').first.evaluate('e=>e.click()')
            q('.case-nav-buy').click()
            expect(q('#case-order')).to_be_in_viewport()
            expect(q('[data-review-model]')).to_have_text('iPhone 16')
            assert q('#case-order').evaluate("e=>Math.abs(e.getBoundingClientRect().top-document.querySelector('.case-nav').offsetHeight)<2")
            p.evaluate("scrollTo({top:0,behavior:'instant'})")
            expect(bar).to_be_hidden()
    print('PASS',p.context.browser.browser_type.name,width,height,'home and product anchors, active section, label, black Buy, selection preserved')


def stock(p):
    # Change only the captured, offline document. Never touch Shopify inventory.
    p.goto(HOST+CASE)
    q=p.locator
    for name,value in [('model','iPhone 17 Pro'),('colour','Deep Blue'),('cards',1),('packs',1)]:
        q(f'[name={name}][value="{value}"]').evaluate('e=>e.click()')
    for n,state,expected in [(5,'low','Only 5 left. Order soon!'), (6,'limited','Only 6 left. Order soon!'),
            (9,'limited','Only 9 left. Order soon!'), (10,'limited','Only 10 left. Order soon!'),
            (11,'ready','In stock, ready to ship!'), (0,'sold','Sold out'), (1,'low','Only 1 left. Order soon!'),
            (None,'available','Available to order')]:
        p.evaluate("""n=>{
          const form=document.querySelector('#CaseForm'),selected=form.elements.model.value;
          const option=[...form.elements.id.options].find(o=>o.dataset.model===selected&&o.dataset.design==='1'&&o.dataset.pack==='1');
          option.disabled=n===0;
          if(n===null) delete option.dataset.stock; else option.dataset.stock=n;
          form.elements.packs[0].click();
          if (document.querySelector('.stock').dataset.state!=='available') throw Error('previous bundle leaked');
          form.elements.packs[1].click();
        }""",n)
        expect(q('.stock')).to_have_attribute('data-state',state)
        expect(q('.stock')).to_have_text(expected)
        assert q('[name=add]').is_disabled()==(n==0)
        if p.viewport_size['width'] <= 760:
            expect(q('.stock-track')).to_be_hidden()
            assert q('.stock').is_visible() == (state in ('low','limited','sold'))
        else:
            fill=q('.stock-track').evaluate("e=>Math.round(parseFloat(getComputedStyle(e,'::after').width)*100/e.offsetWidth)")
            assert fill==dict(low=5,limited=22,ready=55,sold=0,available=100)[state], (n,state,fill)
    print('PASS',p.context.browser.browser_type.name,'8 stock states and boundaries with bundle switching')


def widget(p):
    p.goto(HOST+'/')
    data='''<script>window.invalidScript=true</script><div class="trustpilot-widget" data-template-id="aaaaaaaaaaaaaaaaaaaaaaaa" data-businessunit-id="bbbbbbbbbbbbbbbbbbbbbbbb" data-style-height="28px" data-locale="en-US"><a href="https://www.trustpilot.com/review/example.com">Trustpilot</a></div>'''
    events=[]
    def mock(route):
        events.append(route.request.url)
        route.fulfill(content_type='application/javascript',body="window.Trustpilot={loadFromElement(box){box.dataset.called='yes'}}")
    p.route('https://widget.trustpilot.com/**',mock)
    for value in ['',data.replace('trustpilot.com','trustpilot.com.example.com'),data]:
        p.evaluate("""v=>{
          const section=document.querySelector('#reviews'), b=document.createElement('div');
          section.querySelector('[data-trustbox]')?.remove();
          b.setAttribute('data-trustbox',v);b.hidden=true;section.append(b);
          section.dispatchEvent(new CustomEvent('shopify:section:load',{bubbles:true}));
        }""",value)
        assert not events and not p.evaluate("window.invalidScript")
    p.locator('#reviews').evaluate("n=>n.scrollIntoView({behavior:'instant'})")
    box=p.locator('.trustpilot-widget')
    expect(box).to_have_attribute('data-called','yes')
    expect(box).to_have_attribute('data-style-height','28px')
    expect(box.locator('a')).to_have_attribute('href','https://www.trustpilot.com/review/example.com')
    assert events==['https://widget.trustpilot.com/bootstrap/v5/tp.widget.bootstrap.min.js']
    print('PASS',p.context.browser.browser_type.name,'blank, invalid and valid widget using local SDK stub, one deferred load')


if __name__=='__main__':
    with sync_playwright() as pw:
        for name in sys.argv[1:] or ['webkit','chromium']:
            b=getattr(pw,name).launch(**({'channel':'chrome'} if name=='chromium' else {}))
            mobile_header(b)
            for w,h in [(320,568),(390,844),(440,956),(820,900),(1440,900)]:
                p=b.new_page(viewport=dict(width=w,height=h),is_mobile=w<761,has_touch=w<761,reduced_motion='reduce')
                p.route('**/*',captured_store)
                navigation(p,w,h)
                if w in (390,1440):
                    stock(p)
                if w==390:
                    widget(p)
                p.close()
            b.close()
