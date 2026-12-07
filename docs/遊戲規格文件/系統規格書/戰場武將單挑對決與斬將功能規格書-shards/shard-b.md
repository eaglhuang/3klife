# 戰場武將單挑對決與斬將功能規格書（分片索引） — 6 主將出陣、逐格推進與單挑觸發規則（R1–R5、實作對照、TC-DUEL-05～09）

> 這是 `戰場武將單挑對決與斬將功能規格書.md` 的「6 主將出陣、逐格推進與單挑觸發規則（R1–R5、實作對照、TC-DUEL-05～09）」分片。完整索引見 `docs/遊戲規格文件/系統規格書/戰場武將單挑對決與斬將功能規格書.md`。

## 6. 主將出陣、逐格推進與單挑觸發規則（使用者 11/22 裁決，PROG-2-9719）

> 本章取代 `docs/demo_playbook.md (doc_spec_0161)` §12.15.1～12.15.6 的舊 Demo 描述；demo_playbook 該段僅作歷史資料。

| 編號 | 規則 | 裁決 |
|---|---|---|
| R1 | 主將平時跟著自己的格子走（逐格推進）；單挑演出時兩將移到**棋盤正中央**（路 2、深度 3.5，比例資料見 `data/battle-duel-arena.json`）對站交鋒，演出結束各自走回出發位置（主將回到原本格子） | 使用者 11/22 Q1=B；站位於 PROG-2-9719 原設計為場邊，因被 HUD 蓋住，由 #3014（PROG-2-10578）修訂為棋盤正中央 |
| R2 | 兩將**同路相鄰**才觸發單挑。敵將不上棋盤、站在敵方底線外，因此我方主將走到**敵方底線任一路**（depth＝敵方前線）即視為相鄰並觸發單挑（維持現行 `isGeneralFacingEnemyGeneral`）；不做敵將上棋盤 | 使用者 11/22 Q2=A；敵將不上場時的判定由使用者 11/22 裁決選 C |
| R3 | 敵方**小兵**攻擊範圍內有我方主將時優先打主將。只限小兵對武將的目標選擇；小兵擦身不打旁路小兵的五路對撞規則不變 | 使用者 11/22 Q3=B |
| R4 | 主將只能從己方**出兵口（depth 0）**衝出上場，不可直接放到前排或任意格；點其他格提示「主將只能從出兵口出陣」。自動代打同樣放出兵口 | 使用者 11/22 Q4=A |
| R5 | 主將出陣時己方全軍攻擊加倍（出陣期間新部署的小兵也加倍）；**主將倒下時加倍立即全部消失**，不做撤回指令。倒下後新部署的小兵不再加倍 | 使用者 11/22 Q5=A |

### 6.1 實作對照
- 出陣加倍：`assets/scripts/battle/shared/GeneralSortieBoost.ts`（`applyGeneralSortieBoost` 記錄在 `TroopUnit.generalSortieAttackBoost`，`clearGeneralSortieBoost` 於兩個 `onGeneralUnitKilled` 扣回，只扣加倍量、不動其他攻擊加成）。
- 出兵口限制：`TurnFlowManager` 點格出陣檢查 `isGeneralSortieDepth`。
- 棋盤中央單挑：`UnitRenderer.duelSidelineArena()` 依 `data/battle-duel-arena.json`（`laneRatio`／`depthRatio` 預設 0.5，即路 2、深度 3.5）在棋盤四格間內插取站位，算式在 `core/systems/BattleDuelArena`；`SpineGeneralOverlay.playDuel(..., arenaCenter)`。（舊版場邊站位已由 #3014 廢止）
- 自動／委任模式主將出陣：雙方小兵血量損失 ≥50%，或我方小兵存量 ≤35% 才出陣；門檻在 `data/delegate-sortie.json`（`clashAttritionRate`、`losingShareRate`）可調，算式在 `core/systems/DelegateTactics`（#3015，總 PM 已確認採用）。手動出陣不受影響。
- 出陣衝刺與逐格走：PROG-2-9715（`UnitRenderer.boardGeneralFoot`）。

### 6.2 驗收條件
- [x] **TC-DUEL-05**：點非 depth 0 格出陣被拒並提示；depth 0 可出陣。
- [x] **TC-DUEL-06**：主將倒下後全軍攻擊回到出陣前數值，之後新部署小兵不加倍。
- [x] **TC-DUEL-07**：單挑在棋盤正中央（路 2、深度 3.5）演出，演完主將回到原格。
- [x] **TC-DUEL-09**：主將走到敵方底線任一路即觸發單挑（實測第 4 回合走到 [2,7] 觸發）。
- [x] **TC-DUEL-08**：敵方小兵攻擊範圍內優先打主將，仍不打旁路小兵。
