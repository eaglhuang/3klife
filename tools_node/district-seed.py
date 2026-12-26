# 產生積木清單與示範排列（軍營、住宅區）。改版面改這裡，或直接改 JSON。
import json
W, H = 2048, 768
def P(layer, w, h, atlas='common', **kw): return dict(layer=layer, w=w, h=h, atlas=atlas, **kw)
tree = 'life/mkt/mkt_L2_tree_01_{season}'
pieces = {
 'g_dirt': P('ground', 512, 512, color='#d9c7a6'), 'g_stone': P('ground', 512, 512, color='#c4c9c6'),
 'g_grass': P('ground', 512, 512, color='#b9d99a', seasonal=True),
 'tree': P('nature', 150, 100, art=tree, shape='tree', color='#6fae6a'),
 'pine': P('nature', 70, 110, shape='tree', color='#4f9474', seasonal=True),
 'bush': P('nature', 60, 40, shape='rock', color='#8cc47a', seasonal=True),
 'rock': P('nature', 70, 46, shape='rock', color='#aab4b4'),
 'house_s': P('shell', 170, 130, 'han', shape='house', color='#f2e6cf'),
 'house_m': P('shell', 230, 160, 'han', shape='house', color='#f2e6cf'),
 'house_l': P('shell', 320, 190, 'han', shape='house', color='#f2e6cf'),
 'sign': P('deco', 46, 46, shape='sign', color='#f7c948'), 'lantern': P('deco', 24, 36, shape='block', color='#e86a4f'),
 'rack': P('deco', 80, 52, shape='sign', color='#9a7a58'), 'target': P('deco', 46, 60, shape='sign', color='#e86a4f'),
 'flag': P('deco', 34, 96, shape='sign', color='#d9534f'), 'well': P('deco', 60, 44, shape='block', color='#9fb6bd'),
 'crate': P('deco', 52, 40, shape='block', color='#c49a6c'),
 'fence': P('deco', 150, 40, shape='fence', color='#9a7a58'),
 'laundry': P('deco', 130, 70, shape='laundry', color='#7fb4d9'),
 'plot': P('deco', 150, 56, shape='plot', color='#8cc47a', seasonal=True),
 'lm_gate': P('landmark', 300, 200, 'han', shape='gate', color='#c9b79a'),
 'lm_beacon': P('landmark', 140, 196, 'han', shape='tower', color='#c9b79a'),
 'lm_arena': P('landmark', 260, 110, 'han', shape='arena', color='#d98f6a'),
 'lm_range': P('landmark', 240, 100, 'han', shape='range', color='#e9dcb4'),
 'lm_drill': P('landmark', 280, 100, 'han', shape='drill', color='#e9dcb4'),
 'lm_garden': P('landmark', 240, 90, 'common', shape='plot', color='#8cc47a', seasonal=True),
 'lm_granary': P('landmark', 180, 170, 'han', shape='tower', color='#e2cf8a'),
 'lm_stable': P('landmark', 280, 110, 'han', shape='house', color='#c49a6c'),
 'lm_field': P('landmark', 300, 90, 'common', shape='block', color='#e9dcb4'),
}
# 三條高低起伏的路（由遠到近），再用斜的岔路接起來
XS = [60, 420, 780, 1024, 1270, 1630, 1990]
ROADS = {'a': [505, 488, 508, 500, 488, 508, 492], 'b': [262, 240, 230, 256, 276, 252, 236], 'c': [44, 62, 34, 44, 64, 40, 50]}
LINKS = [('a1', 'b2'), ('a3', 'b3'), ('a5', 'b4'), ('b0', 'c1'), ('b3', 'c4'), ('b6', 'c5')]
ROAD_W = 30
HALF = ROAD_W / 2
def road_y(row, x):
    ys = ROADS[row]
    if x <= XS[0]: return ys[0]
    for i in range(1, len(XS)):
        if x <= XS[i]: return ys[i-1] + (ys[i] - ys[i-1]) * (x - XS[i-1]) / (XS[i] - XS[i-1])
    return ys[-1]
def roads():
    nodes, edges = {}, []
    for r, ys in ROADS.items():
        for i, (x, y) in enumerate(zip(XS, ys)):
            nodes[f'{r}{i}'] = [round(x / W, 3), round(y / H, 3)]
            if i: edges.append([f'{r}{i-1}', f'{r}{i}'])
    return nodes, edges + [list(e) for e in LINKS]
NODES, EDGES = roads()

# 下面的規則與 DistrictAssembly 的 districtOnRoad／districtOverlaps 同一套，排版時先避開
def crosses(p, q, l, r, b, t):
    lo, hi = 0.0, 1.0
    for d, v in ((p[0]-q[0], p[0]-l), (q[0]-p[0], r-p[0]), (p[1]-q[1], p[1]-b), (q[1]-p[1], t-p[1])):
        if d == 0:
            if v < 0: return False
            continue
        u = v / d
        if d < 0: lo = max(lo, u)
        else: hi = min(hi, u)
        if lo > hi: return False
    return True
def on_road(l, r, b, t):
    for a, c in EDGES:
        p = (NODES[a][0]*W, NODES[a][1]*H); q = (NODES[c][0]*W, NODES[c][1]*H)
        if crosses(p, q, l-HALF-1, r+HALF+1, b-HALF-1, t+HALF+1): return True
    return False
def fits(box, taken, label_top):
    l, r, b, t = box
    if l < 4 or r > W - 4 or b < 0 or max(t, label_top or 0) > H - 8: return False
    if label_top and on_road(l, r, b, label_top): return False
    if not label_top and on_road(l, r, b, min(t, b + 12)): return False
    return all(min(r, o[1]) + 6 <= max(l, o[0]) or min(t, o[3]) + 4 <= max(b, o[2]) for o in taken)
def near(x, y, p, taken, label):
    """離想要的位置最近、不擋路也不相碰的落點"""
    best = None
    for dy in range(-90, 92, 2):
        for dx in range(-420, 422, 6):
            cost = abs(dx) + 3 * abs(dy)
            if best and cost >= best[0]: continue
            bx, by = x + dx, y + dy
            box = (bx - p['w']/2, bx + p['w']/2, by, by + p['h'])
            if fits(box, taken, by + p['h'] + 32 if label else 0): best = (cost, bx, by, box)
    if not best: raise SystemExit(f'擺不下：{x},{y} {p}')
    return best[1], best[2], best[3]
def build(ident, ground, plan, extra):
    items, spots, buildings, taken, decos = [], [], [], [], []
    for i, (sid, piece, x, row, up, deco) in enumerate(plan):
        p = pieces[piece]
        x, base, box = near(x, round(road_y(row, x) + HALF + 6 + up), p, taken, True)
        taken.append((box[0], box[1], box[2], box[3] + 32))
        items.append(dict(piece=piece, x=x, base=base, **({'flip': True} if i % 3 == 2 else {})))
        if deco: decos.append((deco, x + p['w'] / 2 + 10 + pieces[deco]['w'] / 2, base))
        # 店名放屋頂上方，不壓在門上
        spots.append(dict(id=sid, spot=sid, x=x, base=base, w=p['w'], h=p['h'], label=[x, base + p['h'] + 18]))
        r = [(x - p['w'] / 2) / W, base / H, (x + p['w'] / 2) / W, (base + p['h']) / H]
        buildings.append(dict(id=sid, rect=[round(v, 3) for v in r], door=[round(x / W, 3), round(base / H, 3)]))
    for a, x, base in decos + [(a, x, round(road_y(r, x) + HALF + 4 + u)) for a, x, r, u in extra]:
        x, base, box = near(round(x), base, pieces[a], taken, False)
        taken.append(box)
        items.append(dict(piece=a, x=x, base=base))
    return dict(id=ident, culture='han', width=W, height=H, ground=ground, items=items, spots=spots,
                road=dict(width=ROAD_W, color='#eadfc2'),
                roads=dict(headW=0.036, count=12, nodes=NODES, edges=EDGES, buildings=buildings))
def floor(kind):
    return [dict(piece=kind, x=x, y=y, w=512, h=512 if y == 0 else H - 512) for x in range(0, W, 512) for y in (0, 512)]
# 軍營：營門居中，柵欄圍邊，旗與兵器架多、樹少
military = build('military', floor('g_dirt'), [
 ('mil_beacon', 'lm_beacon', 130, 'a', 6, None), ('mil_city', 'house_m', 500, 'a', 24, 'flag'), ('mil_barracks', 'lm_gate', 1020, 'a', 8, 'flag'),
 ('mil_armory', 'house_m', 1450, 'a', 30, 'rack'), ('mil_granary', 'lm_granary', 1820, 'a', 4, 'crate'),
 ('mil_range', 'lm_range', 260, 'b', 10, 'target'), ('mil_arena', 'lm_arena', 880, 'b', 40, 'flag'), ('mil_stable', 'lm_stable', 1620, 'b', 12, 'crate'),
 ('mil_ground', 'lm_drill', 1150, 'c', 16, 'flag'),
], [('fence', 310, 'a', 4), ('fence', 700, 'a', 6), ('fence', 800, 'a', 6), ('fence', 1270, 'a', 8), ('flag', 850, 'a', 12),
    ('flag', 1990, 'a', 8), ('rack', 620, 'b', 16), ('rack', 1280, 'b', 20), ('rack', 1900, 'b', 14),
    ('target', 90, 'b', 20), ('target', 470, 'b', 14), ('fence', 180, 'c', 6), ('fence', 340, 'c', 6), ('fence', 1700, 'c', 8), ('fence', 1860, 'c', 8),
    ('rack', 620, 'c', 20), ('flag', 900, 'c', 14), ('pine', 1980, 'b', 30), ('tree', 80, 'c', 70), ('rock', 1500, 'c', 14)])
# 住宅區：井、晾衣、菜圃散在屋前屋後
residence = build('residence', floor('g_grass'), [
 ('home_general', 'house_m', 330, 'a', 10, 'lantern'), ('home_lord', 'house_l', 1360, 'a', 6, 'lantern'),
 ('home_nursery', 'house_m', 660, 'b', 34, 'sign'), ('home_garden', 'lm_garden', 1560, 'b', 12, 'well'),
], [('house_s', 700, 'a', 30), ('house_s', 1800, 'a', 14), ('house_s', 200, 'b', 16), ('house_s', 1900, 'b', 40), ('house_s', 620, 'c', 26), ('house_s', 1330, 'c', 30),
    ('well', 1020, 'b', 18), ('well', 420, 'c', 16), ('laundry', 950, 'a', 24), ('laundry', 430, 'b', 30), ('laundry', 900, 'c', 36),
    ('plot', 1150, 'b', 14), ('plot', 1150, 'c', 16), ('plot', 1620, 'c', 12), ('plot', 1800, 'c', 24),
    ('fence', 210, 'c', 10), ('tree', 100, 'a', 40), ('tree', 1968, 'a', 30), ('pine', 850, 'a', 46), ('bush', 1100, 'a', 14), ('tree', 1968, 'c', 30), ('rock', 80, 'c', 16)])
def dump(path, obj):
    with open(path, 'w') as f: json.dump(obj, f, ensure_ascii=False, separators=(',', ':')); f.write('\n')
dump('assets/resources/data/district/pieces.json', dict(_note='第二層積木清單。art 放圖後自動換掉幾何塊；{season} 會換成季節。', pieces=pieces))
dump('assets/resources/data/district/luoyang-military.json', military)
dump('assets/resources/data/district/luoyang-residence.json', residence)
