import json,subprocess
R='/tmp/claude-0/s/823060252966/scratchpad/3k/repo'
g=lambda *a:subprocess.run(['git','-C',R,*a],capture_output=True,text=True,check=True).stdout
T="\n\nCo-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>\nClaude-Session: https://claude.ai/code/session_01BQsUKXKbVH5vLGDPUTFuwc"
N={'F2 apply siege-oldsave-r45 patch':'test(siege): an old save with a siege gets one season to answer','F2 apply siege-lost-replay-r45 patch':'feat(siege): tell the player about a lost city after reopening the game','F2 apply siege-lost-ally-r45 patch':'fix(ally): promised allies are cancelled when a city is lost','F2 apply population-first-defense-r45 patch':'fix(defense): the first defense never costs population','F2 apply vacate-dead-retired-r45 patch':'fix(office): the dead and the departed leave their posts','B2 apply return-heir-r45 patch':'fix(captive): stale release records no longer revive or enroll captives','B2 apply prison-release-i18n-r45 patch':'fix(captive): release lines go through translation keys'}
s=[];p=g('rev-parse','refs/keep/r67').strip()
for l in g('log','--reverse','--first-parent','--format=%H\t%s','refs/keep/r67..refs/keep/r68').splitlines():
    h,m=l.split('\t',1); m=N.get(m,m)
    ns=g('-c','core.quotepath=off','diff','--no-renames','--name-status',p,h).splitlines()
    if not ns: p=h; continue
    s.append({'from':p,'to':h,'msg':m+T}); print(len(ns),sum(x[0]=='D' for x in ns),m[:80]); p=h
json.dump(s,open('steps68.json','w')); print(len(s))
