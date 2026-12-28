#!/usr/bin/env bash
# 雲端分段跑：每種打法 2000 局（4 段 × 500），最後合併成 merged.json。
# 需求：已 npm ci 的專案工作樹（含 node_modules、tests/register-*.js、tsconfig.test.json），Node 18+。
# 用法：bash cloud-run.sh <工作樹根絕對路徑> <輸出資料夾絕對路徑> [覆蓋json絕對路徑；省略＝現制]
# 例（現制 前）：bash cloud-run.sh /path/to/worktree /path/to/out/before
# 例（建議 後）：bash cloud-run.sh /path/to/worktree /path/to/out/after /path/to/期末難度/候選/final-bonus--140.json
# 注意：本腳本只在工作樹內讀取，不寫回 academy-rivals.json；覆蓋只在記憶體生效。
set -euo pipefail

WT="${1:?缺工作樹根路徑}"
OUT="${2:?缺輸出資料夾}"
OV="${3:-}"
HERE="$(cd "$(dirname "$0")" && pwd)"
SIM="$HERE/final-difficulty-sim.ts"
SEG_RUNS=500
SEGS=(0 500 1000 1500)
STYLES=(serious normal normal-apt random)

mkdir -p "$OUT"
cd "$WT"

for STYLE in "${STYLES[@]}"; do
  for START in "${SEGS[@]}"; do
    ARGS=(--runs="$SEG_RUNS" --start="$START" --seed=final1228 --styles="$STYLE" --out="$OUT/$STYLE-$START.json")
    if [ -n "$OV" ]; then ARGS+=(--override="$OV"); fi
    npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js \
      --project tsconfig.test.json "$SIM" "${ARGS[@]}" > /dev/null 2> "$OUT/$STYLE-$START.stderr.txt"
    echo "done $STYLE start=$START"
  done
done

node "$HERE/merge.js" "$OUT"/*-[0-9]*.json > "$OUT/merged.json"
echo "merged -> $OUT/merged.json"
