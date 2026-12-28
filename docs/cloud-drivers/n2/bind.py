p='/tmp/claude-0/s/290967889439/scratchpad/wt-fy2/tests/zzIntDrv.ts'; s=open(p).read()
a="    const playSeason = async (skip = 0) => {"; assert a in s
s=s.replace(a,"    // 同大廳 start：掛任務牆時就綁任務錢包\n    await services().bindMissionData({ gold: () => scene._localGachaService.getCurrencyAmount('gold'), spend: (n: number) => scene._localGachaService.spendCurrency('gold', n), grant: (n: number) => { scene._localGachaService.grantCurrency('gold', n); } });\n"+a,1)
open(p,'w').write(s)
