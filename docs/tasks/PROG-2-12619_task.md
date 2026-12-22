---
id: PROG-2-12619
title: 教官卡抽卡服務（交易式扣款、需確認、碎片升星設定，預設關閉）
status: done
owner: ClaudeCode_sonnet-5-5
created_by_agent: ClaudeCode_sonnet-5-5
started_by_agent: ClaudeCode_sonnet-5-5
started_at: 2026-12-22T10:40:00+08:00
completed_at: 2026-12-22T11:20:00+08:00
doc_id: pending
---

# PROG-2-12619 教官卡抽卡服務

## 依據
PROG-2-12615（#5218）規格 §7、§10 第 3 步。使用者已裁定：教官券優先、靈玉補、天井 50、重複升星至 5、滿星轉碎片、碎片只補升星、靈玉只買抽數。

## 變更
- 新增 `assets/scripts/core/gacha/InstructorGachaService.ts`（純邏輯、預設關閉、含記憶體實作）、`tests/InstructorGachaService.test.ts`。
- `instructor-gacha-rules.json` 加可空欄位 `star.shardsToUpgrade`（null＝未開放，數字待定）。

## notes
- 狀態: 完成（服務與測試）。未接進正式抽卡；接線步驟與需要的存檔欄位寫在 PR 內文。
- 待定: 升一星要幾碎片、一抽靈玉價格（150 為占位）。
