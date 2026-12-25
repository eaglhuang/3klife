#!/usr/bin/env python3
"""把 docs/prototypes/cloud/e*.html 打包成真正的單一 HTML（圖縮小後內嵌、字型只留用到的字）。
用法：python docs/prototypes/cloud/build.py [輸出資料夾，預設 temp/proto-cloud] [只打包哪些檔，例如 e2*.html]
需要 Pillow；有 fonttools + brotli 時會一併內嵌字型，沒有就用系統明體。"""
import base64, functools, io, json, pathlib, re, sys
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[2]
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'temp' / 'proto-cloud'
FONT = ROOT / 'assets/resources/fonts/notoserif_tc/notoserif_tc.ttf'
KIT = (HERE / 'kit.js').read_text('utf-8')
CSS = (HERE / 'kit.css').read_text('utf-8')
PRE = dict(re.findall(r"(\w):'([^']+/)'", KIT.split('const PRE=')[1].split('};')[0]))
BASE = dict(re.findall(r"(\w+):'([^']+)'", KIT.split('Object.assign({')[1].split('}')[0]))
LOSSLESS = {'pc', 'pn'}
# 遊戲字型缺字時的補字來源（思源宋體，OFL）；找不到就用裝置的系統字
FALLBACK = [pathlib.Path('/usr/share/fonts/opentype/noto/NotoSerifCJK-Medium.ttc'),
            pathlib.Path('C:/Windows/Fonts/NotoSerifCJKtc-Medium.otf')]


@functools.lru_cache(maxsize=None)
def uri(key, val):
    path, _, width = val.partition('@')
    head, rest = path.split('/', 1)
    f = ROOT / (PRE[head] + rest + ('' if re.search(r'\.\w+$', path) else '.png'))
    im = Image.open(f)
    im = im.convert('RGBA' if 'A' in im.getbands() or 'transparency' in im.info else 'RGB')
    w = int(width or 200)
    if key not in LOSSLESS and im.width > w:
        im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, 'WEBP', quality=92 if key in LOSSLESS else 78, method=4)
    return 'data:image/webp;base64,' + base64.b64encode(buf.getvalue()).decode()


def face(f, chars, extra=''):
    from fontTools import subset
    s = subset.Subsetter()
    s.populate(text=''.join(chars))
    s.subset(f)
    f.flavor = 'woff2'
    buf = io.BytesIO()
    f.save(buf)
    b = base64.b64encode(buf.getvalue()).decode()
    return '@font-face{font-family:GameSerif;src:url(data:font/woff2;base64,' + b + ')' + extra + '}\n'


def font(text):
    try:
        from fontTools import subset  # noqa: F401
        from fontTools.ttLib import TTFont, TTCollection
    except ImportError:
        print('  沒有 fonttools，略過字型內嵌')
        return ''
    chars = {c for c in text if ord(c) > 31}
    f = TTFont(FONT)
    lost = sorted(c for c in chars if ord(c) > 0x2E80 and ord(c) not in f.getBestCmap())
    css = face(f, chars)
    if lost:
        src = next((p for p in FALLBACK if p.exists()), None)
        if src is None:
            print('  字型缺字，找不到補字來源（會改用系統字）：', ''.join(lost))
            return css
        if src.suffix == '.ttc':
            faces = TTCollection(src).fonts
            extra = next(x for x in faces if ' TC' in x['name'].getDebugName(1))
        else:
            extra = TTFont(src)
        still = [c for c in lost if ord(c) not in extra.getBestCmap()]
        if still:
            print('  補字來源也沒有：', ''.join(still))
        css += face(extra, set(lost), ';unicode-range:' + ','.join(f'U+{ord(c):X}' for c in lost))
        print('  已補字', len(lost) - len(still), '個')
    return css


OUT.mkdir(parents=True, exist_ok=True)
for page in sorted(HERE.glob(sys.argv[2] if len(sys.argv) > 2 else 'e*.html')):
    html = page.read_text('utf-8')
    m = re.search(r'(<script[^>]*id="imgs"[^>]*>)(.*?)(</script>)', html, re.S)
    imgs = {**BASE, **json.loads(m[2])}
    data = json.dumps(dict(zip(imgs, ThreadPoolExecutor().map(uri, imgs, imgs.values()))))
    css = font(html + KIT) + CSS
    html = html.replace(m[0], m[1] + data + m[3])
    html = html.replace('<link rel="stylesheet" href="kit.css">', '<style>' + css + '</style>')
    html = html.replace('<script src="kit.js"></script>', '<script>' + KIT + '</script>')
    dst = OUT / page.name
    dst.write_text(html, 'utf-8')
    print(page.name, '->', dst, f'{dst.stat().st_size / 1024:.0f} KB')
