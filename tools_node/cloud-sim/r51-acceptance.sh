#!/bin/bash
# r51-acceptance.sh：r51 換存檔驗收（SHA b7e8e6c1d1681871a381257d0653656131b1d853，cloud/v66-r51）
# 段：1 A 換存檔往返（r45→r51、r46→r51、r50→r51；寫法沿用 r50-acceptance.sh 段 1）
#     2 B TRADE 提議讀檔後仍在（數量與內容不變）、求盟提議不受影響、再存讀一致（鍵 rivals.nations[].proposal）
#     3 C 放走俘虜待歸隊期間老死（真路徑：archiver 存靈卡）→ 到期不歸隊；對照：別局靈卡不擋 → 歸隊；無靈卡 → 歸隊
#     4 彙總
# 樣本來源：r45＝samples/88c3175289（既有）；r46＝2b6fe4e9 新產；r50＝de8c3cfc0 新產（gen-samples.ts，同 r50 段 1 的 gen 指令）。
# 工作樹：$WORK/r55-wt-r51（已 detach 於 SHA，node_modules 為 cp -al 硬連結）。本腳本不移除它；gen 用的暫存工作樹用後即移除。
# 結束碼：任一紅→1；無紅但有失敗／略過→2；全綠→0。
# 產物：$WORK/r51-acc/<SHA前8碼>/（summary.md 與各段 log）。
set -u
U=$(cd "$(dirname "$0")" && pwd)
REPO=/home/user/cloud-sim-work/r43-wt
WORK=/home/user/cloud-sim-work
WT=$WORK/r55-wt-r51
ONOFF_SRC=$WORK/cs-onoff-wt
SHA=b7e8e6c1d1681871a381257d0653656131b1d853
R46=2b6fe4e993746470835e1118e2d01dddc5b61fa4
R50=de8c3cfc0488dafbb250c17e37ed84f2c5035ca7
S8=${SHA:0:8}
OUT=$WORK/r51-acc/$S8; rm -rf "$OUT"; mkdir -p "$OUT"
SUM=$OUT/summary.md
export JSCACHE_DIR="$WORK/jscache/"; mkdir -p "$WORK/jscache"
TMP=$(mktemp -d "$WORK/r51tmp.XXXXXX") || exit 2
NAMES=(); CODES=(); SECS=()
PY=(python3 -I "$U/r50-judge.py")
EXEC_ARGS=(-r "$U/tscache.js" -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js)
SWAP_E="require('./tests/zzSwap.ts').run(process.argv[1],process.argv[2],process.argv[3]).then(()=>process.exit(0)).catch(e=>{process.stderr.write(String(e.stack).slice(0,800)+'\n');process.exit(1)})"

wt_add() { # <SHA> <目錄>：暫存工作樹＋cp -al 硬連結 node_modules
  git -C "$REPO" worktree add --detach -q "$2" "$1" || return 1
  [ -d "$ONOFF_SRC/node_modules" ] || { echo "缺 $ONOFF_SRC/node_modules" >&2; return 1; }
  cp -al "$ONOFF_SRC/node_modules" "$2/node_modules" || return 1
}
wt_rm() { # <目錄>：只移除本腳本建的暫存工作樹
  [ -n "${1:-}" ] && [ -d "$1" ] || return 0
  git -C "$REPO" worktree remove --force "$1" 2>/dev/null || echo "移除暫存工作樹失敗：$1" >&2
}
trap 'wt_rm "$TMP/gen-${R46:0:8}"; wt_rm "$TMP/gen-${R50:0:8}"; rm -rf "$TMP"' EXIT
lab() { case $1 in 0) echo 綠;; 1) echo 紅;; *) echo 失敗;; esac; }
seg() { NAMES+=("$1"); CODES+=("$2"); SECS+=("$3"); echo "== $1：$(lab "$2")（$3 秒）"; }
swap_run() { # <工作樹> <模式> <輸入> <輸出> <log>
  (cd "$1" && timeout 300 node "${EXEC_ARGS[@]}" -e "$SWAP_E" "$2" "$3" "$4") >>"$5" 2>&1
}
roundtrip() { # <工作樹> <來源 json> <標籤> <輸出目錄>：0 綠／1 紅／2 失敗；判準＝存後與再讀 player.save 一致
  local wt=$1 in=$2 tag=$3 od=$4
  mkdir -p "$od"; cp "$U/swap.ts" "$wt/tests/zzSwap.ts" || return 2
  swap_run "$wt" load "$in" "$od/$tag.saved.json" "$od/$tag.log" || { echo "$tag 讀入→存 失敗（$od/$tag.log）"; return 2; }
  swap_run "$wt" reload "$od/$tag.saved.json" "$od/$tag.reread.json" "$od/$tag.log" || { echo "$tag 再讀 失敗（$od/$tag.log）"; return 2; }
  "${PY[@]}" rt "$od/$tag.saved.json" "$od/$tag.reread.json" "$tag"
}
gen_group() { # <基底 SHA> <輸出目錄>：暫存工作樹產 fresh／Y3S1／Y10S1（同 r50 段 1 的 gen 指令）
  local base=$1 od=$2 G=$TMP/gen-${1:0:8}
  mkdir -p "$od/samples"
  wt_add "$base" "$G" && cp "$U/gen-samples.ts" "$G/tests/zzGen.ts" && \
    (cd "$G" && SAMPLE_OUT="$od/samples" SAMPLE_TAG="${base:0:10}" timeout 900 node "${EXEC_ARGS[@]}" tests/zzGen.ts --seed=1 --seasons=36 --mode=active --port=core/api/localserver/GachaWalletPort) > "$od/gen.log" 2>&1
  local g=$?; wt_rm "$G"; return $g
}
group() { # <組名> <樣本來源說明> <檔…>：逐一往返，回最大碼
  local g=$1 src=$2; shift 2; local cm=0 f tag line c
  for f in "$@"; do
    [ -s "$f" ] || { echo "  缺 $f" | tee -a "$SUM"; cm=2; continue; }
    tag=$g-$(basename "$(dirname "$f")")-$(basename "$f" .json); tag=${tag//.in/}
    line=$(roundtrip "$WT" "$f" "$tag" "$OUT/segA/$g"); c=$?
    echo "  $line（來源 $f）" | tee -a "$SUM"; [ $c -gt $cm ] && cm=$c
  done
  echo "$g→r51 組結束碼 $cm（樣本來源：$src）" | tee -a "$SUM"; return $cm
}

echo "r51 驗收 SHA=${SHA:0:10}（產物 $OUT）"; T0=$(date +%s)
[ "$(git -C "$WT" rev-parse HEAD 2>/dev/null)" = "$SHA" ] || { echo "工作樹 $WT 不在 SHA"; exit 2; }

# ---- 1. A 換存檔往返 ----
t=$(date +%s); rA=0; mkdir -p "$OUT/segA"
cp "$U/swap.ts" "$WT/tests/zzSwap.ts"
group r45 "samples/88c3175289（既有）＋samples/r45-scen/*.in.json（既有）" \
  "$U"/samples/88c3175289/fresh.json "$U"/samples/88c3175289/Y3S1.json "$U"/samples/88c3175289/Y10S1.json "$U"/samples/r45-scen/*.in.json
c=$?; [ $c -gt $rA ] && rA=$c
gen_group "$R46" "$OUT/segA/gen-r46"; g=$?
if [ $g = 0 ] && [ -s "$OUT/segA/gen-r46/samples/Y3S1.json" ]; then
  group r46 "$R46 新產（$OUT/segA/gen-r46/samples）" "$OUT/segA/gen-r46/samples/fresh.json" "$OUT/segA/gen-r46/samples/Y3S1.json" "$OUT/segA/gen-r46/samples/Y10S1.json"
  c=$?; [ $c -gt $rA ] && rA=$c
else echo "  r46 樣本產生失敗（$OUT/segA/gen-r46/gen.log）" | tee -a "$SUM"; rA=2; fi
gen_group "$R50" "$OUT/segA/gen-r50"; g=$?
if [ $g = 0 ] && [ -s "$OUT/segA/gen-r50/samples/Y3S1.json" ]; then
  group r50 "$R50 新產（$OUT/segA/gen-r50/samples）" "$OUT/segA/gen-r50/samples/fresh.json" "$OUT/segA/gen-r50/samples/Y3S1.json" "$OUT/segA/gen-r50/samples/Y10S1.json"
  c=$?; [ $c -gt $rA ] && rA=$c
else echo "  r50 樣本產生失敗（$OUT/segA/gen-r50/gen.log）" | tee -a "$SUM"; rA=2; fi
seg "1 A 換存檔往返（r45／r46／r50→r51）" $rA $(( $(date +%s) - t ))

# ---- 2. B TRADE 提議讀檔後仍在 ----
t=$(date +%s); rB=2; BD=$OUT/segB; mkdir -p "$BD"
python3 -I - "$U/samples/88c3175289/fresh.json" "$BD/in.json" > "$BD/mkb.txt" 2>&1 <<'PY'
import json, sys
src, out = sys.argv[1], sys.argv[2]
d = json.load(open(src, encoding='utf8'))
s = d['store']; st = dict(s) if isinstance(s, list) else s
v = st.get('player.save'); was = isinstance(v, str)
save = json.loads(v) if was else v
ns = {n['id']: n for n in save['rivals']['nations']}
if 'wei' not in ns or 'shu' not in ns:
    print('紅 來源樣本缺 wei／shu 勢力'); sys.exit(1)
ns['wei']['proposal'] = {'kind': 'TRADE', 'giveGold': 100, 'askFood': 200}
ns['shu']['proposal'] = {'kind': 'ALLIANCE'}
val = json.dumps(save, ensure_ascii=False) if was else save
d['store'] = [[k, val] if k == 'player.save' else [k, x] for k, x in s] if isinstance(s, list) else {**s, 'player.save': val}
json.dump(d, open(out, 'w', encoding='utf8'), ensure_ascii=False)
print('已產生 B 讀入樣本（wei=TRADE 未回覆提議，shu=ALLIANCE 求盟）：' + out)
PY
if [ $? = 0 ] && swap_run "$WT" load "$BD/in.json" "$BD/saved.json" "$BD/log" && swap_run "$WT" reload "$BD/saved.json" "$BD/reread.json" "$BD/log"; then
  python3 -I - "$BD/in.json" "$BD/saved.json" "$BD/reread.json" > "$BD/judge.txt" 2>&1 <<'PY'
import json, sys
def gs(p):
    d = json.load(open(p, encoding='utf8')); s = d['store']; st = dict(s) if isinstance(s, list) else s
    v = st.get('player.save'); return json.loads(v) if isinstance(v, str) else v
def clean(v): return {k: x for k, x in v.items() if k not in ('savedAt', 'progressSeq')}
def props(save): return {n['id']: n.get('proposal') for n in save['rivals']['nations']}
def trades(save): return sum(1 for n in save['rivals']['nations'] if isinstance(n.get('proposal'), dict) and n['proposal'].get('kind') == 'TRADE')
pre, post, again = gs(sys.argv[1]), gs(sys.argv[2]), gs(sys.argv[3])
rows, ok = [], True
def chk(label, cond, detail):
    global ok
    ok = ok and bool(cond); rows.append(('綠' if cond else '紅') + ' ' + label + '：' + detail)
sh = lambda sv: (props(sv).get('shu') or {}).get('kind')
chk('讀前', trades(pre) == 1 and sh(pre) == 'ALLIANCE', 'TRADE 提議 %d 則；shu 求盟=%s' % (trades(pre), sh(pre)))
chk('讀後', trades(post) == 1 and props(post) == props(pre) and sh(post) == 'ALLIANCE',
    'TRADE 提議 %d 則；shu 求盟=%s；全部勢力提議欄位%s' % (trades(post), sh(post), '不變' if props(post) == props(pre) else '有變'))
chk('再存讀', props(again) == props(post) and clean(again) == clean(post),
    'player.save 與讀後存檔' + ('一致' if clean(again) == clean(post) else '不一致'))
print('\n'.join(rows)); sys.exit(0 if ok else 1)
PY
  rB=$?; cat "$BD/judge.txt" | tee -a "$SUM"
else echo "B 執行失敗（$BD/log）" | tee -a "$SUM"; fi
seg "2 B TRADE 提議讀檔後仍在（求盟保留）" $rB $(( $(date +%s) - t ))

# ---- 3. C 放走俘虜待歸隊期間老死（真路徑）----
t=$(date +%s); CD=$OUT/segC; mkdir -p "$CD"
CFIX=$U/samples/r45-fixed/c-r49.json
cp "$U/carryover-r51-c.ts" "$WT/tests/zzCarryOverR51C.ts"
for arm in own unset foreign none; do
  (cd "$WT" && timeout 300 node "${EXEC_ARGS[@]}" tests/zzCarryOverR51C.ts "$CFIX" "$arm" "$CD/$arm.json") > "$CD/$arm.out" 2>&1
done
if [ -s "$CD/own.json" ] && [ -s "$CD/unset.json" ] && [ -s "$CD/foreign.json" ] && [ -s "$CD/none.json" ]; then
  python3 -I - "$CD" > "$CD/judge.txt" 2>&1 <<'PY'
import json, sys
d = sys.argv[1]
rows, ok = [], True
want = {'own': False, 'unset': False, 'foreign': True, 'none': True}  # True＝應歸隊
label = {'own': '本局靈卡（判準：不歸隊）', 'unset': '無來源靈卡（判準：不歸隊）', 'foreign': '別局靈卡（對照：歸隊）', 'none': '無靈卡（對照：歸隊）'}
for arm in ('own', 'unset', 'foreign', 'none'):
    r = json.load(open('%s/%s.json' % (d, arm), encoding='utf8'))
    if 'exc' in r:
        ok = False; rows.append('紅 %s 例外：%s' % (arm, str(r['exc'])[:200])); continue
    cond = r['pre']['inRoster'] is False and r['adv']['inRoster'] is want[arm]
    ok = ok and cond
    rows.append(('綠' if cond else '紅') + ' ' + label[arm] + '：讀前放走紀錄 %s，到期推進後歸隊=%s，陣亡=%s（靈卡數 %s）'
                % (r['pre']['released'], r['adv']['inRoster'], r['adv']['dead'], r.get('cardCount', '-')))
print('\n'.join(rows)); sys.exit(0 if ok else 1)
PY
  rC=$?; cat "$CD/judge.txt" | tee -a "$SUM"
else rC=2; echo "C 執行失敗（$CD/*.out）" | tee -a "$SUM"; fi
rm -f "$WT/tests/zzCarryOverR51C.ts"
seg "3 C 放走俘虜待歸隊期間老死→到期不歸隊（真路徑）" $rC $(( $(date +%s) - t ))

# ---- 4. 彙總 ----
rm -f "$WT/tests/zzSwap.ts"
RC=0
{
  echo; echo "# r51 驗收彙總 ${SHA:0:10}"; echo
  echo "| 段 | 結果 | 耗時（秒） |"; echo "|---|---|---|"
  for i in "${!NAMES[@]}"; do echo "| ${NAMES[$i]} | $(lab "${CODES[$i]}") | ${SECS[$i]} |"; done
  echo; echo "總耗時 $(( $(date +%s) - T0 )) 秒"
} | tee -a "$SUM"
for c in "${CODES[@]}"; do [ "$c" = 1 ] && RC=1; [ "$c" = 2 ] && [ $RC = 0 ] && RC=2; done
echo "總結束碼 $RC（$([ $RC = 0 ] && echo 全綠 || { [ $RC = 1 ] && echo 有紅項 || echo 有失敗或略過; }))" | tee -a "$SUM"
exit $RC
