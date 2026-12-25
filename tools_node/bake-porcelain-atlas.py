# Bakes the porcelain UI atlas (white porcelain glaze with a thin gold rim) and its sprite-frame meta.
# Per-pixel height field + lighting, numpy/cv2 only. Text is never baked; regions are written into
# assets/resources/ui-spec/skins/premium-kit-default.json (kit.materials.porcelain.regions).
# Flat style: thin side wall and gold line, short faint shadow; pressed darkens in place instead of sinking.
# usage: python tools_node/bake-porcelain-atlas.py
import json, os, uuid
import numpy as np, cv2
from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT_DIR = os.path.join(ROOT, 'assets', 'resources', 'ui', 'porcelain')
CONFIG = os.path.join(ROOT, 'assets', 'resources', 'ui-spec', 'skins', 'premium-kit-default.json')
SS = 2  # supersampling
PX = 2  # atlas pixels per css px
PAD_RENDER = 20.0
# shadow margin kept around each sprite, css px: left, top, right, bottom
CROP = (6, 3, 6, 9)
ATLAS_W, ATLAS_H, GAP = 1024, 512, 2
# kind: face role, content width, height, corner radius (css), side thickness, crackle strength
KINDS = {
    'main': ('primary', 140, 46, 23, 1.4, 0.4),
    'sub': ('secondary', 130, 46, 14, 1.3, 0.4),
    'square': ('secondary', 56, 56, 13, 1.2, 0.4),
    'capsule': ('secondary', 68, 34, 17, 0.8, 0.2),
    'plate': ('secondary', 200, 48, 15, 0.8, 0.16),
}
STATES = ('normal', 'pressed', 'disabled')


def hx(c):
    return np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255


def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t[..., None]


def blur(a, s):
    return cv2.GaussianBlur(a, (0, 0), max(s, 0.3))


# ---------- textures (sampled in css units so every zoom shows the same grain) ----------
def vnoise(X, Y, cell, seed):
    rng = np.random.default_rng(seed)
    g = rng.random((256, 256)).astype(np.float32)
    return cv2.remap(g, (X / cell) % 255, (Y / cell) % 255, cv2.INTER_CUBIC, borderMode=cv2.BORDER_WRAP)


def fbm(X, Y, cell, seed, octaves=4):
    out, amp, tot = 0, 1.0, 0
    for i in range(octaves):
        out = out + amp * vnoise(X, Y, cell / 2 ** i, seed + i)
        tot += amp
        amp *= 0.55
    return out / tot


def crackle(X, Y, cell, seed, width):
    """Glaze crazing: thin lines along Voronoi borders."""
    Xw = X + (fbm(X, Y, 7, seed + 20) - 0.5) * cell * 0.7
    Yw = Y + (fbm(X, Y, 7, seed + 40) - 0.5) * cell * 0.7
    gx, gy = np.floor(Xw / cell), np.floor(Yw / cell)
    f1 = np.full(X.shape, 1e9, np.float32)
    f2 = f1.copy()
    rng = np.random.default_rng(seed)
    jx, jy = rng.random((64, 64)).astype(np.float32), rng.random((64, 64)).astype(np.float32)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            cx, cy = gx + dx, gy + dy
            ix, iy = (cx % 64).astype(np.int32), (cy % 64).astype(np.int32)
            d = np.hypot(Xw - (cx + jx[iy, ix]) * cell, Yw - (cy + jy[iy, ix]) * cell)
            nearer = d < f1
            f2 = np.where(nearer, f1, np.minimum(f2, d))
            f1 = np.where(nearer, d, f1)
    return 1 - sm(0, width, f2 - f1)


def celadon_face(tint, deep):
    def face(u, v, X, Y):
        pool = fbm(X, Y, 26, 31)
        img = mix(np.ones(v.shape + (3,), np.float32) * hx(tint), hx(deep), np.clip(sm(0.35, 0.75, pool) * 0.45 + sm(0.45, 1.0, v) * 0.4, 0, 1))
        specks = sm(0.86, 0.95, vnoise(X, Y, 0.9, 33))
        return img * (1 - 0.04 * specks)[..., None]
    return face


def M(face, rim, side, gloss):
    return dict(face=face, rim=rim, side=side, gloss=gloss)


GOLD_STOPS = ([0.0, 0.35, 0.6, 0.82, 1.0], ['#4a2e08', '#8c6420', '#d1a548', '#f6dd92', '#fffaf0'])


def gold_map(t):
    cols = np.array([hx(c) for c in GOLD_STOPS[1]])
    return np.stack([np.interp(t, GOLD_STOPS[0], cols[:, i]) for i in range(3)], -1).astype(np.float32)


def flat_face(top, bottom):
    """No grain: a nine-slice middle stretches both ways."""
    def face(u, v, X, Y):
        return mix(np.ones(v.shape + (3,), np.float32) * hx(top), hx(bottom), np.clip(v, 0, 1))
    return face


ROLES = {
    'primary': M(celadon_face('#5cb3c9', '#1f6f8e'), 0.8, '#7c5a22', 1.0),
    'secondary': M(celadon_face('#eef3ec', '#b9d0c8'), 0.8, '#8a6b2e', 1.0),
    'panel_porcelain': M(flat_face('#f4f7f1', '#dce9e3'), 1.0, '#8a6b2e', 0.55),
    'panel_titan': M(flat_face('#1f4a94', '#0b2150'), 1.0, '#6b4a17', 0.55),
}


def sdf_rrect(X, Y, cx, cy, w, h, r):
    px = np.abs(X - cx) - (w / 2 - r)
    py = np.abs(Y - cy) - (h / 2 - r)
    return np.hypot(np.maximum(px, 0), np.maximum(py, 0)) + np.minimum(np.maximum(px, py), 0) - r


def render(role, w, h, r, k_out, state='normal', thick=4.0, crack=1.0, seed_off=(0, 0)):
    """Returns (RGBA float image at k_out px per css, padding in css)."""
    m = ROLES[role]
    k = k_out * SS
    pad = PAD_RENDER
    W, H = int(round((w + pad * 2) * k)), int(round((h + pad * 2) * k))
    X, Y = np.meshgrid((np.arange(W, dtype=np.float32) + 0.5) / k - pad, (np.arange(H, dtype=np.float32) + 0.5) / k - pad)
    pressed, disabled = state == 'pressed', state == 'disabled'
    T = thick
    drop = thick - T  # pressed keeps its place
    Yt = Y - drop
    r = min(r, h / 2)
    sd = sdf_rrect(X, Yt, w / 2, h / 2, w, h, r)
    d = -sd
    top = np.clip(d * k + 0.5, 0, 1)
    side_sd = sdf_rrect(X, Y, w / 2, h / 2 + (drop + thick) / 2, w, h + thick - drop, r)
    side = np.clip(-side_sd * k + 0.5, 0, 1)

    # height field (css units): rounded bevel, shallow dome, raised rim, engraved ink
    R = min(3.2, h * 0.16)
    t = np.clip(d / R, 0, 1)
    hgt = R * 0.6 * np.sqrt(np.clip(1 - (1 - t) ** 2, 0, 1))
    u = np.clip(X / w, 0, 1)
    v = np.clip(Yt / h, 0, 1)
    hgt = hgt + min(1.3, h * 0.035) * np.clip(1 - (2 * u - 1) ** 4, 0, 1) * np.clip(1 - (2 * v - 1) ** 2, 0, 1)
    rim = m['rim']
    rim_mask = np.zeros_like(d)
    if rim:
        rim_mask = np.clip((rim - d) * k + 0.5, 0, 1) * top
        ridge = np.clip(1 - ((d - rim * 0.5) / (rim * 0.62)) ** 2, 0, 1)
        hgt = hgt * (1 - rim_mask * 0.4) + ridge * rim * 0.6 - np.exp(-((d - rim - 0.35) / 0.3) ** 2) * 0.25
    hgt = blur(hgt.astype(np.float32), 0.35 * k)

    gy, gx = np.gradient(hgt)
    gx, gy = gx * k, gy * k
    nz = 1 / np.sqrt(gx * gx + gy * gy + 1)
    nx, ny = -gx * nz, -gy * nz
    L = np.array([-0.38, -0.66, 0.65], np.float32)
    L /= np.linalg.norm(L)
    Hh = L + np.array([0, 0, 1], np.float32)
    Hh /= np.linalg.norm(Hh)
    diff = np.clip(nx * L[0] + ny * L[1] + nz * L[2], 0, 1) / L[2]
    ndh = np.clip(nx * Hh[0] + ny * Hh[1] + nz * Hh[2], 0, 1)
    ry = 2 * nz * ny  # reflected view vector, vertical part
    rx = 2 * nz * nx

    Xs, Ys = X + seed_off[0], Yt + seed_off[1]
    base = m['face'](u, v, Xs, Ys).astype(np.float32)
    c1 = crackle(Xs, Ys, 13.0, 3, 0.55)
    c2 = crackle(Xs, Ys, 5.5, 11, 0.30)
    line = np.clip(c1 * 0.42 + c2 * 0.16, 0, 1) * crack
    flat = role.startswith('panel')
    base = mix(base, hx('#6d5a3a') if role == 'secondary' else hx('#0f4256'), line)
    shade = 0.50 + 0.50 * np.clip(diff, 0, 1.6)
    col = base * shade[..., None]
    if rim:
        env = np.clip(0.50 - ry * 0.62 + 0.20 * np.sin(rx * 7 + u * 9) + 0.10 * (vnoise(Xs * 0.08, Ys, 0.4, 61) - 0.5), 0, 1)
        gold = gold_map(env) + (ndh ** 40)[..., None] * 0.55
        col = col * (1 - rim_mask[..., None]) + gold * rim_mask[..., None]

    # gloss: sharp highlight, softbox reflection, window band over the upper face, fresnel edge
    g = m['gloss'] * (0.45 if pressed else 1.0) * (0.25 if disabled else 1.0)
    spec = ndh ** 90 * 0.95 + ndh ** 18 * 0.16
    softbox = sm(-0.95, -0.55, ry) * (1 - sm(-0.45, -0.15, ry))
    edge_curve = 0.46 - 0.16 * (2 * u - 1) ** 2 + 0.05 * (u - 0.5)
    band = (1 - sm(edge_curve - 0.025, edge_curve + 0.025, v)) * sm(rim + 1.0, rim + 2.2, d) * (1 - 0.75 * v / 0.46)
    streak = np.exp(-(((u - 0.17) / 0.11) ** 2 + ((v - 0.20) / 0.055) ** 2)) + 0.6 * np.exp(-(((u - 0.33) / 0.018) ** 2 + ((v - 0.19) / 0.04) ** 2))
    fres = (1 - nz) ** 2
    light = spec + softbox * 0.20 + np.clip(band, 0, 1) * 0.26 + streak * 0.40 * sm(1.5, 3.0, d)
    if flat:
        light = spec * 0.6
    col = col + (light * g)[..., None]
    col = col + (hx('#ffe9c4') - col) * (fres * np.clip(ny, 0, 1) * 0.55)[..., None]
    col = col * (1 - 0.22 * np.exp(-np.maximum(d, 0) / 0.55))[..., None]  # dark hairline edge
    if pressed:
        inner = blur(np.clip(1 - top, 0, 1).astype(np.float32), 2.2 * k)
        sh = np.zeros_like(inner)
        o = int(2.4 * k)
        sh[o:] = inner[:-o]
        col = col * (1 - 0.35 * sh)[..., None] * 0.86

    # side wall
    sv = np.clip((Y - h + 2) / (thick + 2), 0, 1)
    scol = np.ones((H, W, 3), np.float32) * hx(m['side'])
    scol = scol * (1.45 - 0.95 * sv)[..., None]
    scol = scol * (0.72 + 0.5 * np.sin(np.clip(u, 0.02, 0.98) * np.pi) ** 0.5)[..., None]
    scol = scol + (np.exp(-((u - 0.22) / 0.09) ** 2) * 0.22 + np.exp(-((sv - 0.72) / 0.09) ** 2) * 0.12)[..., None]

    rgb = scol * (1 - top[..., None]) + col * top[..., None]
    alpha = np.maximum(side, top)
    if disabled:
        lum = (rgb * np.array([0.3, 0.59, 0.11], np.float32)).sum(-1, keepdims=True)
        chroma = np.repeat(lum, 3, -1)
        rgb = chroma * 0.62 + 0.20 + (rgb - chroma) * 0.08

    # shadows
    def shifted(a, dy, s):
        mtx = np.float32([[1, 0, 0], [0, 1, dy * k]])
        return blur(cv2.warpAffine(a, mtx, (W, H)), s * k)

    lift = 0.6 if pressed else 1.0
    sil = alpha.astype(np.float32)
    shadow = 1 - (1 - 0.20 * shifted(sil, 1.6 * lift, 1.8 * lift + 0.4)) * (1 - 0.26 * shifted(sil, 0.6 * lift, 0.6))
    if disabled:
        shadow *= 0.6
    out_a = alpha + shadow * (1 - alpha)
    out = np.clip(rgb, 0, 1) * alpha[..., None] + hx('#1a0d05') * (shadow * (1 - alpha))[..., None]
    out = out / np.maximum(out_a, 1e-4)[..., None]
    rgba = np.dstack([out, out_a]).astype(np.float32)
    # premultiplied downsample to avoid dark fringes
    pm = rgba.copy()
    pm[..., :3] *= pm[..., 3:]
    pm = cv2.resize(pm, (W // SS, H // SS), interpolation=cv2.INTER_AREA)
    pm[..., :3] /= np.maximum(pm[..., 3:], 1e-4)
    return np.clip(pm, 0, 1), pad


def bake(kind, state):
    role, w, h, r, thick, crack = KINDS[kind]
    img, pad = render(role, w, h, r, PX, state, thick, crack)
    l, t, rt, b = CROP
    x0, y0 = int((pad - l) * PX), int((pad - t) * PX)
    out = img[y0:y0 + (h + t + b) * PX, x0:x0 + (w + l + rt) * PX].copy()
    # fade the shadow out before the sprite edge so no rectangle shows around it
    H, W = out.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W]
    edge = np.minimum(np.minimum(xx, W - 1 - xx), np.minimum(yy, H - 1 - yy))
    out[..., 3] *= np.where(out[..., 3] < 0.9, np.clip(edge / 6.0, 0, 1), 1.0)
    return out


# nine-slice panels: content css size, corner radius, side thickness, corner cap (css) kept unstretched
PANEL_SIZE, PANEL_RADIUS, PANEL_THICK, PANEL_CAP = 72, 16, 1.0, 24
PANEL_ATLAS_W, PANEL_ATLAS_H = 512, 256


def gilt_trim():
    """Inner gold line and corner frets, drawn large then downsampled; straight runs survive stretching."""
    z = 8 * PX
    size = PANEL_SIZE * z
    ink = Image.new('L', (size, size), 0)
    d = ImageDraw.Draw(ink)
    d.rounded_rectangle([6 * z, 6 * z, size - 6 * z, size - 6 * z], radius=10 * z, outline=255, width=int(0.8 * z))
    corner = Image.new('L', (size, size), 0)
    c = ImageDraw.Draw(corner)
    fret = [(10, 19), (10, 10), (19, 10), (19, 16), (13, 16), (13, 13), (16, 13)]
    c.line([(x * z, y * z) for x, y in fret], fill=255, width=int(1.1 * z), joint='curve')
    for turned in (corner, corner.transpose(Image.FLIP_LEFT_RIGHT), corner.transpose(Image.FLIP_TOP_BOTTOM),
                   corner.transpose(Image.ROTATE_180)):
        ink = Image.fromarray(np.maximum(np.asarray(ink), np.asarray(turned)))
    return np.asarray(ink.resize((PANEL_SIZE * PX, PANEL_SIZE * PX), Image.LANCZOS), np.float32) / 255


def bake_panel(role):
    img, pad = render(role, PANEL_SIZE, PANEL_SIZE, PANEL_RADIUS, PX, 'normal', PANEL_THICK, 0.0)
    l, t, rt, b = CROP
    x0, y0 = int((pad - l) * PX), int((pad - t) * PX)
    out = img[y0:y0 + (PANEL_SIZE + t + b) * PX, x0:x0 + (PANEL_SIZE + l + rt) * PX].copy()
    trim = gilt_trim()
    n = trim.shape[0]
    face = out[t * PX:t * PX + n, l * PX:l * PX + n, :3]
    below = np.roll(trim, PX, 0)
    face *= (1 - 0.45 * np.clip(below - trim, 0, 1))[..., None]
    gold = gold_map(np.tile(np.linspace(0.85, 0.5, n, dtype=np.float32)[:, None], (1, n)))
    face[:] = face * (1 - trim[..., None]) + gold * trim[..., None]
    H, W = out.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W]
    edge = np.minimum(np.minimum(xx, W - 1 - xx), np.minimum(yy, H - 1 - yy))
    out[..., 3] *= np.where(out[..., 3] < 0.9, np.clip(edge / 6.0, 0, 1), 1.0)
    return out


def bake_panels():
    atlas = np.zeros((PANEL_ATLAS_H, PANEL_ATLAS_W, 4), np.float32)
    l, t, rt, b = [v * PX for v in CROP]
    cap = PANEL_CAP * PX
    regions, x = {}, 0
    for material, role in (('porcelain', 'panel_porcelain'), ('titan', 'panel_titan')):
        img = bake_panel(role)
        h, w = img.shape[:2]
        atlas[0:h, x:x + w] = img
        regions[material] = {
            'atlas': 'ui/porcelain/panel_atlas/spriteFrame',
            'border': [l + cap, rt + cap],
            'borderV': [t + cap, b + cap],
            'pad': [l, t, rt, b],
            'states': {state: [x, 0, w, h] for state in STATES},
        }
        x += w + GAP
    png = os.path.join(OUT_DIR, 'panel_atlas.png')
    Image.fromarray((atlas * 255 + 0.5).astype(np.uint8), 'RGBA').save(png, optimize=True)
    write_meta(png + '.meta', 'panel_atlas', PANEL_ATLAS_W, PANEL_ATLAS_H)
    print(json.dumps(regions, separators=(',', ':')))


def pack(sprites):
    """Shelf packing, tallest first."""
    order = sorted(sprites, key=lambda n: (-sprites[n].shape[0], -sprites[n].shape[1], n))
    shelves, places = [], {}
    for name in order:
        h, w = sprites[name].shape[:2]
        for shelf in shelves:
            if h <= shelf[1] and shelf[2] + w <= ATLAS_W:
                places[name] = (shelf[2], shelf[0], w, h)
                shelf[2] += w + GAP
                break
        else:
            y = shelves[-1][0] + shelves[-1][1] + GAP if shelves else 0
            if y + h > ATLAS_H:
                raise SystemExit('atlas too small at ' + name)
            shelves.append([y, h, w + GAP])
            places[name] = (0, y, w, h)
    return places


def write_meta(path, name, w=ATLAS_W, h=ATLAS_H):
    if os.path.exists(path):
        return
    uid = str(uuid.uuid4())
    half_w, half_h = w / 2, h / 2
    meta = {
        'ver': '1.0.27', 'importer': 'image', 'imported': True, 'uuid': uid, 'files': ['.json', '.png'],
        'subMetas': {
            '6c48a': {'importer': 'texture', 'uuid': uid + '@6c48a', 'displayName': name, 'id': '6c48a', 'name': 'texture',
                      'userData': {'wrapModeS': 'clamp-to-edge', 'wrapModeT': 'clamp-to-edge', 'minfilter': 'linear',
                                   'magfilter': 'linear', 'mipfilter': 'none', 'anisotropy': 0, 'isUuid': True,
                                   'imageUuidOrDatabaseUri': uid, 'visible': False},
                      'ver': '1.0.22', 'imported': True, 'files': ['.json'], 'subMetas': {}},
            'f9941': {'importer': 'sprite-frame', 'uuid': uid + '@f9941', 'displayName': name, 'id': 'f9941', 'name': 'spriteFrame',
                      'userData': {'trimThreshold': 1, 'rotated': False, 'offsetX': 0, 'offsetY': 0, 'trimX': 0, 'trimY': 0,
                                   'width': w, 'height': h, 'rawWidth': w, 'rawHeight': h, 'borderTop': 0, 'borderBottom': 0,
                                   'borderLeft': 0, 'borderRight': 0, 'packable': False, 'pixelsToUnit': 100, 'pivotX': 0.5,
                                   'pivotY': 0.5, 'meshType': 0,
                                   'vertices': {'rawPosition': [-half_w, -half_h, 0, half_w, -half_h, 0, -half_w, half_h, 0, half_w, half_h, 0],
                                                'indexes': [0, 1, 2, 2, 1, 3], 'uv': [0, h, w, h, 0, 0, w, 0],
                                                'nuv': [0, 0, 1, 0, 0, 1, 1, 1], 'minPos': [-half_w, -half_h, 0],
                                                'maxPos': [half_w, half_h, 0]},
                                   'isUuid': True, 'imageUuidOrDatabaseUri': uid + '@6c48a', 'atlasUuid': '', 'trimType': 'none'},
                      'ver': '1.0.12', 'imported': True, 'files': ['.json'], 'subMetas': {}},
        },
        'userData': {'type': 'sprite-frame', 'fixAlphaTransparencyArtifacts': False, 'hasAlpha': True, 'redirect': uid + '@6c48a'},
    }
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(meta, f, indent=2)
        f.write('\n')


def main():
    sprites = {kind + '_' + state: bake(kind, state) for kind in KINDS for state in STATES}
    places = pack(sprites)
    atlas = np.zeros((ATLAS_H, ATLAS_W, 4), np.float32)
    for name, (x, y, w, h) in places.items():
        atlas[y:y + h, x:x + w] = sprites[name]
    os.makedirs(OUT_DIR, exist_ok=True)
    png = os.path.join(OUT_DIR, 'porcelain_atlas.png')
    Image.fromarray((atlas * 255 + 0.5).astype(np.uint8), 'RGBA').save(png, optimize=True)
    write_meta(png + '.meta', 'porcelain_atlas')
    l, t, rt, b = [v * PX for v in CROP]
    regions = {}
    for kind, (_, w, h, r, _, _) in KINDS.items():
        cap = min(int((r + 2) * PX), w * PX // 2 - 1)
        regions[kind] = {
            'border': [l + cap, rt + cap],
            'pad': [l, t, rt, b],
            'states': {state: list(places[kind + '_' + state]) for state in STATES},
        }
    print(json.dumps(regions, separators=(',', ':')))
    print('atlas %dx%d, %.2f MB in memory (RGBA8888), %d KB on disk' % (ATLAS_W, ATLAS_H, ATLAS_W * ATLAS_H * 4 / 1048576, os.path.getsize(png) // 1024))

    bake_panels()


if __name__ == '__main__':
    main()
