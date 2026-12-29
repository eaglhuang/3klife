#!/bin/bash
# accept.sh <SHA｜工作樹路徑>　換存檔驗收（①～⑤）。結束碼：0 無紅項；1 有紅項；2 執行失敗（缺 SHA、缺存檔、worktree 失敗）或有項目未執行
# 環境變數：
#   REPO        倉庫（預設：本腳本所在倉庫）
#   OLD         舊版代理提交（預設 d485a21e5e，即 v65）
#   GEN         固定種子樣本根目錄（預設 本目錄/samples）；內含 <版本>/fresh.json，Y3S1／Y10S1 由 gen-samples.ts 重產；xp/ 缺時自動重產
#   XP_PRODUCER 換局樣本產生基底（預設 r42 559b4b5f87）
#   LONG_SAVES  既有真實存檔目錄（可省略；未提供則略過該組）
#   UB_SAVES    既有真實存檔目錄（可省略）
#   WORK        產物目錄（預設 倉庫的上一層/cloud-sim-work；不進版控）
set -u
U=$(cd "$(dirname "$0")" && pwd)
REPO=${REPO:-$(git -C "$U" rev-parse --show-toplevel)}; OLD=${OLD:-d485a21e5e}
GEN=${GEN:-$U/samples}; WORK=${WORK:-$(dirname "$REPO")/cloud-sim-work}
[ -n "${1:-}" ] || { echo "用法: accept.sh <SHA|工作樹路徑>"; exit 2; }
XP_PRODUCER=${XP_PRODUCER:-559b4b5f87b259311893d02d81a6126ee9d3a983}  # 換局樣本的產生基底（固定 r42，兩個被測基底共用同一份樣本）
SKIPPED=()
regen_xp() { # 缺 $GEN/xp 換局樣本時，於 XP_PRODUCER 工作樹重產；成功回 0
  [ -f "$GEN/xp/xp-A.json" ] && [ -f "$GEN/xp/xp-B.json" ] && return 0
  echo "缺 $GEN/xp 換局樣本，於 ${XP_PRODUCER:0:10} 自動重產" >&2
  local PW="$TMP/xpwt" PSHA; PSHA=$(resolve "$XP_PRODUCER") || { echo "重產失敗：找不到基底 $XP_PRODUCER" >&2; return 1; }
  git -C "$REPO" worktree add --detach -q "$PW" "$PSHA" || { echo "重產失敗：無法建立 ${PSHA:0:10} 工作樹" >&2; return 1; }
  cp -al "$REPO/node_modules" "$PW/node_modules" && cp "$U/gen-crosspair.ts" "$PW/tests/zzCross.ts" || { echo "重產失敗：掛載套件或腳本失敗" >&2; git -C "$REPO" worktree remove --force "$PW"; return 1; }
  mkdir -p "$GEN/xp"; local rc=0
  for ph in "A 1 xp-A" "B 2 xp-B"; do set -- $ph
    (cd "$PW" && SAMPLE_OUT="$GEN/xp" SAMPLE_TAG="${PSHA:0:10}" timeout 300 node -r "$U/tscache.js" -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js tests/zzCross.ts --phase=$1 --seed=$2 --name=$3) >>"$WORK/xpgen.log" 2>&1 || { echo "重產失敗：phase=$1（記錄見 $WORK/xpgen.log）" >&2; rc=1; }
  done
  git -C "$REPO" worktree remove --force "$PW" 2>/dev/null
  [ $rc = 0 ] && [ -f "$GEN/xp/xp-A.json" ] && [ -f "$GEN/xp/xp-B.json" ] || return 1
}
T0=$(date +%s); mkdir -p "$WORK/jscache" "$WORK/runs"
export JSCACHE_DIR="$WORK/jscache/"
pgrep -af TestRunner && echo "注意：已有 TestRunner 在跑（本腳本不跑全套，僅提醒）" >&2
resolve() { git -C "$REPO" rev-parse --verify -q "$1^{commit}" >/dev/null 2>&1 || git -C "$REPO" fetch -q --filter=blob:none origin "$1" 2>/dev/null; git -C "$REPO" rev-parse --verify -q "$1^{commit}" 2>/dev/null; }
TMP=$(mktemp -d "$WORK/tmp.XXXXXX") || exit 2
WT= ; OWT= ; ADDED=()
cleanup() {
  [ -n "$WT" ] && [ -z "${KEEP_WT:-}" ] && git -C "$REPO" worktree remove --force "$WT" 2>/dev/null
  [ -n "$OWT" ] && git -C "$REPO" worktree remove --force "$OWT" 2>/dev/null
  rm -rf "$TMP"
}
trap cleanup EXIT
mkwt() { # <SHA> <目錄>：worktree＋hardlink 的 node_modules＋測試掛載（cp -al，不用 symlink）
  git -C "$REPO" worktree add --detach -q "$2" "$1" || return 1
  cp -al "$REPO/node_modules" "$2/node_modules" || return 1
  cp "$U/swap.ts" "$2/tests/zzSwap.ts"
}
if [ -d "$1" ]; then
  WT=$(cd "$1" && pwd); NAME=$(git -C "$WT" rev-parse --short=10 HEAD) || exit 2
  [ -e "$WT/node_modules" ] || { cp -al "$REPO/node_modules" "$WT/node_modules" && ADDED+=("$WT/node_modules"); }
  cp "$U/swap.ts" "$WT/tests/zzSwap.ts"; ADDED+=("$WT/tests/zzSwap.ts")
  trap 'for f in "${ADDED[@]}"; do rm -rf "$f"; done; rm -rf "$TMP"' EXIT
else
  SHA=$(resolve "$1") || { echo "找不到 $1"; exit 2; }
  NAME=${SHA:0:10}; WT=$TMP/wt; mkwt "$SHA" "$WT" || { echo "worktree 失敗 $SHA"; WT=; exit 2; }
fi
RUN=$WORK/runs/$NAME; rm -rf "$RUN"; mkdir -p "$RUN/corpus" "$RUN/old"
OLDSHA=$(resolve "$OLD") || { echo "找不到舊版 $OLD，① 與 ④ 無法比對"; OLDSHA=; }
if [ -n "$OLDSHA" ]; then OWT=$TMP/old; mkwt "$OLDSHA" "$OWT" || { echo "舊版 worktree 失敗"; OWT=; }; fi
echo "目標 $NAME 舊版代理 ${OLDSHA:0:10}"
regen_xp || SKIPPED+=("xp-A／xp-B（換局樣本缺且重產失敗）")
# ---- 語料：只用既有真實產物（不造假）；來源與年份記在 corpus.json ----
python3 -I - "$RUN/corpus" "$RUN/corpus.json" "${LONG_SAVES:-/nonexistent}" "${UB_SAVES:-/nonexistent}" "$GEN" <<'PY'
import json, shutil, sys, os
out, meta, LONG, UB, GEN = sys.argv[1:6]
items = []
for n, yr in [('y01-101','Y1'),('y01-202','Y1'),('y01-303','Y1'),('y05-101','Y5'),('y05-202','Y5'),('y05-303','Y5'),('y10-101','Y10'),('y10-202','Y10'),('y10-303','Y10')]:
    items.append(dict(n=n, year=yr, src='LONG_SAVES（797ab87c35 產出）', path=f'{LONG}/{n}.json'))
for n, yr in [('v65-start','Y1S1'),('v65-mid','Y2S3'),('v65-late','Y5S1'),('v64-start','Y1S1'),('v64-mid','Y2'),('v64-late','?')]:
    items.append(dict(n=n, year=yr, src='UB_SAVES（v64/v65 產出）', path=f'{UB}/{n}.json'))
for ver, tag in [('131458dc39', 'g131'), ('d485a21e5e', 'gold')]:  # 該版程式真寫出的固定種子樣本（gen-samples.ts）
    for n, yr in [('fresh', '開局'), ('Y3S1', 'Y3S1'), ('Y10S1', 'Y10S1')]:
        items.append(dict(n=f'{tag}-{n}', year=yr, src=f'GEN/{ver}（該版 PlayerSaveService 落盤）', path=f'{GEN}/{ver}/{n}.json'))
for n in ['xp-A','xp-B']: items.append(dict(n=n, year='開局', src='GEN/xp（正式入口 recordBattle 產生，換局配對）', path=f'{GEN}/xp/{n}.json'))
items = [i for i in items if os.path.exists(i['path'])]
for i in items: shutil.copy(i['path'], os.path.join(out, i['n'] + '.json'))
json.dump([{k: v for k, v in i.items() if k != 'path'} for i in items], open(meta, 'w'), ensure_ascii=False, indent=1)
PY
# 換存檔對（③）：A 已讀過的局換成 B；B 的單獨讀入為對照
python3 -I -c "
import json;c=json.load(open('$RUN/corpus.json'));names={i['n'] for i in c}
pairs=[['y01-101','y10-101'],['y10-101','y01-101'],['v65-start','y05-101'],['y05-101','v65-start'],['y05-101','gold-fresh'],['g131-Y10S1','g131-fresh'],['g131-fresh','g131-Y10S1'],['gold-Y10S1','gold-fresh'],['gold-fresh','gold-Y10S1'],['v65-start','g131-Y10S1'],['xp-A','xp-B'],['xp-B','xp-A']]
json.dump([p for p in pairs if all(x in names for x in p)], open('$RUN/pairs.json','w'))"
# 必要項目（倉庫內產生的樣本）：缺一項就算「略過」，結束碼 2，總表列出
for n in g131-fresh g131-Y3S1 g131-Y10S1 gold-fresh gold-Y3S1 gold-Y10S1 xp-A xp-B; do
  [ -f "$RUN/corpus/$n.json" ] || SKIPPED+=("樣本 $n 未進語料")
done
for p in "g131-Y10S1 g131-fresh" "g131-fresh g131-Y10S1" "gold-Y10S1 gold-fresh" "gold-fresh gold-Y10S1" "xp-A xp-B" "xp-B xp-A"; do
  set -- $p; a=$1; b=$2
  python3 -I -c "import json,sys;p=json.load(open('$RUN/pairs.json'));sys.exit(0 if ['$a','$b'] in p else 1)" || SKIPPED+=("配對 $a→$b 未跑（缺樣本）")
done
NODE_RUN() { # <工作樹> <模式> <輸入> <輸出>
  (cd "$1" && timeout 200 node -r "$U/tscache.js" -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js -e "require('./tests/zzSwap.ts').run(process.argv[1],process.argv[2],process.argv[3]).then(()=>process.exit(0)).catch(e=>{process.stderr.write(String(e.stack).slice(0,800)+'\n');process.exit(1)})" "$2" "$3" "$4")
}
FAIL=0
run() { NODE_RUN "$WT" "$@" >>"$RUN/node.log" 2>&1 || { echo "  執行失敗 $*" >> "$RUN/node.log"; FAIL=1; }; }
for n in $(python3 -I -c "import json;print(' '.join(i['n'] for i in json.load(open('$RUN/corpus.json'))))"); do
  run load "$RUN/corpus/$n.json" "$RUN/$n-load.json"
  run reload "$RUN/$n-load.json" "$RUN/$n-reload.json"
  run off "$RUN/corpus/$n.json" "$RUN/$n-off.json"
done
for p in $(python3 -I -c "import json;print(' '.join(a+':'+b for a,b in json.load(open('$RUN/pairs.json'))))"); do
  A=${p%%:*}; B=${p##*:}
  run seq "$RUN/corpus/$A.json,$RUN/corpus/$B.json" "$RUN/seq-$A-$B.json"
done
if [ -n "$OWT" ]; then # 舊版：同一批語料的 load／reload／off（①比對用），以及讀新版存檔（④）
  for n in $(python3 -I -c "import json;print(' '.join(i['n'] for i in json.load(open('$RUN/corpus.json'))))"); do
    NODE_RUN "$OWT" load "$RUN/corpus/$n.json" "$RUN/old/$n-load.json" >>"$RUN/node-old.log" 2>&1
    [ -f "$RUN/old/$n-load.json" ] && NODE_RUN "$OWT" reload "$RUN/old/$n-load.json" "$RUN/old/$n-reload.json" >>"$RUN/node-old.log" 2>&1
    NODE_RUN "$OWT" off "$RUN/corpus/$n.json" "$RUN/old/$n-off.json" >>"$RUN/node-old.log" 2>&1
    [ -f "$RUN/$n-reload.json" ] && NODE_RUN "$OWT" load "$RUN/$n-reload.json" "$RUN/old-$n.json" >>"$RUN/node-old.log" 2>&1
  done
fi
echo "node 執行完畢（失敗旗標 $FAIL；記錄見 $RUN/node.log）"
python3 -I "$U/analyze.py" "$RUN" "$WT" "${OWT:--}" > "$RUN/summary.md"; RC=$?
if [ ${#SKIPPED[@]} -gt 0 ]; then # 有項目沒跑：總表列明，結束碼一律 2（不因綠燈而過關）
  { echo; echo "## 未執行項目（略過＝失敗）"; for s in "${SKIPPED[@]}"; do echo "- $s"; done; } >> "$RUN/summary.md"
  RC=2
fi
cat "$RUN/summary.md"
echo; echo "耗時 $(( $(date +%s) - T0 )) 秒；結束碼 $RC（$([ $RC = 0 ] && echo 無紅項 || echo 有紅項或略過)）"
[ $FAIL = 1 ] && [ $RC = 0 ] && RC=2
exit $RC
