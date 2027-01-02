#!/bin/bash
# prints new mail, finished results not yet reported, and branch tips not yet queued
T=/tmp/claude-0/s/823060252966/scratchpad/3k/ts; cd $T/../repo; export GIT_TERMINAL_PROMPT=0
last=$(cat $T/mail.last 2>/dev/null || echo edff6d43f)
timeout 60 git fetch -q --filter=blob:none origin +mailbox:refs/remotes/origin/mailbox 2>&1 | grep -v gc | tail -2
new=$(git rev-parse origin/mailbox)
git -c core.quotepath=false diff --name-only --diff-filter=AM $last origin/mailbox -- mailbox/to-cloud | while read -r f; do echo "######## NEW MAIL $f"; case "$f" in *.md|*.txt) git show "origin/mailbox:$f";; *) echo "(附件)";; esac; done
echo $new > $T/mail.last
touch $T/reported; for f in $T/logs/*.done; do n=$(basename $f .done); grep -qx "$n" $T/reported || { echo "== RESULT $n"; cat $f; }; done
echo "== tips"; { git ls-remote --heads origin 'test/stack-*' | sort -k2 | tail -1; git ls-remote --heads origin feat/ougi-text-full-1225 feat/life-next-1224 feat/d-fix-1225 feat/world-event-show-1225 fix/outing-events36-wording-1225 claude/epic-kowalevski-31add8; } | while read s r; do grep -rqs $s $T/q* $T/queued || echo "UNTESTED $s ${r#refs/heads/}"; done
echo "== cloud"; git ls-remote --heads origin 'cloud/*' | cut -c1-10,41-
echo "== running"; ps -eo etime,args | grep '^ *[0-9:]* bash run1.sh' | awk '{print $1,$NF}'
echo "== health"; df -h /tmp | awk 'NR==2{print "disk used",$3,"free",$4,$5}'; free -g | awk 'NR==2{print "mem free",$7"G"}'; uptime | sed 's/.*load/load/'
du -sh $T/../* 2>/dev/null | sort -rh | head -5 | sed "s#$T/../##"
ps -eo pid,etime,pcpu,rss,args --sort=-pcpu | awk 'NR>1&&$3>5{printf "%s %s cpu%s %dMB %s\n",$1,$2,$3,$4/1024,substr($0,index($0,$5),70)}' | head -8
# leftover checkouts with no run using them
for w in $T/wt/*/; do n=$(basename $w); ps -eo args | grep -q "^bash run1.sh .* $n$" || echo "LEFTOVER $n"; done
pgrep -f '^bash .*daemon.sh' >/dev/null && echo "daemon alive" || echo "DAEMON DEAD (queue $(wc -l < $T/queue))"
