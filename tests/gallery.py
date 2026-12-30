"""Exercise the mobile scroll boundary and gallery framing on captured Shopify pages."""
from playwright.sync_api import sync_playwright, expect
from parity import HOST, CASE, captured_store


def check_phone_art(browser):
    page = browser.new_page()
    page.route('**/*', captured_store)
    page.goto(HOST+CASE)
    # Sample the phone rim and the transparent space beneath it for each finish.
    results = page.locator('[data-phones]').evaluate("""async el=>{
      const files=JSON.parse(el.textContent).flatMap(model=>model.colors.map(c=>c.file));
      const canvas=document.createElement('canvas');
      canvas.width=400;
      canvas.height=400;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      const errors=[];
      for(const file of files){
        const img=new Image();
        img.src=file;
        await img.decode();
        ctx.clearRect(0,0,400,400);
        ctx.drawImage(img,0,0,400,400);
        const bottom=ctx.getImageData(0,380,400,20).data;
        if(!ctx.getImageData(200,374,1,1).data[3] || bottom.some((v,i)=>i%4===3 && v))
          errors.push(file);
      }
      return [new Set(files).size,errors];
    }""")
    assert results==[71,[]],results
    print('PASS', browser.browser_type.name, results[0], 'phones with clear lower margins')
    page.close()


def check(browser, width, height):
    mobile = width <= 760
    page = browser.new_page(viewport=dict(width=width, height=height), has_touch=mobile,
                            is_mobile=mobile, reduced_motion='reduce')
    page.route('**/*', captured_store)
    page.set_default_timeout(10000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    q = page.locator
    page.goto(HOST+'/')
    expect(q('.hero img')).to_have_count(1)
    phone = q('.hero-phone')
    phone.evaluate('img=>img.decode()')
    expect(phone).to_have_css('filter','none')
    assert phone.evaluate("""(img,mobile)=>{
      const r=img.getBoundingClientRect();
      const ratio=mobile ? .5 : 1.4;
      const file=mobile ? '/pristine-single.svg' : '/pristine-lineup.svg';
      return new URL(img.currentSrc).pathname.endsWith(file)
        && img.naturalHeight>0 && Math.abs(img.naturalWidth-img.naturalHeight*ratio)<=1.4
        && Math.abs(r.width-ratio*r.height)<1 && Math.abs(r.x+r.width/2-innerWidth/2)<1;
    }""",mobile), (width,height)
    expect(q('.site-head .wordmark,#Menu .wordmark,.community-link,#contact .kicker')).to_have_count(0)
    expect(q('#contact h2+p br')).to_have_count(1)
    expect(q('#hero-heading')).to_have_text('Pristine Phone Case')
    expect(q('#hero-heading')).to_have_css('font-weight','600')
    assert q('#hero-heading').evaluate("""e=>{
      const style=getComputedStyle(e);
      return Math.abs(parseFloat(style.letterSpacing)/parseFloat(style.fontSize)+.023)<.001 && e.clientHeight<1.1*parseFloat(style.lineHeight);
    }""")
    assert phone.evaluate("""async (img,count)=>{
      const source=await (await fetch(img.currentSrc)).text();
      return source.split('href="#insert"').length-1===count && source.split('data:image/webp').length===2
        && source.includes('id="silver-rounded"');
    }""",1 if mobile else 3)
    headline = q('.hero-copy p')
    expect(headline).to_have_text('Your favourite cards. On display.')
    expect(headline.locator('strong')).to_have_text('Your favourite cards.')
    expect(headline.locator('strong')).to_have_css('font-weight','560')
    expect(headline).to_have_css('color','rgb(29, 29, 31)')
    expect(headline.locator('span')).to_have_css('font-weight','560')
    if width==1440 and height<=740:
        expect(headline).to_have_css('font-size','23px')
    assert headline.evaluate("""e=>{
      const style=getComputedStyle(e);
      return Math.abs(parseFloat(style.letterSpacing)/parseFloat(style.fontSize)+.027)<.001
        && parseFloat(style.marginTop)<=5;
    }""")
    expect(headline.locator('span')).to_have_text('On display.')
    expect(headline.locator('span')).to_have_css('color','rgb(134, 134, 139)')
    assert headline.evaluate('e=>Math.round(e.clientHeight/parseFloat(getComputedStyle(e).lineHeight))') == 1
    gap = q('.hero-art').bounding_box()['y'] - headline.bounding_box()['y'] - headline.bounding_box()['height']
    assert gap >= (17.9 if mobile else 21.9), (width, height, gap)
    if width <= 950:
        q('[data-open="Menu"]').click()
        expect(q('#Menu h2')).to_have_text('Pristine')
        q('#Menu [data-close]').click()
        expect(q('#Menu')).to_be_hidden()
    expect(q('.media-block img')).to_have_count(2)
    expect(q('.media-block :is(a,button,h3)')).to_have_count(0)
    expect(q('#highlights-heading')).to_have_text('Showoff your best card.')
    expect(q('.hero')).to_have_css('background-color','rgb(255, 255, 255)')
    expect(q('.hero')).to_have_css('background-image','none')
    assert q('.hero-art').evaluate("el=>getComputedStyle(el,'::before').backgroundImage==='none'")
    expect(q('.hero .starting-price')).to_have_text('From $399 HKD')
    expect(q('.hero a, .hero button')).to_have_count(1)
    expect(q('.hero-action a')).to_have_css('background-color','rgb(0, 0, 0)')
    expect(q('.hero-action a')).to_have_text('Buy')
    price,buy = (q('.hero-action > '+item).bounding_box() for item in ['.starting-price','.btn'])
    assert buy['y'] + buy['height'] < price['y']
    assert abs(price['x']+price['width']/2-buy['x']-buy['width']/2)<1
    if not mobile:
        # Measure the centre phone’s visible rim inside the transparent SVG.
        phone_bottom = phone.evaluate("""img=>{
          const c=document.createElement('canvas');
          c.width=img.naturalWidth;
          c.height=img.naturalHeight;
          const ctx=c.getContext('2d');
          ctx.drawImage(img,0,0);
          const pixels=ctx.getImageData(c.width/2,0,1,c.height).data;
          let y=c.height;
          while(y && pixels[y*4-1]===0) y--;
          const r=img.getBoundingClientRect();
          return r.top+r.height*y/c.height;
        }""")
        assert 37 <= buy['y'] - phone_bottom <= 52, (width, height, buy['y'] - phone_bottom)
        # Keep the artwork prominent even with the new gap on short laptop screens.
        min_height = {(1440,603):269, (1440,659):315, (1440,920):535}.get((width,height))
        if min_height:
            assert phone.bounding_box()['height'] >= min_height
        gap_below_price = q('.showcase').bounding_box()['y'] - (price['y'] + price['height'])
        assert 58 <= gap_below_price <= 71, (width, height, gap_below_price)
    expect(q('#bundle-heading')).to_have_text('Make it yours.')
    expect(q('.bundle-items img')).to_have_count(3)
    expect(q('.bundle-items')).to_have_text('')
    tiles = q('.bundle-items button').evaluate_all("els=>els.map(e=>e.getBoundingClientRect().toJSON())")
    for previous, tile in zip(tiles, tiles[1:]):
        if mobile:
            assert tile['top']>previous['bottom'] and tile['left']==previous['left']
            assert tile['width']>=width-44 and tile['height']>height/2
        else:
            assert tile['left']>previous['right'] and tile['top']==previous['top']
    expect(q('.watch,#Video,.title-block :is(p,a)')).to_have_count(0)
    def single_line(selector):
        heading = q(selector)
        expect(heading).to_have_text('Your Collection, Showcased.')
        assert heading.evaluate('e=>e.clientHeight<1.1*parseFloat(getComputedStyle(e).lineHeight) && e.scrollWidth<=e.clientWidth+1')
    single_line('#community-heading')
    assert page.evaluate('document.documentElement.scrollWidth==innerWidth')
    if height >= 568:
        expect(q('.hero .btn')).to_be_in_viewport(ratio=1)
        expect(q('.hero .starting-price')).to_be_in_viewport(ratio=1)
    q('.hero-action .btn').click()
    page.wait_for_url(HOST+CASE)
    q('[data-case]').evaluate('i=>i.decode()')
    expect(q('[data-case]')).to_have_css('filter','none')
    expect(q('.gallery [data-slide]')).to_have_count(4)
    expect(q('.gallery [data-index]')).to_have_count(4)
    expect(q('.gallery .photo-jirachi, .gallery .photo-booster')).to_have_count(0)
    expect(q('.model-list [data-size], .model-list svg, [data-review-size]')).to_have_count(0)
    expect(q('.steps input:checked')).to_have_count(0)
    expect(q('[name=add]')).to_be_disabled()
    for field,value in [('model','iPhone 17 Pro'), ('colour','Deep Blue'), ('cards',1), ('packs',1)]:
        q(f'[name="{field}"][value="{value}"]').evaluate('el=>el.click()')
    expect(q('[name=add]')).to_be_enabled()
    if mobile:
        expect(q('[data-model-picker]')).to_have_value('iPhone 17 Pro')
    else:
        expect(q('.model-list label:has(:checked)')).not_to_have_css('box-shadow','none')
    expect(q('.steps legend')).to_have_text(['Model. Choose your iPhone.', 'Color. Pick your color.',
                                           'Cards. Choose your favorite.', 'Packs. Choose how many.'])
    expect(q('.specs')).to_be_visible()
    expect(q('.specs strong')).to_have_text(['2','16'])
    assert q('.specs').evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    assert q('.steps legend').evaluate_all('ns=>ns.every(n=>n.offsetHeight<=1.2*parseFloat(getComputedStyle(n).lineHeight))')
    expect(q('.gallery-stage :is(button,a,[data-zoom],[tabindex]),.zoom-indicator,[data-start]')).to_have_count(0)
    expect(q('.order-intro a[href="#box"],.case-nav a[href="#box"]')).to_have_count(0)
    expect(q('.order-summary h2')).to_have_text('Your new Pristine Phone Case. Everything look good?',use_inner_text=True)
    expect(q('.order-summary h3')).to_have_text('Fits iPhone 17 Pro')
    expect(q('.phone-note')).to_have_text('iPhone not included.')
    expect(q('.phone-note')).to_be_visible()
    title = q('.case-title' if mobile else '.order-intro h1')
    expect(title).to_have_text('Buy Pristine Phone Case')
    assert title.evaluate("""e=>{
        const range=document.createRange();
        range.selectNodeContents(e);
        return new Set(Array.from(range.getClientRects(),r=>Math.round(r.top))).size===1;
    }"""), (width,height,title.inner_text())
    expect(q('.intro-value' if mobile else '.starting-price')).to_have_text('$499 HKD' if mobile else 'From $399 HKD', use_inner_text=True)
    if mobile:
        assert page.evaluate("""()=>{
          const rect=s=>document.querySelector(s).getBoundingClientRect();
          const stage=rect('.gallery-stage'), phone=rect('[data-case]');
          const nav=document.querySelector('.gallery .slide-nav');
          const pill=nav.getBoundingClientRect().top+parseFloat(getComputedStyle(nav,'::before').top);
          const top=phone.top-stage.top, bottom=pill-phone.bottom;
          return Math.abs(top-bottom)<1.5 && top>=7 && Math.abs(phone.left+phone.right-stage.left-stage.right)<2
            && Math.abs(phone.height/rect('.packshot').height-.94)<.01;
        }"""), (width,height,'mobile phone framing')
        # The compact rows should wrap their controls without reserving empty space.
        model,colour,cards = [q('.'+name+'-panel').bounding_box() for name in ('model','colour','cards')]
        assert 44 <= model['height'] <= 90 and colour['height'] < cards['height']/2, (width,model,colour,cards)
        assert abs(colour['y']+colour['height']-cards['y']) < 1
    expect(q('.order-intro p')).to_have_count(0)
    assert page.evaluate('document.documentElement.scrollWidth==innerWidth')
    for i in [1,2,3,0]:
        q(f'.gallery [data-index="{i}"]').click()
        expect(q('.gallery [data-slide]').nth(i)).to_be_visible()
        current = q('.gallery [data-slide]:visible')
        expect(current).to_have_count(1)
        photo = current.locator('img').first
        photo.evaluate('i=>i.decode()')
        current.tap() if mobile else current.click()
        expect(q('dialog[open]')).to_have_count(0)
        expect(q(f'.gallery [data-index="{i}"]')).to_have_attribute('aria-pressed','true')
        expect(photo).to_have_css('object-fit','contain')
        # Measure the painted part of a contained image, excluding its canvas margins.
        assert photo.evaluate("""img=>{
          const r=img.getBoundingClientRect(), c=getComputedStyle(img);
          const bounds=document.querySelector('.gallery-stage').getBoundingClientRect();
          const nav=document.querySelector('.gallery .slide-nav').getBoundingClientRect();
          const w=r.width-parseFloat(c.paddingLeft)-parseFloat(c.paddingRight);
          const h=r.height-parseFloat(c.paddingTop)-parseFloat(c.paddingBottom);
          const scale=Math.min(w/img.naturalWidth,h/img.naturalHeight);
          const left=r.left+parseFloat(c.paddingLeft)+(w-scale*img.naturalWidth)/2;
          const top=r.top+parseFloat(c.paddingTop)+(h-scale*img.naturalHeight)/2;
          // A selected pack shifts the square canvas. The phone occupies its centre 46%.
          const margin=img.hasAttribute('data-case') ? .27*scale*img.naturalWidth : 0;
          const pack=document.querySelector('.bundle-pack:not([hidden])');
          if(margin && pack && +getComputedStyle(pack).opacity>0){
            const p=pack.getBoundingClientRect();
            if(p.right>bounds.right+1 || p.left<left+scale*img.naturalWidth-margin ||
               p.top<bounds.top-1 || p.bottom>Math.min(bounds.bottom,nav.top)+1) return false;
          }
          return scale>0 && left+margin>=bounds.left-1 && left+scale*img.naturalWidth-margin<=bounds.right+1
            && top>=bounds.top-1 && top+scale*img.naturalHeight<=Math.min(bounds.bottom,nav.top)+1;
        }"""), (width,height,i)
        assert q('.page-cart').count()==0
    q('.gallery [data-prev]').click()
    expect(q('.gallery [data-index="3"]')).to_have_attribute('aria-pressed','true')
    expect(q('.photo-clear')).to_be_visible()
    q('.gallery [data-next]').click()
    expect(q('.packshot')).to_be_visible()
    q('.gallery [data-index="0"]').press('ArrowRight')
    expect(q('.photo-in-hand')).to_be_visible()
    q('.gallery [data-index="1"]').press('ArrowLeft')
    expect(q('.packshot')).to_be_visible()
    if mobile:
        q('.model-panel').evaluate("n=>n.scrollIntoView({block:'start',behavior:'instant'})")
        assert q('.gallery').evaluate("n=>getComputedStyle(n,'::after').content==='none'")
        # Walk past the pack choice, order panel, bag button and box. Then fling back.
        report = page.evaluate("""async()=>{
          const box=s=>document.querySelector(s).getBoundingClientRect();
          // Let the gallery reach its compact size before measuring the pinned edge.
          await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
          const top=box('.case-nav').height;
          const start=scrollY+box('.packs-panel').top-box('.gallery').height-top;
          const end=scrollY+box('#box').top+40;
          const values=Array.from({length:24},(_,n)=>start+(end-start)*n/23);
          let hidden=0, pinned=0;
          for(const y of [...values,...values.reverse(),end,start,end,start]){
            scrollTo({top:y,behavior:'instant'});
            await new Promise(requestAnimationFrame);
            const g=box('.gallery'), order=box('.order-summary'), btn=box('.order-actions');
            if(g.bottom>order.top+1 || g.bottom>btn.top+1) return ['overlap',y,g.bottom,order.top,btn.top];
            if(order.top<=1) {
              if(g.bottom>1) return ['lingering gallery',g.bottom];
              hidden++;
            }
            if(Math.abs(start-y)<2){
              if(Math.abs(g.top-top)>1) return ['gallery did not return',g.top];
              pinned++;
            }
          }
          return ['ok',hidden,pinned];
        }""")
        assert report[0]=='ok' and report[1]>1 and report[2]==4,report
        expect(q('.bundle-pack')).to_have_css('opacity','1')
        expect(q('.gallery [data-index="0"]')).to_have_attribute('aria-pressed','true')
        q('.order-summary').evaluate("el=>el.scrollIntoView({block:'start',behavior:'instant'})")
        assert page.evaluate("document.querySelector('.gallery').getBoundingClientRect().bottom<=document.querySelector('.case-nav').offsetHeight+1")
    expect(q('.delivery-info strong')).to_have_text('Free Delivery')
    q('.delivery-options summary').click()
    expect(q('.delivery-options p')).to_be_visible()
    q('.delivery-options summary').click()
    expect(q('.purchase .shipping')).to_have_text('Ships same business day (order by 4 pm HKT)')
    buy,ship=(q(s).bounding_box() for s in ['[name=add]','.purchase .shipping'])
    if mobile:
        assert ship['y']+ship['height']<=buy['y']
    else:
        assert ship['y']>=buy['y']+buy['height']-1
    single_line('.spotlight h2')
    expect(q('.spotlight>p,.spotlight>a,#box figcaption,[data-box]')).to_have_count(0)
    expect(q('.box-slides')).to_have_text('')
    q('#box').evaluate("el=>el.scrollIntoView({block:'start',behavior:'instant'})")
    for side in ['prev','next']:
        control=q('.box [data-'+side+']')
        expect(control).to_be_in_viewport(ratio=1)
        expect(control.locator('svg')).to_be_visible()
        assert control.bounding_box()['height']>=44
    for selector,i in [('prev',2),('next',0),('next',1),('next',2),('index="0"',0)]:
        control=q('.box [data-'+selector+']')
        control.tap() if mobile else control.click()
        expect(q('.box [data-slide]').nth(i)).to_be_visible()
        expect(q(f'.box [data-index="{i}"]')).to_have_attribute('aria-pressed','true')
        q('.box figure:visible img').evaluate('e=>e.decode()')
    expect(q('.box figure:first-child img')).to_have_css('mix-blend-mode','multiply')
    expect(q('.box figure:first-child img')).to_have_css('background-color','rgba(0, 0, 0, 0)')
    assert not errors,errors
    page.close()
    print('PASS',browser.browser_type.name,width,height,'Buy above price, headings, full slides, delivery and box controls', 'and 52 scroll positions' if mobile else '')


if __name__=='__main__':
    with sync_playwright() as pw:
        for engine in (pw.webkit,pw.chromium):
            browser=engine.launch(**({'channel':'chrome'} if engine.name=='chromium' else {}))
            check_phone_art(browser)
            for w,h in [(390,844),(320,568),(375,710),(430,932),(820,900),(1440,603),(1440,659),(1440,920)]:
                check(browser,w,h)
            browser.close()
