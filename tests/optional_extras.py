"""Exercise all sixteen bundles in an isolated Shopify preview cart, without submitting checkout."""
import sys
import time

from playwright.sync_api import expect, sync_playwright

from storefront import CASE, SITE


def check(browser, width, height):
    phone = width <= 760
    page = browser.new_page(viewport=dict(width=width, height=height), is_mobile=phone,
                            has_touch=phone, reduced_motion='reduce')
    page.set_default_timeout(15000)
    q = page.locator
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    # This is a real link to a retired iPhone 17 Pro quantity variant.
    page.goto(SITE + CASE + '?country=HK&pb=0&variant=69668667949378&phone_colour=Deep+Blue',
              wait_until='domcontentloaded')
    expect(q('.steps')).to_be_visible()
    expect(q('[name=model]:checked')).to_have_value('iPhone 17 Pro')
    expect(q('[name=colour]:checked')).to_have_value('Deep Blue')
    expect(q('.addon-options :checked')).to_have_count(0)
    expect(q('[name=add]')).to_be_disabled()
    expect(q('.order-price')).to_have_text('HK$399.00')
    print('PASS', width, 'old link retained model and colour without selecting paid extras')

    def cart():
        response = page.request.get(SITE + '/cart.js')
        assert response.ok
        data = response.json()
        assert data['currency'] == 'HKD'
        return data

    def change(action, button):
        # Bound the write rate on the shared Shopify preview. Never replay a cart write.
        time.sleep(3)
        with page.expect_response(SITE + '/cart/' + action + '.js', timeout=30000) as response:
            button.click()
        assert response.value.ok, (action, response.value.status)
        assert response.value.json()['sections']['bag']

    assert cart()['item_count'] == 0
    for design in range(4):
        for pack in range(4):
            for key, value in [('cards', design), ('packs', pack)]:
                q(f'[name={key}][value="{value}"]').evaluate('el=>el.click()')
            price = 399 + (50 if design else 0) + 50 * pack
            amount = f'HK${price}.00'
            expect(q('.order-price')).to_have_text(amount)
            expect(q('[name=add]')).to_be_enabled()
            chosen = q('.native-select').input_value()
            q('.order-price').evaluate("el=>el.scrollIntoView({block:'center',behavior:'instant'})")
            change('add', q('[name=add]'))
            drawer = q('#BagDrawer')
            row = drawer.locator('.bag-row')
            expect(row).to_have_count(1, timeout=15000)
            expect(row.locator('.line-amount b')).to_have_text(amount)
            expect(row.locator('.case-insert')).to_have_count(int(bool(design)))
            if phone:
                expect(drawer.locator('#DrawerHeading')).to_have_text('Added to Bag')
                expect(drawer.locator('.drawer-full')).to_have_text('View Bag (1)')
                drawer.locator('[data-close]').click()
                q('.case-nav-bag').click()
            expect(drawer.locator('[data-amount]')).to_have_text(amount)
            state = cart()
            assert state['total_price'] == price * 100 and state['item_count'] == 1
            item = state['items'][0]
            assert str(item['variant_id']) == chosen
            assert item['sku'] == f'PC-17P-CL-D{design}P{pack}'
            assert item['properties']['iPhone colour'] == 'Deep Blue'
            assert item['properties'].get('Card') == ('Jirachi ex' if design else None)
            link = row.locator('.line-link').get_attribute('href')
            assert f'variant={chosen}' in link and 'phone_colour=Deep+Blue' in link
            change('change', row.locator('.remove'))
            expect(drawer.locator('.empty-bag')).to_be_visible(timeout=15000)
            drawer.locator('[data-close]').click()
            expect(drawer).to_be_hidden()
            print('PASS', browser.browser_type.name, width, item['sku'], amount)
    assert cart()['item_count'] == 0
    assert not errors, errors
    page.close()


if __name__ == '__main__':
    with sync_playwright() as driver:
        for engine, options, width, height in [(driver.webkit, {}, 390, 844),
                                              (driver.chromium, {'channel': 'chrome'}, 1440, 900)]:
            if sys.argv[1:] and engine.name not in sys.argv[1:]:
                continue
            browser = engine.launch(**options)
            check(browser, width, height)
            browser.close()
