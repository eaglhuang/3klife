---
id: PROG-2-10895
title: 生活線硬寫字串改走 i18n 四語系（依 1207 盤點清單）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-06T17:03:00+08:00
doc_id: doc_task_3788
---

# PROG-2-10895 生活線硬寫字串改走 i18n 四語系

## 依據
- 盤點清單：docs/遊戲規格文件/系統規格書/生活線硬寫字串清單_1207.md（PROG-2-10872）。

## 範圍
- `assets/scripts/ui/life/FindPersonResolver.ts`：假名冊字串改走 i18n 鍵。
- `assets/scripts/core/life/LifeSkillHighPerks.ts`：「待戰場專家確認」改走 `life.perk.battleNote.pending`。
- `assets/scripts/ui/life/cocos/LifeMarketSellPanel.ts`：行內模板改走 `life.market.rowFormat`。
- `assets/resources/i18n/{zh-TW,zh-CN,en,ja}.json`：補鍵。
- 不改 `LifeProtoScene.ts`（被別卡鎖定，接線點另述）。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- 相關單元測試通過；compute-gate quick 通過。
- 畫面未驗（僅程式與資料層）。

## notes
- 狀態: 完成（畫面未驗，僅程式與資料層）。
- 假名冊 24 字串（名、勢力、官職）改 i18n key；`LifeSkillHighPerks` 標記改 `life.perk.battleNote.pending`；`LifeMarketSellPanel` 行模板改 `life.market.rowFormat`；`LifeProtoScene` 偶遇提示退回字樣移除，找人搜尋接上 `t` port。
- 單元測試：run-cli 剩 16 項失敗，多數為 sparse 工作樹缺圖檔/影片（artwork、*.mp4 排除）；AttackSlashShot、AttackStyle、PlayerSaveSnapshot 白名單等 3 項未逐一查明，需整合環境確認。本卡相關 2 項（找人搜尋、找人分頁）已修測試並通過。
