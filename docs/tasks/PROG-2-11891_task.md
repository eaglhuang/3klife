---
doc_id: doc_task_5451
id: PROG-2-11891
title: 戰場規格書與程式現況對齊（1212 差異表第五節 1～5 項，僅文件）
status: in-progress
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T12:00:00+08:00
---

# PROG-2-11891 戰場規格書與程式現況對齊（文件）

## 依據
- 差異表：`battle-tactics-spec-gap-1212.md` 第五節 1～5 項（唯讀分析，未改程式）。

## 範圍（僅 docs，不改程式與數值）
1. `戰場八大經典陣法相剋矩陣與陣型維持加成狀態機規格書.md`：新增「實作狀態」節，標註未實作、待使用者裁決；註明現有 `FormationZone` 為另一概念。不設計新規則。
2. `戰鬥反應連鎖連環計傷害共享與反擊再動規格書.md` §4.1：補個別武將 profile 覆寫（劉備 1.0、魏振 2.0）。
3. `戰場相鄰合攻聯動與情誼共鳴規格書.md` §1：補戰友（COMRADE）倍率 1.0、觸發率 20%，來源 `kin-battle-effects.json` `combo.comradeMod`。
4. 戰鬥反應規格 §5：`tests/BattleCombatResolver.test.ts` 不存在，改為實際檔名。
5. 戰鬥反應規格 §2.2：連環計 log 格式改為實際 `<battleLogKey|battleSkillId>:primaryId->linkedId:ratio`。

## 驗收
- 僅 docs 變更；`compute-gate --profile quick` 通過。
- 八陣法未實作處一律標註「實作狀態：未實作，待使用者裁決」。
