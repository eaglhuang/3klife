import json,glob,sys,os
D=os.path.dirname(os.path.abspath(__file__))+'/runs'
for f in sorted(glob.glob(D+'/*/out.json')):
    r=json.load(open(f)); n=f.split('/')[-2]
    end=r['seasons'][-1].get('end',{}) 
    print(n,'stuck',r['stuck'],'bad',len(r['bad']),'err',len(r['errors']),'save',sum(len(c['diff']) for c in r['saveChecks']),'used',r['used'],'end',{k:end.get(k) for k in('silver','gold','food')})
    for x in r['bad'][:4]: print('   B',x[:230])
    for x in sorted(set(e[:150] for e in r['errors']))[:5]: print('   E',x)
