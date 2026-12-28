# 統軍加成 1231b：接戰場＋守門

底版：1231a 基準 commit 3698992fc6（= r17 54cee8098a ＋ 1231a 三檔，本地暫存、未推送）。
補丁：docs/patches/troop-command-1231b.patch（相對 3698992fc6；git apply --check 通過）。
不動：RuleVersion.ts、規則指紋（node tools_node/rule-ver-fingerprint.js 仍一致）、存檔欄位。勢力戰只留接口。

## 1. 接點與路徑
- 唯一乘數接點：battle/runtime/BattleUnitSpawner.ts:71-76。`options.commanded` 為真時 attack、defense 乘 `floor(x × m)`；m 為 1 時完全不動數值。乘在統率縮放之後、TroopUnit 建立之前。
- 乘數來源：battle/controllers/BattleController.ts:510 `troopCommandMultiplierOf(faction)`。開關關或取不到主將回 1；只讀資料，不用亂數。
- 指揮路徑設 `commanded: true`：手動部署 :706、保底券步兵 :755、敵方開場 :1246、敵方 AI 生成 :2305。
- 手動、代打、自動共用同一條路：手動 DeployComposite.ts:717 → tryDeployTroop；代打 tryDelegateDeploy :810 → tryDeployTroop；自動代打 tryDelegateDeployAuto :877、:883 → tryDeployTroop；deployTroop :664 → tryDeployTroop。三者都在 tryDeployTroop 內 spawnUnit，所以共用同一個乘數。
- 不乘：召喚物（spawnSummonUnit :316，militia）、友軍支援（ally aid :2822）、QA 生成（qaSpawnTroop）、主將單位（主將不走 spawnUnit，見 BattleController 主將建立段）。
- 敵方：目前與我方同規則；敵將資料取不到時乘 1。裁定未寫，列為待確認。

## 2. 來源處理（battle/shared/TroopCommandInputs.ts，TROOP_COMMAND_BATTLE_POLICY）
| 來源 | 處理 | 依據 |
|---|---|---|
| 名聲 | readable：generalFame | core/models/GeneralUnit.ts:95 |
| 官階 | readable：generalRank（攻防未生效，只影響帶兵上限、移動、暴擊） | GeneralUnit.ts:96；battle/runtime/BattleAscensionRuntime.ts:63-64 |
| 傳承奧義 | readable：ultimateSlots 中有 inheritedFromGeneId 的槽數 | GeneralUnit.ts:151 |
| 精力 | readable：vitality ÷ maxVitality × 100 | GeneralUnit.ts:146-147 |
| 六圍 | partial：只帶 luk／cha／pol；lea、str、int 已生效不帶 | BattleUnitSpawner.ts:67-70；BattleUnitSpawner.ts 士氣下限 |
| 戰法 | live-excluded（地格戰法已直接改攻擊） | battle/runtime/BattleTileBuffLifecycleManager.ts:117 |
| 世家 | live-excluded（kinAura 已乘攻防） | core/models/TroopUnit.ts:132,137 |
| 虎符 | live-excluded（affinity 已乘攻防） | TroopUnit.ts:145-146；battle/runtime/BattleCombatResolver.ts:117-126 |
| 血脈因子 | live-excluded（狂怒基因攻防已生效） | core/systems/WhiteFactorTraits.ts:27；BattleCombatResolver.ts:122,145 |
| 兵種適性 | live-excluded（resolveAptitude 已生效） | BattleCombatResolver.ts:166 |
| 學府、裝備、道具、人脈、心情、戰功 | unreadable：戰場取不到資料，係數>0 時守門測試紅 | 見 §4 |

## 3. 正規化除數（全在資料檔 troop-command.provisional.json，程式無備用值）
- 六圍 120：generals.json 273 位武將六圍最大 100；EpLegacyBonus.ts:21 上限 100。除數取 120 留餘裕，100 不飽和（測試：超強者 110 乘數高於強者 100）。
- 裝備 600：三件 SSR 滿值 × 兩屬性 × 100（EquipmentBonus.ts 的 SSR 上限 100）。
- 戰法 4：TacticLoadout.ts:13。奧義 5：generals.json 最多 5 槽。基因 6：generals.json 最多 5 個。
- 名聲 1500：GeneralRankProgress.ts:13 最高階門檻（generals.json 無功績欄位，基礎武將為 0）。
- 精力 100：generals.json maxVitality 100。家族 3、道具 3、人脈 10、戰功 10、心情 100：暫定。
- 官階範圍 1～10：資料檔 rank 欄位；現行 GeneralRankProgress 只有 6 階（0～5），實際強度最高 4/9，資料缺口。

## 4. 守門與無資料來源清單
- 無戰場資料：學府（武將無等第欄位）、裝備（GeneralUnit 無裝備欄位，applyEquipBonuses 無戰場呼叫端；equipmentGainOf 已備好，待 buildBattleConfig 傳入已裝備清單）、道具攻防、人脈（無，維持 0）、心情（無，維持 0）、戰功稱號（無資料，維持 0）。
- 測試 troopCommandGateProblems：正式設定回傳空陣列；把 equipment 設為 >0 時回傳 ["equipment"]，測試確認會紅。
- 測試覆蓋：readable／partial 六個來源在記憶體設 coef=1 後，主將出陣的步兵攻擊都改變；live-excluded 來源即使 coef=1 且主將有資料，攻擊也不變（不重複計算）。

## 5. 逐位元相同（全 0 係數）
- tests/TroopCommandBattle.test.ts：固定種子 1、7、42 各跑 4 回合整場戰鬥（BattleController，含手動部署、回合結果、敵方回合、單位血量與攻防），開關開／關的完整紀錄字串完全相同。
- 結果：PASS（全套內 13 步驟，見 §8 的新套件列表）。

## 6. 強弱差：現有出生時統率與武智（實測，套 applyBasicTroopRules，即正式對局）
公式：permille = clamp(1000 + (lea−70)×5, 850, 1150)（core/systems/BasicTroopRules.ts:56-59）；小兵攻防 = floor((基礎×permille+500)/1000)（BasicTroopRules.ts:57-58）；士氣下限 = (str>87?10:0)+(int>88?10:0)（BasicTroopRules.ts:74-76）；有效攻擊 ×(1+士氣/100)（core/models/TroopUnit.ts:132）。基礎步兵攻 35、防 25。
| 代表 | 武將 | str/int/lea | 出生攻/防 | 士氣 | 有效攻擊 |
|---|---|---|---|---|---|
| 強 | 曹操 | 82/96/99 | 40/29 | 10 | 44 |
| 中 | 曹休 | 74/60/75 | 36/26 | 0 | 36 |
| 弱 | 陳祗 | 35/78/40 | 30/21 | 0 | 30 |
強對弱：攻擊約 1.47 倍，防禦約 1.38 倍。

建議：要讓武將更有感，走統軍加成（另一條乾淨的路）。理由：統軍已有單一開關、係數全 0、單項與總上限、排除已生效來源，調一個係數就能試；直接調大統率曲線會改掉 850～1150 的既有手感，且與統軍的上限疊加難以判讀。既有曲線維持不動，統軍只補未生效來源。

## 7. 待確認
- 敵方是否套用統軍（裁定未寫；目前雙方同規則，敵將取不到資料為 1）。
- 勢力戰主將來源：未接，只保留 troopCommandMultiplierOf(faction) 接口。
- 裝備戰場來源：未接（需 buildBattleConfig 傳入已裝備清單）。
- 官階 6 階與裁定 1～10 不符（資料缺口）。
- 更正：前次報告把「精力」對到 StaminaBurn（體力燃燒）。依 VitalityBarView.ts 的定義，精力是 vitality，本次已改用 vitality。
- .meta：新檔 TroopCommandBattle.test.ts、TroopCommandInputs.ts、TroopCommandSwitch.ts、troop-command.provisional.json 的修改，皆未產生 .meta（依指示未手寫）。

## 8. 驗證
- tsc -p tsconfig.test.json --noEmit：0 錯。
- 聚焦測試：TroopCommandBonus 13 條 + TroopCommandBattle 10 條，全過。
- 規則指紋：node tools_node/rule-ver-fingerprint.js 一致，範圍內無改動。
- 全套單元測試（cmd17，1231a 基準＋1231b）：24951 通過、5 略過、1 失敗。
  - 失敗：I18nPermission「版內政策檔可載入」。原因：該檢查以 base ref 01a2c8eda1（不是 r17 54cee8098a）比對，r17 相對它有 43 個 i18n 分片差異；1231b 對 i18n 的改動為 0（git diff 54cee8098a HEAD -- assets/resources/i18n 為空）。同一輸入下 r17 本身也會得到相同結果，與本次改動無關，列為既有問題。
  - 其餘含本次 23 條新測試全部通過。
