"""Exercise series tabs, the sticky link indicator and carousel direction offline."""
from parity import CASE, HOST, captured_store, expect, sync_playwright


def check(browser, width, reduced):
    phone = width <= 760
    page = browser.new_page(viewport=dict(width=width, height=844), is_mobile=phone, has_touch=phone,
                            reduced_motion='reduce' if reduced else 'no-preference')
    page.set_default_timeout(6000)
    page.route('**/*', captured_store)
    page.goto(HOST+CASE)
    q = page.locator
    expect(q('.steps')).to_be_visible()

    if phone:
        expect(q('.series-picker')).to_be_hidden()
        q('[data-model-picker]').select_option('iPhone 16')
        expect(q('[name=model]:checked')).to_have_value('iPhone 16')
    else:
        trace = page.evaluate("""() => {
          const list = document.querySelector('.model-list');
          return [13, 18, 16].map(series => {
            document.querySelector('[data-series="'+series+'"]').click();
            const fits = [...list.querySelectorAll('label:not([hidden]) input')];
            if (!fits.length || fits.some(el => el.checked || !el.value.startsWith('iPhone '+series)))
              throw Error('Series selection changed the order or displayed the wrong fits');
            return list.getAnimations().map(a => a.effect.getKeyframes()[0].transform);
          });
        }""")
        assert trace == ([[], [], []] if reduced else [
            ['translateX(18px)'], ['translateX(-18px)'], ['translateX(18px)']]), trace
        page.wait_for_function("""() => {
          const group=document.querySelector('.series-picker');
          const style=getComputedStyle(group,'::before');
          const selected=group.querySelector('[aria-pressed=true]');
          const x=new DOMMatrix(style.transform).m41+group.querySelector('button').offsetLeft;
          return selected.dataset.series==='16' && Math.abs(selected.offsetLeft-x)<1 &&
            Math.abs(parseFloat(style.width)-selected.offsetWidth)<1;
        }""")

    for selector in ('.bulletin', '.box-slides', '.gallery'):
        trace = q(selector).evaluate("""async root => {
          const slides = [...root.querySelectorAll('[data-slide]')], frames=[];
          for (const dir of ['prev','next']) {
            root.querySelector('[data-'+dir+']').click();
            const deadline = performance.now()+5000;
            while(root.hasAttribute('aria-busy') && performance.now()<deadline)
              await new Promise(requestAnimationFrame);
            const current = dir==='prev' ? slides.at(-1) : slides[0];
            if (current.hidden || slides.some(s => s!==current && !s.hidden)) throw Error('Wrap failed');
            frames.push(current.getAnimations().map(a => a.effect.getKeyframes()[0].transform.startsWith('translateX(-')));
          }
          return frames;
        }""")
        assert trace == ([[], []] if reduced else [[True], [False]]), (selector, trace)

    for target in ('reviews', 'specs'):
        q('#'+target).evaluate("el=>el.scrollIntoView({block:'start',behavior:'instant'})")
        expect(q('.case-nav-links [aria-current]')).to_have_attribute('href','#'+target)
        page.wait_for_function("""() => {
          const row=document.querySelector('.case-nav-links'), active=row.querySelector('[aria-current]');
          const line=new DOMMatrix(getComputedStyle(row,'::before').transform);
          return Math.abs(active.offsetLeft-line.m41)<1 && Math.abs(active.offsetWidth-line.a)<1;
        }""")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.close()
    print('PASS', browser.browser_type.name, width, 'reduced' if reduced else 'normal')


if __name__ == '__main__':
    with sync_playwright() as pw:
        for engine in (pw.webkit, pw.chromium):
            browser = engine.launch(**({'channel':'chrome'} if engine == pw.chromium else {}))
            for width in (1440, 390):
                for reduced in (False, True):
                    check(browser, width, reduced)
            browser.close()
