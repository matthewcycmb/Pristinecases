"""Exercise the published HK dispatch rule, ratings and FAQ on local, sanitized pages."""
from playwright.sync_api import expect
from parity import HOST, CASE, captured_store, sync_playwright


def verify(browser, width, height):
    p = browser.new_page(viewport={'width': width, 'height': height},
                         reduced_motion='reduce', timezone_id='America/Vancouver',
                         is_mobile=width < 761, has_touch=width < 761)
    p.route('**/*', captured_store)
    p.goto(HOST + CASE)
    q = p.locator
    expect(q('.rating-link:visible')).to_have_text('0 reviews')
    expect(q('.rating-link:visible .rating-scale > span:first-child svg')).to_have_count(5)
    expect(q('.reviews [data-stars],.customer-line')).to_have_count(0)
    expect(q('.bulletin a:visible')).to_have_text('Free shipping in Hong Kong · Ships same business day')
    cutoff = ' (order by 4 pm HKT)' if width <= 760 else ''
    expect(q('.shipping')).to_have_text('Ships same business day' + cutoff, use_inner_text=True)
    expect(q('.skip-addon b')).to_have_text(['No, thanks', 'No, thanks'])
    expect(q('[data-surcharge]')).to_have_text(['No extra cost', '+$50', '+$50', '+$50', 'No extra cost', '+$50', '+$100', '+$150'])
    expect(q('.intro-value [data-from]')).not_to_have_attribute('hidden','')
    expect(q('.order-price')).to_have_text('HK$299.00')
    for instant, day in [
        ('2026-12-24T15:59:59+08:00', 'Thu 24 Dec'),
        ('2026-12-24T16:00:00+08:00', 'Mon 28 Dec'),
        ('2026-12-25T09:00:00+08:00', 'Mon 28 Dec'),
        ('2026-12-26T09:00:00+08:00', 'Mon 28 Dec'),
        ('2026-12-31T23:00:00+08:00', 'Mon 4 Jan'),
        ('2027-02-05T16:00:00+08:00', 'Wed 10 Feb'),
        ('2027-03-25T16:01:00+08:00', 'Tue 30 Mar'),
        ('2027-07-01T11:00:00+08:00', 'Fri 2 Jul'),
        ('2027-09-17T16:00:00+08:00', 'Mon 20 Sept'),
        ('2027-12-25T00:01:00+08:00', 'Tue 28 Dec'),
        ('2028-01-03T14:00:00+08:00', None),
    ]:
        dates = p.evaluate("""iso => {
          const original = Date.now;
          Date.now = () => Date.parse(iso);
          document.dispatchEvent(new Event('visibilitychange'));
          Date.now = original;
          return [...document.querySelectorAll('[data-dispatch]')].map(el => el.textContent);
        }""", instant)
        expected = 'Estimated dispatch ' + day if day else '3–5 business days after dispatch'
        assert [text.replace(' Sept', ' Sep') for text in dates] == [expected.replace(' Sept', ' Sep')] * 3, (instant, dates)
    search = q('#faq input')
    for term, count in [('  UNused  ', 1), ('299', 1), ('349', 1), ('3 packs', 1), ('499', 1),
                        ('599', 0), ('faulty', 1), ('wrong item', 1), ('guest', 1), ('not-a-result', 0)]:
        search.fill(term)
        expect(q('#faq details:visible')).to_have_count(count)
    expect(q('.faq-status')).to_contain_text('No matches')
    q('.faq-search button').click()
    expect(q('#faq details:visible')).to_have_count(8)
    expect(q('#faq a[href*="refund-policy"]')).to_have_attribute('href', '/policies/refund-policy')
    # Use two test-only entries in this isolated document, never submit a review.
    p.evaluate("""() => {
      const section = document.querySelector('#reviews');
      for (const star of [5,4]) {
        const node=document.createElement('article');
        node.dataset.stars=star;
        section.append(node);
      }
      section.parentNode.dispatchEvent(new Event('shopify:section:load', {bubbles:true}));
    }""")
    expect(q('.rating-link:visible [data-average]')).to_have_text('4.5/5 from 2 reviews')
    assert q('.rating-link:visible').evaluate("el=>el.style.getPropertyValue('--rating')") == '90%'
    print('PASS', browser.browser_type.name, width, '11 dispatch boundaries, FAQ, rating states, bundle pricing')
    p.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        for engine, width, height in [(pw.webkit, 320, 568), (pw.chromium, 1440, 900)]:
            b = engine.launch(**({'channel':'chrome'} if engine.name=='chromium' else {}))
            verify(b, width, height)
            b.close()
