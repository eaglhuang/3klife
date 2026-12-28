import json
R=[json.loads(l) for l in open('/tmp/claude-0/s/290967889439/scratchpad/out/n2/o/cuts.jsonl')]
bad=[r for r in R if r.get('crash') or r.get('stuck')]
m=[(r['id'],d[:80]) for r in R for d in r.get('diff',[]) if 'silver:' in d.lower() or d.startswith(('friendships','familyState.silver','gachaWallet'))]
inv=sorted({x for r in R for x in r.get('inv') or []})
print('cuts',len(R),'crash/stuck',len(bad),'money/friend',len(m),sorted({i for i,_ in m}),m[:4],'inv',inv)
