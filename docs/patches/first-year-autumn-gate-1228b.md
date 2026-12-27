# 第一年秋季擋關（first-year-autumn-gate-1228b）

提交：eb45b789ce（基底 0b4d2abc94，worktree scratchpad/wt-gate，未 push）

## 做了什麼
- 單一判定 `GameSession.seasonGateStageId()`（規則在 FirstYearFlow.firstYearSeasonGateStageId）：第一年秋擋黃巾城郊、冬擋夜襲。
- 入口：大廳換季鈕、快轉走 `_askSeasonGate`（一個彈窗，「前往」直接開打）；`advanceSeason`（含 advanceYear、除錯宿主）丟 `SeasonGateError`。LifeProtoScene 的 advanceSeason 只是原型除錯鈕，不動遊戲季節。
- 輸或平手：兵源、糧草、民心、精力不扣；不被擒、不陣亡、不受傷；不記心情與敗戰生平事件。戰報不列消耗。
- 防卡死：黃巾關資料加 `storyMustFight`（累垮、派工、培育中的少年仍能出戰）；原有軍糧下限 40 與兵源保底一隊步兵已涵蓋。沒有任何人能上陣時不擋。
- 無新存檔欄位；沒改 SAVE_VERSION、主翻譯檔、RuleVersion、學府四類檔；沒改到 shared、api/localserver、systems/nurture。

## 保留的行為
- 平手仍有少量戰利糧、官職經驗等進帳（沒有扣）。
- 季末糧不足折扣在開戰時就用掉（原本如此），輸了不退。
- 改動前已停在第一年冬、秋天黃巾沒贏的新流程檔：只擋夜襲。

## i18n
- 新增 i18n-requests/PROG-first-year-autumn-gate-1228b.json。
- PROG-winter-raid-1228b.json：刪 due.fight（按鈕改共用「前往」），due.body 加上重打說明。

## 測試
- 新增 tests/FirstYearAutumnGate（6 項）。
- 更新：FirstYearWinterRaid（秋季黃巾敗北不再扣民心，對照改用 encounter-001；快轉例先給黃巾通關）、FirstYearNoDefense、FirstYearYouthAcademy（換季前先打贏擋關）、SeasonStoryEvents（替身方法名）、YearEndDefense（原始碼字串斷言）。
- tsc 0 錯；相關 Suite 通過；未跑全套，未實機看畫面。

套用順序：接在 sortie-age-15-1228b 之後（底 38041ad093）。全套 23329 過／2 紅（舊成親測試未打黃巾就換年、框圖缺檔）；修好該測試後只重跑 AdultHousehold 11/11。
