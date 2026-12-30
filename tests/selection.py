"""Exercise the ordered choices on the captured store without contacting Shopify."""
from pathlib import Path
import os
from playwright.sync_api import expect
from parity import CASE, HOST, captured_store, sync_playwright


def verify(browser, width, height):
    mobile = width <= 760
    page = browser.new_page(viewport=dict(width=width, height=height), is_mobile=mobile,
                            has_touch=mobile, reduced_motion='reduce' if width == 320 else 'no-preference')
    page.set_default_timeout(6500)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.route('**/*', captured_store)
    # Record a submit synchronously, without leaving the test page.
    page.add_init_script("""{
        const fetch = window.fetch;
        window.lines = [];
        window.fetch = (url,options) => {
          if (!String(url).endsWith('/cart/add.js')) return fetch(url,options);
          lines.push(JSON.parse(options.body).items[0]);
          const response = new Response('{"description":"Local cart test"}',{status:422});
          if (window.holdCart) return new Promise(resolve=>window.releaseCart=()=>resolve(response));
          return Promise.resolve(response);
        };
    }""")
    q = page.locator
    page.goto(HOST + CASE + '?country=HK')
    expect(q('.steps')).to_be_visible()
    submit = q('[name=add]')
    inline = q('[data-inline-add]')
    picker = q('[data-model-picker]')
    wallet = q('[data-product-wallet]')
    # Reserve the native checkout element's height without loading a payment provider.
    page.add_style_tag(content='[data-product-wallet]{min-height:46px}')
    panels = q('.steps fieldset')

    def state(count):
        assert panels.evaluate_all('els=>els.map(e=>e.disabled)') == [i > count for i in range(4)]
        assert q('[data-step-link]').evaluate_all('els=>els.map(e=>e.disabled)') == [i > count for i in range(5)]
        expect(q('.steps input:checked')).to_have_count(count)
        payload = q('#CaseForm').evaluate('form=>Object.fromEntries(new FormData(form))')
        if count == 4:
            expect(submit).to_be_enabled()
            if mobile:
                expect(inline).to_be_visible()
            else:
                expect(inline).to_be_hidden()
            expect(q('.configuration')).to_be_visible()
            expect(wallet).not_to_have_attribute('hidden','')
            assert payload['id'] == q('.native-select').input_value()
            assert payload['properties[iPhone colour]'] == q('[name=colour]:checked').input_value()
            return
        expect(wallet).to_be_hidden()
        expect(inline).to_be_hidden()
        assert 'id' not in payload and 'properties[iPhone colour]' not in payload
        expect(submit).to_be_disabled()
        expect(q('.configuration')).to_be_hidden()
        expect(q('.native-select')).to_have_value('')
        # Even calling click() on a disabled radio must not fill in later choices.
        q('fieldset:disabled input').evaluate_all('els=>els.forEach(el=>el.click())')
        expect(q('.steps input:checked')).to_have_count(count)
        page.evaluate("document.querySelector('#CaseForm').requestSubmit()")
        assert page.evaluate('lines') == []
        expect(panels.nth(count)).to_have_css('opacity', '1')

    def jump(panel):
        panel.evaluate("el=>el.scrollIntoView({block:innerWidth<=760?'start':'center',behavior:'instant'})")
        page.wait_for_timeout(400)

    def snap(name):
        if os.environ.get('PRISTINE_SHOTS'):
            page.screenshot(path=str(Path(os.environ['PRISTINE_SHOTS']) / f'{name}-{width}.png'))

    def choose(name, value):
        radio = q(f'input[name="{name}"][value="{value}"]')
        expect(radio).to_be_enabled()
        if mobile and name == 'model':
            picker.select_option(value)
        else:
            radio.tap() if mobile else radio.click()
        expect(radio).to_be_checked()

    state(0)
    jump(panels.nth(2))
    assert float(panels.nth(2).evaluate('e=>getComputedStyle(e).opacity')) < .6
    snap('cards-locked')
    bounds = q('.cards-panel label').first.bounding_box()
    point = (bounds['x'] + bounds['width']/2, bounds['y'] + bounds['height']/2)
    (page.touchscreen.tap if mobile else page.mouse.click)(*point)
    q('.cards-panel input').first.evaluate("el=>el.focus()")
    expect(q('.cards-panel input').first).not_to_be_focused()
    state(0)
    q('.case-nav-buy').click()
    expect(picker if mobile else q('.model-list label:not([hidden]) input').first).to_be_focused()
    jump(panels.first)
    if mobile:
        expect(q('.series-picker, .model-list').first).to_be_hidden()
        assert picker.evaluate('e=>Array.from(e.options).slice(1).map(o=>o.value)') == q('[name=model]:enabled').evaluate_all('rs=>rs.map(r=>r.value)')
    else:
        q('[data-series="16"]').click()
    state(0)
    choose('model', 'iPhone 16')
    state(1)
    jump(panels.nth(1))
    choose('colour','Pink')
    state(2)
    jump(panels.nth(2))
    snap('cards-active')
    choose('cards', '2')
    state(3)
    jump(q('#case-order'))
    expect(q('[data-next-choice]')).to_have_text('Choose packs or skip')
    q('[data-next-choice]').click()
    expect(q('[name=packs]').first).to_be_focused()
    jump(panels.nth(3))
    if mobile:
        choose('packs', '1')
    else:
        # Keyboard users can move through the freshly unlocked radio group.
        page.keyboard.press('Space')
        page.keyboard.press('ArrowRight')
        expect(q('[name=packs][value="1"]')).to_be_checked()
    state(4)
    page.wait_for_function("""new URL(location.href).searchParams.get('variant') ===
        document.querySelector('.native-select').value && location.search.includes('phone_colour=Pink')""")
    saved = page.url
    selected = q('.native-select').input_value()
    expect(q('[data-selection]')).to_have_text('iPhone 16 · Pink · Card design 2 + Scarlet ex pack')
    jump(q('#case-order'))
    if mobile and wallet.bounding_box()['y']+46 > q('.order-actions').bounding_box()['y']:
        jump(q('.order-price'))
    add, express, shipping = [el.bounding_box() for el in (submit, wallet, q('.order-actions .shipping'))]
    if mobile:
        second = inline.bounding_box()
        assert abs(second['width']-express['width'])<1 and second['height']>=46
        assert 0 < express['y']-second['y']-second['height'] <= 12
        assert express['y']+express['height']<=shipping['y']
        assert shipping['y'] + shipping['height'] <= add['y']
        assert not wallet.evaluate("el => !!el.closest('.order-actions')")
    else:
        assert 0 <= express['y'] - add['y'] - add['height'] <= 12
        assert express['y'] + express['height'] <= shipping['y'] + 1
    assert abs(express['width'] - add['width']) < 1
    snap('complete')
    jump(panels.first)
    choose('model','iPhone 16 Pro')
    state(1)
    page.wait_for_function("!location.search.includes('variant=') && !location.search.includes('phone_colour=')")
    assert 'country=HK' in page.url
    if mobile:
        choose('model','iPhone 17 Pro')
        state(1)
    else:
        q('[data-series="17"]').click()
        state(0)
    for suffix in ['','&phone_colour=NoSuchColor']:
        page.goto(HOST + CASE + '?variant=' + selected + suffix)
        expect(q('.steps')).to_be_visible()
        state(0)
    # The previous quantity variant still resolves the fit and finish, without buying extras.
    page.goto(HOST + CASE + '?variant=69668667949378&phone_colour=Deep+Blue')
    expect(q('.steps')).to_be_visible()
    state(2)
    expect(q('[name=model]:checked')).to_have_value('iPhone 17 Pro')
    expect(q('[name=colour]:checked')).to_have_value('Deep Blue')
    expect(q('.order-price')).to_have_text('HK$299.00')
    page.goto(saved)
    expect(q('.steps')).to_be_visible()
    state(4)
    expect(q('[data-review-finish]')).to_have_text('Pink')
    expect(picker).to_have_value('iPhone 16')
    jump(q('#case-order'))
    (inline if mobile else submit).click()
    assert page.evaluate('lines') == [dict(id=int(selected), quantity=1, properties={'iPhone colour':'Pink','Card':'Jirachi ex'})]
    expect(submit).to_be_enabled()
    page.evaluate('window.holdCart=true')
    submit.click()
    expect(submit).to_be_disabled()
    expect(inline).to_be_disabled()
    inline.evaluate('el=>el.click()')
    assert len(page.evaluate('lines')) == 2
    q('[name=model][value="iPhone 16 Pro"]').evaluate('el=>el.click()')
    page.evaluate('window.releaseCart()')
    expect(q('[data-error]')).to_be_visible()
    expect(submit).to_be_disabled()
    expect(q('.steps input:checked')).to_have_count(1)
    assert not errors, errors
    page.close()
    print('PASS', browser.browser_type.name, width, 'ordered choices, reset, saved link, wallet placement, variant, colour and cart line')


if __name__ == '__main__':
    with sync_playwright() as pw:
        for engine in (pw.webkit, pw.chromium):
            browser=engine.launch(**({'channel':'chrome'} if engine==pw.chromium else {}))
            for width,height in [(390,844),(1440,900),(320,568)]:
                verify(browser,width,height)
            browser.close()
