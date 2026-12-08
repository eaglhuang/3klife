---
doc_id: doc_task_4178
id: PROG-2-11174
title: 紅顏池資料稽核：防壞引用單元測試（稽核 #1／#2 待決）
status: in-progress
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-08T16:00:00+08:00
---

# PROG-2-11174 紅顏池資料稽核：防壞引用單元測試

## 依據
- 稽核 `audit-1208/gacha-pool-data.md`（origin/master 快照）第 3 節 #1、#2。

## 範圍
- 新增 `tests/GachaPoolConfigIds.test.ts`：gacha-config 每個池的 candidateIds（經 `SUPPORT_CARD_GENERAL_IDS` 別名）都要存在於 generals.json；紅顏別名都指向女性武將。
- 不碰價格、不碰 LocalGachaService、不碰戰場與傳承檔案。

## 稽核 #1 不改的理由
- `gacha-config.json` support-pool 的 `zhen-mi`、`huang-yueying`、`cai-wenji` 是「支援卡 id」，不是武將 id。
- 正式對應在 `OpeningBeauty.ts` 的 `SUPPORT_CARD_GENERAL_IDS`，`support-cards.json` 也以這三個 id 定義卡面。
- `SupportPoolValidator.CORE_SUPPORT_IDS`、`RedFaceShowcase.RED_FACE_CORE_IDS` 需要 `zhen-mi`。直接改成 `zhen-ji` 會讓核心紅顏驗證失敗。

## 稽核 #2 未做（需 PM 決定）
- generals.json 的 36 位女將中，`rarityTier` 為 legendary（SSR）的只有貂蟬（`diao-chan`）。其餘為 epic 13、rare 20、common 2。
- 依「照資料稀有度挑、不自創」原則，沒有可補進 SSR 普通組的女將。SSR 普通組仍為空池。
- 需要決定：補一位女將的稀有度資料，或由 PM 指定人選（會動 generals 數值資料）。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- 針對性測試 GachaPoolConfigIds／BeautyPoolSummon／OpeningBeauty 通過。
- 全量 run-cli 與 compute-gate quick 待 heavy 鎖釋放後補跑。
