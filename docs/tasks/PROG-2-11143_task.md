---
id: PROG-2-11143
title: 轉蛋池保底進度顯示（保底一行白話＋臨界與歸零狀態）
status: in-progress
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-08T11:30:00+08:00
doc_id: pending
---

# PROG-2-11143 轉蛋池保底進度顯示

## 依據
- 衝刺題 12/08 第 11 題：轉蛋池沒有一眼看得出的保底進度，玩家不知道離保底多遠。機率與保底數值不動，只讀既有保底計數。

## 範圍
- `assets/scripts/core/systems/GachaPoolGuide.ts`：純函式 `pityProgressLine`／`destinyProgressLine`／`gachaPityTargetKey`，四種狀態（中途、臨界、剛出貨歸零），內建繁中保底句。
- `assets/scripts/ui/core/GachaApiTexts.ts`：`gachaApiView` 的保底一行改用上述函式（共用層，各池只換資料）；限定池顯示天命值。
- `assets/resources/i18n/parts/T11.{zh-TW,zh-CN,en,ja}.json`：保底句四語系分檔（待第 12 題分檔載入器合併後生效）。
- `tests/GachaPoolGuide.test.ts`：四狀態、目標稀有度、查表回退、天命值、三池獨立計數。

## 不做
- 不改機率、保底數值、存檔格式。
- 不碰 LobbyScene.ts 與四個 i18n 總檔。

## 驗收
- 單元測試通過；`npx tsc -p tsconfig.test.json --noEmit` 0 錯；compute-gate quick 通過。
- 實跑截圖：本次未做（見 PR 說明）。

## 待裁定
- 無。
