---
id: PROG-2-12493
title: 戰鬥進場依視窗方向重算設計解析度（橫屏 HUD 不被裁）
status: in-progress
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-18T19:59:07+08:00
doc_id: pending
notes: "2026-12-18 | 狀態: in-progress | 驗證: pending | 變更: ClaudeCode_claude-opus-5-5 開卡 19:59（+08:00）、上鎖 12:04Z（scope 5 檔）；PR #4972（claude/v13-orient-battle，head 13f6b2eb0f） | 阻塞: none"
---

# PROG-2-12493 戰鬥進場依視窗方向重算設計解析度（橫屏 HUD 不被裁）

## 依據
- 直橫屏切換（PROG-2-12281）完成後，戰鬥進場仍沿用進場時的設計解析度，橫屏時 HUD 會被裁切。
- 對應 PR：#4972（分支 `claude/v13-orient-battle`，head `13f6b2eb0f`）。

## 範圍
- `assets/scripts/ui/core/OrientationManager.ts`
- `assets/scripts/ui/core/OrientationCore.ts`
- `assets/scripts/ui/core/OrientationDesignSize.ts`
- 上述三者對應的測試檔。

## 交付物
- `syncDesign` 換場時重新送出設計解析度。
- 純函式測試 4 案（OrientationDesignSize）。
- 1024×768 與 1280×720 實機驗證：待做。

## 驗收
- OrientationDesignSize 與 OrientationCore 測試通過。
- 1024×768 與 1280×720 實機驗證（待做，未完成前不標 done）。

## 回滾
- 還原 `OrientationCore.ts` 與 `OrientationManager.ts` 至 PR 前版本。

## 備註
- 不動戰場單位邏輯與天下地圖。
- 解鎖與 status: done 由 PR 完成後的流程處理，本卡開卡時不解鎖。
