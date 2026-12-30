---
id: PROG-2-12180
title: 市井大街路人 15 位以上＋早午晚人潮不同
status: in-progress
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T22:40:00+08:00
---

# PROG-2-12180 市井大街熱鬧感（第一步：人潮）

## 範圍
- `street-passerby-backfill.provisional.json` 新增 `slotTargets`（各城 7 時段目標人數）。
- `StreetPasserbyBackfill.ts` 新增 `planStreetPasserbyVisible`；`CivilianStreetLayer.setCrowd` 補建／隱藏路人。
- `LifeProtoScene.backfillPasserby` 最小接線（時段變更時依人潮增減路人）。

## 驗收
- `tests/StreetPasserbyBackfill.test.ts` 通過；早午晚路人皆 ≥ 15。

## notes
2026-12-12 | in-progress | 第一個小 PR | 路人相遇冒泡聊天為下一步 | 無
