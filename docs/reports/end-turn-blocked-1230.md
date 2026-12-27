# 結束回合被擋的卡關發生率（1230）

**結論：** 三種打法（代打、簡單應對、刻意不出兵）各 100 場、15 組，玩家回合開始時「無存活我方單位且五口全堵」0/1500 未出現；只有把主將出陣關掉的對照組才出現，約 5.5%（83/1500），最高是博望坡伏兵 30/100。

**判斷來源（遊戲原碼）**
- 閘門 `assets/scripts/battle/shared/EndTurnDeployGate.ts:22`：無存活我方單位即擋（武將算單位）；`TurnFlowManager.ts:141` 手動才擋，自動代打豁免。
- 出兵口 `BattleController.ts:664,667` 格被佔或阻擋即不可派；`DelegateTactics.ts:24` 無空口回 -1，主將出陣 `BattleController.ts:1117` 因此回 null。

| 打法（每組 100 場） | 第 1 回合被擋 | 第 2 回合起被擋 | 五口全堵（卡死） |
|---|---|---|---|
| 代打 auto | 1500/1500（開局無兵，正常） | 0/1500 | 0/1500 |
| 簡單應對 guided | 1500/1500（同上） | 0/1500 | 0/1500 |
| 刻意不出兵 idle | 1500/1500（按結束即被擋） | 不適用 | 不適用 |
| 對照：guided 主將不出陣 | 1500/1500 | 689/1500（46%） | 83/1500（5.5%） |

- 卡死時主將不在場、五口全堵，`canUsePlayerSkills()` 仍為真（`BattleFlowStateMachine.ts:34`，流程允許戰法，放出效果未驗證），奧義可放 8/83。
- 能做的只剩戰法與整場撤退（`BattleUIBridge.ts:2436`）；單位撤退固定 false（`BattleController.ts:1379`）。
- 卡死首次出現中位數：第 9–14 回合。最高的關：博望坡伏兵 30/100，舊地新戰（同關換人，T=17）22/100。

**涵蓋與缺口**
- 守城戰資料只有 `defense-tier-1..3` 三檔，無一～七檔；三檔皆無卡死。
- 天下守城戰未跑：`scripts` 內找不到建立該戰鬥的正式函式（`SiegeRules.ts` 只有圍城數學）。
- 第一章假設為 encounter-001、002；舊地新戰只跑 T=17、roster y2；guided 是腳本，非真人。

**產出**：量測程式 `scratchpad/stuck/tools_node/cloud-sim/end-turn-stuck.ts`（worktree，未 commit）；原始輸出 `scratchpad/stuck-out/`。
