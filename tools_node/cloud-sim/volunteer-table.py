"""自告奮勇門檻表：python3 volunteer-table.py vol-8.json vol-14.json vol-20.json
規則：加權主屬性≥門檻且 EAGER 且可派；每位武將每季最多自薦 1 件，每季最多 3 件（最大配對，是上限值）。"""
import json, sys, collections
T = {'lea': 85, 'str': 85, 'cha': 78, 'pol': 74, 'int': 76}
def primary(k): return max(k, key=k.get)
def matching(adj):
    owner = {}
    def aug(m, seen):
        for g in adj[m]:
            if g in seen: continue
            seen.add(g)
            if g not in owner or aug(owner[g], seen):
                owner[g] = m; return True
        return False
    return sum(aug(m, set()) for m in range(len(adj)))
def dist(v):
    n = len(v)
    b = [sum(x < .5 for x in v), sum(.5 <= x < .7 for x in v), sum(.7 <= x < .85 for x in v), sum(.85 <= x < .949 for x in v), sum(x >= .949 for x in v)]
    return [round(100 * x / n) for x in b], round(100 * sum(v) / n, 1)
for f in sys.argv[1:]:
    R = json.load(open(f))['rows']
    S = [r for r in R if r.get('season')]
    per = collections.defaultdict(list); before = []
    for r in R:
        if r.get('season'): continue
        ok = [g for g in r['gs'] if g['e'] and not g['b'] and g['v'] >= T[primary(r['keys'])]]
        per[(r['seed'], r['q'])].append([g['id'] for g in ok])
        before += [min(g['r'], .95) for g in ok]
    c = collections.Counter(min(3, matching([a for a in per[(s['seed'], s['q'])] if a])) for s in S)
    eag = sum(s['eagerShare'] for s in S) / len(S)
    print(f, 'EAGER %.0f%% 無人EAGER %.0f%%' % (100 * eag, 100 * sum(s['eagerShare'] == 0 for s in S) / len(S)))
    print('  0/1/2/3 件 %', [round(100 * c[i] / len(S), 1) for i in range(4)])
    print('  成功率 <50/50-70/70-85/85-95/95 前', dist(before), '後', dist([min(x + .10, .95) for x in before]))
