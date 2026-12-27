#!/bin/bash
# run.sh <SHA>　隨機中斷測試。CUTS=200 SPLITS=60 SEED=20261227 YEARS=10；ONLY=W123,S45.1 只重跑指定點
U=$(cd "$(dirname "$0")" && pwd); S=$(cd "$U/../.." && pwd); R=$S/3klife
SHA=$(git -C "$R" rev-parse --verify -q "$1^{commit}") || { echo "用法: run.sh <SHA>"; exit 2; }
O=${OUT:-$U/o/${SHA:0:10}${ONLY:+-only}${PATCH:+-patched}}; rm -rf "$O/cuts.jsonl" "$O/ctl" "$O/ref.data"; W=$S/wt-int-$$; mkdir -p "$O"
git -C "$R" worktree add -q --detach "$W" "$SHA" || exit 2; trap 'git -C "$R" worktree remove --force "$W"' EXIT
ln -s "$S/node_modules" "$W/node_modules"
[ -z "$PATCH" ] || git -C "$W" apply "$PATCH" || exit 2
python3 -I "$U/mkdrv.py" "$S/out/rerun/lib/TenYearPlayDriver.ts" "$W/tests/zzIntDrv.ts" || exit 2
cp "$S/out/rerun/lib/TenYearPlayExplore.ts" "$S/out/rerun/lib/hook.js" "$W/tests/"
cd "$W" || exit 2
[ -n "$LIMIT_S" ] && export DEADLINE=$(( $(date +%s) + LIMIT_S ))
rc=3; while [ $rc = 3 ]; do
  RR_LIB=$S/out/rerun/lib OUT=$O TS_NODE_PROJECT=$W/tsconfig.test.json node --max-old-space-size=9000 -r "$S/harness/tscache.js" -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js "$U/int.js"
  rc=$?
done
python3 -I "$U/sum.py" "$O"; exit $rc
