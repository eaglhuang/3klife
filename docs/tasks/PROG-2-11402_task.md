---
id: PROG-2-11402
title: 結業典禮與外出／療養選單純資料模型（ceremonyview）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-09T17:40:00+08:00
doc_id: pending
---

# PROG-2-11402 結業典禮與外出／療養選單純資料模型

## 依據
- 畫面稿：academy-flow-1209 的 72-graduation-ceremony、18-外出、19-療養。
- 成績單規則：#3654（AcademyReportCards）；出遊療養規則：G15（AcademyOutingRecuperate）。

## 範圍
- `assets/scripts/core/systems/nurture/AcademyCeremonyViewModel.ts`：結業典禮資料（評級、五維條、稱號、一行簡述、成績單）。
- `assets/scripts/core/systems/nurture/AcademyOutingMenuViewModel.ts`：外出／療養選單資料（本季剩餘次數、四個去處、療養可否）。
- `tests/AcademyCeremonyViewModel.test.ts`：純模型測試與四語系 key 檢查。
- `assets/resources/i18n/{zh-TW,zh-CN,en,ja}.json`：只新增 `ui.academy.ceremony.*` 與 `ui.academy.outingmenu.*`。

## 不做
- 不改引擎（AcademyTrainingEngine）、AcademyFlowView／Controller、LobbyScene、GameSession。
- 不接畫面；接點留給後續卡。

## 驗收
- `tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- 針對性測試通過；compute-gate quick 通過；CI 全綠後合併。

## 待裁定
- 外出四個去處對應：市＝market、書＝teahouse、郊＝hill、與教官同行＝garden（暫定，需企劃確認）。
- 稱號「才高」暫以天賦覺醒過為條件（畫面稿 57）。

## notes
- 狀態：完成（純模型與四語系 key；畫面接點待後續卡）。
- 驗證：tsc 0 錯；針對性測試 10 項通過；compute-gate quick 5/5；standard 僅缺 .meta，已依裁定由兄弟檔複製換 uuid 補上；全量 run-cli 本機因 sparse 工作樹缺圖檔有 17 項失敗（與本變更無關），CI run-cli 通過。
- 日文同字條目超過白名單時已改寫 7 筆日文用字。
