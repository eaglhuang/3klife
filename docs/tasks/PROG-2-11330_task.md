---
id: PROG-2-11330
title: 戰報兵種名與固定句走 i18n（en/ja 不再出現中文兵種名）
status: in-review
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-09T08:40:00+08:00
doc_id: pending
---

# PROG-2-11330 戰報兵種名與固定句走 i18n

## 依據
- 實跑發現 en／ja 戰報仍有「步兵／盾兵」與「英靈附體：祖先虛影…」等中文；兵牌名、武將名亦有中文殘留。
- `battle.troop.*` 鍵四語系已存在，但 `BattleUIBridge.toTroopName`、`UnitRenderer.toTroopName` 仍寫死繁中。
- 技能名與 `skill.*` / `battle.skill_*` 鍵由草稿 #3548 處理；en/ja 戰場字串另有 #3541 後繼分支，本卡不新增這兩類鍵。

## 範圍
- 新增 `assets/scripts/battle/shared/TroopLabel.ts`：`troopLabelKey` 與 `troopFallbackName`（純邏輯）。
- `BattleUIBridge.ts`：兵種名改走 `battleTr`；堡壘受損戰報改走 i18n（`fortressDamagedLogLine` 可注入 tr）；極速決戰不可用、戰場特定動作兩句改走 i18n；`appendLog` 把英靈附體常數換成 `battle.log.ancestral_spirit`。
- `UnitRenderer.ts`：`toTroopName` 改走同一組鍵。
- 四語系 `assets/resources/i18n/{zh-TW,zh-CN,en,ja}.json`：新增 `battle.log.fortress_damaged_enemy`、`battle.log.fortress_damaged_player`、`battle.log.ancestral_spirit`、`battle.log.turbo_unavailable`、`battle.log.special_actions`（插在 `battle.log.deploy_wait` 之後）。
- `tests/BattleTroopLocale.test.ts`：鍵存在性、英文不含中文、堡壘戰報注入 tr。

## 不做
- 武將名（無英文名資料，只回報）。
- 技能名、`skill.*`、`battle.skill_*`（#3548／#3541 處理）。
- `BattleSkillDispatcher` 內的英靈附體常數仍是中文字串，僅在 View 層 appendLog 換譯文。
- 戰報中的兵種剋制、精力／功勳、俘虜句等仍有中文，列為後續卡。
- 核心戰鬥規則未改。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 0 錯。
- `npm run test:unit` 通過，含 `BattleTroopLocale` 與既有 `BattleNoticeWiring`。
- `compute-gate --profile standard` 通過。

## notes
2026-12-09 | in-review | tsc 0 錯；npm run test:unit 全過；compute-gate standard 15/15 | 上述範圍 | 無（草稿 PR，未合併）
