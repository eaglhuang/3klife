---
id: PROG-2-11165
title: UI 寫死清理：武將列表下拉行距改常數、武將人物總覽文案改 i18n（T13）
status: in-progress
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-08T16:00:00+08:00
doc_id: pending
---

# PROG-2-11165 UI 寫死清理（列表下拉、人物總覽文案）

## 依據
- 盤點報告 audit-1208/ui-hardcode.md：`GeneralListComposite.ts` 三處 `132 - index * 30` 寫死列表 y；`GeneralDetailOverviewMapper.ts` 寫死中文字串。

## 範圍
- `assets/scripts/ui/components/GeneralListComposite.ts`：下拉列起點與行距改為具名常數（`DROPDOWN_ROW_TOP_Y`、`DROPDOWN_ROW_HEIGHT`）與 `dropdownRowY()`，畫面座標不變。
- `assets/scripts/ui/components/GeneralDetailOverviewMapper.ts`：人物總覽畫面字串改走 `ovText()` 查表（`GENERAL_OVERVIEW_TEXT_ZH_TW` 為 zh-TW 基底，`setGeneralOverviewTextLookup` 供分檔載入器注入）。
- `assets/resources/i18n/parts/T13.{zh-TW,zh-CN,en,ja}.json` 與各自 `.meta`：66 鍵四語系，英日為白話譯文。

## 不做
- 不碰 LobbyScene.ts、戰場與傳承檔案、四語系總檔。
- 不改機率、數值、存檔格式。
- 陣營／定位／狀態原始值的「未定」判斷字樣與 `GENDER_DISPLAY` 原始鍵仍保留中文（下游用 `includes('未定')` 篩選），待判斷邏輯改成結構化旗標後再處理。
- `parts/index.json` 不存在（分檔載入器尚未建立），本卡未建立該檔。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 0 錯。
- 相關單元測試（GeneralDetailOverviewPlaceholders、GeneralDetailFactionMeta、FemaleSourceHeaderMeta、CareerTag、PlayerFacingText、GeneralDetailCommandPanelMapping、GeneralDetailReadModelCaller、GeneralTallySummary）通過。
- 全量 run-cli 與 compute-gate standard 依 heavy.lock 排程執行。

## 待裁定
- 無。
