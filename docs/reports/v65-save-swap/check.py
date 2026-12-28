import json,sys,re,collections
saves,T=sys.argv[1],sys.argv[2]
IDS=('id','uid','generalId','key','Inventory_ID','personId')
MISS='<缺>'
def walk(a,b,p,o):
    if a==b and type(a)==type(b): return
    if isinstance(a,dict) and isinstance(b,dict):
        for k in sorted(set(a)|set(b)): walk(a.get(k,MISS),b.get(k,MISS),p+'.'+k,o)
    elif isinstance(a,list) and isinstance(b,list):
        key=next((k for k in IDS if a and b and all(isinstance(x,dict) and k in x for x in a+b) and len({str(x[k]) for x in a})==len(a) and len({str(x[k]) for x in b})==len(b)),None)
        if key:
            x={str(i[key]):i for i in a}; y={str(i[key]):i for i in b}
            walk(x,y,p,o)
            if [k for k in x if k in y]!=[k for k in y if k in x]: o.append((p,'順序','順序變'))
        elif len(a)==len(b):
            for i,(x,y) in enumerate(zip(a,b)): walk(x,y,f'{p}.{i}',o)
        else: o.append((p,f'len{len(a)}',f'len{len(b)}'))
    elif a!=b or isinstance(a,bool)!=isinstance(b,bool): o.append((p,a,b))
# ---- 允許變動清單：(路徑 regex, 判定(舊,新), 原因 檔:行)；清單外一律違規 ----
RANK={'E':0,'D':1,'C':2,'B':3,'A':4,'S':5}
up=lambda a,b: (type(a) in (int,float) and type(b) in (int,float) and b>a) or (a in RANK and b in RANK and RANK[b]>RANK[a])
new=lambda v: (lambda a,b: a==MISS and b==v)
ZY=r'zhao-yun\.(hp|currentHp|(terrain|troop|weather)Aptitude\.\w+)'
W='讀檔把畢業少年的停滯數值補成年版(只增) BattleRoster.ts:275；呼叫 GameSession.ts A:12726／B:12999'
E='舊檔缺天下欄位，worldTableOn=true 時寫出空預設 WorldTruthSave.ts:142；GameSession.ts A:12301／B:12548'
ALLOW=[
 (r'roster\.'+ZY, up, W),
 (r'ls:ucuf\.player-roster\.'+ZY, up, W+'（名冊鏡像）'),
 (r'(worldCities|worldLordPlans|worldOfficers|worldRulers)', new({}), E),
 (r'(worldWars|worldPacts)', new([]), E),
 (r'pendingAcademyYearSeasons', new(0), E),
 (r'worldCityOwners', lambda a,b: a==MISS and str(b).startswith('W1:'), '舊檔缺城主字串，由開局表編出 WorldCityOwnerCode.ts:121；GameSession.ts A:12302／B:12549'),
]
def allowed(p,a,b):
    for i,(rx,ok,why) in enumerate(ALLOW):
        if re.fullmatch(rx,p) and ok(a,b): return i
    return None
J=lambda f:json.load(open(f))
bad=[];used=collections.Counter()
import os
for n in os.environ.get('SAVES_LIST','y01 y01-defense y05 y10 y30').split():
    O=J(f'{saves}/{n}.json'); L=J(f'{T}/{n}-load.json'); R=J(f'{T}/{n}-reload.json')
    so,sl,sr=(dict(x['store']) for x in (O,L,R))
    nb=len(bad)
    for tag,x,y in (('讀存',so['player.save'],sl['player.save']),('再讀存',so['player.save'],sr['player.save']),('記憶體快照',L['info']['mem'],R['info']['mem'])):
        o=[]; walk(x,y,'',o)
        for p,a,b in o:
            p=p.lstrip('.')
            if p=='savedAt': continue
            i=allowed(p,a,b)
            if i is None: bad.append(f'{n} {tag} {p}: {json.dumps(a,ensure_ascii=False)[:80]} -> {json.dumps(b,ensure_ascii=False)[:80]}')
            else: used[i]+=1
    for tag,y,ly in (('讀存',sl,L['ls']),('再讀存',sr,R['ls'])):
        for k in so:
            if k not in y: bad.append(f'{n} {tag} store 鍵消失 {k}')
            elif k not in ('player.save','player.save.rev','player.save.bak') and y[k]!=so[k]: bad.append(f'{n} {tag} store 鍵值變 {k}')
        for k in set(y)-set(so): bad.append(f'{n} {tag} store 新鍵 {k}')
        a,b=dict(O['ls']),dict(ly)
        for k in sorted(set(a)|set(b)):
            if a.get(k)==b.get(k): continue
            try: x,z=json.loads(a[k]),json.loads(b[k])
            except Exception: bad.append(f'{n} {tag} localStorage {k}: {str(a.get(k))[:60]} -> {str(b.get(k))[:60]}'); continue
            o=[]; walk(x,z,'ls:'+k,o)
            for p,va,vb in o:
                i=allowed(p,va,vb)
                if i is None: bad.append(f'{n} {tag} {p}: {json.dumps(va,ensure_ascii=False)[:80]} -> {json.dumps(vb,ensure_ascii=False)[:80]}')
                else: used[i]+=1
    for tag,x in (('讀',L),('再讀',R)):
        I=x['info']; f=I['flags']
        if f['isReworkSave'] or f['isCivilianYear'] or f['_firstYearRework'] or f['seasonGateStageId'] is not None or not f['hasMetAmi']: bad.append(f'{n} {tag} 被當成第一年新流程 {f}')
        if I['leadBarred'] or not I['leadOk']: bad.append(f"{n} {tag} 主將 {I['lead']} 不可出戰")
        lost=set(O['meta']['eligible'])-set(I['eligible'])
        if lost: bad.append(f"{n} {tag} v64 可出戰、目標不可：{sorted(lost)[:6]}")
    if 'firstYearRework' in json.dumps(sr['player.save']): bad.append(f'{n} 寫出 firstYearRework 標記')
    print(f"== {n}: 主將 {L['info']['lead']} 可出戰 {len(L['info']['eligible'])}/{len(O['meta']['eligible'])}(v64) 旗標 {L['info']['flags']} console.error={len(L['info']['errors'])} 違規 {len(bad)-nb}")
    for e in L['info']['errors'][:2]: print('   err',e)
print('-- 允許變動命中'); [print(f'  {used[i]}x {ALLOW[i][0]}｜{ALLOW[i][2]}') for i in sorted(used)]
# 依路徑型態彙總違規
g=collections.OrderedDict()
for b in bad:
    k=re.sub(r'^\S+ ','',b.split(':')[0]); k=re.sub(r'\.\d+(?=\.|$)','.N',k); g.setdefault(k,[]).append(b)
print(f'-- 違規 {len(bad)} 筆 / {len(g)} 型')
for k,v in list(g.items())[:80]: print(f'  [{len(v)}] {v[0]}')
sys.exit(1 if bad else 0)
