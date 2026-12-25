import json,collections,math,sys
T=json.load(open(sys.argv[1] if len(sys.argv)>1 else 'temp/ultfix.json'))['table']
C={}
for c in T:
    who,owner,ln,v=c['cell'].split('|'); C[(who,owner,ln,v)]=c
LN=['全步','全騎','全弓','全盾','全槍','混編','滿虎符']
names={'ult-zhang-fei-1':'當陽怒吼','ult-guan-yu-1':'青龍偃月','ult-lu-bu-4':'赤兔飛馳','ult-guo-jia-4':'遺計定北','ult-zhao-yun-4':'常山之誓','ult-sima-yi-4':'高平陵變'}
def paired(a,b):
    n=len(a); d=[int(x)-int(y) for x,y in zip(a,b)]; m=sum(d)/n; var=sum((x-m)**2 for x in d)/(n-1)
    return 100*m,196*math.sqrt(var/n)
for key in ('bitsNow','bits'):
    print('=====','現行(時間到算輸)' if key=='bitsNow' else '看戰果')
    for who in ('張郃','原主'):
        for u,nm in names.items():
            owner='zhang-he' if who=='張郃' else u[4:-2]
            cat=lambda v:''.join(C[(who,owner,l,v)][key] for l in LN)
            z,a,b=cat('不放'),cat('現況:'+u),cat('改後:'+u)
            r=lambda s:100*s.count('1')/len(s)
            g,ge=paired(a,z); h,he=paired(b,a)
            per=[round(paired(C[(who,owner,l,'改後:'+u)][key],C[(who,owner,l,'現況:'+u)][key])[0]) for l in LN]
            print(who,nm,'n=%d 不放%.1f 現況%.1f 改後%.1f | 現況-不放 %+.1f±%.1f | 改後-現況 %+.1f±%.1f | 各陣容'%(len(z),r(z),r(a),r(b),g,ge,h,he),per)
print('時間到比例', round(100*sum(c['timeUp'] for c in T)/len(T),1))
