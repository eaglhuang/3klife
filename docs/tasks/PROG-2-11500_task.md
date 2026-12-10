---
id: "PROG-2-11500"
task_id: "PROG-2-11500"
title: "戰場 en／ja 殘留中文收尾（武將名牌、圖示字、戰報模板、#3607 白名單）"
owner: "ClaudeCode_claude-opus-5-5"
priority: "P2"
status: "in-progress"
type: "implementation"
phase: "M0"
created: "2026-12-10"
created_by_agent: "ClaudeCode_claude-opus-5-5"
doc_id: doc_task_11500
started_at: "2026-12-10T07:30:00+08:00"
started_by_agent: ClaudeCode_claude-opus-5-5
related_cards: ["PROG-2-11330", "PROG-2-11457", "PROG-2-11490", "PROG-2-11478"]
depends: []
notes: "2026-12-10 | 狀態: in-progress | 驗證: tsc 0 錯；test:unit 13899 過（2 失敗已修一、餘一為 ja 同形人名上限，見阻塞）；compute-gate standard 阻擋於生活圈四語系（ja 同形人名）| 變更: 接續 #3607（dc0acae6f）；武將名牌走 battleGeneralDisplayName；攻命兵糧圖示字補鍵；極速決戰／精力／俘虜／【】摘要／剋制戰報改走鍵；守門白名單清空 | 阻塞: 46 個新增武將名的 ja 與 zh-TW 同形，需人工確認加入 tools_node/data/life-i18n-ja-same-as-zh.json，並上調 tests/LifeI18nConsistency.test.ts 的 JA_SAME_AS_ZHTW_CEILING（468 → 514）；EnvScoutPresenter 因 LobbyScene.ts 被 PROG-2-11371 鎖住未做"
---

# PROG-2-11500 戰場 en／ja 殘留中文收尾

## 摘要
- 來源：integ-1209k 實跑證據（en／ja 下武將名牌仍為 關羽／呂布；攻／命／兵／糧 圖示字；吐司與戰報模板仍寫死繁中）。
- 武將名牌（UnitRenderer 將領名牌、將軍化身下排名）改走 battleGeneralDisplayName（life.find.name.<id>），並補常見武將四語譯名。
- 攻／命／兵／糧 圖示字補 battle.glyph.* 鍵。
- 極速決戰不可用、精力結算、俘虜結算、【】分類摘要、剋制戰報模板改走鍵。
- tests/BattleVisibleTextI18nGuard.test.ts 白名單收斂（只減不增）。

## 驗證條件
- tsc -p tsconfig.test.json 0 錯。
- npm run test:unit 通過（含 BattleVisibleTextI18nGuard）。
- compute-gate standard 通過。
- 新增鍵四語齊全、佔位符一致；en 不含中文；ja 為真日文（同形者列入 JA_SAME_AS_ZH_OK 並註明）。

## 範圍外
- 戰場核心規則（五路對撞、單挑、勝負、核心數值、敵方行為）不動。
- 其餘狀態圖示單字（暈、定、控…）與 BattleSkillDispatcher 內的理由字串留待後續卡。
