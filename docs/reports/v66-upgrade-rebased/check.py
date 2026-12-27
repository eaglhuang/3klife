import json,sys,os,glob,re
here=os.path.dirname(os.path.abspath(__file__)); out,wt=sys.argv[1:3]
J=lambda f:json.load(open(f))
save=lambda f:dict(J(f)['store'])['player.save']
src=open(os.path.join(here,'../u66/check.py')).read()
exec(src[src.index('IDS=('):src.index("for n in ['start'")])  # lost / ids / counts 沿用 u66
world=J(wt+'/assets/resources/data/world-city-start-owner.v1.json'); NCITY=sum(len(v) for v in world['cities'].values())
bad=[]
def silverof(b): return b['silver']
for f in sorted(glob.glob(here+'/saves/*.json')):
    n=os.path.basename(f)[:-5]; A=save(f); base=ids(A)
    def v(m): bad.append(f'{n}: {m}'); print('    違規:',m)
    print(f'== {n}：頂層 {len(A)} 欄；{counts(A)}')
    prev=A
    for st in ['load','save','reload','lobby','lobby2','lobby3','season','play','reload2']:
        d=J(f'{out}/{n}-{st}.json'); B=save(f'{out}/{n}-{st}.json')
        for k in A:
            if k=='governanceEvent' and st in ('season','play','reload2'): continue  # 每季重擲，可為空
            if k not in B and A[k] not in (None,[],{}): v(f'{st} 頂層欄 {k} 消失')
        o=[]
        if st in ('load','save','reload'): lost(A,B,'$',o)
        elif st.startswith('lobby') or st=='reload2': lost(prev,B,'$',o)
        if not st in ('load','save','reload'):
            now=ids(B)
            for k in base:
                if base[k]-now[k]: o.append(f'{k} 少了 {sorted(base[k]-now[k],key=str)[:5]}')
        if st=='lobby' and d['info']['restored']: o=[x for x in o if not x.startswith('$.annualRanking.ledger.')]  # 年榜歸零
        for x in o[:8]: v(f'{st} {x}')
        w=B.get('worldCities') or {}
        if st in ('season','play','reload2') and (len(w)!=NCITY or any(not x.get('ownerId') for x in w.values())): v(f'{st} 天下城 {len(w)}/{NCITY} 或有無主城')
        g=[x['key'] for x in (B.get('rewardMeta') or {}).get('grants') or []]
        h=[r['year'] for r in (B.get('honorWall') or {}).get('honorWallRecords') or []]
        if len(g)!=len(set(g)): v(f'{st} 領獎鍵重複')
        if len(h)!=len(set(h)): v(f'{st} 榮譽牆年份重複')
        for e in [e for e in d['info']['errors'] if e.startswith('E ')][:2]: v(f'{st} 錯誤 {e}')
        if st=='lobby':
            i=d['info']; a,b=i['before'],i['after']; last=a['last']
            y=last['year'] if last and last['year']==a['now']-1 and last['year'] not in a['honor'] else 0
            key=f'yearEnd:{last["year"] if last else 0}:rank'
            had=key in a['grants']; ds=b['silver']-a['silver']
            newg=[k for k in b['grants'] if k not in a['grants']]
            print(f"  典禮 應補年={y} 回傳={i['restored']} 再叫={i['again']} 銀兩 {a['silver']}->{b['silver']} 道具 {'不變' if a['items']==b['items'] else '變'} 榮譽牆 {a['honor']}->{b['honor']} 大事 {a['rewarded']}->{b['rewarded']} 帳本年 {a['ledgerYear']}->{b['ledgerYear']} 首年目標{'變' if a['goals']!=b['goals'] else '不變'} 領獎鍵 {len(a['grants'])}->{len(b['grants'])} 新={newg} 錢包{'變' if a['wallet']!=b['wallet'] else '不變'} 訊息={i.get('msg')}")
            if i['restored']!=y or i['again']!=0: v(f'補做回傳 {i["restored"]}/{i["again"]}，應 {y}/0')
            if y:
                if b['honor']!=a['honor']+[y]: v('榮譽牆不是恰多一筆')
                if b['ledgerYear']!=y+1: v(f'年榜未歸零到 {y+1}: {b["ledgerYear"]}')
                if b['grants'].count(key)!=1: v(f'{key} 筆數 {b["grants"].count(key)}')
                if had and (ds or newg or a['wallet']!=b['wallet'] or a['items']!=b['items']): v(f'已入帳過卻又變動 銀 {ds} 新鍵 {newg}')
                if not had and (ds<=0 or key not in newg): v(f'沒入帳過但補送沒發 銀 {ds}')
                g0=json.loads(a['goals']); g1=json.loads(b['goals']); print('    首年目標:',a['goals'][:200],'=>',b['goals'][:200]) if g0!=g1 else None
            else:
                for k in ('honor','ledgerYear','rewarded','goals','silver','grants','wallet','items'):
                    if a[k]!=b[k]: v(f'不該動的 {k} 變了 {a[k]}->{b[k]}')
            after=b
        if st in ('lobby2','lobby3'):
            i=d['info']
            if i['restored'] or i['again']: v(f'{st} 重開又補做')
            for k in ('honor','ledgerYear','rewarded','goals','silver','grants','wallet','items'):
                if i['after'][k]!=after[k]: v(f'{st} {k} 變了 {after[k]}->{i["after"][k]}')
        if st in ('season','play'):
            bk=d['info']['books']
            if st=='play': print(f"  續玩 {d['info']['t0']}->{d['info']['t1']} 結算={d['info']['claims']} 銀兩 {bk['silver']} 榮譽牆 {bk['honor']} 帳本年 {bk['ledgerYear']} 領獎鍵(yearEnd) {[k for k in bk['grants'] if k.startswith('yearEnd')]}")
        if st in ('save','season','reload2'):
            gone=[k for k in A if k not in B]; print(f"  {st:7} 欄 {len(B)} 變 {sum(k in B and A[k]!=B[k] for k in A)} 增 {sum(k not in A for k in B)} 失 {len(gone)} {counts(B)}")
        prev=B
print('結果:','違規 %d'%len(bad) if bad else '通過')
for m in bad[:30]: print(' ',m)
sys.exit(1 if bad else 0)
