import json,sys
D=json.load(open(sys.argv[1]))
base=[40,45,70,60,55];per=[1,1.2,2.6,2,1.6]
for k in (0,2,3):
    f=lambda s:sum(s)+k*min(s)
    V={e:{p:sorted(f(r[e]) for r in D[p]) for p in D} for e in ('midterm','final')}
    for q in (0.40,0.35,0.30):
        Tm=V['midterm']['收益最高'][int(.5*5000)];Tf=V['final']['收益最高'][int(q*5000)]
        A=sum(base)+k*min(base);B=sum(per)+k*per[0]
        # A*bm+B*pm*18=Tm ; A*bm+B*pm*36+8=Tf
        pm=(Tf-8-Tm)/(B*18);bm=(Tm-B*pm*18)/A
        rv=lambda t:[min(600,round(b*bm+p*pm*t)) for b,p in zip(base,per)]
        rm=f(rv(18));rf=f(rv(36))+8
        w=lambda e,t:{p:round(100*sum(x>t+3 for x in V[e][p])/len(V[e][p]),1) for p in D}
        print(f'k={k} q={q} bm={bm:.2f} pm={pm:.2f} 勁敵{rm}/{rf} maxstat{max(rv(36))} 期中',w('midterm',rm),'期末',w('final',rf))
        # 平均練輸多少
        lose=sorted(rf-x for x in V['final']['平均練'] if x<rf-3)
        if lose: print('   平均練期末輸的人 差距中位',lose[len(lose)//2],'差≤50佔',round(100*sum(x<=50 for x in lose)/len(lose)))
