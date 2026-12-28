#!/bin/bash
# 用法：run.sh <工作樹> <標籤> <FL清單|none|all> <seed> [年數]
S=/tmp/claude-0/s/290967889439/scratchpad; O=$S/out/flags/runs; W=$1; cd $W
ALL=granary,market,promo,sworn,tea,intel,worldreport,namepick,figure,ultfreeze,delegate,meetlines,childaudit,childlook,year2,fumerge,pity
FL=$3; [ $FL = all ] && FL=$ALL; [ $FL = none ] && FL=
N=$2-s$4-y${5:-1}; mkdir -p $O/$N
FL=$FL TEN_FY=1 TEN_SEED=$4 TEN_YEARS=${5:-1} SAVE_DIR=$O/$N TEN_OUT=$O/$N/out.json timeout ${TMO:-600} node --max-old-space-size=3500 -r $S/harness/tscache.js -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js -e "const fs=require('fs');require('./tests/zzFlagDrv.ts').playTenYears().then(r=>{fs.writeFileSync(process.env.TEN_OUT,JSON.stringify(r));process.stdout.write('DONE stuck='+r.stuck+' used='+JSON.stringify(r.used)+' bad='+r.bad.length+' err='+r.errors.length+'\n');process.exit(0)}).catch(e=>{process.stdout.write('CRASH '+String(e.stack).slice(0,2000));process.exit(1)})" > $O/$N/log 2>&1
echo "$N rc=$? $(tail -c 700 $O/$N/log | grep -E 'DONE|CRASH|Error' )"
