#!/bin/bash
# 重做 saves/cer.json：用 v64 真流程（ae06a01459）。start/mid/late 沿用 ../v65a/saves（同為 v64 產出）
U=$(cd "$(dirname "$0")" && pwd); S=$(cd "$U/../.." && pwd); WT=$S/wt-u64
git -C "$S/3klife" worktree add --detach -q "$WT" ae06a01459 || exit 2
ln -s "$S/3klife/node_modules" "$WT/node_modules"; cp "$U/run.ts" "$WT/tests/zzU66Run.ts"
(cd "$WT" && timeout 300 node -r "$S/harness/tscache.js" -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js -e "require('./tests/zzU66Run.ts').run('mkcer',process.argv[1],process.argv[2]).then(()=>process.exit(0)).catch(e=>{console.error(e.stack);process.stdout.write(String(e.stack));process.exit(1)})" "$S/out/v64/saves/y1-autumn.json" "$U/saves/cer.json"); rc=$?
git -C "$S/3klife" worktree remove --force "$WT"; exit $rc
