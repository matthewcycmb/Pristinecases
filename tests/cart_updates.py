"""Hold cart responses locally to check stale totals, retries and failed adds."""
from playwright.sync_api import expect, sync_playwright
from parity import CASE, HOST, ROOT, captured_store


def check(browser, width):
    page = browser.new_page(viewport={'width': width, 'height': 844}, is_mobile=width < 761,
                            has_touch=width < 761, reduced_motion='reduce')
    page.set_default_timeout(6000)
    page.route('**/*', captured_store)
    requests = []
    page.route(HOST + '/cart/*.js', lambda route: requests.append(route))

    def pending():
        # Playwright can announce the request before it dispatches the route.
        for _ in range(150):
            if requests:
                break
            page.wait_for_timeout(10)
        assert len(requests) == 1
        return requests.pop()

    page.goto(HOST + CASE)
    q = page.locator
    bag = (ROOT / 'data/preview/bag-full.html').read_text().replace('asset://', HOST + '/assets/')
    # The full bag uses a checkout button at each end of the form.
    page.locator('#Main').evaluate('(m,html)=>m.innerHTML=html', bag)
    page.locator('.bag-buttons').evaluate("""el=>el.insertAdjacentHTML('beforeend',
            '<div data-express><shopify-accelerated-checkout-cart></shopify-accelerated-checkout-cart></div>')""")
    quantity = q('[data-quantity]')
    with page.expect_request('**/cart/change.js'):
        quantity.select_option('2')
    expect(q('#CartForm')).to_have_js_property('inert', True)
    expect(q('[name=checkout]:enabled')).to_have_count(0)
    expect(q('[data-express]')).to_have_count(1)
    update = pending()
    assert update.request.post_data_json['quantity'] == 2
    update.fulfill(status=422, json={'description': 'Only one left.'})
    expect(q('[data-bag-error]')).to_have_text('Only one left.')
    expect(quantity).to_have_value('1')
    expect(q('#CartForm')).to_have_js_property('inert', False)
    expect(q('[name=checkout]:enabled')).to_have_count(2)
    expect(q('.bag-total')).to_contain_text('399')
    with page.expect_request('**/cart/change.js'):
        quantity.select_option('2')
    changed = (bag.replace('399.00', '798.00')
               .replace('data-bag="1"', 'data-bag="2"')
               .replace('data-current="1"', 'data-current="2"')
               .replace('value="1" selected=""', 'value="1"')
               .replace('value="2">2</option>', 'value="2" selected="">2</option>'))
    pending().fulfill(json={'sections': {'bag': changed}})
    expect(q('.bag-total')).to_contain_text('798')
    expect(quantity).to_have_value('2')
    expect(quantity).to_be_enabled()
    expect(q('[data-bag-error]')).to_be_hidden()
    expect(q('[name=checkout]:enabled')).to_have_count(2)

    # A busy preview may return an HTML rate limit page instead of a cart.
    with page.expect_request('**/cart/change.js'):
        q('.remove').click()
    remove = pending()
    assert remove.request.post_data_json['quantity'] == 0
    remove.fulfill(status=429, content_type='text/html', body='Too many requests')
    expect(q('[data-bag-error]')).to_contain_text('try again')
    expect(q('.bag-total')).to_contain_text('798')
    expect(quantity).to_have_value('2')
    expect(q('#CartForm')).to_have_js_property('inert', False)
    assert not requests

    page.reload()
    for name, value in [('model', 'iPhone 17 Pro'), ('colour', 'Silver'), ('cards', 1), ('packs', 1)]:
        q(f'input[name="{name}"][value="{value}"]').evaluate('e=>e.click()')
    add = q('[name=add]')
    with page.expect_request('**/cart/add.js'):
        add.evaluate('e=>{e.click();e.click()}')
    expect(add).to_be_disabled()
    expect(q('[data-add-label]')).to_have_text('Adding…')
    pending().fulfill(status=503, content_type='text/html', body='<h1>Unavailable</h1>')
    expect(q('[data-error]')).to_contain_text('try again')
    expect(add).to_be_enabled()
    expect(q('[data-add-label]')).to_have_text('Add to Bag')
    assert not requests
    expect(q('#BagDrawer')).to_be_hidden()
    expect(q('[name=colour]:checked')).to_have_value('Silver')

    # A shopper can remove both paid extras before trying again. Only the updated
    # variant may be sent, even if the previous line included a named card.
    for name in ('cards', 'packs'):
        q(f'input[name="{name}"][value="0"]').evaluate('e=>e.click()')
    expect(q('.order-price')).to_have_text('HK$299.00')
    selected = int(q('.native-select').input_value())
    with page.expect_request('**/cart/add.js'):
        add.click()
    retry = pending()
    assert retry.request.post_data_json['items'] == [
        {'id': selected, 'quantity': 1, 'properties': {'iPhone colour': 'Silver'}}
    ]
    retry.fulfill(status=429, content_type='text/html', body='Too many requests')
    expect(q('[data-error]')).to_contain_text('try again')
    expect(add).to_be_enabled()
    expect(q('.order-price')).to_have_text('HK$299.00')
    assert not requests
    page.close()
    print('PASS', browser.browser_type.name, width, 'checkout lock, retry, double click, rate limit and removing extras')


if __name__ == '__main__':
    with sync_playwright() as pw:
        for engine in (pw.chromium, pw.webkit):
            browser = engine.launch(**({'channel': 'chrome'} if engine == pw.chromium else {}))
            for width in (390, 1440):
                check(browser, width)
            browser.close()
