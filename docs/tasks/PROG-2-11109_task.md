---
doc_id: doc_task_3971
id: PROG-2-11109
title: 812x375 戰場資源條 Info 觸控實高 48px；退出鈕判定無法不重疊達 48（僅回報）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-08T02:57:46+08:00
base_branch: prog-2-hud-touch48-1208
---

# PROG-2-11109 812x375 資源條 Info 觸控實高 48px

## 依據
- 整合實跑驗收 integ-1208a 瑕疵 2：#3380 之後仍有 退出鈕 BattleHudScreen_div_12 25x25、資源條 Info 15x15 無判定區。
- 疊在 PR #3380 分支 prog-2-hud-touch48-1208 上，本 PR base 設該分支，草稿、不合併。

## 退出鈕 BattleHudScreen_div_12：不改（版面放不下）
- 812x375 實量（CSS px，y 自螢幕上緣起算）：視覺 x 775.9～800.9、y 2.8～27.8。
- 左鄰 BtnSetting 判定區右緣 767.6，可向左延伸 8.3；右側離螢幕右緣 11.1。
- 水平最多可達 8.3 + 25 + 11.1 = 44.4，達不到 48；再往左會與設定鈕判定重疊，往右會超出可觸控範圍。
- 垂直可達 48（上緣貼 0，下緣至 BtnLogToggle 判定區上緣 48.7 之前）。
- 結論：無法不重疊達 48，依規定不改退出鈕。

## 資源條 Info：小螢幕判定放大到 48 CSS
- 改動：core/systems/BattleTouchEnlarge.ts 新增 resourceInfoHitSide（小螢幕 screenScale < 0.5 時 max(44, 48/screenScale)，大螢幕 44 不變）。
- 改動：ui/components/BattleResourceBar.ts 的 Info 節點依螢幕倍率設判定邊長（812 為 138 設計px＝48 CSS），不改位置與圖示；快取 key 納入判定邊長。
- 鄰近檢查（812 實量）：troops Info 判定 x 373～421、food Info 判定 x 519～567、y 23～71；周邊沒有其他按鈕判定區（最近的 BtnLogToggle 在 x 761 起）；棋盤格起於約 y 76 以下，不覆蓋。

## 驗收
- tests/BattleTouchEnlarge.test.ts 新增 resourceInfoHitSide 測試。
- tsc -p tsconfig.test.json --noEmit 0 錯；run-cli 背景全過；compute-gate standard。
- 瀏覽器實跑 812x375 量 Info 實高：未做（本輪僅做數值與版面推導，建議併入整合實跑）。

## notes
- 2026-12-08 | done | tsc 0 錯；run-cli ALL PASS（11902 passed, 3 skipped）；compute-gate standard 13/14 通過、1 既有 import 邊界警告 | 退出鈕不改（水平上限 44.4 CSS，達不到 48 且不重疊）；資源條 Info 小螢幕判定 48 CSS（138 設計px），大螢幕 44 不變 | 未做瀏覽器實跑量測，待整合驗收
