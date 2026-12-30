"""Exercise the sticky bag using only the disposable standalone preview cart."""
import os
from pathlib import Path
from desktop import SITE, storefront, sync_playwright, expect


def verify(browser, width, height):
    page = browser.new_page(viewport=dict(width=width, height=height), reduced_motion='reduce' if width == 320 else 'no-preference')
    page.set_default_timeout(6000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    frame = storefront(page)
    q = frame.locator
    drawer = q('#BagDrawer')
    shortcut = q('.case-nav-bag')
    amount = drawer.locator('[data-amount]')
    checkout = drawer.locator('button[name=checkout]')
    rows = drawer.locator('.bag-row')
    close = drawer.locator('[data-close]')
    expect(shortcut).to_be_hidden()
    q('.utilities [data-open-bag]').click()
    expect(drawer.locator('.empty-bag')).to_be_visible()
    expect(checkout).to_have_count(0)
    page.keyboard.press('Escape')
    expect(drawer).to_be_hidden()

    def choose(key, value):
        q(f'input[name="{key}"][value="{value}"]').evaluate('el=>el.click()')

    choose('model', 'iPhone 17 Pro')
    choose('colour', 'Deep Blue')
    choose('cards', 2)
    choose('packs', 1)
    add = q('button[name=add]')
    q('.order-price').evaluate("el=>el.scrollIntoView({behavior:'instant',block:'center'})")

    def add_and_review(count, unit):
        add.click()
        if width <= 760:
            expect(drawer.locator('#DrawerHeading')).to_have_text('Added to Bag')
            expect(rows).to_have_count(1)
            expect(rows.locator('.line-amount b')).to_have_text(f'HK${unit}.00')
            expect(drawer.locator('.drawer-full')).to_have_text(f'View Bag ({count})')
            expect(checkout).to_have_text('Checkout')
            drawer.evaluate("el=>Promise.all(el.getAnimations().map(a=>a.finished))")
            expect(checkout).to_be_in_viewport(ratio=1)
            assert checkout.evaluate("e=>e.form.id==='CartForm' && e.type==='submit'")
            if count==1:
                box = drawer.bounding_box()
                assert abs(box['y']+box['height']-height) <= 1 and box['height']<height*.75, box
                assert drawer.evaluate("e=>e.scrollWidth<=e.clientWidth && e.scrollHeight<=e.clientHeight+1")
                expect(rows.locator('.line-summary')).to_have_text('iPhone 17 Pro · Design 2 · Pack')
                expect(rows).to_contain_text('Deep Blue')
            close.click()
            shortcut.click()
        expect(drawer.locator('#DrawerHeading')).to_have_text('Your bag')
        expect(drawer.locator('.drawer-full')).to_have_text('View full bag')

    add_and_review(1, 399)
    expect(rows).to_have_count(1)
    expect(rows).to_contain_text('Deep Blue')
    expect(rows.locator('.line-summary')).to_have_text('iPhone 17 Pro · Design 2 · Pack')
    expect(amount).to_have_text('HK$399.00')
    expect(checkout).to_be_in_viewport(ratio=1)
    assert checkout.evaluate("el=>el.form.id === 'CartForm' && el.type === 'submit'")
    close.click()
    expect(drawer).to_be_hidden()
    expect(q('[name=colour]:checked')).to_have_value('Deep Blue')
    expect(shortcut).to_be_visible()
    shortcut.click()
    expect(rows).to_have_count(1)
    if width <= 760:
        close.click()
        # Shopify combines an identical add. Show one unit in the sheet and two in the bag.
        add_and_review(2, 399)
        expect(rows.locator('[data-quantity]')).to_have_value('2')
    else:
        rows.locator('[data-quantity]').select_option('2')
    expect(amount).to_have_text('HK$798.00')
    expect(shortcut.locator('[data-count]')).to_have_text('2')
    close.click()

    # Add all remaining bundles for the same model and finish. Equal prices must
    # not merge distinct designs, or a card-only line with a pack-only line.
    rest = [(design, pack) for design in range(4) for pack in range(4) if (design, pack) != (2, 1)]
    for number, (design, packs) in enumerate(rest, start=2):
        choose('cards', design)
        choose('packs', packs)
        price = 299 + (50 if design else 0) + 50 * packs
        add_and_review(number+1, price)
        expect(rows).to_have_count(number)
        expect(rows.last.locator('.line-amount b')).to_have_text(f'HK${price}.00')
        expect(rows.last.locator('.case-insert')).to_have_count(1 if design else 0)
        if packs > 1:
            expect(rows.last.locator('.line-summary')).to_contain_text(f'{packs} Packs')
        if number <= len(rest):
            close.click()
    expect(amount).to_have_text('HK$6,983.00')
    page.wait_for_timeout(310)
    assert drawer.evaluate('el=>el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1')
    assert rows.evaluate_all('els=>els.every(el=>el.scrollWidth<=el.clientWidth+1)')
    before = checkout.bounding_box()
    assert before['y'] > 0 and before['y'] + before['height'] <= height
    if os.environ.get('PRISTINE_SHOTS') and browser.browser_type.name == 'webkit':
        page.screenshot(path=str(Path(os.environ['PRISTINE_SHOTS']) / f'drawer{width}.png'))
    assert drawer.locator('.drawer-items').evaluate('el=>{el.scrollTop=el.scrollHeight;return el.scrollTop>0}')
    assert checkout.bounding_box() == before
    for count in reversed(range(len(rest) + 1)):
        rows.last.locator('.remove').click()
        expect(rows).to_have_count(count)
    expect(drawer.locator('.empty-bag')).to_be_visible()
    expect(shortcut).to_be_hidden()
    expect(checkout).to_have_count(0)
    close.click()
    assert not errors, errors
    page.close()
    print('PASS', browser.browser_type.name, width, height, 'open, escape, add, reopen, quantity, scrolling, pinned checkout and remove')


if __name__ == '__main__':
    assert not SITE, 'Use the local cart only'
    with sync_playwright() as pw:
        for engine in (pw.webkit, pw.chromium):
            browser = engine.launch(**({'channel':'chrome'} if engine == pw.chromium else {}))
            for dims in [(390,844), (320,568), (1440,900), (844,390)]:
                verify(browser, *dims)
            browser.close()
