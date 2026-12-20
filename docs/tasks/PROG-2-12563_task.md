---
id: PROG-2-12563
title: QA 掛鉤 __qaSetMainGeneral（實點新武將外觀用）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-20T17:40:00+08:00
completed_at: 2026-12-20T18:00:00+08:00
doc_id: doc_task_6410
---

# PROG-2-12563 QA 掛鉤 __qaSetMainGeneral

## 依據
總 PM 12/20：v49 用 __qaSpawnGeneral 放四將，畫面仍是主將外觀（戰場畫武將單位一律取該陣營主將素材），驗不出新 Q 版；要求加 `__qaSetMainGeneral(side,id)`，只在 ?qaBattle=1 生效。

## 變更
- `QaBattleHooks.ts`：新增掛鉤名與 handler 介面 setMainGeneral，id 只接受 `[a-z0-9-]+`，side 只接受 player／enemy。
- `BattleScene.ts`：handler 以 createGeneral 建新武將，沿用原主將 HP／SP，換掉 state.playerGeneral／enemyGeneral；讀不到回 false。
- `QaBattleHooks.test.ts`：新增輸入驗證測試；套件 15 項全過，tsc 測試 0 錯。

## 用法
`await __qaSetMainGeneral('player','da-qiao')`，再 `__qaSpawnGeneral('player','da-qiao')`；已存在的主將畫面是否即時換圖未實機驗證，必要時換完再放新單位。

## notes
- 狀態: 完成，實機待驗（不建置）。
- 風險: 只在 qaBattle 下掛上，不影響正式流程。
