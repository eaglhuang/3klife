# SaveLoadFlowRegression 偶發紅：結論＝測試問題（非存檔漏欄位）
底：1c751e7f6d。

## 原因
- GameSession.ts:2977 `_noteLordBond` 寫 `atSec = floor(Date.now()/1000)`；LordDeedsStore.ts record() 存成分鐘（lordDeeds、lordSum 的首末分）與 UTC 日（lordSum 的最近日/連續天數）。
- tests/SaveLoadFlowRegression.test.ts:90-94 續玩是 a 打完整輪才輪到 b；兩次 recordBattle 之間跨過分鐘線，就只有這兩欄分歧（與觀察相符）。
- 「每次 Date.now 跳 1 秒」多半不跨分鐘線，固定時間不會跨，真實時間機率約「兩次間隔毫秒/60000」，所以很難撞到。

## 重現（確定性）
把 out/flaky/ZzZ_run.ts 放進 tests/，用 test:unit 同樣的 ts-node 參數執行，`ZMODE=min`（b 打 stage-3 前時鐘 +60 秒）或 `ZMODE=day`（+1 天）。
結果：原測試紅「續玩後有欄位分歧：lordDeeds,lordSum」；`ZMODE=sec`（+1 秒、不跨分鐘）綠。
差異內容：deeds.b `...by2` 對 `...by2M1`；sum.b 最後分 `huf80` 對 `huf81`；跨日時連續天數 `1|1` 對 `2|2`。

## 修法（fix.patch，只改測試，斷言不動）
續玩迴圈期間固定 Date.now，finally 還原。套用後 sec/min/day/real 四種全綠；未套用時 min 紅。只跑了本套件，未跑全測。

## 寫入點讀到的狀態
- 進存檔：_lordDeeds（明細、總結、字典）、季數、名冊、傭兵。
- 不進存檔：Date.now（本次原因）；_lordBondMiss/_lifeGrudgeMiss（只除錯計數）；_lifeSeeds（非同步載入，本路徑不影響這兩欄的內容）。
- 2969 recordLifeEncounters、4113-4182 寫的是人生檔案段（寫進 _lordDeeds 同一物件），不讀牆上時間。
- 遊戲本身記牆上時間是刻意設計（註解明寫），不需改產品碼。
