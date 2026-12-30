"""Check the first scroll after a reload and rapid direction changes on captured pages."""
from playwright.sync_api import expect, sync_playwright
from parity import HOST, CASE, captured_store


def check(browser, width, height):
    phone = width <= 760
    page = browser.new_page(viewport=dict(width=width, height=height), is_mobile=phone, has_touch=phone)
    page.set_default_timeout(7500)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.route('**/*', captured_store)
    page.goto(HOST+'/')
    page.reload(wait_until='domcontentloaded')
    page.locator('.hero-phone').evaluate('img=>img.decode()')
    report = page.evaluate("""async()=>{
      const el=s=>document.querySelector(s);
      const box=s=>el(s).getBoundingClientRect();
      const next=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      await next();
      const sections=['.hero-phone','#showcase','.title-block','.media-block','#specs','.how','.reviews','footer'];
      const origin=sections.map(s=>box(s).top+scrollY);
      const firstHeight=box('.hero-phone').height;
      let shift=0, fade=1, scaled=0;
      const stops=[0,80,180,360,...origin.slice(1).map(n=>n-innerHeight*.55),900,210,0];
      for(const top of stops){
        scrollTo({top,behavior:'instant'});
        await next();
        sections.forEach((s,i)=>{
          shift=Math.max(shift,Math.abs(box(s).top+scrollY-origin[i]));
          fade=Math.min(fade,Number(getComputedStyle(el(s)).opacity));
        });
        scaled=Math.max(scaled,Math.abs(box('.hero-phone').height-firstHeight));
      }
      return {shift,fade,scaled};
    }""")
    expect(page.locator('.site-head')).not_to_have_attribute('inert','')
    print(browser.browser_type.name, width, report)
    assert report['shift'] < 1 and report['fade'] == 1 and report['scaled'] < 1, report
    if phone:
        page.goto(HOST+CASE)
        page.locator('.gallery [data-next]').click()
        slide = page.locator('.photo-in-hand')
        expect(slide.locator('canvas')).to_be_visible()
        # The original, full-size canvas is sufficient at every smaller scroll position.
        reused = slide.evaluate("""async slide=>{
          const first=slide.querySelector('canvas');
          for(const top of [80,120,150,200,230,300,390,220,120,0]){
            scrollTo({top,behavior:'instant'});
            await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
            if(slide.querySelector('canvas')!==first) return false;
          }
          return true;
        }""")
        assert reused, 'The same photo was rendered again while scrolling'
    assert not errors,errors
    page.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        for engine in (pw.webkit,pw.chromium):
            browser=engine.launch(**({'channel':'chrome'} if engine==pw.chromium else {}))
            for size in [(390,729),(1440,900)]:
                check(browser,*size)
            browser.close()
