#!/bin/bash
S=/tmp/claude-0/s/290967889439/scratchpad; W=$S/wt-fy2; O=$S/out/n2/o; mkdir -p $O; cd $W || exit 2
rc=3; while [ $rc = 3 ]; do
  CUTS=100000 SPLITS=30 YEARS=1 RR_LIB=$S/out/rerun/lib OUT=$O TS_NODE_PROJECT=$W/tsconfig.test.json timeout 900 node --max-old-space-size=9000 -r $S/harness/tscache.js -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js $S/out/n2/int.js
  rc=$?
done
