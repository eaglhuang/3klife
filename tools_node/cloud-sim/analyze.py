# analyze.py <RUN目錄> <工作樹> <舊版工作樹或-> ：彙整五項，印 markdown 總表，結束碼 0＝全無紅、1＝有紅
import json, os, re, subprocess, sys
RUN, WT, OLDWT = sys.argv[1], sys.argv[2], sys.argv[3]
CORPUS = json.load(open(os.path.join(RUN, 'corpus.json')))   # [{n, src, year, group}]
PAIRS = json.load(open(os.path.join(RUN, 'pairs.json')))     # [[A, B]]
OLD_OK = os.path.isdir(OLDWT) if OLDWT != '-' else False
J = lambda p: json.load(open(p))
def ex(p): return os.path.exists(p)
MISS = '<缺>'
def leaves(a, p, o):
    if isinstance(a, dict):
        for k in a: leaves(a[k], f'{p}.{k}', o)
    elif isinstance(a, list):
        for i, x in enumerate(a): leaves(x, f'{p}.{i}', o)
    else: o.append(p)
def walk_diff(a, b, p, o):
    if a == b and type(a) == type(b): return
    if isinstance(a, dict) and isinstance(b, dict):
        for k in sorted(set(a) | set(b)): walk_diff(a.get(k, MISS), b.get(k, MISS), f'{p}.{k}', o)
    elif isinstance(a, list) and isinstance(b, list) and len(a) == len(b):
        for i, (x, y) in enumerate(zip(a, b)): walk_diff(x, y, f'{p}.{i}', o)
    else: o.append((p, a, b))
rows = []  # (項, 狀態, 摘要, 細節)
red = False
def add(item, status, summary, detail=''):
    global red
    if status == '紅': red = True
    rows.append((item, status, summary, detail))

# ---------- ① 舊存檔讀進新版（與舊版比對：舊版已有的行為列為已知，只有「相對舊版新增」才算紅） ----------
HERE = os.path.dirname(os.path.abspath(__file__))
OLDRUN = os.path.join(RUN, 'old')
def key(b): return b.split(': ')[0]
def bad_list(d, n):
    f = os.path.join(d, f'bad-{n}.json')
    return J(f) if ex(f) else None
runfail, new_red, known, off_red, off_known = [], [], [], [], []
bad_items = set()
# cityDev 缺→有：只在 V66_ONLY=cityTribute 時放行（預期欄位，只在開關打開時寫入），仍列細節、不計紅
CITY_OK = os.environ.get('V66_ONLY') == 'cityTribute'
CITY_RX = re.compile(r'^\S+ (讀存|再讀存|記憶體快照) cityDev: "<缺>" -> ')
city_ok = []
for c in CORPUS:
    n = c['n']
    if not (ex(f'{RUN}/{n}-load.json') and ex(f'{RUN}/{n}-reload.json')):
        runfail.append(n); continue
    env = {**os.environ, 'SAVES_LIST': n}
    subprocess.run([sys.executable, '-I', os.path.join(HERE, 'check_load.py'), os.path.join(RUN, 'corpus'), RUN], capture_output=True, text=True, env={**env, 'BAD_OUT': f'{RUN}/bad-{n}.json'})
    nb = bad_list(RUN, n)
    if nb is None: runfail.append(n + '(check)'); continue
    ob = None
    if ex(f'{OLDRUN}/{n}-load.json') and ex(f'{OLDRUN}/{n}-reload.json'):
        subprocess.run([sys.executable, '-I', os.path.join(HERE, 'check_load.py'), os.path.join(RUN, 'corpus'), OLDRUN], capture_output=True, text=True, env={**env, 'BAD_OUT': f'{OLDRUN}/bad-{n}.json'})
        ob = bad_list(OLDRUN, n)
    oldkeys = {key(x) for x in (ob or [])}
    if ob is None: new_red += [f'{n} 舊版未跑，無法比對：' + x for x in nb[:3]]
    else:
        cand = [x for x in nb if key(x) not in oldkeys]
        city_ok += [x for x in cand if CITY_OK and CITY_RX.match(x)]
        new_red += [x for x in cand if not (CITY_OK and CITY_RX.match(x))]
        known += [x for x in nb if key(x) in oldkeys]
    if any(x.startswith(n + ' ') for x in new_red): bad_items.add(n)
    o = J(f'{RUN}/{n}-off.json') if ex(f'{RUN}/{n}-off.json') else None
    if o is None: runfail.append(n + '(off)'); continue
    changed = dict(o['store']) != dict(o['inStore']) or dict(o['ls']) != dict(o['inLs'])
    wk = set(o['info'].get('writeKeys', []))
    oo = J(f'{OLDRUN}/{n}-off.json') if ex(f'{OLDRUN}/{n}-off.json') else None
    owk = set(oo['info'].get('writeKeys', [])) if oo else set()
    ochanged = (dict(oo['store']) != dict(oo['inStore']) or dict(oo['ls']) != dict(oo['inLs'])) if oo else False
    if oo is None and (changed or wk): off_red.append(f'{n} 未跑舊版無法比對')
    elif changed and not ochanged or ('set:player.save' in wk and 'set:player.save' not in owk) or (wk - owk):
        off_red.append(f"{n} 相對舊版新增：內容有變={changed}(舊{ochanged}) 新增寫入鍵={','.join(sorted(wk - owk)) or '無'}")
    elif wk:
        off_known.append(n)
cover = [f"{c['n']}({c['year']})" for c in CORPUS]
src_note = '；'.join(sorted({c['src'] for c in CORPUS}))
tot = len(CORPUS)
st = '紅' if (runfail or new_red or off_red) else '綠'
det = []
if runfail: det.append('執行失敗：' + ','.join(runfail))
if new_red: det.append('相對舊版新增的違規：' + ' | '.join(new_red))
if off_red: det.append('關閉自動存檔相對舊版新增寫入：' + ' | '.join(off_red))
det.append(f'已知（舊版同樣有，不計紅）：違規 {len(known)} 筆，型 ' + '、'.join(sorted({re.sub(r"^\S+ \S+ ", "", key(x)) for x in known})[:8]))
if city_ok: det.append(f'cityDev 缺→有（V66_ONLY=cityTribute 放行，不計紅）：{len(city_ok)} 筆，如 ' + ' | '.join(city_ok[:3]))
if off_known: det.append(f'關閉自動存檔仍寫名冊／離線紀錄（舊版亦然）：{len(off_known)} 份，鍵 ls:ucuf.player-roster／ls:OFFLINE_ACTION_LOGS')
det.append('既定改名（不計違規）：fu-shou→fu-tong、傅肜→傅彤（FuMergeMigration.ts:18-19）')
add('①舊存檔讀入', st, f'{tot - len(bad_items) - len(runfail)}/{tot} 份相對舊版無新增違規；關閉自動存檔相對舊版無新增寫入', '；'.join(det) + f'。樣本：{", ".join(cover)}。來源：{src_note}。查不到：v48、v49（倉庫無對應提交）。')

# ---------- ② 新版存檔再讀回往返 ----------
rt_bad = []
for c in CORPUS:
    n = c['n']
    if not ex(f'{RUN}/{n}-reload.json'): continue
    L, R = J(f'{RUN}/{n}-load.json'), J(f'{RUN}/{n}-reload.json')
    o = []; walk_diff(dict(L['store'])['player.save'], dict(R['store'])['player.save'], '', o)
    o = [x for x in o if not re.search(r'(savedAt|\.at|progressSeq\.n)$', x[0])]  # 時間戳與進度序號每次存檔遞增
    if o: rt_bad.append(f"{n} {len(o)}處，如 {o[0][0]}")
add('②存→讀→存往返', '紅' if rt_bad or runfail else '綠', f'{tot - len(rt_bad)}/{tot} 份往返差 0（savedAt 除外）', '；'.join(rt_bad))

# ---------- ③ 同一台換存檔不互相帶資料 ----------
# 換局（npcPlayerId 不同）：必須與單獨讀入相同，有差即紅。
# 同局回溯（同一 npcPlayerId 的較舊存檔）：「本次遊玩已打贏首戰不可被較舊存檔洗回」是 PROG-2-11004 的設計，與此無法區分，列為已知、不計紅。
GROUPS = {'官職': r'officer|Officer|official', '坐騎': r'mount|Mount', '打探': r'inquir|Inquir|scout|Scout|findInq',
          '情報': r'intel|Intel', '提示': r'hint|Hint|sortieHint|opening', '活教官': r'livingInstructor|instructor|Instructor'}
def npc_of(name):
    f = f'{RUN}/corpus/{name}.json'
    return dict(J(f)['store']).get('player.save', {}).get('npcPlayerId') if ex(f) else None
seq_bad, seq_known, seq_n = [], [], 0
for A, B in PAIRS:
    f = f'{RUN}/seq-{A}-{B}.json'
    if not ex(f) or not ex(f'{RUN}/{B}-load.json'):
        seq_bad.append(f'{A}→{B} 執行失敗'); continue
    seq_n += 1
    S, Bs = J(f), J(f'{RUN}/{B}-load.json')
    o = []
    walk_diff(Bs['info']['mem'], S['info']['mem'], 'mem', o)
    if S['info']['eligible'] != Bs['info']['eligible']: o.append(('info.eligible', '', ''))
    if o:
        hit = sorted({g for g, rx in GROUPS.items() for p, _, _ in o if re.search(rx, p)})
        same = npc_of(A) is not None and npc_of(A) == npc_of(B)
        msg = f"{A}→{B} 差{len(o)}處 觸及[{'、'.join(hit) or '其他'}] 如 {o[0][0][:70]}"
        (seq_bad).append(msg + ('（同局回溯：不再豁免，計紅）' if same else ''))  # T 裁：同局回溯差異不為 0 即紅
pairs_n = len(PAIRS)
add('③同機換局／換存檔／換帳號', '紅' if seq_bad else '綠', f'{pairs_n - len(seq_bad) - len(seq_known)}/{pairs_n} 組與單獨讀入相同（換局），同局回溯 {len(seq_known)} 組已知',
    ('換局差異：' + '；'.join(seq_bad) + '。' if seq_bad else '') + ('同局回溯（不計紅）：' + '；'.join(seq_known) + '。' if seq_known else '') + '檢查欄：' + '、'.join(GROUPS) + '（以讀入後的記憶體快照 mem 全欄比對）。換帳號以不同 ls/store 的存檔模擬，未走真實帳號 UI。')

# ---------- ④ 新版存檔被舊版讀到 ----------
if OLD_OK:
    k_bad, k_drop, k_fail, k_err = [], [], [], []
    for c in CORPUS:
        n = c['n']
        fo = f'{RUN}/old-{n}.json'
        if not ex(fo): k_fail.append(n); continue
        O = J(fo)
        if not O.get('store'): k_fail.append(n); continue
        newsave = dict(J(f'{RUN}/{n}-reload.json')['store'])['player.save']
        oldsave = dict(O['store']).get('player.save')
        if oldsave is None: k_fail.append(n); continue
        lv = []; leaves(newsave, '', lv)
        ol = []; leaves(oldsave, '', ol); oset = set(ol)
        dropped = [p for p in lv if p not in oset]
        if dropped: k_drop.append(f"{n} 丟{len(dropped)}欄，如 {dropped[0][:60]}")
        if O['info'].get('errors'): k_err.append(n)
    st = '紅' if (k_fail or k_drop) else '綠'
    add('④新存檔給舊版(v65)讀', st, f'{len(CORPUS)-len(k_fail)}/{len(CORPUS)} 能開；丟欄 {len(k_drop)} 份',
        ('不能開：' + ','.join(k_fail) + '；' if k_fail else '') + ('；'.join(k_drop) + '。' if k_drop else '') + (f'console.error：{",".join(k_err)}。' if k_err else '') + '舊版代理：d485a21e5e（1229-rc9 在 origin 無分支或標籤，查不到；d485a21e5e 為 v66/save.md 記載的 v65）。')
else:
    add('④新存檔給舊版(v65)讀', '查不到', '未執行', '未提供舊版工作樹')

# ---------- ⑤ 送雲端前拿掉的欄位 ----------
def strs(path, anchor):
    t = open(path, encoding='utf8').read()
    i = t.index(anchor)
    m = re.search(r'\]\)?;', t[i:]); body = t[i:i + m.start()]
    return re.findall(r"'([A-Za-z0-9_]+)'", body.split('=', 1)[1])
srv = strs(f'{WT}/assets/scripts/core/systems/SyncServerRoots.ts', 'export const SERVER_SAVE_ROOTS')
wo = strs(f'{WT}/assets/scripts/core/managers/CloudSaveSync.ts', 'const WORLD_OWNED_ROOTS')
send_unknown = re.search(r'SEND_UNKNOWN_ROOTS_TO_SERVER\s*=\s*(true|false)', open(f'{WT}/assets/scripts/core/systems/SyncServerRoots.ts', encoding='utf8').read()).group(1) == 'true'
wl_srv = strs(f'{WT}/server/schema/sync06-patch-whitelist.ts', 'export const SYNC_PATCH_ROOT_KEYS')
sent = [k for k in wo if send_unknown or k in set(srv)]
srv_drift = sorted(set(srv) ^ set(wl_srv))
callers = subprocess.run(['grep', '-rln', 'unknownServerRoots(', f'{WT}/assets/scripts'], capture_output=True, text=True).stdout.split()
st = '紅' if sent or not callers else '綠'
srv_world = sorted(set(wo) & set(wl_srv))
add('⑤送雲端前拿掉欄位', st, f'世界自有 {len(wo)} 鍵，未拿掉 {len(sent)} 鍵', ('未拿掉：' + '、'.join(sent) + '。' if sent else '未拿掉：無。') + f'伺服器白名單（sync06）仍收的世界自有鍵 {len(srv_world)} 個（客端已濾掉、目前不送）：{"、".join(srv_world)}。客端／伺服器白名單對稱差 {len(srv_drift)} 鍵（注意，不計紅）。SEND_UNKNOWN_ROOTS_TO_SERVER={str(send_unknown).lower()}；過濾呼叫處 {len(callers)} 個。')

# ---------- 輸出 ----------
out = ['| 項目 | 結果 | 摘要 | 細節 |', '|---|---|---|---|']
for it, s, sm, d in rows: out.append(f'| {it} | {s} | {sm} | {d} |')
print('\n'.join(out))
json.dump([dict(item=a, status=b, summary=c, detail=d) for a, b, c, d in rows], open(f'{RUN}/result.json', 'w'), ensure_ascii=False, indent=1)
sys.exit(1 if red else 0)
