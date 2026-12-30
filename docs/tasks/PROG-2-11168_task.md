---
id: PROG-2-11168
title: 非戰場音效掛點（UI 點擊、轉蛋出貨、獲得物品＋其餘 key 留空待音檔）
status: in-progress
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-08T15:30:00+08:00
---

# PROG-2-11168 非戰場音效掛點

## 依據
- 審計 `audit-1208/ui-audio-gap.md`：非戰場幾乎沒有音效，音檔由 Antigravity 另製。本卡先接好掛點。

## 範圍
- `resources/data/ui-audio.json`：非戰場 key 表（ui.click、gacha.reveal.r/sr/ssr、item.acquire、shop.buy、salary.pay、season.change、nurture.practice.success/fail、nurture.level.up）；clip 留空＝靜默。
- `core/systems/UiSfxTable.ts`：純資料解析與稀有度對應。
- `core/systems/UiClickSfx.ts`：全域按鈕點擊掛點（場景根監聽 TOUCH_END，冒泡找 cc.Button；戰場場景不掛）。
- `core/systems/AudioSystem.ts`：`playUiSfx(key)`（仍走 playSfx，共用靜音與節流）；setup 時安裝點擊掛點。
- `ui/core/GachaFlowCoordinator.ts`：十連出貨依最高稀有度播一次。
- `core/managers/GameSession.ts`：`addItem` 播 item.acquire（只有大廳與本類呼叫，戰場不走此路徑）。
- `tests/UiSfxTable.test.ts`。

## 不做的事
- 不碰 LobbyScene.ts、LifeProtoScene.ts、battle 目錄、戰場音效表；不新增音檔。

## 驗證條件
- tsc 0 錯、run-cli 全過、compute-gate quick 通過。
