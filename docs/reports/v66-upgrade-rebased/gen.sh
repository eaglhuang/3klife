#!/bin/bash
# 重做 saves/v65-*.json（全部用 fe7aeec738 程式）。一次一個 node
U=$(cd "$(dirname "$0")" && pwd); S=$(cd "$U/../.." && pwd); REPO=$S/3klife; WT=$S/wt-u66b-65
git -C "$REPO" worktree add --detach -q "$WT" fe7aeec738 || exit 2
trap 'git -C "$REPO" worktree remove --force "$WT"' EXIT
ln -s "$REPO/node_modules" "$WT/node_modules"
python3 -I - "$WT/tests" <<'PY'
import sys;d=sys.argv[1];s=open(d+'/TenYearPlayDriver.ts').read()
a='session.configureFamily(familyConfig);';assert a in s;s=s.replace(a,a+'\n    await (global as any).__init?.(services, session);',1)
a='    let guard = 0;\n';assert a in s;s=s.replace(a,a+'    await (global as any).__dump?.(session);\n',1)
a='            clearTimeout(timer);\n';assert a in s;s=s.replace(a,a+'            await (global as any).__dump?.(session);\n',1)
open(d+'/zzDrv.ts','w').write(s)
PY
cp "$U/gen65.ts" "$WT/tests/zzGen65.ts"; cp "$U/run.ts" "$WT/tests/zzU66Run.ts"
N() { (cd "$WT" && timeout 600 node -r "$S/harness/tscache.js" -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js -e "$@"); }
grep worldTableOn "$WT/assets/resources/data/world-city-start-owner.v1.json"
GEN_OUT=$U/saves TEN_FY=1 TEN_YEARS=4 N "require('./tests/zzGen65.ts')" || exit 2
GEN_OUT=$U/saves NOPAY=1 TEN_FY=1 TEN_YEARS=1 N "require('./tests/zzGen65.ts')" || exit 2
M() { N "require('./tests/zzU66Run.ts').run(process.argv[1],process.argv[2],process.argv[3]).then(()=>process.exit(0)).catch(e=>{process.stdout.write(String(e.stack));process.exit(1)})" "$@" || exit 2; }
M mklate "$U/saves/v65-late.json" "$U/saves/v65-late.json"
M mkopen "$U/saves/v65-cer.json" "$U/saves/v65-ceropen.json"
M mkwatched "$U/saves/v65-cer.json" "$U/saves/v65-cerseen.json"
M mklater "$U/saves/v65-cer.json" "$U/saves/v65-cerlater.json"
M mklater "$U/saves/v64-cer.json" "$U/saves/v64-cerlater.json"
