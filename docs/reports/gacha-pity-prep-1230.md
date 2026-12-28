# 限定池保底模擬工具 預備報告（1230）

工具：tools_node/cloud-sim/gacha-pity.ts（唯讀量測，未改遊戲原始碼）。基準 worktree：fe7aeec738（detached）。

- 基線（現況配表，單抽 10 萬，種子 1）：SSR 4.824%（95% 區間 4.69%～4.96%），長期解析值 4.859%（GachaLongRunRate），焦點 3.396%，最長未出 76 抽，硬保底違規 0。
- 限定池保底現況（data/gacha-reward-pools.json POOL_LIMITED）：SSR 軟保底第 50 抽起、硬保底第 90 抽；保底未開（--pity-off）SSR 3.024%（解析 3.000%）。
- 2.97% / 3.80%：fe7aeec738 原始碼搜不到這兩個數字。最接近的是保底未開的 3.02%，但 3.80% 與現配表 4.86% 都對不上，需向提出者確認指標定義與配表。
- v66 候選試算（--ssr-hard 50，只改記憶體配表）：SSR 5.02%（解析 5.05%），第 50 抽 SSR 100%，最長未出 49 抽。不等於補丁內容。
- 十連跨 50（--batch 10 --start-ssr 45）：跨 50 批次 451 批（該情形的細部數字敘述不清，正式量測時重跑核對）。
- 畫面文字（GachaRateTable.ts:50 buildRateTableRows）：「SSR 共 3%」為基礎機率、不含保底；「SSR 保底：第 50 抽起機率漸升，第 90 抽必出」。限定池沒有「含保底約」行（只有 POOL_SUPPORT，GachaRateTable.ts:75）。
- 混抽（紅顏池 support-pool，LocalGachaService + beautyPoolRule 實跑 10 萬抽十連）：扣款順序為靈玉先、券後（LocalGachaService.ts:589-590），券不足的拆分與 pickRedFaceCurrency 一致（不符 0 次）；SSR 3.063%。
- 執行：npx ts-node --transpile-only --project tsconfig.test.json tools_node/cloud-sim/gacha-pity.ts --root <worktree> [--draws N --batch 1|10 --start-ssr N --check-pull K --pity-off --ssr-hard N --ssr-soft S --mixed-draws N --out 檔案]
- 限制：限定池的保底計算沿用 rollPool 的三步（withRotation、poolPriceOf、rollPool），因為 server-cf 是 ESM 套件，ts-node 無法 require planServerRoll。
