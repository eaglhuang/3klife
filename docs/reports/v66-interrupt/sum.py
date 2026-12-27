import json,sys,collections
O=sys.argv[1]; R=[json.loads(l) for l in open(O+'/cuts.jsonl')]
C=collections.Counter(); ex={}
def cls(r):
    if r.get('crash'): return 'crash'
    if r.get('stuck'): return 'stuck'
    new=[x for x in r.get('inv',[]) if x not in r.get('ctlInv',[])]
    if new: return 'known-歲末缺帳 ' if r['phase'] in('advance','ceremony','rollover') else 'inv '+new[0]
    if r.get('lost'): pass
    return ('same' if not r['groups'] else 'diff '+','.join(r['groups']))+' /'+r['state']
for r in R:
    k=cls(r); C[k]+=1; ex.setdefault(k,[]).append(r['id'])
print('cuts',len(R),'split',sum(r['id'][0]=='S' for r in R),'distinctDisk',sum(not r.get('sameDiskAs') for r in R))
print('state',collections.Counter(r.get('state') for r in R))
print('invBad',collections.Counter(x for r in R for x in r.get('inv',[])))
print('lost',collections.Counter((r['phase'],tuple(r.get('lost',[]))) for r in R if r.get('lost')))
for k,n in C.most_common(): print(n,k,ex[k][:4])
