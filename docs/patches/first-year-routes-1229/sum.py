import json, glob, collections, os, sys
R = sys.argv[1]
G = collections.defaultdict(list)
for f in glob.glob(os.path.join(R, '*.json')):
    tag, route, seed = os.path.basename(f)[:-5].split('-')
    G[tag].append((route, int(seed), json.load(open(f, encoding='utf-8'))))
for tag, l in sorted(G.items()):
    c = collections.Counter(); mins = [10**9] * 3; drop = collections.defaultdict(list); first = collections.Counter(); firstwin = collections.Counter(); traj = collections.Counter(); ex = []
    for route, seed, d in l:
        c['runs'] += 1; c['stuck'] += bool(d['stuck']); c['errors'] += bool(d['errors'])
        if d['stuck'] and len(ex) < 3: ex.append(d['stuck'][:120])
        wars = {}; fought = False
        for s in d['seasons']:
            for j, k in enumerate(('food', 'gold', 'silver')): mins[j] = min(mins[j], s['end'][k])
            if len(s.get('mine') or []) < 2: c['city_lost'] += 1
            for w in s.get('pwars', []): wars[w['id']] = w
            for e in s['events']:
                if e.startswith('守城:'):
                    _, kind, res, food = e.split(':'); a, b = food[1:].split('->'); drop[(kind, res)].append(int(a) - int(b))
                    if kind == '圍城' and not fought: fought = True; firstwin[res] += 1
                if e.startswith('先不理後出征'): c[e] += 1
        for w in wars.values():
            if w['start'] < 4: c['year1_war'] += 1
        if wars:
            w = min(wars.values(), key=lambda w: w['start'])
            first[(w['by'], '第%d年第%d季' % (w['start'] // 4 + 1, w['start'] % 4 + 1))] += 1
            traj[('持續%s季' % ('?' if w['end'] is None else w['end'] - w['start']), w['out'])] += 1
        c['wars=%d' % len(wars)] += 1
    print(tag, dict(c), 'min food/gold/silver', mins, ex)
    print('  守城 扣糧(最小,最大,次數):', {k: (min(v), max(v), len(v)) for k, v in drop.items()})
    print('  第一次圍城 攻方/季別:', dict(first)); print('  第一場圍城戰結果:', dict(firstwin)); print('  第一場戰事 長度/結局:', dict(traj))
