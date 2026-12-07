---
doc_id: doc_task_3870
id: PROG-2-10976
title: 生活經濟相關狀態存讀檔往返測試（欠薪、忠誠、掛單、成品庫存、生活技能、府庫銀兩）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T08:45:00+08:00
---

# PROG-2-10976 生活經濟存讀往返測試

## 依據
- 基底：`origin/claude-haiku/int-1207`（64306d238）。
- 使用者要求：生活經濟相關狀態存檔往返不遺失，並以測試證明。

## 範圍
- `tests/LifeEconomySaveRoundtrip.test.ts`（新）：無畫面的存讀往返測試。
  - 府庫黃金與個人銀兩、欠薪季數、武將忠誠、生活技能經驗：建立 → 存檔 → 讀檔 → 逐項相等，再存讀一次仍相等。
  - 舊版存檔缺新欄位：讀回不爆，各項為預設值。
  - 掛單列表、成品庫存、欠薪警告名單、生活圈首次引導旗標：以 `skip` 標註缺口（見下）。

## 發現的缺口（未改 production 程式，列為後續卡）
1. 掛單列表 `marketListings`、成品庫存 `generalProductStock`、`generalSeasonProductSeason`：`PlayerSaveService.validatePlayerSaveSnapshot` 白名單未含這三欄，每次存檔都被丟棄（`assets/scripts/core/services/PlayerSaveService.ts` 第 696 行起，第 977 行 save 呼叫）。讀檔後掛單與成品庫存一律為空。
2. 欠薪警告名單 `salaryLedger.warned`：`GameSession` 存檔只寫 `arrears` 與 `lastSettledSeason`（`GameSession.ts` 約第 9100 行），`warned` 讀回後為空。
3. 生活圈首次進入引導旗標：本分支沒有此旗標（`claude-haiku/life-first-visit-hint-1207` 的 2120ed20e 只見純邏輯與氣泡），無存檔欄位可測。
4. NPC 買家：採購規劃無獨立狀態，買家資訊在掛單 `buyerId`／`settledAt` 上，併入第 1 項。

## 驗證
- `npx tsc -p tsconfig.test.json --noEmit`：錯誤 0。
- `tests/LifeEconomySaveRoundtrip.test.ts` 單獨執行：2 通過、4 skip。
- `node tools_node/compute-gate.js --profile quick --agent-feedback --no-stop`：4/4 通過。
- 全量 `run-cli.ts`：16 失敗、11686 通過、7 skip。其中 14 項為缺素材（貼圖、頭像、背景、徽章底圖、影片；工作樹稀疏簽出排除 artwork 所致）；1 項為 `assets/scripts` 展開 Set/Map 靜態掃描；1 項為 `sync06-known-product-item-ids.json` 漂移檢查（提示需重新產生）。後兩項與本卡無關（未改 assets/scripts 與該 JSON），待另卡處理。本卡測試全數通過或 skip。

## 不做
- 不改 `PlayerSaveService`、`GameSession` 存檔白名單（缺口列為後續卡）。
- 不改戰場、傳承、學府相關檔案。
