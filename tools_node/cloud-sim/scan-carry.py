# scan-carry.py <seq 結果.json> <單獨讀入 load 結果.json>：列出換局後記憶體與單獨讀入不同的欄位（mem 全欄，逐葉比對）
# 用法：先跑 swap.ts 的 seq 模式（A,B 逗號分隔）與 load（B），再比對；差異即「沿用上一份存檔記憶」的欄位。
import json, sys
def diffs(a, b, p='', o=None):
    if o is None: o = []
    if a == b and type(a) == type(b): return o
    if isinstance(a, dict) and isinstance(b, dict):
        for k in sorted(set(a) | set(b)): diffs(a.get(k, '<缺>'), b.get(k, '<缺>'), f'{p}.{k}', o)
    elif isinstance(a, list) and isinstance(b, list) and len(a) == len(b):
        for i, (x, y) in enumerate(zip(a, b)): diffs(x, y, f'{p}.{i}', o)
    else: o.append((p, str(a)[:60], str(b)[:60]))
    return o
seq, solo = (json.load(open(f)) for f in sys.argv[1:3])
d = diffs(solo['info']['mem'], seq['info']['mem'], 'mem')
for p, a, b in d: print(f'{p}: 單獨讀入={a} 換局後={b}')
print(f'差異 {len(d)} 處')
sys.exit(1 if d else 0)
