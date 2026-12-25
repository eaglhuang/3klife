#!/bin/sh
# 戰場效果量測（cloud-B-intel-battle-effect-1226.md）。倉庫根目錄執行：
#   sh docs/reports/cloud-B-intel-sim-scripts/run.sh <effect-jia-yi|effect-jia2|effect-jia2-ambush> <old|new> <輸出目錄> <標籤>
#   python3 docs/reports/cloud-B-intel-sim-scripts/tab.py <輸出目錄>/<標籤>
# effect-jia-yi 用 old（甲、乙）；其餘用 new。甲2 表：伏擊取 effect-jia2-ambush 的 ambush1，其他五計取 effect-jia2。
D=docs/reports/cloud-B-intel-sim-scripts
R="node_modules/.bin/ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json $D/$1.ts"
mkdir -p "$3"
SET=$2 N=${N:-2000} ENC=0 EPOW=1.8 EGEN=2 $R > "$3/$4-0.txt" 2>&1 &
SET=$2 N=${N:-2000} ENC=6 EPOW=1.8 EGEN=2 $R > "$3/$4-6.txt" 2>&1 &
SET=$2 N=${N:-2000} ENC=8 EPOW=2 EGEN=2.5 $R > "$3/$4-8.txt" 2>&1 &
wait
