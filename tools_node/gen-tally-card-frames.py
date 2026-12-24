# -*- coding: utf-8 -*-
"""產生虎符戰場卡「鑄金印璽」七階外框（白綠藍紫金紅彩）。

輸出：assets/resources/ui/tiger-tally/theme/tally_frame_<階>.png（2 倍解析度）
  卡面 287x142，四周各留 10 設計單位給外光暈與探出卡外的包角／牌匾／菱章 → 614x324。
  卡圖視窗透明（卡圖墊在框圖下面）；框、包角、牌匾、菱章底、圓幣底、底部暗帶都烤在圖裡，文字一律由 Cocos Label 疊上。
  主題資料 ui-spec/tiger-tally-card-theme.json 的 frameMargin 要等於下面的 MARGIN。
.meta 比照 tally_frame_placeholder.png.meta（texture 匯入）；已存在的 .meta 不覆寫（保留 uuid）。
"""
import colorsys
import json
import os
import uuid

from PIL import Image, ImageChops, ImageDraw, ImageFilter

W, H, MARGIN = 287, 142, 10
OUT_SCALE, SS = 2, 3
S = OUT_SCALE * SS
CQ = W / 100.0  # 設計稿的 1cqw
OUT_DIR = os.path.join(os.path.dirname(__file__), '..', 'assets', 'resources', 'ui', 'tiger-tally', 'theme')

# (階, a 亮, b 主, c 暗, 外光暈 RGBA 或 None, 是否有包角)
TIERS = [
    ('white', '#f2f2f4', '#8d9097', '#4a4d55', None, False),
    ('green', '#b9e3a8', '#4f8a5a', '#1f4230', None, False),
    ('blue', '#bfe0ff', '#3f77c4', '#132e59', '#3f8cff55', True),
    ('purple', '#e6c4ff', '#8a4fcb', '#35135c', '#a861ff88', True),
    ('gold', '#fff1b8', '#d09a24', '#6b4708', '#ffc94699', True),
    ('red', '#ffd9a0', '#c33a22', '#4d0b05', '#ff5a2eaa', True),
    ('rainbow', '#ffd6f4', '#d466b4', '#3a2266', '#ff8ae0bb', True),
]
INK = (26, 18, 6, 255)

size = ((W + 2 * MARGIN) * S, (H + 2 * MARGIN) * S)


def rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in range(0, len(h), 2))


def px(v):
    return int(round(v * S))


def box(x0, y0, x1, y1):
    """卡面座標（左上為原點，設計單位）→ 畫布像素"""
    return [px(x0 + MARGIN), px(y0 + MARGIN), px(x1 + MARGIN) - 1, px(y1 + MARGIN) - 1]


def mask_rrect(x0, y0, x1, y1, r):
    m = Image.new('L', size, 0)
    ImageDraw.Draw(m).rounded_rectangle(box(x0, y0, x1, y1), px(r), fill=255)
    return m


def layer(color, mask):
    """單色圖層；color 為 RGB 或 RGBA"""
    a = color[3] if len(color) == 4 else 255
    im = Image.new('RGBA', size, color[:3] + (0,))
    im.putalpha(mask.point(lambda v: v * a // 255))
    return im


def lerp_stops(stops, t):
    for (p0, c0), (p1, c1) in zip(stops, stops[1:]):
        if t <= p1:
            k = 0 if p1 == p0 else max(0.0, (t - p0) / (p1 - p0))
            return tuple(int(round(u + (v - u) * k)) for u, v in zip(c0, c1))
    return stops[-1][1]


def gradient(x0, y0, x1, y1, stops, dx, dy):
    """沿 (dx,dy) 方向的線性漸層，鋪滿指定矩形（CSS linear-gradient 同義）"""
    bx = box(x0, y0, x1, y1)
    w, h = bx[2] - bx[0] + 1, bx[3] - bx[1] + 1
    n = (dx * dx + dy * dy) ** 0.5
    dx, dy = dx / n, dy / n
    length = abs(w * dx) + abs(h * dy)
    # 低解析度算完放大：漸層本來就平滑，省時間
    sw, sh = max(2, w // SS), max(2, h // SS)
    small = Image.new('RGB', (sw, sh))
    small.putdata([
        lerp_stops(stops, 0.5 + (((i + 0.5) / sw - 0.5) * w * dx + ((j + 0.5) / sh - 0.5) * h * dy) / length)
        for j in range(sh) for i in range(sw)
    ])
    full = Image.new('RGB', size)
    full.paste(small.resize((w, h), Image.BILINEAR), (bx[0], bx[1]))
    return full


def paint(canvas, fill_rgb, mask):
    im = fill_rgb.convert('RGBA')
    im.putalpha(mask)
    canvas.alpha_composite(im)


def shadow(canvas, mask, color, blur, dy=0.0, keep_out=None):
    moved = Image.new('L', size, 0)
    moved.paste(mask, (0, px(dy)))
    moved = moved.filter(ImageFilter.GaussianBlur(px(blur)))
    if keep_out is not None:
        moved = ImageChops.subtract(moved, keep_out)
    canvas.alpha_composite(layer(color, moved))


def rainbow_shift(im):
    """彩階：色相沿橫向轉一圈（保留透明度）。設計稿是整卡色相輪播，這裡烤成靜態彩虹。"""
    w, h = im.size
    out = im.copy()
    bands = 72
    for i in range(bands):
        x0, x1 = w * i // bands, w * (i + 1) // bands
        hsv = im.crop((x0, 0, x1, h)).convert('RGB').convert('HSV')
        hch, s, v = hsv.split()
        hch = hch.point(lambda p, o=int(256 * i / bands): (p + o) % 256)
        piece = Image.merge('HSV', (hch, s, v)).convert('RGBA')
        piece.putalpha(im.crop((x0, 0, x1, h)).getchannel('A'))
        out.paste(piece, (x0, 0))
    return out


def fade_edges(im, width=3.0):
    """畫布最外圈淡出，光暈不會被切成直線"""
    m = Image.new('L', size, 0)
    ImageDraw.Draw(m).rectangle([px(width), px(width), size[0] - px(width), size[1] - px(width)], fill=255)
    m = m.filter(ImageFilter.GaussianBlur(px(width / 2)))
    im.putalpha(ImageChops.multiply(im.getchannel('A'), m))
    return im


def render(a, b, c, glow, corners):
    a, b, c = rgb(a), rgb(b), rgb(c)
    canvas = Image.new('RGBA', size, (0, 0, 0, 0))
    card = mask_rrect(0, 0, W, H, 3.2 * CQ)
    inset = 3 * CQ
    window = mask_rrect(inset, inset, W - inset, H - inset, 1.4 * CQ)

    # 外陰影與品階光暈（只畫在卡外）
    shadow(canvas, card, (0, 0, 0, 170), 1.0 * CQ, dy=1.0 * CQ, keep_out=card)
    if glow:
        spread = mask_rrect(-CQ, -CQ, W + CQ, H + CQ, 4.2 * CQ)
        shadow(canvas, spread, rgb(glow), 1.3 * CQ, keep_out=card)

    # 厚金屬斜面框（135 度漸層）
    metal = gradient(0, 0, W, H, [(0, a), (.22, b), (.40, c), (.52, a), (.70, b), (.86, c), (1, a)], 1, 1)
    paint(canvas, metal, ImageChops.subtract(card, window))
    # 斜面立體感：左上亮邊、右下暗邊
    for dx, color in ((0.9, (255, 255, 255, 120)), (-0.9, (0, 0, 0, 130))):
        moved = Image.new('L', size, 0)
        moved.paste(card, (px(dx), px(dx)))
        canvas.alpha_composite(layer(color, ImageChops.subtract(card, moved)))

    # 卡圖視窗外緣：內圈深線、外圈亮線
    ring_a = mask_rrect(inset - CQ, inset - CQ, W - inset + CQ, H - inset + CQ, 2.4 * CQ)
    ring_d = mask_rrect(inset - .5 * CQ, inset - .5 * CQ, W - inset + .5 * CQ, H - inset + .5 * CQ, 1.9 * CQ)
    canvas.alpha_composite(layer(a, ImageChops.subtract(ring_a, ring_d)))
    canvas.alpha_composite(layer((13, 12, 10), ImageChops.subtract(ring_d, window)))

    # 底部暗帶（壓在卡圖上，讓名稱與星級看得清楚）
    top = H - inset - 17 * CQ
    ramp = Image.new('L', (1, 256))
    ramp.putdata([min(221, int(221 * (i / 255) / 0.7)) for i in range(256)])
    bx = box(inset, top, W - inset, H - inset)
    alpha = Image.new('L', size, 0)
    alpha.paste(ramp.resize((bx[2] - bx[0] + 1, bx[3] - bx[1] + 1)), (bx[0], bx[1]))
    canvas.alpha_composite(layer((0, 0, 0), ImageChops.multiply(alpha, window)))

    # 包角（藍階以上）
    if corners:
        out, arm, th = -.6 * CQ, 10.3 * CQ, 1.3 * CQ
        m = Image.new('L', size, 0)
        d = ImageDraw.Draw(m)
        for x, sx in ((out, 1), (W - out, -1)):
            for y, sy in ((out, 1), (H - out, -1)):
                d.rectangle(box(min(x, x + sx * arm), min(y, y + sy * th), max(x, x + sx * arm), max(y, y + sy * th)), fill=255)
                d.rectangle(box(min(x, x + sx * th), min(y, y + sy * arm), max(x, x + sx * th), max(y, y + sy * arm)), fill=255)
        shadow(canvas, m, (0, 0, 0, 230), .5 * CQ)
        canvas.alpha_composite(layer(a, m))

    # 上緣中央稀有度牌匾（下方兩角圓）
    pw, ph, ptop, r, bw = 24 * CQ, 8.8 * CQ, -1.6 * CQ, 3 * CQ, .5 * CQ
    px0, px1 = (W - pw) / 2, (W + pw) / 2

    def plaque(grow):
        m = Image.new('L', size, 0)
        ImageDraw.Draw(m).rounded_rectangle(box(px0 + grow, ptop + grow, px1 - grow, ptop + ph - grow), px(r - grow),
                                            fill=255, corners=(False, False, True, True))
        return m

    shadow(canvas, plaque(0), (0, 0, 0, 150), .6 * CQ, dy=.6 * CQ)
    canvas.alpha_composite(layer(INK, plaque(0)))
    paint(canvas, gradient(px0, ptop, px1, ptop + ph, [(0, a), (1, b)], 0, 1), plaque(bw))

    # 左上菱形兵種章：先畫正方形再轉 45 度
    center, side = 8 * CQ, 12.8 * CQ

    def diamond(shrink):
        half = side / 2 - shrink
        m = mask_rrect(center - half, center - half, center + half, center + half, max(.4 * CQ, 1.6 * CQ - shrink))
        return m.rotate(45, resample=Image.BICUBIC, center=(px(center + MARGIN), px(center + MARGIN)))

    shadow(canvas, diamond(0), (0, 0, 0, 220), .7 * CQ, dy=.6 * CQ)
    canvas.alpha_composite(layer(INK, diamond(0)))
    d_half = side * 0.707
    seal = gradient(center - d_half, center - d_half, center + d_half, center + d_half, [(0, a), (.55, b), (1, c)], 0, 1)
    paint(canvas, seal, diamond(.6 * CQ))
    # 章心壓暗一點，白色兵種字在亮色階也讀得清楚
    canvas.alpha_composite(layer((0, 0, 0, 80), diamond(2.6 * CQ)))

    # 右下圓幣（糧耗）
    dia, edge = 14.8 * CQ, 1.4 * CQ
    cx0, cy0 = W - edge - dia, H - edge - dia

    def disc(shrink):
        m = Image.new('L', size, 0)
        ImageDraw.Draw(m).ellipse(box(cx0 + shrink, cy0 + shrink, cx0 + dia - shrink, cy0 + dia - shrink), fill=255)
        return m

    shadow(canvas, disc(0), (0, 0, 0, 180), .6 * CQ, dy=.4 * CQ)
    canvas.alpha_composite(layer(a, disc(0)))
    core = disc(.9 * CQ)
    paint(canvas, Image.new('RGB', size, (42, 28, 10)), core)
    hi = Image.new('L', size, 0)
    hx, hy = cx0 + dia * .35, cy0 + dia * .30
    ImageDraw.Draw(hi).ellipse(box(hx - dia * .22, hy - dia * .22, hx + dia * .22, hy + dia * .22), fill=255)
    hi = ImageChops.multiply(hi.filter(ImageFilter.GaussianBlur(px(dia * .16))), core)
    canvas.alpha_composite(layer((138, 106, 58), hi))
    return canvas


def write_meta(png):
    meta_path = png + '.meta'
    if os.path.exists(meta_path):
        return
    uid = str(uuid.uuid4())
    name = os.path.splitext(os.path.basename(png))[0]
    meta = {
        "ver": "1.0.27", "importer": "image", "imported": True, "uuid": uid, "files": [".json", ".png"],
        "subMetas": {"6c48a": {
            "importer": "texture", "uuid": uid + "@6c48a", "displayName": name, "id": "6c48a", "name": "texture",
            "userData": {
                "wrapModeS": "clamp-to-edge", "wrapModeT": "clamp-to-edge", "minfilter": "linear", "magfilter": "linear",
                "mipfilter": "none", "anisotropy": 0, "isUuid": True, "imageUuidOrDatabaseUri": uid, "visible": False,
            },
            "ver": "1.0.22", "imported": True, "files": [".json"], "subMetas": {},
        }},
        "userData": {"type": "texture", "fixAlphaTransparencyArtifacts": False, "hasAlpha": True, "redirect": uid + "@6c48a"},
    }
    with open(meta_path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(json.dumps(meta, indent=2) + '\n')


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for tier, a, b, c, glow, corners in TIERS:
        im = render(a, b, c, glow, corners)
        if tier == 'rainbow':
            im = rainbow_shift(im)
        im = fade_edges(im).resize(((W + 2 * MARGIN) * OUT_SCALE, (H + 2 * MARGIN) * OUT_SCALE), Image.LANCZOS)
        out = os.path.abspath(os.path.join(OUT_DIR, f'tally_frame_{tier}.png'))
        im.save(out, optimize=True)
        write_meta(out)
        print('saved', out, im.size)


if __name__ == '__main__':
    main()
