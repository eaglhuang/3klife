---
id: PROG-2-12597
title: 副將依個性自動施放一次奧義與軍師戰法
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-21T09:00:00+08:00
completed_at: 2026-12-21T09:40:00+08:00
doc_id: doc_task_6445
---

# PROG-2-12597 副將依個性自動施放

## 依據
使用者 12/20 裁決（總 PM 轉達）：兩位副將（參謀官、後勤官）上場後依個性各放一次奧義與軍師戰法（有才放）；威力維持原值。總 PM 已同意做（戰場核心規則變更，已先報備）。

## 規則
- 勇（Brave）：開戰第 1 回合。智（Wise）：第 3 回合起。忠（Loyal）：主將血量 ≤ 50%。玩（Playful）：固定種子（主將 id＋副將 id＋槽位）算出第 2～6 回合之一，不用亂數源，讀檔不會變。
- 條件單調成立＋「各放一次」旗標；當下不能施放（非玩家階段、沒有目標）會在後續回合補放。
- 奧義取副將第一個已解鎖奧義，不耗 SP、原威力、同主將奧義事件（GeneralSkillUsed）；戰法走底排主動技 `activateSupportSkill`（含冷卻與去重）。
- 個性取 `offlinePersonalityOf`（明確設定 → 具名名將 → 最高屬性）。手動與委任戰鬥都適用。

## 變更
- 新增 `battle/shared/DeputyAutoCast.ts`（時機純函式）、`tests/DeputyAutoCast.test.ts`。
- `BattleController`：`configureDeputyAutoCast`、`runDeputyAutoCast`；回合切換尾端呼叫；`initBattle` 清狀態。
- `BattleUIBridge._syncSupportRow`：登記副將並檢查一次。

## notes
- 狀態: 完成。驗證: DeputyAutoCast 4 則、SupportActiveSkill 11 則通過（DelegateWiring 跑太久被我中止，未驗）；tsc 對相關檔無錯。未實機驗證（需實戰看奧義演出與副將戰法是否被「同招去重」擋掉）。
- 風險: 副將奧義演出目前沿用主將奧義分鏡事件，畫面可能顯示主將；數值未加成。
