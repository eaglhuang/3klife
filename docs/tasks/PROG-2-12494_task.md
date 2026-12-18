---
id: PROG-2-12494
title: 季報彈窗直屏修正（layoutPortrait、關閉鈕進框、backdrop／Esc 可關）
status: in-progress
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-19T12:00:00+08:00
doc_id: pending
---

# PROG-2-12494 季報彈窗直屏修正

## 依據
- 第十九版實機（375×812 直屏）：《三國季報》右側被裁，關閉鈕「收起季報」落在彈窗框外（Card 無 UITransform，Widget r=24 算到框外），點 backdrop 無法關閉。屬阻斷性（玩家可能卡在大廳）。
- 總 PM 裁決（12/18）：三項全做，不是三選一。

## 範圍
- 季報直屏用 layoutPortrait 排布，卡片寬度 ≤ 設計寬−邊距（1080−96），右側不被裁。
- 關閉鈕錨進彈窗框內（右上內縮），375×812 與 1280×720 等比換算後都在可視範圍內。
- backdrop TOUCH_END 與 Esc 都能關閉季報（共用 makeChronicleDismiss 閘門，只關季報，不影響其他彈窗）。
- 新增 `SeasonChronicleLayout.ts`（純函式）與 `tests/SeasonChronicleLayout.test.ts`。
- 不改其他彈窗；其他全螢幕彈窗的逃生關閉與觸控目標另開卡。

## 驗收
- `tests/SeasonChronicleLayout.test.ts` 7/7 通過；相關季報套件 56 項通過。
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤數 0。
- 實機驗證（直屏 375×812 關閉鈕可點、彈窗不被裁）待第二十版就緒。

## 備註
- 分支 `claude/v13-season-portrait`，commit `c2be516ff4`。
- 子代理手動套用驗證紀錄：`季報直屏修正-1218.md`、`第十九版季報彈窗-1218.md`（筆記夾，不入 repo）。
- 補卡原因：此修正先做後補卡（PM 裁決 12/19）。
