"""Verify price labels for every supported finish and bundle without a cart request."""
import csv
import re
from urllib.parse import parse_qs, urlsplit
from parity import CASE, HOST, ROOT, captured_store, expect, serve_capture, sync_playwright

with (ROOT/'data/pristine-cases.csv').open() as source:
    prices = {(v['Option1 Value'], v['Option3 Value']): int(v['Variant Price'])
              for v in csv.DictReader(source) if v['Variant SKU']}
assert len(prices)==256
assert set(prices.values()) == {399,449,499,549,599}


def check_variant_pages(browser, width, height):
    """Simulate a dropped request after Shopify's initial 250 variants."""
    doc = (ROOT/'data/preview/product.html').read_text()
    options = re.findall(r'<option value="\d+" data-design=[^>]+>[^<]*</option>', doc)
    assert len(options) == 256
    first = doc[:doc.index(options[250])]
    last = doc[doc.index(options[-1])+len(options[-1]):]
    overflow = '<select data-variant-page="6">' + ''.join(options[250:]) + '</select>'
    requests = []

    def shop(route):
        query = parse_qs(urlsplit(route.request.url).query)
        if query.get('section_id') == ['case-variants']:
            requests.append(query['page'])
            if len(requests) == 1:
                return route.abort()
            return route.fulfill(content_type='text/html', body=overflow)
        # A saved link includes the selected variant before the overflow page loads.
        selected = options[-1] if 'variant' in query else ''
        return serve_capture(route, product_html=first+selected+last)

    page = browser.new_page(viewport=dict(width=width, height=height), reduced_motion='reduce')
    page.route('**/*', shop)
    page.goto(HOST+CASE)
    q = page.locator
    if width<=760:
        q('[data-model-picker]').select_option('iPhone 13 Pro Max')
    else:
        q('[data-series="13"]').click()
        q('[name=model][value="iPhone 13 Pro Max"]').check()
    for key, value in [('colour','Graphite'), ('cards',2)]:
        q(f'[name="{key}"][value="{value}"]').evaluate('el=>el.click()')
    packs = q('[name=packs][value="3"]')
    expect(packs).to_be_disabled()
    expect(q('[name=add]')).to_be_disabled()
    expect(q('[name=packs][value="1"]')).to_be_enabled()
    q('[data-retry-packs]').click()
    expect(packs).to_be_enabled()
    expect(q('[data-pack-error]')).to_be_hidden()
    q('[name=cards][value="3"]').evaluate('el=>el.click()')
    packs.evaluate('el=>el.click()')
    variant = q('.native-select').input_value()
    assert f'value="{variant}"' in options[-1]
    page.reload()
    expect(q('.native-select option[data-model]')).to_have_count(256)
    expect(q('.native-select')).to_have_value(variant)
    expect(q('.order-price')).to_have_text('HK$599.00')
    expect(q('[name=add]')).to_be_enabled()
    expect(packs).to_be_checked()
    assert requests == [['6'], ['6'], ['6']]
    page.close()
    print('PASS', browser.browser_type.name, width, 'variant retry, saved selection and deduplication')


def run(browser, width, height):
    page=browser.new_page(viewport=dict(width=width,height=height),is_mobile=width<761,
                          has_touch=width<761, reduced_motion='reduce')
    page.route('**/*',captured_store)
    page.goto(HOST+CASE)
    selections=page.evaluate("""()=>{
      const form=document.querySelector('#CaseForm'),f=form.elements,out=[];
      for(const series of form.querySelectorAll('[data-series]')){
        series.click();
        for(const model of form.querySelectorAll('.model-list label:not([hidden]) input')){
          model.click();
          for(const colour of form.querySelectorAll('input[name=colour]')){
            colour.click();
            for(const card of form.querySelectorAll('[name=cards]')){
              card.click();
              for(const pack of form.querySelectorAll('[name=packs]')){
                pack.click();
                const option=f.id.selectedOptions[0];
                const payment = new FormData(form);
                out.push([model.value,colour.value,card.value,pack.value,
                  option.dataset.model,option.dataset.bundle,Number(option.dataset.cost),f.add.disabled,
                  form.querySelector('[data-product-wallet]').hidden,
                  payment.get('id') === option.value, payment.get('properties[iPhone colour]'),
                  payment.get('properties[Card]'), form.querySelector('[data-insert]').hidden,
                  form.querySelector('.bundle-pack').hidden,
                  form.querySelectorAll('.bundle-pack img:not([hidden])').length,
                  form.querySelector('.intro-value [data-price]').textContent,
                  form.querySelector('.order-price').textContent,
                  form.querySelector('[name=add] [data-short]').textContent]);
              }
            }
          }
        }
      }
      return out;
    }""")
    assert len(selections)==len({tuple(r[:4]) for r in selections})==1136
    for model,colour,c,p,*observed in selections:
        parts = [f'Card design {c}'] if c!='0' else []
        if int(p):
            parts.append('Scarlet ex pack' if p=='1' else f'{p} Scarlet ex packs')
        bundle = ' + '.join(parts) or 'Case only'
        price=399+50*((c!='0')+int(p))
        assert prices[model,bundle]==price
        expected=[model,bundle,price*100,False,False,True,colour,'Jirachi ex' if int(c) else None,c=='0',p=='0',int(p),
                  f'${price} HKD',f'HK${price}.00',
                  f'${price}'+(' HKD' if width>760 else '')]
        assert observed==expected,(model,colour,c,p,observed,expected)
    print('PASS',browser.browser_type.name,width,len(selections),'prices, selections and wallet payloads')
    # Simulate an editor replacing one of the three identical starter designs.
    # Moving between designs must never stack charges or retain the old artwork.
    states = page.evaluate("""()=>{
      const form = document.querySelector('#CaseForm');
      const card = form.querySelector('[name=cards][value="2"]');
      card.dataset.name = 'New card & foil';
      card.closest('label').querySelector('img').src += '?new-artwork';
      form.querySelector('[name=packs][value="0"]').click();
      return [2, 1, 0].map(id => {
        form.querySelector('[name=cards][value="'+id+'"]').click();
        const img = document.querySelector('[data-insert]');
        return [new FormData(form).get('properties[Card]'),
                img.hidden ? 'empty' : img.src.endsWith('?new-artwork') ? 'new' : 'original',
                form.querySelector('.order-price').textContent];
      });
    }""")
    assert states == [['New card & foil','new','HK$449.00'],
                      ['Jirachi ex','original','HK$449.00'],
                      [None,'empty','HK$399.00']], states
    page.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        for engine,w,h in [(pw.webkit,390,699),(pw.chromium,1440,900)]:
            b=engine.launch(**({'channel':'chrome'} if engine.name=='chromium' else {}))
            run(b,w,h)
            check_variant_pages(b,w,h)
            b.close()
