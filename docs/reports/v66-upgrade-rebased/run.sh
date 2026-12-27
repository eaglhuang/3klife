#!/bin/bash
# run.sh <SHA>　兩條升級（v64→v66、v65→v66）。結束碼 0 過／1 違規／2 執行失敗。SHA 須含無旗標版典禮（不套 patch）
U=$(cd "$(dirname "$0")" && pwd); S=$(cd "$U/../.." && pwd); REPO=${REPO:-$S/3klife}
SHA=$(git -C "$REPO" rev-parse --verify -q "$1^{commit}") || { echo "用法: run.sh <SHA>"; exit 2; }
git -C "$REPO" show "$SHA:assets/scripts/ui/scenes/lobby/LobbySeasonPanels.ts" | grep -q 'function settleBooksAndReward' || { echo "此 SHA 未含典禮修法"; exit 2; }
T=$(mktemp -d "$S/u66b-tmp.XXXXXX") || exit 2; WT=$T/wt; OUT=$U/o/${SHA:0:10}
trap 'git -C "$REPO" worktree remove --force "$WT" 2>/dev/null; rm -rf "$T"' EXIT
git -C "$REPO" worktree add --detach -q "$WT" "$SHA" || exit 2
ln -s "$REPO/node_modules" "$WT/node_modules"; cp "$U/run.ts" "$WT/tests/zzU66Run.ts"; rm -rf "$OUT"; mkdir -p "$OUT"
step() {
  (cd "$WT" && timeout 300 node -r "$S/harness/tscache.js" -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js -e "require('./tests/zzU66Run.ts').run(process.argv[1],process.argv[2],process.argv[3]).then(()=>process.exit(0)).catch(e=>{process.stdout.write('CRASH '+String(e.stack).slice(0,1500)+'\n');process.exit(1)})" "$1" "$2" "$3") >> "$OUT/steps.log" || { echo "執行失敗: $1 $2"; tail -20 "$OUT/steps.log"; exit 2; }
}
echo "SHA $SHA"
for f in "$U"/saves/*.json; do
  n=$(basename "$f" .json); echo "[$n]"; o=$OUT/$n
  step load "$f" "$o-load.json"; step save "$f" "$o-save.json"; step save "$o-save.json" "$o-reload.json"
  step lobby "$o-reload.json" "$o-lobby.json"; step lobby "$o-lobby.json" "$o-lobby2.json"; step lobby "$o-lobby2.json" "$o-lobby3.json"
  step season "$o-lobby3.json" "$o-season.json"; step play "$o-season.json" "$o-play.json"; step save "$o-play.json" "$o-reload2.json"
done
python3 -I "$U/check.py" "$OUT" "$WT" > "$OUT/result.txt"; rc=$?; cat "$OUT/result.txt"
[ $rc -le 1 ] || rc=2; exit $rc
