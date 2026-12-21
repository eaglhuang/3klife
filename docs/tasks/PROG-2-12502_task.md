---
id: PROG-2-12502
title: 桌機無觸控誤判直向，修戰場跳「請轉橫」遮罩擋住觸控
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-19T00:00:00+08:00
doc_id: pending
---

# PROG-2-12502 桌機無觸控誤判直向，修戰場跳「請轉橫」遮罩擋住觸控

## 依據
- 戰場 Playwright 真點實測：結束回合與部署都點不到，觸控被 RotateToLandscapeHost（BlockInputEvents 全畫面）吃掉。
- 根因：ui/core/OrientationManager.ts 的 getDeviceOrientation 直接採信 screen.orientation；headless／旋轉螢幕回 portrait-primary，1024×768 橫窗被判成直拿。

## 範圍
- `assets/scripts/ui/core/OrientationManager.ts`：新增純函式 resolveDeviceOrientation；有觸控才採信直向，無觸控（桌機）只採信橫向。
- `tests/OrientationAutoDefault.test.ts`：新增 4 則回歸測試（桌機直向回報不採信、桌機橫向仍橫、手機採信、無資訊回 null）。

## 驗收
- OrientationAutoDefault 測試 9/9 通過。
- tsc -p tsconfig.test.json --noEmit 0 錯誤。
- 待直屏組真窗驗（桌機與手機各一次）。

## 備註
- 桌機螢幕回橫仍採信，沿用既有「窄窗也不跳直屏」規則。
- OrientationManager 為直屏組共用。
