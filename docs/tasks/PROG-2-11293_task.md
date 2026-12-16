---
id: PROG-2-11293
title: 內政成果演出畫面接線（DomesticOutcomeView）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-09T10:30:00+08:00
doc_id: pending
---

# PROG-2-11293 內政成果演出畫面接線

## 依據
- PROG-2-11244 已合併 `DomesticOutcomePlayback.ts`（純邏輯）與 `takeOutcomeCue()`，但尚未接到畫面。
- 使用者原話：「點完也應該要播放一段插圖跟動態 UI 特效，代表獲得什麼數值成長或者有什麼效果反饋」。

## 範圍
- `assets/scripts/ui/core/DomesticOutcomeRun.ts`（新）：演出時鐘的純邏輯（開始、推進、略過、減少動態），不依賴 cc。
- `assets/scripts/ui/components/DomesticOutcomeView.ts`（新）：中央插圖框、色塊＋圖示佔位（圖到了自動換上）、數值飄字、光暈粒子，節點重用，點擊可略過。
- `assets/scripts/ui/scenes/LobbyScene.ts`：內政派將後取 cue 播放（最少行數）。
- `tests/DomesticOutcomeRun.test.ts`（新）。

## 不做
- 季結算沒有 cue 來源，本卡不接季結算。
- 插圖 `ui/domestic/outcome_<kind>` 尚未出圖，目前走佔位。
- 戰場、傳承、學府相關檔案不動。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- 針對性測試：`tests/DomesticOutcomeRun.test.ts`、`tests/DomesticOutcomePlayback.test.ts`。
- compute-gate quick。
- 全量 run-cli 由 PR 上 CI 為準；整合建置截圖後由人工確認。

## notes
- 狀態：程式與測試完成，開 draft PR 等整合建置截圖。
- 驗證：tsc（tsconfig.test.json）錯誤 0；針對性測試 DomesticOutcomeRun + DomesticOutcomePlayback 共 10 項通過；compute-gate quick 5/5 通過。
- 未驗：全量 run-cli（交 PR CI）、Cocos 建置與實機畫面（交整合建置）。
- 缺口：季結算沒有 cue 來源，本卡只接派將；插圖 ui/domestic/outcome_<kind> 未出圖，佔位中；文字為白話暫用字，四語系鍵待 i18n 卡接。
