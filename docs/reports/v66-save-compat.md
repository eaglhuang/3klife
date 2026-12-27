**不擋**（存檔相容範圍內沒發現掉資料、讀檔失敗、卡住或舊版洗壞存檔；無 Cocos 引擎、無真機／瀏覽器）
目標 v66=`d8b852c13e`；上一版 v65=`d485a21e5e`。v65↔v66 的 `PlayerSaveService.ts`、`BattleResume.ts` 沒改，SAVE_VERSION 1.3.0、RULE_VER 47 相同（讀碼）。

## 結果（皆實跑：真 GameSession，儲存用記憶體模擬 IndexedDB／localStorage）
| 項目 | 樣本 | 結果 |
|---|---|---|
| (1) v64 檔 → v66 | 10 份 | 全部讀入成功；名冊、虎符、道具、靈玉、裝備、領地不掉；存再讀 0 差異；續玩 4 季 0 錯、不卡 |
| (2) v65 檔 → v66 | 10 份 | 同上全過。v65 檔＝v64 檔經 v65 讀寫並續玩 4 季後產生（含 lastBattleClaimId、lineage、salaryLedger、pendingLifespanDeaths；assets 檔含虎符 3、裝備列 5、領地 3） |
| (3) v66 檔 → v65 重開（等同快取舊版） | 10 份 | 讀入成功，寫回磁碟差異 0（savedAt 除外） |
| (3) v65 舊分頁先開著，v66 寫過後 v65 再存 | 10 份 | 被版本戳擋下（staleTab、E190），磁碟與名冊快取未變 |
| (3) v65 寫回後續玩 4 季，再回 v66 續玩 4 季 | y1-spring、assets | 0 錯，新值仍在 |
| 戰鬥接續 v65→v66、v66→v65、v66→v66 | y3、y10 | 打 2 回合中斷後可接，戰場指紋一致，打完結算，暫存清掉 |

## 逐欄差異
- v64→v66：與上一輪 v64→v65 的差異檔逐行相同（savedAt、commandOutbox 除外）。趙雲由少年值補成年值（hp 1292→1722、各適性升一級，只增不減）；舊檔缺 lineage 補空物件；空的 pendingLifespanDeaths、salaryLedger.warned 省略；resources 只是鍵順序。
- v65→v66：沒有實質差異，只有上述快照比對假差異與空欄省略。

## v66 新寫入的值：v65 寫回後是否還在
v66 沒有新增存檔欄位。新的只有既有欄位裡的值，腳本用 v66 寫入後過 v65 檢查：
- `storyMeta.seen`：`YEAR2_LETTER_*`（第二年回信）、`SEASON_STORY_audit_child_*`、`SEASON_STORY_child_look_*`——**在**。
- `firstMeetGeneralIds` 的 `talk3:<武將>` 記號——**在**。
- 回信與兩種劇情卡的資料開關預設關（讀碼），公開版正常玩不會寫出。

## 提醒（不擋）
1. v65 舊分頁回大廳會丟掉 v66 分頁的戰鬥接續暫存。位置：v65 `battle/views/BattleResumeSession.ts` 的 `lobbyBattleResumeCore.load()` 沒查舊分頁。重現（實跑）：v65 分頁開著 → localStorage 放入 v66 中斷的暫存 → 舊分頁 check() 回 rejected/save-changed，暫存被清。只影響「打到一半的那場」，正式存檔不受影響。v66 同情境保留暫存（已修），已公開的 v65 無法回頭改，不需再動 v66。
2. 讀碼：v66 起每日補助、月卡、祠堂供奉只認「比上次晚的日期」（`systems/DailySubsidy.ts:48`、`MonthlyCard.ts:58`、`GameSession.canClaimShrineOffering`）。曾把裝置時間調到未來領過的舊檔，要等到那天之後才能再領。看起來是刻意防改時間。

## 沒有涵蓋
- 引擎畫面、真機／瀏覽器的 IndexedDB、快取更新流程；自動玩有替身捷徑（彈窗、戰鬥代打）。
- 戰鬥接續用腳本組的一場（第一個一般關），沒測單挑中途、極速決戰、再戰、守城的接續。
- 本輪沒建 v64 工作樹：v64 存檔沿用上一輪 10 份；v66 檔退回 v64 開沒測。

## 重跑
`out/v66/upgrade.sh <目標提交> [up64 mk65 up65 back resume]`（省略步驟＝全部，約 10 分鐘，一次一個行程，跑完移除工作樹）。紀錄：run.log（其中 back 段是腳本首版錯誤，以 run2.log 為準；resume 段同）、diff/。log 裡「v64 讀 v65」是沿用的舊標籤，實為 v65 讀 v66。
