# r66 年二信跨版本補驗（服務層）

## 結論

- 在 r66 載入 B2 第3年春存檔後，先呼叫 `loadBloodlineRuleTables` 再觸發 `YEAR2_LETTER_spring_a`、`YEAR2_LETTER_summer_a`，兩筆都回 `completed`。
- 存檔後切 r65 讀入再存，切回 r66 讀入，三段 `seen` 完全相同，新增的兩筆都在。
- 獎勵計數全程 12 筆，與樣本相同，未重發。
- r65 段讀存正常，未崩潰。
- 對照組（不呼叫 `loadBloodlineRuleTables`）：兩個劇本都回 `STORY_NOT_FOUND`（E340），`seen` 不新增。

## 底

- r66 = `9fb77914b6cb37ddd24006de9332071a2d4ed3e9`（工作樹 r105-wt-r66，status 0 行）
- r65 = `91ee303954606e800b0fb2f4f18e082df7130c89`（工作樹 r105-wt-r65，status 0 行）
- 樣本：B2 第3年春存檔（288f7151），取出到 /dev/shm，未進任何報告。
- node_modules 以 `cp -al` 硬連結自 cs-onoff-wt。

## 步驟與數字

| 段 | 版本 | 動作 | seen 鍵數 | itemAcquisitionLog | salaryLedger |
|---|---|---|---|---|---|
| 樣本 | — | 原始存檔 | 1 | 12 | 3 鍵 |
| A | r66 | 讀入 → loadBloodlineRuleTables → 兩次 trigger → 存 | 3（含兩筆新增） | 12 | 3 鍵 |
| B | r65 | 讀入 → 存 | 3 | 12 | 3 鍵 |
| C | r66 | 讀入（只讀） | 3 | 12 | 3 鍵 |

- `loadBloodlineRuleTables` 回傳 `undefined`（無例外）。
- `story.trigger YEAR2_LETTER_spring_a`：ok，status `completed`，replayed false。
- `story.trigger YEAR2_LETTER_summer_a`：ok，status `completed`，replayed false。
- 比對：A、B、C 的 `storyMeta.seen` 逐項相同（含 at、count、choice）。itemAcquisitionLog 三段相同且與樣本逐項相同。salaryLedger 三段相同。
- C 段讀入不改寫主檔。

## 對照組（r66，不呼叫 loadBloodlineRuleTables）

- `YEAR2_LETTER_spring_a`：E340 `STORY_NOT_FOUND`。
- `YEAR2_LETTER_summer_a`：E340 `STORY_NOT_FOUND`。
- seen 維持 1 鍵，未新增；itemAcquisitionLog 12 筆。

## 判準結果

- seen 三段相同，新增兩筆都在：綠。
- 獎勵計數不變（樣本 12 → A/B/C 皆 12）：綠。
- r65 段不因未知欄位崩潰：綠（load、save 皆完成）。
- 對照組：觸發回 STORY_NOT_FOUND，符合預期。

## 限制

- 測試環境無 IndexedDB，SyncManager 回退 legacy，log 有一行 ReferenceError，非致命。
- 存檔後端為 MemoryStorageAdapter（經 createSaveStorageAdapter 覆寫），不是真實 IndexedDB。
- 讀寫走 GameSession.load／save，底層為服務層存檔閘道（save.load／save.full 命令），未直接呼叫 api 的 save 命令。
- 只跑一份樣本、每段一次，未做多輪重複。
- 腳本在 /dev/shm，用完即刪；產物不含腳本內容。
- 注意：`r66-year2-cross.out.txt` 原為停手紀錄，已被本次覆寫（見下方「產物」）。原檔未追蹤於 git，無法還原。
