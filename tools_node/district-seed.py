# 產生積木清單與示範排列（軍營、住宅區）。改版面改這裡，或直接改 JSON。
import json
W, H = 2048, 768
def P(layer, w, h, atlas='common', **kw): return dict(layer=layer, w=w, h=h, atlas=atlas, **kw)
tree = 'life/mkt/mkt_L2_tree_01_{season}'
pieces = {
 'g_dirt': P('ground', 512, 512, color='#d9c7a6'), 'g_stone': P('ground', 512, 512, color='#c4c9c6'),
 'g_grass': P('ground', 512, 512, color='#b9d99a', seasonal=True), 'g_road': P('ground', 512, 128, color='#e7ddc4'),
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
 'lm_gate': P('landmark', 300, 200, 'han', shape='gate', color='#c9b79a'),
 'lm_beacon': P('landmark', 140, 220, 'han', shape='tower', color='#c9b79a'),
 'lm_arena': P('landmark', 300, 110, 'han', shape='block', color='#d98f6a'),
 'lm_granary': P('landmark', 180, 170, 'han', shape='tower', color='#e2cf8a'),
 'lm_stable': P('landmark', 280, 110, 'han', shape='house', color='#c49a6c'),
 'lm_field': P('landmark', 300, 90, 'common', shape='block', color='#e9dcb4'),
}
ROWS = [520, 300, 80]  # 由遠到近三排的底線
def roads():
    xs = [60, 420, 780, 1024, 1270, 1630, 1990]; ys = [490, 270, 55]
    nodes, edges = {}, []
    for r, y in zip('abc', ys):
        for i, x in enumerate(xs):
            nodes[f'{r}{i}'] = [round(x / W, 3), round(y / H, 3)]
            if i: edges.append([f'{r}{i-1}', f'{r}{i}'])
    edges += [['a3', 'b3'], ['b3', 'c3']]
    return nodes, edges
def build(ident, ground, plan, extra):
    items, spots, buildings = [], [], []
    for i, (sid, piece, x, row, sign) in enumerate(plan):
        base = ROWS[row]; p = pieces[piece]
        items.append(dict(piece=piece, x=x, base=base, **({'flip': True} if i % 3 == 2 else {})))
        if sign: items.append(dict(piece=sign[0], x=x + p['w'] * 0.42, base=base - 4))
        spots.append(dict(id=sid, spot=sid, x=x, base=base, w=p['w'], h=p['h'], label=[x, base + 14]))
        r = [(x - p['w'] / 2) / W, base / H, (x + p['w'] / 2) / W, (base + p['h']) / H]
        buildings.append(dict(id=sid, rect=[round(v, 3) for v in r], door=[round(x / W, 3), round(base / H, 3)]))
    items += [dict(piece=a, x=b, base=c) for a, b, c in extra]
    nodes, edges = roads()
    return dict(id=ident, culture='han', width=W, height=H, ground=ground, items=items, spots=spots,
                roads=dict(headW=0.036, count=12, nodes=nodes, edges=edges, buildings=buildings))
def floor(kind):
    g = [dict(piece=kind, x=x, y=y, w=512, h=512) for x in range(0, W, 512) for y in (0, 512)]
    return g + [dict(piece='g_road', x=x, y=y, w=512, h=44) for x in range(0, W, 512) for y in (468, 248, 34)]
military = build('military', floor('g_dirt'), [
 ('mil_beacon', 'lm_beacon', 130, 0, None), ('mil_city', 'house_m', 420, 0, ('flag',)), ('mil_barracks', 'lm_gate', 1024, 0, ('flag',)),
 ('mil_armory', 'house_m', 1500, 0, ('rack',)), ('mil_granary', 'lm_granary', 1870, 0, ('crate',)),
 ('mil_range', 'lm_field', 330, 1, ('target',)), ('mil_arena', 'lm_arena', 1024, 1, ('flag',)), ('mil_stable', 'lm_stable', 1700, 1, ('crate',)),
 ('mil_ground', 'lm_field', 1024, 2, ('flag',)),
], [('pine', 270, 560), ('pine', 1700, 570), ('tree', 700, 330), ('tree', 1340, 320), ('rock', 80, 300), ('bush', 1960, 310),
    ('rack', 640, 100), ('target', 220, 300), ('target', 460, 300), ('pine', 80, 90), ('tree', 1760, 90), ('rock', 600, 40)])
residence = build('residence', floor('g_grass'), [
 ('home_general', 'house_m', 330, 0, ('lantern',)), ('home_lord', 'house_l', 1360, 0, ('lantern',)),
 ('home_nursery', 'house_m', 620, 1, ('sign',)), ('home_garden', 'lm_field', 1600, 1, ('well',)),
], [('house_s', 700, 520), ('house_s', 1780, 520), ('house_s', 210, 300), ('house_s', 940, 80), ('house_s', 1250, 80),
    ('tree', 90, 520), ('tree', 1000, 540), ('tree', 1960, 520), ('pine', 850, 520), ('bush', 1100, 310), ('bush', 1850, 300),
    ('tree', 420, 90), ('tree', 1700, 90), ('rock', 150, 60), ('well', 1060, 300), ('bush', 760, 90), ('pine', 1960, 110)])
def dump(path, obj):
    with open(path, 'w') as f: json.dump(obj, f, ensure_ascii=False, separators=(',', ':')); f.write('\n')
dump('assets/resources/data/district/pieces.json', dict(_note='第二層積木清單。art 放圖後自動換掉幾何塊；{season} 會換成季節。', pieces=pieces))
dump('assets/resources/data/district/luoyang-military.json', military)
dump('assets/resources/data/district/luoyang-residence.json', residence)
