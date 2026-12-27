"""Build one offline order viewer. Read the original artwork from a private directory."""
import argparse
import base64
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile

import fitz
from playwright.sync_api import sync_playwright

SRC = Path(__file__).resolve().parent
ASSETS = SRC.parent / 'theme' / 'assets'


def uri(mime, payload):
    return 'data:' + mime + ';base64,' + base64.b64encode(payload).decode()


def artwork(folder):
    # The second sheet is the supplier's master vector wordmark.
    with fitz.open(folder / 'Pristine-CHP2-Supplier-Spec.pdf') as pdf:
        box = pdf[1].get_drawings()[0]['rect']
        svg = pdf[1].get_svg_image()
        svg = re.sub(r'<svg [^>]*>', '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" '
                     f'width="1500" height="431" viewBox="{box.x0} {box.y0} {box.width} {box.height}">', svg, count=1)
        logo = uri('image/svg+xml', svg.encode())

    media = {'logo': logo, 'coupon': uri('image/png', (folder / 'Pristine-100-Off-Preview.png').read_bytes())}
    # Render the two centred PDF trim boxes at 320 dpi, outside the registration marks.
    with fitz.open(folder / 'Pristine-Thank-You-140x95mm-A4 (3).pdf') as pdf:
        for page, key in zip(pdf, ['note', 'reverse']):
            cx, cy = page.rect.width/2, page.rect.height/2
            x, y = 70 * 72/25.4, 47.5 * 72/25.4
            media[key] = uri('image/png', page.get_pixmap(dpi=320, clip=fitz.Rect(cx-x,cy-y,cx+x,cy+y)).tobytes())
    for key in ('jirachi', 'booster'):
        media[key] = uri('image/webp', (ASSETS / (key+'.webp')).read_bytes())
    return media


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--art', type=Path, default=Path.home()/'Desktop')
    parser.add_argument('--output', type=Path)
    parser.add_argument('--unbox', action='store_true', help='Build the guided unboxing experience')
    parser.add_argument('--draft', action='store_true', help='Skip the offline poster and fallback render pass')
    args = parser.parse_args()
    source = SRC/'unbox' if args.unbox else SRC
    if args.output is None:
        args.output = SRC.parent/'release'/('pristine-unboxing.html' if args.unbox else 'pristine-order-3d.html')
    modules = Path(os.getenv('KIT_MODULES', SRC/'node_modules')).resolve()
    esbuild = os.getenv('KIT_ESBUILD', modules/'.bin/esbuild')
    promo = os.environ.get('PRISTINE_COUPON', '')
    if not re.fullmatch('[A-Za-z0-9_-]{1,30}', promo):
        parser.error('Set PRISTINE_COUPON to match the private coupon artwork.')
    media = artwork(args.art)
    media['promo'] = promo
    html = (source/'index.html').read_text().replace('@@FONT@@', uri('font/woff2', (ASSETS/'dm-sans.woff2').read_bytes()))
    html = html.replace('@@LOGO@@', media['logo']).replace('@@COUPON_CODE@@',promo)
    licenses = '\n'.join((p.read_text() for p in (modules/'three/LICENSE',ASSETS/'dm-sans-license.txt')))
    html = html.replace('</head>', '<!--\n'+licenses.replace('--','—')+'\n-->\n</head>')

    def render(build):
        code = subprocess.check_output([esbuild, str(source/'viewer.js'), '--bundle', '--minify', '--legal-comments=none',
            '--target=safari15,chrome97', '--define:KIT_RENDER='+str(build).lower()],
            env={**os.environ, 'NODE_PATH':str(modules)}, text=True)
        return (html.replace('@@DATA@@', json.dumps(media, separators=(',', ':')))
                .replace('@@CODE@@',code.replace('</script',r'<\/script')))

    with tempfile.TemporaryDirectory() as tmp:
        if not args.draft:
            preview = Path(tmp)/'render.html'
            preview.write_text(render(True))
            with sync_playwright() as pw:
                browser = pw.chromium.launch(channel='chrome',args=['--enable-unsafe-swiftshader'])
                page = browser.new_page()
                page.on('pageerror',lambda e: print(str(e)[:300]))
                page.goto(preview.as_uri())
                page.wait_for_function('typeof window.renderKit === "function"',timeout=18000)
                media['stills'] = dict()
                views = ['all','packed','case','card','pack','pouch','note','coupon',
                         'noteback','couponback','packedback','caseback','pouchback','inserted','insertedback']
                if not args.unbox:
                    views.append('tall')
                for view in views:
                    media['stills'][view] = page.evaluate('id=>window.renderKit(id)',view)
                browser.close()
    args.output.parent.mkdir(exist_ok=True, parents=True)
    args.output.write_text(render(False))
    print(f'{args.output.name} ({args.output.stat().st_size:,} bytes)')


if __name__ == '__main__':
    main()
