# 產生積木清單與六區排列（市井區用現成大圖，不在這裡）。改版面改這裡，或直接改 JSON。
import json
W, H = 2048, 768
def P(layer, w, h, atlas='common', **kw): return dict(layer=layer, w=w, h=h, atlas=atlas, **kw)
ROOF, DOOR, TRUNK, WHITE, RED, SOIL, WOOD, WATER, STONE, LEAF, GOLD = '#9a6a58', '#8a7560', '#9a7a58', '#ffffff', '#d9534f', '#b08a62', '#c49a6c', '#8fc6e0', '#aab4b4', '#6fae6a', '#f7c948'
def R(x, y, w, h, c=''): return ['r', c, x, y, w, h]
def Y(c, *pts): return ['p', c, *pts]
def E(cx, cy, rx, ry, c=''): return ['e', c, cx, cy, rx, ry]
def house(roof=ROOF): return [R(.08, 0, .84, .6), Y(roof, 0, .58, .5, 1, 1, .58), R(.42, 0, .16, .32, DOOR)]
def post(x, h=1.0, c=TRUNK): return R(x, 0, .05, h, c)
SHAPES = {
 'house': house(), 'tower': [R(.25, 0, .5, .7), R(.05, .68, .9, .22, ROOF)],
 'gate': [R(.06, 0, .18, .7), R(.76, 0, .18, .7), Y(ROOF, 0, .66, .5, 1, 1, .66)],
 'sign': [R(.44, 0, .12, .5, TRUNK), R(0, .45, 1, .55)],
 'tree': [R(.43, 0, .14, .4, TRUNK), E(.5, .64, .5, .36)],
 'rock': [Y('', 0, 0, .15, .65, .5, 1, .85, .7, 1, 0)],
 'fence': [R(0, .39, 1, .16)] + [R(x, 0, .07, .85) for x in (.04, .27, .5, .73, .9)],
 'laundry': [post(0), post(.95), R(0, .87, 1, .05, TRUNK), R(.12, .36, .22, .5), R(.42, .46, .18, .4, '#f2a0a0'), R(.68, .31, .2, .55, WHITE)],
 'plot': [R(0, 0, 1, 1, SOIL)] + [R(.05, y, .9, .16) for y in (.12, .42, .72)],
 'range': [R(0, 0, 1, 1)] + [E(cx, .5, r * .42, r, c) for cx in (.25, .75) for r, c in ((.38, RED), (.24, WHITE), (.1, RED))],
 'arena': [R(0, 0, 1, .45), post(.02, 1), post(.93, 1), R(.02, .62, .96, .06, RED), R(.02, .84, .96, .06, RED)],
 'drill': [R(0, 0, 1, 1)] + [p for x in (.2, .5, .8) for p in (R(x - .025, .1, .05, .7, TRUNK), R(x - .09, .54, .18, .1, TRUNK), E(x, .82, .045, .12, WOOD))],
 # 官署
 'hall': [R(0, 0, 1, .12, STONE), R(.08, .12, .84, .44), Y(ROOF, 0, .54, .12, .76, .88, .76, 1, .54), Y(ROOF, .2, .76, .5, 1, .8, .76)] + [R(x, .12, .05, .44, RED) for x in (.16, .34, .61, .79)],
 'dais': [R(0, 0, 1, .28), R(.12, .28, .76, .2), R(.24, .48, .52, .14), post(.47, 1), Y(RED, .52, 1, .78, .9, .52, .8)],
 'cage': [R(0, 0, 1, .82), R(0, .82, 1, .18, DOOR)] + [R(x, .06, .05, .7, DOOR) for x in (.12, .29, .46, .63, .8)],
 'observatory': [Y('', .1, 0, .9, 0, .74, .56, .26, .56), R(.18, .56, .64, .08, DOOR), E(.5, .82, .26, .16, GOLD), R(.47, .64, .06, .06, DOOR)],
 'books': [R(0, 0, 1, 1, TRUNK)] + [R(.08 + i * .15, y, .11, .34, c) for y in (.1, .56) for i, c in enumerate((RED, GOLD, WATER, WHITE, LEAF, RED))],
 'lamp': [R(.4, 0, .2, .6, STONE), R(.1, .55, .8, .25, GOLD), Y(STONE, 0, .8, .5, 1, 1, .8)],
 # 文教
 'board': [R(0, 0, 1, 1, WOOD)] + [R(x, .06, .012, .88, DOOR) for x in (.2, .4, .6, .8)] + [E(x, y, .06, .16, c) for x, y, c in ((.3, .35, '#3b3b3b'), (.5, .65, WHITE), (.7, .35, '#3b3b3b'))],
 'stage': house('#7d8fb3') + [E(.16, .2, .1, .14, RED), E(.84, .2, .1, .14, RED)],
 'shrine': [R(0, 0, 1, .1, STONE), R(.2, .1, .6, .5, RED), Y(ROOF, 0, .56, .14, .74, .5, 1, .86, .74, 1, .56), R(.42, .1, .16, .28, GOLD)],
 'clan': house('#6f7f6a') + [R(.36, .4, .28, .14, GOLD)],
 'burner': [R(.15, 0, .1, .3, DOOR), R(.75, 0, .1, .3, DOOR), R(.05, .25, .9, .4, GOLD), R(.47, .65, .06, .35, STONE)],
 'bamboo': [p for x in (.14, .44, .74) for p in (R(x, 0, .1, .86, LEAF), Y('', x + .05, .7, x + .3, .86, x + .05, .82), Y('', x + .05, .82, x - .14, 1, x + .05, .94))],
 # 郊外
 'river': [R(0, .12, 1, .76, WATER)] + [R(x, y, .14, .06, WHITE) for x, y in ((.1, .6), (.4, .34), (.68, .62))],
 'boat': [R(0, 0, 1, .34, WATER), Y('', .08, .46, .92, .46, .76, .18, .24, .18), post(.48, 1), Y(WHITE, .53, 1, .84, .56, .53, .56)],
 'pond': [E(.5, .46, .5, .46, STONE), E(.5, .46, .4, .34, WATER), E(.36, .52, .07, .1, LEAF), E(.64, .36, .06, .08, '#f2a0a0')],
 'peach': [R(.43, 0, .14, .4, TRUNK), E(.5, .66, .5, .34, '#f2a0b4'), E(.3, .7, .07, .06, WHITE), E(.64, .78, .07, .06, WHITE)],
 'ruins': [R(.04, 0, .14, .9), R(.3, 0, .14, .52), R(.72, 0, .14, .72), Y('', .46, 0, .68, .24, .7, 0), R(0, .9, .26, .1, DOOR)],
 'logs': [E(x, y, .15, .24, WOOD) for x, y in ((.18, .24), (.5, .24), (.82, .24), (.34, .66), (.66, .66))] + [E(x, y, .05, .08, TRUNK) for x, y in ((.18, .24), (.5, .24), (.82, .24), (.34, .66), (.66, .66))],
 'tent': [Y('', 0, 0, .5, 1, 1, 0), Y(DOOR, .38, 0, .5, .5, .62, 0), post(.48, 1)],
 'orchard': [R(.43, 0, .14, .4, TRUNK), E(.5, .64, .5, .36)] + [E(x, y, .08, .08, RED) for x, y in ((.3, .6), (.56, .8), (.7, .54))],
 'hive': [E(.5, .3, .5, .3, GOLD), E(.5, .62, .4, .22, GOLD), E(.5, .85, .24, .15, GOLD), E(.5, .26, .1, .1, DOOR)],
 'crop': [R(0, 0, 1, 1, SOIL)] + [Y('', x, y, x + .04, y + .3, x + .08, y) for y in (.1, .55) for x in (.06, .2, .34, .48, .62, .76, .88)],
 'steppe': [Y('', 0, 0, .06, .5, .3, .9, .7, .9, .94, .5, 1, 0), R(.42, 0, .16, .34, DOOR), R(.1, .46, .8, .08, RED)],
 'hay': [E(.5, .42, .5, .42, GOLD), R(.1, .34, .8, .08, SOIL)],
 # 深山
 'peak': [Y('', 0, 0, .34, .86, .5, .66, .66, 1, 1, 0), Y(WHITE, .56, .8, .66, 1, .76, .78), Y(WHITE, .26, .66, .34, .86, .42, .76)],
 'fort': [R(0, 0, 1, .46, TRUNK)] + [Y(WOOD, x, .4, x + .045, .66, x + .09, .4) for x in (0, .13, .26, .65, .78, .91)] + [R(.36, 0, .28, .62, DOOR), R(.3, .62, .4, .12, ROOF), post(.48, 1), Y(RED, .53, 1, .7, .93, .53, .86)],
 'cave': [Y('', 0, 0, .12, .7, .4, 1, .76, .86, 1, 0), E(.5, .16, .2, .36, '#4a4a55')],
 'fall': [R(.2, 0, .6, 1, WATER), R(0, 0, .22, .8, STONE), R(.78, 0, .22, .9, STONE), R(.36, .2, .06, .6, WHITE), R(.58, .1, .06, .7, WHITE)],
}
tree = 'life/mkt/mkt_L2_tree_01_{season}'
def S(layer, w, h, shape, color, atlas='common', **kw): return P(layer, w, h, atlas, parts=SHAPES[shape], color=color, **kw)
def H_(layer, w, h, shape, color, **kw): return S(layer, w, h, shape, color, 'han', **kw)
pieces = {
 'g_dirt': P('ground', 512, 512, color='#d9c7a6'), 'g_stone': P('ground', 512, 512, color='#d2d0c4'),
 'g_grass': P('ground', 512, 512, color='#b9d99a', seasonal=True), 'g_court': P('ground', 512, 512, color='#cfe0b4', seasonal=True),
 'g_hill': P('ground', 512, 512, color='#a9c4a4', seasonal=True),
 'tree': P('nature', 150, 100, art=tree, parts=SHAPES['tree'], color=LEAF),
 'pine': S('nature', 70, 110, 'tree', '#4f9474', seasonal=True), 'bush': S('nature', 60, 40, 'rock', '#8cc47a', seasonal=True),
 'rock': S('nature', 70, 46, 'rock', STONE), 'bamboo': S('nature', 80, 120, 'bamboo', '#8cc47a', seasonal=True),
 'peach': S('nature', 100, 110, 'peach', '#f2a0b4'), 'fruit': S('nature', 100, 110, 'orchard', LEAF, seasonal=True),
 'peak': S('nature', 190, 150, 'peak', '#8d9e98'),
 'house_s': H_('shell', 170, 130, 'house', '#f2e6cf'), 'house_m': H_('shell', 230, 160, 'house', '#f2e6cf'), 'house_l': H_('shell', 320, 190, 'house', '#f2e6cf'),
 'sign': S('deco', 46, 46, 'sign', GOLD), 'lantern': P('deco', 24, 36, color='#e86a4f'), 'rack': S('deco', 80, 52, 'sign', TRUNK),
 'target': S('deco', 46, 60, 'sign', '#e86a4f'), 'flag': S('deco', 34, 96, 'sign', RED), 'well': P('deco', 60, 44, color='#9fb6bd'),
 'crate': P('deco', 52, 40, color=WOOD), 'fence': S('deco', 150, 40, 'fence', TRUNK), 'laundry': S('deco', 130, 70, 'laundry', '#7fb4d9'),
 'plot': S('deco', 150, 56, 'plot', '#8cc47a', seasonal=True), 'lamp': S('deco', 34, 60, 'lamp', STONE), 'books': S('deco', 80, 56, 'books', TRUNK),
 'burner': S('deco', 50, 50, 'burner', GOLD), 'logs': S('deco', 90, 50, 'logs', WOOD), 'hive': S('deco', 46, 52, 'hive', GOLD), 'hay': S('deco', 64, 48, 'hay', GOLD),
 'lm_gate': H_('landmark', 300, 200, 'gate', '#c9b79a'), 'lm_beacon': H_('landmark', 140, 196, 'tower', '#c9b79a'),
 'lm_arena': H_('landmark', 260, 110, 'arena', '#d98f6a'), 'lm_range': H_('landmark', 240, 100, 'range', '#e9dcb4'),
 'lm_drill': H_('landmark', 280, 96, 'drill', '#e9dcb4'), 'lm_garden': S('landmark', 240, 90, 'plot', '#8cc47a', seasonal=True),
 'lm_granary': H_('landmark', 180, 170, 'tower', '#e2cf8a'), 'lm_stable': H_('landmark', 260, 96, 'house', WOOD),
 'lm_hall': H_('landmark', 320, 200, 'hall', '#f2e6cf'), 'lm_dais': H_('landmark', 200, 130, 'dais', '#c9b79a'),
 'lm_prison': H_('landmark', 210, 96, 'cage', '#9c9a92'), 'lm_stars': H_('landmark', 130, 155, 'observatory', '#c9b79a'),
 'lm_board': H_('landmark', 210, 110, 'board', WOOD), 'lm_stage': H_('landmark', 240, 160, 'stage', '#f2e6cf'),
 'lm_shrine': H_('landmark', 240, 170, 'shrine', RED), 'lm_clan': H_('landmark', 260, 165, 'clan', '#f2e6cf'),
 'lm_river': S('landmark', 320, 80, 'river', WATER), 'lm_ferry': S('landmark', 200, 96, 'boat', WOOD), 'lm_spring': S('landmark', 220, 100, 'pond', WATER),
 'lm_peach': S('landmark', 150, 150, 'peach', '#f2a0b4'), 'lm_ruins': S('landmark', 200, 130, 'ruins', '#c6c2b4'), 'lm_forest': S('landmark', 170, 100, 'logs', WOOD),
 'lm_hunt': S('landmark', 170, 120, 'tent', '#d9b98a'), 'lm_bamboo': S('landmark', 160, 150, 'bamboo', LEAF, seasonal=True),
 'lm_orchard': S('landmark', 150, 150, 'orchard', LEAF, seasonal=True), 'lm_farm': S('landmark', 260, 90, 'crop', LEAF, seasonal=True),
 'lm_steppe': S('landmark', 190, 130, 'steppe', '#f2ead8'),
 'lm_deep': S('landmark', 320, 185, 'peak', '#6f8f84'), 'lm_fort': H_('landmark', 340, 170, 'fort', WOOD), 'lm_cave': S('landmark', 270, 155, 'cave', '#9aa29c'),
 'fall': S('nature', 110, 170, 'fall', WATER),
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
government = build('government', floor('g_stone'), [
 ('gov_library', 'house_m', 260, 'a', 10, 'books'), ('gov_hall', 'lm_hall', 1020, 'a', 6, 'flag'), ('gov_vault', 'lm_granary', 1740, 'a', 6, 'crate'),
 ('gov_office', 'house_m', 300, 'b', 14, 'sign'), ('gov_strategy', 'house_m', 800, 'b', 14, 'flag'), ('gov_dais', 'lm_dais', 1330, 'b', 16, 'flag'), ('gov_stargazing', 'lm_stars', 1800, 'b', 8, None),
 ('gov_prison', 'lm_prison', 500, 'c', 14, 'lamp'), ('gov_stable', 'lm_stable', 1500, 'c', 14, 'hay'),
], [('lamp', 780, 'a', 8), ('lamp', 1270, 'a', 8), ('flag', 560, 'a', 10), ('flag', 1480, 'a', 10), ('lamp', 1060, 'b', 20), ('lamp', 1570, 'b', 20),
    ('fence', 160, 'c', 6), ('fence', 830, 'c', 8), ('fence', 1000, 'c', 8), ('lamp', 1150, 'c', 10), ('pine', 90, 'a', 40), ('pine', 1980, 'a', 30), ('pine', 1850, 'c', 30)])
culture = build('culture', floor('g_court'), [
 ('edu_academy', 'lm_gate', 1020, 'a', 6, 'books'), ('edu_temple', 'lm_shrine', 340, 'a', 8, 'burner'), ('edu_clan', 'lm_clan', 1700, 'a', 8, 'burner'),
 ('edu_chess', 'lm_board', 320, 'b', 20, 'lamp'), ('edu_music', 'lm_stage', 880, 'b', 16, 'lamp'), ('edu_tutor', 'house_m', 1600, 'b', 16, 'books'),
], [('books', 700, 'a', 12), ('books', 1340, 'a', 12), ('burner', 850, 'a', 8), ('lamp', 620, 'a', 8), ('lamp', 1420, 'a', 8), ('lamp', 1200, 'b', 24),
    ('bamboo', 80, 'a', 40), ('bamboo', 1970, 'a', 20), ('bamboo', 120, 'c', 20), ('bamboo', 240, 'c', 30), ('bamboo', 1800, 'c', 30), ('bamboo', 1930, 'c', 14),
    ('books', 520, 'c', 14), ('burner', 1000, 'c', 20), ('plot', 700, 'c', 14), ('rock', 1400, 'c', 14), ('peach', 1250, 'c', 24)])
outskirts = build('outskirts', floor('g_grass'), [
 ('out_bamboo', 'lm_bamboo', 130, 'a', 6, None), ('out_forest', 'lm_forest', 620, 'a', 10, None), ('out_hunt', 'lm_hunt', 1150, 'a', 8, 'target'), ('out_orchard', 'lm_orchard', 1650, 'a', 6, 'hive'),
 ('out_peach', 'lm_peach', 210, 'b', 10, None), ('out_spring', 'lm_spring', 640, 'b', 20, None), ('out_ruins', 'lm_ruins', 1320, 'b', 14, None), ('out_steppe', 'lm_steppe', 1800, 'b', 10, 'hay'),
 ('out_river', 'lm_river', 300, 'c', 16, None), ('out_ferry', 'lm_ferry', 800, 'c', 14, None), ('out_farm', 'lm_farm', 1500, 'c', 14, 'hay'),
], [('bamboo', 260, 'a', 30), ('pine', 500, 'a', 20), ('pine', 800, 'a', 24), ('fruit', 1840, 'a', 20), ('peach', 80, 'b', 30), ('peach', 380, 'b', 40),
    ('fence', 990, 'b', 16), ('plot', 1180, 'c', 16), ('plot', 1850, 'c', 16), ('rock', 560, 'c', 12), ('bush', 1000, 'c', 20), ('tree', 1700, 'c', 30)])
mountain = build('mountain', floor('g_hill'), [
 ('mtn_deep', 'lm_deep', 360, 'a', 6, None), ('mtn_fort', 'lm_fort', 1240, 'a', 8, 'flag'), ('mtn_cave', 'lm_cave', 760, 'b', 20, None),
], [('peak', 99, 'a', 30), ('peak', 640, 'a', 30), ('peak', 850, 'a', 20), ('peak', 1760, 'a', 24), ('peak', 1940, 'a', 30), ('pine', 1560, 'a', 14),
    ('fall', 1600, 'b', 16), ('peak', 150, 'b', 30), ('peak', 1880, 'b', 20), ('pine', 380, 'b', 24), ('pine', 450, 'b', 40), ('pine', 1100, 'b', 30), ('pine', 1300, 'b', 20), ('pine', 1400, 'b', 40),
    ('rock', 560, 'b', 16), ('rock', 1220, 'c', 14), ('pine', 130, 'c', 20), ('pine', 260, 'c', 36), ('pine', 620, 'c', 20), ('pine', 900, 'c', 30), ('rock', 800, 'c', 14),
    ('pine', 1500, 'c', 24), ('pine', 1640, 'c', 40), ('pine', 1900, 'c', 20), ('bush', 1000, 'c', 14), ('logs', 1150, 'b', 20)])
def dump(path, obj):
    with open(path, 'w') as f: json.dump(obj, f, ensure_ascii=False, separators=(',', ':')); f.write('\n')
dump('assets/resources/data/district/pieces.json', dict(_note='第二層積木清單。art 放圖後自動換掉幾何塊；{season} 會換成季節。', pieces=pieces))
dump('assets/resources/data/district/luoyang-military.json', military)
dump('assets/resources/data/district/luoyang-residence.json', residence)
for name, layout in (('government', government), ('culture', culture), ('outskirts', outskirts), ('mountain', mountain)):
    dump(f'assets/resources/data/district/luoyang-{name}.json', layout)
