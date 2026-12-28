# 自選難度量測（未完成，部分結果）

狀態：未執行模擬。時限內只完成分支讀取，worktree 與模擬未建立。未量測任何勝率或期望獎勵。

## 分支現況（origin/feat/battle-self-difficulty-1223）
- 功能開關 SELF_DIFFICULTY_ENABLED 預設 false（assets/scripts/core/systems/SelfDifficulty.ts）。
- 獎勵倍數（同檔）：easy 0.7（:31）、normal 1（:34-37）、hard 1.3（:32）、nightmare 1.6（:33）。
- 套用位置：BattleVictoryRewards.ts:302，僅勝利時乘糧草、黃金、經驗與掉落機率。
- 敵方端：BattleScene.ts:313-334、BattleSceneFlow.ts:85-88，selfDifficulty 取代 aiDifficulty，並讓 loadEnemyScale 不傳入玩家戰力（關閉戰力拉平）。
- 敵方主將能力倍數的實際數值在 loadEnemyScale 內，本次未讀取，故無敵方各難度數值。

## 未完成項目
- 簡單腳本、代打 各難度對 encounter-001、encounter-002 每格 100 場：未跑。
- 獎勵期望值（獎勵 × 勝率）：未算。倍數待裁。
- 需要的步驟：建立 worktree、套 patch、讀 loadEnemyScale 數值、跑 real-roster.ts。
