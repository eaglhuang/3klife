# 運氣縮放重做：亂數盤點（未量測、未採用）

- 狀態：總PM 0158 裁定 c9 運氣改法先停。本文件只含盤點與結論，**未量測、未採用**，不改遊戲程式、不推送。
- 底：a3dc1db14b（cloud/v66-r34）。盤點於該底版戰場程式做（grep randomSource／random／rand／roll／hitRandom／crit／luck 等）。

## 盤點表（戰場相關亂數）

| 檔案:行 | 用途 | 類型 | 縮或不縮 |
|---|---|---|---|
| runtime/BattleCombatResolver.ts:367 | 一般攻擊暴擊擲骰 | 是非 | 不縮（機率） |
| runtime/BattleCombatResolver.ts:557 | 反擊暴擊擲骰（含 forceCrit） | 是非 | 不縮 |
| runtime/BattleCombatResolver.ts:452 | 魅惑失手 | 是非 | 不縮 |
| runtime/BattleCombatResolver.ts:460 | 命中／閃避（rollHit） | 是非 | 不縮 |
| runtime/BattleCombatResolver.ts:653 | 反擊類觸發機率 | 是非 | 不縮 |
| runtime/BattleCombatResolver.ts:898 | 親友救援 | 是非 | 不縮 |
| runtime/BattleCombatResolver.ts:1292 | 隊伍光環反擊率 | 是非 | 不縮 |
| core/systems/CombatCrit.ts（critDamageOf，×1.5） | 暴擊倍率（常數，非亂數） | 效果大小 | 可縮（唯一候選，未量測） |
| runtime/BattleCombatResolver.ts 傷害計算 | 無隨機傷害浮動 | — | 無可縮項 |
| skills/BattleSkillDamageResolver.ts:91 | 戰法技能暴擊 | 是非＋倍率 | 未納入候選 |
| controllers/BattleController.ts:203、1402、1409 | 拒令擲骰（orderRand） | 是非 | 不縮 |
| controllers/BattleController.ts:1375 | 撤退擲骰（attemptRetreat） | 是非 | 不縮 |
| controllers/BattleController.ts:211、EnemyAI | 敵方部署、兵種選擇 | 抽選 | 不縮 |
| controllers/BattleController.ts:1646、1748 | 敵方戰法選擇／持有（aiHoldsTactic） | 是非／抽選 | 不縮 |
| controllers/BattleController.ts:2302 | 敵方部署落點（EnemyAI 傳入） | 抽選 | 不縮 |
| controllers/BattleController.ts:2707 | 開場場景戰法（天命落石） | 是非（rollEventSuccess）＋抽選 | 不縮 |
| controllers/BattleController.ts:2836 | 友軍援軍選路（pickAllyArrivalLanes） | 抽選 | 不縮 |
| controllers/BattleController.ts:3030 | randomInt（地塊增益位置與種類） | 抽選 | 不縮 |
| runtime/BattleGeneralDuelFlow.ts:400 | 單挑接受（decideDuelAccept，含 ±0.05 抖動） | 是非 | 不縮（縮抖動會改接受率） |
| runtime/BattleGeneralDuelFlow.ts:609 | 單挑逃脫（rollDuelEscape） | 是非 | 不縮 |
| runtime/BattleSkillDispatcher.ts:226、241、859 | 群體減益目標、團隊光環抗性 | 抽選／是非 | 不縮 |
| runtime/OugiLiteralEffects.ts:285、OugiTextEffects.ts:467 | 奧義引誘、控制抗性 | 是非 | 不縮 |
| runtime/phases/BattleTileEffectPhase.ts:261、303 | 掠奪與碎石擊破的掉落（rollFirePlunderGain、rollRockBreakGain） | 效果大小（資源量） | 可縮，但不影響兵力勝負 |
| shared/StageSalvage.ts:106、118 | 落石擊破量 100～300、火攻補給 200～500（均勻） | 效果大小（資源量） | 可縮，但不影響兵力勝負 |
| shared/KillSpFlyPlan.ts:83 | 擊殺光點數 | 表現層數量 | 不影響勝負，不動 |
| shared/AiTacticDecision.ts:26、38 | AI 戰法放棄與挑選 | 是非／抽選 | 不縮 |
| shared/TallyPassive.ts:476 | 虎符目標挑選 | 抽選 | 不縮 |
| views/*、shared/BattleAudio*.ts、MoveFeedback.ts 等 | Math.random，表現層（音效、粒子） | 表現 | 不影響戰鬥狀態，不動 |

## 結論

1. 戰鬥勝負相關的亂數幾乎全是是非判斷或抽選，沒有數值型傷害浮動。
2. 唯一能在不改機率下縮的戰鬥數值，是暴擊倍率 ×1.5（常數）。改成 1+(m−1)×k 會改變平均傷害（暴擊率約 5%～20%，影響 1%～5%），機率不變，但只縮暴擊那一塊，閃避、命中、控制等主要亂數仍不動。
3. 掉落量的均勻起伏可以縮，但不影響兵力勝負，對統軍的運氣問題無幫助。
4. 因此目前判定：**沒有可直接採用、覆蓋戰鬥勝負主要亂數的乾淨縮法**。候選是暴擊倍率縮放，但它只是部分替代，且全域改動平均傷害。

## 限制

- 本次未量測任何縮法，本文件沒有新數字。
- 先前報告 docs/reports/troop-command-c9-r34-1231.md 的「運氣×0.5」「×0.25」數字仍受舊補丁影響，未另外註明。
- 另見的「c9 已在底版」：底版 troopCommandMultiplierOf 已內建能力比（abilityBase 204），量測具時若再包一層能力比會重複計算，須留意。
