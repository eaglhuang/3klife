---
id: PROG-2-11244
title: 大廳內政換將失敗根因修正、引導文字四語、成果演出純邏輯
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-08T23:12:00+08:00
doc_id: pending
notes: "PR #3523 已合併（merge 6c864e656c8261afead6d5583b5dfd4b6ab12fa0），狀態 done。"
---

# PROG-2-11244 大廳內政換將失敗根因修正、引導文字、成果演出

## 依據
- 使用者回報：內政面板第 1 年第 3 季，農耕／外交／偵查按「換將」都顯示「無法指派此武將」，且看不懂操作、點完沒有成果反饋。

## 根因（換將）
- 太守府 1 級只有 2 格主事（`TerritoryUpgrade` SLOTS_BY_LEVEL）。兩格已由商業、軍備佔用時，空格派人會被 `assignGovernanceGeneral` 以 `no-free-slot` 擋下，面板只顯示泛用的「無法指派此武將」。
- 有主事的格子（商業、軍備）可以換，因為換人會先卸下舊人、騰出格數。

## 範圍
- `assets/scripts/ui/core/DomesticPanelController.ts`：格數已滿時說明原因並列出閒置可派的武將；頂部白話引導；成果演出來源事件 `takeOutcomeCue()`。
- `assets/scripts/ui/core/DomesticOutcomePlayback.ts`（新）：成果演出純邏輯（插圖佔位、數字跳動、光暈粒子、可略過、減少動態）。
- `assets/scripts/ui/scenes/LobbyScene.ts`：接上 `maxSlots` 與 `t`（僅內政面板依賴區塊）。
- `assets/resources/i18n/{zh-TW,zh-CN,en,ja}.json`：新增 `ui.domestic.*` 五個鍵。
- `tests/DomesticPanelController.test.ts`、`tests/DomesticOutcomePlayback.test.ts`（新）。

## 不做
- 戰場、傳承、學府相關檔案不動。
- 成果演出的 cc 節點版面（插圖、數字 Label、光暈 Node）尚未接上畫面，待整合建置接線。
- 內政插圖五張尚無，缺圖清單見 `missingDomesticArt()`，給 Codex 補圖。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- 針對性測試：`tests/DomesticPanelController.test.ts`、`tests/DomesticOutcomePlayback.test.ts`。
- compute-gate quick。
- 全量 run-cli 由 PR 上 CI 為準。
