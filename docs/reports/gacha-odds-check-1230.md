# 轉蛋畫面機率／保底／價格文字 vs 資料真值（origin/cloud/stack-1230-a，唯讀）

> B 線複核（只讀原始碼，未實機）：黃金召喚走 drawGeneralOnce，只有每 10 抽 SR 小保底、沒有 SSR 硬保底，已核對；reward.pools 回傳未套 withRotation 的原始池，已核對（詳情表端是否另行套用沒追）。教官機率頁旗標預設關。其餘列未逐筆複核。

判定：不一致 / 無法判斷 / 被動態值蓋掉 / 一致。「代碼推定」＝只從程式路徑推得，未實機或未跑測試。
資料檔路徑皆在 `assets/resources/data/`。「POOL_*」指 `gacha-reward-pools.json` 的獎池。

## 不一致

1. 文字：教官卡機率說明頁「SSR 3% / SR 17% / R 80%」（列值 `instructor.gacha.rates.row`，由 `InstructorRatePage.ts` buildInstructorRatePage 組出）
   位置：`i18n-src/instructor-gacha-rates.zh-TW.json`；`core/gacha/InstructorRatePage.ts:94-98`；入口 `ui/scenes/LobbyScene.ts:11412`
   資料真值：`instructor-gacha-rules.json:14` 為 3/17/80；但同池線上 POOL_SUPPORT 為 R 0.70 / SR 0.25 / SSR 0.05（`gacha-reward-pools.json` POOL_SUPPORT.tierRates；`GachaDraw.ts:23` GACHA_MENTOR_RARITY_RATES 也是 5/25/70，註明須與 POOL_SUPPORT 相同）
   判定：不一致。可重現：網址加 `?instructorRatePage=1` 開啟（預設關，`InstructorRatePage.ts:28-33`）即顯示 3/17/80。代碼自陳 `InstructorRatePage.ts:6-7`「線上教官池目前還沒接新規則，現在公開會對玩家講錯數字」。`instructor-gacha-rules.json:3` `pendingPricing: true`，機率本身仍待 PM 定價。

2. 文字：教官卡「累計 50 抽必出一張 SSR」（`instructor.gacha.pity.rule`，`instructor-gacha-rates.zh-TW.json:4`）
   資料真值：`instructor-gacha-rules.json:` pity.hardPity 50；線上 POOL_SUPPORT 的 SSR 硬保底為 90（軟 50、硬 90）。線上保底條實際顯示 `保底進度 x / 90`（`RewardGachaPull.ts:357` 取 SSR 階梯 hardAt=90 → `GachaApiTexts.ts:134-136`）。
   判定：不一致（同一個教官池兩個數字 50 與 90）。路徑同上（需 instructorRatePage 旗標）。

3. 文字：教官卡「十連至少一張 SR 以上」（`instructor.gacha.tenpull.rule`，`instructor-gacha-rates.zh-TW.json:5`）
   資料真值：`instructor-gacha-rules.json` pity.tenPullMinRarity = SR；POOL_SUPPORT 沒有十連保底規則，`GachaApiTexts.ts:66-73` 的保底小字只寫累計計數式硬保底，註解 `GachaApiTexts.ts:127` 也自稱「十連本身沒有額外保底」。
   判定：不一致（旗標路徑）。

4. 文字：教官卡「單抽 150 靈玉・十連 1350 靈玉」（`instructor.gacha.cost.price`，`i18n-src/instructor-gacha.zh-TW.json:19`；機率頁費用列 `InstructorRatePage.ts:98`）與「先用教官券，不夠的抽數用靈玉補」（`instructor.gacha.cost.rule`）
   資料真值：線上教官池 `gacha-main-pools.json` mentor 項目 currencies=["mentorTickets"]、單抽 1 / 十連 10 券；POOL_SUPPORT 無 price 欄位，其 `$note` 寫「第一版不販售，不收銀兩與靈玉」。
   判定：不一致（旗標路徑；線上池不收靈玉）。

5. 文字：限定池「詳情 ›」逐張機率表（無「UP」列，SSR 全部列為一組、逐張機率相同）
   位置：`ui/scenes/LobbyScene.ts:11403-11406`（`_gachaRewardPort.disclosure(poolId)`）→ `core/api/localserver/RewardCommands.ts:425-427`（reward.pools 用原始 pool，未套輪替）→ `core/gacha/GachaRateTable.ts:55-66`（依 isUp 分組，isUp 來自 `shared/reward/RewardDisclosure.ts:80`）
   資料真值：POOL_LIMITED 的 rotation 焦點項目在檔內是 group "normal"（`gacha-reward-pools.json` POOL_LIMITED.entries），只有執行期 `withRotation`（`shared/reward/RewardConfig.ts:398`，僅 `server-cf/src/commands/ServerGacha.ts:70` 呼叫）才把本期焦點改成 up 群組，焦點實際拿到 SSR 的 70%。
   判定：不一致（代碼推定，未實機）。表上看不到本期 UP，與主畫面「本期 UP 機率提升」及 `limited-pool-schedule.json` 的焦點規則相悖。主畫面 `rates`（`LocalGachaApi.ts:74`）走 `gachaRatesOf`（UP 2.1% / 一般 SSR 0.9%）是正確的。

6. 文字：黃金召喚（×500 金）與主畫面的 `SSR 保底進度 x / 90`、召喚機率 3/10/87
   位置：`ui/core/GachaApiTexts.ts`（`goldSummonLabel: '×500'`）；`core/services/LocalGachaService.ts:283-296`（performGoldSummon，poolId=GENERAL_STANDARD_01，cost=500×抽數）→ `LocalGachaService.ts:541` → `core/systems/GachaDraw.ts:130-147`
   資料真值：POOL_GENERAL_MAIN 的 SSR 硬保底 90、SR 硬保底 10（`gacha-reward-pools.json`）。舊引擎 `drawGeneralOnce` 只有「R 且 pullCount%50==0 → 強制 SR」（`GachaDraw.ts:142`），沒有 SSR 90 抽硬保底，且這些抽數寫入舊保底表 GENERAL_STANDARD_01 而非 POOL_GENERAL_MAIN 的計數。
   判定：不一致（代碼推定）。畫面保底條數字不包含黃金召喚的抽數，也不反映舊引擎的保底行為。`召喚券召喚` 走同類路徑（同檔 `performTicketSummon`，未逐一核對）。

7. 文字（ui-spec 內容，預覽用）：「十連保證 SR 以上 1 枚」、按鈕小字「保證 SR 以上 1 枚」
   位置：`assets/resources/ui-spec/content/gacha-main-states-v1.json:21, 26, 68`；`content/gacha-preview-states-v1.json:21, 26`（經 `ui/core/GachaPreviewStateRoute.ts:58, 63` 寫入預覽節點）
   資料真值：無十連保證規則；保底為逐抽計數（`GachaApiTexts.ts:66-73` 的小字只寫「第 N 抽必出」）。
   判定：不一致（預覽內容；是否玩家可見需查，目前代碼看似只在預覽路徑）。

8. 文字（ui-spec 內容）：「保證 R 以上 3 枚」（main:73；preview:61 等）、「十連保證 SR 以上 2 枚」「UR 保底 120 抽」（main:107, 115, 120；preview:85, 91, 96）
   資料真值：獎池無 UR 階級，無 R×3 或 SR×2 的十連規則。
   判定：不一致（疑似過時的版型樣本；同 7 的可見性）。

9. 文字（ui-spec 內容）：「限定武將機率加成 ×1.5」（`gacha-main-states-v1.json:21`）
   資料真值：無倍率欄位；限定池 SSR 的 UP 占比是 70%（POOL_LIMITED tierGroups），`gacha-main-pools.json` 的 limited brief 寫「本期焦點武將機率提升」，沒有倍率。
   判定：無法判斷（無資料來源，疑似過時）。

## 無法判斷

10. 文字：限定池「天命值 x / 200」（`destinyProgressLine`，`GachaApiTexts.ts:134-135`；詳情列 `GachaButtonRules.ts:160-163`）與天命商店「可兌換 N 次 · 再抽 M 抽」（`DestinyShopController.ts:120`，資格來源 `LobbyScene.ts:8935-8936` 先讀 reward tally）
   資料真值：兩者都寫 creditEvery=200（POOL_LIMITED tallies gacha.limited.pulls 等）。但主畫面天命值來自舊保底表 `pullCount % 200`（`LocalGachaApi.ts:62, 167`；`GachaApi.ts:233`），而 `LocalGachaApi.ts:121-135` 的伺服器抽卡路徑只用舊狀態做顯示。
   判定：無法判斷（代碼看得到兩個來源；需實機：用靈玉抽 N 抽後比對天命值條與天命商店次數）。

11. 文字：原價刪除線「1500」（`pullTenOriginalCost = singleCost×10`，`GachaApiTexts.ts:145`），與十連 1350
   資料真值：資料檔沒有原價欄位；1350/1500＝九折，與 `GachaCurrency.ts:9` 註解一致。
   判定：無法判斷（推算值，無資料來源）。

12. 教官新路徑的逐張機率（若開啟）：SSR 約 0.214%、SR 約 1.063%、R 8%
   位置：`InstructorRatePage.ts` getPublicRateView（`InstructorGachaRules.ts:` getPublicRateView）
   資料真值：rates 3/17/80（`instructor-gacha-rules.json:14`）÷ 池內 SSR14/SR16/R10 張（`instructor-cards.json` 的 pools 含 "instructor"）。
   判定：無法判斷（rates 待 PM 定價，`pendingPricing: true`；本項只是依 3/17/80 算出的數字）。

## 會被動態值蓋掉（靜態字已確認會被執行期覆寫）

13. 名將池機率格「SSR 1% / SR 2% / R 10% / N 87%」（`ui-spec/fragments/layouts/gacha-ds3-general-content.json:273, 307, 341, 375`）
   資料真值：POOL_GENERAL_MAIN SSR 3 / SR 10 / R 87。
   判定：被動態值蓋掉。`ui/core/GachaApiTexts.ts:150-158` 用 dto.rates 寫入 RateRarity/RatePct，`actives` 關掉多出的 RateItem3（N 行）。載入前是「--」佔位（`GachaApiTexts.ts:170-180` gachaLoadingView）。若覆寫失效則不一致。

14. 限定池機率格「UP 1.5% / SSR 1.5% / SR 10% / R 87%」（`gacha-ds3-legendary-content.json:275, 309, 343, 377`）
   資料真值：限定池 SSR 3% × UP 占 0.7 ＝ UP 2.1%、一般 SSR 0.9%（`gachaRatesOf` 用 GACHA_UP_SHARE_SSR 0.7，`GachaApi.ts:215-223`）。
   判定：被動態值蓋掉（同 13）。若覆寫失效則不一致（1.5/1.5 不是 70:30）。

15. 支援卡池機率格「SSR 3% / SR 9% / R 26% / N 62%」（`gacha-ds3-support-content.json:275, 309, 343, 377`）
   資料真值：POOL_SUPPORT R 70 / SR 25 / SSR 5。
   判定：被動態值蓋掉（同 13，N 行被關閉）。

16. 紅顏池機率格「SSR 2.5% / SR 12.5% / R 85%」（`gacha-ds3-heroine-content.json:275, 309, 343`）
   資料真值：POOL_HEROINE R .85 / SR .125 / SSR .025。
   判定：一致（靜態字與資料相同，仍會被覆寫）。

17. 靜態保底字：「SSR 保底進度 還差 28 抽 62/90」（general-content.json PityRemain/PityFillLabel）；「SSR 支援卡保底 80 抽」「28/80 還差 52 抽」（support-content.json:200-203；`support-pool-panel-support.json:172`）；「UR 保底進度」（legendary/support 的 ds3 版）；「SR 小保底 還差 2 抽 3/5」（heroine-content.json）；「天命值 還差 113 抽 87/200」（legendary-content.json）
   資料真值：名將 SSR 硬 90；支援卡池（mentor）SSR 硬 90（不是 80）；紅顏 SR 硬 5；限定以 destiny 200 顯示。
   判定：被動態值蓋掉（`GachaApiTexts.ts:124-136` 覆寫 PityTitle/PityRemain/PityFillLabel/guarantee 節點）。「80」是過時數字；若覆寫失效則不一致。

18. 靜態保底行：「👑 200 抽可換限定 SSR」（`gacha-ds3-legendary-pool-panel-legendary.json:185`）；「🌸 每 5 抽必得 SR 以上」（`gacha-ds3-heroine-pool-panel-heroine.json:140`）
   資料真值：POOL_LIMITED creditEvery 200 → 一致；POOL_HEROINE SR 硬保底 5 → 一致。
   判定：被動態值蓋掉（`GachaApiTexts.ts:134-136` 覆寫為 destinyProgressLine / pityProgressLine）。

19. 名將、限定、紅顏、支援的「SSR 保底 90／SR 保底 10」小字（`gacha-main-states-v1.json:13, 60`；`gacha-preview-states-v1.json:15, 50`）
   資料真值：POOL_GENERAL_MAIN SSR 90 / SR 10 → 一致（SR 10 對應 SR 小保底）。
   判定：一致（預覽內容）。

20. 十連鈕下小字「第 N 抽必出 SR 以上」（`GachaApiTexts.ts:66-73` tenNoteOf，取 hardAt 最小的階；名將、限定為 SR 10，紅顏為 SR 5，教官為 SR 10）
   資料真值：POOL_GENERAL_MAIN / POOL_LIMITED SR 硬 10；POOL_HEROINE SR 硬 5；POOL_SUPPORT SR 硬 10 → 數字一致。
   判定：一致（數字）。語意注意：是「連續未出 SR 以上的第 N 抽」，小字放在十連下，玩家可能讀成每十連保底；代碼註解已說明十連沒有額外保底。

## 一致

21. 機率說明「SSR 含保底約 5.55%」（`i18n-src/gacha.zh-TW.json:5`；`core/gacha/GachaRateTable.ts:77-78`，`GachaLongRunRate.ts` 長期分布）
   資料真值：以 POOL_SUPPORT 的 base（R .70/SR .25/SSR .05）、SR 軟 6 硬 10、SSR 軟 50 γ=2 硬 90 重算穩態 SSR＝0.055504（toFixed(2)＝5.55）；每抽公式（k=50 時 SSR 機率 0.050565）與 `RewardRules.ts:202-206` 一致。
   判定：一致（代碼推定，我以 Python 依 RewardRules.poolDistribution 同式重算，未跑 TS 測試）。

22. 機率說明各階列：「R 共 70%」「SR 共 25%」「SSR 共 5%」、「SR 以上 保底 第 10 抽必出」、「SSR 第 50 抽起機率漸升，第 90 抽必出」、「每累計 200 抽可換一張自選 SSR，可重複」（`GachaRateTable.ts:55-83` 依 RewardPoolView 動態組）
   資料真值：POOL_SUPPORT tierRates、pities（softStart 50 / hard 90；SR 6/10）、tallies creditEvery 200。
   判定：一致（動態值，由同一份資料產生）。

23. 名將池 base 機率 R 87 / SR 10 / SSR 3；限定池 3/10/87；紅顏 85/12.5/2.5；教官（線上）70/25/5
   資料真值：`gacha-reward-pools.json` 各池 tierRates；`limited-pool-schedule.json` rates 3/10/87；`GachaDraw.ts:21, 23` 常數。
   判定：一致（三處常數相同）。

24. 召喚費用 單抽 150 / 十連 1350（名將、銅錢、靈玉、限定、紅顏）；單抽 1 券 / 十連 10 券（教官）
   資料真值：POOL_GENERAL_GEMS / POOL_LIMITED / POOL_HEROINE price 150/1350；POOL_GENERAL_MAIN 無 price 欄位，銅錢符價由 `GachaCurrency.ts:20-22` 常數 150/1350；`gacha-main-pools.json` mentor 1/10；`GachaApiTexts`／`GachaButtonRules.ts:156` 顯示。
   判定：一致（銅錢價為程式常數，資料檔無該欄，已註記）。

25. 黃金召喚 「×500」
   資料真值：無資料檔欄位；`GachaButtonRules.ts:67` GACHA_GOLD_SUMMON_COST=500，與 `LocalGachaService.ts:293` 的 500×抽數一致。
   判定：一致（程式常數）。

26. 天命商店規則「每在本池累計 200 抽，可任選一位本池 SSR 兌換」（`DestinyShopController.ts:49`，常數 200 ← `GachaDraw.ts:27` GACHA_LARGE_PITY_COUNT）
   資料真值：各池 tallies creditEvery 200。
   判定：一致。

27. 限定池輪替：焦點 12 人依 7 天輪替，錨點 1794153600000 ＝ 2026-11-09 00:00（UTC+8）
   資料真值：`limited-pool-schedule.json` rotations；`gacha-reward-pools.json` rotation.anchorMs 相同，rosterRef 12 人相同。
   判定：一致（時間戳已用 python 換算核對）。

28. 教官兌換文字「每累計 200 抽可換一張自選 SSR，可重複；兌換頁尚未開放」（`i18n-src/gacha.zh-TW.json:7`）
   資料真值：POOL_SUPPORT tallies creditEvery 200、spentKey 可重複。
   判定：一致。

29. 池說明 brief：名將「常駐大池，靈玉銅錢符都能抽」；限定「僅限靈玉召喚，銅錢符不可用」；紅顏「先用召喚券，一張抽一次，不夠改用靈玉」；教官「使用教官券…不出征、不入冊」（`gacha-main-pools.json` brief）
   資料真值：currencies 與 POOL_* currency 欄位相符（限定 ["gems"]、紅顏 ["tickets","gems"]、教官 ["mentorTickets"]）。
   判定：一致（不含數字，僅核對貨幣）。

30. 死亡傳承提示、「保底不跨池累積」「本池保底獨立計算」等無數字文字
   判定：不涉及數字，略（僅列出）。

## 資料檔未被玩家路徑引用（不產生玩家文字）

31. `destiny-gacha-rarity.json`（SSR 8% / SR 27% / R 65%，provisional）：全 origin 分支的 scripts 無引用（grep dropRate / destiny-gacha-rarity 無結果）。判定：無對應文字。

32. `gacha-config.json` 的 guaranteeThreshold（名將 10 / epic，紅顏 5 / rare，教官 10 / rare）：只在模型定義 `core/models/GachaConfig.ts:34` 出現，無執行期讀取。判定：無對應文字；若日後讀取，名將 10 與 SSR 90 衝突。
