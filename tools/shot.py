"""Captures de contrôle : python3 tools/shot.py sortie.png "code js optionnel" [largeur hauteur]"""
import sys, pathlib, base64
from playwright.sync_api import sync_playwright
out, js = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else '')
W, H = (int(sys.argv[3]), int(sys.argv[4])) if len(sys.argv) > 4 else (1280, 760)
u = pathlib.Path('index.html').resolve().as_uri() + '?debug&stop'
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': W, 'height': H})
    pg.on('console', lambda m: print('[console]', m.type, m.text[:900]) if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: print('[erreur]', str(e)[:900]))
    pg.route('**/*fonts.g*', lambda r: r.abort())
    pg.goto(u, wait_until='domcontentloaded')
    try: pg.wait_for_function('window.__tdb&&document.querySelector("#load").hidden', timeout=90000)
    except Exception as e: print('non prêt', pg.inner_text('#load'))
    if js:
        r = pg.evaluate('async()=>{' + js + '}'); print('->', r)
    pg.evaluate('()=>{const g=window.__tdb.R.gl;g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,new Uint8Array(4))}')
    pg.screenshot(path=out, timeout=120000); b.close()
