---
id: PROG-2-11020
title: 換季彈窗佇列接線（前段）＋季末小報關閉鈕＋略過全部鈕
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T12:00:00+08:00
locked_files:
  - assets/scripts/core/systems/SeasonPopupQueue.ts
  - assets/scripts/ui/components/SeasonNewsPopup.ts
  - assets/scripts/ui/components/SeasonPopupSkipButton.ts
  - assets/scripts/ui/scenes/LobbyScene.ts
  - assets/resources/i18n/zh-TW.json
  - assets/resources/i18n/zh-CN.json
  - assets/resources/i18n/en.json
  - assets/resources/i18n/ja.json
  - tests/SeasonPopupQueue.test.ts
  - docs/tasks/PROG-2-11020_task.md
notes: 接續 PROG-2-11000。前段（任務回報疊→季報→季末小報）改由 SeasonPopupQueue 逐則驅動；季末小報加明確關閉鈕；佇列有 2 則以上純資訊彈窗時露出「略過全部」。後段（決策事件、血統、典禮、吃醋、孩子成長）維持既有同步觸發，未進佇列。
---

# PROG-2-11020 換季彈窗佇列接線（前段）

## 範圍
- `planSeasonFrontPopups`：換季前段排序（有任務回報疊才排疊）。
- `canOfferSkipAll` / `SeasonPopupQueue.skippableCount()`：佇列（含顯示中）純資訊彈窗 2 則以上才露出略過全部。
- `LobbyScene._onClickAdvanceSeason`：前段改由佇列逐則開；「略過全部」清掉排隊中的純資訊彈窗並收起顯示中的（任務回報疊、季報、季末小報皆可收）。季末經濟結算順序未動。
- `SeasonNewsPopup`：新增明確「關閉」鈕（點任意處收起仍保留）。
- `SeasonPopupSkipButton`：程式建構的「略過全部」鈕。
- 四語系新增 `ui.seasonPopup.skipAll`（略過全部／略过全部／Skip All／すべてスキップ）。

## 未做（需後續卡）
- 決策事件、血統、典禮、吃醋、孩子成長尚未 promise 化進佇列，仍由既有同步觸發（順序與 PROG-2-11000 相同）。
- 實機未驗：略過鈕位置、季報上的遮擋、任務回報疊結束後的觸控。

## 驗收
- `tests/SeasonPopupQueue.test.ts` 11 案（原 7 案＋接線決策、略過全部 4 案）。
- 全量 tests/run-cli.ts：11710 通過、16 失敗，皆與本卡無關（素材 png 未簽出、既有 Set/Map 展開掃描在 LobbyScene 既有行）；接線原始碼斷言已改成新結構（SeasonNews.test.ts）。
- tsc tests 0 錯；compute-gate quick 4/4。
- 注意：`LobbyScene.ts` 不在 tsconfig.test 範圍，僅以暫存 tsconfig 做型別檢查（mock 造成的既有錯誤除外）。
- 鎖：`task-lock lock` 回 busy，僅有 reserve 保留（ClaudeCode_claude-haiku-5-5），未取得正式鎖，需人工確認。
