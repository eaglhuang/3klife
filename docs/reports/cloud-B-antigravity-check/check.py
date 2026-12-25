#!/usr/bin/env python3
"""Antigravity 兩份資料（作息 20 組、大事紀 60 種）機器檢查。倉庫根目錄執行：python3 <本檔>。需 opencc-python-reimplemented。"""
import json, re, subprocess, collections
from opencc import OpenCC

T = 'origin/planning/antigravity'
D = 'docs/遊戲規格文件/系統規格書/data/'
load = lambda p, r=T: json.loads(subprocess.check_output(['git', 'show', f'{r}:{p}']))
scenes = {s['id']: s for s in load('assets/resources/data/life-scenes.json')['scenes']}
fo = load(D + 'life-core/life-routines-female-official-20.json')['routines']
ms = load(D + 'life-core/life-hero-milestones-60.json')['milestones']
rt = load(D + 'life-core/life-hero-routines-40.json')['routines']
od = load(D + 'life-core/life-ordinary-days-30.json')['days']
ev = load(D + 'hero-life-events-60.json')['items']
game = load('assets/resources/data/life-hero-routines.json', 'origin/cloud/stack-1226-d')['items']
gens = load('assets/resources/data/generals.json')
gens = gens if isinstance(gens, list) else gens.get('data') or gens.get('generals')
gid = {g['id'] for g in gens}
BAND = {'morning': (1, 2), 'noon': (3, 4), 'evening': (5, 6), 'lateNight': (7,)}

def head(t): print('\n## ' + t)

head('地點與營業時間（作息 20 組）')
for r in fo:
    for b, v in r['slots'].items():
        s = scenes.get(v['place'])
        if not s: print(r['id'], b, '地點不存在', v['place']); continue
        op = [x for x in BAND[b] if x in s['openSlots']]
        if len(op) < len(BAND[b]): print(r['id'], b, v['place'], '營業', s['openSlots'], '整段未開' if not op else '只開一半', v['activity'])
        if b == 'lateNight' and not s.get('lateNightKind'): print(r['id'], b, v['place'], '無 lateNightKind')
head('大事紀 nextPlace')
for m in ms:
    for i, a in enumerate(m['aftermaths']):
        s = scenes.get(a['nextPlace'])
        if not s: print(m['id'], i, '地點不存在', a['nextPlace']); continue
        for w, sl in (('清晨', (1, 2)), ('早市', (1, 2)), ('早早回府', (5, 6, 7)), ('傍晚', (5, 6))):
            if w in a['desc'] and not set(sl) & set(s['openSlots']): print(m['id'], i, w, a['nextPlace'], '營業', s['openSlots'], a['desc'])
print('wantMeet 值', dict(collections.Counter(a['wantMeet'] for m in ms for a in m['aftermaths'])))
print('choice 值', dict(collections.Counter(a['choice'] for m in ms for a in m['aftermaths'])))

head('欄位與列舉（對照作息 40 組）')
for name, k in (('trait', 'trait'), ('roleCat', 'roleCat'), ('meetTag', 'meetTag')):
    print(name, '新值', {r[k] for r in fo} - {r[k] for r in rt})
print('40 組有、20 組沒有的欄位', set(rt[0]) - set(fo[0]), '／反向', set(fo[0]) - set(rt[0]))
print('slot 欄位不齊', [r['id'] for r in fo if set(r['slots']) != set(BAND) or any(set(v) != {'place', 'activity', 'mood', 'textKey'} for v in r['slots'].values())])
print('traitStats 不一致', [r['id'] for r in fo if any(x['trait'] == r['trait'] and x['traitStats'] != r['traitStats'] for x in rt)])
print('textKey 格式不符', [(r['id'], b) for r in fo for b, v in r['slots'].items() if v['textKey'] != f"{r['i18nKey']}.{b}"])
print('milestone 欄位不齊', [m['id'] for m in ms if set(m) != set(ms[0]) or len(m['aftermaths']) != 2 or not all(str(v).strip() for v in m.values())])

head('編號重複／撞號')
ids = [x['id'] for src in (fo, ms, rt, od, ev, game) for x in src]
print('id 重複', [i for i, n in collections.Counter(ids).items() if n > 1])
keys = [x.get('i18nKey') or x.get('textKey') for src in (fo, rt, od) for x in src]
print('翻譯鍵重複', [i for i, n in collections.Counter(keys).items() if n > 1])
print('指定武將不存在', [h for h in ('zhang-fei', 'sun-lu-ban', 'cao-jie', 'sima-yi') if h not in gid])

texts = []
for r in fo:
    texts.append((r['id'], 'streetGreet', r['streetGreet']))
    texts += [(r['id'], f'slots.{b}.activity', v['activity']) for b, v in r['slots'].items()]
for m in ms:
    texts += [(m['id'], f, m[f]) for f in ('trigger', 'chronicle', 'routineChange', 'prelude')]
    texts += [(m['id'], f'aftermaths[{i}].desc', a['desc']) for i, a in enumerate(m['aftermaths'])]

head('時代不合用詞')
ANA = '辣椒 番茄 西紅柿 玉米 馬鈴薯 地瓜 花生 南瓜 菸 咖啡 銀行 分鐘 小時 秒 公里 公尺 公斤 椅 沙發 餐廳 公司 上班 下班 加班 西瓜 新印 印刷 抖包袱 打卡 典範 顧問 靈感 治癒 調理 頻率 壓力 伸展 復盤 翻車 段子 續集 燈謎 紙燈 戲台 說書 馬廄 懷念館 窗紙'.split()
for t in texts:
    hit = [w for w in ANA if w in t[2]]
    if hit: print(*t[:2], hit, t[2])
head('簡體／大陸用語')
cc = OpenCC('s2t')
for t in texts:
    c = cc.convert(t[2])
    d = {(a, b) for a, b in zip(t[2], c) if a != b and a not in '台里着床群才布干了游郁余斗咸范面松只回系向后周丑谷秋'}
    if d: print(*t[:2], d)
    hit = [w for w in '質量 視頻 信息 默認 網絡 靠譜 給力 立馬 水平 優化 激活 項目 接地氣 小夥伴 里程碑'.split() if w in t[2]]
    if hit: print(*t[:2], hit)
head('台詞式句子（引號、第一二人稱、語尾詞）')
for t in texts:
    if re.search(r'[「」『』“”]|[我你您]|[吧啦喔呢啊呀][。！？]', t[2]): print(*t)
head('字數（全形計 1）')
for f, lim in (('activity', 18), ('streetGreet', 32), ('chronicle', 34), ('prelude', 36), ('routineChange', 24), ('desc', 24)):
    L = [(len(t[2]), t[0], t[1]) for t in texts if t[1].endswith(f)]
    print(f, '最長', max(L)[0], '超過', lim, ':', [x[1:] for x in L if x[0] > lim])
head('性別代詞')
print([(t[0], t[1]) for t in texts if re.search('[他她]', t[2])].__len__(), '句含「他／她」')
head('重複')
for label, vals in (('prelude', [m['prelude'] for m in ms]), ('aftermath 配對', [tuple(a['desc'] for a in m['aftermaths']) for m in ms])):
    c = collections.defaultdict(list)
    for m, v in zip(ms, vals): c[v].append(m['id'])
    print(label, '不同', len(c), '組／60')
    for v, i in c.items(): print('  ', i, v)
a = [v['activity'] for r in fo for v in r['slots'].values()]
print('作息活動句', len(a), '句只有', len(set(a)), '種；', collections.Counter(a).most_common(5))
print('深夜同一句', collections.Counter(r['slots']['lateNight']['activity'] for r in fo).most_common(3))
