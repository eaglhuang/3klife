# 離線產生 assets/resources/data/story-head-crop.json（劇情大頭裁切資料：圖名 → cx、top、ratio，皆為圖的比例）。
# 來源：
#   1. 輪廓法（alpha）定頭頂與頭中心（與舊版第三版相同）。
#   2. 立繪（portrait）：頭頂往下 0.22 圖高、頭中心左右各 0.10 圖寬內找膚色塊，微調 cx（最多 ±0.05 圖寬）與邊長
#      （邊長限制在圖高 0.19～0.27；找不到可信的臉就用 0.23）。
#   3. 半身像（bust，高 ≥700）：只用輪廓法，與第三版相同。
#   4. 人工校正：tools_node/gen-story-head-crop-manual.json（圖名 → 任一或多個欄位；"drop": true 表示刪除），最後合併，重跑不會遺失。
# 用法：python tools_node/gen-story-head-crop.py            寫出 JSON
#       python tools_node/gen-story-head-crop.py --check    只檢查：校正檔每筆有對應圖、框在圖內，不寫檔
# 需要：Pillow、numpy、scipy。
import json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..')).replace('\\', '/')
GEN = ROOT + '/assets/resources/sprites/generals'
OUT = ROOT + '/assets/resources/data/story-head-crop.json'
MANUAL = HERE.replace('\\', '/') + '/gen-story-head-crop-manual.json'
SCRIPT_REL = 'tools_node/gen-story-head-crop.py'
ALPHA = 200
TALL_MIN = 700
K_FACE = 0.32            # 輪廓法：邊長 ≈ 人物高 × 0.32（與第三版相同）
MARGIN = 0.04            # 頭頂上方留白（占人物高）
PORTRAIT_FALLBACK = 0.23
PORTRAIT_RATIO_MIN, PORTRAIT_RATIO_MAX = 0.19, 0.27
FACE_WIN_Y = 0.22        # 膚色搜尋：頭頂往下 0.22 圖高
FACE_WIN_X = 0.10        # 膚色搜尋：頭中心左右各 0.10 圖寬
CX_MAX_SHIFT = 0.05      # cx 最多移動 ±0.05 圖寬
FACE_TARGET = 0.33       # 邊長 = 臉高 ÷ 0.33（臉高目標約三成）


def figure(a, W, H):
    m = a >= ALPHA
    cnt = m.sum(axis=1)
    thr = max(15, 0.10 * cnt.max())
    good = cnt >= thr
    run = np.array([good[i:i + 4].all() for i in range(H)] + [False] * 3)
    rows = np.where(run[:H])[0]
    if len(rows) == 0:
        return None, None
    top0 = int(rows[0])
    bot = int(np.where(good)[0][-1])
    return top0, bot - top0 + 1


def head_cx_hist(a, W, top0, Hf):
    """頭中心（圖寬比例）：頭頂下 2%～20% 人物高的不透明欄位和，平滑後的峰值。"""
    m = a >= ALPHA
    band = m[top0 + int(Hf * 0.02):top0 + max(2, int(Hf * 0.20))]
    col = band.sum(axis=0).astype(float)
    k = max(3, W // 12)
    sm = np.convolve(col, np.ones(k) / k, mode='same')
    return (float(np.argmax(sm)) + 0.5) / W if sm.max() > 0 else 0.5


def skin_mask(rgb, ok):
    r = rgb[..., 0].astype(int); g = rgb[..., 1].astype(int); b = rgb[..., 2].astype(int)
    mx = np.maximum(np.maximum(r, g), b); mn = np.minimum(np.minimum(r, g), b)
    s = (r > 95) & (g > 40) & (b > 20) & (mx - mn > 15) & (np.abs(r - g) > 15) & (r > g) & (r > b)
    return s & ok


def face_in_window(rgb, a, W, H, top0, cx_px):
    """頭頂往下 0.22H、頭中心左右各 0.10W 內，最大的膚色塊。回傳 (cx 像素, 高度 px) 或 None。"""
    y0 = top0
    y1 = min(H, int(top0 + FACE_WIN_Y * H))
    x0 = max(0, int(cx_px - FACE_WIN_X * W))
    x1 = min(W, int(cx_px + FACE_WIN_X * W))
    ok = np.zeros(a.shape, dtype=bool)
    ok[y0:y1, x0:x1] = a[y0:y1, x0:x1] >= ALPHA
    sk = ndimage.binary_opening(skin_mask(rgb, ok), structure=np.ones((3, 3)))
    lab, n = ndimage.label(sk, structure=np.ones((3, 3)))
    if n == 0:
        return None
    sizes = ndimage.sum(sk, lab, range(1, n + 1))
    k = int(np.argmax(sizes)) + 1
    if sizes[k - 1] < 0.0015 * W * H:        # 太小不是臉
        return None
    blob = lab == k
    rows = np.where(blob.any(axis=1))[0]
    cols = np.where(blob.any(axis=0))[0]
    fh = int(rows[-1] - rows[0] + 1)
    fcx = (cols[0] + cols[-1] + 1) / 2
    return fcx, fh


def analyze(path, kind):
    im = Image.open(path).convert('RGBA'); W, H = im.size
    arr = np.array(im)
    a = arr[..., 3]
    if (a < 128).mean() < 0.02:
        return None   # 不透明底：沒有 alpha，不列（走統一比例）
    top0, Hf = figure(a, W, H)
    if top0 is None:
        return None
    cx = head_cx_hist(a, W, top0, Hf)
    info = {'flag': ''}
    ratio = None
    if kind == 'portrait':
        f = face_in_window(arr[..., :3], a, W, H, top0, cx * W)
        if f is not None:
            fcx, fh = f
            if abs(fcx / W - cx) <= CX_MAX_SHIFT:
                cx = fcx / W
            ratio = min(PORTRAIT_RATIO_MAX, max(PORTRAIT_RATIO_MIN, fh / (FACE_TARGET * H)))
            info['face_h'] = fh
        else:
            ratio = PORTRAIT_FALLBACK
            info['flag'] = 'no-face-fallback'
    if ratio is None:
        ratio = K_FACE * Hf / H
    S = min(W, H, round(ratio * H))
    y = max(0.0, top0 - MARGIN * Hf)
    if y + S > H:
        y = H - S
    if y > top0:                      # 頭頂被切：縮小邊長，保住頭頂
        y = max(0, top0 - 2)
        S = min(S, H - y)
        info['flag'] = (info['flag'] + ' shrunk').strip()
    x = max(0, min(W - S, round(cx * W - S / 2)))
    return {'cx': round((x + S / 2) / W, 4), 'top': round(float(y) / H, 4), 'ratio': round(S / H, 4), **info}


def main():
    check_only = '--check' in sys.argv
    raw = {}
    for f in sorted(os.listdir(GEN)):
        if f.endswith('_portrait.png'):
            r = analyze(f'{GEN}/{f}', 'portrait')
            if r:
                raw[f[:-4]] = r
    for f in sorted(os.listdir(GEN + '/bust')):
        if f.endswith('_bust.png') and Image.open(f'{GEN}/bust/{f}').size[1] >= TALL_MIN:
            r = analyze(f'{GEN}/bust/{f}', 'bust')
            if r:
                raw[f[:-4]] = r
    out = {k: {'cx': r['cx'], 'top': r['top'], 'ratio': r['ratio']} for k, r in raw.items()}
    manual = json.load(open(MANUAL, encoding='utf-8')) if os.path.exists(MANUAL) else {}
    for k, v in manual.items():
        if v.get('drop'):
            out.pop(k, None)        # 不對且來不及修：刪除，執行時走統一比例
            continue
        out.setdefault(k, {}).update(v)
    out = dict(sorted(out.items()))
    flagged = {k: r['flag'] for k, r in raw.items() if r['flag']}
    print('entries', len(out), 'auto-flagged', len(flagged), 'manual', len(manual))
    for k, v in flagged.items():
        print('  flag', k, v)
    if check_only:
        bad = []
        for k in manual:
            isb = k.endswith('_bust')
            p = f'{GEN}/bust/{k}.png' if isb else f'{GEN}/{k}.png'
            if not os.path.exists(p):
                bad.append(k + ' 無對應圖'); continue
            W, H = Image.open(p).size
            if manual[k].get('drop'):
                continue
            e = out[k]
            ratio = e.get('ratio', 0.75 if H < TALL_MIN else 0.42)   # 沒填 ratio：與執行時統一比例相同
            side = min(W, H, round(ratio * H))
            x = e.get('cx', 0.5) * W - side / 2; y = e.get('top', 0) * H
            if x < 0 or y < 0 or x + side > W + 0.5 or y + side > H + 0.5 or side < 1:
                bad.append(k + ' 框超出圖')
        print('manual check', 'OK' if not bad else bad)
        return
    doc = {'schema': 'story-head-crop.v1',
           'note': f'離線腳本產生（{SCRIPT_REL}）；人工校正見 tools_node/gen-story-head-crop-manual.json。'
                   'cx＝框中心÷圖寬，top＝裁切上緣÷圖高，ratio＝邊長÷圖高。真半身（高<700）不列，走統一比例。',
           'entries': out}
    open(OUT, 'w', encoding='utf-8', newline='\n').write(json.dumps(doc, ensure_ascii=False, indent=1) + '\n')
    print('wrote', OUT)


if __name__ == '__main__':
    main()
