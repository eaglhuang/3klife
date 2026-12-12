---
id: PROG-2-11269
title: 生活圈武將市場買賣接線與街頭稱讚泡泡（GeneralTradeDecision／StreetPraise 接線）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-08T16:15:00+08:00
doc_id: pending
---

# PROG-2-11269 生活圈武將市場買賣接線與街頭稱讚泡泡

## 依據
- 稽核 `audit-1208/unwired-services.md`：StreetPraise、GeneralTradeDecision 已寫好但未接線。
- 使用者 12/03 口述經濟循環：武將會在市場買賣、所得進府庫。

## 範圍
- `assets/scripts/core/economy/MarketTradeTick.ts`（新）：市場時段推進，決策→掛單→撮合→錢包守恆套用，寫成交紀錄。
- `assets/scripts/core/dialogue/StreetPraiseTrigger.ts`（新）：作品賣出、技能升階時路人稱讚的觸發（含機率、路人選擇）。
- `assets/scripts/ui/life/LifeMarketRunner.ts`（新）：場景與純邏輯的薄接線。
- `assets/scripts/ui/life/cocos/LifeProtoScene.ts`：最少呼叫（時段推進後 tickMarket；練習面板關閉後判斷升階）。
- `assets/scripts/core/managers/GameSession.ts`：economySlice 讀取、commitEconomySlice 寫回；發薪保留市場欄位。
- `assets/scripts/core/shared-base/SharedBaseTypes.ts`：經濟分區新增可選 marketListings／marketRecords（舊檔缺鍵即空）。
- `assets/scripts/core/dialogue/StreetPraise.ts`、`assets/resources/data/street-praise-lines.json`：triggerChance（0.3）。
- `tests/MarketTradeTick.test.ts`、`tests/StreetPraiseTrigger.test.ts`（新）。

## 不做
- 武將背包與扣貨（IInventoryPort）尚未接線：市場目前只有 NPC 特產與作品掛單路徑，糧草意圖只回報 grainPending。
- 物價波動本身（另一張卡）；本卡只提供 recentSoldCount 介面。
- 台詞四語系 i18n：四語系檔受其他卡鎖定，本卡沿用 street-praise-lines.json 的 zh-TW 台詞。
- 不碰戰場與傳承學府檔。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- 針對性測試：tests/MarketTradeTick.test.ts、tests/StreetPraiseTrigger.test.ts 全過。
- compute-gate quick 通過；CI run-cli 全綠。

## notes
- 2026-12-08 上鎖；實作完成。驗證：tsc（tsconfig.test.json）0 錯；MarketTradeTick 5/5、StreetPraiseTrigger 5/5、既有 StreetPraise／EconomyWalletModel／MarketListingModel／GeneralTradeDecision 全過；compute-gate quick 5/5。全量 run-cli 以 PR 上 CI 為準。
- 城市固定取 city-profiles 第一座；市場金庫需先開季發薪（economySlice 為 null 時市場不動作）。
