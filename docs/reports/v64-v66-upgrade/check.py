import json,sys,os
here=os.path.dirname(os.path.abspath(__file__)); out=sys.argv[1]; cer=sys.argv[2]=='1'; wt=sys.argv[3]
J=lambda f:json.load(open(f))
save=lambda f:dict(J(f)['store'])['player.save']
bad=[]
cities=J(wt+'/assets/resources/data/world-city-start-owner.v1.json')['cities']
NCITY=sum(len(v) for v in cities.values())
WON=cities and J(wt+'/assets/resources/data/world-city-start-owner.v1.json')['worldTableOn']
print('worldTableOn =',WON,'' if WON else '（天下欄位檢查略過；要驗請設 WORLD_ON=1）')
IDS=('id','uid','generalId','key','Inventory_ID','personId')
def lost(a,b,p,o):
    """只找遺失：鍵/列不見（原值非空）、陣列變短"""
    if isinstance(a,dict) and isinstance(b,dict):
        for k in a:
            if k not in b:
                if a[k] not in (None,[],{}): o.append(p+'.'+k+' 消失')
            else: lost(a[k],b[k],p+'.'+k,o)
    elif isinstance(a,list) and isinstance(b,list):
        key=next((k for k in IDS if a and all(isinstance(x,dict) and k in x for x in a+b)),None)
        if key: lost({str(x[key]):x for x in a},{str(x[key]):x for x in b},p,o)
        elif len(b)<len(a): o.append(f'{p} 筆數 {len(a)}->{len(b)}')
        else:
            for i,(x,y) in enumerate(zip(a,b)): lost(x,y,f'{p}.{i}',o)
    elif a not in (None,[],{}) and b is None: o.append(p+' 變 null')
def ids(s):
    f=s.get('familyState') or {}; h=(s.get('honorWall') or {}).get('honorWallRecords') or []
    return {'名冊':{g['id'] for g in s.get('roster',[])},'虎符卡':set(s.get('tallyCards') or {}),'虎符持有':set(s.get('tallyHoldings') or {}),
      '裝備列':{r['Inventory_ID'] for r in s.get('inventoryRecords') or []},'家族成員':{m['personId'] for m in f.get('members') or []},
      '領獎記號':{g['key'] for g in (s.get('rewardMeta') or {}).get('grants') or []},'榮譽牆年':{r['year'] for r in h}}
def counts(s):
    d={k:len(v) for k,v in ids(s).items()}
    p=s.get('prison') or {}
    d.update({'道具':len(s.get('inventory') or []),'配偶':sum(m['kind']=='spouse' for m in (s.get('familyState') or {}).get('members') or []),
      '待處置俘虜':len(p.get('pending') or []),'收押':len(p.get('prisoners') or []),'我方被俘':sum(bool(g.get('captivity')) for g in s.get('roster',[]))})
    return d
for n in ['start','mid','late','cer']:
    A=save(f'{here}/saves/{n}.json'); base=ids(A)
    print(f'== {n}：原始頂層 {len(A)} 欄；筆數 {counts(A)}')
    prev=None
    for st in ['load','save','reload','season','play','reload2']:
        d=J(f'{out}/{n}-{st}.json'); B=dict(d['store'])['player.save']
        gone=[k for k in A if k not in B and A[k] not in (None,[],{})]
        chg=[k for k in A if k in B and A[k]!=B[k] and k!='savedAt']; new=[k for k in B if k not in A]
        v=[f'頂層欄 {k} 消失' for k in gone]
        if st in('load','save','reload'):
            lost(A,B,'$',v)
        else:
            now=ids(B)
            for k in base:
                m=base[k]-now[k]
                if m: v.append(f'{k} 少了 {sorted(m,key=str)[:6]}')
        if st=='reload': lost(dict(J(f'{out}/{n}-save.json')['store'])['player.save'],B,'$',v)
        if st=='reload2': lost(prev,B,'$',v)
        if WON and (st in('season','play','reload2') or 'worldCities' in B):
            w=B.get('worldCities')
            if w is None: v.append('worldCities 欄未補建')
            elif w or st in('season','play','reload2'):
                if len(w)!=NCITY: v.append(f'城數 {len(w)}!={NCITY}')
                no=[c for c,x in w.items() if not x.get('ownerId')]
                if no: v.append(f'無主城 {no[:8]}')
        errs=[e for e in d['info']['errors'] if e.startswith('E ')]
        print(f'  {st:7} 欄 {len(B)} 變{len(chg)} 增{len(new)} 失{len(gone)} 城{len(B.get("worldCities") or {})} 筆數 {counts(B)}')
        if st in('save','season'): print(f'          變: {",".join(chg)}\n          增: {",".join(new)}')
        for x in v[:12]: print('    違規:',x)
        for x in errs[:3]: print('    錯誤訊息:',x)
        bad+=[f'{n}/{st}: {x}' for x in v]; prev=B
if cer:
    a=J(f'{out}/cer-cer.json')['info']; b=J(f'{out}/cer-again.json')['info']
    print('== 典禮停住（套 fix.patch）\n  補做前',a['before'],'\n  第一次回傳',a['first'],a['after'],'\n  同行程再叫',a['second'],'\n  重開再叫',b['first'],b['after'])
    y=1; x=a['after']
    def chk(c,m):
        if not c: bad.append('cer: '+m); print('    違規:',m)
    chk(a['before']['honor']==[] and a['before']['ledgerYear']==y,'前置狀態不是「結算後、四件未做」')
    chk(a['first']==y,'沒有觸發補做')
    chk(x['honor']==[y],'榮譽牆'); chk(x['ledgerYear']==y+1,'年榜歸零'); chk(x['rewarded']==a['before']['rewarded']+1,'人生檔案'); chk(x['goals']!=a['before']['goals'],'首年榜單目標')
    for lab,z in (('同行程',a['after2']),('重開',b['after'])):
        for k in ('honor','ledgerYear','rewarded','goals','silver'): chk(z[k]==x[k],f'{lab}重叫後 {k} 變了 {x[k]}->{z[k]}')
    A=save(f'{here}/saves/cer.json')
    for st in ('cer','again'):
        v=[]; B=save(f'{out}/cer-{st}.json')
        v+=[f'頂層欄 {k} 消失' for k in A if k not in B and A[k] not in (None,[],{})]
        for k,s in ids(A).items():
            if s-ids(B)[k]: v.append(f'{k} 少了')
        for m in v: chk(False,m)
print(f'結果: {"違規 "+str(len(bad)) if bad else "通過"}{"" if cer else "（未跑典禮補做檢查）"}')
sys.exit(1 if bad else 0)
