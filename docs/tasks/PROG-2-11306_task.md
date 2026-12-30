---
doc_id: doc_task_4308
id: "PROG-2-11306"
task_id: "PROG-2-11306"
title: "我的作品清單面板與同步按鈕（生活圈入口）"
owner: "ClaudeCode_claude-haiku-5-5"
priority: "P1"
status: "done"
type: "implementation"
phase: "M2"
created: "2026-12-09"
created_by_agent: "ClaudeCode_claude-haiku-5-5"
started_at: "2026-12-09T15:30:00+08:00"
started_by_agent: ClaudeCode_claude-haiku-5-5
related_cards: []
depends: []
notes: "2026-12-09 | 狀態: done | 驗證: tsc tests 錯誤 0；compute-gate quick 5/5 通過 | 變更: 新增 LifeWorksPanel（作品清單＋立即同步）、LifeWorksListModel、CloudSaveSync 記錄上次同步時間、ServiceLoader 暴露 cloudSave、LifeProtoScene 加「我的作品」入口（四語系 life.works.*） | 阻塞: 無；.meta 待編輯器整合建置確認"
---

# PROG-2-11306 我的作品清單面板與同步按鈕（生活圈入口）

## 摘要
- 稽核 v2 斷點 5：作品（LifeWorksLedger）與雲端同步（CloudSaveSync）沒有玩家入口。
- 生活圈加「我的作品」按鈕，開清單面板（名稱、品質、哪一年哪一季做的）與「立即同步」按鈕，顯示上次同步時間。
- 文字走四語系 i18n，白話，不出現「AI」「系統」字樣。
- 不改戰場與傳承檔案。

## 驗證條件
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤數 0。
- `node tools_node/compute-gate.js --profile quick --agent-feedback --no-stop` 通過。
- 面板不需 Cocos 建置即可由編輯器整合建置驗收（本卡不取建置鎖）。
