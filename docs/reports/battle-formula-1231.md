# 戰場傷害與勝負公式盤點（1231）
範圍：唯讀盤點加單次量測。未改遊戲檔、未推送、未調數字。基底 fbad04cdd9 加 v66 patch（r13，sha256 開頭 77655944）。mailbox fetch 回報 ref 鎖錯誤，但 origin/mailbox 內容 hash 相符，採用。
## ② 手動戰場公式
- 部隊打部隊（`assets/scripts/battle/runtime/BattleCombatResolver.ts:445-461`）
  - 攻 = getEffectiveAttack × 虎符攻乘 × 爆發 × 全隊光環 × 士氣類乘數
  - 防 = getEffectiveDefense × 盾牆(×2) × 地形防禦 × 虎符防乘 × (1−穿透) × 全隊防禦光環
  - 傷害 = max(1, floor(攻×剋制×地形攻×加成×適性 − 防×地形防×加成×適性))（`core/systems/FormulaSystem.ts:79-91`）
  - 剋制 1.3 / 被剋 0.8（`core/config/Constants.ts:190-191`）；攻城步兵 1.5（:188）
- 武將六圍怎麼進來：部隊攻防不直接吃六圍，只經 attackBonus 與適性設定（BattleCombatResolver.ts:452-462、:213-222）。六圍直接算攻的只有單挑化身：ATK = str×0.7+lea×0.3（物理）或 int×0.7+lea×0.3（謀略）（`FormulaSystem.ts:63-76`）。
- 打主將（`damageEnemyGeneral` L240-296，`generalPipelineDamage` L304-340）：攻方同上 × generalDamageMultiplier 1.5（Constants.ts:41）；主將防 = lea × 0.3（Constants.ts:33，L329）；無兵種剋制。
- 保底：max(raw, round(攻×0.2))（BattleCombatResolver.ts:262，Constants.ts:46）。閃避 luk/400，上限 40%（Constants.ts:168）；暴擊 luk/200，上限 50%（Constants.ts:165）。
- 兵數不進戰鬥公式（修正舊說法）：部隊 HP 來自兵種表固定值（`battle/runtime/BattleUnitSpawner.ts:18-25`），spawn 不乘兵數。兵數只做兩件事：部署上限與戰後扣兵（見下）。
- 勝負判定與回合上限：未完整追，列為未查。
## 兵力與軍勢（修正）
- 將領帶兵上限：computeCommandCapacity = 將階基底[4000,6000,8000,11000,15000,20000] + lea×50 + 名聲/裝備/事件加成，下限 8000（`core/systems/SortieDeploy.ts:284-292`）。
- 出征池上限 = min(帶兵上限, 城中兵, 關卡上限預設 8000)（SortieDeploy.ts:318-319、:32）。
- 部署扣軍勢：poolCurrent −= troopCost；單位 troopCost：步兵 500、騎兵 1200、攻城 1500 等（SortieDeploy.ts:62-71、:775-789）。
- 戰後扣兵：currentTroops = round(troopCost × 現血/最大血)，陣亡為 0（SortieDeploy.ts:818-822；BattleController.ts:1431-1437）。
## ③ 自動結算、代打、勢力戰
- 戰場「自動」鈕（`battle/views/BattleUIBridge.ts:2126`）、極速決戰（`ui/core/QuickSortieController.ts:56`）、戰票重演（`core/systems/RankReplay.ts:117`）用 `core/systems/AutoResolve.ts`，不是手動同一套。
  - 戰力 = 主將(str×.35+lea×.35+int×.2+cha×.1)×10×HP比例 + Σ(部隊hp/10 + 攻/2) + 預備兵×0.06 + 城寨hp/5（AutoResolve.ts:58-66）
  - 浮動 ×0.85～1.15，差距 3% 內平手（:73-81）；兵種互克 ×1.15/×0.9（:107-168）；特寫 ×1.25/×1.2（:130-134）
  - 差異：自動鈕用 Math.random（BattleUIBridge.ts:2130），不吃戰場種子；不算地形、適性、戰法、戰損。
- 代打：真實 BattleController 加 `setDelegateEnabled(true)`（tools_node/cloud-sim/real-roster.ts:193）。傷害公式同手動，只差出招決策。
- 勢力之間攻守（`shared/lords/WorldRules.ts:194-224`，常數在 `resources/data/lord-brain.v1.json`）：
  - 攻 = (攻方兵+盟軍兵) × U(0.8,1.2) × 圍城1.1；守 = (城中兵+盟軍兵) × U(0.8,1.2) × 1.2
  - 攻方勝：攻 > 守×1.3；敗方損 30%，勝方損 15%；城中兵 < 攻方兵×0.7 則陷城
  - 武將六圍不進此公式。來犯防守只扣糧（`core/systems/LordWarDefense.ts:43`）。
  - `RaidNeighborSim` 在此 checkout 不存在（grep 無結果）。
## ⑤ 量測（單次，共 3 個程序）
a. 第一代學府畢業生六圍：部分量到。`tools_node/cloud-sim/academy-grad.ts` 原版起始 age=14，入學失敗 0/90。副本（未入庫）只在 roster 視圖把趙雲 age 改為 15，其餘不動，N=10 × 3 模式：
  - random 9/10，名冊五維（不含 luk）中位數 str 215 / int 296 / lea 220 / pol 340 / cha 166，五維和中位約 1237。
  - suggest 5/10、expert 4/10，另有工具錯誤 "flow.recommend is not a function"。
  - 工具只印五維 min/median/max，沒有六圍總和的平均與範圍，故沒量到（樣本少，且沒有 luk）。
b. 不能入學的歷史武將：讀 `assets/resources/data/generals.json`，274 位，全 isHistorical=true，年齡 25～36，無 youth 標記。
  - 依 minEnrollAge=15 判定不能入學：0 位。
  - 若定義「歷史成年版不入學」：274 位六圍總和（str+int+lea+pol+cha+luk）平均 382.3、中位 397、範圍 205～556（定義為推論）。
c. 名將 3000 兵 vs 一般武將 10000 兵（極速決戰 quickResolveOutcome，N=20000，種子 20261228）：
  - 名將 = 六圍總和最高者，曹操（cao-cao，556，HP 1728）；一般 = 六圍中位數，田豐（tian-feng，397，HP 1406）。
  - 結果：名將勝 39.41%、敗 46.90%、平 13.69%。
  - 限制：手動戰場兵數由遭遇表固定，無參數可設，故用極速決戰（只計預備兵）。不能直接套用到手動戰場。
## 未量到與限制
- 手動戰場勝率、代打勝率未量。
- 畢業生六圍總和的平均與範圍未量到（工具只印五維，且 suggest/expert 樣本少）。
- 量測腳本未入庫。
