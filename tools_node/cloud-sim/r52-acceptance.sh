#!/bin/bash
# r52-acceptance.sh：r52 換存檔驗收（SHA d7117038d5437eb2c6f8b2a7500d490985cb5170，cloud/v66-r52，底 r51）
# 段：1 A 換存檔往返（r45／r46／r50／r51→r52；寫法沿用 r51-acceptance.sh 段 1）
#     2 B 舊存檔卡組含未開放兵符 → 進編制頁換掉；主將與參謀不變；換完後存讀一致
#     3 C 全部編制都是未開放兵符 → 讀檔後存在、不被清空或整個丟棄；再存讀一致
#     4 彙總
# 樣本來源：r45＝samples/88c3175289（既有）；r46／r50／r51＝gen-samples.ts 新產（同 r51 段 1 的 gen 指令）。
# B／C 輸入：以 samples/88c3175289/fresh.json 改 player.save 的 deck／tallyCards（見下方 python 段）。
# B／C 執行：carryover-r52-open.ts（讀檔→SortieSetupController.open()→存）；再讀用 swap.ts reload。
# 未開放兵符判定：公開函式 isTallyCardPendingEffect（ui/shared/TallyPendingEffect.ts）。
# 參謀（副手）不進存檔（GameSession._sortieSupport 只在記憶體），參謀不變只在同進程內比對，再讀欄位記為「不進存檔」。
# 工作樹：$WORK/r58-wt-r52（已 detach 於 SHA，node_modules 為 cp -al 硬連結）。本腳本不移除它；gen 用的暫存工作樹用後即移除。
# 結束碼：任一紅→1；無紅但有失敗／略過→2；全綠→0。
# 產物：$WORK/r52-acc/<SHA前8碼>/（summary.md 與各段 log）。
set -u
U=$(cd "$(dirname "$0")" && pwd)
REPO=/home/user/cloud-sim-work/r43-wt
WORK=/home/user/cloud-sim-work
WT=$WORK/r58-wt-r52
ONOFF_SRC=$WORK/cs-onoff-wt
SHA=d7117038d5437eb2c6f8b2a7500d490985cb5170
R45_LABEL=88c3175289
R46=2b6fe4e993746470835e1118e2d01dddc5b61fa4
R50=de8c3cfc0488dafbb250c17e37ed84f2c5035ca7
R51=b7e8e6c1d1681871a381257d0653656131b1d853
FRESH=$U/samples/88c3175289/fresh.json
S8=${SHA:0:8}
OUT=$WORK/r52-acc/$S8; rm -rf "$OUT"; mkdir -p "$OUT"
SUM=$OUT/summary.md
export JSCACHE_DIR="$WORK/jscache/"; mkdir -p "$WORK/jscache"
TMP=$(mktemp -d "$WORK/r52tmp.XXXXXX") || exit 2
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
trap 'wt_rm "$TMP/gen-${R46:0:8}"; wt_rm "$TMP/gen-${R50:0:8}"; wt_rm "$TMP/gen-${R51:0:8}"; rm -rf "$TMP"; rm -f "$WT/tests/zzSwap.ts" "$WT/tests/zzCarryOverR52Open.ts"' EXIT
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
gen_group() { # <基底 SHA> <輸出目錄>：暫存工作樹產 fresh／Y3S1／Y10S1（同 r51 段 1 的 gen 指令）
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
  echo "$g→r52 組結束碼 $cm（樣本來源：$src）" | tee -a "$SUM"; return $cm
}

echo "r52 驗收 SHA=${SHA:0:10}（產物 $OUT）"; T0=$(date +%s)
[ "$(git -C "$WT" rev-parse HEAD 2>/dev/null)" = "$SHA" ] || { echo "工作樹 $WT 不在 SHA"; exit 2; }
[ -d "$WT/node_modules" ] || { echo "工作樹缺 node_modules"; exit 2; }

# ---- 1. A 換存檔往返 ----
t=$(date +%s); rA=0; mkdir -p "$OUT/segA"
cp "$U/swap.ts" "$WT/tests/zzSwap.ts"
group r45 "samples/$R45_LABEL（既有）＋samples/r45-scen/*.in.json（既有）" \
  "$U"/samples/88c3175289/fresh.json "$U"/samples/88c3175289/Y3S1.json "$U"/samples/88c3175289/Y10S1.json "$U"/samples/r45-scen/*.in.json
c=$?; [ $c -gt $rA ] && rA=$c
for pair in "r46:$R46" "r50:$R50" "r51:$R51"; do
  g=${pair%%:*}; base=${pair#*:}
  gen_group "$base" "$OUT/segA/gen-$g"; gg=$?
  if [ $gg = 0 ] && [ -s "$OUT/segA/gen-$g/samples/Y3S1.json" ]; then
    group "$g" "$base 新產（$OUT/segA/gen-$g/samples）" "$OUT/segA/gen-$g/samples/fresh.json" "$OUT/segA/gen-$g/samples/Y3S1.json" "$OUT/segA/gen-$g/samples/Y10S1.json"
    c=$?; [ $c -gt $rA ] && rA=$c
  else echo "  $g 樣本產生失敗（$OUT/segA/gen-$g/gen.log）" | tee -a "$SUM"; rA=2; fi
done
seg "1 A 換存檔往返（r45／r46／r50／r51→r52）" $rA $(( $(date +%s) - t ))

# ---- 2. B 舊存檔卡組含未開放兵符：進編制頁換掉；主將與參謀不變；存讀一致 ----
# ---- 3. C 全部編制都是未開放兵符：讀檔後存在、不被清空或整個丟棄；存讀一致 ----
run_open() { # <段目錄> <模式 B|C>：產輸入→讀檔／進頁／存→再讀；產 open.out.json、reread.json
  local D=$1 mode=$2
  python3 -I - "$FRESH" "$D/in.json" "$mode" > "$D/mk.txt" 2>&1 <<'PY'
import json, sys
src, out, mode = sys.argv[1:4]
d = json.load(open(src, encoding='utf8'))
s = d['store']; st = dict(s) if isinstance(s, list) else s
v = st.get('player.save'); was = isinstance(v, str)
save = json.loads(v) if was else v
SSR, CAV, USE = 'tiger-tally-dan-yang', 'tiger-tally-tie-qi', 'tiger-tally-cavalry-shock'
def card(uid, tpl, q): return {'uid': uid, 'templateId': tpl, 'sourceGeneralUid': 'zhang-fei', 'quality': q, 'score': 1, 'source': 'reward', 'producedSeason': 1, 'stars': 1, 'battleExp': 0}
if mode == 'B':
    save['deck'] = [SSR, CAV, USE]
    save['tallyCards'] = {'t1': card('t1', SSR, 'SSR'), 't2': card('t2', CAV, 'SSR'), 't3': card('t3', USE, 'R')}
else:
    save['deck'] = [SSR, CAV]
    save['tallyCards'] = {'t1': card('t1', SSR, 'SSR'), 't2': card('t2', CAV, 'SSR')}
val = json.dumps(save, ensure_ascii=False) if was else save
d['store'] = [[k, val] if k == 'player.save' else [k, x] for k, x in s] if isinstance(s, list) else {**s, 'player.save': val}
json.dump(d, open(out, 'w', encoding='utf8'), ensure_ascii=False)
print('已產生 %s 讀入樣本：%s' % (mode, out))
PY
  [ $? = 0 ] || return 2
  cp "$U/carryover-r52-open.ts" "$WT/tests/zzCarryOverR52Open.ts" || return 2
  (cd "$WT" && timeout 300 node "${EXEC_ARGS[@]}" tests/zzCarryOverR52Open.ts "$D/in.json" "$D/open.out.json") > "$D/open.log" 2>&1 || return 2
  python3 -I - "$D/open.out.json" "$D/open.dump.json" <<'PY' || return 2
import json, sys
o = json.load(open(sys.argv[1], encoding='utf8'))
if o.get('dump') is None: sys.exit(1)
json.dump(o['dump'], open(sys.argv[2], 'w', encoding='utf8'), ensure_ascii=False)
PY
  swap_run "$WT" reload "$D/open.dump.json" "$D/reread.json" "$D/open.log" || return 2
  rm -f "$WT/tests/zzCarryOverR52Open.ts"
  return 0
}
judge_bc() { # <模式> <段目錄>：列判準欄位；0 綠／1 紅
  python3 -I - "$1" "$2/open.out.json" "$2/open.dump.json" "$2/reread.json" <<'PY'
import json, sys
mode, oj, sd, rr = sys.argv[1:5]
r = json.load(open(oj, encoding='utf8'))['res']
def gs(p):
    d = json.load(open(p, encoding='utf8')); s = d['store']; st = dict(s) if isinstance(s, list) else s
    v = st.get('player.save'); return json.loads(v) if isinstance(v, str) else v
saved, again = gs(sd), gs(rr)
pre, mid, post = r['pre'], r['mid'], r['post']
rows, ok = [], True
def fmt(s): return '[' + ', '.join(s) + ']'
def chk(label, cond, detail):
    global ok
    ok = ok and bool(cond); rows.append(('綠' if cond else '紅') + ' ' + label + '：' + detail)
def row(label, p): rows.append('   ' + label + '：卡組 ' + fmt(p['deck']) + '；未開放 ' + fmt(p['deckPending']) + '；主將 ' + str(p['lead']) + '；參謀副手 ' + json.dumps(p['support'], ensure_ascii=False) + '；持有 ' + fmt(p['tallyTemplates']))
rows.append('[' + mode + '] 段落欄位（讀前／進頁後／再存讀）')
row('讀前', pre)
row('進頁後', post)
rows.append('   再存讀：卡組 ' + fmt(again['deck']) + '；主將 ' + str(again.get('leadGeneralId')) + '；參謀副手不進存檔（save 無此鍵）')
rows.append('   進頁提示：' + str(r.get('notice')))
if mode == 'B':
    chk('B 讀前卡組含未開放兵符', len(pre['deckPending']) == 2, '未開放 %d 張' % len(pre['deckPending']))
    chk('B 進頁後未開放兵符已換掉', post['deckPending'] == [] and len(post['deck']) > 0, '未開放 %d 張，卡組 %d 張' % (len(post['deckPending']), len(post['deck'])))
    chk('B 主將不變', post['lead'] == pre['lead'], '讀前 %s／讀後 %s' % (pre['lead'], post['lead']))
    setok = bool(r.get('setOk')) and (mid['support'].get('strategistUid') or mid['support'].get('deputyUid')) is not None
    chk('B 參謀不變（同進程）', setok and post['support'] == mid['support'], '設定嘗試 %s；進頁前 %s／讀後 %s' % (json.dumps(r.get('setTries'), ensure_ascii=False), json.dumps(mid['support'], ensure_ascii=False), json.dumps(post['support'], ensure_ascii=False)))
    chk('B 存讀卡組一致', again['deck'] == saved['deck'] and again['deck'] == post['deck'], '存後 %s／再讀 %s' % (fmt(saved['deck']), fmt(again['deck'])))
    chk('B 存讀主將一致', again.get('leadGeneralId') == saved.get('leadGeneralId') == post['lead'], '再讀 %s' % again.get('leadGeneralId'))
    chk('B 存讀兵符持有一致', again.get('tallyCards') == saved.get('tallyCards'), '持有 %s' % fmt(sorted(saved.get('tallyCards', {}).keys())))
    unowned = [x for x in post['deck'] if x not in post['tallyTemplates']]
    rows.append('資訊 B 補上的卡是否皆為持有：' + ('是' if not unowned else '否，卡組中未持有 ' + fmt(unowned)))
else:
    chk('C 讀檔後存在', pre['saveExists'] and len(pre['deck']) == 2, '存檔 %s，卡組 %d 張（全未開放 %d）' % (pre['saveExists'], len(pre['deck']), len(pre['deckPending'])))
    chk('C 主將不變', post['lead'] == pre['lead'], '讀前 %s／進頁後 %s' % (pre['lead'], post['lead']))
    chk('C 進頁後卡組不被清空', len(post['deck']) > 0, '讀前 %s／進頁後 %s' % (fmt(pre['deck']), fmt(post['deck'])))
    rows.append('資訊 C 進頁後卡組是否皆為持有：' + ('是' if all(x in post['tallyTemplates'] for x in post['deck']) else '否，卡組中未持有 ' + fmt([x for x in post['deck'] if x not in post['tallyTemplates']])))
    chk('C 整個存檔未丟棄', again.get('leadGeneralId') == pre['lead'] and again.get('tallyCards') == saved.get('tallyCards'), '再讀主將 %s，持有 %d 張' % (again.get('leadGeneralId'), len(again.get('tallyCards', {}))))
    chk('C 存讀卡組一致', again['deck'] == saved['deck'], '存後 %s／再讀 %s' % (fmt(saved['deck']), fmt(again['deck'])))
print('\n'.join(rows)); sys.exit(0 if ok else 1)
PY
}

t=$(date +%s); rB=2; BD=$OUT/segB; mkdir -p "$BD"
if run_open "$BD" B; then judge_bc B "$BD" > "$BD/judge.txt" 2>&1; rB=$?; cat "$BD/judge.txt" | tee -a "$SUM"
else rB=2; echo "B 執行失敗（$BD/open.log）" | tee -a "$SUM"; fi
seg "2 B 舊存檔卡組含未開放兵符→進編制頁換掉（主將參謀不變）" $rB $(( $(date +%s) - t ))

t=$(date +%s); rC=2; CD=$OUT/segC; mkdir -p "$CD"
if run_open "$CD" C; then judge_bc C "$CD" > "$CD/judge.txt" 2>&1; rC=$?; cat "$CD/judge.txt" | tee -a "$SUM"
else rC=2; echo "C 執行失敗（$CD/open.log）" | tee -a "$SUM"; fi
seg "3 C 全部編制未開放兵符→讀檔後存在不丟棄" $rC $(( $(date +%s) - t ))

# ---- 4. 彙總 ----
rm -f "$WT/tests/zzSwap.ts"
RC=0
{
  echo; echo "# r52 驗收彙總 ${SHA:0:10}"; echo
  echo "| 段 | 結果 | 耗時（秒） |"; echo "|---|---|---|"
  for i in "${!NAMES[@]}"; do echo "| ${NAMES[$i]} | $(lab "${CODES[$i]}") | ${SECS[$i]} |"; done
  echo; echo "總耗時 $(( $(date +%s) - T0 )) 秒"
} | tee -a "$SUM"
for c in "${CODES[@]}"; do [ "$c" = 1 ] && RC=1; [ "$c" = 2 ] && [ $RC = 0 ] && RC=2; done
echo "總結束碼 $RC（$([ $RC = 0 ] && echo 全綠 || { [ $RC = 1 ] && echo 有紅項 || echo 有失敗或略過; }))" | tee -a "$SUM"
exit $RC
