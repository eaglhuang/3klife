# 戰鬥回歸：131458dc39 對 235f2a6e09（開關全關）

範圍：基準 131458dc39 對 origin/cloud/v66-r38 的 235f2a6e09。兩邊唯讀，未改遊戲程式。
腳本：tools_node/cloud-sim/battle-regress-131458-235f2a6e09.ts（用 `--project tsconfig.test.json` 執行，見檔頭）。
名冊：roster-strong.json（同兩邊、同種子 20261227 起）。

## 1. 覆蓋與結果（84 場，逐場同腳本、同輸入）

| 類別 | 場數 | 全一致（勝負／回合／殘存／RC／結算） | HP 總和一致 | 結算一致 |
|---|---|---|---|---|
| 攻（slow／guided／auto，4 關，每組 3 場） | 36 | 33 | 36 | 33 |
| 守城（我方守，defense-tier-1～3，guided／auto，每組 4 場） | 24 | 10 | 24 | 10 |
| 撤退（guided／auto，第 3 回合鳴金，3 關，每組 4 場） | 24 | 24 | 24 | 24 |
| 合計 | 84 | 67 | 84 | 67 |

- 控制組：基準 A 同提交重跑，84/84 場與 A 完全相同，表示量具內無非確定性。
- 不一致 17 場全部來自同一處（見 §2）。

## 2. 不一致來源（17 場）

- 範圍：攻 3 場、守城 14 場，皆為 player-win；撤退 0 場。
- 差異：只在戰後戰績欄位 `roster.N.battleRecord.draws` 與 `battleRecord.merit`（recordBattle 回傳值中 `entries.N.record` 同）。全存檔逐欄比，無其他欄位差異。
- A（131458）：merit 為 NaN（JSON 寫成 null），draws 缺。B（235f2a6e09）：draws 0、merit 10。
- 來源：提交 ec4553b967 `fix: battle record merit no longer becomes empty`（core/systems/BattleRoster.ts）。舊寫法 `g.battleRecord ?? {…}` 遇到只有部分欄位的戰績（單挑或委任先建的）不會補預設值，功勳算成 NaN。
- 判定：修錯。A 的 NaN 是既有缺陷，B 的 0／10 為預期值。未發現其他意外差異。

## 3. 戰後結算（recordBattle，固定種子 GameSession）

- 每場比 recordBattle 前後 createSnapshot（固定時間 0）的全存檔雜湊與回傳值雜湊。
- 結算確實有寫入（非空跑）：roster、military.food、itemAcquisitionLog、itemMeta.ledger、dynamicRelations、friendships 等在 84 場中都有變動。
- 經驗與金糧：以 roster 與 military.food 逐欄比，84 場一致（除 §2）。
- 掉落：itemAcquisitionLog 與 itemMeta.ledger 逐欄比，一致。
- 好感與關係：dynamicRelations 逐欄比，一致。
- 俘虜：未覆蓋。84 場都沒有擒獲，prison 欄位未變。
- 未覆蓋：戰績表現（擊殺、傷害，由 UI 橋接層持有的 BattlePerformanceTracker）與勝利獎勵（victoryGrant）以空值傳入，兩邊同輸入。
- 單挑結果與敵將擒獲取自 BattleController（與 UI 橋接層相同來源）；出征結算用 finishSortie。

## 4. 結算頁 BattleResult*（4 檔逐檔讀 diff）

- BattleResultLayout.ts：新增明細頁版面與「明細」鈕，只在有 details 時出現。
- BattleResultModel.ts：新增 details、detailsText 欄位。預設字串「明細」「這場的明細」寫死在 Model，正常路徑由 Wire 翻譯後傳入，不會落到預設值。
- BattleResultPage.ts：明細頁的捲動清單，以及戰後非同步行的 appendDetails。
- BattleResultWire.ts：傳入 details，並加 tr() 翻譯取值。
- 開關：BATTLE_RESULT_SWITCH.enabled 在兩個提交都是 true，新戰果頁本來就開（直屏）。
- 不開開關就會變的顯示：ResultPopupComposite 在 B 把 details 傳進新頁，而 BattleUIBridge 的 details 永遠含戰報列（recap），所以直屏每場結算都會多出「明細」鈕。這是 B 獨有、無開關的可見變化。
- 另：ResultPopupComposite.show() 的開窗流程有重排（_openHost 前移），無開關，本次未實機驗證。
- 數字格式與排版常數：diff 中無變動，除新增的明細區塊。
- 結論：四檔的非開關變化是「明細」鈕與明細頁。本次未跑畫面（headless），UI 結論來自讀 diff。

## 5. 產出與限制

- 原始輸出與逐場差異：scratch/battle-regress-131458-235f2a6e09/（diff.txt、raw-A.txt、raw-B.txt、raw-A2.txt）。
- 結算欄位 dump 未留存（約 64 MB，重跑即得）。
- 外層須用 `--project tsconfig.test.json`（tsconfig.json 會 extends 缺少的 temp/tsconfig.cocos.json）。
- 不推送。
