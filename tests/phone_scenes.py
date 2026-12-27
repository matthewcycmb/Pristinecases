"""Check every selectable finish against both original lifestyle photos."""
from playwright.sync_api import sync_playwright, expect
from parity import HOST, CASE, captured_store

CHECK_SCENE = """async ({scene,index})=>{
  const q=s=>document.querySelector(s);
  const slide=q('.photo-'+scene);
  const models=JSON.parse(q('[data-phones]').textContent);
  const pick=(name,value)=>q('input[name="'+name+'"][value="'+value+'"]').click();
  const matches=async key=>{
    const end=performance.now()+3500;
    while(slide.dataset.rendered!==key && performance.now()<end) await new Promise(r=>requestAnimationFrame(r));
    if(slide.hidden || slide.dataset.rendered!==key) throw Error(scene+' '+key+' did not render');
    const canvas=slide.querySelector('canvas');
    if(!slide.querySelector('img').alt.endsWith(key)) throw Error('missing selection in image description');
    return canvas.getContext('2d');
  };
  q('.gallery [data-index="'+index+'"]').click();
  const sets=[];
  for(const phone of models){
    pick('model',phone.name);
    for (const finish of phone.colors){
      pick('colour',finish.name);
      const ctx=await matches(phone.name+' · '+finish.name);
      const sample=(x,y)=>[...ctx.getImageData(x,y,1,1).data];
      // Full resolution at Retina densities. Check the hand/sky, card and
      // fabric/table against the original pixels outside the phone mask.
      if(!sets.length){
        const base=document.createElement('canvas');
        base.width=1122;base.height=1402;
        const original=base.getContext('2d');
        original.drawImage(slide.querySelector('img'),0,0);
        for(const [x,y] of [[60,65],[900,870],[415,602],[544,733],[481,1280],[987,1207]]){
          if(sample(x,y).join()!==[...original.getImageData(x,y,1,1).data].join()) throw Error(scene+' changed at '+x+','+y);
        }
      }
      const tone=scene==='in-hand' ? sample(635,240) : sample(703,331);
      const expected=finish.hex.match(/[a-f0-9]{2}/gi).map(n=>parseInt(n,16));
      if(expected.some((v,i)=>Math.abs(v-tone[i])>56)) throw Error([phone.name,finish.name,scene,expected,tone].join(' '));
      sets.push([phone.name,tone.slice(0,3).join()]);
    }
  }
  for(const phone of models){
    const colors=sets.filter(([model])=>model===phone.name).map(p=>p[1]);
    if(colors.length!==new Set(colors).size) throw Error('duplicate finish '+phone.name+' '+colors.join(';'));
  }
  // The last input wins if the texture for a previous selection is still loading.
  for(const m of ['iPhone 17','iPhone 16 Pro','iPhone 17 Pro','iPhone 15'])pick('model',m);
  pick('colour','Green');
  await matches('iPhone 15 · Green');
  return sets.length;
}"""


def run(browser, width, height):
    phone=width<761
    page=browser.new_page(viewport=dict(width=width,height=height), device_scale_factor=4 if phone else 3,
                          reduced_motion='reduce',has_touch=phone,is_mobile=phone)
    page.route('**/*',captured_store)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if 'Unable to render' in m.text else None)
    page.goto(HOST+CASE)
    q=page.locator
    q('.colour-panel').evaluate("e=>e.scrollIntoView({block:'center'})")
    page.wait_for_timeout(150)
    assert len(set(q('.steps legend').evaluate_all("ns=>ns.map(n=>getComputedStyle(n).fontSize)")))==1
    for group in ['cards','packs']:
        prices = ['+$50'] * 3 if group=='cards' else ['+$50','+$100','+$150']
        expect(q('.'+group+'-panel [data-surcharge]')).to_have_text(['No extra cost'] + prices)
        panel=q('.'+group+'-panel')
        assert panel.evaluate('e=>e.scrollWidth<=e.clientWidth && e.scrollHeight<=e.clientHeight+1')
    cards=q('.cards-panel').bounding_box()['height']
    pack=q('.packs-panel').bounding_box()['height']
    colour=q('.colour-panel').bounding_box()['height']
    assert abs(colour - cards * (7/8 if phone else 1)) < 1
    assert abs(pack-cards) < 1
    if phone:
        q('.phone-info').evaluate("e=>e.scrollIntoView({block:'start',behavior:'instant'})")
        expect(q('.gallery .slide-nav')).to_be_visible()
    # Hold the first photo request. Superseded swipes must never replace the new slide.
    held = []
    page.route('**/in-hand.webp?slow', lambda route: held.append(route))
    q('.photo-in-hand img').evaluate("e=>e.src='/assets/in-hand.webp?slow'")
    q('.gallery [data-next]').click()
    expect(q('.gallery')).to_have_attribute('aria-busy', 'true')
    expect(q('.gallery .packshot')).to_be_visible()
    expect(q('.photo-in-hand')).to_be_hidden()
    q('.gallery [data-next]').click()
    expect(q('.photo-collector canvas')).to_be_visible()
    assert len(held) == 1
    captured_store(held[0])
    q('.photo-in-hand img').evaluate("img=>img.decode()")
    expect(q('.photo-collector canvas')).to_be_visible()
    expect(q('.photo-in-hand')).to_be_hidden()
    print('PASS', browser.browser_type.name, width, 'delayed photo preserves the previous frame and last swipe')
    for i,scene in enumerate(['in-hand','collector'],1):
        assert page.evaluate(CHECK_SCENE,dict(scene=scene,index=i))==71
        print('PASS',browser.browser_type.name,width,scene,'all 71 finishes, original surroundings and rapid changes')
    q('.gallery [data-index="3"]').click()
    expect(q('.photo-clear')).to_have_attribute('data-rendered','iPhone 15')
    q('[name="model"][value="iPhone 16"]').evaluate('e=>e.click()')
    expect(q('.photo-clear')).to_have_attribute('data-rendered','iPhone 16')
    assert not errors,errors
    page.close()


if __name__=='__main__':
    with sync_playwright() as p:
        for engine,options,width,height in [(p.webkit,{},390,844),(p.chromium,{'channel':'chrome'},1440,900)]:
            browser=engine.launch(**options)
            run(browser,width,height)
            browser.close()
