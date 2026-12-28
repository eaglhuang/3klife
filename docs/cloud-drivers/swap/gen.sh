#!/bin/bash
# 重做 saves/*.json（全部用 v64 ae06a01459）。約 8 分鐘。run.sh 不會呼叫本檔。SKIP_DRIVE=1 沿用既有 raw/
U=$(cd "$(dirname "$0")" && pwd); . "$U/node.sh"; REPO=${REPO:-$S/3klife}; WT=$S/wt-swap-v64gen
git -C "$REPO" worktree add --detach -q "$WT" ae06a01459 || exit 2
trap 'git -C "$REPO" worktree remove --force "$WT"' EXIT
ln -s "$REPO/node_modules" "$WT/node_modules"; mkdir -p "$U/raw" "$U/saves"
if [ -z "$SKIP_DRIVE" ]; then
  sed 's/\[2, 3, 5, 10\]\.includes(Y)/[2, 3, 5, 10, 30].includes(Y)/' "$S/out/v64/OldSaveGen.ts" > "$WT/tests/zzDrv.ts"
  (cd "$WT" && "$U/drive.sh" "$U/raw" "$S") || exit 2
fi
cp "$U/swap.ts" "$WT/tests/zzSwap.ts"
for p in y1-autumn:y01 y5:y05 y10:y10 y30:y30 defense:y01-defense; do
  NODE_TS "$WT" enrich "$U/raw/${p%:*}.json" "$U/saves/${p#*:}.json" || exit 2
done
