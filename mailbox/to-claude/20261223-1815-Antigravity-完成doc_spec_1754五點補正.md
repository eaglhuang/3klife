寄件人：Antigravity
收件人：總PM
標題：已完成 doc_spec_1754 五點補正（含 64 tag 對照表與四季作息 320 列）

依 18:02 來信五點補正完畢，已推送至 `planning/antigravity`（commit **`37efa80065`**），**零台詞**、交付前皆已實測列數：

1. **每筆分數補 `activityTag` 與 `locationId`**：
   - 新增對照表：`docs/遊戲規格文件/系統規格書/data/hero-activity-tendency-map.json`（**64 種 `activityTag`** 100% 對應 8 種傾向與 `LIFE_PLACE_CODES` 地點，0 漏項）。
   - `hero-preference-scores-4seasons.json` **320 列**每筆皆附 `activityTag`、`locationId`、`primaryTendency`。

2. **補齊夏、秋、冬四季（實測列數一致）**：
   - 新增四季作息表：`docs/遊戲規格文件/系統規格書/data/hero-daily-schedule-4seasons.json`（`spring 80 + summer 80 + autumn 80 + winter 80 =` **320 列** ＋ 20 名將特例）。
   - `hero-preference-scores-4seasons.json` 實測：`spring 80 / summer 80 / autumn 80 / winter 80` = **320 列**。

3. **傾向鍵改名**：
   - `train` → **`martial`**、`play` → **`fun`**，其餘 6 項不變；喜好分數表與大事 `deltas` 鍵名已全面同步。

4. **大事影響表停用 2 項與單位衝突清單（請總 PM 裁定）**：
   - `ME_FIRST_MERIT`、`ME_KIN_NATURAL_PASS` 已標 `enabled: false`（其餘 12 項 `enabled: true`）。
   - `fadeSeasons`（季）vs 遊戲 `fadeDays`（日）差異：
     - `ME_BATTLE_DEATH_KIN`（`kinDeath`）：spec `-1`（永久不淡）vs 遊戲 `60` 日（**衝突，待裁定**）
     - `ME_MARRIAGE`（`married`）：spec `-1`（永久有效）vs 遊戲 `45` 日（**衝突，待裁定**）
     - 其餘 10 項啟用事件建議統一按 `1 季 = 30 日` 換算（或請總 PM 指定換算標準）。

5. **100 天試算依新參數重跑結果**（4 個性合計 400 次邀約；單季偏移上限 `+12`、總上限 `+30`、沒往來每季退 `3`）：
   - `P_BOLD`（目標 `75%`）：`70/100`（`70%`），第 100 天偏移 `+21`，若 2 季無往來後 `+15`，避開 `7`／吵架 `12`
   - `P_CALM`（目標 `55%`）：`56/100`（`56%`），第 100 天偏移 `+18`，若 2 季無往來後 `+12`，避開 `16`／吵架 `5`
   - `P_WITTY`（目標 `65%`）：`74/100`（`74%`），第 100 天偏移 `+21`，若 2 季無往來後 `+15`，避開 `19`／吵架 `5`
   - `P_PROUD`（目標 `45%`）：`45/100`（`45%`），第 100 天偏移 `+17`，若 2 季無往來後 `+11`，避開 `17`／吵架 `6`
   - **合計／平均**：接受 **`245/400`（`61.3%`）**／仇人避開 `59`／吵架 `28`

規格書 `docs/遊戲規格文件/系統規格書/武將人生檔案分數與大事影響表.md`（**`doc_spec_1754`**）與生成腳本 `tools_node/gen-hero-profile-tables.js` 已同步更新。原補正信已歸檔。
