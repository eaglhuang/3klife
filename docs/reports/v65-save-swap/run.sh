#!/bin/bash
# run.sh <SHA|工作樹路徑>　結束碼 0 過／1 違規／2 執行失敗。只讀 saves/，不重產
U=$(cd "$(dirname "$0")" && pwd); . "$U/node.sh"; REPO=${REPO:-$S/3klife}
[ -n "$1" ] || { echo "用法: run.sh <SHA|工作樹路徑>"; exit 2; }
T=$(mktemp -d "$S/swap-tmp.XXXXXX") || exit 2
if [ -d "$1" ]; then WT=$(cd "$1" && pwd); NAME=$(git -C "$WT" rev-parse --short=10 HEAD) || exit 2; LINK=; [ -e "$WT/node_modules" ] || { ln -s "$REPO/node_modules" "$WT/node_modules"; LINK=1; }
  trap 'rm -rf "$T" "$WT/tests/zzSwap.ts"; [ -z "$LINK" ] || rm -f "$WT/node_modules"' EXIT
else
  SHA=$(git -C "$REPO" rev-parse --verify -q "$1^{commit}") || { echo "找不到 $1"; exit 2; }; NAME=${SHA:0:10}; WT=$T/wt
  trap 'git -C "$REPO" worktree remove --force "$T/wt" 2>/dev/null; rm -rf "$T"' EXIT
  git -C "$REPO" worktree add --detach -q "$WT" "$SHA" || exit 2; ln -s "$REPO/node_modules" "$WT/node_modules"
fi
cp "$U/swap.ts" "$WT/tests/zzSwap.ts" || exit 2
OUT=$U/o/$NAME; rm -rf "$OUT"; mkdir -p "$OUT"
echo "目標 $NAME"
for n in ${SAVES_LIST:-y01 y01-defense y05 y10 y30}; do
  f=$U/saves/$n.json; [ -f "$f" ] || { echo "缺存檔 $n（執行失敗）"; exit 2; }
  NODE_TS "$WT" load "$f" "$T/$n-load.json" || exit 2
  NODE_TS "$WT" reload "$T/$n-load.json" "$T/$n-reload.json" || exit 2
done
python3 -I "$U/check.py" "$U/saves" "$T" > "$OUT/result.txt"; rc=$?; cat "$OUT/result.txt"
[ $rc -le 1 ] || rc=2; exit $rc
