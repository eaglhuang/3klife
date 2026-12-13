---
id: PROG-2-12130
title: 市井大街招牌與店名提示改讀 life-shop-names（shopname-wire）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T13:00:00+08:00
---

# PROG-2-12130 市井大街招牌與店名提示改讀 life-shop-names

## 範圍
- 新增純邏輯 `assets/scripts/ui/life/LifeShopNameModel.ts`：讀 `life-shop-names.json`，取得每棟店名、招牌標語、當季促銷語；資料缺漏時回傳 null，呼叫端沿用舊文字。
- `LifeProtoScene.ts` 最少行數接線：建築名稱標籤與店舖提示標題改讀店名；店舖提示內文依季節附促銷語。
- 單元測試 `tests/LifeShopNameModel.test.ts`。

## 驗收
- 純邏輯測試通過（只跑相關檔）。
- 讀不到資料時沿用 `life.scene.<id>` 舊文字。
- 驗收截圖：7456 壞掉，PR 內文註「待截圖」。

## notes
- 狀態：完成。PR 為 draft，截圖待補（7456 不可用，見 PR 內文）。
- LifeProtoScene 接線前，殘留鎖 PROG-2-10484 已由總 PM 裁定為孤兒鎖並解鎖。
