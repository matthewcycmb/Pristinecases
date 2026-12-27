"""Check the captured storefront at each iPhone size in both orientations."""
import re
import sys

from parity import CASE, HOST, ROOT, captured_store, sync_playwright


SIZES = [(int(w), int(h)) for w, h in re.findall(
    r'<option value="(\d+),(\d+)"',
    (ROOT/'theme/templates/index.mobile-preview.liquid').read_text())]
# Include the usable viewport with the Safari toolbar expanded on short screens.
SIZES += [(320, 454), (375, 547), (375, 635), (393, 707), (402, 729),
          (414, 621), (414, 751), (428, 781), (430, 787), (440, 811)]


def run(browser):
    errors = []
    page = browser.new_page(viewport={'width':390,'height':844}, is_mobile=True,
                            has_touch=True, reduced_motion='reduce')
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.route('**/*',captured_store)
    pages = ['/', CASE, '/cart']
    for path in pages:
        if path == '/cart':
            page.goto(HOST+'/')
            bag = (ROOT/'data/preview/bag-full.html').read_text()
            page.locator('main').evaluate('(el, html)=>el.innerHTML=html',bag.replace('asset://',HOST+'/assets/'))
        else:
            page.goto(HOST+path)
        if path==CASE:
            # Model the two separate parts Shopify inserts into the product form.
            page.locator('[data-product-wallet]').evaluate("""el=>el.innerHTML =
              '<button type="button" style="height:46px">Wallet</button>' +
              '<div slot="more-options"><a class="shopify-payment-button__more-options">More payment options</a></div>'""")
            assert page.locator('.steps input:checked').count()==0
            for name,value in [('model','iPhone 17 Pro'),('colour','Deep Blue'),('cards',1),('packs',3)]:
                page.locator(f'[name={name}][value="{value}"]').evaluate('el=>el.click()')
            assert page.locator('[name=add]').is_enabled()
        page.evaluate('document.fonts.ready')
        for w,h in SIZES + [(h,w) for w,h in SIZES]:
            page.set_viewport_size(dict(width=w,height=h))
            page.evaluate('scrollTo({top:0,behavior:"instant"})')
            # A scroll or resize schedules the sticky frame update on the next paint.
            page.evaluate("""() => new Promise(done=>requestAnimationFrame(()=>
                requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))""")
            issues = page.evaluate("""path=>{
              const q=s=>document.querySelector(s), rect=s=>q(s).getBoundingClientRect(),
                fails=[], w=innerWidth, h=innerHeight;
              function fits(s){
                const r=rect(s);
                if(r.width<1 || r.x<-.5 || r.right>w+.5) fails.push([s,'bounds',r.x,r.right]);
              }
              function line(s){
                const e=q(s),c=getComputedStyle(e);
                const height=e.clientHeight - parseFloat(c.paddingBlockStart) - parseFloat(c.paddingBlockEnd);
                if(height>Math.ceil(parseFloat(c.lineHeight))+1 || e.scrollWidth>e.clientWidth+1) fails.push([s,'wrap',height]);
              }
              if(document.documentElement.scrollWidth>w) fails.push(['overflow',document.documentElement.scrollWidth]);
              if(q('.icon-heart,[data-save-case],[data-saved-link],[data-save-status]')) fails.push(['save control']);
              if(path==='/'){
                for(const s of ['h1','.hero-copy p','.starting-price','.hero-action a']){fits(s);line(s)}
                const r=rect('.hero-phone');
                // The outer 3.5% of each side of the lineup SVG is transparent.
                if (Math.abs(r.x+r.width/2-w/2)>1 || r.x+r.width*.035<-1 || r.right-r.width*.035>w+1 ||
                    Math.abs(r.height*1.4-r.width)>1)
                  fails.push(['phone bounds',r.x,r.width,r.height]);
                if (r.top<rect('.hero-copy').bottom-1 || r.bottom>rect('.hero-action').top+1)
                  fails.push(['phone overlap',r.top,r.bottom]);
                if(w<h && rect('.starting-price').bottom>h+1) fails.push(['price below fold',rect('.starting-price').bottom]);
              }else if(path==='/cart'){
                for(const s of ['.bag-title, [data-bag-title]', '.bag-total','.bag-buttons .btn','.remove','[data-quantity]']) fits(s);
                if(w<=760) line('.line-summary');
              }else{
                for(const s of ['.gallery-stage','.gallery .slide-nav','.series-picker','.model-list','.colour-list','.cards-panel','.packs-panel','.order-price','[name=add]']) fits(s);
                if(w<=760) line('.case-title');
                const bar=q('.order-actions'), style=getComputedStyle(bar);
                if (rect('[slot="more-options"]').height) fails.push(['extra payment options visible']);
                if (w<=760 && (bar.contains(q('[data-product-wallet]')) || rect('.shipping').bottom>rect('[name=add]').top))
                  fails.push(['sticky actions']);
                const available=style.display==='contents' ? rect('.order-summary').width :
                  bar.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
                if(Math.abs(rect('[name=add]').width-available)>1) fails.push(['button width',rect('[name=add]').width,available]);
                const sticky=getComputedStyle(q('.gallery')).position==='sticky';
                for(const s of ['.series-picker button','.model-list input:checked','.colour-list input:checked','.cards-panel input:checked','.packs-panel input:checked','[name=add]','[data-product-wallet]']){
                  const el=q(s),top=rect('.case-nav').height + (w<=760 && sticky ? rect('.gallery').height : 0);
                  const bottom=w<=760&&!bar.contains(el)?rect('.order-actions').height:0;
                  const r=el.getBoundingClientRect();
                  scrollBy({top:r.top+r.height/2-(top+h-bottom)/2,behavior:'instant'});
                  const b=rect(s), x=b.x+b.width/2, y=b.y+b.height/2;
                  if (!el.contains(document.elementFromPoint(x,y))) fails.push([s,'hit',Math.round(y)]);
                }
              }
              return fails;
            }""",path)
            if issues:
                errors.append((path,w,h,issues))
                print('FAIL',path,w,h,issues,flush=True)
        print(browser.browser_type.name, path, len(SIZES)*2, 'layouts checked',flush=True)
    page.close()
    assert not errors, errors[:3]
    print('PASS',browser.browser_type.name,len(SIZES)*2*len(pages),'page layouts')


if __name__ == '__main__':
    with sync_playwright() as pw:
        for name in sys.argv[1:] or ['webkit','chromium']:
            browser=getattr(pw,name).launch(**({'channel':'chrome'} if name=='chromium' else {}))
            run(browser)
            browser.close()
