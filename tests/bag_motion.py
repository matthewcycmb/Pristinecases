"""Exercise real bag interactions against intercepted preview HTML, without Shopify writes."""
from parity import CASE, HOST, ROOT, captured_store, expect, serve_capture, sync_playwright


def section(keys):
    bag = (ROOT / 'data/preview/bag-full.html').read_text().replace('asset://', HOST + '/assets/')
    row = bag[bag.index('<article'):bag.index('</article>') + len('</article>')]
    lines = ''.join(row.replace('data-key="sample"', f'data-key="{key}"')
                    .replace('HK$399.00', f'HK${key}.00') for key in keys)
    return bag.replace(row, lines).replace('data-bag="1"', f'data-bag="{len(keys)}"')


def check(browser, width, drawer, reduced=False):
    page = browser.new_page(viewport=dict(width=width, height=844), is_mobile=width <= 760,
                            has_touch=width <= 760, reduced_motion='reduce' if reduced else 'no-preference')
    page.set_default_timeout(6000)
    errors, requests = [], []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.route('**/*', captured_store)
    initial = section([399, 299, 499])
    if drawer:
        page.route(HOST + '/cart?section_id=bag', lambda r: r.fulfill(body=initial))
        page.goto(HOST + CASE)
        page.locator('.utilities [data-open-bag]').click()
    else:
        cart = (ROOT / 'data/preview/cart.html').read_text()
        markup = cart[:cart.index('<div class="bag"')] + initial + '</div>' + cart[cart.index('</main>'):]
        page.route(HOST + CASE, lambda r: serve_capture(r, product_html=markup))
        page.goto(HOST + CASE)

    def respond(route):
        requests.append(route.request.post_data_json)
        if route.request.url.endswith('change.js'):
            route.fulfill(json={'sections': {'bag': section([399, 299])}})
        else:
            route.fulfill(json={'items': [{'key': '499'}], 'sections': {'bag': initial}})

    page.route(HOST + '/cart/*.js', respond)
    bag = page.locator('#BagDrawer .bag' if drawer else '#Main .bag')
    handles = bag.locator('.bag-grip')
    sort = bag.locator('.bag-sort')

    def order():
        return bag.locator('[data-quantity]').evaluate_all('els=>els.map(el=>Number(el.dataset.key))')

    def settle():
        bag.evaluate('el=>Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished))')

    expect(handles).to_have_count(3)
    expect(sort).to_have_count(1)
    flips = sort.evaluate("""button => {
        button.click();
        return [...button.closest('.bag').querySelectorAll('.bag-row')].filter(r => r.getAnimations().length).length;
    }""")
    assert order() == [299, 399, 499] and flips == (0 if reduced else 2), (order(), flips)
    sort.click()
    assert order() == [499, 399, 299]
    settle()
    handles.first.press('ArrowDown')
    assert order() == [399, 499, 299]
    expect(handles.nth(1)).to_be_focused()
    for cancel in (True, False):
        settle()
        handles.first.evaluate("el=>el.scrollIntoView({block:'start',behavior:'instant'})")
        grip = handles.first.bounding_box()
        x, y = grip['x'] + 15, grip['y'] + 20
        travel = bag.locator('.bag-row').first.bounding_box()['height'] * .8
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x, y + travel, steps=5)
        expect(bag.locator('.bag-row').nth(1).locator('[data-quantity]')).to_have_attribute('data-key', '399')
        if cancel:
            page.keyboard.press('Escape')
        page.mouse.up()
        expect(bag.locator('.bag-dragging')).to_have_count(0)
        expect(bag).to_be_visible()
        assert order() == ([399, 499, 299] if cancel else [499, 399, 299])
    assert not requests, requests
    settle()
    if drawer:
        # Use Shopify Liquid's array of pairs as well as the preview's object.
        bag.locator('.bag-row').first.evaluate("""row => {
            const item = JSON.parse(row.dataset.restore);
            item.properties = Object.entries(item.properties);
            row.dataset.restore = JSON.stringify(item);
        }""")
    bag.locator('.remove').first.click()
    expect(handles).to_have_count(2)
    assert requests[0]['id'] == '499' and order() == [399, 299]
    bag.locator('.undo-line button').click()
    expect(handles).to_have_count(3)
    assert requests[1]['items'] == [{'id':69699492512066, 'quantity':1,
                                     'properties':{'iPhone colour':'Silver', 'Card':'Jirachi ex'}}]
    assert order() == [499, 399, 299] and not errors, (order(), errors)
    page.close()
    print('PASS', browser.browser_type.name, width, 'drawer' if drawer else 'full bag', 'sort, drag, keyboard, undo')


if __name__ == '__main__':
    with sync_playwright() as pw:
        webkit = pw.webkit.launch()
        for w, use_drawer in [(390, True), (390, False), (1280, True), (1280, False), (320, True)]:
            check(webkit, w, use_drawer, reduced=w == 320)
        webkit.close()
