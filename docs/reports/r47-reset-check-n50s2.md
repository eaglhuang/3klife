# r47 重置前後玩家城逐城比對（N50-s2，種子 2，重置季 48）

## 結論
- 城主：44 座玩家城，重置前後城主皆為 player，逐城相同。
- 守軍：未結案。WorldCity.garrison 對玩家城恆為 0，比對是 0 對 0，沒有實質檢驗。
- 玩家守軍實際儲存在 military.cityTroops（總兵池，兩季皆為 3000，cap 3000），不分城。逐城守軍比對無法做，需改比總兵池。

## 證據
- 呼叫點：_tickEraShift（GameSession.ts:7284）→ _resetWorldTruth（:7367）→ _restorePlayerCities（:7331，寫回）。本次無重排。
- _resetWorldTruth 呼叫 clearedWorldSave，worldCities 清為 {}（WorldTruthSave.ts:147）。_restorePlayerCities 寫回重排前玩家城（含 garrison，原值為 0）。兩函式都不碰 military。
- 季 48 同季守軍變動（worldCities 總和，HOOK 行）：_tickWorldLords -1105；_resetWorldTruth -12240；_restorePlayerCities +11390；整季 -1955；出征 wei -1350、dongzhuo -700。
- 注意：快照玩家城數為 50（季 50、60 快照），跑出的比對為 44。兩者差異來源未查明。

## 原始資料
- 比對與 HOOK 行：out7/reset-n50s2-cmp.txt（本地，248 行，RESET-CMP 44 行全部相同=Y，HOOK 204 行）；sha1 c42be296dd6502e1f1045f8e3fe0c6dc3a544869。
- 完整 stdout：out7/reset-n50s2.txt（本地）。
- hook 補丁：docs/patches/erawipe-r47-tool4.diff。

## 未完成
- 未逐一 hook war 損耗等季內子步驟。
- 未比對 military.cityTroops 於重置前後（需另跑量測）。
- 44 與 50 城差異未解。
