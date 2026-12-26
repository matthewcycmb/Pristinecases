"""Check every rendered navigation target, including hash links in dialogs."""
from urllib.parse import urlsplit, urlunsplit
from playwright.sync_api import sync_playwright, expect
from storefront import SITE, CASE


def verify_links(browser):
    page=browser.new_page(viewport={'width':390, 'height':844},has_touch=True,is_mobile=True)
    page.set_default_timeout(12000)
    pages={}
    links=[]
    for path in ['/', CASE, '/cart', '/search?q=pristine&type=product', '/collections/all']:
        url=SITE+path+('&' if '?' in path else '?')+'country=HK&pb=0'
        response=page.goto(url,wait_until='domcontentloaded')
        assert response.ok and 'Liquid error' not in page.locator('body').inner_text(), (path,response.status,page.title())
        if path == CASE:
            # Liquid must retain the query string when returning to a configured case.
            for link in ('#faq', 'footer', '#Menu'):
                expect(page.locator(link + ' a[href="#product"]')).to_have_count(1)
        pages[urlsplit(url).path]=page.content()
        for anchor in page.locator('a[href]').evaluate_all("""els=>els.filter(a=>a.closest('header,main,footer,dialog')).map(a=>[a.textContent.trim(),a.href])"""):
            links.append((path,*anchor))
    targets=set()
    for source, label, url in links:
        parsed=urlsplit(url)
        assert parsed.netloc==urlsplit(SITE).netloc, (source,label,parsed.netloc)
        path=parsed.path
        if path not in pages:
            response=page.request.get(urlunsplit(parsed._replace(fragment='')))
            assert response.ok, (source,label,path,response.status)
            pages[path]=response.text()
        if parsed.fragment:
            assert 'id="'+parsed.fragment+'"' in pages[path], (source,label,url)
        targets.add(path+'#'+parsed.fragment)
    print(len(links),'anchors checked,',len(targets),'distinct page and hash targets')
    print(' '.join(sorted(targets)))
    page.goto(SITE+'/?country=HK&pb=0',wait_until='domcontentloaded')
    page.locator('[data-open="Menu"]').click()
    page.locator('#Menu a[href$="#shipping"]').click()
    expect(page.locator('#shipping')).to_have_attribute('open','')
    page.locator('[data-open=Menu]').click()
    page.locator('#Menu .mobile-links a[href="/"]').click()
    page.locator('.hero-action .btn').click()
    expect(page.locator('#CaseForm')).to_be_visible()
    page.locator('[data-open="Menu"]').click()
    page.locator('#Menu a[href$="#reviews"]').click()
    expect(page.locator('#Menu')).not_to_be_visible()
    page.wait_for_url('**#reviews')
    page.locator('footer a[href$="#contact"]').click()
    expect(page.locator('#ContactForm')).to_be_visible()
    page.locator('#how .btn').click()
    expect(page.locator('#CaseForm')).to_be_visible()
    page.locator('.navigation a[href="/cart"]').click()
    page.locator('.empty-bag .btn').click()
    expect(page.locator('#CaseForm')).to_be_visible()
    page.locator('[data-open="Search"]').click()
    page.locator('#Search .search-hint').click()
    expect(page.locator('#Search')).not_to_be_visible()
    print('Shipping, build, menu, reviews, contact, get yours, empty bag and suggested product links passed')
    page.goto(SITE+'/search?type=product&q=zzzzzzxxxxxyyyyy',wait_until='domcontentloaded')
    page.locator('.results a.text-link').click()
    expect(page.locator('#CaseForm')).to_be_visible()
    r=page.goto(SITE+'/pristine-route-does-not-exist',wait_until='domcontentloaded')
    assert r.status==404
    page.locator('main .btn').click()
    expect(page.locator('.hero')).to_be_visible()
    print('No results and 404 recovery links passed')
    page.close()


if __name__=='__main__':
    with sync_playwright() as driver:
        browser=driver.chromium.launch(channel='chrome')
        verify_links(browser)
        browser.close()
