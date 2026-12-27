#!/bin/bash
# run.sh <SHA>　結束碼 0 過／1 違規／2 執行失敗。NO_CEREMONY=1 不套 fix.patch、不跑典禮補做檢查
U=$(cd "$(dirname "$0")" && pwd); S=$(cd "$U/../.." && pwd); REPO=${REPO:-$S/3klife}
[ -n "$1" ] || { echo "用法: run.sh <SHA>"; exit 2; }
SHA=$(git -C "$REPO" rev-parse --verify -q "$1^{commit}") || { echo "找不到 SHA $1"; exit 2; }
T=$(mktemp -d "$S/u66-tmp.XXXXXX") || exit 2; WT=$T/wt; OUT=$U/o/${SHA:0:10}
trap 'git -C "$REPO" worktree remove --force "$WT" 2>/dev/null; rm -rf "$T"' EXIT
git -C "$REPO" worktree add --detach -q "$WT" "$SHA" || exit 2
ln -s "$REPO/node_modules" "$WT/node_modules"
if [ -n "$WORLD_ON" ]; then sed -i 's/"worldTableOn": false/"worldTableOn": true/' "$WT/assets/resources/data/world-city-start-owner.v1.json"; OUT=$OUT-world; fi
 cp "$U/run.ts" "$WT/tests/zzU66Run.ts"; rm -rf "$OUT"; mkdir -p "$OUT"
step() { # mode in out
  (cd "$WT" && timeout 300 node -r "$S/harness/tscache.js" -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js -e "require('./tests/zzU66Run.ts').run(process.argv[1],process.argv[2],process.argv[3]).then(()=>process.exit(0)).catch(e=>{process.stdout.write('CRASH '+String(e.stack).slice(0,1500)+'\n');process.exit(1)})" "$1" "$2" "$3") || { echo "執行失敗: $1 $2"; exit 2; }
}
echo "SHA $SHA"
for n in start mid late cer; do
  echo "[$n]"
  step load "$U/saves/$n.json" "$OUT/$n-load.json"
  step save "$U/saves/$n.json" "$OUT/$n-save.json"
  step save "$OUT/$n-save.json" "$OUT/$n-reload.json"
  step season "$OUT/$n-reload.json" "$OUT/$n-season.json"
  step play "$OUT/$n-season.json" "$OUT/$n-play.json"
  step save "$OUT/$n-play.json" "$OUT/$n-reload2.json"
done
CER=0
if [ -z "$NO_CEREMONY" ]; then
  P=$S/out/cer/fix.patch
  if git -C "$WT" apply --check -R "$P" 2>/dev/null; then echo "fix.patch 已在此 SHA"
  elif git -C "$WT" apply --exclude='tests/*' "$P"; then echo "fix.patch 已套用（臨時樹）"
  else echo "執行失敗: fix.patch 套不上（對照用請設 NO_CEREMONY=1）"; exit 2; fi
  echo "[cer 補做]"; step cer "$U/saves/cer.json" "$OUT/cer-cer.json"; step cerAgain "$OUT/cer-cer.json" "$OUT/cer-again.json"; CER=1
fi
python3 -I "$U/check.py" "$OUT" $CER "$WT" | tee "$OUT/result.txt"; rc=${PIPESTATUS[0]}
[ $rc -le 1 ] || rc=2; exit $rc
