#!/bin/bash
# r47-acceptance.sh <SHA>　r47 驗收總腳本（帶 SHA）。
# 段：1 accept.sh 完整（①～⑤＋onoff，不設 ONLY_ONOFF）｜2 r45 往返（讀入→存→再讀）｜3 r46 往返（r46 新產樣本）｜4 四情境（a3／b／c／d，於 <SHA> 工作樹）｜5 彙總
# 第 4 段的 a3／b／c 改讀 r45 固定樣本（samples/r45-scen/，只讀，本腳本不重產）；d 仍每次產生。
# 結束碼：任一紅→1；無紅但有失敗／略過→2；全綠→0。
# 產物：$WORK/r47-acc/<SHA前8碼>/（summary.md 與各段 log）。工作樹與暫存用後即移除（只移除本腳本所建）。
# a3 拆兩組（r49 起）：(i) 預設關（不帶網址）→ 同一局推進一季城仍在（綠＝不丟城）；(ii) ?siegeCityFall=1 → r47 a3 ①②③ 原判準（不改）。
# siegeCityFall 開關（SHA f233a3818407ad2e62db7b0577a1899f240f40c1）：預設 assets/scripts/core/systems/V66Switches.ts:23（siegeCityFall: false）；
#   網址解析 V66Switches.ts:35-41 v66On；網址僅預覽版生效 PreviewUrl.ts:11-14；丟城總閘 PlayerSiegeLoss.ts:21-22 siegeCityFallOn（另 ?rivalGrowth=1 任一開；rivalGrowth 預設關）。
# 注意：r48（27805ccf5b）預設為 true（V66Switches.ts:23 siegeCityFall: true），故 r48 上 (i) 預期為紅（預設即丟城）。
set -u
U=$(cd "$(dirname "$0")" && pwd)
REPO=/home/user/cloud-sim-work/r43-wt
WORK=/home/user/cloud-sim-work
ONOFF_SRC=/home/user/cloud-sim-work/cs-onoff-wt   # node_modules 來源（cp -al 硬連結）
R46=2b6fe4e993746470835e1118e2d01dddc5b61fa4        # 產生 r46 樣本用的固定基底
[ -n "${1:-}" ] || { echo "用法: r47-acceptance.sh <SHA>"; exit 2; }
SHA=$(git -C "$REPO" rev-parse --verify -q "$1^{commit}") || { echo "找不到 $1"; exit 2; }
S8=${SHA:0:8}
OUT=$WORK/r47-acc/$S8; rm -rf "$OUT"; mkdir -p "$OUT"
SUM=$OUT/summary.md
export JSCACHE_DIR="$WORK/jscache/"; mkdir -p "$WORK/jscache"
TMP=$(mktemp -d "$WORK/r47tmp.XXXXXX") || exit 2
WT=$TMP/wt; GWT=$TMP/gen46
NAMES=(); CODES=(); SECS=()
EXEC_ARGS=(-r "$U/tscache.js" -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js)
SWAP_E="require('./tests/zzSwap.ts').run(process.argv[1],process.argv[2],process.argv[3]).then(()=>process.exit(0)).catch(e=>{process.stderr.write(String(e.stack).slice(0,800)+'\n');process.exit(1)})"

wt_add() { # <SHA> <目錄>：detach 工作樹＋cp -al 硬連結 node_modules（來源 cs-onoff-wt）
  git -C "$REPO" worktree add --detach -q "$2" "$1" || return 1
  [ -d "$ONOFF_SRC/node_modules" ] || { echo "缺 $ONOFF_SRC/node_modules" >&2; return 1; }
  cp -al "$ONOFF_SRC/node_modules" "$2/node_modules" || return 1
}
wt_rm() { # <目錄>：先確認存在，只移除本腳本建的工作樹
  [ -n "${1:-}" ] && [ -d "$1" ] || return 0
  git -C "$REPO" worktree remove --force "$1" 2>/dev/null || echo "移除工作樹失敗：$1" >&2
}
trap 'wt_rm "$WT"; wt_rm "$GWT"; rm -rf "$TMP"' EXIT
lab() { case $1 in 0) echo 綠;; 1) echo 紅;; *) echo 失敗;; esac; }
seg() { NAMES+=("$1"); CODES+=("$2"); SECS+=("$3"); echo "== $1：$(lab "$2")（$3 秒）"; }
swap_run() { # <工作樹> <模式> <輸入> <輸出> <log>
  (cd "$1" && timeout 300 node "${EXEC_ARGS[@]}" -e "$SWAP_E" "$2" "$3" "$4") >>"$5" 2>&1
}
roundtrip() { # <工作樹> <來源 json> <標籤> <輸出目錄>：回 0 綠／1 紅／2 失敗；判準＝存後與再讀的 player.save 一致
  local wt=$1 in=$2 tag=$3 od=$4
  mkdir -p "$od"; cp "$U/swap.ts" "$wt/tests/zzSwap.ts" || return 2
  swap_run "$wt" load "$in" "$od/$tag.saved.json" "$od/$tag.log" || { echo "$tag 讀入→存 失敗（$od/$tag.log）"; return 2; }
  swap_run "$wt" reload "$od/$tag.saved.json" "$od/$tag.reread.json" "$od/$tag.log" || { echo "$tag 再讀 失敗（$od/$tag.log）"; return 2; }
  python3 -I -c '
import json,sys
def ps(p):
    s=json.load(open(p,encoding="utf8"))["store"]; st=dict(s) if isinstance(s,list) else s
    v=st.get("player.save")
    if isinstance(v,str): v=json.loads(v)
    if isinstance(v,dict): v={k:x for k,x in v.items() if k not in ("savedAt","progressSeq")}
    return v
a,b=ps(sys.argv[1]),ps(sys.argv[2]); ok=a is not None and a==b
print(("綠" if ok else "紅"), sys.argv[3], "存後與再讀 player.save", "一致" if a==b else "不一致")
sys.exit(0 if ok else 1)' "$od/$tag.saved.json" "$od/$tag.reread.json" "$tag"
}

echo "r47 驗收 SHA=${SHA:0:10}（產物 $OUT）"; T0=$(date +%s)

# ---- 1. accept.sh 完整（①～⑤＋onoff）----
t=$(date +%s)
REPO="$REPO" SHA="$SHA" bash "$U/accept.sh" "$SHA" > "$OUT/seg1-accept.log" 2>&1; rc=$?
seg "1 accept.sh 完整" $([ $rc = 0 ] && echo 0 || { [ $rc = 1 ] && echo 1 || echo 2; }) $(( $(date +%s) - t ))
echo "1 accept 結束碼 $rc；記錄 $OUT/seg1-accept.log；總表 $WORK/runs/${SHA:0:10}/summary.md"

# 共用工作樹（段 2～4）
t=$(date +%s); WTOK=1; wt_add "$SHA" "$WT" || { echo "建立 ${S8} 工作樹失敗"; WTOK=0; }

# ---- 2. r45 → SHA 往返 ----
t=$(date +%s); r2=0; R2OUT=$OUT/seg2-r45; mkdir -p "$R2OUT"
if [ $WTOK = 1 ]; then
  for f in "$U"/samples/88c3175289/fresh.json "$U"/samples/88c3175289/Y3S1.json "$U"/samples/88c3175289/Y10S1.json "$U"/samples/r45-scen/*.in.json; do
    [ -s "$f" ] || { echo "缺 $f"; r2=2; continue; }
    tag=r45-$(basename "$(dirname "$f")")-$(basename "$f" .json); tag=${tag//.in/}
    line=$(roundtrip "$WT" "$f" "$tag" "$R2OUT"); c=$?
    echo "  $line（來源 $f）" | tee -a "$SUM"; [ $c -gt $r2 ] && r2=$c
  done
else r2=2; fi
seg "2 r45→SHA 往返" $r2 $(( $(date +%s) - t ))

# ---- 3. r46 → SHA 往返（先於 R46 工作樹產生 r46 樣本）----
t=$(date +%s); r3=0; R3OUT=$OUT/seg3-r46; mkdir -p "$R3OUT/samples"
wt_add "$R46" "$GWT" && cp "$U/gen-samples.ts" "$GWT/tests/zzGen.ts" && \
  (cd "$GWT" && SAMPLE_OUT="$R3OUT/samples" SAMPLE_TAG="${R46:0:10}" timeout 900 node "${EXEC_ARGS[@]}" tests/zzGen.ts --seed=1 --seasons=36 --mode=active --port=core/api/localserver/GachaWalletPort) > "$R3OUT/gen.log" 2>&1
g=$?; wt_rm "$GWT"
if [ $g = 0 ] && [ -s "$R3OUT/samples/Y3S1.json" ] && [ -s "$R3OUT/samples/Y10S1.json" ] && [ -s "$R3OUT/samples/fresh.json" ]; then
  echo "  r46 樣本（${R46:0:10} 新產）：$R3OUT/samples/{fresh,Y3S1,Y10S1}.json" | tee -a "$SUM"
  if [ $WTOK = 1 ]; then
    for n in fresh Y3S1 Y10S1; do
      line=$(roundtrip "$WT" "$R3OUT/samples/$n.json" "r46-$n" "$R3OUT/rt"); c=$?
      echo "  $line" | tee -a "$SUM"; [ $c -gt $r3 ] && r3=$c
    done
  else r3=2; fi
else echo "  r46 樣本產生失敗（$R3OUT/gen.log）" | tee -a "$SUM"; r3=2; fi
seg "3 r46→SHA 往返" $r3 $(( $(date +%s) - t ))

# ---- 4. 四情境（於 SHA 工作樹；用後刪）----
# 固定樣本（r45 SHA 88c3175289 重產，存於 samples/r45-fixed/，見 SOURCE.txt；只讀）：a3＝剩 1 季快照；b＝守城年份前存檔；c＝zhao-yun 任太守（年 16）
t=$(date +%s); r4=0; D=$OUT/seg4; mkdir -p "$D"
FIX_A3=$U/samples/r45-fixed/siege-seed1001-left1.json
FIX_B=$U/samples/r45-fixed/siege-pre.json
FIX_C=$U/samples/r45-fixed/c-r49.json
sub() { echo "  情境 $1：$(lab "$2")" | tee -a "$SUM"; [ "$2" -gt "$r4" ] && r4=$2; }
if [ $WTOK = 1 ]; then
  echo "  固定樣本（r45，只讀）sha256：" | tee -a "$SUM"; sha256sum "$FIX_A3" "$FIX_B" "$FIX_C" | sed 's/^/    /' | tee -a "$SUM"
  cp "$U/swap.ts" "$WT/tests/zzSwap.ts"; mkdir -p "$WT/tests/r47"
  # a3-rt（既有判準）：固定剩 1 季快照 → siege-rt-r49（存→讀→存→再讀）
  cp "$U/siege-rt-r49.ts" "$WT/tests/zzSiegeRt.ts"
  if [ -s "$FIX_A3" ]; then
    (cd "$WT" && SIEGE_BASE="$WT/assets/scripts" timeout 300 node "${EXEC_ARGS[@]}" tests/zzSiegeRt.ts "$FIX_A3" "$D/a3-rt" a3) > "$D/a3-rt.out" 2>>"$D/a3.log"
    if grep -q '"verdict":"綠"' "$D/a3-rt.out"; then a3c=0; elif grep -q '"verdict":"紅"' "$D/a3-rt.out"; then a3c=1; else a3c=2; fi
    sub "a3-rt 存讀往返（r45 剩1季快照，既有判準）" $a3c
    # a3 兩組（新增）：同一支 r47-fixed-a3.ts，以 --siege-flag 切換
    #   (i) off：不帶網址（r49 預設關）→ 同一局推進一季，城仍在＝綠（輸出欄位 i1）
    #   (ii) on：?siegeCityFall=1 → 沿用 r47 a3 ①②③ 原判準（輸出欄位 a1／a2／a3）
    cp "$U/r47-fixed-a3.ts" "$WT/tests/r47/zzFixedA3.ts"
    pj() { python3 -I -c 'import json,sys; m={"綠":0,"紅":1}; d=json.loads(open(sys.argv[1],encoding="utf8").read().splitlines()[-1]); print(m.get(d[sys.argv[2]],2))' "$1" "$2" 2>/dev/null || echo 2; }
    (cd "$WT" && timeout 300 node "${EXEC_ARGS[@]}" tests/r47/zzFixedA3.ts "$FIX_A3" "$D/a3-off.json" --siege-flag=off) > "$D/a3-off.out" 2>>"$D/a3.log"
    sub "a3(i) 預設關（不帶網址）：同一局推進一季城仍在（不丟城）" $(pj "$D/a3-off.out" i1)
    (cd "$WT" && timeout 300 node "${EXEC_ARGS[@]}" tests/r47/zzFixedA3.ts "$FIX_A3" "$D/a3-on.json" --siege-flag=on) > "$D/a3-on.out" 2>>"$D/a3.log"
    sub "a3(ii)-① ?siegeCityFall=1：讀入後城仍為玩家、倒數 1、有應戰入口" $(pj "$D/a3-on.out" a1)
    sub "a3(ii)-② ?siegeCityFall=1：不應戰換一季後才丟、丟城清單有值" $(pj "$D/a3-on.out" a2)
    sub "a3(ii)-③ ?siegeCityFall=1：讀入後應戰守住，換季後城仍在" $(pj "$D/a3-on.out" a3)
  else sub "a3-rt" 2; sub "a3(i) 預設關（不帶網址）：同一局推進一季城仍在（不丟城）" 2; sub "a3(ii)-① ?siegeCityFall=1：讀入後城仍為玩家、倒數 1、有應戰入口" 2; sub "a3(ii)-② ?siegeCityFall=1：不應戰換一季後才丟" 2; sub "a3(ii)-③ ?siegeCityFall=1：應戰守住換季後城仍在" 2; fi
  # b（樣本來源 r45）：固定 r45 守城前存檔 → r47 讀→存→再讀 → scen-r49-b.py 判定（讀入前＝固定樣本）
  mkdir -p "$D/b"
  if [ -s "$FIX_B" ] && swap_run "$WT" load "$FIX_B" "$D/b/save1.json" "$D/b.log" && swap_run "$WT" reload "$D/b/save1.json" "$D/b/save2.json" "$D/b.log"; then
    python3 -I "$U/scen-r49-b.py" "$FIX_B" "$D/b/save1.json" "$D/b/save2.json" > "$D/b.judge" 2>&1; b=$?
  else b=2; fi
  sub "b 守城年份（樣本來源 r45）" $([ $b = 0 ] && echo 0 || { [ $b = 1 ] && echo 1 || echo 2; })
  # c（樣本來源 r45）：c-1 既有判準（讀→存→再讀，官職三段保留）；c-2／c-3 新增：r47 讀入後未滿 18 不生效，公開 advanceSeason 推進至 18 歲後生效
  mkdir -p "$D/c"; cp "$U/r47-fixed-c.ts" "$WT/tests/zzFixedC.ts"
  if [ -s "$FIX_C" ] && swap_run "$WT" load "$FIX_C" "$D/c/saved.json" "$D/c.log" && swap_run "$WT" reload "$D/c/saved.json" "$D/c/reread.json" "$D/c.log" \
     && (cd "$WT" && timeout 300 node "${EXEC_ARGS[@]}" tests/zzFixedC.ts "$FIX_C" "$D/c/adv.json") >> "$D/c.log" 2>&1; then
    python3 -I "$U/r47-fixed-judge.py" c "$FIX_C" "$D/c/saved.json" "$D/c/reread.json" "$D/c/adv.json" > "$D/c.judge" 2>&1
    read -r c1 c2 c3 < <(tail -1 "$D/c.judge")
  fi
  sub "c-1 官職保留（既有判準）" ${c1:-2}
  sub "c-2 未滿18不生效（新增）" ${c2:-2}
  sub "c-3 滿18後恢復生效（新增）" ${c3:-2}
  # d：待命盟軍（gen → load → reload → probe 兩次 → d.py）；未改，仍每次產生
  cp "$U/scen-r49-d.ts" "$WT/tests/zzScenD.ts"
  (cd "$WT" && timeout 900 node "${EXEC_ARGS[@]}" tests/zzScenD.ts --out="$D/d") > "$D/d.log" 2>&1
  if [ -s "$D/d/d.json" ]; then
    cp "$D/d/d.json" "$D/d/d.in.json"
    swap_run "$WT" load "$D/d/d.in.json" "$D/d/d.saved.json" "$D/d/swap.log" && swap_run "$WT" reload "$D/d/d.saved.json" "$D/d/d.reread.json" "$D/d/swap.log"
    (cd "$WT" && timeout 300 node "${EXEC_ARGS[@]}" tests/zzScenD.ts --probe="$D/d/d.saved.json" --out="$D/d") >> "$D/d.log" 2>&1
    (cd "$WT" && timeout 300 node "${EXEC_ARGS[@]}" tests/zzScenD.ts --probe="$D/d/d.reread.json" --out="$D/d") >> "$D/d.log" 2>&1
    python3 -I "$U/scen-r49-d.py" "$D/d" > "$D/d.judge" 2>&1; dd=$?
    sub d $([ $dd = 0 ] && echo 0 || { [ $dd = 1 ] && echo 1 || echo 2; })
  else sub d 2; fi
  rm -f "$WT/tests/r47/zzFixedA3.ts" "$WT/tests/zzSiegeRt.ts" "$WT/tests/zzFixedC.ts" "$WT/tests/zzScenD.ts" "$WT/tests/zzSwap.ts"
else sub "全部" 2; fi
seg "4 四情境（a3／b／c／d）" $r4 $(( $(date +%s) - t ))

# ---- 6. 舊存檔（拿掉 npcPlayerId）同一程序內判定（改：同一 session，不跨程序）----
# 判準在 carryover-r48.ts（複製為工作樹 tests/zzCarryOverR48.ts 執行）：(a) 塞待領離隊禮＋缺主將旗標；(b) 同一局拿掉 npcPlayerId 的快照 applySnapshot → 兩者保留；(c) 明確不同 npcPlayerId → 待領禮清空、旗標回 false。
t=$(date +%s); r6=0; D6=$OUT/seg6; mkdir -p "$D6"
if [ $WTOK = 1 ]; then
  cp "$U/carryover-r48.ts" "$WT/tests/zzCarryOverR48.ts" && (cd "$WT" && timeout 300 node "${EXEC_ARGS[@]}" tests/zzCarryOverR48.ts) > "$D6/items.out" 2>&1; c6=$?
  rm -f "$WT/tests/zzCarryOverR48.ts"
  cat "$D6/items.out" | grep -v '^\[mem\]' | tee -a "$SUM"
  if [ $c6 = 0 ]; then r6=0; else r6=1; fi
else r6=2; fi
seg "6 同一程序內（拿掉 npcPlayerId 重讀／明確不同 npcPlayerId）" $r6 $(( $(date +%s) - t ))

# ---- 5. 彙總 ----
wt_rm "$WT"; WT=
TOTAL=$(( $(date +%s) - T0 )); RC=0
{
  echo; echo "# r47 驗收彙總 ${SHA:0:10}"; echo
  echo "| 段 | 結果 | 耗時（秒） |"; echo "|---|---|---|"
  for i in "${!NAMES[@]}"; do echo "| ${NAMES[$i]} | $(lab "${CODES[$i]}") | ${SECS[$i]} |"; done
  echo; echo "總耗時 $TOTAL 秒"
} | tee -a "$SUM"
for c in "${CODES[@]}"; do [ "$c" = 1 ] && RC=1; [ "$c" = 2 ] && [ $RC = 0 ] && RC=2; done
echo "總結束碼 $RC（$([ $RC = 0 ] && echo 全綠 || { [ $RC = 1 ] && echo 有紅項 || echo 有失敗或略過; }))" | tee -a "$SUM"
exit $RC
