# 穩定性測試：種子 11～20（cloud/v66-r36）

底 `edeaea6abb`（cloud/v66-r36）。量具為 cloud/E-proto 的 `dc-79-cloud-sim`，每種子 10 年（40 季），`TEN_FY=1`（種子 15 為舊流程 `TEN_FY=0`）。種子 11～13 用全部開關關閉（`TEN_FLAGS=off`），14～20 用 E 報告的預設全開。

## 量具修正（只動 tools_node/cloud-sim，未改遊戲程式）
1. season 關卡確認窗在假節點上丟 `parent.getComponent is not a function`，節點殼補上 `getComponent`。
2. `ConfirmModal` 攔截的 require 路徑少一層 `../`，攔截沒生效，改為 `../../assets/...`。
3. 新增 `TEN_FLAGS=off`：全部開關關閉（公開版對照）。

## 結果（種子 11～20 皆跑完 10 年）

| 種子 | 開關 | 走完 | 存讀差異的年 | 結論 |
|---|---|---|---|---|
| 11 | 關 | 是 | 1,2,3,4 | 失敗（同名卡） |
| 12 | 關 | 是 | 3,6,8,9 | 失敗（同名卡） |
| 13 | 關 | 是 | 2,3,4,5,7,8,10 | 失敗（同名卡＋疑似重複升星） |
| 14 | 開 | 是 | 1,2,3,4,6,7,8,10 | 失敗（同名卡） |
| 15 | 開（舊流程） | 是 | 1～7,10 | 失敗（同名卡＋子嗣 mentorIds） |
| 16 | 開 | 是 | 2,3,5～9 | 失敗（同名卡） |
| 17 | 開 | 是 | 3,4,6,8,9 | 失敗（同名卡） |
| 18 | 開 | 是 | 2,4,5,8,9,10 | 失敗（同名卡） |
| 19 | 開 | 是 | 2,3,4,7,8,9,10 | 失敗（同名卡） |
| 20 | 開 | 是 | 2,4,5,8,9,10 | 失敗（同名卡） |

通過的項目（全部種子）：沒有卡住／超時、沒有遊戲例外、沒有 NaN／負數／∞、沒有武將重複或消失、沒有一人兩職或一人多馬、沒有監獄重複。

## 發現的錯
1. **讀回後同名卡被自動升星（存讀不一致）**：種子 11～20 每一個都有。條件：抽到同名卡後、還沒在跳窗選「升星／復生」就存檔。讀回時 `starUpCards` 1→0，並出現 `bloodlineUltimate {stageCap:2, stageCurrent:1}`。與 E 報告第 2 點相同（註解寫明是刻意的，但存讀前後不同）。重現：`TEN_SEED=12 TEN_FY=1 TEN_YEARS=10`（`TEN_FLAGS=off`），看 Y3 的 `hua-man`。
2. **疑似重複升星**：種子 13，Y8，`zhang-nan` 讀回後 `starUpCards` 2→0 且 `bloodlineUltimate.stageCap` 2→3，一次消耗兩張。需確認是否同一張卡被重複結算。重現：`TEN_SEED=13 TEN_FY=1 TEN_YEARS=10`（`TEN_FLAGS=off`），看 Y8 的 `zhang-nan`。
3. **子嗣 mentorIds 存讀不一致（一次）**：種子 15，Y1，`child_starter_seedling.mentorIds` 存檔前 undefined、讀回後 `["wei-yan"]`。與 E 報告第 3 點同類（E 為種子 5）。重現：`TEN_SEED=15 TEN_FY=0 TEN_YEARS=10`，看 Y1。

## 存檔大小（存檔快照 JSON 長度，非磁碟位元組）
第 1 年約 143～175KB；第 5 年約 384～437KB；第 10 年約 607～717KB。線性成長，與 E 報告一致（主要是 gachaMentorJournal、journalEntries、generalMind、roster 持續增加，沒有上限）。

## 備註
- 只做執行與整理，沒有推送、沒有改遊戲程式。量具修正留在 worktree 未提交，差異另存於 scratchpad 的 dc79-r36-harness.diff。
- 同名卡自動升星是否為預期行為需由您裁定；若為預期，這 10 個種子的存讀差異都可歸於此，只剩 #2 與 #3 需查。
