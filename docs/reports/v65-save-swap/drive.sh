#!/bin/bash
# 由 gen.sh 呼叫：在目前目錄（v64 工作樹）跑十年 driver 到 30 年
TEN_YEARS=30 TEN_LOG=0 SAVE_DIR=$1 TEN_OUT=$1/gen.json exec timeout 900 node -r "$2/harness/tscache.js" -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js -e "const fs=require('fs');require('./tests/zzDrv.ts').playTenYears().then(r=>{fs.writeFileSync(process.env.TEN_OUT,JSON.stringify(r));process.stdout.write('REACHED '+JSON.stringify(r.reached)+' stuck='+r.stuck+' born='+r.bornCount+'\n');process.exit(0)}).catch(e=>{process.stdout.write(e.stack.slice(0,2000));process.exit(1)})"
