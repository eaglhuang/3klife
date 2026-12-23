---
id: PROG-2-12779
title: 人物小傳資料層（熟悉度分級＋純函式，不做畫面）
status: done
owner: ClaudeCode_claude-opus-5-6
created_by_agent: ClaudeCode_claude-opus-5-6
started_by_agent: ClaudeCode_claude-opus-5-6
started_at: 2026-12-23T18:50:00+08:00
---

# PROG-2-12779 人物小傳資料層

## 依據
- 側邊筆記：人物小傳-資料介面-1223.md（熟悉度分級表、算法建議皆暫定）。

## 範圍
- 新增 `assets/scripts/shared/LifeBiographyView.ts`（純函式，唯讀既有存檔介面）。
- 新增 `tests/LifeBiographyView.test.ts`。
- 不新增存檔欄位、不寫存檔、不做畫面、不改四語 JSON。
- 熟悉度不引用 favor／stayMinutes（LordDeedsStore 守門測試禁止）。

## 驗收
- 各級可見性、沒有資料時、決定性掃描、IterableSpreadGuard 皆通過（單檔測試）。

## 結果
- 新增 shared/LifeBiographyView.ts（buildLifeBiography、familiarityLevel、BIO_LEVEL_RULES、BIO_SECTION_MIN_LEVEL）。
- 測試 tests/LifeBiographyView.test.ts：15 項全過（單檔 run-tests.sh）。
- 熟悉度未用停留與喜愛度（LordDeedsStore 守門）；門檻與分段均暫定。
