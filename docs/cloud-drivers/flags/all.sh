#!/bin/bash
# 一鍵重跑：建工作樹 → 套三個 patch → 開關改讀 env → 產生 driver → 跑 → 彙總 → 移除工作樹
S=/tmp/claude-0/s/290967889439/scratchpad; F=$S/out/flags; W=$S/wt-flags
cd $S/3klife; git worktree add -f $W fe7aeec738 >/dev/null 2>&1 || exit 1
cd $W; for p in $S/out/r9.patch $S/out/pair/all.patch $S/out/pay/market-tea-r9.patch; do git apply --whitespace=nowarn $p || exit 1; done
ln -s $S/node_modules node_modules; python3 $F/toggle.py $W; python3 $F/mkdrv.py $S/out/v64/OldSaveGen.ts tests/zzFlagDrv.ts
rm -rf $F/runs; export TMO=520
NODEL=granary,market,promo,sworn,tea,intel,worldreport,namepick,figure,ultfreeze,meetlines,childaudit,childlook,year2,fumerge,pity
for y in 1 10; do for s in 101 202 303; do $F/run.sh $W none none $s $y & $F/run.sh $W all all $s $y & done; wait; done
for s in 101 202 303; do $F/run.sh $W only-granary granary $s & $F/run.sh $W only-delegate delegate $s & done; wait
for s in 101 202 303; do $F/run.sh $W nodel $NODEL $s 10 & done; wait
for s in 101 202 303; do CHILD=1 $F/run.sh $W cnone none $s 10 & CHILD=1 $F/run.sh $W call all $s 10 & done; wait
python3 $F/sum.py > $F/summary.txt
cd $S/3klife; git worktree remove --force $W
