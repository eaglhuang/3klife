#!/usr/bin/env python3
"""Antigravity 大事紀與女將文官作息的驗收檢查。倉庫根目錄執行：

    git fetch origin planning/antigravity && python3 docs/reports/cloud-B-antigravity-check/check.py [提交或分支]

也查週劇 12 條與小互動的地點、時段、選角欄位。
輸出「必改 N／建議 M」與逐項清單；有必改時結束碼 1。上次必改表沒要求消除重複，所以重複預設算建議；要擋請加 --strict-dup。簡體檢查需要 pip install opencc-python-reimplemented。
--dir <資料夾>：資料檔改從本機資料夾讀（檔名同原檔），給檢查自身測試用。
「前情／後續和事件接不接得上」機器判不出來：本檔只驗上次必改表列的欄位有沒有改、有沒有重複套用，內容仍要人看。
重複只比整句（加一兩個字就算不同）；「上次必改」只看原文有沒有動，改得對不對不判。
"""
import argparse, collections, json, os, re, subprocess, sys

ap = argparse.ArgumentParser()
ap.add_argument('ref', nargs='?', default='origin/planning/antigravity')
ap.add_argument('--dir')
ap.add_argument('--strict-dup', action='store_true', help='前情／後續／事件敘述重複也算必改')
args = ap.parse_args()
D = 'docs/遊戲規格文件/系統規格書/data/'
BASE = 'a1f2733aec'   # 上次核對的版本
HERE = os.path.dirname(os.path.abspath(__file__))
FO, MS = D + 'life-core/life-routines-female-official-20.json', D + 'life-core/life-hero-milestones-60.json'

def load(p, ref=args.ref):
    if args.dir and ref == args.ref and os.path.exists(os.path.join(args.dir, os.path.basename(p))):
        return json.load(open(os.path.join(args.dir, os.path.basename(p)), encoding='utf-8'))
    return json.loads(subprocess.check_output(['git', 'show', f'{ref}:{p}']))

def optional(label, p, ref=args.ref):
    try: return load(p, ref)
    except Exception: print(f'（讀不到 {label}，撞號檢查略過它）'); return None

MUST, SUG = [], []
must = lambda cat, i, msg: MUST.append((cat, i, msg))
sug = lambda cat, i, msg: SUG.append((cat, i, msg))

scenes = {s['id']: s for s in load('assets/resources/data/life-scenes.json')['scenes']}
fo, ms = load(FO)['routines'], load(MS)['milestones']
others = []
for label, path, key, ref in (('作息40', D + 'life-core/life-hero-routines-40.json', 'routines', args.ref),
                              ('平凡一天', D + 'life-core/life-ordinary-days-30.json', 'days', args.ref),
                              ('大事60筆', D + 'hero-life-events-60.json', 'items', args.ref),
                              ('遊戲現有範本', 'assets/resources/data/life-hero-routines.json', 'items', 'origin/cloud/stack-1226-d')):
    d = optional(label, path, ref)
    if d: others.append(d[key])
BAND = {'morning': (1, 2), 'noon': (3, 4), 'evening': (5, 6), 'lateNight': (7,)}
FIELDS_M = {'id', 'category', 'trigger', 'chronicle', 'routineChange', 'prelude', 'aftermaths'}
FIELDS_A = {'choice', 'desc', 'nextPlace', 'wantMeet'}
MEET = {'同僚', '路人', '家人', '朋友', '獨自'}
TIME_WORDS = (('清晨', (1, 2)), ('早市', (1, 2)), ('早起', (1, 2)), ('早早回府', (5, 6, 7)), ('傍晚', (5, 6)), ('天一黑', (6, 7)),
              ('一早', (1, 2)), ('清早', (1, 2)), ('午後', (4,)), ('夜裡', (6, 7)), ('深夜', (7,)))

# 一、結構與存在性
if len(ms) != 60: must('結構', '大事紀', f'筆數 {len(ms)}，應為 60')
if len(fo) != 20: must('結構', '作息', f'組數 {len(fo)}，應為 20')
ok_m = []
for m in ms:
    i = m.get('id', '?')
    af = m.get('aftermaths')
    text = lambda d, skip=(): all(isinstance(v, str) and v.strip() for k, v in d.items() if k not in skip)
    if set(m) != FIELDS_M or not isinstance(af, list) or len(af) != 2 or any(not isinstance(a, dict) or set(a) != FIELDS_A for a in af) \
            or not text(m, ('aftermaths',)) or not all(text(a) for a in af):
        must('結構', i, '欄位缺漏、多出、空白或不是文字'); continue
    ok_m.append(m)
    for n, a in enumerate(af):
        s = scenes.get(a['nextPlace'])
        if not s: must('存在性', i, f'aftermaths[{n}].nextPlace 不存在：{a["nextPlace"]}'); continue
        if a['wantMeet'] not in MEET: must('存在性', i, f'aftermaths[{n}].wantMeet 不在五類：{a["wantMeet"]}')
        for w, sl in TIME_WORDS:
            if w in a['desc'] and not set(sl) & set(s['openSlots']):
                must('營業時間', i, f'aftermaths[{n}] 寫「{w}」但 {a["nextPlace"]} 只開 {s["openSlots"]}')
ok_f = []
for r in fo:
    i = r.get('id', '?')
    slots = r.get('slots', {})
    if set(slots) != set(BAND) or any(set(v) != {'place', 'activity', 'mood', 'textKey'} for v in slots.values()) or 'streetGreet' not in r:
        must('結構', i, 'slots 欄位不齊'); continue
    ok_f.append(r)
    for b, v in slots.items():
        s = scenes.get(v['place'])
        if not s: must('存在性', i, f'{b} 地點不存在：{v["place"]}'); continue
        op = set(BAND[b]) & set(s['openSlots'])
        if not op: must('營業時間', i, f'{b} {v["place"]} 整段沒開')
        elif len(op) < len(BAND[b]): sug('營業時間', i, f'{b} {v["place"]} 只開一半')
        if b == 'lateNight' and not s.get('lateNightKind'): must('營業時間', i, f'{v["place"]} 沒有深夜種類')
        if v['textKey'] != f"{r.get('i18nKey')}.{b}": must('結構', i, f'{b} textKey 格式不符')
ids = [x.get('id') for src in [fo, ms] + others for x in src]
for d, n in collections.Counter(ids).items():
    if n > 1: must('撞號', d, f'id 出現 {n} 次')

# 二、重複（同一句給兩種以上事件＝必改）
rates = []
def dup(label, pairs, out):
    g = collections.defaultdict(list)
    for i, v in pairs: g[v].append(i)
    total, distinct = sum(map(len, g.values())), len(g)
    rates.append(f'{label} {total} 句／{distinct} 種（重複率 {100 * (total - distinct) / max(total, 1):.0f}%）')
    for v, who in g.items():
        if len(who) > 1: out('重複', who[0], f'{label}與 {"、".join(who[1:])} 相同：{v}')
heavy = must if args.strict_dup else sug
dup('前情', [(m['id'], m['prelude']) for m in ok_m], heavy)
dup('後續', [(f"{m['id']}[{n}]", a['desc']) for m in ok_m for n, a in enumerate(m['aftermaths'])], heavy)
dup('事件敘述', [(m['id'], m['chronicle']) for m in ok_m], heavy)
dup('作息變化', [(m['id'], m['routineChange']) for m in ok_m], sug)
acts = collections.Counter(v['activity'] for r in ok_f for v in r['slots'].values())
rates.append(f'作息活動句 {sum(acts.values())} 句／{len(acts)} 種')
for v, n in acts.items():
    if n > 2: sug('重複', '作息', f'「{v}」用了 {n} 次')

# 三、文字
texts = [(r['id'], 'streetGreet', r['streetGreet']) for r in ok_f]
texts += [(r['id'], f'slots.{b}', v['activity']) for r in ok_f for b, v in r['slots'].items()]
for m in ok_m:
    texts += [(m['id'], f, m[f]) for f in ('trigger', 'chronicle', 'routineChange', 'prelude')]
    texts += [(m['id'], f'aftermaths[{n}]', a['desc']) for n, a in enumerate(m['aftermaths'])]
try:
    from opencc import OpenCC
    cc = OpenCC('s2t')
except ImportError:
    cc = None
    print('（沒裝 opencc，簡體檢查略過）')
ANA = '辣椒 番茄 西紅柿 玉米 馬鈴薯 地瓜 花生 南瓜 菸 咖啡 銀行 銀髮 分鐘 小時 公里 公尺 公斤 沙發 餐廳 公司 上班 下班 加班 西瓜 校門 每週 新印 抖包袱 打卡 典範 顧問 靈感 治癒 頻率 復盤 翻車 段子 續集'.split()
CN = '質量 視頻 信息 默認 網絡 靠譜 給力 立馬 水平 優化 激活 項目 接地氣 小夥伴 里程碑'.split()
CAP = {'streetGreet': 32, 'chronicle': 34, 'prelude': 36, 'routineChange': 24}
for i, f, t in texts:
    if i.startswith('hm_') and re.search('(?<!其)[他她]|這小子|那小子|姑娘家', t): must('代名詞', i, f'{f}：{t}')
    if re.search(r'[「」『』“”]|[我你您]|[吧啦喔呢啊呀][。！？]', re.sub('自我|忘我|迷你', '', t)): must('台詞式', i, f'{f}：{t}')
    hit = [w for w in ANA if w in t]
    if hit: sug('時代用詞', i, f'{f} {hit}：{t}')
    hit = [w for w in CN if w in t]
    if hit: sug('大陸用語', i, f'{f} {hit}：{t}')
    if cc:
        # 只抓 Big5 打不出來又會被轉換的字，避免把「秘、峰、家什」這類正確繁體當簡體
        d = {a for a, b in zip(t, cc.convert(t)) if a != b and not a.encode('cp950', errors='ignore')}
        if d: must('簡體', i, f'{f} {d}：{t}')
    lim = CAP.get(f, 18 if f.startswith('slots') else 24)
    if len(t) > lim: sug('字數', i, f'{f} {len(t)} 字（上限 {lim}）')

# 四、上次必改表的欄位改了沒
def value(data, i, f):
    for x in data:
        if x.get('id') == i:
            try:
                if f.startswith('slots.'): return x['slots'][f[6:]]['activity']
                if f.startswith('aftermaths['): return x['aftermaths'][int(f[11])]['desc']
                return x[f]
            except (KeyError, IndexError, TypeError): return None
    return None
report = open(os.path.join(HERE, 'report.md'), encoding='utf-8').read()
table = report.split('## 必改', 1)[1].split('## 建議', 1)[0]
listed = [(c[1].strip(), c[2].strip()) for c in (l.split('|') for l in table.splitlines()) if len(c) > 5 and c[1].strip().startswith(('hm_', 'rt_'))]
base_ms, base_fo = load(MS, BASE)['milestones'], load(FO, BASE)['routines']
left = 0
for i, f in listed:
    now, old = (value(ms, i, f), value(base_ms, i, f)) if i.startswith('hm_') else (value(fo, i, f), value(base_fo, i, f))
    if now is None: must('上次必改', i, f'{f} 找不到了')
    elif now == old: must('上次必改', i, f'{f} 沒改：{now}'); left += 1

# 五、週劇（欄位 casting／days[].place,slot,text／endings）與小互動（placeType、rel）
def open_check(i, f, place, slot):
    s = scenes.get(place)
    if not s: must('存在性', i, f'{f} 地點不存在：{place}'); return
    if slot is None: return
    if slot not in BAND: must('結構', i, f'{f} slot 不認得：{slot}'); return
    op = set(BAND[slot]) & set(s['openSlots'])
    if not op: must('營業時間', i, f'{f} {place} 在 {slot} 整段沒開')
    elif len(op) < len(BAND[slot]): sug('營業時間', i, f'{f} {place} 在 {slot} 只開一半（{s["openSlots"]}）')

def extra(name):
    try: return load(D + 'life-core/' + name)
    except Exception: print(f'（讀不到 {name}，略過）'); return None

more = []
wd = extra('life-weekly-dramas-12.json')
for d in (wd or {}).get('dramas', []):
    i, c = d.get('id', '?'), d.get('casting')
    if not isinstance(c, dict) or not isinstance(c.get('roles'), list) or set(d.get('endings', {})) != {'helped', 'ignored'}:
        must('結構', i, '缺 casting.roles 或雙結局'); continue
    for k in ('sameFaction', 'adultOnly', 'aliveOnly', 'nonHostile'):
        if c.get(k) is not True: sug('選角', i, f'casting.{k} 不是 true')
    for y in d['days']:
        open_check(i, f"第{y.get('day')}天", y.get('place'), y.get('slot'))
        more.append((i, f"第{y.get('day')}天", y.get('text', '')))
    more += [(i, k, v) for k, v in d['endings'].items()]
    cast = ''.join(y.get('text', '') for y in d['days']) + ''.join(d['endings'].values())
    for r in ('A', 'B', 'C'):
        used, listed_role = re.search(rf'(?<![A-Za-z]){r}(?![A-Za-z])', cast), any(x.split('_')[0] == r for x in c['roles'])
        if bool(used) != listed_role: must('選角', i, f'角色 {r} 與 casting.roles 不一致')
duo = extra('life-mini-duo-100.json')
RELS = {'陌生', '認識', '好友', '結拜', '夫妻', '家人', '仇人'}
for x in (duo or {}).get('interactions', []):
    i = x.get('id', '?')
    if set(x) != {'id', 'placeType', 'rel', 'actionA', 'actionB', 'playerChoice', 'outcome'}: must('結構', i, '欄位缺漏或多出'); continue
    open_check(i, '小互動', x['placeType'], None)
    if x['rel'] not in RELS: must('結構', i, f"rel 不認得：{x['rel']}")
    words = x['actionA'] + x['actionB'] + x['playerChoice']
    if '抱' in words.replace('抱胸', '') and x['rel'] not in ('家人', '夫妻', '結拜', '好友'): must('規則', i, f"{x['rel']}不可擁抱：{words}")
    more += [(i, k, x[k]) for k in ('actionA', 'actionB', 'playerChoice', 'outcome')]
for i, f, t in more:
    if re.search('(?<!其)[他她]', t): must('代名詞', i, f'{f}：{t}')
    if re.search(r'[「」『』“”]', t): must('台詞式', i, f'{f}：{t}')
    hit = [w for w in ANA + CN if w in t]
    if hit: sug('用詞', i, f'{f} {hit}：{t}')
    if cc:
        bad = {a for a, b in zip(t, cc.convert(t)) if a != b and not a.encode('cp950', errors='ignore')}
        if bad: must('簡體', i, f'{f} {bad}：{t}')
for d, n in collections.Counter([x['id'] for x in (wd or {}).get('dramas', []) + (duo or {}).get('interactions', [])] + ids).items():
    if n > 1 and d.startswith(('wd_', 'du_')): must('撞號', d, f'id 出現 {n} 次')

print(f'版本 {args.ref}')
for r in rates: print(r)
print(f'上次必改 {len(listed)} 項，原文未動 {left} 項')
for title, rows in (('必改', MUST), ('建議', SUG)):
    print(f'\n## {title} {len(rows)}')
    for cat, n in collections.Counter(c for c, _, _ in rows).items(): print(f'- {cat} {n}')
    for cat, i, msg in sorted(rows): print(f'  [{cat}] {i} {msg}')
print(f'\n結果：必改 {len(MUST)}／建議 {len(SUG)}')
sys.exit(1 if MUST else 0)
