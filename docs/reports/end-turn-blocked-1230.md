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

## 守城與天下守城的卡死量測（1230 補跑）

**結論：** 守城 tier-1/2/3 與天下守城，auto 與 guided 各 300 場（種子 20261227 起，名冊 y2），共 2400 場；玩家回合開始時「無存活我方單位且五口全堵」0/2400，故無首次回合。
天下守城：worldTableOn 開，`pendingLordDefense()` 取宣戰的 wei 戰事，守城檔依第 2 年為 defense-tier-1，敵將 cao-cao 不在名冊內，改用檔內 xiahou-dun。world-siege-rules.v1.json 只有圍城數學（homeGroupMax），不進戰鬥。

| 關卡 | auto 勝率 | guided 勝率 | 卡死 auto / guided |
|---|---|---|---|
| defense-tier-1 | 91.7% | 65.3% | 0/300 · 0/300 |
| defense-tier-2 | 93.0% | 47.0% | 0/300 · 0/300 |
| defense-tier-3 | 92.7% | 15.7% | 0/300 · 0/300 |
| world-siege（tier-1） | 91.7% | 65.3% | 0/300 · 0/300 |

限制：8 組與 idle 對照（不出兵 30 場）都沒有五口全堵的回合，偵測器未被觸發過，0 不能證明靈敏；驅動不照閘門擋結束回合，只量物理狀態。驅動 `wd65/tools_node/cloud-sim/world-siege-stuck.ts`（未 commit），逐場 `scratchpad/ws65-out/*.jsonl`。
