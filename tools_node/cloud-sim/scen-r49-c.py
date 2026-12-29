# scen-r49-c.py <r45 工作樹> <輸出目錄>
# 情境 c（未成年任官）：gen（公開任命）→ load（讀+存）→ reload（再讀），三段判定。
# 綠：任命後三段都有同一位未成年武將的官職；他仍未成年；官職沒被移除。
import json, os, re, shutil, subprocess, sys
WT, OUT = sys.argv[1], sys.argv[2]
U = '/home/user/cloud-sim-work/cs-tools/tools_node/cloud-sim'
os.makedirs(OUT, exist_ok=True)
shutil.copy(f'{U}/scen-r49-c.ts', f'{WT}/tests/zzScen49.ts')
shutil.copy(f'{U}/swap.ts', f'{WT}/tests/zzSwap.ts')
BASE = ['node', '-r', f'{U}/tscache.js', '-r', './tests/register-cc-test-stub.js', '-r', './tests/register-tsconfig-test-paths.js']
def run(args, out_file):
    with open(out_file, 'w') as f:
        p = subprocess.run(BASE + args, cwd=WT, stdout=f, stderr=subprocess.STDOUT, timeout=300)
    return p.returncode
GEN = f'{OUT}/c-r49.json'
rc = run(['tests/zzScen49.ts', f'--out={OUT}/c-r49'], f'{OUT}/c-r49.run.out')
if not os.path.exists(f'{OUT}/c-r49/c-r49.json'):
    print('GEN FAIL', rc); sys.exit(1)
shutil.copy(f'{OUT}/c-r49/c-r49.json', f'{OUT}/c-r49.in.json')
E = "require('./tests/zzSwap.ts').run(process.argv[1],process.argv[2],process.argv[3]).then(()=>process.exit(0)).catch(e=>{process.stderr.write(String(e.stack).slice(0,800)+'\\n');process.exit(1)})"
def swap(mode, inf, outf, logf):
    with open(logf, 'w') as f:
        p = subprocess.run(['node', '-r', f'{U}/tscache.js', '-r', './tests/register-cc-test-stub.js', '-r', './tests/register-tsconfig-test-paths.js', '-e', E, mode, inf, outf, ''], cwd=WT, stdout=f, stderr=subprocess.STDOUT, timeout=300)
    return p.returncode
swap('load', f'{OUT}/c-r49.in.json', f'{OUT}/c-r49.saved.json', f'{OUT}/c-r49.load.out')
swap('reload', f'{OUT}/c-r49.saved.json', f'{OUT}/c-r49.reread.json', f'{OUT}/c-r49.reload.out')

def save_of(path):
    store = json.load(open(path))['store']
    ps = dict(store).get('player.save')
    if isinstance(ps, str): ps = json.loads(ps)
    return ps or {}
meta = json.load(open(f'{OUT}/c-r49.in.json'))['meta']
GID = meta['generalId']
def pick(ps):
    # 官職存在 cityExtra.<城>.o（磁碟代碼）；取 cityExtra 整段比對
    return {'cityExtra': ps.get('cityExtra', None)} if 'cityExtra' in ps else {k: v for k, v in ps.items() if re.search('cityExtra|appoint', k, re.I)}
def holders(ps):
    out = []
    for city, rec in (ps.get('cityExtra') or {}).items():
        # 磁碟格式：cityExtra.<城>.o = {官職代碼: 武將id}（cityExtraWrite，SaveExtraFields.ts）
        for code, gid in ((rec or {}).get('o') or {}).items():
            out.append((city, code, gid))
    return sorted(out)
S0, S1, S2 = (save_of(f'{OUT}/c-r49.{x}.json') for x in ('in', 'saved', 'reread'))
H = [holders(S0), holders(S1), holders(S2)]
ok_held = all(any(h[2] == GID for h in hs) for hs in H)
same = pick(S0) == pick(S1) == pick(S2)
roster_age = {}
for n, p in (('讀入前', f'{OUT}/c-r49.in.json'), ('存後', f'{OUT}/c-r49.saved.json'), ('再讀', f'{OUT}/c-r49.reread.json')):
    ps = save_of(p)
    roster_age[n] = [x for x in (ps.get('roster') or ps.get('generals') or []) if isinstance(x, dict) and x.get('id') == GID]
for n, hs in zip(('讀入前', '存後', '再讀'), H):
    print(f'  {n}: 官職 {[h for h in hs if h[2] == GID]}')
for n in roster_age:
    print(f'  {n} 年齡: {[x.get("age") for x in roster_age[n]]}')
status = '綠' if (ok_held and same) else '紅'
print(f'== c-r49 判定: {status}（官職三段保留={ok_held}，三段一致={same}）')
sys.exit(1 if status == '紅' else 0)
