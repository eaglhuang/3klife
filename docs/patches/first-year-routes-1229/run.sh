#!/bin/sh
# 用法：在任一版的 3klife 根目錄、套上 driver.patch 後執行  sh run.sh <輸出資料夾>
# 每個工作：路線 種子 季數 守城全輸 夜襲全輸 先不理 組名
OUT=${1:-/tmp/fy-routes}; mkdir -p "$OUT"
jobs() {
  for i in $(seq 0 19); do for r in school keep none; do echo "$r $i 5 0 0 0 base"; done; done
  for i in $(seq 0 39); do echo "keep $i 9 0 0 0 fight"; done
  for i in $(seq 0 19); do echo "keep $i 9 1 0 0 lose"; echo "keep $i 9 0 0 1 later"; done
  for i in $(seq 0 11); do echo "keep $i 4 0 1 0 raid"; done
}
jobs | OUT="$OUT" xargs -P "$(nproc)" -n 7 sh -c 'TS_NODE_PROJECT=tsconfig.test.json TEN_FY=1 TEN_YEARS=3 TEN_ROUTE=$0 TEN_SEED=$1 TEN_SEASONS=$2 TEN_LOSE_DEF=$3 TEN_LOSE_RAID=$4 TEN_LATER=$5 TEN_OUT="$OUT/$6-$0-$1.json" timeout 900 node -r ts-node/register/transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js tests/TenYearPlayDriver.ts >/dev/null 2>&1 || echo FAIL $6 $0 $1'
