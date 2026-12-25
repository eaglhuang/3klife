import json,sys
D=json.load(open(sys.argv[1]))
import math
M={'幾何平均':lambda s:math.prod(s)**0.2,'總和+最低一維x1':lambda s:sum(s)+min(s),'總和+最低一維x2':lambda s:sum(s)+2*min(s),'總和+最低一維x3':lambda s:sum(s)+3*min(s),'總和+最低三維x1.5':lambda s:sum(s)+1.5*sum(sorted(s)[:3]),'最低一維':lambda s:min(s),'最低三維':lambda s:sum(sorted(s)[:3]),'五維總和':lambda s:sum(s),'最高三維':lambda s:sum(sorted(s)[-3:]),'主修加權(智政×2)':lambda s:sum(s)+s[2]+s[3],'只比主修兩維':lambda s:s[2]+s[3]}
for e in ('midterm','final'):
    print('==',e,len(D['亂練']))
    for n,f in M.items():
        V={p:[f(r[e]) for r in D[p]] for p in D}
        th=sorted(V['平均練'])[len(V['平均練'])//2]
        th2=sorted(V['收益最高'])[len(V['收益最高'])//2]
        rate=lambda v,t:100*sum(x>t for x in v)/len(v)
        hh=lambda a,b:100*sum((x>y)+0.5*(x==y) for x,y in zip(V[a],V[b]))/len(V[a])
        print(n,'平均',{p:round(sum(v)/len(v)) for p,v in V.items()},'對亂練同學員勝 平均練%.1f 收益%.1f'%(hh('平均練','亂練'),hh('收益最高','亂練')),
          '| 敵=平均練中位:',{p:round(rate(v,th)) for p,v in V.items()},'| 敵=收益中位:',{p:round(rate(v,th2)) for p,v in V.items()})
