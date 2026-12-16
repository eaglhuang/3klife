---
id: PROG-2-12374
title: 大地圖君主 Q 頭淘汰不銷毀還在用的圖（WorldMapQFaces._evict）
status: done
owner: ClaudeCode_claude-sonnet-5-5
created_by_agent: ClaudeCode_claude-sonnet-5-5
started_by_agent: ClaudeCode_claude-sonnet-5-5
started_at: 2026-12-16T20:00:00+08:00
doc_id: pending
---

# PROG-2-12374 君主 Q 頭淘汰保護

## 依據
- 總 PM 12/16：`_evict` 超過 8 位君主時立即銷毀最久沒用的 frame／tex，若仍掛在 Sprite 上就會壞。不論是否為 updateUVs 錯誤主因，淘汰還在用的圖本來就不對。**不宣稱已修好推進一季的錯誤**（節點路徑未到，未證實）。

## 範圍
- `assets/scripts/ui/world/anim/WorldMapQFaces.ts`：最近 `FACE_IN_USE_MS`（30 秒）內取用過的臉不銷毀；超量暫時保留，過保護期後下一次載入補清；dispose 照舊全清。引擎 Sprite 沒有可查的使用計數，所以用最近取用時間。
- `tests/WorldMapQFaces.test.ts`：9 位君主同時在畫面不被銷毀、過保護期才清、dispose 全清。

## 待裁定
- 無。

## notes
- 2026-12-16 | done | 保護期＋測試 3/3（舊碼對照 0/3）｜未宣稱修好 updateUVs
