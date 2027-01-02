B=/tmp/claude-0/s/823060252966/scratchpad/3k/ts; X="git -C $(realpath $B/../repo)"; W=$B/wt/ccm487
$X worktree add -q --detach $W refs/keep/m487; $X archive refs/keep/m487 @cocos/creator-types | tar x -C $W
cp -al $(realpath $B/../repo)/node_modules $W/node_modules
sed 's/"noEmit": true,/"noEmit": true, "resolveJsonModule": true, "moduleResolution": "node",/' $W/tsconfig.cc-check.json | sed '0,/"moduleResolution": "node",/s///' > $W/tsconfig.cc2.json
(cd $W; timeout 550 node --max-old-space-size=5500 node_modules/typescript/bin/tsc --noEmit -p tsconfig.cc2.json > $B/_cc_m487; echo done > $B/_cc_m487.done)
