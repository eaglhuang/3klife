# -*- coding: utf-8 -*-
"""
make-street-qheads.py — 從現有 Q 版全身素材裁出「市井大街 Q 大頭」圓形頭（PROG-2-10279）
輸出：assets/resources/sprites/generals/qhead/<id>_qhead.png（256x256、圓形透明邊）。
Codex 之後交正式 Q 頭時，同檔名直接覆蓋即可（程式依檔名優先讀這個目錄）。
來源表 SOURCES：id → (圖檔, 圓心x, 圓心y, 半徑)。library 標準骨架頭：圓心(335,490) 半徑172。
"""
import os
from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
LIB = os.path.join(ROOT, 'artwork', 'chibi-art-library', 'source')
CHIBI = os.path.join(ROOT, 'assets', 'resources', 'sprites', 'generals', 'chibi')
OUT = os.path.join(ROOT, 'assets', 'resources', 'sprites', 'generals', 'qhead')
STD = (335, 490, 172)
SOURCES = {
    'cao_cao': ('cao-cao__', STD),
    'gan_ning': ('gan-ning__', STD),
    'zhang_liao': ('zhang-liao__', STD),
    'yu_jin': ('yu-jin__', STD),
    'zhang_he': ('zhang-he__', STD),
    'zhuge_liang': ('zhuge-liang__', STD),
    'huang_zhong': (os.path.join(CHIBI, 'huang_zhong_chibi.png'), (122, 92, 82)),
}


OPAQUE_BG = set()  # 夏侯惇原檔黑底去不乾淨，暫不收


def find(prefix):
    if os.path.isabs(prefix):
        return prefix
    for f in os.listdir(LIB):
        if f.startswith(prefix) and f.endswith('.png'):
            return os.path.join(LIB, f)
    raise FileNotFoundError(prefix)


def main():
    os.makedirs(OUT, exist_ok=True)
    S = 4
    for gid, (src, (cx, cy, r)) in SOURCES.items():
        im = Image.open(find(src)).convert('RGBA')
        if gid in OPAQUE_BG:
            # 原檔黑底不透明：只在合成時從四角洪水填滿去背，不改原檔
            for pt in ((0, 0), (im.width - 1, 0), (0, im.height - 1), (im.width - 1, im.height - 1)):
                ImageDraw.floodfill(im, pt, (0, 0, 0, 0), thresh=40)
        head = im.crop((cx - r, cy - r, cx + r, cy + r)).resize((256, 256), Image.LANCZOS)
        mask = Image.new('L', (256 * S, 256 * S), 0)
        ImageDraw.Draw(mask).ellipse((0, 0, 256 * S - 1, 256 * S - 1), fill=255)
        mask = mask.resize((256, 256), Image.LANCZOS)
        head.putalpha(Image.fromarray(__import__('numpy').minimum(
            __import__('numpy').array(head.getchannel('A')), __import__('numpy').array(mask))))
        head.save(os.path.join(OUT, f'{gid}_qhead.png'), optimize=True)
        print('ok', gid)


if __name__ == '__main__':
    main()
