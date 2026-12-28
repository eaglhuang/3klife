# 用法：python3 toggle.py <自建工作樹>  — 只改開關常數，改成讀環境變數 FL
import sys,re
W=sys.argv[1]+'/assets/scripts/'
for f,name,key in [('ui/life/LifeGranaryModel.ts','LIFE_GRANARY_ENABLED','granary'),('ui/life/LifeMarketBoardModel.ts','MARKET_BOARD_ENABLED','market'),('ui/life/LifeShopNameModel.ts','SHOP_PROMO_ENABLED','promo')]:
    p=W+f;t=open(p).read()
    t,n=re.subn(r'(export const %s(?:: boolean)? = )false;'%name, lambda m:m.group(1)+"(','+(process.env.FL||'')+',').includes(',%s,');"%key,t)
    assert n==1,(f,n);open(p,'w').write(t)
