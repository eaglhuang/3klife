# scen-r49-d.py <樣本目錄>：情境 d（待命盟軍）判定。讀 d.in.json（存檔前 meta）、d.saved.json/d.reread.json 的 probe。
# 綠：存檔前有盟軍；讀檔後 pendingAlly 為空（兩次皆是）；盟軍武將不在我方名冊（守城代理：存活人數一致）；讀檔不報錯；再讀與存後探測一致。
import json, sys, os
D = sys.argv[1]
def j(p): return json.load(open(p, encoding='utf8'))
meta = j(f'{D}/d.in.json')['meta']
ps = j(f'{D}/d.saved.json.probe.json'); pr = j(f'{D}/d.reread.json.probe.json')
pre = meta.get('allyGeneralId') is not None
nul = ps['pendingAllyIsNull'] and pr['pendingAllyIsNull']
notin = ps['allyInRoster'] is False and pr['allyInRoster'] is False
guard = ps['aliveCount'] == pr['aliveCount']
noerr = ps['loadOk'] and pr['loadOk'] and not ps['errors'] and not pr['errors']
same = ps == pr
rows = [('存檔前有盟軍', pre), ('讀檔後無盟軍(pendingAlly 為空)', nul), ('守城人數不含盟軍(代理)', notin and guard), ('不當掉(讀檔不報錯)', noerr), ('再存再讀一致', same)]
for n, v in rows: print(f'  {n}: {"綠" if v else "紅"}')
print(f'  盟軍 id={meta.get("allyGeneralId")} 國={meta.get("allyNation")} 存活 存/再讀={ps["aliveCount"]}/{pr["aliveCount"]}')
status = '綠' if all(v for _, v in rows) else '紅'
print(f'== d 判定: {status}')
sys.exit(0 if status == '綠' else 1)
