# 產生武將彩圈小圖集（GeneralRingAvatar 用）。用法：python tools/gen-general-ring-sheet.py
# 4x3 格、每格 200px；圈直徑 160px，外圍留給光暈。格子順序與 GeneralRingAvatarModel.ts 一致。
import math
from PIL import Image, ImageDraw, ImageFilter

S = 4
CELL, UNIT = 200, 160
COLORS = ['#b4b8bd', '#5bd078', '#58adff', '#c28bff', '#ffd145']
WIDTHS = [4, 5.5, 7, 8.5, 10]
C = CELL * S / 2
K = UNIT * S / 100


def blank():
    return Image.new('RGBA', (CELL * S, CELL * S), (0, 0, 0, 0))


def arc(draw, index, color, width):
    a, b = index * 72 - 85, (index + 1) * 72 - 95
    r, w = 45 * K, width * K
    draw.arc([C - r - w / 2, C - r - w / 2, C + r + w / 2, C + r + w / 2], a, b, fill=color, width=round(w))
    for deg in (a, b):
        x, y = C + r * math.cos(math.radians(deg)), C + r * math.sin(math.radians(deg))
        draw.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=color)


def ring(tier):
    img = blank()
    d = ImageDraw.Draw(img)
    for i in range(5):
        on = i < tier
        arc(d, i, COLORS[tier - 1] if on else '#5a4a3a', WIDTHS[tier - 1] if on else 3)
    if tier >= 4:
        glow = blank()
        r, w = 47 * K, (9 if tier == 5 else 6) * K
        ImageDraw.Draw(glow).ellipse([C - r - w / 2, C - r - w / 2, C + r + w / 2, C + r + w / 2], outline=COLORS[tier - 1], width=round(w))
        glow = glow.filter(ImageFilter.GaussianBlur(4 * K))
        hole = Image.new('L', img.size, 255)
        rr = 41 * K
        ImageDraw.Draw(hole).ellipse([C - rr, C - rr, C + rr, C + rr], fill=0)
        alpha = Image.composite(glow.getchannel('A'), Image.new('L', img.size, 0), hole)
        glow = Image.new('RGBA', img.size, COLORS[tier - 1])
        glow.putalpha(alpha)
        glow.alpha_composite(img)
        img = glow
    return img


def pill():  # 數字膠囊：白框由程式染成圈的顏色；不寫數字時整格不顯示
    img = blank()
    x, y, h = 25 * K, 46.5 * K, 9.5 * K
    ImageDraw.Draw(img).rounded_rectangle([C - x, C + y - h, C + x, C + y + h], h, fill='#1a100a', outline='#ffffff', width=round(1.8 * K))
    return img


def sparkle():
    img = blank()
    star = [(0, -9), (3, -2), (10, 1), (3, 4), (0, 11), (-3, 4), (-10, 1), (-3, -2)]
    for deg in (0, 120, 240):
        t = math.radians(deg)
        pts = []
        for x, y in star:
            y -= 50
            pts.append((C + (x * math.cos(t) - y * math.sin(t)) * K * .9, C + (x * math.sin(t) + y * math.cos(t)) * K * .9))
        ImageDraw.Draw(img).polygon(pts, fill='#fff4c2')
    return img


def disc(empty):
    img = blank()
    d = ImageDraw.Draw(img)
    r = 39 * K
    if empty:
        d.ellipse([C - r, C - r, C + r, C + r], fill='#1d130d')
        a, w = 16 * K, 1.6 * K
        d.rounded_rectangle([C - a, C - w, C + a, C + w], w, fill='#e8cf97')
        d.rounded_rectangle([C - w, C - a, C + w, C + a], w, fill='#e8cf97')
        return img
    grad = Image.radial_gradient('L').resize(img.size)
    body = Image.composite(Image.new('RGBA', img.size, '#97764a'), Image.new('RGBA', img.size, '#f3e3bd'), grad)
    m = Image.new('L', img.size, 0)
    ImageDraw.Draw(m).ellipse([C - r, C - r, C + r, C + r], fill=255)
    img.paste(body, (0, 0), m)
    return img


def hand():
    img = blank()
    d = ImageDraw.Draw(img)
    r = 48 * K
    d.ellipse([C - r, C - r, C + r, C + r], fill='#ffd866', outline='#33200e', width=round(5 * K))

    def blob(grow, color):
        for x, top in ((-17, -26), (-6, -32), (5, -30), (16, -23)):
            w = 4.6 + grow
            d.rounded_rectangle([C + (x - w) * K, C + (top - grow) * K, C + (x + w) * K, C + (14 + grow) * K], w * K, fill=color)
        d.rounded_rectangle([C - (21.6 + grow) * K, C - (4 + grow) * K, C + (20.6 + grow) * K, C + (30 + grow) * K], 13 * K, fill=color)
        w = (9 + 2 * grow) * K
        d.line([C - 18 * K, C + 16 * K, C - 31 * K, C + 1 * K], fill=color, width=round(w))
        d.ellipse([C - 31 * K - w / 2, C + 1 * K - w / 2, C - 31 * K + w / 2, C + 1 * K + w / 2], fill=color)
    blob(2.4, '#33200e')
    blob(0, '#ffffff')
    for x in (-11.5, -.5, 10.5):
        d.line([C + x * K, C - 20 * K, C + x * K, C + 2 * K], fill='#33200e', width=round(1.6 * K))
    return img


cells = [ring(0) if t == 0 else ring(t) for t in range(6)] + [sparkle(), disc(False), disc(True), hand(), pill()]
sheet = Image.new('RGBA', (CELL * 4, CELL * 3), (0, 0, 0, 0))
for i, cell in enumerate(cells):
    sheet.paste(cell.resize((CELL, CELL), Image.LANCZOS), (i % 4 * CELL, i // 4 * CELL))
sheet.save('assets/resources/ui/general-ring/general_ring_sheet.png', optimize=True)
