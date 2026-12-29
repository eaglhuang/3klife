# 首戰後城市兵源變 0（只附重現與測試，不改程式；由總PM 交戰場組定）

## 公開版觀察（第65版，橫屏 1280×720，全新存檔）
1. 開局打到第1年秋，出征「黃巾城郊」。出兵上限被保底墊到 5000（城市兵源上限 3000），免費重打後打贏。
2. 戰後城市兵源 0。存檔證據：同資料夾 stuck-save.json 的 military：cityTroops 0、cityTroopsCap 3000、woundedCamp 1800。
3. 這一場公開版的實際戰損數字沒有記下；下面的 3000／2000 是測試用例的數字。

## 紅測試
補丁：docs/patches/sortie-pad-redtest-r56.patch（只新增 tests/SortiePadTroopsNotCharged.test.ts，目前是紅的，修好前不要併進整套）。

## 結論
推測成立：墊的兵會被扣城市兵源。結算帳本（finishSortie）算對，實際入帳（GameSession）扣全部戰損。

## 程式位置
- 保底墊兵：SortieDeploy.ts:486-487（guaranteedTroops，poolMax 墊到 tutorialSortiePoolMin=5000）
- 結算帳本：SortieDeploy.ts:868 cityTroopsAfter 已扣掉保底那一份（對）
- 實際入帳：GameSession.ts:14161-14168，`applySortieResult(this._military, sortieCost)` 只用 lostTroops（全部戰損，錯）
- 扣減：MilitaryReserve.ts:64-70 直接扣 lostTroops
- 第 1 年敗戰上限 30%：CommandSortieLoss.ts 135-143（先套上限，再算保底）

## 紅測試
tests/SortiePadTroopsNotCharged.test.ts（3 案，真 GameSession.recordBattle + 真 createSortieState/applyDeploy/retireUnit/finishSortie）

| 案 | 戰損（帳本） | 修前實際城市兵源 | 應有 | 修前扣 | 應扣 |
|---|---|---|---|---|---|
| 打贏 | 3000 | 0 | 2000 | 3000 | 1000 |
| 打輸（第 1 年） | 2400（上限 900） | 2100 | 3000 | 900 | 0 |
| 免費重打：敗場 | 3000 | 3000 | 3000 | 0（綠） | 0 |
| 免費重打後打贏 | 3000 | 0 | 2000 | 3000 | 1000 |

- 第 1 案的帳本 cityTroopsAfter=2000（正確），實際入帳 0。結算面板顯示 3000→2000，大廳卻是 0，兩者不一致。這就是「大廳顯示 0」的原因。
- 第 1 案前段的帳本斷言（poolMax 5000、戰損 3000、cityTroopsAfter 2000）都綠。

## 假設
1. 戰損先扣保底那一份（pad-first），與 finishSortie 的 cityTroopsAfter 同一假設。超過保底（2000）的戰損才從城市扣。
2. 第 1 年敗戰：先套 30% 損兵上限（3000×0.3=900），再扣保底。
3. 每隊步兵 500 兵（INFANTRY，測試用），共 10 隊 = 5000，城市 3000，墊 2000。
4. 免費重打只套用在 yellow-turban-outskirts（FIRST_YEAR_STORY_STAGE_ID）且 firstYearRework 開啟。敗場不扣任何東西，與 GameSession 現行行為一致。

## 最小修法（建議，未套用）
- SortieDeploy.ts:~862-868：finishSortie 回傳的 SortieSummary 加 `guaranteedTroops`（SortieSummary 介面加可選欄位，return 時帶 finalState.guaranteedTroops）。
- GameSession.ts:14161-14168：城市扣減改為 `max(0, 套完上限後的 lost − guaranteedTroops)`，再丟進 applySortieResult。上限先套、保底後扣。
- 注意：GameSession.ts:~14170 `woundedSent = splitLostTroops(lostTroopsApplied).wounded` 仍把墊兵的傷兵送進傷兵營。這是另一個潛在問題，本次未驗證、未修。
