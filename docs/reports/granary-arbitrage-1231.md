# 糧倉買賣套利檢查（feat/life-granary-1212，commit ce87e569bd）

結論：此分支糧倉只有「食物成品→糧草」單向兌換，沒有銀兩買賣、價差、手續費、次數上限，無套利路徑。
- 命令：`grain.exchange`、`grain.exchange.query`（`assets/scripts/core/api/localserver/GrainCommands.ts:44-85`）。
- 兌換：糧草入帳 = count × rate，扣成品 count（`EconomyWalletModel.ts:241-266`）；無金流。
- 匯率：品目 grainValue，否則 foodFallbackRate；`GoldGrainRate.ts:133-136` 用本季 goldPerGrain 換算，四捨五入、最低 1。
- 唯一上限：糧倉空間 `count × rate ≤ cap − food`（`GrainCommands.ts:73`）；無每季/每年次數限制。
- 本金：需要持有食物成品；銀兩不參與，故無法「低買高賣」。
- 無限刷：成品用完即止，無法同季反覆換出糧草再換回成品；十年累積受糧倉 cap 與食物產出限制。
- 未執行數值模擬（時限 02:55 前）；grainValue 與 goldPerGrain 實際數值未讀。
- 來源提交：32a90654b2、682e2baf42（RULE_VER 2→3）。
