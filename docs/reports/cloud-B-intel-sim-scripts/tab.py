import json,re,sys
tag=sys.argv[1]; res={}; hit={}
for i in (0,6,8):
    for l in open(f'{tag}-{i}.txt'):
        m=re.match(r'(\S+) (\{.*?\}) contact (\S+)',l)
        if m: d=json.loads(m[2]); res.setdefault(m[1],{})[i]=100*d.get('player-win',0)/sum(d.values()); hit.setdefault(m[1],{})[i]=m[3]
b=res['base']; print('base',b)
for k,v in res.items():
    if k!='base' and len(v)==3: print(k,' / '.join(f'{v[i]-b[i]:+.1f}' for i in (0,6,8)),'| 平均',f'{sum(v[i]-b[i] for i in (0,6,8))/3:+.1f}', '| 接戰', hit[k][0])
