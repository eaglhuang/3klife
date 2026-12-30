---
id: PROG-2-11933
title: 補齊 6 個奧義特效的 cameraShake 設定並加資料檢查測試
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T12:50:00+08:00
doc_id: doc_task_11933
---

# PROG-2-11933 奧義鏡頭震動資料補齊

## 做法
- `assets/resources/data/vfx-effects.json` 為 6 個缺少 cameraShake 的奧義補上設定（輕中重範圍內）。
- 新增 `tests/UltCameraShakeData.test.ts`：每個奧義都有 cameraShake、strength／duration 為正數且在範圍內、奧義數量非零。

## notes
- tsc 0、相關測試通過、compute-gate quick 通過。
