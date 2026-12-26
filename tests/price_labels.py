"""Verify price labels for every supported finish and bundle without a cart request."""
import csv
from parity import CASE, HOST, ROOT, captured_store, sync_playwright

with (ROOT/'data/pristine-cases.csv').open() as source:
    prices = {(v['Option1 Value'], v['Option3 Value']): int(v['Variant Price'])
              for v in csv.DictReader(source) if v['Variant SKU']}
assert len(prices)==144
assert set(prices.values()) == {399}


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
    assert len(selections)==len({tuple(r[:4]) for r in selections})==639
    for model,colour,c,p,*observed in selections:
        bundle=f"{c} card{'s' if c!='1' else ''} + {p} pack{'s' if p!='1' else ''}"
        price=prices[model,bundle]
        expected=[model,bundle,price*100,False,False,True,colour,f'${price} HKD',f'HK${price}.00',
                  f'${price}'+(' HKD' if width>760 else '')]
        assert observed==expected,(model,colour,c,p,observed,expected)
    print('PASS',browser.browser_type.name,width,len(selections),'prices, selections and wallet payloads')
    page.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        for engine,w,h in [(pw.webkit,390,699),(pw.chromium,1440,900)]:
            b=engine.launch(**({'channel':'chrome'} if engine.name=='chromium' else {}))
            run(b,w,h)
            b.close()
