# usage: gate.sh <worktree> <outref>
[ -z "$(git -C $1 ls-files -u)" ] || { echo "GATE: UNMERGED"; exit 1; }
T=$PWD; (cd $1; node tools_node/check-ui-selfdraw.js | tail -1; node tools_node/check-life-i18n.js 2>&1 | tail -1 | cut -c1-200; NODE_PATH=$(realpath $T/../repo/node_modules) node tools_node/rule-ver-fingerprint.js | tail -1); python3 -I impcheck.py $1 | tail -1; git -C $1 update-ref refs/t/$2 HEAD; git -C ../repo worktree remove --force $1; bash addart.sh $2
