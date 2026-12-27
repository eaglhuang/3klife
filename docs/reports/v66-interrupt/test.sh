#!/bin/bash
# test.sh <工作樹> <測試檔名(不含 .test.ts)>…：只跑指定套件
S=$(cd "$(dirname "$0")/../.." && pwd); cd "$1" || exit 2; shift
TS_NODE_PROJECT=$PWD/tsconfig.test.json timeout 250 node -r "$S/harness/tscache.js" -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js -e "
const {TestRunner}=require('./tests/TestRunner');(async()=>{const r=new TestRunner();for(const n of process.argv.slice(1)){const m=require('./tests/'+n+'.test.ts');for(const k in m)if(/^create.*Suite$/.test(k))r.register(m[k]());}const x=await (r.runAll?r.runAll():r.run());process.stdout.write(JSON.stringify(x,(k,v)=>k==='results'?v.filter(t=>!t.passed):v).slice(0,900)+'\n');process.exit(0)})()" "$@" 2>&1 | tail -25
