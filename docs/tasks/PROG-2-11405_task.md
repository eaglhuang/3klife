---
task_id: PROG-2-11405
status: done
started_at: 2026-12-09T17:40:00+08:00
started_by_agent: ClaudeCode_claude-haiku-5-5
lock_status: locked (ClaudeCode_claude-haiku-5-5, 2026-12-09)
---

# [PROG-2-11405] 結業因子抽取與天賦覺醒檢視模型（factorview）

## 範圍
- 畫面稿：74-graduation-factor-draw（結業因子抽取）、75-talent-awakening（天賦覺醒）。
- 新增純函式檢視模型 `core/systems/nurture/AcademyFactorDrawView.ts`：把結業因子（#3627 寫回 `general.academyGraduationFactors`）轉成藍／紅／綠牌（星等、對象、寫回說明）、三步演出資料，以及天賦覺醒一行文字（#3575 `talentAwakenEffect`）。
- 文字鍵前綴 `ui.academy.factordraw.*`（只新增，四語系主檔各 21 鍵）。
- 測試：`tests/AcademyFactorDrawView.test.ts`。

## 不做（界線）
- 不改引擎、AcademyFlowView／Controller、AcademyGraduation.ts、LobbyScene、GameSession。
- 接線點由後續卡處理（見 notes）。

## 驗證
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- 針對性測試 AcademyFactorDrawView（本機）。
- compute-gate quick。

## notes
- 2026-12-09 | 狀態: done | 驗證: tsc 0、compute-gate quick 5/5、AcademyFactorDrawView 11/11、AcademyGraduationFactors 全過 | 變更: 檢視模型＋四語系 ui.academy.factordraw.* 21 鍵＋測試 | 鎖: 本工作樹 claude-haiku/factorview-1209 上鎖後解鎖。
- 畫面稿與資料模型的不一致（待 PM 裁定）：稿面寫紅＝文官適性、綠＝天賦；資料模型 G09 為紅＝壽命、綠＝戰法種子。本模型依資料模型，未採稿面說明。
