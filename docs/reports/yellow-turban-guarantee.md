# 黃巾關「秋季軍糧耗盡」保底量測（基於 cloud/stack-1228-b 1f0fa74d8b；只量未改）

方法：FirstYearAutoBattleSim 副本（真 GameSession＋BattleController 代打），趙雲帶隊 × 2 人 5 組＋3 人 10 組；50 種子＝750 場，括號為 200 種子＝3000 場。副本另加：指定軍糧、接上關卡回合時限。敗場＝enemy-win（抽看為主將陣亡）。

| 案 | 設定 | 勝／場 | 勝率 |
|---|---|---|---|
| 基準 | 軍糧 0、無保護 | 686/750 | 91.5% |
| 對照 | 軍糧充足（新局 300＋後勤加成） | 740/750（2948/3000） | 98.7%（98.3%） |
| 對照 | 開局首戰（教學）、軍糧 0 | 748/750（2998/3000） | 99.7%（99.9%） |
| A | 第 3 回合敵退、軍糧 0 | 750/750（3000/3000） | 100% |
| A | 第 4 回合 | 750/750（2999/3000） | 100%（99.97%） |
| A | 第 5／6～10／11～12 回合 | 748／743／741（/750） | 99.7／99.1／98.8% |
| B | 教學保護、軍糧 0 | 同「開局首戰」列 | 非全勝 |
| B＋C | 教學保護＋軍糧保底 5、10 | 748/750 | 99.7% |
| B＋C | 教學保護＋軍糧保底 **20** | 750/750（3000/3000） | **100%** |
| C | 保底 1、4（同基準）／5／8／10 | 686／721／726／742（/750） | 91.5～98.9% |
| C | 保底 15～800 | 735～740（/750） | 98～98.7%，**單靠軍糧沒有全勝量** |
| A＋C | 第 10 回合＋糧 10／第 8 回合＋糧 100 | 744／750（/750） | 99.2／100% |

## 建議
選 **B＋軍糧保底 20**：仍是約 10 回合的完整戰鬥，3000 場全勝。次選 A（N=3）：改動最小，但三回合就結束。樣本全勝不等於數學保證；「必勝」若是硬需求，仍要另做敗北兜底。

## 各案要改哪裡
- **A**：`data/encounters.json` 黃巾關加 `"turnLimit": 3, "timeUpRule": "player-win"`。載入路徑現成（`BattleScene.ts:401`、`BattleSceneFlow.ts:118`）。改的是本關勝負條件（資料），不改規則程式。有糧時也一樣 3 回合收場；只想缺糧時生效要另寫條件。開場文案是「守到最後算我方獲勝」，要「敵退」字樣得改 `TimeUpJudgement.ts:132`。首戰教學時此設定不生效。
- **B**：`LobbyScene.ts:12608` 的 `tutorial:` 對新流程黃巾關回 true（`BattleScene.ts:386` 會接到）。不改戰鬥規則程式，但本場套用整組教學規則：敵將血 30%、開場 SP／計謀滿、敵方開場布陣取消、10 回合到算贏、不帶盟軍。教學提示文字是否跟著出現要實機看；`teachingSpirit` 不要跟著開（會影響結算）。
- **C**：戰場帳本組裝處（`BattleSceneLoader.ts:472 buildRosterSortieInput`）把 food 取 `max(food, 20)`，只限本關。戰後扣糧已夾 0（`MilitaryReserve.ts:68`），不會扣成負值。屬出征資源規則的小改。
- **RULE_VER**：三案按 `tools_node/rule-ver-fingerprint.js` 的範圍（localserver／shared／nurture）都不需遞增，前提是條件判斷不寫進這些資料夾；改完仍應跑 RuleVersionContract。

## 張寧缺圖
`assets/resources/sprites/generals/` 只有 `chibi/zhang_ning_chibi.png`；沒有立繪、戰鬥立繪、半身、頭像、Q 頭，`UnitPresentationConfig.ts:83` 的武將 Spine 表也沒有她。依讀碼（未實機截圖）：
- **戰場本體**（場邊 `UnitRenderer.ts:2161-2192`、上格 `:1706-1714`）：顯示通用替身 `generic_chibi`（`UnitChibiPlaceholder.ts:6`），染紅、翻面、縮 0.7。那張圖是**蓄鬚男將**，不是張寧；她自己的 chibi 沒被用到。
- HUD 敵將頭像（`BattleArtController.ts:70`）：`battle/portrait_enemy_placeholder`，並記一筆「立繪載入失敗」警告。
- 手機頭像框、敵軍師條（`GeneralAvatarLoader.ts:98`）：女版剪影 `unknown_avatar_f`。
- 奧義演出（`UltCutinDirector.ts:239`）退剪影；遺言（`EnemyLastWordsStage.ts:272`）不畫立繪。
- 最小修法（呈現層）：替身先試本人 `_chibi`，沒有才用 generic。

## 沒涵蓋
手動操作（只量代打；代打在糧 1～4 時不出鄉勇，手動可以）；盟軍、任務戰法、關係事件、手牌虎符與出戰名單；孫尚香等其他主將帶隊；城兵同時耗盡；實機畫面與單挑面板的缺圖表現。
