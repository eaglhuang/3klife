#!/bin/bash
# ord.sh <標籤> <檔...>：依序在同一行程跑，印失敗
S=/tmp/claude-0/s/290967889439/scratchpad; L=$1; shift; cd ${REPO:-$S/3klife}; printf '%s\n' "$@" > $S/out/o.$L; rm -f $S/out/o.$L.json
node -r $S/harness/tscache.js -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js $S/harness/shuffle-run.ts --order=$S/out/o.$L --out=$S/out/o.$L.json 2>/dev/null | grep -aE '^seed|^  X|LOADERR' | cut -c1-220
