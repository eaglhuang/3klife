import json,math,sys
N=['騎','步','盾','弓','槍']
def load(f): return json.load(open(f))['games']
def score(g,j):
    if g['c']!='time-up': return g['w']
    return 1 if j and g['snap']['eLost']-g['snap']['pLost']>1e-9 else 0
on=load(sys.argv[1]); off=load(sys.argv[2])
print('triggers on',sum(sum(g['stops']) for g in on),'off',sum(sum(g['stops']) for g in off),'viol',sum(g['v'] for g in on+off),len(on),len(off))
def ci(v):
    n=len(v);p=sum(v)/n;return p*100,196*math.sqrt(p*(1-p)/n)
for name,G in [('有攔截',on),('沒有攔截',off)]:
    for j in (False,True):
        row=[]
        for a in [0,1,4,2,3]:
            L=[g for g in G if g['a']==a]; p,e=ci([score(g,j) for g in L]); row.append(f"{N[a]} {p:.1f}±{e:.1f}")
        p,e=ci([score(g,j) for g in G]); print(name,'看戰果' if j else '算輸',' | '.join(row),'| 全部 %.1f'%p,'n/格',len(L))
for name,G in [('有',on),('無',off)]:
    print(name,'時間到各兵種',[round(100*sum(g['c']=='time-up' for g in G if g['a']==a)/5000,1) for a in [0,1,4,2,3]])
    for j in (False,True):
        print(name,j,'騎對各敵',[round(100*sum(score(g,j) for g in G if g['a']==0 and g['b']==b)/1000,1) for b in [0,1,4,2,3]])
        print(name,j,'各兵打敵騎',[round(100*sum(score(g,j) for g in G if g['a']==a and g['b']==0)/1000,1) for a in [0,1,4,2,3]])
