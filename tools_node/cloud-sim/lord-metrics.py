import json,sys,statistics as st,collections
def pct(x): return f'{100*x:.0f}%'
P=json.load(open('assets/resources/data/world-stage/lord-personality.json'))['nations']
for f in sys.argv[1:]:
    D=json.load(open(f)); R=D['runs']; ids=D['ids']; S=len(R[0]['wars']); n=len(R)
    new=[len(w) for r in R for w in r['wars']]; act=[a for r in R for a in r['active']]
    print(f"== {D['brain']}  局 {n}×{S} 季  負值 {D['negatives']}  每季全部決策+執行 {D['ms']/(n*S):.2f} 毫秒")
    print('每季新戰事平均 %.2f；沒有新戰事的季節 %s；同時 ≤3 場的季節 %s（最多 %d）'%(st.mean(new),pct(sum(x==0 for x in new)/len(new)),pct(sum(a<=3 for a in act)/len(act)),max(act)))
    oc=collections.Counter()
    for r in R: oc.update(r['outcomes'])
    t=sum(oc.values()); print('命令結果', {k:pct(v/t) for k,v in oc.items()})
    ev=collections.Counter()
    for r in R: ev.update(r['events'])
    print('每局事件', {k:round(v/n,1) for k,v in ev.most_common()})
    for y in (3,10):
        q=min(S,y*4)-1
        sh=[r['share'][q] for r in R]; print(f'第{y}年最大勢力佔城 平均 {pct(st.mean(sh))} 最高 {pct(max(sh))}；<50% 的局 {sum(s<.5 for s in sh)}/{n}')
    top=collections.Counter(ids[max(range(len(ids)),key=lambda i:r['cities'][-1][i])] for r in R); print('十年後第一名', dict(top.most_common()))
    fa=[r['fallen'][-1] for r in R]; print('十年滅亡家數 平均 %.1f（%d～%d）'%(st.mean(fa),min(fa),max(fa)))
    for k in ('troops','gold','food'): print(' 存活諸侯平均',k,'第1/3/5/10年',[round(st.mean(r[k][min(S,y*4)-1] for r in R)) for y in (1,3,5,10)])
    wars={i:st.mean(sum(i in w for w in r['wars']) for r in R) for i in ids}
    cit={i:st.mean(r['cities'][-1][k] for r in R) for k,i in enumerate(ids)}
    share=collections.defaultdict(dict)
    for i in ids:
        c=collections.Counter()
        for r in R: c.update(r['kinds'][i])
        t=sum(c.values()) or 1
        for k,v in c.items(): share[i][k]=v/t
    print('諸侯 好戰 謹慎 | 出兵次數/十年 期末城數 | 前三命令')
    for i in sorted(ids,key=lambda i:-wars[i]):
        p=P[i]['personality']; top3=sorted(share[i].items(),key=lambda kv:-kv[1])[:3]
        print(f" {i:11s} {p['aggression']:3d} {p['caution']:3d} | {wars[i]:5.1f} {cit[i]:5.1f} | "+' '.join(f'{k} {pct(v)}' for k,v in top3))
    def rank(i,k): return 1+sum(share[j].get(k,0)>share[i].get(k,0) for j in ids)
    print('點名差異（該項命令佔比的名次/14）：曹操 招賢',rank('wei','seekTalent'),'開墾',rank('wei','reclaim'),'；劉備 安民',rank('shu','pacify'),'；劉表 修城',rank('liubiao','fortify'),'；孫堅 宣戰',rank('sunjian','declareWar'))
    kinds=sorted({k for r in R for i in ids for k in r['kinds'][i]})
    def vec(r,i):
        c=r['kinds'][i]; t=sum(c.values()) or 1
        return [c.get(k,0)/t for k in kinds]+[sum(i in w for w in r['wars'])/10]
    V=[{i:vec(r,i) for i in ids} for r in R]; hit=0
    total=[[sum(V[a][i][d] for a in range(n)) for d in range(len(kinds)+1)] for i in ids]
    for a in range(n):
        cen={i:[(total[j][d]-V[a][i][d])/(n-1) for d in range(len(kinds)+1)] for j,i in enumerate(ids)}
        for i in ids:
            best=min(ids,key=lambda j:sum((x-y)**2 for x,y in zip(V[a][i],cen[j]))); hit+=best==i
    print('只看行為猜中是哪一家',pct(hit/(n*len(ids))),'（亂猜 7%）')
