"""Check auxiliary mobile controls with tap events in Playwright WebKit."""
from playwright.sync_api import sync_playwright, expect
from storefront import SITE

def check(browser):
    p = browser.new_page(viewport={'width':390,'height':745},has_touch=True,is_mobile=True)
    p.set_default_timeout(10000)
    p.goto(SITE+'/?country=HK&pb=0',wait_until='domcontentloaded')
    def tap(selector):
        p.locator(selector).tap()
        p.wait_for_timeout(400)
    for btn in p.locator('.community .lookbook button').all():
        btn.tap()
        expect(p.locator('#Zoom')).to_be_visible()
        assert btn.locator('img').evaluate('n=>n.src') == p.locator('#Zoom img').evaluate('n=>n.src')
        tap('#Zoom [data-close]')
    print('PASS five homepage photos and zoom controls')
    tap('.hero-action .btn')
    p.wait_for_url('**/products/**')
    p.locator('[data-case]').evaluate("el=>el.decode()")
    p.wait_for_timeout(500)
    tap('[data-open=Menu]')
    tap('#Menu a[href$="#reviews"]')
    p.wait_for_url('**#reviews')
    p.wait_for_timeout(600)
    for dialog in ('SortReviews','FilterReviews'):
        tap(f'[data-open="{dialog}"]')
        tap(f'#{dialog} [data-close]')
        expect(p.locator('#'+dialog)).not_to_be_visible()
    for rating in ('5','4','3','2','1',''):
        tap('[data-open="FilterReviews"]')
        tap(f'[data-filter="{rating}"]')
        expect(p.locator('[data-empty-reviews]')).to_contain_text(rating+'-star' if rating else 'Have a Pristine Phone Case')
    print('PASS rating link, both close buttons and all filter options')
    expect(p.locator('.spotlight>a,.box figcaption')).to_have_count(0)
    tap('.box [data-next]')
    expect(p.locator('.box [data-slide]').nth(1)).to_be_visible()
    tap('.box [data-prev]')
    expect(p.locator('.box [data-slide]').first).to_be_visible()
    for field,value in [('model','iPhone 17 Pro'), ('colour','Deep Blue'), ('cards',1), ('packs',1)]:
        p.locator(f'.{field}-panel').evaluate("e=>e.scrollIntoView({block:'start',behavior:'instant'})")
        tap(f'input[name={field}][value="{value}"]')
    p.locator('.order-summary').evaluate("e=>e.scrollIntoView({block:'start',behavior:'instant'})")
    tap('button[name="add"]')
    expect(p.locator('#BagDrawer [name=checkout]')).to_be_in_viewport()
    tap('.drawer-full')
    expect(p.locator('.page-cart')).to_be_visible()
    tap('.cart-image')
    p.wait_for_url('**/*variant=*')
    p.wait_for_timeout(500)
    expect(p.locator('.purchase [name=add]')).to_be_enabled()
    tap('.navigation a[href="/cart"]')
    tap('#BagDrawer [name=checkout]')
    p.wait_for_load_state('domcontentloaded')
    assert 'preview' in p.title().lower() or 'checkout' in p.url.lower()
    print('PASS builder return, cart item link and drawer checkout handoff')
    p.goto(SITE+'/cart?country=HK&pb=0', wait_until='domcontentloaded')
    if p.locator('.remove').count():
        tap('.remove')
        expect(p.locator('[data-bag]')).to_have_attribute('data-bag','0')
    assert p.request.get(SITE+'/cart.js').json()['item_count']==0
    print('PASS empty cart')
    p.close()

if __name__ == '__main__':
    with sync_playwright() as driver:
        browser=driver.webkit.launch()
        check(browser)
        browser.close()
