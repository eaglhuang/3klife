---
id: PROG-2-11175
title: 存檔安全盤點補強（honorWall 寫入、annualRanking／friendships 往返與預設值）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-08T08:00:00+08:00
doc_id: pending
---

# PROG-2-11175 存檔安全盤點補強

## 依據
- 唯讀盤點 `audit-1208/save-migration.md`（origin/master f1941ff01）：honorWall 無寫入端、annualRanking／friendships 系列原值直通且零測試。

## 範圍
- `assets/scripts/core/managers/GameSession.ts`：honorWall 寫入與還原（若確認無寫入端則補上）。
- `assets/scripts/core/services/PlayerSaveService.ts`：必要時補 normalizer 與舊存檔預設值。
- `tests/`：存→讀往返與舊存檔缺欄位預設值測試。

## 不做
- 不改 `/sync/full` 伺服器端（只寫結論與建議到 PR 說明，涉及安全需另審）。
- 不碰 LobbyScene.ts、戰場與傳承相關檔案、i18n 總檔。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0；run-cli 全過；compute-gate quick 通過。

## notes
- honorWall：GameSession 原本無寫入與讀回，已補；年末典禮歸檔呼叫點尚未接線（另卡）。
- annualRanking：AnnualGeneralLedger 讀檔容錯已補；friendships 系列讀端本來就過濾型別，補測試。
- /sync/full 白名單與 baseHash：僅記錄於 PR 說明，未改伺服器。
- 驗證：targeted tsc 0 錯；run-cli 14 失敗皆為稀疏工作樹缺 artwork 圖檔（非本 PR 測試）；compute-gate quick 4/4 通過。
