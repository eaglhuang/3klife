# v67 學府上課讀檔後不可再記城市經驗（草稿，未核准併入）

狀態：v67 草稿，**未核准併入**。只含會紅的測試與分析，沒有實作。
工作樹基準 `74213adcc`。紅測試檔 `tests/AcademyR67Replay.test.ts` 已本地提交（c4b4d8b9e），未推送。

## 問題

- 去重 Set `_academyLessonsCounted`（GameSession.ts 約 1341 行宣告，`_setAcademyRecord` 清空，`recordAcademyLesson` 約 12262 行使用）只在記憶體。
- 讀檔換新 instance 後 Set 為空，同一堂（childId＋completedTurn）再通知時會再記一次城市經驗。

## 測試結果（TS_NODE_TRANSPILE_ONLY 跑）

| 案例 | 內容 | 結果 |
|---|---|---|
| (a) | 同 instance 同一堂兩次，只 +1 | PASS |
| (b) | 存檔→新 instance→同一堂再記，不應增加 | FAIL（會再 +1，預期紅） |
| (c) | 換一堂（不同回合）讀檔後照記 +1 | PASS |
| (d) | 舊存檔（刪 cityExtra／cityDev）：第一次記一次 PASS；讀檔後同一堂不應再記 | FAIL（會再 +1，預期紅） |

守門：`npx tsc -p tsconfig.test.json --noEmit` 0 錯；IterableSpreadGuard、I18nMissingKeys、UiSelfDrawGuard 皆 exit 0。

備註：派工單指定的 `tests/CityExpR46Money.test.ts` 在本工作樹不存在，測試風格改照 `tests/CityAcademyLesson.test.ts`。

## 可能修法（分析，不實作）

限制：`cityDev` 的同季計數器（`@` 段）只保留當季，且 key 是「人」不是「堂」，無法從既有資料推出「這堂是否已記」。

1. **不動存檔格式，只靠 `_academyRecord`**：不可行。`PersistedAcademyRecord.committed.currentTurn` 只反映目前進度，無法證明上一堂已記過。
2. **把「最後已記的一堂」放進既有 `cityExtra`（不新增頂層）**：欄位名建議 `academyLessonMark`，字串 `"${childId}|${completedTurn}"`，每位子嗣只留最後一筆。寫入於 `recordAcademyLesson` 記一次時同步寫入；讀入於 `applySnapshot` 時種回 Set。
   - 舊存檔行為：沒有該欄位，Set 為空。若舊檔當下那一堂已記過，升級後第一次通知會再記一次。緩解：舊檔沒有 mark 時，把目前這堂的 key 先種進 Set，代價是該堂若真沒記過會漏記一次。需總PM裁決取捨。
   - 旗標關閉：不寫欄位（與 cityDev 一致）。
3. **把 mark 放進 `PersistedAcademyRecord`**：語意最乾淨，但屬學府紀錄 schema 變更，不在「只動 cityExtra」範圍，需另案核准。

## 未決事項

- 去重範圍：每子嗣最後一筆，或整學期的集合？
- 舊存檔的漏記／重記取捨（見 2 的緩解）。
- 是否允許 `cityExtra` 承載學府去重（目前 cityExtra 是城市資料）。
