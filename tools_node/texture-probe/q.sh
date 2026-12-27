#!/bin/sh
# 用法：q.sh 圖名 [x y ...]：依序點擊（每點之間等 $W 秒），最後截圖並回貼圖統計
n=$1; shift; js="await page.evaluate((s)=>{window.__stage=s},'$n');"
while [ $# -ge 2 ]; do js="$js await page.mouse.click($1,$2); await page.waitForTimeout(${W:-6}000);"; shift 2; done
curl -s --noproxy '*' 127.0.0.1:8766 -d "$js await page.screenshot({path:'$PWD/$n.png',timeout:120000}); return await page.evaluate(()=>window.__tex.stats())"; echo
