"""Package approved, logged-out Shopify markup and this theme in a self-contained preview.
Input files are sanitized theme bodies. No password or Shopify session is required to view the result.
"""
from pathlib import Path
import json,sys,base64,re,mimetypes,subprocess
root=Path(__file__).resolve().parents[1]
theme=root/'theme'
assets=theme/'assets'
source=Path(sys.argv[1])
compact='--compact' in sys.argv[2:]
home='--home' in sys.argv[2:]
if compact and home:
    raise SystemExit('Build --home and --compact separately.')
def read(name):
    data=(source/(name+'.html')).read_text()
    # Drop Shopify search tracking but retain links into the product page.
    data=re.sub(r'\?_pos=[^"#]+','',data)
    data=re.sub(r'<img src="//[^"]+/cdn/shop/files/graphite.webp[^>]+>', '<img src="asset://graphite.webp" width="600" height="600" alt="Premium Pokémon iPhone Case">',data)
    data=re.sub(r'//[^"]+/cdn/shop/t/\d+/assets/([\w.-]+)\?v=[0-9]+',r'asset://\1',data)
    # Keep a single original of each photo when packaging Shopify's CDN srcsets offline.
    data=data.replace('asset://pristine-wordmark_480x.png','asset://pristine-wordmark.png')
    data=re.sub(r'srcset="asset://[^"]+,(?:\s*)(asset://[\w.-]+\.webp) \d+w"',r'srcset="\1"',data)
    assert not re.search(r'(?:https?:)?//[^" ]*shopify|shopifypreview|chatToken|authenticity_token|_sid=|<script(?! type="application/json")|<iframe|<base\s| on\w+=',data,re.I),name
    return data
pages={key:read(key) for key in ['home','product','search','cart']}
row=read('bag-full')
files={}
for name in sorted(set(re.findall(r'asset://([\w.-]+)',''.join(pages.values())))):
    path=assets/name
    if path.suffix=='.svg':
        if home and name=='pristine-lineup.svg':
            svg=subprocess.check_output(['node',root/'scripts/lineup.mjs','--home'],text=True)
            width=re.search(r'<svg [^>]*width="(\d+)"',svg).group(1)
            pages['home']=re.sub(r'(<img class="hero-phone" [^>]*width=")\d+',r'\g<1>'+width,pages['home'])
        else:
            svg=path.read_text()
        files[name]=re.sub('data:image/webp;base64,[a-zA-Z0-9+/=]+','CARD_SOURCE',svg)
    else:
        mime=mimetypes.guess_type(name)[0]
        files[name]='data:'+mime+';base64,'+base64.b64encode(path.read_bytes()).decode('ascii')
assert sum(n.startswith('iphone-') and n.endswith('.svg') for n in files)==71
assert 'asset://pristine-lineup.svg' in pages['home'] and 'pristine-lineup.svg' in files
data=dict(pages=pages,row=row,files=files,css='\n'.join((assets/n).read_text() for n in ['pristine.css','mobile.css','desktop.css']),script=(assets/'phone-scenes.js').read_text()+'\n'+(assets/'pristine.js').read_text())
shell=(theme/'templates/index.mobile-preview.liquid').read_text()
if compact:
    data['compact']=True
    data['script']+='\n'+(root/'scripts/compact-header.js').read_text()
    data['css']+='\n'+(root/'scripts/compact-header.css').read_text()
if home:
    data['css']+='\n'+(root/'scripts/home-preview.css').read_text()
if compact or home:
    frame=(root/'scripts/compact-frame.css').read_text()
    title='Homepage preview' if home else 'Compact case preview'
    shell=shell.replace('Mobile preview',title).replace('</head>','<style>'+frame+'</style></head>')
shell=shell[shell.index('<!doctype'):]
# Use the same small wordmark as the live preview without fetching a CDN image.
icon=re.search(r'xlink:href="(data:image/png;base64,[^"]+)"',(assets/'mark.svg').read_text()).group(1)
shell=shell.replace("{% render 'store-icon' %}",'<link rel="icon" type="image/png" href="' + icon + '">')
shell=shell.replace("{{ 'pristine-wordmark.png' | asset_img_url: '180x180' }}",icon)
shell=shell.replace("{{ 'mobile-preview.css' | asset_url | stylesheet_tag }}",'<style>'+ (assets/'mobile-preview.css').read_text()+'</style>')
shell=shell.replace('{{ routes.root_url }}','https://nnkuwk-0q.myshopify.com/')
safe=json.dumps(data,ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')
shell=shell[:shell.index('<script src=')]+'<script type="application/json" id="saved">'+safe+'</script>\n<script>\n'+(root/'scripts/saved-preview.js').read_text()+(assets/'mobile-preview.js').read_text()+'\n</script></body></html>'
assert '{{' not in shell[:shell.index('id="saved"')]
out=root/'release'/('Pristine-Home-Mobile.html' if home else 'Pristine-Compact-Mobile.html' if compact else 'mobile-preview.html')
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(shell)
print(out,out.stat().st_size,'bytes,',len(files),'embedded assets')
