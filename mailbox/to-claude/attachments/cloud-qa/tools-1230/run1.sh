#!/bin/bash
# usage: run1.sh <testname> ; runs in z214 using _one.ts copy
cd /tmp/claude-0/s/823060252966/scratchpad/3k/ts/wt/z214
OUT=/tmp/claude-0/s/823060252966/scratchpad/3k/ts/out
mkdir -p $OUT
n="$1"
timeout 90 node node_modules/ts-node/dist/bin.js --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json _one.ts "$n" > "$OUT/$(echo $n | tr / _).log" 2>&1
echo "$n rc=$?"
