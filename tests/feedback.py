"""Check scoped storefront motion and input handling on captured Shopify pages."""
from parity import CASE, HOST, captured_store, expect, sync_playwright


def check(browser, width, reduced):
    desktop = width > 760
    page = browser.new_page(viewport={'width':width, 'height':844}, is_mobile=not desktop,
                            has_touch=not desktop, reduced_motion='reduce' if reduced else 'no-preference')
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.route('**/*', captured_store)
    page.goto(HOST + '/')
    q = page.locator
    if desktop:
        search = q('.utilities [data-open="Search"]')
        width_before = search.bounding_box()['width']
        search.hover()
        expect(search).to_have_css('width','102px')
        assert width_before < 60
        button = q('.hero-action a')
        button.hover(position={'x':10,'y':14})
        page.wait_for_timeout(300)
        if page.evaluate("matchMedia('(hover:hover) and (pointer:fine)').matches"):
            active = button.evaluate("el=>el.style.getPropertyValue('--pointer-x')")
            assert bool(active) != reduced, (reduced,active)
        page.mouse.down()
        page.wait_for_timeout(120)
        if not reduced:
            assert float(button.evaluate("e=>getComputedStyle(e).scale")) < 1
        page.mouse.move(2, 2)
        page.mouse.up()
        card = q('.how li').first
        card.hover()
        if not reduced and page.evaluate("matchMedia('(hover:hover) and (pointer:fine)').matches"):
            page.wait_for_function("""()=>document.querySelector('.how li').style.getPropertyValue('--pointer-x')!==''""")
            page.wait_for_function("""()=>getComputedStyle(document.querySelector('.how li'),'::after').opacity==='1'""")
    opener = q('[data-open=Search]' if desktop else '[data-open=Menu]')
    modal = q('#Search' if desktop else '#Menu')
    opener.evaluate("e=>e.scrollIntoView({behavior:'instant',block:'center'})")
    opener.click()
    expect(modal).to_be_visible()
    # Reverse an opening drawer, then immediately reopen with the same trigger.
    page.keyboard.press('Escape')
    opener.evaluate('e=>e.click()')
    expect(modal).to_have_js_property('open',True)
    expect(modal).to_have_css('transform','none')
    page.keyboard.press('Escape')
    expect(modal).to_be_hidden()

    tile = q('[data-piece]').nth(1)
    tile.evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})")
    tile.click()
    expect(q('#piece-title')).to_have_text('Jirachi ex card')
    expect(q('#piece-description')).to_have_text(tile.get_attribute('data-piece'))
    expect(q('#Zoom .btn')).to_have_attribute('href',CASE)
    if reduced:
        assert q('.piece-surface').evaluate('el=>el.getAnimations().length') == 0
    page.keyboard.press('Escape')
    expect(q('#Zoom')).to_be_hidden()
    expect(tile).to_be_focused()
    # Reuse the dialog before the browser fires the previous close event.
    assert q('[data-piece]').evaluate_all("""tiles => tiles.every(tile => {
        tile.click();
        const dialog = document.querySelector('#Zoom');
        const correct = dialog.open && dialog.querySelectorAll('.piece-sheet').length === 1 &&
            dialog.querySelector('#piece-title').textContent === tile.querySelector('img').alt;
        dialog.querySelector('[data-close]').click();
        return correct && !dialog.open && !dialog.querySelector('.piece-sheet');
    })""")
    q('.community [data-zoom]').first.click()
    expect(q('#Zoom')).to_be_visible()
    expect(q('#Zoom .piece-sheet')).to_have_count(0)
    q('#Zoom [data-close]').click()
    expect(q('#Zoom')).to_be_hidden()

    summary = q('.faq summary').first
    summary.evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})")
    old = summary.evaluate("el=>getComputedStyle(el,'::after').backgroundSize")
    summary.click()
    page.wait_for_timeout(310)
    assert summary.evaluate("el=>getComputedStyle(el,'::after').backgroundSize") != old
    summary.click()
    expect(q('.faq details').first).to_have_js_property('open', False)

    page.goto(HOST+CASE)
    samples = q('.specs strong').last.evaluate("""async e=>{
        const readings = [];
        const watcher=new MutationObserver(()=>readings.push(e.querySelector('span')?.textContent));
        watcher.observe(e,{subtree:true,childList:true});
        e.scrollIntoView({block:'center',behavior:'instant'});
        await new Promise(r=>setTimeout(r,850));
        watcher.disconnect();
        return readings;
    }""")
    if reduced:
        assert not samples, samples
    else:
        assert '0' in samples and len(samples)>1, samples
    expect(q('.specs strong')).to_have_text(['2','16'])
    assert not errors, errors
    page.close()
    print('PASS', browser.browser_type.name,width,'reduced' if reduced else 'normal',
          'buttons, cards, drawer reversals, disclosure icon and counters')


if __name__ == '__main__':
    with sync_playwright() as pw:
        for engine in (pw.chromium, pw.webkit):
            browser=engine.launch(**({'channel':'chrome'} if engine == pw.chromium else {}))
            for width in (1440,390):
                for reduced in (False,True):
                    check(browser,width,reduced)
            browser.close()
