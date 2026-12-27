import sys, math, random, io, colorsys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

D, OUT = sys.argv[1], sys.argv[2]
ONLY = sys.argv[3] if len(sys.argv) > 3 else 'all'
W, H = 330, 714
FPS_MS = 70
YY, XX = np.mgrid[0:H, 0:W].astype(np.float32)

RAINBOW = [(255,70,80),(255,150,40),(255,225,50),(70,225,110),(50,200,255),(90,120,255),(200,95,255)]


def clamp(v, a=0.0, b=1.0): return a if v < a else b if v > b else v
def lerp(a, b, t): return a + (b - a) * t
def ease_out(t): return 1 - (1 - t) ** 3
def ease_io(t): return t * t * (3 - 2 * t)
def back_out(t, s=2.2):
    t -= 1
    return t * t * ((s + 1) * t + s) + 1


def hue_rgb(h):
    """vectorised smooth rainbow, h in [0,1) -> (H,W,3) float 0..255"""
    h = (h % 1.0) * 6.0
    r = np.clip(np.abs(h - 3) - 1, 0, 1)
    g = np.clip(2 - np.abs(h - 2), 0, 1)
    b = np.clip(2 - np.abs(h - 4), 0, 1)
    return np.stack([r, g, b], axis=-1) * 225 + 30


# ---------------- base picture ----------------
def load_base():
    a = Image.open(D + '/爆竹煙火-3人.gif').convert('RGB')
    b = Image.open(D + '/蓄勢爆發v2-3人.gif').convert('RGB').resize((W, H), Image.LANCZOS)
    for box in [(222, 92, 265, 322), (180, 55, 245, 152)]:
        a.paste(b.crop(box), box[:2])
    return np.asarray(a, np.float32)


BASE = load_base()
_m = Image.new('L', (W, H), 0)
_m.paste(Image.open(D + '/assets/wang_bust.png').convert('RGBA').resize((526, 585), Image.LANCZOS).getchannel('A'), (-98, 88))
STUDENT = np.asarray(_m.filter(ImageFilter.GaussianBlur(1.0)), np.float32) / 255.0
# UI areas that must stay in front of "behind the student" light
_u = Image.new('L', (W, H), 0)
_d = ImageDraw.Draw(_u)
for bx in [(0, 0, 330, 64), (268, 110, 320, 448), (2, 253, 126, 302), (2, 466, 328, 524), (0, 580, 330, 664), (0, 672, 330, 714)]:
    _d.rounded_rectangle(bx, 9, fill=255)
UI = np.asarray(_u.filter(ImageFilter.GaussianBlur(1.5)), np.float32) / 255.0
# face box must stay readable
FACE = (128, 96, 215, 200)


def screen(img, col, alpha):
    """screen blend colour layer with per-pixel alpha"""
    a = alpha[..., None]
    return 255 - (255 - img) * (1 - col / 255.0 * a)


def over(img, col, alpha):
    a = alpha[..., None]
    return img * (1 - a) + col * a


# ---------------- sprites ----------------
CROPS = {'dianwei': (70, 15, 240, 185), 'machao': (95, 15, 265, 185), 'zhaoyun': (15, 45, 175, 205),
         'zhouyu': (20, 30, 170, 180), 'pangtong': (20, 20, 180, 180)}
RING = {'dianwei': (255, 90, 60), 'machao': (255, 190, 40), 'zhaoyun': (60, 190, 255),
        'zhouyu': (80, 225, 120), 'pangtong': (200, 100, 255)}


def make_head(name, S=300):
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    rr = np.hypot(xx - S / 2, yy - S / 2)
    ang = np.arctan2(yy - S / 2, xx - S / 2) / (2 * math.pi)
    rim = hue_rgb(ang)
    im = Image.fromarray(np.dstack([rim, (rr <= S / 2 - 1) * 255]).astype(np.uint8), 'RGBA')
    d = ImageDraw.Draw(im)
    d.ellipse((14, 14, S - 15, S - 15), fill=(255, 215, 90, 255))
    d.ellipse((22, 22, S - 23, S - 23), fill=(255, 250, 232, 255))
    inner = S - 52
    bg = Image.new('RGBA', (inner, inner), (0, 0, 0, 0))
    g = np.clip(np.hypot(*np.mgrid[-inner / 2:inner / 2, -inner / 2:inner / 2]) / (inner / 2), 0, 1)[..., None]
    col = np.array((255, 246, 214), np.float32) * (1 - g) + np.array(RING[name], np.float32) * g
    bg = Image.fromarray(np.dstack([col, np.full((inner, inner), 255)]).astype(np.uint8), 'RGBA')
    h = Image.open(f'{D}/assets/q_{name}.png').convert('RGBA').crop(CROPS[name]).resize((inner, inner), Image.LANCZOS)
    bg.alpha_composite(h)
    mask = Image.new('L', (inner, inner), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, inner - 1, inner - 1), fill=255)
    im.paste(bg, (26, 26), mask)
    return im


HEADS = {n: make_head(n) for n in CROPS}
ORDER = ['dianwei', 'machao', 'zhaoyun', 'zhouyu', 'pangtong']
CARD = [(294, 140), (294, 208), (294, 278), (294, 345), (294, 413)]


def paste_c(canvas, spr, x, y, w, h=None, rot=0, alpha=1.0):
    h = w if h is None else h
    if w < 2 or h < 2 or alpha <= 0.01:
        return
    s = spr.resize((max(2, int(w)), max(2, int(h))), Image.LANCZOS)
    if rot:
        s = s.rotate(rot, Image.BICUBIC, expand=True)
    if alpha < 1:
        s.putalpha(s.getchannel('A').point(lambda v: int(v * alpha)))
    canvas.alpha_composite(s, (0, 0), (0, 0)) if False else None
    ox, oy = int(x - s.width / 2), int(y - s.height / 2)
    sx, sy = max(0, -ox), max(0, -oy)
    if sx >= s.width or sy >= s.height or ox >= W or oy >= H:
        return
    canvas.alpha_composite(s, (max(0, ox), max(0, oy)), (sx, sy))


def make_cracker():
    """string of firecrackers, hanging"""
    im = Image.new('RGBA', (90, 300), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.line((45, 0, 45, 270), fill=(120, 70, 20, 255), width=6)
    for i in range(5):
        for side in (-1, 1):
            cx, cy = 45 + side * 20, 34 + i * 52 + (side > 0) * 20
            p = Image.new('RGBA', (34, 62), (0, 0, 0, 0))
            q = ImageDraw.Draw(p)
            q.rounded_rectangle((2, 2, 31, 59), 8, fill=(222, 34, 28, 255), outline=(120, 10, 8, 255), width=3)
            q.rectangle((4, 9, 29, 16), fill=(255, 205, 60, 255))
            q.rectangle((4, 45, 29, 52), fill=(255, 205, 60, 255))
            q.line((10, 18, 10, 43), fill=(255, 120, 100, 255), width=4)
            p = p.rotate(side * 22, Image.BICUBIC, expand=True)
            im.alpha_composite(p, (int(cx - p.width / 2), int(cy - p.height / 2)))
    return im


CRACKER = make_cracker()

FONT = 'C:/Windows/Fonts/msjhbd.ttc'
NUMF = 'C:/Windows/Fonts/ariblk.ttf'
_fc = {}


def font(path, s):
    if (path, s) not in _fc:
        _fc[(path, s)] = ImageFont.truetype(path, s)
    return _fc[(path, s)]


def text_sprite(txt, size, fill_top, fill_bot, path=NUMF, stroke=(60, 20, 40), sw=None, inner=(255, 255, 255)):
    f = font(path, size)
    sw = sw or max(3, size // 9)
    iw = max(1, sw // 2)
    bb = f.getbbox(txt, stroke_width=sw + iw)
    w, h = bb[2] - bb[0] + 6, bb[3] - bb[1] + 6
    o = (3 - bb[0], 3 - bb[1])
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.text(o, txt, font=f, fill=stroke, stroke_width=sw + iw, stroke_fill=stroke)
    d.text(o, txt, font=f, fill=inner, stroke_width=iw, stroke_fill=inner)
    m = Image.new('L', (w, h), 0)
    ImageDraw.Draw(m).text(o, txt, font=f, fill=255)
    t = np.linspace(0, 1, h)[:, None, None]
    g = np.array(fill_top, np.float32) * (1 - t) + np.array(fill_bot, np.float32) * t
    g = np.broadcast_to(g, (h, w, 3)).astype(np.uint8)
    im.paste(Image.fromarray(g, 'RGB'), (0, 0), m)
    return im


NUMCOL = [((255, 235, 80), (255, 120, 0)), ((255, 120, 140), (215, 20, 70)), ((120, 245, 150), (0, 150, 80)),
          ((120, 220, 255), (20, 100, 225)), ((225, 160, 255), (130, 40, 215))]


# ---------------- effects ----------------
def vignette(img, t, strength):
    ex = np.minimum(XX, W - 1 - XX)
    ey = np.minimum(YY, H - 1 - YY)
    a = np.clip(1 - ex / 62, 0, 1) ** 1.6 + np.clip(1 - ey / 78, 0, 1) ** 1.6
    a = np.clip(a, 0, 1) * strength
    ang = np.arctan2(YY - H / 2, (XX - W / 2) * 2.0) / (2 * math.pi)
    return over(img, hue_rgb(ang + t * 0.22), a)


def ring_layer(img, cx, cy, r, width, alpha, sx=1.0, sy=1.0, spin=0.0, behind=True, upper=False, sweep=1.0, radial=False):
    """rainbow ring / arc"""
    dx, dy = (XX - cx) / sx, (YY - cy) / sy
    d = np.hypot(dx, dy)
    a = np.clip(1 - np.abs(d - r) / (width / 2), 0, 1)
    a = np.minimum(a * 1.8, 1) * alpha
    ang = np.arctan2(dy, dx) / (2 * math.pi)
    if radial:
        h = clamp(0) + np.clip((r + width / 2 - d) / width, 0, 1) * 0.83
    else:
        h = ang + spin
    if upper:
        # arc from the left (angle pi) over the top to the right
        frac = (np.arctan2(dy, dx) + math.pi) / math.pi
        a = a * np.clip((0.12 - dy / max(r, 1) * 1.0 + 0.1) * 4, 0, 1)
        a = a * np.where(dy <= r * 0.2, np.clip((sweep - frac) * 8 + 1, 0, 1), 1.0)
    if behind:
        a = a * (1 - STUDENT * 0.82) * (1 - UI)
    return over(img, hue_rgb(h), a)


def rays(img, cx, cy, t, alpha, n=14):
    ang = np.arctan2(YY - cy, XX - cx) / (2 * math.pi)
    d = np.hypot(XX - cx, YY - cy)
    k = (ang + t * 0.07) * n
    beam = np.clip((np.cos(k * 2 * math.pi) + 0.25) * 1.4, 0, 1)
    a = beam * np.clip((d - 40) / 110, 0, 1) * alpha
    a = a * (1 - STUDENT * 0.92) * (1 - UI * 0.8)
    col = hue_rgb(np.floor(k + 0.5) / n * 2 + t * 0.12)
    return over(img, col, a)


def glow_dot(img, cx, cy, r, col, alpha):
    x0, x1 = max(0, int(cx - r)), min(W, int(cx + r) + 1)
    y0, y1 = max(0, int(cy - r)), min(H, int(cy + r) + 1)
    if x1 <= x0 or y1 <= y0:
        return
    d = np.hypot(XX[y0:y1, x0:x1] - cx, YY[y0:y1, x0:x1] - cy)
    a = (np.clip(1 - d / r, 0, 1) ** 1.6 * alpha)[..., None]
    sub = img[y0:y1, x0:x1]
    img[y0:y1, x0:x1] = sub * (1 - a) + np.array(col, np.float32) * a


def to_img(a):
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGB').convert('RGBA')


def firework(layer, t, t0, x, y, col, R, n, seed):
    """rising trail then burst, drawn on RGBA layer"""
    d = ImageDraw.Draw(layer)
    rnd = random.Random(seed)
    u = t - t0
    if -0.22 <= u < 0:
        k = (u + 0.22) / 0.22
        hy = lerp(y + 130, y, ease_out(k))
        d.line((x, hy + 34, x, hy), fill=col + (150,), width=3)
        d.ellipse((x - 3, hy - 3, x + 3, hy + 3), fill=(255, 255, 230, 255))
    if not 0 <= u < 0.85:
        return
    k = ease_out(clamp(u / 0.6))
    fade = clamp(1 - (u - 0.35) / 0.5)
    for i in range(n):
        an = 2 * math.pi * i / n + rnd.random() * 0.12
        sp = R * (1.0 if i % 2 == 0 else 0.66) * (0.9 + rnd.random() * 0.2)
        px, py = x + math.cos(an) * sp * k, y + math.sin(an) * sp * k + 34 * u * u
        qx, qy = x + math.cos(an) * sp * k * 0.62, y + math.sin(an) * sp * k * 0.62 + 24 * u * u
        d.line((qx, qy, px, py), fill=col + (int(200 * fade),), width=2)
        s = 3.2 * fade + 0.6
        d.ellipse((px - s, py - s, px + s, py + s), fill=tuple(min(255, c + 90) for c in col) + (int(255 * fade),))
    if u < 0.12:
        r = 20 * (1 - u / 0.12) + 6
        d.ellipse((x - r, y - r, x + r, y + r), fill=(255, 255, 235, 230))


def scraps(layer, t, t0, x, y, n, seed, power, life=1.1):
    """red/gold paper scraps + sparks"""
    u = t - t0
    if not 0 <= u < life:
        return
    d = ImageDraw.Draw(layer)
    rnd = random.Random(seed)
    cols = [(230, 40, 30), (230, 40, 30), (255, 200, 40), (255, 95, 40), (255, 80, 170), (60, 200, 255), (90, 225, 110)]
    for i in range(n):
        an = rnd.random() * 2 * math.pi
        sp = power * (0.35 + rnd.random() * 0.65)
        k = (1 - math.exp(-u * 5)) / 5 * 4.2
        px = x + math.cos(an) * sp * k
        py = y + math.sin(an) * sp * k + 120 * u * u
        w, h = 4 + rnd.random() * 4, 2 + rnd.random() * 3
        rot = rnd.random() * 6 + u * (6 + rnd.random() * 10)
        c, s = math.cos(rot), math.sin(rot)
        pts = [(px + c * a - s * b, py + s * a + c * b) for a, b in ((-w, -h), (w, -h), (w, h), (-w, h))]
        d.polygon(pts, fill=cols[rnd.randrange(len(cols))] + (int(255 * clamp((life - u) / 0.4)),))


def boom(layer, t, t0, x, y, R, seed):
    """cartoon explosion star + shock ring"""
    u = t - t0
    if not 0 <= u < 0.32:
        return
    d = ImageDraw.Draw(layer)
    rnd = random.Random(seed)
    k = ease_out(clamp(u / 0.2))
    fade = clamp(1 - (u - 0.14) / 0.18)
    for col, m in (((255, 60, 40), 1.0), ((255, 170, 30), 0.74), ((255, 240, 90), 0.52), ((255, 255, 245), 0.3)):
        pts = []
        for i in range(22):
            an = math.pi * i / 11 + m
            r = R * m * k * (1.0 if i % 2 == 0 else 0.55) * (0.85 + rnd.random() * 0.3)
            pts.append((x + math.cos(an) * r, y + math.sin(an) * r))
        d.polygon(pts, fill=col + (int(255 * fade),))
    rr = R * 1.45 * k
    d.ellipse((x - rr, y - rr, x + rr, y + rr), outline=(255, 255, 255, int(210 * fade)), width=4)


def add_layer(canvas, layer, glow=3.5):
    g = layer.filter(ImageFilter.GaussianBlur(glow))
    canvas.alpha_composite(g)
    canvas.alpha_composite(layer)


def head_trail(canvas, pts, col_shift, width):
    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for j, c in enumerate(RAINBOW):
        off = (j - 3) * width
        for i in range(len(pts) - 1):
            (x0, y0), (x1, y1) = pts[i], pts[i + 1]
            nx, ny = -(y1 - y0), x1 - x0
            L = math.hypot(nx, ny) or 1
            f = (i + 1) / len(pts)
            d.line((x0 + nx / L * off * f, y0 + ny / L * off * f, x1 + nx / L * off * f, y1 + ny / L * off * f),
                   fill=c + (int(235 * f),), width=max(2, int(width * f) + 1))
    add_layer(canvas, layer, 2.5)


# ---------------- tier configs ----------------
def vals_check(v, total):
    assert sum(v) == total, (sum(v), total)
    return v


TARGET = (165, 335)

C1 = dict(n=1, dur=3.0, total=14, vals=vals_check([3, 2, 4, 2, 3], 14),
          home=[(66, 345)], R=50, booms=[0.95], fly=0.32, vig=0.24,
          absorb=1.95, show=2.05)
C3 = dict(n=3, dur=3.85, total=52, vals=vals_check([4, 3, 5, 3, 4, 3, 4, 3, 5, 3, 4, 3, 4, 4], 52),
          home=[(60, 340), (165, 415), (258, 322)], R=46, booms=[1.05, 1.33, 1.61], fly=0.28, vig=0.48,
          absorb=2.62, show=2.73)
C5 = dict(n=5, dur=4.45, total=96, vals=vals_check([3, 2, 4, 3] * 8, 96),
          home=[(54, 190), (276, 190), (50, 352), (280, 352), (165, 430)], R=42, booms=[1.6] * 5, fly=0.3, vig=0.78,
          absorb=3.1, show=3.2)


def num_spots(n, seed, area, mind, avoid=None):
    rnd = random.Random(seed)
    pts = []
    md = mind
    tries = 0
    while len(pts) < n:
        x, y = rnd.uniform(area[0], area[2]), rnd.uniform(area[1], area[3])
        tries += 1
        if tries > 600:
            md *= 0.96
            tries = 0
        if avoid and avoid[0] < x < avoid[2] and avoid[1] < y < avoid[3]:
            continue
        if all(math.hypot((x - a) * 0.85, y - b) >= md for a, b in pts):
            pts.append((x, y))
            tries = 0
    return pts


def numbers_plan(cfg):
    n = len(cfg['vals'])
    if cfg['n'] == 1:
        spots = [(72, 300), (252, 282), (100, 420), (232, 410), (170, 250)]
    elif cfg['n'] == 3:
        spots = num_spots(n, 7, (30, 225, 300, 455), 54)
    else:
        spots = num_spots(n, 11, (25, 225, 305, 560), 43)
    rnd = random.Random(cfg['n'] * 17)
    out = []
    imp = [b + cfg['fly'] for b in cfg['booms']]
    for i, v in enumerate(cfg['vals']):
        src = i % len(imp)
        if cfg['n'] == 1:
            born = imp[0] + i * 0.055
        elif cfg['n'] == 3:
            born = imp[src] + (i // 3) * 0.05
        else:
            born = imp[0] + i * 0.015
        size = {1: 34, 3: 27, 5: 23}[cfg['n']] + (v - 2) * 3
        c = NUMCOL[i % 5]
        out.append(dict(v=v, born=born, end=spots[i], size=size, spr=text_sprite(f'+{v}', size, c[0], c[1]), j=rnd.random()))
    return out


def num_pos(nm, t):
    """pop from the hit point, fall to its spot and bounce"""
    u = t - nm['born']
    ex, ey = nm['end']
    T = 0.3
    if u < T:
        k = u / T
        x = lerp(TARGET[0], ex, ease_out(k))
        y = lerp(TARGET[1], ey, k) - math.sin(math.pi * k) * (70 + nm['j'] * 30)
        sc, sq = 0.55 + 0.6 * k, 1.0
    else:
        v = u - T
        hop = abs(math.sin(v * math.pi / 0.24)) * 26 * math.exp(-v * 4.2)
        x, y = ex, ey - hop
        sc = 1.0 + 0.15 * math.exp(-v * 9)
        sq = 1 - 0.28 * max(0, 1 - hop / 6) * math.exp(-v * 6) if v > 0.12 else 1.0
    return x, y, sc, sq


def render(cfg):
    n, dur = cfg['n'], cfg['dur']
    frames = []
    nums = numbers_plan(cfg)
    imp = [b + cfg['fly'] for b in cfg['booms']]
    nf = int(round(dur * 1000 / FPS_MS))
    TX, TY = TARGET
    for fi in range(nf):
        t = fi * FPS_MS / 1000
        img = BASE.copy()
        last_imp = imp[-1]

        # ---- background mood (student stays lit) ----
        if n == 3:
            dk = 0.34 * clamp((t - 0.3) / 0.6)
            img = over(img, np.array((28, 10, 52), np.float32), dk * (1 - STUDENT * 0.8) * (1 - UI * 0.6))
        if n == 5:
            dk = 0.80 * clamp((t - 0.15) / 0.9)
            img = over(img, np.array((12, 4, 34), np.float32), dk * (1 - STUDENT * 0.72) * (1 - UI * 0.45))
            ra = 0.25 * clamp((t - 0.3) / 0.7) if t < 1.66 else 0.74
            img = rays(img, TX, 300, t, ra * clamp((t - 0.3) / 0.3), 14 if t >= 1.66 else 9)

        # ---- rainbow behind / around the student ----
        if n == 1 and t > imp[0]:
            # one compact soft halo around the student
            u = t - imp[0]
            a = clamp(u / 0.2)
            rr = 66 + 16 * ease_out(clamp(u / 0.5)) + 2.5 * math.sin(t * 7)
            img = ring_layer(img, 170, 152, rr, 46, 0.42 * a, spin=t * 0.35)
            img = ring_layer(img, 170, 152, rr, 17, 0.95 * a, spin=t * 0.35)
        if n == 3 and t > imp[0]:
            u = t - imp[0]
            img = ring_layer(img, 165, 330, 168, 62, 0.92 * clamp(u / 0.2), radial=True, upper=True, sweep=clamp(u / 0.55))
        if n == 5 and t > cfg['booms'][0] + 0.1:
            u = t - cfg['booms'][0] - 0.1
            a = clamp(u / 0.15)
            img = ring_layer(img, 165, 330, 182, 70, a, radial=True, upper=True, sweep=1)
            img = ring_layer(img, 165, 320, (u * 330) % 260 + 60, 20, 0.85 * a, spin=t * 0.5, sy=1.15)
            img = ring_layer(img, 165, 320, (u * 330 + 130) % 260 + 60, 14, 0.7 * a, spin=-t * 0.5, sy=1.15)

        # ---- heads: state ----
        heads = []
        for i in range(n):
            name, b = ORDER[i], cfg['booms'][i]
            hx, hy = cfg['home'][i]
            cx, cy = CARD[i]
            R = cfg['R']
            if t >= b + cfg['fly']:
                continue
            k = clamp((t - i * 0.05) / 0.3)
            x, y = lerp(cx, hx, ease_out(k)), lerp(cy, hy, ease_out(k))
            r = lerp(25, R, back_out(k))
            rot, sx, sy = 0, 1.0, 1.0
            if k >= 1:
                s0 = 0.3 + i * 0.05
                if n == 3:
                    # one after another: each takes its turn to shake hardest
                    turn = clamp(1 - abs(t - (b - 0.17)) / 0.25)
                    p = clamp((t - s0) / (b - s0))
                    amp = 1.2 + 2.5 * p + 7.5 * turn
                    r *= 1 + 0.08 * p + 0.20 * turn
                else:
                    p = clamp((t - s0) / (b - s0))
                    amp = 1.5 + (7.5 if n == 1 else 8.5) * p * p
                    r *= 1 + (0.22 if n == 1 else 0.2) * p
                if t < b:
                    ph = fi * 2.4 + i * 1.7
                    x += amp * math.sin(ph * 1.31)
                    y += amp * 0.6 * math.cos(ph * 2.07)
                    rot = amp * 1.5 * math.sin(ph)
                    sx = 1 + 0.012 * amp * math.sin(ph * 1.9)
                    sy = 2 - sx
            trail = None
            if t >= b:  # launched by the blast toward the student
                def fp(uu, hx=hx, hy=hy):
                    e = uu ** 1.5
                    return lerp(hx, TX, e), lerp(hy, TY, e) - math.sin(math.pi * uu) * (80 if hy > 390 else 55)
                uu = clamp((t - b) / cfg['fly'])
                x, y = fp(uu)
                r = R * 1.2 * lerp(1.0, 0.55, uu)
                rot = -uu * 540
                trail = [fp(clamp(uu - 0.55 + 0.55 * j / 8)) for j in range(9)]
            heads.append(dict(i=i, name=name, x=x, y=y, r=r, rot=rot, sx=sx, sy=sy, b=b, trail=trail, k=k))

        # ---- blue energy charge (5 only) ----
        if n == 5 and 0.35 < t < 1.6:
            p = clamp((t - 0.35) / 1.2)
            lay = Image.new('RGBA', (W, H), (0, 0, 0, 0))
            d = ImageDraw.Draw(lay)
            rnd = random.Random(fi)
            for j in range(int(30 + 50 * p)):
                an = rnd.random() * 6.283
                ph = (rnd.random() + t * 1.9) % 1
                r0 = lerp(230, 40, ph)
                r1 = r0 + 14 + 34 * p
                col = [(70, 190, 255), (120, 235, 255), (90, 120, 255), (210, 120, 255)][j % 4]
                d.line((TX + math.cos(an) * r0, 320 + math.sin(an) * r0, TX + math.cos(an) * r1, 320 + math.sin(an) * r1),
                       fill=col + (int(80 + 175 * ph),), width=2 + (j % 3 == 0))
            for h in heads:  # arcs from each head to the student
                pts = [(h['x'], h['y'])]
                for s in range(1, 7):
                    f = s / 7
                    pts.append((lerp(h['x'], TX, f) + rnd.uniform(-13, 13), lerp(h['y'], 320, f) + rnd.uniform(-13, 13)))
                pts.append((TX, 320))
                if rnd.random() < 0.35 + 0.6 * p:
                    d.line(pts, fill=(130, 225, 255, 255), width=3)
                    d.line(pts, fill=(255, 255, 255, 255), width=1)
            for q in range(3):
                rr = lerp(210, 30, (t * 1.6 + q / 3) % 1)
                d.ellipse((TX - rr, 320 - rr, TX + rr, 320 + rr), outline=(90, 200, 255, 190), width=3)
            img_i = to_img(img)
            add_layer(img_i, lay, 4)
            img = np.asarray(img_i.convert('RGB'), np.float32).copy()
            glow_dot(img, TX, 322, 30 + 75 * p, (170, 230, 255), 0.55 + 0.35 * p)

        # ---- card rings showing which instructors join ----
        for i in range(n):
            if t < cfg['booms'][i] + 0.6:
                img = ring_layer(img, CARD[i][0], CARD[i][1], 28, 9, 0.95, spin=t * 1.3 + i * 0.2, behind=False)

        # ---- coloured aura behind each head ----
        for h in heads:
            glow_dot(img, h['x'], h['y'], h['r'] * 1.75, RING[h['name']], 0.72 * h['k'])

        canvas = to_img(img)

        # ---- heads, firecrackers ----
        for h in heads:
            if h['trail']:
                head_trail(canvas, h['trail'], 0, {1: 4, 3: 4, 5: 5}[n])
            if t < h['b'] and h['k'] >= 1:
                sw = 7 * math.sin(fi * 1.7 + h['i'])
                ch = h['r'] * (2.3 if n == 1 else 1.95)
                cw = ch * 0.3
                sides = (-1, 1) if h['i'] != 4 else (-1, 1)
                for s in sides:
                    paste_c(canvas, CRACKER, h['x'] + s * h['r'] * 0.93, h['y'] + h['r'] * 0.35 + ch * 0.4, cw, ch, sw * s)
            paste_c(canvas, HEADS[h['name']], h['x'], h['y'], 2 * h['r'] * h['sx'], 2 * h['r'] * h['sy'], h['rot'])
            if t < h['b'] and h['k'] >= 1:  # fuse sparks
                lay = Image.new('RGBA', (W, H), (0, 0, 0, 0))
                d = ImageDraw.Draw(lay)
                rnd = random.Random(fi * 31 + h['i'])
                for s in (-1, 1):
                    px, py = h['x'] + s * h['r'] * 0.93, h['y'] + h['r'] * 0.3
                    for j in range(7):
                        an = rnd.random() * 6.283
                        L = 4 + rnd.random() * 13
                        d.line((px, py, px + math.cos(an) * L, py + math.sin(an) * L), fill=(255, 225, 90, 255), width=2)
                    d.ellipse((px - 3, py - 3, px + 3, py + 3), fill=(255, 255, 240, 255))
                # shake motion marks
                for s in (-1, 1):
                    for j in (0, 1):
                        rr = h['r'] + 7 + j * 7
                        a0 = 180 if s < 0 else 0
                        d.arc((h['x'] - rr, h['y'] - rr, h['x'] + rr, h['y'] + rr), a0 - 62 + (fi % 2) * 8, a0 - 22 + (fi % 2) * 8,
                              fill=RAINBOW[(h['i'] * 2 + j + (s > 0) * 3) % 7] + (240,), width=4)
                add_layer(canvas, lay, 2)

        # ---- explosions ----
        fx = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        for i, b in enumerate(cfg['booms']):
            hx, hy = cfg['home'][i]
            boom(fx, t, b, hx, hy, {1: 72, 3: 80, 5: 92}[n], i)
            if n == 1:  # crackers popping bottom-up just before the main blast
                for j in range(3):
                    boom(fx, t, b - 0.2 + j * 0.07, hx + (-46 if j % 2 == 0 else 46), hy + 85 - j * 25, 22, 50 + j)
            scraps(fx, t, b, hx, hy, {1: 30, 3: 40, 5: 46}[n], 100 + i, {1: 95, 3: 120, 5: 150}[n])
        for i, ti in enumerate(imp if n < 5 else imp[:1]):
            boom(fx, t, ti, TX, TY, {1: 70, 3: 62 + i * 14, 5: 165}[n], 200 + i)
            scraps(fx, t, ti, TX, TY, {1: 26, 3: 30, 5: 130}[n], 300 + i, {1: 120, 3: 150, 5: 240}[n], 1.3)
        fw_cols = [(255, 190, 40), (255, 60, 70), (40, 225, 120), (50, 150, 255), (200, 90, 255), (255, 90, 190), (40, 225, 235)]
        if n == 3:
            for j, (tt, x, y, R) in enumerate([(1.08, 58, 112, 52), (1.38, 262, 92, 56), (1.66, 92, 75, 58),
                                               (2.05, 252, 175, 50), (2.5, 55, 190, 48), (2.95, 235, 105, 54), (3.15, 75, 120, 46)]):
                firework(fx, t, tt, x, y, fw_cols[j % 7], R * 1.18, 24, 400 + j)
        if n == 5:
            r5 = random.Random(5)
            spots = [(55, 105), (270, 95), (165, 62), (45, 260), (285, 265), (100, 75), (245, 165), (60, 470),
                     (275, 480), (150, 80)]
            for j in range(26):
                tt = 1.66 + j * 0.108
                x, y = spots[j % 10]
                firework(fx, t, tt, x + r5.randint(-18, 18), y + r5.randint(-16, 16), fw_cols[j % 7], r5.randint(52, 80), 28, 500 + j)
            # side fountains
            u = t - 1.9
            if u > 0:
                d = ImageDraw.Draw(fx)
                for side, x0 in ((1, 6), (-1, 324)):
                    rnd = random.Random(int(side + 2) * 9)
                    for j in range(46):
                        ph = (rnd.random() + u * 1.35) % 1
                        vx, vy = side * (20 + rnd.random() * 100), 190 + rnd.random() * 250
                        px, py = x0 + vx * ph, 665 - vy * ph * 1.6 + 250 * ph * ph
                        col = fw_cols[j % 7]
                        d.line((px - vx * 0.05, py + vy * 0.06, px, py), fill=col + (int(255 * (1 - ph * 0.6)),), width=3)
        add_layer(canvas, fx, 3.5 if n < 5 else 4.5)

        # ---- camera shake / punch ----
        amp = 0.0
        zoom = 1.0
        if n == 1:
            u = t - imp[0]
            if 0 <= u < 0.15:
                amp = 2.0
        if n == 3:
            for i, ti in enumerate(cfg['booms'] + [imp[-1]]):
                u = t - ti
                if 0 <= u < 0.22:
                    amp = max(amp, (3 + i * 1.2) * (1 - u / 0.22))
        if n == 5:
            if 0.9 < t < 1.6:
                amp = 1 + 3.5 * (t - 0.9) / 0.7
                zoom = 1 + 0.05 * (t - 0.9) / 0.7
            elif t >= 1.6:
                u = t - 1.6
                amp = 15 * math.exp(-u * 2.6)
                zoom = 1.0 + 0.12 * math.exp(-u * 4)
                for tt in (imp[0], cfg['show']):
                    v = t - tt
                    if 0 <= v < 0.35:
                        amp = max(amp, 13 * (1 - v / 0.35))
                        zoom = max(zoom, 1 + 0.08 * (1 - v / 0.35))
        if amp > 0.3 or zoom > 1.001:
            z = max(zoom, 1 + 2.4 * amp / W)
            dx = amp * (1 if fi % 2 else -1) * (0.7 + 0.3 * math.sin(fi * 5.1))
            dy = amp * 0.8 * math.sin(fi * 3.7)
            big = canvas.resize((int(W * z), int(H * z)), Image.BILINEAR)
            ox = int(clamp((big.width - W) / 2 + dx, 0, big.width - W))
            oy = int(clamp((big.height - H) * 0.42 + dy, 0, big.height - H))
            canvas = big.crop((ox, oy, ox + W, oy + H))

        # ---- every frame keeps a colourful mood ----
        img = np.asarray(canvas.convert('RGB'), np.float32)
        vs = cfg['vig']
        if n == 5:
            vs = lerp(0.52, 0.76, clamp(t / 1.6))
        img = vignette(img, t, vs)
        # ---- white flash ----
        if n == 5:
            u = t - cfg['booms'][0]
            if 0 <= u < 0.3:
                a = 0.88 if u < 0.08 else 0.88 * (1 - (u - 0.08) / 0.22) ** 1.5
                img = over(img, np.array((255, 253, 245), np.float32), np.full((H, W), a, np.float32))
        canvas = to_img(img)

        # ---- bouncing numbers ----
        absorbed = 0
        TOT = (165, {1: 392, 3: 392, 5: 385}[n])
        drawn = []
        for idx, nm in enumerate(nums):
            if t < nm['born']:
                continue
            a0 = cfg['absorb'] + idx / len(nums) * 0.22
            if t >= a0 + 0.14:
                absorbed += nm['v']
                continue
            x, y, sc, sq = num_pos(nm, min(t, a0))
            if t > a0:
                k = ((t - a0) / 0.14) ** 1.5
                x, y, sc = lerp(x, TOT[0], k), lerp(y, TOT[1], k), sc * (1 - 0.45 * k)
            s = nm['spr']
            drawn.append((s, x, y, s.width * sc / max(0.8, sq), s.height * sc * sq))
        for s, x, y, w, h in drawn:
            paste_c(canvas, s, x, y, w, h)

        # ---- total ----
        if t >= cfg['show'] and absorbed > 0:
            u = t - cfg['show']
            done = t >= cfg['absorb'] + 0.22 + 0.14
            val = cfg['total'] if done else absorbed
            size = {1: 72, 3: 90, 5: 120}[n]
            sc = lerp(2.0 if n == 5 else 1.5, 1.0, ease_out(clamp(u / 0.22)))
            if done:
                v = t - (cfg['absorb'] + 0.36)
                sc *= 1 + (0.20 if n == 5 else 0.14) * math.exp(-v * 7) + (0.025 * math.sin(v * 9) if n > 1 else 0)
            spr = text_sprite(f'+{val}', size, (255, 250, 130), (255, 120, 0), stroke=(95, 15, 45), sw=size // 11)
            if n == 5:
                sunl = Image.new('RGBA', (W, H), (0, 0, 0, 0))
                d = ImageDraw.Draw(sunl)
                for j in range(16):
                    an = j / 16 * 6.283 + t * 1.3
                    d.polygon([(TOT[0], TOT[1]), (TOT[0] + math.cos(an - 0.09) * 165, TOT[1] + math.sin(an - 0.09) * 105),
                               (TOT[0] + math.cos(an + 0.09) * 165, TOT[1] + math.sin(an + 0.09) * 105)],
                              fill=RAINBOW[j % 7] + (210,))
                canvas.alpha_composite(sunl.filter(ImageFilter.GaussianBlur(1.5)))
            tmp = np.asarray(canvas.convert('RGB'), np.float32).copy()
            glow_dot(tmp, TOT[0], TOT[1], size * 1.35, (255, 255, 225) if n < 5 else (120, 30, 120), 0.6)
            canvas = to_img(tmp)
            paste_c(canvas, spr, TOT[0], TOT[1], spr.width * sc, spr.height * sc)
            lab = text_sprite('武力總增益', {1: 20, 3: 23, 5: 27}[n], (255, 255, 255), (255, 235, 180), path=FONT, stroke=(150, 25, 40), sw=4, inner=(150, 25, 40))
            paste_c(canvas, lab, TOT[0], TOT[1] + size * 0.63, lab.width, lab.height)
            if n == 5 and done:
                v = t - (cfg['absorb'] + 0.36)
                k = back_out(clamp(v / 0.28), 2.5)
                by = 272
                ban = Image.new('RGBA', (304, 82), (0, 0, 0, 0))
                d = ImageDraw.Draw(ban)
                d.polygon([(0, 8), (304, 8), (282, 41), (304, 74), (0, 74), (22, 41)], fill=(255, 205, 50, 255))
                d.polygon([(10, 14), (294, 14), (274, 41), (294, 68), (10, 68), (30, 41)], fill=(215, 25, 45, 255))
                wd = text_sprite('大爆發', 49, (255, 255, 255), (255, 232, 90), path=FONT, stroke=(70, 0, 20), sw=5, inner=(70, 0, 20))
                ban.alpha_composite(wd, ((304 - wd.width) // 2, (82 - wd.height) // 2))
                paste_c(canvas, ban, 165, by, 304 * max(0.05, k), 82 * max(0.05, k), 3)
        frames.append(canvas.convert('RGB'))
    return frames


# ---------------- output ----------------
def encode(frames, path, limit, durations=None, scales=(1.0, 0.94, 0.88, 0.82)):
    durations = durations or [FPS_MS] * len(frames)
    for scale in scales:
        for colors, th in ((200, 8), (160, 12), (128, 16), (96, 22)):
            ims, prev = [], None
            w, h = round(frames[0].width * scale), round(frames[0].height * scale)
            for f in frames:
                a = np.array(f if scale == 1 else f.resize((w, h), Image.LANCZOS), np.int16)
                if prev is not None:
                    a = np.where((np.abs(a - prev).max(axis=2) < th)[..., None], prev, a)
                prev = a
                ims.append(Image.fromarray(a.astype(np.uint8)).quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE))
            buf = io.BytesIO()
            ims[0].save(buf, 'GIF', save_all=True, append_images=ims[1:], duration=durations, loop=0, optimize=True, disposal=1)
            if buf.tell() < limit:
                open(path, 'wb').write(buf.getvalue())
                print(path, w, h, colors, len(ims), sum(durations), round(buf.tell() / 1e6, 2), flush=True)
                return
    raise SystemExit('too big ' + path)


import os, pickle
os.makedirs(OUT, exist_ok=True)
here = os.path.dirname(os.path.abspath(__file__))
if ONLY.startswith('peek'):
    for c in (C1, C3, C5):
        fr = render(c)
        idx = [int(i * (len(fr) - 1) / 11) for i in range(12)]
        sheet = Image.new('RGB', (W * 6, H * 2), 'white')
        for k, i in enumerate(idx):
            sheet.paste(fr[i], ((k % 6) * W, (k // 6) * H))
        sheet.save(f'{here}/peek{c["n"]}.jpg', quality=88)
    raise SystemExit

res = {}
for c in (C1, C3, C5):
    fr = render(c)
    hold = [FPS_MS] * len(fr)
    hold[-1] = {1: 300, 3: 300, 5: 90}[c['n']]
    encode(fr, f'{OUT}/爆發_{c["n"]}人.gif', 7_900_000, hold)
    res[c['n']] = (fr, c)

# side by side
pw, ph, head, gap = 270, 584, 46, 6
total_frames = max(len(v[0]) for v in res.values())
small = {k: [f.resize((pw, ph), Image.LANCZOS) for f in v[0]] for k, v in res.items()}
labels = {k: text_sprite(f'{k} 人', 30, (255, 245, 150), (255, 150, 20), path=FONT, stroke=(60, 15, 40), sw=4) for k in (1, 3, 5)}
combo = []
for i in range(total_frames):
    cv = Image.new('RGBA', (pw * 3 + gap * 2, ph + head), (24, 14, 30, 255))
    for j, k in enumerate((1, 3, 5)):
        x = j * (pw + gap)
        cv.paste(small[k][min(i, len(small[k]) - 1)], (x, head))
        cv.alpha_composite(labels[k], (x + (pw - labels[k].width) // 2, (head - labels[k].height) // 2))
    combo.append(cv.convert('RGB'))
pick = [min(total_frames - 1, int(round(i * 100 / FPS_MS))) for i in range(int(total_frames * FPS_MS / 100) + 1)]
combo = [combo[i] for i in pick]
dur = [100] * len(combo)
dur[-1] = 600
encode(combo, f'{OUT}/並排對比.gif', 11_900_000, dur, scales=(1.0, 0.92, 0.85))

# contact sheet: one row per tier, 8 frames chosen at the key moments
TIMES = {1: [0.14, 0.63, 0.91, 1.05, 1.19, 1.40, 1.75, 2.9],
         3: [0.56, 0.98, 1.12, 1.47, 1.96, 2.24, 2.66, 3.6],
         5: [0.56, 1.40, 1.61, 1.75, 2.03, 2.45, 2.87, 4.3]}
lw = 70
sheet = Image.new('RGB', (lw + 8 * (pw + 4), 3 * (ph + 4)), (24, 14, 30))
for r, k in enumerate((1, 3, 5)):
    sheet.paste(labels[k], (4, r * (ph + 4) + ph // 2 - 20), labels[k])
    for j, tt in enumerate(TIMES[k]):
        i = min(len(small[k]) - 1, int(round(tt * 1000 / FPS_MS)))
        sheet.paste(small[k][i], (lw + j * (pw + 4), r * (ph + 4)))
sheet.save(f'{OUT}/並排抽格.png', optimize=True)
print('sheet', sheet.size, os.path.getsize(f'{OUT}/並排抽格.png') / 1e6)
